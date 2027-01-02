'use client'
import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import { Archive, ArrowLeft, Bell, MessageSquare, Plus, RefreshCw, Search, Send, Users } from 'lucide-react'
import { act, browser } from '@/lib/browser'
import { formatDate, formatDateTime } from '@/lib/date'
import { money } from '@/lib/domain'
import type { Context, Member, Plan } from '@/lib/model'
import { Empty, Modal, Pill, Skeleton } from './Common'

interface ConversationRow {
  id: string
  member_id: string | null
  category: 'general' | 'support' | 'training' | 'renewal' | 'payment'
  subject: string
  created_by: string
  archived_at: string | null
  last_message_at: string
  created_at: string
}
interface MessageRow {
  id: string
  conversation_id: string
  sender_id: string
  sender_role: string
  body: string
  created_at: string
}
interface RenewalReqRow {
  id: string
  member_id: string
  requested_plan_id: string | null
  note: string
  status: 'open' | 'acknowledged' | 'completed' | 'cancelled'
  created_at: string
}

function friendlyCommError(err: unknown): string {
  const msg = String((err as { message?: string })?.message || err || '')
  if (/schema cache|PGRST205|relation .* does not exist|could not find the table|could not find the function/i.test(msg)) {
    return 'Messages are temporarily unavailable on this environment. Please try again shortly.'
  }
  if (/failed to fetch|network|offline/i.test(msg)) {
    return 'Network unavailable. Check your connection and tap Refresh to retry.'
  }
  if (/invalid request/i.test(msg)) {
    return 'Messaging action is unavailable on this server version. Please refresh or update the app backend.'
  }
  return msg || 'Unable to load Communication Center. Please try again.'
}

