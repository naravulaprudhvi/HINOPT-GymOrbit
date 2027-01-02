'use client'
import {useEffect,useState} from 'react'
import {ArrowUpRight,CalendarDays,CalendarCheck,CircleDollarSign,RefreshCw,Users,Plus} from 'lucide-react'
import {browser} from '@/lib/browser'
import type {Context,Summary,Member} from '@/lib/model'
import {money} from '@/lib/domain'
import {formatDate,formatDayHeader} from '@/lib/date'
import {Empty,Pill,Skeleton} from './Common'
export function Dashboard({gym,role,go,revision}:Context){
 const [s,set]=useState<Summary>(),[queue,setQueue]=useState<Member[]>([]),[payments,setPayments]=useState<{id:string;amount:number;plan_name:string;status:string;created_at:string}[]>([]),[err,error]=useState('')
 useEffect(()=>{let live=true;const db=browser();Promise.all([db.rpc('gym_summary',{g:gym.id}),db.from('member_directory').select('*').eq('gym_id',gym.id).in('membership_status',['expired','expiring']).order('days_remaining').limit(5),db.from('payments').select('id,amount,plan_name,status,created_at').eq('gym_id',gym.id).order('created_at',{ascending:false}).limit(4)]).then(([summary,q,p])=>{if(!live)return;if(summary.error||q.error||p.error){error('Dashboard could not be loaded.');return}set(summary.data);setQueue(q.data);setPayments(p.data)});return()=>{live=false}},[gym.id,revision])
 if(err)return <p role="alert">{err}</p>;if(!s)return <div role="status" aria-label="Loading dashboard"><div className="skeleton tall"/><div className="skeleton-grid">{Array.from({length:4}).map((_,i)=><div key={i} className="skeleton tall"/>)}</div><Skeleton rows={4}/></div>
 const reminderCount=s.expiring+s.expired
 const weekTotal=s.week.reduce((sum,w)=>sum+w.count,0)
 const weekPeak=Math.max(1,...s.week.map(w=>w.count))
 const kpis:[typeof Users,string,string|number,string,string][]=[
  [Users,'Active members',s.active,`${s.total} registered total`,'members'],
  [CalendarCheck,'Check-ins today',s.today,`${weekTotal} in last 7 days`,'attendance'],
  [CircleDollarSign,'Monthly revenue',money(s.revenue),`${money(s.forecast)} upcoming renewal value`,'payments'],
  [RefreshCw,'Pending payments',s.pending,s.pending?'Awaiting verification':'All payments verified','payments']
 ]
 const breakdown:[string,number,string][]=[
  ['Active',Math.max(0,s.active-s.expiring),''],
  ['Expiring (7d)',s.expiring,'warning'],
  ['Expired',s.expired,'danger'],
  ['Frozen',s.frozen,'muted']
 ]
 return <><div className="eyebrow"><span className="dot"/> {role==='staff'?'FRONT DESK OPERATIONS':'GYM OPERATIONS'}</div><div className="titlebar"><div><h1>Studio overview</h1><p>{gym.name} · {formatDayHeader(new Date(),gym.timezone)}</p></div><div className="actions"><button onClick={()=>go('attendance')}><CalendarCheck size={16}/>Member Attendance</button><button className="primary" onClick={()=>go('members','new')}><Plus size={16}/>Add member</button></div></div>
 <div className="hero"><div><div className="eyebrow"><RefreshCw size={13}/> RENEWAL DESK {reminderCount>0&&<span className="badge-count">{reminderCount} due</span>}</div><h2>{s.expiring} {s.expiring===1?'membership':'memberships'} expiring this week.</h2><p>{s.expired>0?`${s.expired} already expired · ${role==='staff'?'Ready for front-desk follow-up.':'Follow up to retain members.'}`:'No overdue expiries right now.'}</p></div><button onClick={()=>go('renewals')}>Open renewal queue <ArrowUpRight size={15}/></button></div>
 <div className="metrics">{kpis.map(([Icon,label,n,sub,v])=><button className="metric" key={String(v)+label} onClick={()=>go(v)}><Icon size={17} aria-hidden="true"/><small>{label}</small><strong>{String(n)}</strong><span className="metric-sub">{sub}</span></button>)}</div>
 <div className="cols"><article><div className="split"><h2>Renewal queue {reminderCount>0&&<span className="badge-count">{reminderCount}</span>}</h2><button className="textbtn" onClick={()=>go('renewals')}>View all ↗</button></div>{queue.map(m=><button className="listrow" key={m.id} onClick={()=>go('members',m.id)}><span className="avatar" aria-hidden="true">{m.full_name.split(' ').map(n=>n[0]).slice(0,2).join('')}</span><span><b>{m.full_name}</b><small>{m.plan_name||'—'}{m.end_date?' · '+formatDate(m.end_date,gym.timezone):''}</small></span><span className="due">{m.days_remaining!<0?'Overdue':m.days_remaining===0?'Due today':m.days_remaining+' days'}</span></button>)}{!queue.length&&<Empty>No renewals due this week.</Empty>}</article><article><div className="split"><h2>Attendance</h2><CalendarDays size={17} aria-hidden="true"/></div><div className="bars-meta"><span>Last seven days</span><span>{weekTotal} total · Peak {Math.max(0,...s.week.map(w=>w.count))}</span></div><div className="bars" role="img" aria-label={`Attendance last 7 days: ${weekTotal} total check-ins`}>{s.week.map(x=>{const dayLabel=new Date(x.day+'T12:00').toLocaleDateString('en',{weekday:'short'});return <div key={x.day} title={`${dayLabel}: ${x.count} check-ins`}><b>{x.count}</b><i style={{height:(4+76*x.count/weekPeak)+'px'}}/><small>{dayLabel}</small></div>})}</div><button className="textbtn" onClick={()=>go('attendance')}>{role==='staff'?'Open member attendance ↗':'Record a check-in ↗'}</button></article></div>
 <div className="cols"><article><div className="split"><h2>Membership breakdown</h2><small>{s.total} total</small></div><div className="breakdown-list">{breakdown.map(([label,count,tone])=>{const pct=s.total>0?Math.round((count/s.total)*100):0;return <div className="breakdown-row" key={label}><div className="breakdown-head"><span>{label}</span><b>{count} <small style={{display:'inline'}}>({pct}%)</small></b></div><div className="breakdown-track" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} aria-label={`${label}: ${count} of ${s.total}`}><div className={'breakdown-fill'+(tone?' '+tone:'')} style={{width:`${pct}%`}}/></div></div>})}</div></article><article><div className="split"><h2>Recent payments</h2><button className="textbtn" onClick={()=>go('payments','new')}>Record payment ↗</button></div>{payments.length?payments.map(p=><div className="line" key={p.id}><span>{p.plan_name} <Pill value={p.status}/><small>{formatDate(p.created_at,gym.timezone)}</small></span><b className="num-col">{money(p.amount)}</b></div>):<Empty>No payments recorded yet.</Empty>}</article></div></>
}
