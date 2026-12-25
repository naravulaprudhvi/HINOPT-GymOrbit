'use client'
import {useCallback,useEffect,useRef,useState,type FormEvent} from 'react'
import {Bell,CheckCheck,Download,RefreshCw,RotateCcw,Send,AlertCircle,MessageSquare} from 'lucide-react'
import {api} from '@/lib/browser'
import {money} from '@/lib/domain'
import type {Context} from '@/lib/model'
import {Empty,Pill} from './Common'

interface SimMember{id:string;full_name:string;member_code:string;phone:string;membership_status:string;days_remaining:number|null;end_date:string|null;plan_name:string|null}
interface SimButton{id:string;label:string}
interface SimMessage{id:string;direction:'inbound'|'outbound'|'system';sender_label:string;body:string;message_type:string;delivery_status:string;attempts:number;error_message:string|null;created_at:string;metadata:{buttons?:SimButton[];receipt_id?:string;receipt_no?:string;receipt_demo?:boolean;payment_id?:string;payment_status?:string;amount?:number;plan_name?:string}}

const QUICK_CHIPS:[string,string][]=[['menu','Menu'],['membership','Status'],['plans','Plans'],['renew','Renew'],['payments','Payments'],['receipts','Receipt'],['attendance','Attendance'],['workout','Workout'],['diet','Diet'],['trainer','Trainer'],['contact','Contact'],['సభ్యత్వం','తెలుగు']]

