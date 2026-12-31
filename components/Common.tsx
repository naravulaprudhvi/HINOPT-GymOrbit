'use client'
import {useEffect,useId,useRef,useState,type FormEvent} from 'react'
import Image from 'next/image'
import QRCode from 'qrcode'
import {Eye,EyeOff,X} from 'lucide-react'
import type {Field} from '@/lib/model'
export function LogoMark({size=36}:{size?:number}){
 return <svg width={size} height={size} viewBox="0 0 40 40" fill="none" aria-hidden="true">
  <rect width="40" height="40" rx="10" fill="#0F5C47"/>
  <path d="M29 14.5A11 11 0 1 0 31 20H21" stroke="#FFFFFF" strokeWidth="3.2" strokeLinecap="round"/>
  <circle cx="29.5" cy="11.5" r="3" fill="#5CE0B3"/>
 </svg>
}
export function Brand(){return <span className="brand"><span className="logo-svg"><LogoMark size={36}/></span><span>GymOrbit<small>by Hinopt</small></span></span>}
function PasswordInput({id,name,defaultValue,required}:{id:string;name:string;defaultValue?:string;required:boolean}){
 const [visible,setVisible]=useState(false)
 return <div className="pw-wrap"><input id={id} name={name} type={visible?'text':'password'} defaultValue={defaultValue} required={required} maxLength={500} autoComplete="current-password"/><button type="button" className="pw-toggle" aria-label={visible?'Hide password':'Show password'} onClick={()=>setVisible(v=>!v)}>{visible?<EyeOff size={16}/>:<Eye size={16}/>}</button></div>
}
function ToggleField({id,name,label,defaultValue}:{id:string;name:string;label:string;defaultValue?:string}){
 const [on,setOn]=useState(defaultValue==='true')
 return <div className="toggle-row"><input type="hidden" name={name} value={String(on)}/><span className="toggle-label">{label}</span><button id={id} type="button" role="switch" aria-checked={on} aria-label={label} className={'toggle-switch'+(on?' on':'')} onClick={()=>setOn(v=>!v)}><i/></button></div>
}
export function Fields({fields,submit,label='Save',children}:{fields:Field[];submit:(v:Record<string,string>)=>Promise<unknown>;label?:string;children?:React.ReactNode}){
 const [busy,setBusy]=useState(false),[error,setError]=useState(''),uid=useId()
 async function save(e:FormEvent<HTMLFormElement>){e.preventDefault();setBusy(true);setError('');try{await submit(Object.fromEntries(new FormData(e.currentTarget)) as Record<string,string>)}catch(err){setError((err as Error).message)}finally{setBusy(false)}}
 return <form className="fields" onSubmit={save}>{fields.map(f=>{const id=uid+'-'+f.name,isCurrency=/price|amount/i.test(f.name)&&f.type==='number',isOtp=f.name==='otp';if(f.type==='toggle')return <ToggleField key={f.name} id={id} name={f.name} label={f.label} defaultValue={f.value}/>;return <div className="field" key={f.name}><label htmlFor={id}>{f.label}{!f.optional&&<span className="req" aria-hidden="true"> *</span>}</label>{f.options?<select id={id} name={f.name} defaultValue={f.value} required={!f.optional}>{f.options.map(([v,t])=><option key={v} value={v}>{t}</option>)}</select>:f.type==='textarea'?<textarea id={id} name={f.name} defaultValue={f.value} required={!f.optional}/>:f.type==='password'?<PasswordInput id={id} name={f.name} defaultValue={f.value} required={!f.optional}/>:isCurrency?<div className="inp-prefix"><span>₹</span><input id={id} name={f.name} type="number" inputMode="decimal" defaultValue={f.value} required={!f.optional} min={f.min} max={f.max} step="any"/></div>:<input id={id} name={f.name} type={f.type||'text'} inputMode={isOtp?'numeric':f.type==='number'?'decimal':f.type==='tel'?'tel':f.type==='url'?'url':undefined} pattern={isOtp?'[0-9]{6}':undefined} maxLength={isOtp?6:500} defaultValue={f.value} required={!f.optional} min={f.min} max={f.max} step={f.type==='number'?'any':undefined} autoComplete={isOtp?'one-time-code':f.type==='email'?'email':f.type==='tel'?'tel':f.type==='name'?'name':'off'}/>}</div>})}{children}{error&&<p role="alert" className="error">{error}</p>}<button className="primary" disabled={busy}>{busy?'Saving…':label}</button></form>
}
export function Modal({title,close,children}:{title:string;close:()=>void;children:React.ReactNode}){const ref=useRef<HTMLDialogElement>(null);useEffect(()=>{const d=ref.current;d?.showModal();return()=>d?.close()},[]);return <dialog ref={ref} onCancel={close}><div className="split"><h2>{title}</h2><button aria-label="Close" onClick={close}><X size={18}/></button></div>{children}</dialog>}
export function Qr({value,label}:{value:string;label:string}){const [url,set]=useState('');useEffect(()=>{let live=true;QRCode.toDataURL(value,{width:260,margin:3}).then(v=>{if(live)set(v)});return()=>{live=false}},[value]);return url?<Image unoptimized width={260} height={260} className="qr" alt={label} src={url}/>:null}
export function Scanner({onRead}:{onRead:(text:string)=>void}){const [err,set]=useState('');const callback=useRef(onRead);useEffect(()=>{callback.current=onRead},[onRead]);useEffect(()=>{let closed=false;let stop:undefined|(()=>Promise<void>);(async()=>{try{const {Html5Qrcode}=await import('html5-qrcode');if(closed)return;const scanner=new Html5Qrcode('camera');let read=false;await scanner.start({facingMode:'environment'},{fps:6,qrbox:190},v=>{if(!read){read=true;callback.current(v)}},()=>{});stop=()=>scanner.stop();if(closed)await stop()}catch{if(!closed)set('Camera unavailable. Check browser camera permissions.')}})();return()=>{closed=true;if(stop)void stop().catch(()=>{})}},[]);return <><div id="camera"/>{err&&<p role="alert">{err}</p>}</>}
export function Pill({value}:{value:string}){return <span className={'pill '+value}>{value}</span>}
export function Empty({children}:{children:React.ReactNode}){return <p className="empty">{children}</p>}
export function Skeleton({rows=3,label='Loading…'}:{rows?:number;label?:string}){return <div className="skeleton-stack" aria-busy="true" aria-label={label}>{Array.from({length:rows}).map((_,i)=><div key={i} className="skeleton row"/>)}</div>}
export function ProgressRing({value,size=56,stroke=5,label,accent='#B7F34A'}:{value:number;size?:number;stroke?:number;label?:string;accent?:string}){
 const pct=Math.max(0,Math.min(100,Math.round(value))),r=(size-stroke)/2,c=2*Math.PI*r,offset=c-(pct/100)*c
 return <div className="progress-ring" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} aria-label={label||`${pct}% complete`} style={{width:size,height:size}}>
  <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`}>
   <circle cx={size/2} cy={size/2} r={r} fill="none" stroke="var(--line)" strokeWidth={stroke}/>
   <circle cx={size/2} cy={size/2} r={r} fill="none" stroke={accent} strokeWidth={stroke} strokeDasharray={c} strokeDashoffset={offset} strokeLinecap="round" transform={`rotate(-90 ${size/2} ${size/2})`}/>
  </svg>
  <span>{pct}%</span>
 </div>
}