export function CommunicationCenter(c: Context) {
  const { gym, role, go, run, revision } = c
  const isDesk = role === 'owner' || role === 'staff'
  const isMember = role === 'member'
  const isTrainer = role === 'trainer'
  const tz = gym.timezone || 'Asia/Kolkata'

  const [tab, setTab] = useState<'inbox' | 'contacts' | 'renewals'>('inbox')
  const [convs, setConvs] = useState<ConversationRow[]>([])
  const [unread, setUnread] = useState<Record<string, number>>({})
  const [selectedId, setSelectedId] = useState('')
  const [mobileThreadOpen, setMobileThreadOpen] = useState(false)
  const [messages, setMessages] = useState<MessageRow[]>([])
  const [requests, setRequests] = useState<RenewalReqRow[]>([])
  const [members, setMembers] = useState<Member[]>([])
  const [plans, setPlans] = useState<Plan[]>([])
  const [query, setQuery] = useState('')
  const [contactQuery, setContactQuery] = useState('')
  const [contactFilter, setContactFilter] = useState('all')
  const [category, setCategory] = useState('all')
  const [showArchived, setShowArchived] = useState(false)
  const [draft, setDraft] = useState('')
  const [busy, setBusy] = useState(true)
  const [sending, setSending] = useState(false)
  const [error, setError] = useState('')
  const [modal, setModal] = useState<'' | 'new' | 'renewal'>('')
  const [newSubject, setNewSubject] = useState('')
  const [newCategory, setNewCategory] = useState<ConversationRow['category']>(isTrainer ? 'training' : 'support')
  const [newMemberId, setNewMemberId] = useState('')
  const [newBody, setNewBody] = useState('')
  const [reqPlanId, setReqPlanId] = useState('')
  const [reqNote, setReqNote] = useState('')
  const endRef = useRef<HTMLDivElement>(null)

  const loadList = useCallback(async () => {
    setBusy(true); setError('')
    try {
      const db = browser()
      let cq = db.from('conversations').select('*').eq('gym_id', gym.id).order('last_message_at', { ascending: false }).limit(100)
      if (!showArchived) cq = cq.is('archived_at', null)
      const [cRes, uRes, mRes, pRes, rRes] = await Promise.all([
        cq,
        db.rpc('comm_unread_counts', { g: gym.id }),
        db.from('member_directory').select('id,full_name,member_code,membership_status,end_date').eq('gym_id', gym.id).order('full_name'),
        db.from('plans').select('*').eq('gym_id', gym.id).eq('active', true).order('price'),
        db.from('member_renewal_requests').select('*').eq('gym_id', gym.id).order('created_at', { ascending: false }).limit(50),
      ])
      if (cRes.error) throw cRes.error
      if (mRes.error) throw mRes.error
      const list = (cRes.data || []) as ConversationRow[]
      setConvs(list)
      setUnread(Object.fromEntries(((uRes.data || []) as { conversation_id: string; unread_count: number }[]).map(x => [x.conversation_id, Number(x.unread_count || 0)])))
      setMembers((mRes.data || []) as Member[])
      setPlans((pRes.data || []) as Plan[])
      setRequests((rRes.data || []) as RenewalReqRow[])
      setSelectedId(old => list.find(x => x.id === old)?.id || list[0]?.id || '')
    } catch (e) {
      setError(friendlyCommError(e))
    } finally {
      setBusy(false)
    }
  }, [gym.id, showArchived])

  useEffect(() => { let ok = true; Promise.resolve().then(() => { if (ok) void loadList() }); return () => { ok = false } }, [loadList, revision])

  const loadMessages = useCallback(async (cid: string) => {
    if (!cid) { setMessages([]); return }
    const db = browser()
    const { data, error: me } = await db.from('messages').select('*').eq('conversation_id', cid).order('created_at', { ascending: true }).limit(200)
    if (me) { setError(friendlyCommError(me)); return }
    setMessages((data || []) as MessageRow[])
    void act(gym.id, 'comm_mark_read', { conversation_id: cid }).catch(() => {})
  }, [gym.id])

  useEffect(() => { let ok = true; Promise.resolve().then(() => { if (ok) void loadMessages(selectedId) }); return () => { ok = false } }, [selectedId, loadMessages])
  useEffect(() => {
    if (!selectedId) return
    const db = browser()
    const ch = db
      .channel(`comm-msg-${selectedId}`)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'messages', filter: `conversation_id=eq.${selectedId}` }, () => {
        void loadMessages(selectedId)
        void loadList()
      })
      .subscribe()
    return () => { void db.removeChannel(ch) }
  }, [selectedId, loadMessages, loadList])
  useEffect(() => { endRef.current?.scrollIntoView({ behavior: 'smooth' }) }, [messages.length])

  const memberName = (id: string | null) => id ? (members.find(m => m.id === id)?.full_name || 'Member') : 'Gym team'
  const initials = (name: string) => name.split(' ').map(n => n[0]).filter(Boolean).slice(0, 2).join('').toUpperCase() || 'M'
  const planLabel = (id: string | null) => {
    const p = plans.find(x => x.id === id)
    return p ? `${p.name} · ${money(p.price)}` : 'General renewal inquiry'
  }

  const existingByMember = useMemo(() => {
    const map = new Map<string, ConversationRow>()
    for (const cv of convs) {
      if (cv.member_id && !cv.archived_at && !map.has(cv.member_id)) map.set(cv.member_id, cv)
    }
    return map
  }, [convs])

  const filteredConvs = useMemo(() => {
    const q = query.trim().toLowerCase()
    return convs.filter(x => {
      if (category !== 'all' && x.category !== category) return false
      if (q && !x.subject.toLowerCase().includes(q) && !memberName(x.member_id).toLowerCase().includes(q)) return false
      return true
    })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [convs, category, query, members])

  const filteredContacts = useMemo(() => {
    const q = contactQuery.trim().toLowerCase()
    return members.filter(m => {
      if (contactFilter === 'active' && !['active', 'expiring'].includes(m.membership_status)) return false
      if (contactFilter === 'expiring' && m.membership_status !== 'expiring') return false
      if (contactFilter === 'expired' && m.membership_status !== 'expired') return false
      if (contactFilter === 'threads' && !existingByMember.has(m.id)) return false
      if (q && !m.full_name.toLowerCase().includes(q) && !m.member_code.toLowerCase().includes(q)) return false
      return true
    })
  }, [members, contactQuery, contactFilter, existingByMember])

  const activeConv = convs.find(x => x.id === selectedId) || null
  const openRenewalsCount = requests.filter(r => r.status === 'open').length

  function openMemberChat(m: Member) {
    const existing = existingByMember.get(m.id)
    if (existing) {
      setSelectedId(existing.id)
      setTab('inbox')
      setMobileThreadOpen(true)
      return
    }
    setNewMemberId(m.id)
    setNewCategory(isTrainer ? 'training' : 'support')
    setNewSubject(`Chat with ${m.full_name}`)
    setNewBody('')
    setModal('new')
  }

  async function sendMessage(e: FormEvent) {
    e.preventDefault()
    if (!activeConv || !draft.trim() || sending) return
    setSending(true); setError('')
    try {
      await act(gym.id, 'comm_send_message', { conversation_id: activeConv.id, body: draft.trim(), client_key: crypto.randomUUID() })
      setDraft('')
      await loadMessages(activeConv.id)
      await loadList()
    } catch (err) {
      setError(friendlyCommError(err))
    } finally {
      setSending(false)
    }
  }

  async function createConversation(e: FormEvent) {
    e.preventDefault()
    if (!newSubject.trim() || !newBody.trim()) return
    await run(async () => {
      const id = await act(gym.id, 'comm_create_conversation', {
        subject: newSubject.trim(),
        category: newCategory,
        member_id: isMember ? undefined : (newMemberId || undefined),
        body: newBody.trim(),
        client_key: crypto.randomUUID(),
      })
      setModal(''); setNewSubject(''); setNewBody(''); setNewMemberId('')
      setTab('inbox')
      await loadList()
      if (typeof id === 'string') { setSelectedId(id); setMobileThreadOpen(true) }
    }, 'Message sent')
  }

  async function submitRenewalRequest(e: FormEvent) {
    e.preventDefault()
    await run(async () => {
      await act(gym.id, 'comm_request_renewal', { plan_id: reqPlanId || undefined, note: reqNote.trim() })
      setModal(''); setReqPlanId(''); setReqNote('')
      await loadList()
    }, 'Renewal request submitted (payment confirmation is still required to activate)')
  }

  return <>
    <div className="eyebrow"><MessageSquare size={14} /> {gym.name}</div>
    <div className="titlebar">
      <div>
        <h1>Communication Center</h1>
        <p>{isMember ? 'Message your gym team, track renewal requests, and stay updated.' : isTrainer ? 'Private messages with your assigned members.' : 'Unified inbox, member contacts, and renewal requests.'}</p>
      </div>
      <div className="actions">
        <button type="button" className="subtle" onClick={() => void loadList()}><RefreshCw size={15} />Refresh</button>
        {isDesk && <button className="subtle" onClick={() => go('notifications')}><Bell size={15} />Announcements</button>}
        {isMember && <button className="subtle" onClick={() => setModal('renewal')}><RefreshCw size={15} />Request renewal</button>}
        <button className="primary" onClick={() => { setNewMemberId(''); setNewSubject(''); setNewBody(''); setModal('new') }}><Plus size={15} />New message</button>
      </div>
    </div>

    {error && <div role="alert" className="error"><div className="split" style={{ marginBottom: 0 }}><span>{error}</span><button type="button" className="subtle" onClick={() => void loadList()}>Retry</button></div></div>}

    <div className="seg-nav" role="tablist" aria-label="Communication sections">
      <button role="tab" aria-selected={tab === 'inbox'} className={tab === 'inbox' ? 'active' : ''} onClick={() => { setTab('inbox'); setMobileThreadOpen(false) }}>Inbox ({convs.length})</button>
      {!isMember && <button role="tab" aria-selected={tab === 'contacts'} className={tab === 'contacts' ? 'active' : ''} onClick={() => setTab('contacts')}><Users size={14} />Contacts ({members.length})</button>}
      {(isDesk || isMember) && <button role="tab" aria-selected={tab === 'renewals'} className={tab === 'renewals' ? 'active' : ''} onClick={() => setTab('renewals')}>Renewal requests{openRenewalsCount > 0 ? ` (${openRenewalsCount})` : ''}</button>}
    </div>

    {busy ? <Skeleton rows={5} label="Loading conversations…" /> : tab === 'contacts' ? <article>
      <div className="filters">
        <label><Search size={15} /><input aria-label="Search contacts" placeholder="Search member name or ID…" value={contactQuery} onChange={e => setContactQuery(e.target.value)} /></label>
        <select aria-label="Filter contacts" value={contactFilter} onChange={e => setContactFilter(e.target.value)}>
          <option value="all">All authorized contacts</option>
          <option value="active">Active members</option>
          <option value="expiring">Expiring soon</option>
          <option value="expired">Expired</option>
          <option value="threads">With active conversation</option>
        </select>
      </div>
      {filteredContacts.length === 0 ? <Empty>No authorized contacts match this filter.</Empty> : filteredContacts.map(m => {
        const cv = existingByMember.get(m.id)
        const uc = cv ? (unread[cv.id] || 0) : 0
        return <div className="record" key={m.id}>
          <span className="avatar" aria-hidden="true">{initials(m.full_name)}</span>
          <div>
            <b>{m.full_name}</b> <Pill value={m.membership_status} />{uc > 0 && <> <span className="badge-count">{uc} unread</span></>}
            <small>{m.member_code}{m.end_date ? ` · Valid through ${formatDate(m.end_date, tz)}` : ''}{cv ? ` · Active thread: ${cv.subject}` : ''}</small>
          </div>
          <div className="actions">
            <button type="button" className="subtle" onClick={() => run(() => act(gym.id, 'comm_send_renewal_reminder', { member_id: m.id }), 'Renewal reminder queued')}>{isTrainer ? 'Remind Member' : 'Remind'}</button>
            <button type="button" className="primary" onClick={() => openMemberChat(m)}><MessageSquare size={14} />{cv ? 'Open chat' : 'Message'}</button>
          </div>
        </div>
      })}
    </article> : tab === 'renewals' ? <article>
      <div className="split">
        <h2>Renewal requests</h2>
        {isMember && <button className="primary" onClick={() => setModal('renewal')}>Request renewal</button>}
      </div>
      {requests.length === 0 ? <Empty>No renewal requests yet.</Empty> : requests.map(r => (
        <div className="record" key={r.id}>
          <div>
            <b>{memberName(r.member_id)} · {planLabel(r.requested_plan_id)}</b> <Pill value={r.status} />
            <small>{formatDateTime(r.created_at, tz)}{r.note ? ` · ${r.note}` : ''}</small>
          </div>
          {isDesk && r.status === 'open' && <div className="actions">
            <button className="subtle" onClick={() => run(async () => { await act(gym.id, 'comm_resolve_renewal_request', { request_id: r.id, status: 'acknowledged' }); await loadList() }, 'Request acknowledged')}>Acknowledge</button>
            <button className="primary" onClick={() => go('payments', r.member_id)}>Record payment</button>
          </div>}
          {isDesk && r.status === 'acknowledged' && <div className="actions">
            <button className="primary" onClick={() => go('payments', r.member_id)}>Record payment</button>
            <button className="subtle" onClick={() => run(async () => { await act(gym.id, 'comm_resolve_renewal_request', { request_id: r.id, status: 'completed' }); await loadList() }, 'Request marked completed')}>Mark completed</button>
          </div>}
        </div>
      ))}
    </article> : <div className={'sim-layout' + (mobileThreadOpen ? ' thread-open' : '')}>
      <div className="sim-list" role="region" aria-label="Conversations">
        <div className="filters" style={{ marginBottom: 8 }}>
          <label><Search size={14} /><input aria-label="Search conversations" placeholder="Search subject or member…" value={query} onChange={e => setQuery(e.target.value)} /></label>
          <select aria-label="Filter category" value={category} onChange={e => setCategory(e.target.value)}>
            <option value="all">All categories</option>
            <option value="general">General</option>
            <option value="support">Support</option>
            <option value="training">Training</option>
            <option value="renewal">Renewal</option>
            <option value="payment">Payment</option>
          </select>
        </div>
        {isDesk && <label className="inline-check" style={{ marginBottom: 8 }}><input type="checkbox" checked={showArchived} onChange={e => setShowArchived(e.target.checked)} />Show archived</label>}
        {filteredConvs.length === 0 ? <Empty>No conversations yet.{!isMember ? ' Open Contacts to message a member.' : ''}</Empty> : filteredConvs.map(cv => {
          const uc = unread[cv.id] || 0
          return <button key={cv.id} type="button" className={'sim-member' + (cv.id === selectedId ? ' selected' : '')} onClick={() => { setSelectedId(cv.id); setMobileThreadOpen(true) }}>
            <span><b>{cv.subject}</b><small>{memberName(cv.member_id)} · {cv.category} · {formatDate(cv.last_message_at, tz)}</small></span>
            {cv.archived_at ? <Pill value="archived" /> : uc > 0 ? <span className="badge-count" aria-label={`${uc} unread`}>{uc}</span> : null}
          </button>
        })}
      </div>

      <article className="sim-chat">
        {!activeConv ? <Empty>Select a conversation or open Contacts to start a message.</Empty> : <>
          <div className="sim-header">
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <button type="button" className="iconbtn mobile" aria-label="Back to inbox" onClick={() => setMobileThreadOpen(false)}><ArrowLeft size={16} /></button>
              <div>
                <b>{activeConv.subject}</b>
                <small>{memberName(activeConv.member_id)} · {activeConv.category}</small>
              </div>
            </div>
            {isDesk && !activeConv.archived_at && <button type="button" className="subtle" onClick={() => run(async () => { await act(gym.id, 'comm_archive', { conversation_id: activeConv.id }); await loadList() }, 'Conversation archived')}><Archive size={14} />Archive</button>}
            {isDesk && activeConv.archived_at && <button type="button" className="subtle" onClick={() => run(async () => { await act(gym.id, 'comm_restore', { conversation_id: activeConv.id }); await loadList() }, 'Conversation restored')}>Restore</button>}
          </div>
          <div className="sim-messages" role="log" aria-live="polite">
            {messages.length === 0 ? <Empty>No messages in this thread yet.</Empty> : messages.map(m => (
              <div key={m.id} className={'sim-bubble ' + (m.sender_role === role ? 'inbound' : 'outbound')}>
                <small className="sim-sender">{m.sender_role}</small>
                <div className="sim-body">{m.body}</div>
                <div className="sim-meta"><span>{formatDateTime(m.created_at, tz)}</span></div>
              </div>
            ))}
            <div ref={endRef} />
          </div>
          <form className="sim-composer" onSubmit={sendMessage}>
            <input aria-label="Message reply" placeholder="Write a message…" value={draft} onChange={e => setDraft(e.target.value)} maxLength={2000} />
            <button className="primary" disabled={sending || !draft.trim()}><Send size={15} />Send</button>
          </form>
        </>}
      </article>
    </div>}

    {modal === 'new' && <Modal title="New message" close={() => setModal('')}>
      <form className="fields" onSubmit={createConversation}>
        <label>Category
          <select value={newCategory} onChange={e => setNewCategory(e.target.value as ConversationRow['category'])}>
            <option value="support">Support</option>
            <option value="training">Training</option>
            <option value="renewal">Renewal</option>
            <option value="payment">Payment</option>
            <option value="general">General</option>
          </select>
        </label>
        {!isMember && <label>{isTrainer ? 'Assigned member' : 'Member (optional)'}
          <select value={newMemberId} required={isTrainer} onChange={e => setNewMemberId(e.target.value)}>
            <option value="">{isTrainer ? 'Select assigned member…' : 'Gym team / internal'}</option>
            {members.map(m => <option key={m.id} value={m.id}>{m.full_name} · {m.member_code}</option>)}
          </select>
        </label>}
        <label>Subject<input required maxLength={160} value={newSubject} onChange={e => setNewSubject(e.target.value)} placeholder="e.g. Renewal question or workout check-in" /></label>
        <label>Message<textarea required maxLength={2000} rows={4} value={newBody} onChange={e => setNewBody(e.target.value)} placeholder="Write your message…" /></label>
        <button className="primary" type="submit">Send message</button>
      </form>
    </Modal>}

    {modal === 'renewal' && <Modal title="Request membership renewal" close={() => setModal('')}>
      <form className="fields" onSubmit={submitRenewalRequest}>
        <p className="hint">Submitting a renewal request notifies reception staff. Your membership is activated only after payment verification.</p>
        <label>Preferred plan (optional)
          <select value={reqPlanId} onChange={e => setReqPlanId(e.target.value)}>
            <option value="">Help me choose a plan</option>
            {plans.map(p => <option key={p.id} value={p.id}>{p.name} · {money(p.price)} ({p.duration_days} days)</option>)}
          </select>
        </label>
        <label>Note (optional)<textarea maxLength={500} rows={3} value={reqNote} onChange={e => setReqNote(e.target.value)} placeholder="Preferred start date or payment question" /></label>
        <button className="primary" type="submit">Submit renewal request</button>
      </form>
    </Modal>}
  </>
}
