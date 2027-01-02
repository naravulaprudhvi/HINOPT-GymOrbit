'use client'
import {Suspense,lazy,useEffect,useState} from 'react'
import {Activity,ArrowRight,CalendarCheck,ChevronDown,CircleDollarSign,ClipboardList,ContactRound,CreditCard,Dumbbell,Home,LayoutDashboard,LogOut,Menu,MessageSquare,Moon,MoreHorizontal,PanelLeftClose,PanelLeftOpen,RefreshCw,Settings,Shield,Sun,Users} from 'lucide-react'
import type {Session} from '@supabase/supabase-js'
import {apiUrl,browser} from '@/lib/browser'
import {validateEmail,validateStrongPassword} from '@/lib/email'
import {logoutOneSignalWeb} from '@/lib/onesignal-web'
import type {Gym,Role} from '@/lib/model'
import {Brand,Fields,Skeleton} from './Common'
const Dashboard=lazy(()=>import('./Dashboard').then(m=>({default:m.Dashboard})))
const Directory=lazy(()=>import('./Directory').then(m=>({default:m.Directory})))
const Operations=lazy(()=>import('./Operations').then(m=>({default:m.Operations})))
const WhatsAppSimulator=lazy(()=>import('./WhatsAppSimulator').then(m=>({default:m.WhatsAppSimulator})))
const AttendanceDesk=lazy(()=>import('./AttendanceDesk').then(m=>({default:m.AttendanceDesk})))
const WorkoutDesk=lazy(()=>import('./WorkoutDesk').then(m=>({default:m.WorkoutDesk})))
const CommunicationCenter=lazy(()=>import('./CommunicationCenter').then(m=>({default:m.CommunicationCenter})))
const sections=[['overview','Overview',LayoutDashboard],['members','Members',Users],['renewals','Renewal queue',RefreshCw],['payments','Payments & Receipts',CircleDollarSign],['attendance','Attendance',CalendarCheck],['plans','Membership plans',ClipboardList],['card','Membership card',CreditCard],['training','Training plans',Dumbbell],['messages','Messages',MessageSquare],['simulator','WhatsApp demo',MessageSquare],['settings','Gym settings',Settings],['profile','Profile',ContactRound],['admin','Platform admin',Shield]] as const
const navGroups:[string,string[]][]=[['Daily operations',['overview','members','renewals','attendance','card']],['Billing & plans',['payments','plans']],['Coaching',['training']],['Messaging',['messages','simulator']],['Account & setup',['settings','profile','admin']]]
const roles:Record<Role,string[]>={owner:['overview','members','renewals','payments','attendance','plans','training','messages','simulator','settings'],staff:['overview','members','renewals','payments','attendance','plans','messages','simulator'],trainer:['members','attendance','training','messages'],member:['card','attendance','payments','training','messages','simulator','profile'],admin:['admin']}
export default function Workspace(){
 const [session,setSession]=useState<Session|null>(null),[ready,setReady]=useState(false),[gyms,setGyms]=useState<Gym[]>([]),[access,setAccess]=useState<Record<string,Role>>({}),[gymId,selectGym]=useState(''),[view,setView]=useState(''),[focus,setFocus]=useState(''),[rev,setRev]=useState(0),[notice,setNotice]=useState(''),[error,setError]=useState(''),[dark,setDark]=useState(false),[menu,setMenu]=useState(false),[collapsed,setCollapsed]=useState(false),[authBusy,setAuthBusy]=useState(false),[password,setPassword]=useState(false),[recover,setRecover]=useState(false)
 const [otpStep,setOtpStep]=useState(false),[recoverEmail,setRecoverEmail]=useState(''),[otpAttempts,setOtpAttempts]=useState(0),[cooldown,setCooldown]=useState(0),[emailHint,setEmailHint]=useState(''),[rememberEmail,setRememberEmail]=useState(false),[savedEmail,setSavedEmail]=useState('')
 useEffect(()=>{try{const em=localStorage.getItem('orbit-remembered-email')||'';if(em){setSavedEmail(em);setRememberEmail(true)}}catch{}},[])
 useEffect(()=>{if(cooldown<=0)return;const t=setTimeout(()=>setCooldown(c=>c-1),1000);return()=>clearTimeout(t)},[cooldown])
 const user=session?.user.id
 useEffect(()=>{
  const invited=location.hash.includes('type=invite')
  const isNativeBundled=typeof window!=='undefined'&&Boolean((window as unknown as {GYMORBIT_CONFIG?:{apiBase?:string}}).GYMORBIT_CONFIG?.apiBase)
  if(!isNativeBundled&&'serviceWorker' in navigator)void navigator.serviceWorker.register('/sw.js').catch(()=>{})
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
  ;(window as unknown as {__gymorbitOneSignalLogin?:(id:string)=>void}).__gymorbitOneSignalLogin?.(user)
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
 useEffect(()=>{queueMicrotask(()=>{const p=new URLSearchParams(location.search);const v=p.get('view');setView(v==='membership'?'card':v==='renew'?'payments':v==='receipts'?'payments':v==='notifications'?'messages':v||'');setFocus(p.get('receipt')||p.get('entrance')||(v==='renew'?'new':v==='receipts'?'receipts':v==='notifications'?'announcements':''))})},[])
 useEffect(()=>{
  if(!menu)return
  const prev=document.body.style.overflow
  document.body.style.overflow='hidden'
  const onKey=(e:KeyboardEvent)=>{if(e.key==='Escape')setMenu(false)}
  window.addEventListener('keydown',onKey)
  return()=>{document.body.style.overflow=prev;window.removeEventListener('keydown',onKey)}
 },[menu])
 const gym=gyms.find(x=>x.id===gymId),role=access[gymId],current=role?(roles[role].includes(view)?view:roles[role][0]):''
 useEffect(()=>{
  if(!ready)return
  if(!session||password){document.title=(password?'Set password':recover?'Reset password':'Sign in')+' | Hinopt GymOrbit';return}
  const sectionTitle=sections.find(([id])=>id===current)?.[1]
  document.title=(sectionTitle?sectionTitle+' | ':'')+'Hinopt GymOrbit'
 },[ready,session,password,recover,current])
 function go(v:string,id=''){
  const target=v==='receipts'?'payments':v==='notifications'?'messages':v
  const nextFocus=v==='receipts'?(id||'receipts'):v==='notifications'?'announcements':id
  setView(target);setFocus(nextFocus);setNotice('');setError('');setMenu(false)
 }
 useEffect(()=>{
  const home=role?roles[role][0]:''
  const w=window as unknown as {__gymorbitGoHome?:()=>boolean}
  w.__gymorbitGoHome=()=>{
   if(menu){setMenu(false);return true}
   if(role&&home&&current&&current!==home){
    setView(home);setFocus('');setNotice('');setError('');return true
   }
   return false
  }
  return()=>{delete w.__gymorbitGoHome}
 },[role,current,menu])
 function signOut(){
  ;(window as unknown as {GymOrbitNative?:{cancelDailyReminder?:()=>boolean};__gymorbitOneSignalLogout?:()=>void}).GymOrbitNative?.cancelDailyReminder?.()
  ;(window as unknown as {__gymorbitOneSignalLogout?:()=>void}).__gymorbitOneSignalLogout?.()
  void logoutOneSignalWeb()
  setView('');setFocus('');setNotice('');setError('');setMenu(false);selectGym('')
  void browser().auth.signOut().finally(()=>{try{history.replaceState(null,'','/')}catch{}})
 }
 function refresh(){setRev(x=>x+1)}
 async function run(work:()=>Promise<unknown>,message='Saved'){setError('');try{await work();setNotice(message);refresh()}catch(e){setError((e as Error).message)}}
 const theme=<button className="iconbtn" aria-label="Toggle theme" onClick={()=>{setDark(!dark);localStorage.setItem('orbit-theme',dark?'light':'dark')}}>{dark?<Sun size={18}/>:<Moon size={18}/>}</button>
 if(!session||password)return <main data-dark={dark} className="login"><div className="login-panel"><Brand/><div className="login-content"><div className="eyebrow">MEMBER &amp; STAFF ACCESS</div><h1>{password?'Set your password':recover?(otpStep?'Enter recovery code':'Reset your password'):'Welcome back.'}</h1><p>{password?'Choose a strong password for your account.':recover?(otpStep?'Enter the 6-digit code sent to your email and choose a new password.':'Enter the email address linked to your gym account to receive a 6-digit recovery code.'):'Sign in to your gym workspace.'}</p>
 <Fields
  key={password?'pw':recover?(otpStep?'otp':'recover'):'login:'+savedEmail}
  label={password?'Save password':recover?(otpStep?'Verify code & update password':'Send recovery code'):'Sign in'}
  fields={password?[{name:'password',label:'New password',type:'password'},{name:'confirm',label:'Confirm new password',type:'password'}]:recover?(otpStep?[{name:'otp',label:'6-digit recovery code',type:'text'},{name:'password',label:'New password',type:'password'},{name:'confirm',label:'Confirm new password',type:'password'}]:[{name:'email',label:'Email address',type:'email',value:recoverEmail||savedEmail||undefined}]):[{name:'email',label:'Email address',type:'email',value:savedEmail||undefined},{name:'password',label:'Password',type:'password'}]}
  submit={async v=>{
   setError('');setEmailHint('')
   const db=browser()
   if(password){
    const pwErr=validateStrongPassword(v.password)
    if(pwErr)throw Error(pwErr)
    if(v.password!==v.confirm)throw Error('Passwords do not match.')
    const {error}=await db.auth.updateUser({password:v.password})
    if(error)throw Error(error.message)
    setPassword(false);setRecover(false);setOtpStep(false);setNotice('Password saved.');return
   }
   if(recover&&!otpStep){
    const check=validateEmail(v.email)
    if(!check.valid)throw Error(check.error||'Enter a valid email address.')
    if(check.suggestion)setEmailHint(`Did you mean ${check.suggestion}?`)
    await db.auth.resetPasswordForEmail(check.normalized,{redirectTo:location.origin}).catch(()=>{})
    setRecoverEmail(check.normalized);setOtpStep(true);setOtpAttempts(0);setCooldown(60)
    setNotice('If an account exists for that email, a 6-digit recovery code has been sent.')
    return
   }
   if(recover&&otpStep){
    if(otpAttempts>=5)throw Error('Too many invalid attempts. Request a new recovery code.')
    if(!/^\d{6}$/.test((v.otp||'').trim()))throw Error('Enter the 6-digit numeric recovery code.')
    const pwErr=validateStrongPassword(v.password)
    if(pwErr)throw Error(pwErr)
    if(v.password!==v.confirm)throw Error('Passwords do not match.')
    const res=await fetch(apiUrl('/api/auth/recovery-verify'),{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({email:recoverEmail,otp:v.otp.trim(),password:v.password}),cache:'no-store'})
    const out=await res.json()
    if(!res.ok){setOtpAttempts(a=>a+1);throw Error(out.error||'Invalid or expired recovery code.')}
    setRecover(false);setOtpStep(false);setOtpAttempts(0);setRecoverEmail('')
    setNotice(out.message||'Password updated. Please sign in with your new password.')
    return
   }
   const check=validateEmail(v.email)
   if(!check.valid)throw Error(check.error||'Enter a valid email address.')
   const {error}=await db.auth.signInWithPassword({email:check.normalized,password:v.password})
   if(error)throw Error(error.message)
   try{if(rememberEmail){localStorage.setItem('orbit-remembered-email',check.normalized);setSavedEmail(check.normalized)}else{localStorage.removeItem('orbit-remembered-email');setSavedEmail('')}}catch{}
   setPassword(false);setRecover(false);setOtpStep(false);setNotice('');setError('')
  }}
 >{!password&&!recover&&<div className="split" style={{marginBottom:0}}><label className="inline-check"><input type="checkbox" checked={rememberEmail} onChange={e=>{const on=e.target.checked;setRememberEmail(on);if(!on){try{localStorage.removeItem('orbit-remembered-email')}catch{};setSavedEmail('')}}}/>Remember email</label>{savedEmail&&<button type="button" className="textbtn" onClick={()=>{try{localStorage.removeItem('orbit-remembered-email')}catch{};setSavedEmail('');setRememberEmail(false)}}>Forget saved email</button>}</div>}</Fields>
 {emailHint&&<p className="hint">{emailHint}</p>}
 {recover&&otpStep&&!password&&<button className="textbtn" disabled={cooldown>0||otpAttempts>=0&&cooldown>0} onClick={async()=>{if(cooldown>0)return;await browser().auth.resetPasswordForEmail(recoverEmail,{redirectTo:location.origin}).catch(()=>{});setOtpAttempts(0);setCooldown(60);setNotice('If an account exists for that email, a new 6-digit code has been sent.')}}>{cooldown>0?`Resend code in ${cooldown}s`:'Resend recovery code'}</button>}
 {!password&&<button className="textbtn" onClick={()=>{setRecover(!recover);setOtpStep(false);setOtpAttempts(0);setEmailHint('');setNotice('');setError('')}}>{recover?'Return to sign in':'Forgot password?'}</button>}
 {notice&&<p role="status">{notice}</p>}{error&&<p role="alert">{error}</p>}</div><small>Hinopt GymOrbit</small></div><div className="login-art"><Activity size={40} aria-hidden="true"/><div><h2>Manage.<br/>Engage.<br/><em>Grow.</em></h2><p>Membership operations, QR attendance, billing receipts, and renewal tracking in one workspace.</p><div className="login-features" aria-hidden="true"><span><i/>Multi-tenant gym isolation &amp; verified role access</span><span><i/>QR check-ins for members, staff, and trainers</span><span><i/>Cash &amp; UPI verification with multilingual PDF receipts</span></div></div></div></main>
 const context=gym&&role?{gym,role,view:current,focus,go,refresh,run,revision:rev}:null
 const memberNav:[string,string,typeof Home][]=[['card','Home',Home],['training','Workouts',Dumbbell],['attendance','Attend',CalendarCheck],['payments','Payments',CircleDollarSign]]
 return <div className={'shell'+(collapsed?' sidebar-collapsed':'')+(role==='member'?' has-bnav':'')} data-dark={dark}><a className="skip-link" href="#main-content">Skip to main content</a>{menu&&<div className="drawer-backdrop" aria-hidden="true" onClick={()=>setMenu(false)}/>}<aside className={menu?'open':''}><div className="aside-top"><Brand/><button type="button" className="iconbtn collapse-btn" aria-label={collapsed?'Expand sidebar':'Collapse sidebar'} onClick={()=>setCollapsed(c=>!c)}>{collapsed?<PanelLeftOpen size={17}/>:<PanelLeftClose size={17}/>}</button></div><div className="gymselect"><span className="gymicon"><Dumbbell size={19}/></span><label>Workspace<select aria-label="Gym workspace" value={gymId} onChange={e=>{selectGym(e.target.value);go('')}}>{gyms.map(g=><option key={g.id} value={g.id}>{g.name}</option>)}</select></label><ChevronDown size={14}/></div><nav aria-label="Main navigation">{navGroups.map(([group,ids])=>{const visible=ids.filter(id=>role&&roles[role].includes(id));if(!visible.length)return null;return <div className="navgroup" key={group}><div className="navtitle">{group}</div>{visible.map(id=>{const entry=sections.find(s=>s[0]===id);if(!entry)return null;const [,title,Icon]=entry;return <button key={id} type="button" title={title} aria-current={current===id?'page':undefined} className={current===id?'selected':''} onClick={()=>go(id)}><Icon size={18}/><span className="nav-label">{title}</span>{current===id&&<ArrowRight size={14}/>}</button>})}</div>})}</nav><div className="account"><b>{role||'Account'}</b><small>{session.user.email}</small><button onClick={signOut}><LogOut size={16}/>Sign out</button></div></aside><main id="main-content" className="main"><header><button className="mobile" aria-label={menu?'Close navigation':'Open navigation'} aria-expanded={menu} onClick={()=>setMenu(!menu)}><Menu/></button><span>{gym?.name||'Workspace'} <b>/</b> {sections.find(([id])=>id===current)?.[1]||'Access'}</span><div>{theme}</div></header><div className="page">{error&&<div role="alert" className="error">{error}</div>}{notice&&<div role="status" className="notice">{notice}</div>}{context?<Suspense fallback={<Skeleton rows={5} label="Loading view…"/>}><section key={gymId+current+focus}>{current==='overview'?<Dashboard {...context}/>:current==='members'||current==='renewals'?<Directory {...context}/>:current==='messages'?<CommunicationCenter {...context}/>:current==='simulator'?<WhatsAppSimulator {...context}/>:current==='attendance'?<AttendanceDesk {...context}/>:current==='training'?<WorkoutDesk {...context}/>:<Operations {...context}/>}</section></Suspense>:<p>{authBusy?'Loading workspace…':'Your account has no active gym assignment. Contact your gym owner.'}</p>}</div></main>{role==='member'&&<nav className="member-bnav" aria-label="Member quick navigation">{memberNav.map(([id,label,Icon])=><button key={id} type="button" aria-current={current===id?'page':undefined} className={current===id?'selected':''} onClick={()=>go(id)}><Icon size={19}/><span>{label}</span></button>)}<button type="button" className={menu||['notifications','profile','simulator'].includes(current)?'selected':''} onClick={()=>setMenu(m=>!m)}><MoreHorizontal size={19}/><span>More</span></button></nav>}</div>
}
