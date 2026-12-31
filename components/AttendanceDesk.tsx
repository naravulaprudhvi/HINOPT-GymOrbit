'use client'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { CalendarCheck, Download, LogIn, LogOut, QrCode, Search, ShieldAlert } from 'lucide-react'
import { act, browser } from '@/lib/browser'
import { csvCell } from '@/lib/domain'
import { formatDate, formatDateTime, formatDuration, formatTime, isDateWithinTerm, sessionMinutes, todayIso } from '@/lib/date'
import type { Context, Member } from '@/lib/model'
import { Empty, Fields, Modal, Pill, Qr, Scanner, Skeleton } from './Common'

interface AttRow {
  id: string; member_id: string | null; user_id: string | null; category: 'member' | 'staff' | 'trainer';
  check_in_at: string; check_out_at: string | null; attendance_date: string; check_in_method: string;
  status: string; correction_reason: string | null
}
interface StaffInfo { user_id: string; role: string; active: boolean; full_name: string; email: string | null }
interface CorrectionRow { id: string; attendance_id: string; reason: string; original: { status?: string }; revised: { status?: string }; created_at: string }

const isPresentStatus = (s: string) => ['present', 'checked_in', 'checked_out', 'corrected'].includes(s)
const memberDisplayStatus = (s: string): 'present' | 'absent' => (isPresentStatus(s) ? 'present' : 'absent')

