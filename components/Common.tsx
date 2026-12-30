'use client'
import {useEffect,useId,useRef,useState,type FormEvent} from 'react'
import Image from 'next/image'
import QRCode from 'qrcode'
import {Orbit,X} from 'lucide-react'
import type {Field} from '@/lib/model'
export function Brand(){return <span className="brand"><span className="logo"><Orbit size={24}/></span><span>GymOrbit<small>by Hinopt</small></span></span>}
export function Fields({fields,submit,label='Save',children}:{fields:Field[];submit:(v:Record<string,string>)=>Promise<unknown>;label?:string;children?:React.ReactNode}){
 const [busy,setBusy]=useState(false),[error,setError]=useState(''),uid=useId()
 async function save(e:FormEvent<HTMLFormElement>){e.preventDefault();setBusy(true);setError('');try{await submit(Object.fromEntries(new FormData(e.currentTarget)) as Record<string,string>)}catch(err){setError((err as Error).message)}finally{setBusy(false)}}
 return <form className="fields" onSubmit={save}>{fields.map(f=>{const id=uid+'-'+f.name;return <div className="field" key={f.name}><label htmlFor={id}>{f.label}</label>{f.options?<select id={id} name={f.name} defaultValue={f.value} required={!f.optional}>{f.options.map(([v,t])=><option key={v} value={v}>{t}</option>)}</select>:f.type==='textarea'?<textarea id={id} name={f.name} defaultValue={f.value} required={!f.optional}/>:<input id={id} name={f.name} type={f.type||'text'} defaultValue={f.value} required={!f.optional} min={f.min} max={f.max} step={f.type==='number'?'any':undefined} maxLength={500} autoComplete={f.type==='password'?'current-password':f.type==='email'?'email':'off'}/>}</div>})}{children}{error&&<p role="alert" className="error">{error}</p>}<button className="primary" disabled={busy}>{busy?'Saving…':label}</button></form>
}
export function Modal({title,close,children}:{title:string;close:()=>void;children:React.ReactNode}){const ref=useRef<HTMLDialogElement>(null);useEffect(()=>{const d=ref.current;d?.showModal();return()=>d?.close()},[]);return <dialog ref={ref} onCancel={close}><div className="split"><h2>{title}</h2><button aria-label="Close" onClick={close}><X size={18}/></button></div>{children}</dialog>}
export function Qr({value,label}:{value:string;label:string}){const [url,set]=useState('');useEffect(()=>{let live=true;QRCode.toDataURL(value,{width:260,margin:3}).then(v=>{if(live)set(v)});return()=>{live=false}},[value]);return url?<Image unoptimized width={260} height={260} className="qr" alt={label} src={url}/>:null}
export function Scanner({onRead}:{onRead:(text:string)=>void}){const [err,set]=useState('');const callback=useRef(onRead);useEffect(()=>{callback.current=onRead},[onRead]);useEffect(()=>{let closed=false;let stop:undefined|(()=>Promise<void>);(async()=>{try{const {Html5Qrcode}=await import('html5-qrcode');if(closed)return;const scanner=new Html5Qrcode('camera');let read=false;await scanner.start({facingMode:'environment'},{fps:6,qrbox:190},v=>{if(!read){read=true;callback.current(v)}},()=>{});stop=()=>scanner.stop();if(closed)await stop()}catch{if(!closed)set('Camera unavailable. Check browser camera permissions.')}})();return()=>{closed=true;if(stop)void stop().catch(()=>{})}},[]);return <><div id="camera"/>{err&&<p role="alert">{err}</p>}</>}
export function Pill({value}:{value:string}){return <span className={'pill '+value}>{value}</span>}
export function Empty({children}:{children:React.ReactNode}){return <p className="empty">{children}</p>}
export function Skeleton({rows=3,label='Loading…'}:{rows?:number;label?:string}){return <div className="skeleton-stack" aria-busy="true" aria-label={label}>{Array.from({length:rows}).map((_,i)=><div key={i} className="skeleton row"/>)}</div>}

