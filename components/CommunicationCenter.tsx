'use client'
import { Fragment, useCallback, useEffect, useMemo, useRef, useState, type FormEvent, type KeyboardEvent } from 'react'
import { AlertCircle, Archive, ArrowDown, ArrowLeft, Bell, Check, ChevronUp, Clock, Megaphone, MessageSquare, Plus, RefreshCw, Search, Send, Users } from 'lucide-react'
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
  client_key?: string
  _status?: 'sending' | 'sent' | 'failed'
  _error?: string
}
interface RenewalReqRow {
  id: string
  member_id: string
  requested_plan_id: string | null
  note: string
  status: 'open' | 'acknowledged' | 'completed' | 'cancelled'
  created_at: string
}
interface AnnouncementRow {
  id: string
  kind: 'announcement' | 'closure'
  message: string
  created_at: string
  recipients: number
  broadcast_key: string
}

const MSG_PAGE_SIZE = 50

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

function dateGroupLabel(iso: string, tz: string): string {
  const fmt = new Intl.DateTimeFormat('en-CA', { timeZone: tz })
  const day = fmt.format(new Date(iso))
  const today = fmt.format(new Date())
  const yesterday = fmt.format(new Date(Date.now() - 86400000))
  if (day === today) return 'Today'
  if (day === yesterday) return 'Yesterday'
  return formatDate(iso, tz)
}

function shortTime(iso: string, tz: string): string {
  try {
    return new Intl.DateTimeFormat('en-IN', { timeZone: tz, hour: '2-digit', minute: '2-digit' }).format(new Date(iso))
  } catch {
    return formatDateTime(iso, tz)
  }
}