export function AttendanceDesk(c: Context) {
  const { gym, role, focus, run, revision } = c
  const owner = role === 'owner', staff = role === 'staff', trainer = role === 'trainer', member = role === 'member'
  const [tab, setTab] = useState<'member' | 'staff' | 'trainer' | 'mine' | 'corrections'>(member ? 'mine' : 'member')
  const [rows, setRows] = useState<AttRow[]>([])
  const [members, setMembers] = useState<Member[]>([])
  const [personnel, setPersonnel] = useState<StaffInfo[]>([])
  const [corrections, setCorrections] = useState<CorrectionRow[]>([])
  const [myId, setMyId] = useState('')
  const [fromDate, setFromDate] = useState('')
  const [toDate, setToDate] = useState('')
  const [statusFilter, setStatusFilter] = useState('all')
  const [search, setSearch] = useState('')
  const [assignedOnly, setAssignedOnly] = useState(false)
  const [busy, setBusy] = useState(true)
  const [error, setError] = useState('')
  const [modal, setModal] = useState<'' | 'scan' | 'print' | 'checkin' | 'entrance' | 'record' | 'correct'>(focus && member ? 'entrance' : '')
  const [picked, setPicked] = useState<AttRow | null>(null)

  const tz = gym.timezone || 'Asia/Kolkata'
  const todayLocal = useMemo(() => todayIso(tz), [tz])

  const load = useCallback(async () => {
    setBusy(true); setError('')
    try {
      const db = browser()
      const { data: uData } = await db.auth.getUser()
      const uid = uData.user?.id || ''
      setMyId(uid)
      let q = db.from('attendance').select('*').eq('gym_id', gym.id).order('attendance_date', { ascending: false }).order('check_in_at', { ascending: false }).limit(250)
      if (fromDate) q = q.gte('attendance_date', fromDate)
      if (toDate) q = q.lte('attendance_date', toDate)
      const [aRes, mRes, pRes, cRes] = await Promise.all([
        q,
        db.from('member_directory').select('id,full_name,member_code,trainer_id,user_id,start_date,end_date,membership_status').eq('gym_id', gym.id).order('full_name'),
        owner ? db.rpc('gym_staff_directory', { g: gym.id }) : Promise.resolve({ data: [], error: null }),
        owner ? db.from('attendance_corrections').select('*').eq('gym_id', gym.id).order('created_at', { ascending: false }).limit(50) : Promise.resolve({ data: [], error: null })
      ])
      if (aRes.error) throw aRes.error
      if (mRes.error) throw mRes.error
      setRows((aRes.data || []) as AttRow[])
      setMembers((mRes.data || []) as Member[])
      setPersonnel((pRes.data || []) as StaffInfo[])
      setCorrections((cRes.data || []) as CorrectionRow[])
    } catch (e) {
      setError((e as Error).message || 'Unable to load attendance.')
    } finally {
      setBusy(false)
    }
  }, [gym.id, fromDate, toDate, owner])

  useEffect(() => { let ok = true; Promise.resolve().then(() => { if (ok) void load() }); return () => { ok = false } }, [load, revision])

  const memberById = useMemo(() => new Map(members.map(m => [m.id, m])), [members])
  const personById = useMemo(() => new Map(personnel.map(p => [p.user_id, p])), [personnel])

  const labelFor = (r: AttRow) => {
    if (r.category === 'member') {
      const m = r.member_id ? memberById.get(r.member_id) : undefined
      return m ? `${m.full_name} (${m.member_code})` : 'Member'
    }
    if (r.user_id === myId) return 'You (' + r.category + ')'
    const p = r.user_id ? personById.get(r.user_id) : undefined
    return p ? p.full_name : r.category
  }

  const todayCounts = useMemo(() => {
    const todayRows = rows.filter(r => r.attendance_date === todayLocal && isPresentStatus(r.status))
    return {
      members: todayRows.filter(r => r.category === 'member').length,
      staff: todayRows.filter(r => r.category === 'staff').length,
      trainers: todayRows.filter(r => r.category === 'trainer').length
    }
  }, [rows, todayLocal])

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase()
    return rows.filter(r => {
      if (tab === 'mine') {
        if (member) {
          if (r.category !== 'member') return false
        } else if (!((r.category === 'staff' || r.category === 'trainer') && r.user_id === myId)) {
          return false
        }
      } else if (tab === 'corrections') {
        return false
      } else if (r.category !== tab) {
        return false
      }
      if (trainer && assignedOnly && r.category === 'member') {
        const m = r.member_id ? memberById.get(r.member_id) : undefined
        if (!m || m.trainer_id !== myId) return false
      }
      if (statusFilter !== 'all') {
        if (r.category === 'member' || member) {
          if (memberDisplayStatus(r.status) !== statusFilter) return false
        } else if (r.status !== statusFilter) {
          return false
        }
      }
      if (q && !labelFor(r).toLowerCase().includes(q) && !r.status.toLowerCase().includes(q)) return false
      return true
    })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rows, tab, member, myId, trainer, assignedOnly, statusFilter, search, memberById, personById])

  const myToday = useMemo(() => {
    if (member) return rows.find(r => r.category === 'member' && r.attendance_date === todayLocal)
    return rows.find(r => (r.category === 'staff' || r.category === 'trainer') && r.user_id === myId && r.attendance_date === todayLocal)
  }, [rows, member, myId, todayLocal])

  const me = members[0]

  const monthStats = useMemo(() => {
    const monthPrefix = todayLocal.slice(0, 7)
    const mine = rows.filter(r => (member ? r.category === 'member' : r.user_id === myId) && r.attendance_date.startsWith(monthPrefix))
    const byDate = new Map(mine.map(r => [r.attendance_date, r.status]))
    const [y, m] = monthPrefix.split('-').map(Number)
    const monthLabel = new Intl.DateTimeFormat('en-IN', { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(Date.UTC(y, m - 1, 1)))
    const leading = new Date(Date.UTC(y, m - 1, 1)).getUTCDay()
    const daysInMonth = new Date(y, m, 0).getDate()
    const cells = Array.from({ length: daysInMonth }, (_, i) => {
      const d = monthPrefix + '-' + String(i + 1).padStart(2, '0')
      const rawStatus = byDate.get(d)
      // Respect active membership period, future dates, and do not mark today absent before day ends.
      const eligible = member ? isDateWithinTerm(d, me?.start_date, me?.end_date) : true
      const isPast = d < todayLocal
      let state: 'present' | 'absent' | 'none' = 'none'
      if (rawStatus) {
        state = memberDisplayStatus(rawStatus)
      } else if (member && eligible && isPast) {
        state = 'absent'
      }
      return { date: d, day: i + 1, state, eligible }
    })
    const visits = cells.filter(x => x.state === 'present').length
    const absences = cells.filter(x => x.state === 'absent').length
    const validDurs = mine.map(r => sessionMinutes(r.check_in_at, r.check_out_at)).filter((m): m is number => m !== null && m >= 0)
    const avgDuration = validDurs.length ? Math.round(validDurs.reduce((a, b) => a + b, 0) / validDurs.length) : 0
    // Attendance streak counting backward from today (or yesterday if not yet checked in today)
    const presentDates = new Set(rows.filter(r => (member ? r.category === 'member' : r.user_id === myId) && isPresentStatus(r.status)).map(r => r.attendance_date))
    let streak = 0
    const cursor = new Date(todayLocal + 'T12:00:00Z')
    if (!presentDates.has(todayLocal)) cursor.setUTCDate(cursor.getUTCDate() - 1)
    while (presentDates.has(cursor.toISOString().slice(0, 10))) {
      streak++
      cursor.setUTCDate(cursor.getUTCDate() - 1)
    }
    return { visits, absences, avgDuration, streak, cells, monthLabel, leading }
  }, [rows, member, myId, todayLocal, me?.start_date, me?.end_date])

  const origin = typeof location === 'undefined' ? '' : location.origin
  const entrance = origin + '/?gym=' + gym.id + '&view=attendance&entrance=' + gym.id

  async function scanQr(value: string) {
    if (member) {
      const url = new URL(value)
      if (url.origin !== origin || url.searchParams.get('entrance') !== gym.id) throw Error('Scan this gym’s entrance QR.')
      await act(gym.id, 'att_checkin', { category: 'member', member: me?.id, entrance: gym.id })
    } else {
      const [prefix, g, m] = value.split('/')
      if (prefix !== 'gymorbit' || g !== gym.id) throw Error('Scan a member card from this gym.')
      await act(gym.id, 'att_checkin', { category: 'member', member: m })
    }
    setModal(''); await load()
  }

  function exportCsv() {
    const lines = [['Date', 'Category', 'Name', 'Status', 'Check-in', 'Check-out', 'Duration', 'Method', 'Correction reason'].map(csvCell).join(',')]
    for (const r of filtered) {
      const displayStatus = r.category === 'member' ? memberDisplayStatus(r.status) : r.status
      lines.push([formatDate(r.attendance_date, tz), r.category, labelFor(r), displayStatus, formatTime(r.check_in_at, tz), r.check_out_at ? formatTime(r.check_out_at, tz) : '', formatDuration(r.check_in_at, r.check_out_at), r.check_in_method, r.correction_reason || ''].map(csvCell).join(','))
    }
    const blob = new Blob([lines.join('\r\n')], { type: 'text/csv' })
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = `attendance-${tab}-${todayLocal}.csv`; a.click()
    setTimeout(() => URL.revokeObjectURL(a.href), 1000)
  }

  const hasFilters = Boolean(search || fromDate || toDate || statusFilter !== 'all' || assignedOnly)
  const resetFilters = () => { setSearch(''); setFromDate(''); setToDate(''); setStatusFilter('all'); setAssignedOnly(false) }

  return <>
    <div className="eyebrow">{gym.name} · {tz}</div>
    <div className="titlebar">
      <div><h1>Attendance desk</h1><p>{owner ? 'Members, reception staff, and trainer attendance with audited corrections.' : member ? 'Check in, check out, and view your Present / Absent calendar.' : 'Manage check-ins and track your own attendance.'}</p></div>
      <div className="actions">
        {(owner || staff) && <><button onClick={() => setModal('scan')}><QrCode size={15} />Scan member QR</button><button onClick={() => setModal('print')}>Entrance QR</button><button className="primary" onClick={() => setModal('checkin')}>Check in</button></>}
        {owner && <><button onClick={() => setModal('record')}><ShieldAlert size={15} />Record / mark</button><button onClick={exportCsv}><Download size={15} />Export CSV</button></>}
        {(staff || trainer) && !busy && (!myToday ? <button className="primary" onClick={() => run(async () => { await act(gym.id, 'att_checkin', { category: role }); await load() }, 'Self check-in recorded')}><LogIn size={15} />Check in (self)</button> : !myToday.check_out_at ? <button onClick={() => run(async () => { await act(gym.id, 'att_checkout', { id: myToday.id }); await load() }, 'Self check-out recorded')}><LogOut size={15} />Check out (self)</button> : <span className="pill active">Checked out today</span>)}
        {member && <><button className="primary" onClick={() => setModal('scan')}><QrCode size={15} />Scan entrance QR</button>{!busy && myToday && !myToday.check_out_at && <button onClick={() => run(async () => { await act(gym.id, 'att_checkout', { id: myToday.id }); await load() }, 'Checked out')}><LogOut size={15} />Check out</button>}</>}
      </div>
    </div>

    {error && <div role="alert" className="error">{error}</div>}

    <div className="hint">
      {(owner || staff) && <><strong>How check-in works:</strong> <b>Check in</b> records a member manually. <b>Scan member QR</b> scans the QR on a member&rsquo;s phone card. <b>Entrance QR</b> prints the door QR for members to scan themselves.{staff && <> <b>Check in (self)</b> records your own staff shift.</>}{owner && <> <b>Record / mark</b> logs a backdated status with a mandatory audit reason.</>}</>}
      {trainer && <><strong>How attendance works:</strong> <b>Check in (self)</b> records your own shift. You can view member check-ins below (filter by <b>Assigned only</b>); staff and other trainers&rsquo; attendance stays private.</>}
      {member && <><strong>How check-in works:</strong> Use <b>Scan entrance QR</b> with your camera on the printed QR at the gym door{!gym.staff_checkin_only && <>, or tap <b>Quick check-in</b> to record today&rsquo;s visit directly</>}. To have reception check you in, show the QR on your <b>Membership card</b>.</>}
    </div>

    {owner && <div className="metrics">
      <div className="metric"><CalendarCheck size={18} /><small>Members today</small><strong>{busy ? '—' : todayCounts.members}</strong></div>
      <div className="metric"><CalendarCheck size={18} /><small>Staff today</small><strong>{busy ? '—' : todayCounts.staff}</strong></div>
      <div className="metric"><CalendarCheck size={18} /><small>Trainers today</small><strong>{busy ? '—' : todayCounts.trainers}</strong></div>
      <div className="metric"><ShieldAlert size={18} /><small>Corrections logged</small><strong>{busy ? '—' : corrections.length}</strong></div>
    </div>}

    {(member || staff || trainer) && <article>
      <div className="split">
        <div>
          <h2>{member ? `This month’s attendance · ${monthStats.monthLabel}` : 'My attendance'}</h2>
          <small>{busy ? 'Loading attendance…' : member ? `${monthStats.visits} Present · ${monthStats.absences} Absent · Streak: ${monthStats.streak}d${monthStats.avgDuration ? ' · Avg: ' + monthStats.avgDuration + 'm' : ''} · Today: ${myToday ? (myToday.check_out_at ? `Present (Checked out · ${formatDuration(myToday.check_in_at, myToday.check_out_at)})` : `Present (Checked in at ${formatTime(myToday.check_in_at, tz)})`) : 'Not checked in yet'}` : `${monthStats.visits} visit(s) this month · Streak: ${monthStats.streak}d · Today: ${myToday ? (myToday.check_out_at ? `Checked out (${formatDuration(myToday.check_in_at, myToday.check_out_at)})` : `Checked in at ${formatTime(myToday.check_in_at, tz)}`) : 'Not checked in'}`}</small>
        </div>
        {member && !busy && !gym.staff_checkin_only && !myToday && me && <button onClick={() => run(async () => { await act(gym.id, 'att_checkin', { category: 'member', member: me.id, entrance: gym.id }); await load() }, 'Checked in')}>Quick check-in</button>}
      </div>
      {member && <>
        <div className="cal-head" aria-hidden="true">{['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map(d => <span key={d}>{d}</span>)}</div>
        <div className="att-cal" aria-label={`Monthly attendance calendar for ${monthStats.monthLabel}`}>
          {Array.from({ length: monthStats.leading }).map((_, i) => <div key={'b' + i} className="att-day blank" aria-hidden="true" />)}
          {monthStats.cells.map(cell => <div key={cell.date} className={'att-day ' + cell.state} title={`${formatDate(cell.date, tz)}: ${cell.state === 'present' ? 'Present' : cell.state === 'absent' ? 'Absent' : 'No active plan / upcoming'}`}><span>{cell.day}</span>{cell.state !== 'none' && <em className="att-code">{cell.state === 'present' ? 'P' : 'A'}</em>}</div>)}
        </div>
        <div className="cal-legend">
          <span><i className="cal-swatch present" />Present (P)</span>
          <span><i className="cal-swatch absent" />Absent (A)</span>
          <span><i className="cal-swatch" />No active plan / future date</span>
        </div>
      </>}
    </article>}

    <article>
      <div className="filters">
        {owner && <>
          <button className={tab === 'member' ? 'primary' : ''} onClick={() => setTab('member')}>Members</button>
          <button className={tab === 'staff' ? 'primary' : ''} onClick={() => setTab('staff')}>Staff</button>
          <button className={tab === 'trainer' ? 'primary' : ''} onClick={() => setTab('trainer')}>Trainers</button>
          <button className={tab === 'corrections' ? 'primary' : ''} onClick={() => setTab('corrections')}>Corrections</button>
        </>}
        {(staff || trainer) && <>
          <button className={tab === 'member' ? 'primary' : ''} onClick={() => setTab('member')}>Member attendance</button>
          <button className={tab === 'mine' ? 'primary' : ''} onClick={() => setTab('mine')}>My attendance</button>
        </>}
        {trainer && tab === 'member' && <label className="inline-check"><input type="checkbox" checked={assignedOnly} onChange={e => setAssignedOnly(e.target.checked)} />Assigned only</label>}
      </div>

      {tab !== 'corrections' && <div className="filters">
        {!member && <label><Search size={15} /><input aria-label="Search attendance" placeholder="Search name or status" value={search} onChange={e => setSearch(e.target.value)} /></label>}
        <label>From<input type="date" value={fromDate} onChange={e => setFromDate(e.target.value)} /></label>
        <label>To<input type="date" value={toDate} onChange={e => setToDate(e.target.value)} /></label>
        <label>Status<select aria-label="Attendance status" value={statusFilter} onChange={e => setStatusFilter(e.target.value)}>
          <option value="all">All statuses</option>
          <option value="present">Present</option>
          <option value="absent">Absent</option>
          {!member && tab !== 'member' && <><option value="leave">Leave</option><option value="checked_in">Checked in</option><option value="checked_out">Checked out</option></>}
        </select></label>
        {hasFilters && <button type="button" className="subtle" onClick={resetFilters}>Reset filters</button>}
      </div>}

      {busy ? <Skeleton rows={4} label="Loading attendance…"/> : tab === 'corrections' ? <>
        {corrections.map(cr => <div className="record" key={cr.id}><div><b>{cr.reason}</b><small>{cr.original.status || '—'} → {cr.revised.status || '—'} · {formatDateTime(cr.created_at, tz)}</small></div></div>)}
        {!corrections.length && <Empty>No attendance corrections recorded.</Empty>}
      </> : <>
        {filtered.length > 0 ? <>
          <div className="scroll desktop-table"><table><thead><tr><th>Name</th><th>Date</th><th>In</th><th>Out</th><th>Duration</th><th>Status</th><th>Actions</th></tr></thead><tbody>
          {filtered.map(r => {
            const isMem = r.category === 'member'
            const displayStatus = isMem ? memberDisplayStatus(r.status) : r.status
            const mins = sessionMinutes(r.check_in_at, r.check_out_at)
            const isInvalidTs = mins !== null && mins < 0
            const isMissingOut = !r.check_out_at && isPresentStatus(r.status) && r.attendance_date < todayLocal
            const dur = formatDuration(r.check_in_at, r.check_out_at)
            return <tr key={r.id}>
              <td><b>{labelFor(r)}</b><small>{r.check_in_method}{r.correction_reason ? ' · ' + r.correction_reason : ''}</small></td>
              <td>{formatDate(r.attendance_date, tz)}</td>
              <td>{formatTime(r.check_in_at, tz)}</td>
              <td>{r.check_out_at ? formatTime(r.check_out_at, tz) : '—'}</td>
              <td>{isInvalidTs ? <span className="pill invalid">Invalid</span> : isMissingOut ? <span className="pill missing_checkout">Missing out</span> : dur || '—'}</td>
              <td><Pill value={displayStatus} /></td>
              <td><div className="actions">{(owner || (staff && r.category === 'member')) && !r.check_out_at && isPresentStatus(r.status) && <button onClick={() => run(async () => { await act(gym.id, 'att_checkout', { id: r.id }); await load() }, 'Checked out')}>Check out</button>}{owner && <button className="subtle" onClick={() => { setPicked(r); setModal('correct') }}>Correct</button>}</div></td>
            </tr>
          })}
          </tbody></table></div>
          <div className="member-cards-mobile">
          {filtered.map(r => {
            const isMem = r.category === 'member'
            const displayStatus = isMem ? memberDisplayStatus(r.status) : r.status
            const mins = sessionMinutes(r.check_in_at, r.check_out_at)
            const isInvalidTs = mins !== null && mins < 0
            const isMissingOut = !r.check_out_at && isPresentStatus(r.status) && r.attendance_date < todayLocal
            const dur = formatDuration(r.check_in_at, r.check_out_at)
            return <div className="m-card" key={'atm-' + r.id}>
              <div className="m-card-head"><b>{labelFor(r)}</b><Pill value={displayStatus} /></div>
              <div className="m-card-meta">
                <span>{formatDate(r.attendance_date, tz)}</span>
                <span>In: {formatTime(r.check_in_at, tz)}</span>
                {r.check_out_at && <span>Out: {formatTime(r.check_out_at, tz)}</span>}
                {dur && !isInvalidTs && <span>{dur}</span>}
                {isInvalidTs && <span className="pill invalid">Invalid timestamp</span>}
                {isMissingOut && <span className="pill missing_checkout">Missing checkout</span>}
              </div>
              {((owner || (staff && r.category === 'member')) && !r.check_out_at && isPresentStatus(r.status)) || owner ? <div className="m-card-actions">
                {(owner || (staff && r.category === 'member')) && !r.check_out_at && isPresentStatus(r.status) && <button onClick={() => run(async () => { await act(gym.id, 'att_checkout', { id: r.id }); await load() }, 'Checked out')}>Check out</button>}
                {owner && <button className="subtle" onClick={() => { setPicked(r); setModal('correct') }}>Correct</button>}
              </div> : null}
            </div>
          })}
          </div>
        </> : <Empty>No attendance records match this view.</Empty>}
      </>}
    </article>

    {modal && <Modal title={{ scan: 'Scan QR', print: 'Gym entrance QR', checkin: 'Check in member', entrance: 'Confirm check-in', record: 'Record attendance', correct: 'Correct attendance' }[modal]} close={() => { setModal(''); setPicked(null) }}>
      {modal === 'scan' && <Scanner onRead={v => run(() => scanQr(v), 'Check-in recorded')} />}
      {modal === 'print' && <div className="print-card"><h3>{gym.name}</h3><Qr value={entrance} label="Entrance QR" /><p>Scan to check in</p><button onClick={() => window.print()}>Print entrance QR</button></div>}
      {modal === 'entrance' && me && <button className="primary" onClick={() => run(async () => { await act(gym.id, 'att_checkin', { category: 'member', member: me.id, entrance: focus }); setModal(''); await load() }, 'Check-in recorded')}>Check in at {gym.name}</button>}
      {modal === 'checkin' && (busy && !members.length ? <Empty>Loading members…</Empty> : <Fields label="Check in" fields={[{ name: 'member', label: 'Member', options: [['', 'Select a member…'] as [string, string], ...members.map<[string, string]>(m => [m.id, m.full_name + ' · ' + m.member_code])] }]} submit={v => run(async () => { await act(gym.id, 'att_checkin', { category: 'member', member: v.member }); setModal(''); await load() }, 'Check-in recorded')} />)}
      {modal === 'record' && <Fields label="Save record" fields={[{ name: 'category', label: 'Category', options: [['member', 'Member'], ['staff', 'Staff'], ['trainer', 'Trainer']] }, { name: 'member', label: 'Member (if Member category)', optional: true, options: [['', 'Select member'], ...members.map<[string, string]>(m => [m.id, m.full_name + ' · ' + m.member_code])] }, { name: 'user', label: 'Staff / Trainer (if Staff/Trainer category)', optional: true, options: [['', 'Select personnel'], ...personnel.filter(p => p.role === 'staff' || p.role === 'trainer').map<[string, string]>(p => [p.user_id, p.full_name + ' (' + p.role + ')'])] }, { name: 'date', label: 'Date', type: 'date', value: todayLocal }, { name: 'status', label: 'Status', options: [['present', 'Present'], ['absent', 'Absent'], ['leave', 'Leave'], ['checked_in', 'Checked in'], ['checked_out', 'Checked out']] }, { name: 'reason', label: 'Reason (required, 5+ chars)' }]} submit={v => run(async () => { await act(gym.id, 'att_record', v); setModal(''); await load() }, 'Attendance recorded')} />}
      {modal === 'correct' && picked && <Fields label="Apply correction" fields={[{ name: 'status', label: 'Updated status', value: picked.status, options: [['corrected', 'Corrected'], ['present', 'Present'], ['absent', 'Absent'], ['leave', 'Leave'], ['checked_in', 'Checked in'], ['checked_out', 'Checked out']] }, { name: 'reason', label: 'Correction reason (required, 5+ chars)' }]} submit={v => run(async () => { await act(gym.id, 'att_correct', { id: picked.id, ...v }); setModal(''); setPicked(null); await load() }, 'Attendance corrected')} />}
    </Modal>}
  </>
}
