/* HINOPT GymOrbit — Self-Contained Bundled Mobile Frontend (Capacitor Android & iOS)
 * Launches instantaneously offline from local bundle (no remote server.url).
 * Connects directly to the authoritative Supabase Auth/PostgreSQL & GymOrbit API backend.
 */
(function () {
  'use strict';

  const CFG = window.GYMORBIT_CONFIG || {};
  const SUPABASE_URL = (CFG.supabaseUrl || 'https://nikvnbzekwhcqgoshudo.supabase.co').replace(/\/$/, '');
  const SUPABASE_ANON_KEY = CFG.supabaseAnonKey || '';
  const API_BASE = (CFG.apiBase || 'https://hinopt-gymorbit.vercel.app').replace(/\/$/, '');
  const SESSION_KEY = 'gymorbit_mobile_session_v1';
  const THEME_KEY = 'gymorbit_mobile_theme';

  const state = {
    dark: localStorage.getItem(THEME_KEY) === 'dark',
    session: null,
    gyms: [],
    access: {},
    gymId: '',
    role: '',
    tab: '',
    mode: 'login', // login | recover | otp
    recoverEmail: '',
    showPw: false,
    online: navigator.onLine,
    busy: false,
    notice: '',
    error: '',
    data: { summary: null, members: [], renewals: [], attendance: [], payments: [], receipts: [], workouts: [], diets: [], notifications: [] },
  };

  function el(tag, attrs, children) {
    const node = document.createElement(tag);
    if (attrs) {
      for (const [k, v] of Object.entries(attrs)) {
        if (k === 'class') node.className = v;
        else if (k === 'onClick') node.addEventListener('click', v);
        else if (k === 'onSubmit') node.addEventListener('submit', v);
        else if (k === 'onInput') node.addEventListener('input', v);
        else if (k === 'onChange') node.addEventListener('change', v);
        else if (v !== undefined && v !== null && v !== false) node.setAttribute(k, v === true ? '' : String(v));
      }
    }
    if (children !== undefined) {
      for (const c of Array.isArray(children) ? children : [children]) {
        if (c === null || c === undefined || c === false) continue;
        node.appendChild(typeof c === 'string' || typeof c === 'number' ? document.createTextNode(String(c)) : c);
      }
    }
    return node;
  }

  function fmtDate(val) {
    if (!val) return '—';
    const raw = String(val).trim();
    if (/^\d{4}-\d{2}-\d{2}/.test(raw)) {
      const [y, m, d] = raw.slice(0, 10).split('-');
      return `${d}-${m}-${y}`;
    }
    const d = new Date(val);
    if (Number.isNaN(d.getTime())) return raw;
    return `${String(d.getDate()).padStart(2, '0')}-${String(d.getMonth() + 1).padStart(2, '0')}-${d.getFullYear()}`;
  }

  function fmtTime(val) {
    if (!val) return '—';
    const d = new Date(val);
    if (Number.isNaN(d.getTime())) return '—';
    return new Intl.DateTimeFormat('en-US', { hour: '2-digit', minute: '2-digit', hour12: true }).format(d);
  }

  function fmtINR(n) {
    return new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 2 }).format(Number(n || 0));
  }

  function todayIso() {
    return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(new Date());
  }

  function saveSession(s) {
    state.session = s;
    try {
      if (s) localStorage.setItem(SESSION_KEY, JSON.stringify(s));
      else localStorage.removeItem(SESSION_KEY);
    } catch {}
  }

  function loadSession() {
    try {
      const raw = localStorage.getItem(SESSION_KEY);
      if (!raw) return null;
      const s = JSON.parse(raw);
      return s && s.access_token ? s : null;
    } catch {
      return null;
    }
  }

  function authHeaders(extra) {
    const h = Object.assign({ apikey: SUPABASE_ANON_KEY, 'Content-Type': 'application/json' }, extra || {});
    if (state.session && state.session.access_token) h.Authorization = 'Bearer ' + state.session.access_token;
    return h;
  }

  async function supaRest(path) {
    const r = await fetch(SUPABASE_URL + '/rest/v1/' + path, { headers: authHeaders() });
    if (!r.ok) {
      const errText = await r.text().catch(() => '');
      throw new Error(errText || ('Request failed (' + r.status + ')'));
    }
    return r.json();
  }

  async function supaRpc(fn, body) {
    const r = await fetch(SUPABASE_URL + '/rest/v1/rpc/' + fn, {
      method: 'POST',
      headers: authHeaders(),
      body: JSON.stringify(body || {}),
    });
    if (!r.ok) throw new Error('RPC ' + fn + ' failed (' + r.status + ')');
    return r.json();
  }

  async function apiCommand(action, payload) {
    const r = await fetch(API_BASE + '/api/command', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + (state.session?.access_token || '') },
      body: JSON.stringify({ gym: state.gymId, action, payload }),
    });
    const out = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(out.error || ('Command failed (' + r.status + ')'));
    return out;
  }

  async function downloadReceipt(id) {
    state.error = ''; state.notice = 'Downloading PDF receipt…'; render();
    try {
      const r = await fetch(API_BASE + '/api/receipt/' + id, {
        headers: { Authorization: 'Bearer ' + (state.session?.access_token || '') },
      });
      if (!r.ok) throw new Error('Receipt unavailable (' + r.status + ')');
      const blob = await r.blob();
      const b64 = await new Promise((resolve, reject) => {
        const fr = new FileReader();
        fr.onload = () => resolve(String(fr.result || '').split(',')[1] || '');
        fr.onerror = () => reject(new Error('Could not read PDF'));
        fr.readAsDataURL(blob);
      });
      if (window.GymOrbitNative && window.GymOrbitNative.saveAndOpenPdf) {
        if (!window.GymOrbitNative.saveAndOpenPdf(b64, 'receipt-' + id + '.pdf')) {
          throw new Error('Could not open PDF on this device');
        }
        state.notice = 'Receipt opened.';
      } else {
        const a = document.createElement('a');
        a.href = URL.createObjectURL(blob);
        a.download = 'receipt-' + id + '.pdf';
        a.click();
        setTimeout(() => URL.revokeObjectURL(a.href), 1500);
        state.notice = 'Receipt downloaded.';
      }
    } catch (e) {
      state.error = e.message || 'Could not download receipt.';
      state.notice = '';
    }
    render();
  }

  function homeTab() {
    if (state.role === 'member') return 'home';
    if (state.role === 'trainer') return 'members';
    if (state.role === 'admin') return 'admin';
    return 'overview';
  }

  // Android back-button contract: close drawer/subpage -> role home dashboard -> allow double-back exit.
  window.__gymorbitGoHome = function () {
    const h = homeTab();
    if (state.session && state.tab && state.tab !== h) {
      state.tab = h;
      state.error = '';
      state.notice = '';
      render();
      return true;
    }
    return false;
  };

  async function signIn(email, password) {
    if (!SUPABASE_ANON_KEY) {
      throw new Error('App configuration missing Supabase anon key. Rebuild mobile bundle with runtime-config.js.');
    }
    const r = await fetch(SUPABASE_URL + '/auth/v1/token?grant_type=password', {
      method: 'POST',
      headers: { apikey: SUPABASE_ANON_KEY, 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: email.trim().toLowerCase(), password }),
    });
    const out = await r.json().catch(() => ({}));
    if (!r.ok || !out.access_token) throw new Error(out.error_description || out.msg || 'Invalid email or password.');
    saveSession(out);
    await loadWorkspace();
  }

  async function requestRecovery(email) {
    await fetch(SUPABASE_URL + '/auth/v1/recover', {
      method: 'POST',
      headers: { apikey: SUPABASE_ANON_KEY, 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: email.trim().toLowerCase() }),
    }).catch(() => {});
    state.recoverEmail = email.trim().toLowerCase();
    state.mode = 'otp';
    state.notice = 'If an account exists for that email, a 6-digit recovery code has been sent.';
    render();
  }

  async function verifyRecovery(otp, password) {
    const r = await fetch(API_BASE + '/api/auth/recovery-verify', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: state.recoverEmail, otp: otp.trim(), password }),
    });
    const out = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(out.error || 'Invalid or expired recovery code.');
    state.mode = 'login';
    state.notice = out.message || 'Password updated. Please sign in.';
    render();
  }

  async function signOut() {
    try { window.GymOrbitNative && window.GymOrbitNative.cancelDailyReminder && window.GymOrbitNative.cancelDailyReminder(); } catch {}
    saveSession(null);
    state.gyms = []; state.access = {}; state.gymId = ''; state.role = ''; state.tab = '';
    state.notice = ''; state.error = '';
    render();
  }

  async function loadWorkspace() {
    if (!state.session) return render();
    state.busy = true; state.error = ''; render();
    try {
      const uid = state.session.user?.id;
      const [gyms, membership, admins] = await Promise.all([
        supaRest('gyms?select=*&order=name.asc'),
        supaRest('gym_users?select=gym_id,role&user_id=eq.' + encodeURIComponent(uid) + '&active=eq.true'),
        supaRest('platform_admins?select=user_id&user_id=eq.' + encodeURIComponent(uid)),
      ]);
      const map = {};
      for (const m of membership || []) map[m.gym_id] = m.role;
      const list = Array.isArray(gyms) ? gyms.slice() : [];
      if (Array.isArray(admins) && admins.length > 0) {
        list.unshift({ id: '00000000-0000-4000-8000-000000000000', name: 'Platform administration' });
        map['00000000-0000-4000-8000-000000000000'] = 'admin';
      }
      state.gyms = list.filter((g) => map[g.id]);
      state.access = map;
      state.gymId = state.gyms[0]?.id || '';
      state.role = state.access[state.gymId] || '';
      state.tab = homeTab();
      await loadTabData();
    } catch (e) {
      if (!navigator.onLine) {
        state.error = 'You are offline. Reconnect to sync your latest gym data.';
      } else {
        state.error = e.message || 'Unable to load workspace.';
      }
    } finally {
      state.busy = false;
      render();
    }
  }

  async function loadTabData() {
    if (!state.gymId || state.role === 'admin') {
      if (state.role === 'admin') {
        state.data.members = await supaRest('gyms?select=id,name,active,is_demo&order=name.asc').catch(() => []);
      }
      return;
    }
    const g = encodeURIComponent(state.gymId);
    const [members, attendance, payments, receipts, workouts, diets, notifs] = await Promise.all([
      supaRest(`member_directory?gym_id=eq.${g}&select=*&order=full_name.asc&limit=100`).catch(() => []),
      supaRest(`attendance?gym_id=eq.${g}&select=*&order=attendance_date.desc,check_in_at.desc&limit=60`).catch(() => []),
      supaRest(`payments?gym_id=eq.${g}&select=*&order=created_at.desc&limit=30`).catch(() => []),
      supaRest(`receipts?gym_id=eq.${g}&select=*&order=created_at.desc&limit=30`).catch(() => []),
      supaRest(`workout_plans?gym_id=eq.${g}&select=*&order=updated_at.desc&limit=20`).catch(() => []),
      supaRest(`diet_plans?gym_id=eq.${g}&select=*&order=updated_at.desc&limit=20`).catch(() => []),
      supaRest(`notification_jobs?gym_id=eq.${g}&select=*&order=created_at.desc&limit=30`).catch(() => []),
    ]);
    state.data = {
      summary: state.role === 'owner' || state.role === 'staff' ? await supaRpc('gym_summary', { g: state.gymId }).catch(() => null) : null,
      members: members || [],
      renewals: (members || []).filter((m) => ['expired', 'expiring'].includes(m.membership_status)),
      attendance: attendance || [],
      payments: payments || [],
      receipts: receipts || [],
      workouts: workouts || [],
      diets: diets || [],
      notifications: notifs || [],
    };
  }

  function renderAuth() {
    const emailInp = el('input', { type: 'email', required: true, autocomplete: 'email', placeholder: 'you@gym.com', value: state.recoverEmail || '' });
    const pwInp = el('input', { type: state.showPw ? 'text' : 'password', required: true, autocomplete: 'current-password', placeholder: 'Password' });
    const otpInp = el('input', { type: 'text', inputmode: 'numeric', pattern: '[0-9]{6}', maxlength: 6, autocomplete: 'one-time-code', placeholder: '6-digit code', required: true });

    const form = el('form', {
      class: 'card',
      style: 'border:0;padding:0;box-shadow:none',
      onSubmit: async (e) => {
        e.preventDefault();
        state.error = ''; state.notice = ''; state.busy = true; render();
        try {
          if (state.mode === 'login') await signIn(emailInp.value, pwInp.value);
          else if (state.mode === 'recover') await requestRecovery(emailInp.value);
          else await verifyRecovery(otpInp.value, pwInp.value);
        } catch (err) {
          state.error = err.message || 'Action failed.';
        } finally {
          state.busy = false; render();
        }
      },
    }, [
      state.mode !== 'otp' ? el('div', { class: 'field' }, [el('label', null, 'Email address *'), emailInp]) : null,
      state.mode === 'otp' ? el('div', { class: 'field' }, [el('label', null, '6-digit recovery code *'), otpInp]) : null,
      state.mode !== 'recover' ? el('div', { class: 'field' }, [
        el('label', null, state.mode === 'otp' ? 'New password *' : 'Password *'),
        el('div', { class: 'pw-wrap' }, [
          pwInp,
          el('button', { type: 'button', class: 'pw-eye', onClick: () => { state.showPw = !state.showPw; render(); } }, state.showPw ? 'Hide' : 'Show'),
        ]),
      ]) : null,
      el('button', { class: 'btn primary full', type: 'submit', disabled: state.busy }, state.busy ? 'Please wait…' : state.mode === 'login' ? 'Sign in' : state.mode === 'recover' ? 'Send recovery code' : 'Verify & reset password'),
    ]);

    return el('div', { class: 'auth-page' }, [
      el('div', { class: 'auth-card' }, [
        el('div', { class: 'row' }, [
          el('div', { class: 'brand' }, [
            el('img', { src: './brand/logo-mark.svg', alt: 'GymOrbit' }),
            el('span', null, ['GymOrbit', el('small', null, 'by Hinopt')]),
          ]),
          el('button', { type: 'button', class: 'icon-btn', 'aria-label': 'Toggle theme', onClick: () => { state.dark = !state.dark; localStorage.setItem(THEME_KEY, state.dark ? 'dark' : 'light'); render(); } }, state.dark ? '☀️' : '🌙'),
        ]),
        el('h1', null, state.mode === 'login' ? 'Welcome back.' : state.mode === 'recover' ? 'Reset password' : 'Enter recovery code'),
        el('p', null, state.mode === 'login' ? 'Sign in to your GymOrbit mobile app.' : 'Recover your account with a 6-digit email OTP.'),
        !state.online ? el('div', { class: 'banner offline' }, 'Offline mode — bundled app is ready; connect to sign in.') : null,
        state.notice ? el('div', { class: 'banner ok', role: 'status' }, state.notice) : null,
        state.error ? el('div', { class: 'banner err', role: 'alert' }, state.error) : null,
        form,
        el('button', { type: 'button', class: 'btn subtle full', onClick: () => { state.mode = state.mode === 'login' ? 'recover' : 'login'; state.error = ''; state.notice = ''; render(); } }, state.mode === 'login' ? 'Forgot password?' : 'Return to sign in'),
      ]),
    ]);
  }

  function renderAttendanceCal(me) {
    const today = todayIso();
    const prefix = today.slice(0, 7);
    const [y, m] = prefix.split('-').map(Number);
    const leading = new Date(Date.UTC(y, m - 1, 1)).getUTCDay();
    const days = new Date(y, m, 0).getDate();
    const byDate = new Map(state.data.attendance.filter((r) => r.category === 'member').map((r) => [r.attendance_date, r.status]));
    const cells = [];
    for (let i = 0; i < leading; i++) cells.push(el('div', { class: 'blank' }));
    for (let day = 1; day <= days; day++) {
      const iso = prefix + '-' + String(day).padStart(2, '0');
      const raw = byDate.get(iso);
      const eligible = me && me.start_date && me.end_date && iso >= me.start_date && iso <= me.end_date;
      let cls = '';
      let txt = String(day);
      if (raw) {
        const isP = ['present', 'checked_in', 'checked_out', 'corrected'].includes(raw);
        cls = isP ? 'present' : 'absent';
        txt = day + (isP ? ' P' : ' A');
      } else if (eligible && iso < today) {
        cls = 'absent';
        txt = day + ' A';
      }
      cells.push(el('div', { class: cls }, txt));
    }
    return el('div', { class: 'card' }, [
      el('div', { class: 'row' }, [el('b', null, 'Monthly attendance'), el('small', { class: 'muted' }, 'P = Present · A = Absent')]),
      el('div', { class: 'cal-head' }, ['S', 'M', 'T', 'W', 'T', 'F', 'S'].map((d) => el('span', null, d))),
      el('div', { class: 'cal' }, cells),
    ]);
  }

  function renderContent() {
    const t = state.tab;
    const me = state.data.members[0];
    const today = todayIso();

    if (t === 'home' && me) {
      const wk = state.data.workouts[0];
      const todayAtt = state.data.attendance.find((r) => r.category === 'member' && r.attendance_date === today);
      return [
        el('div', { class: 'hero' }, [
          el('small', null, 'TODAY · ' + fmtDate(today)),
          el('h2', null, wk ? wk.title : 'Ready to train'),
          el('div', { class: 'muted', style: 'color:#D6F6E8' }, 'Membership: ' + (me.plan_name || 'No plan') + ' · ' + (me.days_remaining ?? 0) + 'd left'),
          el('button', { class: 'btn', onClick: () => { state.tab = 'workouts'; render(); } }, 'Open workouts →'),
        ]),
        el('div', { class: 'card' }, [
          el('div', { class: 'row' }, [
            el('div', null, [el('b', null, 'Today’s attendance'), el('div', { class: 'muted' }, todayAtt ? 'Present · In ' + fmtTime(todayAtt.check_in_at) : 'Not checked in yet')]),
            todayAtt
              ? el('span', { class: 'pill ok' }, 'Present (P)')
              : el('button', {
                  class: 'btn primary',
                  onClick: async () => {
                    try { await apiCommand('att_checkin', { category: 'member', member: me.id, entrance: state.gymId }); state.notice = 'Checked in!'; await loadTabData(); } catch (e) { state.error = e.message; }
                    render();
                  },
                }, 'Quick check-in'),
          ]),
        ]),
        renderAttendanceCal(me),
      ];
    }

    if (t === 'overview') {
      const s = state.data.summary;
      return [
        el('div', { class: 'kpis' }, [
          el('div', { class: 'kpi' }, [el('small', null, 'Active members'), el('strong', null, s ? s.active : '—')]),
          el('div', { class: 'kpi' }, [el('small', null, 'Check-ins today'), el('strong', null, s ? s.today : '—')]),
          el('div', { class: 'kpi' }, [el('small', null, 'Expiring (7d)'), el('strong', null, s ? s.expiring : '—')]),
          el('div', { class: 'kpi' }, [el('small', null, 'Monthly revenue'), el('strong', null, s ? fmtINR(s.revenue) : '—')]),
        ]),
        el('div', { class: 'card' }, [
          el('div', { class: 'row' }, [el('b', null, 'Quick actions'), el('button', { class: 'btn primary', onClick: () => { state.tab = 'attendance'; render(); } }, 'Member Attendance')]),
          el('div', { class: 'row' }, [
            el('button', { class: 'btn', onClick: () => { state.tab = 'members'; render(); } }, 'Members (' + state.data.members.length + ')'),
            el('button', { class: 'btn', onClick: () => { state.tab = 'payments'; render(); } }, 'Payments & Receipts'),
          ]),
        ]),
      ];
    }

    if (t === 'members') {
      return [
        el('div', { class: 'card' }, [
          el('div', { class: 'row' }, [el('b', null, 'Members (' + state.data.members.length + ')'), el('button', { class: 'btn', onClick: () => { state.tab = 'attendance'; render(); } }, 'Member Attendance')]),
          state.data.members.length
            ? state.data.members.map((m) => el('div', { class: 'list-item' }, [
                el('div', null, [el('b', null, m.full_name), el('small', null, (m.plan_name || 'No plan') + ' · Expiry: ' + fmtDate(m.end_date))]),
                el('span', { class: 'pill ' + (m.membership_status === 'active' ? 'ok' : m.membership_status === 'expiring' ? 'warn' : 'err') }, m.membership_status),
              ]))
            : el('div', { class: 'empty' }, 'No members found.'),
        ]),
      ];
    }

    if (t === 'attendance') {
      const list = state.data.attendance.slice(0, 30);
      return [
        state.role === 'member' && me ? renderAttendanceCal(me) : null,
        el('div', { class: 'card' }, [
          el('b', null, 'Recent attendance'),
          list.length
            ? list.map((r) => {
                const isP = ['present', 'checked_in', 'checked_out', 'corrected'].includes(r.status);
                return el('div', { class: 'list-item' }, [
                  el('div', null, [el('b', null, fmtDate(r.attendance_date)), el('small', null, 'In: ' + fmtTime(r.check_in_at) + (r.check_out_at ? ' · Out: ' + fmtTime(r.check_out_at) : ''))]),
                  el('span', { class: 'pill ' + (isP ? 'ok' : 'err') }, isP ? 'Present (P)' : 'Absent (A)'),
                ]);
              })
            : el('div', { class: 'empty' }, 'No attendance records yet.'),
        ]),
      ];
    }

    if (t === 'workouts') {
      return [
        el('div', { class: 'card' }, [
          el('b', null, 'Workout plans'),
          state.data.workouts.length
            ? state.data.workouts.map((w) => el('div', { class: 'list-item' }, [
                el('div', null, [el('b', null, w.title), el('small', null, fmtDate(w.start_date) + (w.end_date ? ' – ' + fmtDate(w.end_date) : ''))]),
                el('span', { class: 'pill ok' }, w.status || 'active'),
              ]))
            : el('div', { class: 'empty' }, 'No workout plans assigned yet.'),
        ]),
        el('div', { class: 'card' }, [
          el('b', null, 'Diet schedules'),
          state.data.diets.length
            ? state.data.diets.map((d) => el('div', { class: 'list-item' }, [el('div', null, [el('b', null, d.title), el('small', null, 'Updated ' + fmtDate(d.updated_at))])]))
            : el('div', { class: 'empty' }, 'No diet schedules assigned yet.'),
        ]),
      ];
    }

    if (t === 'payments') {
      return [
        el('div', { class: 'card' }, [
          el('b', null, 'Payments'),
          state.data.payments.length
            ? state.data.payments.map((p) => el('div', { class: 'list-item' }, [
                el('div', null, [el('b', null, p.plan_name + ' · ' + fmtINR(p.amount)), el('small', null, p.payment_mode.toUpperCase() + ' · ' + fmtDate(p.paid_at || p.created_at))]),
                el('span', { class: 'pill ' + (p.status === 'confirmed' ? 'ok' : p.status === 'pending' ? 'warn' : 'err') }, p.status),
              ]))
            : el('div', { class: 'empty' }, 'No payments yet.'),
        ]),
        el('div', { class: 'card' }, [
          el('b', null, 'Receipts'),
          state.data.receipts.length
            ? state.data.receipts.map((rc) => el('div', { class: 'list-item' }, [
                el('div', null, [el('b', null, rc.receipt_no), el('small', null, (rc.snapshot?.plan || '') + ' · ' + fmtINR(rc.snapshot?.amount))]),
                el('button', { class: 'btn primary', onClick: () => downloadReceipt(rc.id) }, 'PDF'),
              ]))
            : el('div', { class: 'empty' }, 'No receipts yet.'),
        ]),
      ];
    }

    if (t === 'admin') {
      return [
        el('div', { class: 'card' }, [
          el('b', null, 'Registered gyms (' + state.data.members.length + ')'),
          state.data.members.map((g) => el('div', { class: 'list-item' }, [
            el('div', null, [el('b', null, g.name), el('small', null, g.is_demo ? 'Demo tenant' : 'Production')]),
            el('span', { class: 'pill ' + (g.active ? 'ok' : 'err') }, g.active ? 'active' : 'inactive'),
          ])),
        ]),
      ];
    }

    // More / Profile / Reminders
    const hasNative = Boolean(window.GymOrbitNative && window.GymOrbitNative.canScheduleNativeReminder && window.GymOrbitNative.canScheduleNativeReminder());
    return [
      el('div', { class: 'card' }, [
        el('b', null, 'Account'),
        el('div', { class: 'muted' }, (state.session?.user?.email || '') + ' · Role: ' + state.role),
        hasNative ? el('button', {
          class: 'btn',
          onClick: () => {
            window.GymOrbitNative.requestNotificationPermission && window.GymOrbitNative.requestNotificationPermission();
            window.GymOrbitNative.scheduleDailyReminder && window.GymOrbitNative.scheduleDailyReminder(7, 0, 'Time for your gym session at GymOrbit!');
            state.notice = 'Daily 07:00 AM local reminder scheduled.';
            render();
          },
        }, 'Enable daily 07:00 AM reminder') : null,
        el('button', { class: 'btn danger', onClick: signOut }, 'Sign out'),
      ]),
      el('div', { class: 'card' }, [
        el('b', null, 'Recent notifications'),
        state.data.notifications.length
          ? state.data.notifications.slice(0, 10).map((n) => el('div', { class: 'list-item' }, [
              el('div', null, [el('b', null, n.kind.replace(/_/g, ' ')), el('small', null, (n.message || '') + ' · ' + fmtDate(n.created_at))]),
            ]))
          : el('div', { class: 'empty' }, 'No notifications yet.'),
      ]),
    ];
  }

  function renderNav() {
    const items = state.role === 'member'
      ? [['home', 'Home', '🏠'], ['workouts', 'Workouts', '💪'], ['attendance', 'Attend', '📅'], ['payments', 'Pay', '💳'], ['more', 'More', '☰']]
      : state.role === 'admin'
        ? [['admin', 'Gyms', '🛡️'], ['more', 'Account', '☰']]
        : state.role === 'trainer'
          ? [['members', 'Members', '👥'], ['attendance', 'Attend', '📅'], ['workouts', 'Plans', '💪'], ['more', 'More', '☰']]
          : [['overview', 'Home', '🏠'], ['members', 'Members', '👥'], ['attendance', 'Attend', '📅'], ['payments', 'Pay', '💳'], ['more', 'More', '☰']];
    return el('nav', { class: 'bnav', 'aria-label': 'Mobile navigation' }, items.map(([id, label, ico]) =>
      el('button', { type: 'button', class: state.tab === id ? 'sel' : '', onClick: () => { state.tab = id; state.error = ''; state.notice = ''; render(); } }, [
        el('span', { class: 'ico', 'aria-hidden': 'true' }, ico),
        el('span', null, label),
      ])
    ));
  }

  function render() {
    document.documentElement.setAttribute('data-dark', String(state.dark));
    const root = document.getElementById('root');
    root.innerHTML = '';
    if (!state.session) {
      root.appendChild(renderAuth());
      return;
    }
    const gymName = state.gyms.find((g) => g.id === state.gymId)?.name || 'GymOrbit';
    root.appendChild(el('header', { class: 'topbar' }, [
      el('div', { class: 'brand' }, [
        el('img', { src: './brand/logo-mark.svg', alt: 'GymOrbit' }),
        el('span', null, ['GymOrbit', el('small', null, gymName)]),
      ]),
      el('div', { class: 'row' }, [
        el('button', { type: 'button', class: 'icon-btn', 'aria-label': 'Refresh data', onClick: () => loadWorkspace() }, '↻'),
        el('button', { type: 'button', class: 'icon-btn', 'aria-label': 'Toggle theme', onClick: () => { state.dark = !state.dark; localStorage.setItem(THEME_KEY, state.dark ? 'dark' : 'light'); render(); } }, state.dark ? '☀️' : '🌙'),
      ]),
    ]));
    root.appendChild(el('main', { class: 'page' }, [
      !state.online ? el('div', { class: 'banner offline' }, 'Offline — showing local app interface. Connect to refresh gym records.') : null,
      state.notice ? el('div', { class: 'banner ok', role: 'status' }, state.notice) : null,
      state.error ? el('div', { class: 'banner err', role: 'alert' }, state.error) : null,
      state.busy ? el('div', { class: 'card empty' }, 'Loading workspace…') : renderContent(),
    ].flat()));
    root.appendChild(renderNav());
  }

  window.addEventListener('online', () => { state.online = true; render(); if (state.session) loadWorkspace(); });
  window.addEventListener('offline', () => { state.online = false; render(); });

  const existing = loadSession();
  if (existing) {
    state.session = existing;
    state.tab = 'home';
    render();
    if (navigator.onLine) void loadWorkspace();
  } else {
    render();
  }
})();