export function CommunicationCenter(c: Context) {
  const { gym, role, focus, go } = c
  const isDesk = role === 'owner' || role === 'staff'
  const isMember = role === 'member'
  const isTrainer = role === 'trainer'
  const tz = gym.timezone || 'Asia/Kolkata'

  const [myId, setMyId] = useState('')
  const myIdRef = useRef('')
  const [tab, setTab] = useState<'inbox' | 'contacts' | 'announcements' | 'renewals'>(
    focus === 'announcements' ? 'announcements' : focus === 'contacts' && !isMember ? 'contacts' : focus === 'renewals' ? 'renewals' : 'inbox'
  )
  const [convs, setConvs] = useState<ConversationRow[]>([])
  const [unread, setUnread] = useState<Record<string, number>>({})
  const [inboxSummary, setInboxSummary] = useState({ totalConversations: 0, unreadConversations: 0, totalUnreadMessages: 0 })
  const [lastPreview, setLastPreview] = useState<Record<string, string>>({})
  const [selectedId, setSelectedId] = useState('')
  const selectedIdRef = useRef('')
  const [mobileThreadOpen, setMobileThreadOpen] = useState(false)
  const [messages, setMessages] = useState<MessageRow[]>([])
  const [hasOlder, setHasOlder] = useState(false)
  const [loadingOlder, setLoadingOlder] = useState(false)
  const [loadingMsgs, setLoadingMsgs] = useState(false)
  const [requests, setRequests] = useState<RenewalReqRow[]>([])
  const [announcements, setAnnouncements] = useState<AnnouncementRow[]>([])
  const [members, setMembers] = useState<Member[]>([])
  const [plans, setPlans] = useState<Plan[]>([])
  const [query, setQuery] = useState('')
  const [contactQuery, setContactQuery] = useState('')
  const [contactFilter, setContactFilter] = useState('all')
  const [category, setCategory] = useState('all')
  const [unreadOnly, setUnreadOnly] = useState(false)
  const [showArchived, setShowArchived] = useState(false)
  const [draft, setDraft] = useState('')
  const draftsRef = useRef<Record<string, string>>({})
  const [busy, setBusy] = useState(true)
  const [error, setError] = useState('')
  const [localNotice, setLocalNotice] = useState('')
  const [showScrollBtn, setShowScrollBtn] = useState(false)
  const [modal, setModal] = useState<'' | 'new' | 'renewal' | 'announcement'>('')
  const [newSubject, setNewSubject] = useState('')
  const [newCategory, setNewCategory] = useState<ConversationRow['category']>(isTrainer ? 'training' : 'support')
  const [newMemberId, setNewMemberId] = useState('')
  const [newBody, setNewBody] = useState('')
  const [newBusy, setNewBusy] = useState(false)
  const [reqPlanId, setReqPlanId] = useState('')
  const [reqNote, setReqNote] = useState('')
  const [reqBusy, setReqBusy] = useState(false)
  const [annKind, setAnnKind] = useState<'announcement' | 'closure'>('announcement')
  const [annBody, setAnnBody] = useState('')
  const [annBusy, setAnnBusy] = useState(false)
  const endRef = useRef<HTMLDivElement>(null)
  const logRef = useRef<HTMLDivElement>(null)
  const composerRef = useRef<HTMLTextAreaElement>(null)

  useEffect(() => {
    selectedIdRef.current = selectedId
  }, [selectedId])

  useEffect(() => {
    void browser().auth.getUser().then(({ data }) => {
      if (data.user?.id) { myIdRef.current = data.user.id; setMyId(data.user.id) }
    })
  }, [])

  function flash(msg: string) {
    setLocalNotice(msg)
    setTimeout(() => setLocalNotice(cur => cur === msg ? '' : cur), 3500)
  }

  function selectConversation(cid: string, openMobile = true) {
    if (selectedIdRef.current && selectedIdRef.current !== cid) {
      draftsRef.current[selectedIdRef.current] = draft
    }
    setSelectedId(cid)
    selectedIdRef.current = cid
    setDraft(draftsRef.current[cid] || '')
    setShowScrollBtn(false)
    if (openMobile) setMobileThreadOpen(true)
  }

  const loadList = useCallback(async (showSpinner = true) => {
    if (showSpinner) setBusy(true)
    setError('')
    try {
      const db = browser()
      let cq = db.from('conversations').select('*').eq('gym_id', gym.id).order('last_message_at', { ascending: false }).limit(100)
      if (!showArchived) cq = cq.is('archived_at', null)
      const [cRes, uRes, sRes, mRes, pRes, rRes, aRes] = await Promise.all([
        cq,
        db.rpc('comm_unread_counts', { g: gym.id }),
        db.rpc('comm_inbox_summary', { g: gym.id }),
        db.from('member_directory').select('id,full_name,member_code,membership_status,end_date').eq('gym_id', gym.id).order('full_name'),
        db.from('plans').select('*').eq('gym_id', gym.id).eq('active', true).order('price'),
        db.from('member_renewal_requests').select('*').eq('gym_id', gym.id).order('created_at', { ascending: false }).limit(50),
        db.from('notification_jobs').select('id,kind,message,created_at,dedupe').eq('gym_id', gym.id).in('kind', ['announcement', 'closure']).order('created_at', { ascending: false }).limit(80),
      ])
      if (cRes.error) throw cRes.error
      if (mRes.error) throw mRes.error
      const list = (cRes.data || []) as ConversationRow[]
      setConvs(list)
      const unreadMap = Object.fromEntries(((uRes.data || []) as { conversation_id: string; unread_count: number }[]).map(x => [x.conversation_id, Number(x.unread_count || 0)]))
      setUnread(unreadMap)
      const sumRow = ((sRes.data || []) as { total_conversations: number; unread_conversations: number; total_unread_messages: number }[])[0]
      if (sumRow) {
        setInboxSummary({
          totalConversations: Number(sumRow.total_conversations || 0),
          unreadConversations: Number(sumRow.unread_conversations || 0),
          totalUnreadMessages: Number(sumRow.total_unread_messages || 0),
        })
      } else {
        const unreadConvs = list.filter(cv => (unreadMap[cv.id] || 0) > 0).length
        const unreadMsgs = Object.values(unreadMap).reduce((s, n) => s + (n || 0), 0)
        setInboxSummary({ totalConversations: list.length, unreadConversations: unreadConvs, totalUnreadMessages: unreadMsgs })
      }
      if (list.length > 0) {
        const { data: previewRows } = await db
          .from('messages')
          .select('conversation_id,body,created_at')
          .in('conversation_id', list.map(x => x.id))
          .order('created_at', { ascending: false })
          .limit(200)
        const pMap: Record<string, string> = {}
        for (const pr of (previewRows || []) as { conversation_id: string; body: string }[]) {
          if (!pMap[pr.conversation_id]) pMap[pr.conversation_id] = pr.body
        }
        setLastPreview(prev => ({ ...pMap, ...prev }))
      }
      setMembers((mRes.data || []) as Member[])
      setPlans((pRes.data || []) as Plan[])
      setRequests((rRes.data || []) as RenewalReqRow[])
      const annMap = new Map<string, AnnouncementRow>()
      for (const row of (aRes.data || []) as { id: string; kind: 'announcement' | 'closure'; message: string; created_at: string; dedupe?: string | null }[]) {
        const key = row.dedupe || `${row.kind}|${row.message}|${row.created_at.slice(0, 13)}`
        const existing = annMap.get(key)
        if (existing) { existing.recipients += 1; continue }
        annMap.set(key, { id: row.id, kind: row.kind, message: row.message || '', created_at: row.created_at, recipients: 1, broadcast_key: key })
      }
      setAnnouncements(Array.from(annMap.values()))
      setSelectedId(old => {
        const next = list.find(x => x.id === old)?.id || list[0]?.id || ''
        selectedIdRef.current = next
        return next
      })
    } catch (e) {
      setError(friendlyCommError(e))
    } finally {
      if (showSpinner) setBusy(false)
    }
  }, [gym.id, showArchived])

  useEffect(() => {
    let ok = true
    Promise.resolve().then(() => { if (ok) void loadList(true) })
    return () => { ok = false }
  }, [loadList])

  // Load LATEST 50 messages first (descending then reversed) with race-condition guard!
  const loadLatestMessages = useCallback(async (cid: string) => {
    if (!cid) { setMessages([]); setHasOlder(false); return }
    setLoadingMsgs(true)
    try {
      const db = browser()
      const { data, error: me } = await db
        .from('messages')
        .select('id,conversation_id,sender_id,sender_role,body,created_at,client_key')
        .eq('conversation_id', cid)
        .order('created_at', { ascending: false })
        .limit(MSG_PAGE_SIZE)
      if (selectedIdRef.current !== cid) return
      if (me) { setError(friendlyCommError(me)); return }
      const desc = (data || []) as MessageRow[]
      const asc = [...desc].reverse().map(m => ({ ...m, _status: 'sent' as const }))
      setMessages(asc)
      setHasOlder(desc.length === MSG_PAGE_SIZE)
      const last = asc[asc.length - 1]
      if (last) setLastPreview(prev => ({ ...prev, [cid]: last.body }))
      setUnread(prev => prev[cid] ? { ...prev, [cid]: 0 } : prev)
      void act(gym.id, 'comm_mark_read', { conversation_id: cid }).catch(() => {})
    } finally {
      if (selectedIdRef.current === cid) setLoadingMsgs(false)
    }
  }, [gym.id])

  useEffect(() => {
    let ok = true
    Promise.resolve().then(() => { if (ok) void loadLatestMessages(selectedId) })
    return () => { ok = false }
  }, [selectedId, loadLatestMessages])

  async function loadOlderMessages() {
    if (!selectedId || !messages.length || loadingOlder) return
    const oldest = messages[0].created_at
    const cid = selectedId
    setLoadingOlder(true)
    const el = logRef.current
    const prevHeight = el?.scrollHeight || 0
    try {
      const db = browser()
      const { data, error: oe } = await db
        .from('messages')
        .select('id,conversation_id,sender_id,sender_role,body,created_at,client_key')
        .eq('conversation_id', cid)
        .lt('created_at', oldest)
        .order('created_at', { ascending: false })
        .limit(MSG_PAGE_SIZE)
      if (selectedIdRef.current !== cid || oe) return
      const desc = (data || []) as MessageRow[]
      const olderAsc = [...desc].reverse()
      setHasOlder(desc.length === MSG_PAGE_SIZE)
      setMessages(prev => {
        const seen = new Set(prev.map(m => m.id))
        return [...olderAsc.filter(m => !seen.has(m.id)), ...prev]
      })
      requestAnimationFrame(() => {
        if (logRef.current) logRef.current.scrollTop += logRef.current.scrollHeight - prevHeight
      })
    } finally {
      setLoadingOlder(false)
    }
  }

  // Gym-scoped Realtime: live messages + unread counts for ALL conversations + new threads!
  useEffect(() => {
    const db = browser()
    const ch = db
      .channel(`comm-gym-${gym.id}`)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'messages', filter: `gym_id=eq.${gym.id}` }, (payload) => {
        const incoming = payload.new as MessageRow
        if (!incoming?.id || !incoming.conversation_id) return
        const cid = incoming.conversation_id
        setLastPreview(prev => ({ ...prev, [cid]: incoming.body }))
        setConvs(prev => prev.map(cv => cv.id === cid ? { ...cv, last_message_at: incoming.created_at, archived_at: null } : cv).sort((a, b) => b.last_message_at.localeCompare(a.last_message_at)))
        if (cid === selectedIdRef.current) {
          setMessages(prev => {
            if (prev.some(m => m.id === incoming.id)) return prev
            const optIdx = incoming.client_key ? prev.findIndex(m => m.client_key === incoming.client_key && m._status) : -1
            if (optIdx >= 0) {
              const copy = [...prev]
              copy[optIdx] = { ...incoming, _status: 'sent' }
              return copy
            }
            return [...prev, { ...incoming, _status: 'sent' }]
          })
          if (incoming.sender_id && incoming.sender_id !== myIdRef.current) {
            void act(gym.id, 'comm_mark_read', { conversation_id: cid }).catch(() => {})
          }
        } else if (incoming.sender_id && incoming.sender_id !== myIdRef.current) {
          setUnread(prev => ({ ...prev, [cid]: (prev[cid] || 0) + 1 }))
        }
      })
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'conversations', filter: `gym_id=eq.${gym.id}` }, (payload) => {
        const row = payload.new as ConversationRow
        if (!row?.id) return
        setConvs(prev => prev.some(x => x.id === row.id) ? prev : [row, ...prev])
      })
      .subscribe()
    return () => { void db.removeChannel(ch) }
  }, [gym.id])

  useEffect(() => {
    if (!showScrollBtn && !loadingOlder) endRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [messages.length, showScrollBtn, loadingOlder])

  function onLogScroll() {
    const el = logRef.current
    if (!el) return
    setShowScrollBtn(el.scrollHeight - el.scrollTop - el.clientHeight > 140)
  }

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
      if (unreadOnly && !(unread[x.id] > 0)) return false
      if (q && !x.subject.toLowerCase().includes(q) && !memberName(x.member_id).toLowerCase().includes(q)) return false
      return true
    })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [convs, category, unreadOnly, unread, query, members])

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
  const totalUnreadMessages = Object.values(unread).reduce((sum, n) => sum + (n || 0), 0)
  const unreadConversations = convs.filter(cv => (unread[cv.id] || 0) > 0).length
  const totalConversations = showArchived ? convs.length : (inboxSummary.totalConversations || convs.length)

  function openMemberChat(m: Member) {
    const existing = existingByMember.get(m.id)
    if (existing) {
      setTab('inbox')
      selectConversation(existing.id, true)
      return
    }
    setNewMemberId(m.id)
    setNewCategory(isTrainer ? 'training' : 'support')
    setNewSubject(`Chat with ${m.full_name}`)
    setNewBody('')
    setModal('new')
  }

  async function dispatchOptimisticMessage(convId: string, bodyText: string, clientKey: string) {
    const nowIso = new Date().toISOString()
    const tempId = `opt-${clientKey}`
    const senderUid = myIdRef.current || myId || 'me'
    if (selectedIdRef.current === convId) {
      setMessages(prev => {
        const existingIdx = prev.findIndex(m => m.client_key === clientKey)
        if (existingIdx >= 0) {
          const copy = [...prev]
          copy[existingIdx] = { ...copy[existingIdx], _status: 'sending', _error: undefined }
          return copy
        }
        return [...prev, { id: tempId, conversation_id: convId, sender_id: senderUid, sender_role: role, body: bodyText, created_at: nowIso, client_key: clientKey, _status: 'sending' }]
      })
    }
    setLastPreview(prev => ({ ...prev, [convId]: bodyText }))
    setConvs(prev => prev.map(cv => cv.id === convId ? { ...cv, last_message_at: nowIso, archived_at: null } : cv).sort((a, b) => b.last_message_at.localeCompare(a.last_message_at)))
    try {
      const res = await act(gym.id, 'comm_send_message', { conversation_id: convId, body: bodyText, client_key: clientKey })
      const persistedId = typeof res === 'string' ? res : tempId
      if (selectedIdRef.current === convId) {
        setMessages(prev => prev.map(m => m.client_key === clientKey ? { ...m, id: persistedId, _status: 'sent', _error: undefined } : m))
      }
    } catch (err) {
      const msg = friendlyCommError(err)
      if (selectedIdRef.current === convId) {
        setMessages(prev => prev.map(m => m.client_key === clientKey ? { ...m, _status: 'failed', _error: msg } : m))
      }
      setError(msg)
    }
  }

  async function sendMessage(e?: FormEvent) {
    e?.preventDefault()
    const bodyText = draft.trim()
    if (!activeConv || !bodyText) return
    const cid = activeConv.id
    setError('')
    setDraft('')
    delete draftsRef.current[cid]
    setShowScrollBtn(false)
    composerRef.current?.focus()
    await dispatchOptimisticMessage(cid, bodyText, crypto.randomUUID())
  }

  function onComposerKey(e: KeyboardEvent<HTMLTextAreaElement>) {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault()
      void sendMessage()
    }
  }

  async function createConversation(e: FormEvent) {
    e.preventDefault()
    if (!newSubject.trim() || !newBody.trim() || newBusy) return
    setNewBusy(true); setError('')
    try {
      const id = await act(gym.id, 'comm_create_conversation', {
        subject: newSubject.trim(),
        category: newCategory,
        member_id: isMember ? undefined : (newMemberId || undefined),
        body: newBody.trim(),
        client_key: crypto.randomUUID(),
      })
      setModal(''); setNewSubject(''); setNewBody(''); setNewMemberId('')
      setTab('inbox')
      await loadList(false)
      if (typeof id === 'string') selectConversation(id, true)
      flash('Message sent')
    } catch (err) {
      setError(friendlyCommError(err))
    } finally {
      setNewBusy(false)
    }
  }

  async function archiveOrRestore(convId: string, restore: boolean) {
    setError('')
    try {
      await act(gym.id, restore ? 'comm_restore' : 'comm_archive', { conversation_id: convId })
      const archivedAt = restore ? null : new Date().toISOString()
      setConvs(prev => prev.map(cv => cv.id === convId ? { ...cv, archived_at: archivedAt } : cv))
      flash(restore ? 'Conversation restored' : 'Conversation archived')
    } catch (err) {
      setError(friendlyCommError(err))
    }
  }

  async function submitRenewalRequest(e: FormEvent) {
    e.preventDefault()
    if (reqBusy) return
    setReqBusy(true); setError('')
    try {
      await act(gym.id, 'comm_request_renewal', { plan_id: reqPlanId || undefined, note: reqNote.trim() })
      setModal(''); setReqPlanId(''); setReqNote('')
      await loadList(false)
      flash('Renewal request submitted (payment confirmation is still required to activate)')
    } catch (err) {
      setError(friendlyCommError(err))
    } finally {
      setReqBusy(false)
    }
  }

  async function resolveRenewal(reqId: string, status: 'acknowledged' | 'completed') {
    setError('')
    try {
      await act(gym.id, 'comm_resolve_renewal_request', { request_id: reqId, status })
      setRequests(prev => prev.map(r => r.id === reqId ? { ...r, status } : r))
      flash(status === 'acknowledged' ? 'Request acknowledged' : 'Request marked completed')
    } catch (err) {
      setError(friendlyCommError(err))
    }
  }

  async function sendContactReminder(memberId: string) {
    setError('')
    try {
      await act(gym.id, 'comm_send_renewal_reminder', { member_id: memberId })
      flash('Renewal reminder queued')
    } catch (err) {
      setError(friendlyCommError(err))
    }
  }

  async function postAnnouncement(e: FormEvent) {
    e.preventDefault()
    if (!annBody.trim() || annBusy) return
    setAnnBusy(true); setError('')
    try {
      await act(gym.id, annKind, { key: crypto.randomUUID(), message: annBody.trim() })
      setAnnBody(''); setModal('')
      await loadList(false)
      flash('Announcement published and queued for members')
    } catch (err) {
      setError(friendlyCommError(err))
    } finally {
      setAnnBusy(false)
    }
  }

  return <>
    <div className="eyebrow"><MessageSquare size={14} /> {gym.name}</div>
    <div className="titlebar">
      <div>
        <h1>Communication Center</h1>
        <p>{isMember ? 'Real-time messages with your gym team, announcements, and renewal requests.' : isTrainer ? 'Private messages with assigned members and gym announcements.' : 'Instant real-time inbox, searchable contacts, announcements, and renewal requests.'}</p>
      </div>
      <div className="actions">
        <button type="button" className="subtle" onClick={() => void loadList(true)}><RefreshCw size={15} />Refresh</button>
        {isDesk && <button type="button" className="subtle" onClick={() => setModal('announcement')}><Megaphone size={15} />Post announcement</button>}
        {isMember && <button type="button" className="subtle" onClick={() => setModal('renewal')}><RefreshCw size={15} />Request renewal</button>}
        <button type="button" className="primary" onClick={() => {
          if (isMember && convs.length > 0) { setTab('inbox'); selectConversation(convs[0].id, true); return }
          setNewMemberId(''); setNewSubject(''); setNewBody(''); setModal('new')
        }}><Plus size={15} />New message</button>
      </div>
    </div>

    {error && <div role="alert" className="error"><div className="split" style={{ marginBottom: 0 }}><span>{error}</span><button type="button" className="subtle" onClick={() => void loadList(true)}>Retry</button></div></div>}
    {localNotice && <div role="status" className="notice">{localNotice}</div>}

    <div className="seg-nav" role="tablist" aria-label="Communication sections">
      <button role="tab" aria-selected={tab === 'inbox'} className={tab === 'inbox' ? 'active' : ''} onClick={() => { setTab('inbox'); setMobileThreadOpen(false) }}>Inbox ({totalConversations}){unreadConversations > 0 ? ` · ${unreadConversations} unread` : ''}</button>
      {!isMember && <button role="tab" aria-selected={tab === 'contacts'} className={tab === 'contacts' ? 'active' : ''} onClick={() => setTab('contacts')}><Users size={14} />Contacts ({members.length})</button>}
      <button role="tab" aria-selected={tab === 'announcements'} className={tab === 'announcements' ? 'active' : ''} onClick={() => setTab('announcements')}><Bell size={14} />Announcements ({announcements.length})</button>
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
            <button type="button" className="subtle" onClick={() => void sendContactReminder(m.id)}>{isTrainer ? 'Remind Member' : 'Remind'}</button>
            <button type="button" className="primary" onClick={() => openMemberChat(m)}><MessageSquare size={14} />{cv ? 'Open chat' : 'Message'}</button>
          </div>
        </div>
      })}
    </article> : tab === 'announcements' ? <article>
      <div className="split">
        <h2>Gym Announcements</h2>
        {isDesk && <button type="button" className="primary" onClick={() => setModal('announcement')}><Megaphone size={15} />Post announcement</button>}
      </div>
      {announcements.length === 0 ? <Empty>No announcements posted yet.</Empty> : announcements.map(a => (
        <div className="record" key={a.broadcast_key}>
          <div>
            <b>{a.kind === 'closure' ? 'Gym closure notice' : 'Gym announcement'}</b> <span className="pill">{a.recipients} {a.recipients === 1 ? 'recipient' : 'recipients'}</span>
            <small>{formatDateTime(a.created_at, tz)}</small>
            <p className="comm-ann-body">{a.message}</p>
          </div>
        </div>
      ))}
    </article> : tab === 'renewals' ? <article>
      <div className="split">
        <h2>Renewal requests</h2>
        {isMember && <button type="button" className="primary" onClick={() => setModal('renewal')}>Request renewal</button>}
      </div>
      {requests.length === 0 ? <Empty>No renewal requests yet.</Empty> : requests.map(r => (
        <div className="record" key={r.id}>
          <div>
            <b>{memberName(r.member_id)} · {planLabel(r.requested_plan_id)}</b> <Pill value={r.status} />
            <small>{formatDateTime(r.created_at, tz)}{r.note ? ` · ${r.note}` : ''}</small>
          </div>
          {isDesk && r.status === 'open' && <div className="actions">
            <button type="button" className="subtle" onClick={() => void resolveRenewal(r.id, 'acknowledged')}>Acknowledge</button>
            <button type="button" className="primary" onClick={() => go('payments', r.member_id)}>Record payment</button>
          </div>}
          {isDesk && r.status === 'acknowledged' && <div className="actions">
            <button type="button" className="primary" onClick={() => go('payments', r.member_id)}>Record payment</button>
            <button type="button" className="subtle" onClick={() => void resolveRenewal(r.id, 'completed')}>Mark completed</button>
          </div>}
        </div>
      ))}
    </article> : <div className={'go-chat-shell' + (mobileThreadOpen ? ' is-thread-open' : '')}>
      <div className="go-chat-sidebar" role="region" aria-label="Conversations">
        <div className="go-chat-search">
          <label><Search size={14} /><input aria-label="Search conversations" placeholder="Search subject or member…" value={query} onChange={e => setQuery(e.target.value)} /></label>
          <select aria-label="Filter category" value={category} onChange={e => setCategory(e.target.value)}>
            <option value="all">All categories</option>
            <option value="general">General</option>
            <option value="support">Support</option>
            <option value="training">Training</option>
            <option value="renewal">Renewal</option>
            <option value="payment">Payment</option>
          </select>
          <div className="comm-toggles">
            <label className="inline-check"><input type="checkbox" checked={unreadOnly} onChange={e => setUnreadOnly(e.target.checked)} />Unread ({unreadConversations})</label>
            {isDesk && <label className="inline-check"><input type="checkbox" checked={showArchived} onChange={e => setShowArchived(e.target.checked)} />Archived</label>}
            {totalUnreadMessages > 0 && <small className="sub">{totalUnreadMessages} unread {totalUnreadMessages === 1 ? 'msg' : 'msgs'}</small>}
          </div>
        </div>
        <div className="go-chat-list">
          {filteredConvs.length === 0 ? <Empty>No conversations match.{!isMember ? ' Open Contacts to start a chat.' : ''}</Empty> : filteredConvs.map(cv => {
            const uc = unread[cv.id] || 0
            const preview = lastPreview[cv.id]
            const displayName = memberName(cv.member_id)
            return <button key={cv.id} type="button" className={'go-chat-row' + (cv.id === selectedId ? ' is-selected' : '')} onClick={() => selectConversation(cv.id, true)}>
              <span className="avatar" aria-hidden="true">{initials(displayName)}</span>
              <span className="go-chat-row-body">
                <span className="go-chat-row-top">
                  <b>{cv.member_id ? displayName : cv.subject}</b>
                  <small>{dateGroupLabel(cv.last_message_at, tz) === 'Today' ? shortTime(cv.last_message_at, tz) : formatDate(cv.last_message_at, tz).slice(0, 5)}</small>
                </span>
                <span className="go-chat-row-bottom">
                  <small>{preview ? preview.slice(0, 48) : cv.subject}</small>
                  {cv.archived_at ? <Pill value="archived" /> : uc > 0 ? <span className="go-unread-pill" aria-label={`${uc} unread`}>{uc}</span> : null}
                </span>
              </span>
            </button>
          })}
        </div>
      </div>

      <div className="go-chat-pane" role="region" aria-label="Conversation">
        {!activeConv ? <Empty>Select a conversation or open Contacts to start a message.</Empty> : <>
          <div className="go-chat-header">
            <div className="go-chat-header-id">
              <button type="button" className="iconbtn mobile" aria-label="Back to inbox" onClick={() => setMobileThreadOpen(false)}><ArrowLeft size={16} /></button>
              <span className="avatar" aria-hidden="true">{initials(memberName(activeConv.member_id))}</span>
              <div style={{ minWidth: 0 }}>
                <b>{activeConv.member_id ? memberName(activeConv.member_id) : activeConv.subject}</b>
                <small>{activeConv.member_id ? activeConv.subject : 'Gym team'} · {activeConv.category}</small>
              </div>
            </div>
            {isDesk && !activeConv.archived_at && <button type="button" className="subtle" onClick={() => void archiveOrRestore(activeConv.id, false)}><Archive size={14} />Archive</button>}
            {isDesk && activeConv.archived_at && <button type="button" className="subtle" onClick={() => void archiveOrRestore(activeConv.id, true)}>Restore</button>}
          </div>

          <div className="go-chat-log" role="log" aria-live="polite" ref={logRef} onScroll={onLogScroll}>
            {hasOlder && <button type="button" className="subtle go-load-older" disabled={loadingOlder} onClick={() => void loadOlderMessages()}><ChevronUp size={14} />{loadingOlder ? 'Loading…' : 'Load older messages'}</button>}
            {loadingMsgs && messages.length === 0 ? <Skeleton rows={3} label="Loading messages…" /> : messages.length === 0 ? <Empty>No messages in this thread yet.</Empty> : messages.map((m, idx) => {
              const prevDay = idx > 0 ? dateGroupLabel(messages[idx - 1].created_at, tz) : ''
              const currDay = dateGroupLabel(m.created_at, tz)
              const showSep = currDay !== prevDay
              const isMine = myId ? m.sender_id === myId : m.sender_role === role
              const prevSameSender = idx > 0 && !showSep && messages[idx - 1].sender_id === m.sender_id
              return <Fragment key={m.client_key || m.id}>
                {showSep && <div className="comm-date-sep"><span>{currDay}</span></div>}
                <div className={'go-bubble ' + (isMine ? 'is-mine' : 'is-theirs') + (prevSameSender ? ' is-grouped' : '') + (m._status === 'failed' ? ' is-failed' : '')}>
                  {!isMine && !prevSameSender && <small className="go-bubble-sender">{m.sender_role}</small>}
                  <div className="go-bubble-text">{m.body}</div>
                  <div className="go-bubble-meta">
                    <span>{shortTime(m.created_at, tz)}</span>
                    {isMine && m._status === 'sending' && <span className="comm-msg-state"><Clock size={11} />Sending…</span>}
                    {isMine && m._status === 'sent' && <span className="comm-msg-state"><Check size={11} />Sent</span>}
                    {m._status === 'failed' && <span className="comm-msg-state"><AlertCircle size={11} />Failed <button type="button" className="textbtn" onClick={() => m.client_key && void dispatchOptimisticMessage(m.conversation_id, m.body, m.client_key)}>Retry</button></span>}
                  </div>
                </div>
              </Fragment>
            })}
            <div ref={endRef} />
          </div>

          {showScrollBtn && <button type="button" className="subtle comm-scroll-btn" onClick={() => { setShowScrollBtn(false); endRef.current?.scrollIntoView({ behavior: 'smooth' }) }}><ArrowDown size={14} />Latest</button>}
          <form className="go-chat-composer" onSubmit={sendMessage}>
            <textarea ref={composerRef} className="comm-textarea" rows={1} aria-label="Message reply" placeholder="Write a message…" value={draft} onChange={e => { setDraft(e.target.value); if (selectedIdRef.current) draftsRef.current[selectedIdRef.current] = e.target.value }} onKeyDown={onComposerKey} maxLength={2000} />
            <button type="submit" className="primary" disabled={!draft.trim()}><Send size={15} />Send</button>
          </form>
        </>}
      </div>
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
        <button className="primary" type="submit" disabled={newBusy}>{newBusy ? 'Sending…' : 'Send message'}</button>
      </form>
    </Modal>}

    {modal === 'announcement' && <Modal title="Post gym announcement" close={() => setModal('')}>
      <form className="fields" onSubmit={postAnnouncement}>
        <label>Update category
          <select value={annKind} onChange={e => setAnnKind(e.target.value as 'announcement' | 'closure')}>
            <option value="announcement">Gym announcement</option>
            <option value="closure">Gym closure notice</option>
          </select>
        </label>
        <label>Message for members<textarea required maxLength={500} rows={4} value={annBody} onChange={e => setAnnBody(e.target.value)} placeholder="Share an update with your gym members…" /></label>
        <button className="primary" type="submit" disabled={annBusy}>{annBusy ? 'Publishing…' : 'Publish announcement'}</button>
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
        <button className="primary" type="submit" disabled={reqBusy}>{reqBusy ? 'Submitting…' : 'Submit renewal request'}</button>
      </form>
    </Modal>}
  </>
}