export function WhatsAppSimulator({gym,role,focus,go,refresh}:Context){
 const isDesk=role==='owner'||role==='staff'
 const [members,setMembers]=useState<SimMember[]>([])
 const [memberId,setMemberId]=useState(focus||'')
 const [messages,setMessages]=useState<SimMessage[]>([])
 const [input,setInput]=useState('')
 const [bucket,setBucket]=useState<'all'|'7'|'3'|'0'|'expired'>('all')
 const [simulateFailure,setSimulateFailure]=useState(false)
 const [busy,setBusy]=useState(true)
 const [sending,setSending]=useState(false)
 const [error,setError]=useState('')
 const [notice,setNotice]=useState('')
 const endRef=useRef<HTMLDivElement>(null)
 const abortRef=useRef<AbortController|null>(null)

 const load=useCallback(async(targetMember?:string)=>{
  abortRef.current?.abort()
  const ctrl=new AbortController()
  abortRef.current=ctrl
  setError('')
  try{
   const q=new URLSearchParams({gym:gym.id})
   if(targetMember)q.set('member',targetMember)
   const res=await api('/api/whatsapp/simulator?'+q.toString(),undefined,ctrl.signal)
   const data=await res.json()
   if(ctrl.signal.aborted)return
   setMembers(data.members||[])
   const active=targetMember||data.selectedMemberId||''
   setMemberId(active)
   setMessages(data.messages||[])
  }catch(e){
   if((e as Error).name==='AbortError'||ctrl.signal.aborted)return
   setError((e as Error).message)
  }finally{
   if(!ctrl.signal.aborted)setBusy(false)
  }
 },[gym.id])

 useEffect(()=>{queueMicrotask(()=>{void load(focus||undefined)});return()=>{abortRef.current?.abort()}},[load,focus])
 useEffect(()=>{endRef.current?.scrollIntoView({behavior:'smooth'})},[messages.length])

 async function downloadReceipt(id:string){
  try{
   const r=await api('/api/receipt/'+id)
   const a=document.createElement('a')
   a.href=URL.createObjectURL(await r.blob())
   a.download='demo-receipt-'+id+'.pdf'
   a.click()
   setTimeout(()=>URL.revokeObjectURL(a.href),1000)
   setNotice('Demonstration PDF receipt downloaded.')
  }catch(e){
   setError((e as Error).message)
  }
 }

 async function post(payload:Record<string,unknown>,successMsg=''){
  setSending(true);setError('');setNotice('')
  try{
   const res=await api('/api/whatsapp/simulator',{gym:gym.id,...payload})
   const data=await res.json()
   if(successMsg)setNotice(successMsg)
   if(data.switchGymId){
    go('simulator','')
    refresh()
    return
   }
   await load(memberId)
   if(payload.action==='send'&&String(payload.text||'').startsWith('request/'))refresh()
   if(payload.action==='bulk_remind'){
    setNotice(`Reminders simulated: ${data.sent} sent, ${data.skipped} skipped (already sent today), ${data.failed} failed.`)
   }
  }catch(e){
   setError((e as Error).message)
  }finally{
   setSending(false)
  }
 }

 async function sendText(text:string){
  const trimmed=text.trim()
  if(!trimmed||!memberId)return
  setInput('')
  await post({action:'send',member:memberId,text:trimmed,simulateFailure})
 }

 function onSubmit(e:FormEvent){
  e.preventDefault()
  void sendText(input)
 }

 const activeMember=members.find(m=>m.id===memberId)

 return <>
  <div className="eyebrow"><MessageSquare size={14}/> WHATSAPP SIMULATION — NO REAL MESSAGES</div>
  <div className="titlebar">
   <div>
    <h1>WhatsApp Assistant Simulator</h1>
    <p>{gym.name} · Connected to real Supabase demo records. Zero Meta API calls.</p>
   </div>
   <div className="actions">
    <span className="pill sim-badge">WhatsApp Simulation — No Real Messages</span>
    {isDesk&&activeMember&&<>
     <button disabled={sending} onClick={()=>post({action:'remind',member:activeMember.id,simulateFailure},'Simulated reminder delivered.')}><Bell size={15}/>Send reminder</button>
     <button disabled={sending} onClick={()=>post({action:'reset',member:activeMember.id},'Simulated conversation cleared.')}><RotateCcw size={15}/>Reset chat</button>
    </>}
   </div>
  </div>
  {error&&<div role="alert" className="error">{error}</div>}
  {notice&&<div role="status" className="notice">{notice}</div>}
  {isDesk&&<article className="sim-toolbar">
   <label>Reminder bucket
    <select value={bucket} onChange={e=>setBucket(e.target.value as typeof bucket)}>
     <option value="all">All expiring &amp; expired</option>
     <option value="7">7 days remaining</option>
     <option value="3">3 days remaining</option>
     <option value="0">Expiring today</option>
     <option value="expired">Expired</option>
    </select>
   </label>
   <button disabled={sending} onClick={()=>post({action:'bulk_remind',bucket,simulateFailure})}><RefreshCw size={15}/>Bulk send reminders</button>
   <label className="sim-check"><input type="checkbox" checked={simulateFailure} onChange={e=>setSimulateFailure(e.target.checked)}/>Simulate delivery failure</label>
  </article>}
  {busy?<Empty>Loading simulator…</Empty>:!members.length?<Empty>No demo members found in this gym.</Empty>:
  <div className="sim-layout">
   {isDesk&&<div className="sim-list" role="region" aria-label="Demo conversations">
    <h3>Members ({members.length})</h3>
    {members.map(m=><button key={m.id} className={'sim-member'+(m.id===memberId?' selected':'')} onClick={()=>{setMemberId(m.id);void load(m.id)}}>
     <span><b>{m.full_name}</b><small>{m.member_code} · {m.plan_name||'No plan'}</small></span>
     <Pill value={m.membership_status}/>
    </button>)}
   </div>}
   <article className="sim-chat">
    {activeMember&&<div className="sim-header">
     <div>
      <b>{activeMember.full_name}</b>
      <small>{activeMember.member_code} · {activeMember.phone} · {activeMember.end_date?'Valid through '+activeMember.end_date:'No active term'}</small>
     </div>
     <Pill value={activeMember.membership_status}/>
    </div>}
    <div className="sim-messages" role="log" aria-live="polite">
     {!messages.length&&<Empty>No simulated messages yet. Send &ldquo;Hi&rdquo; or tap a quick command below.</Empty>}
     {messages.map(m=><div key={m.id} className={'sim-bubble '+m.direction+(m.delivery_status==='failed'?' is-failed':'')}>
      <small className="sim-sender">{m.sender_label||m.direction}</small>
      <div className="sim-body">{m.body}</div>
      {m.message_type==='payment_request'&&m.metadata.payment_id&&<div className="sim-card">
       <b>Payment Request · {m.metadata.plan_name}</b>
       <small>{money(Number(m.metadata.amount||0))} · Status: {(m.metadata.payment_status||'pending').toUpperCase()}</small>
       {isDesk&&<button onClick={()=>go('payments',activeMember?.id||'')}>Open in Payments Desk</button>}
      </div>}
      {m.message_type==='receipt'&&m.metadata.receipt_id&&<div className="sim-card">
       <b>{m.metadata.receipt_demo?'DEMO RECEIPT · ':''}{m.metadata.receipt_no}</b>
       <small>{m.metadata.plan_name} · {money(Number(m.metadata.amount||0))}</small>
       <button onClick={()=>downloadReceipt(m.metadata.receipt_id!)}><Download size={14}/>Download PDF</button>
      </div>}
      {m.metadata.buttons&&m.metadata.buttons.length>0&&<div className="sim-buttons">
       {m.metadata.buttons.map(b=><button key={b.id} disabled={sending} onClick={()=>sendText(b.id)}>{b.label}</button>)}
      </div>}
      <div className="sim-meta">
       <span>{new Date(m.created_at).toLocaleTimeString('en-IN',{hour:'2-digit',minute:'2-digit'})}</span>
       <span className="sim-status">
        {m.delivery_status==='failed'?<><AlertCircle size={13}/>Failed (try #{m.attempts})</>:<><CheckCheck size={13}/>{m.delivery_status} (sim)</>}
       </span>
       {m.delivery_status==='failed'&&<button className="textbtn" disabled={sending} onClick={()=>post({action:'retry',messageId:m.id,simulateFailure:false},'Retry delivered.')}>Retry</button>}
      </div>
      {m.error_message&&<small className="sim-err">{m.error_message}</small>}
     </div>)}
     <div ref={endRef}/>
    </div>
    <div className="sim-chips">
     {QUICK_CHIPS.map(([cmd,label])=><button key={cmd} type="button" disabled={sending} onClick={()=>sendText(cmd)}>{label}</button>)}
    </div>
    <form className="sim-composer" onSubmit={onSubmit}>
     <input aria-label="Simulated WhatsApp message" placeholder="Type Hi, Renew, Receipts, or నమస్కారం…" value={input} onChange={e=>setInput(e.target.value)} maxLength={1000}/>
     <button className="primary" disabled={sending||!input.trim()}><Send size={15}/>Send</button>
    </form>
   </article>
  </div>}
 </>
}
