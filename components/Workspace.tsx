'use client'
import {useEffect,useState} from 'react'
import {Activity,ArrowRight,Bell,CalendarCheck,ChevronDown,CircleDollarSign,ClipboardList,ContactRound,CreditCard,Dumbbell,LayoutDashboard,LogOut,Menu,MessageSquare,Moon,PanelTop,RefreshCw,Settings,Shield,Sun,Users} from 'lucide-react'
import type {Session} from '@supabase/supabase-js'
import {browser} from '@/lib/browser'
import type {Gym,Role} from '@/lib/model'
import {Brand,Fields} from './Common'
import {Dashboard} from './Dashboard'
import {Directory} from './Directory'
import {Operations} from './Operations'
import {WhatsAppSimulator} from './WhatsAppSimulator'
import {AttendanceDesk} from './AttendanceDesk'
import {WorkoutDesk} from './WorkoutDesk'
const sections=[['overview','Overview',LayoutDashboard],['members','Members',Users],['renewals','Renewal queue',RefreshCw],['payments','Payments',CircleDollarSign],['attendance','Attendance',CalendarCheck],['plans','Membership plans',ClipboardList],['card','Membership card',CreditCard],['training','Training plans',Dumbbell],['receipts','Receipts',PanelTop],['simulator','WhatsApp demo',MessageSquare],['notifications','Notifications',Bell],['settings','Gym settings',Settings],['profile','Profile',ContactRound],['admin','Platform admin',Shield]] as const
const navGroups:[string,string[]][]=[['Daily operations',['overview','members','renewals','attendance','card']],['Billing & plans',['payments','receipts','plans']],['Coaching',['training']],['Messaging',['simulator','notifications']],['Account & setup',['settings','profile','admin']]]
const roles:Record<Role,string[]>={owner:['overview','members','renewals','payments','attendance','plans','training','receipts','simulator','notifications','settings'],staff:['overview','members','renewals','payments','attendance','plans','receipts','simulator'],trainer:['members','attendance','training'],member:['card','attendance','payments','receipts','training','simulator','notifications','profile'],admin:['admin']}
export default function Workspace(){
 const [session,setSession]=useState<Session|null>(null),[ready,setReady]=useState(false),[gyms,setGyms]=useState<Gym[]>([]),[access,setAccess]=useState<Record<string,Role>>({}),[gymId,selectGym]=useState(''),[view,setView]=useState(''),[focus,setFocus]=useState(''),[rev,setRev]=useState(0),[notice,setNotice]=useState(''),[error,setError]=useState(''),[dark,setDark]=useState(false),[menu,setMenu]=useState(false),[authBusy,setAuthBusy]=useState(false),[password,setPassword]=useState(false),[recover,setRecover]=useState(false)
 const user=session?.user.id
 useEffect(()=>{
  const invited=location.hash.includes('type=invite')
  if('serviceWorker' in navigator)void navigator.serviceWorker.register('/sw.js').catch(()=>{})
  let live=true,settled=false
  const finish=(s:Session|null,errMsg?:string)=>{
   if(!live)return
   settled=true
   try{setDark(localStorage.getItem('orbit-theme')==='dark')}catch{}
   setSession(s);setReady(true)
   if(errMsg)setError(errMsg)
  }
  const timer=setTimeout(()=>{if(!settled)finish(null,'Authentication check timed out. Verify Supabase connectivity and try signing in.')},4000)
  try{
   const db=browser()
   const {data}=db.auth.onAuthStateChange((event,s)=>{
    clearTimeout(timer)
    finish(s)
    if(event==='PASSWORD_RECOVERY'||(invited&&s))setPassword(true)
    if(!s){setGyms([]);setAccess({});selectGym('')}
   })
   db.auth.getSession().then(({data:gd,error:ge})=>{
    clearTimeout(timer)
    if(!settled)finish(gd.session,ge?ge.message:undefined)
   }).catch(err=>{
    clearTimeout(timer)
    if(!settled)finish(null,(err as Error).message||'Unable to initialize session.')
   })
   return()=>{live=false;clearTimeout(timer);data.subscription.unsubscribe()}
  }catch(e){
   clearTimeout(timer)
   queueMicrotask(()=>finish(null,(e as Error).message))
   return()=>{live=false;clearTimeout(timer)}
  }
 },[])
 useEffect(()=>{
  if(!user)return
  let live=true
  queueMicrotask(()=>{if(live)setAuthBusy(true)})
  const timer=setTimeout(()=>{if(live){setError('Timed out loading gym access. Please refresh or sign out.');setAuthBusy(false)}},8000)
  ;(async()=>{
   try{
    const db=browser(),[g,u,a]=await Promise.all([db.from('gyms').select('*').order('name'),db.from('gym_users').select('gym_id,role').eq('user_id',user).eq('active',true),db.from('platform_admins').select('user_id').eq('user_id',user)])
    if(!live)return
    if(g.error||u.error||a.error){setError(g.error?.message||u.error?.message||a.error?.message||'Unable to load gym access.');setAuthBusy(false);return}
    const list:Gym[]=g.data,admin=a.data.length>0
    if(admin)list.unshift({id:'00000000-0000-4000-8000-000000000000',name:'Platform administration'} as Gym)
    const map=Object.fromEntries(u.data.map(x=>[x.gym_id,x.role]))
    if(admin)map[list[0].id]='admin'
    const available=list.filter(x=>map[x.id])
    setGyms(available);setAccess(map)
    const requested=new URLSearchParams(location.search).get('gym')
    selectGym(old=>available.find(x=>x.id===(old||requested))?.id||available[0]?.id||'')
   }catch(e){
    if(live)setError((e as Error).message||'Unable to load gym access.')
   }finally{
    clearTimeout(timer)
    if(live)setAuthBusy(false)
   }
  })()
  return()=>{live=false;clearTimeout(timer)}
 },[user,rev])
 useEffect(()=>{queueMicrotask(()=>{const p=new URLSearchParams(location.search);const v=p.get('view');setView(v==='membership'?'card':v==='renew'?'payments':v||'');setFocus(p.get('receipt')||p.get('entrance')||(v==='renew'?'new':''))})},[])
 const gym=gyms.find(x=>x.id===gymId),role=access[gymId],current=role?(roles[role].includes(view)?view:roles[role][0]):''
 function go(v:string,id=''){setView(v);setFocus(id);setNotice('');setError('');setMenu(false)}
 function refresh(){setRev(x=>x+1)}
 async function run(work:()=>Promise<unknown>,message='Saved'){setError('');try{await work();setNotice(message);refresh()}catch(e){setError((e as Error).message)}}
 const theme=<button className="iconbtn" aria-label="Toggle theme" onClick={()=>{setDark(!dark);localStorage.setItem('orbit-theme',dark?'light':'dark')}}>{dark?<Sun size={18}/>:<Moon size={18}/>}</button>
 if(!ready)return <main className="loading">Opening GymOrbit…</main>
 if(!session||password)return <main data-dark={dark} className="login"><div className="login-panel"><Brand/><div className="login-content"><div className="eyebrow">MEMBER &amp; STAFF ACCESS</div><h1>{password?'Set your password':recover?'Reset your password':'Welcome back.'}</h1><p>{password?'Choose a password for your account.':recover?'Enter the email address linked to your gym account.':'Sign in to your gym workspace.'}</p><Fields label={password?'Save password':recover?'Send reset link':'Sign in'} fields={password?[{name:'password',label:'New password',type:'password'}]:recover?[{name:'email',label:'Email address',type:'email'}]:[{name:'email',label:'Email address',type:'email'},{name:'password',label:'Password',type:'password'}]} submit={async v=>{const db=browser();if(recover&&!password){const reset=await db.auth.resetPasswordForEmail(v.email,{redirectTo:location.origin});if(reset.error)throw reset.error;setNotice('Check your email for the reset link.');return}const {error}=password?await db.auth.updateUser({password:v.password}):await db.auth.signInWithPassword({email:v.email,password:v.password});if(error)throw Error(error.message);setPassword(false);setRecover(false);setNotice('');setError('')}}/>{!password&&<button className="textbtn" onClick={()=>{setRecover(!recover);setNotice('')}}>{recover?'Return to sign in':'Forgot password?'}</button>}{notice&&<p role="status">{notice}</p>}{error&&<p role="alert">{error}</p>}</div><small>Hinopt GymOrbit</small></div><div className="login-art"><Activity size={44}/><div className="rings" aria-hidden="true"><i/><i/><i/></div><h2>Manage.<br/>Engage.<br/><em>Grow.</em></h2></div></main>
 const context=gym&&role?{gym,role,view:current,focus,go,refresh,run,revision:rev}:null
 return <div className="shell" data-dark={dark}><aside className={menu?'open':''}><Brand/><div className="gymselect"><span className="gymicon"><Dumbbell size={19}/></span><label>Workspace<select aria-label="Gym workspace" value={gymId} onChange={e=>{selectGym(e.target.value);go('')}}>{gyms.map(g=><option key={g.id} value={g.id}>{g.name}</option>)}</select></label><ChevronDown size={14}/></div><nav aria-label="Main navigation">{navGroups.map(([group,ids])=>{const visible=ids.filter(id=>role&&roles[role].includes(id));if(!visible.length)return null;return <div className="navgroup" key={group}><div className="navtitle">{group}</div>{visible.map(id=>{const entry=sections.find(s=>s[0]===id);if(!entry)return null;const [,title,Icon]=entry;return <button key={id} className={current===id?'selected':''} onClick={()=>go(id)}><Icon size={18}/>{title}{current===id&&<ArrowRight size={14}/>}</button>})}</div>})}</nav><div className="account"><b>{role||'Account'}</b><small>{session.user.email}</small><button onClick={()=>{(window as unknown as {GymOrbitNative?:{cancelDailyReminder?:()=>boolean}}).GymOrbitNative?.cancelDailyReminder?.();void browser().auth.signOut()}}><LogOut size={16}/>Sign out</button></div></aside><main className="main"><header><button className="mobile" aria-label="Open navigation" onClick={()=>setMenu(!menu)}><Menu/></button><span>Workspace <b>/</b> {sections.find(([id])=>id===current)?.[1]||'Access'}</span><div>{theme}</div></header><div className="page">{error&&<div role="alert" className="error">{error}</div>}{notice&&<div role="status" className="notice">{notice}</div>}{context?<section key={gymId+current+focus}>{current==='overview'?<Dashboard {...context}/>:current==='members'||current==='renewals'?<Directory {...context}/>:current==='simulator'?<WhatsAppSimulator {...context}/>:current==='attendance'?<AttendanceDesk {...context}/>:current==='training'?<WorkoutDesk {...context}/>:<Operations {...context}/>}</section>:<p>{authBusy?'Loading workspace…':'Your account has no active gym assignment. Contact your gym owner.'}</p>}</div></main></div>
}
