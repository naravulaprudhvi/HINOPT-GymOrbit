import {createClient,type SupabaseClient} from '@supabase/supabase-js'
type RuntimeConfig={supabaseUrl?:string;supabaseAnonKey?:string;apiBase?:string}
function runtimeConfig():RuntimeConfig{
 if(typeof window==='undefined')return {}
 return (window as unknown as {GYMORBIT_CONFIG?:RuntimeConfig}).GYMORBIT_CONFIG||{}
}
export function apiUrl(path:string){
 if(/^https?:\/\//i.test(path))return path
 const base=(runtimeConfig().apiBase||'').replace(/\/$/,'')
 return base?base+path:path
}
function supabaseConfig(){
 const cfg=runtimeConfig()
 return {
  url:process.env.NEXT_PUBLIC_SUPABASE_URL||cfg.supabaseUrl,
  key:process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY||process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY||cfg.supabaseAnonKey,
 }
}
let client:SupabaseClient|undefined
export function hostedLoopbackError(){
 const {url}=supabaseConfig()
 if(!url)return 'Supabase URL is not configured for this deployment.'
 if(typeof window!=='undefined'){
  try{
   const host=new URL(url).hostname,appHost=window.location.hostname
   const isBundled=['localhost','capacitor'].includes(appHost)||window.location.protocol==='capacitor:'
   if(['127.0.0.1','localhost'].includes(host)&&!['127.0.0.1','localhost'].includes(appHost)&&!isBundled){
    return 'Hosted deployment is misconfigured to use local Supabase ('+host+'). Update NEXT_PUBLIC_SUPABASE_URL and redeploy.'
   }
  }catch{return 'Supabase URL is invalid.'}
 }
 return ''
}
export function browser(){
 const {url,key}=supabaseConfig()
 if(!url||!key)throw Error('Configure the Supabase URL and public key to sign in.')
 const configErr=hostedLoopbackError()
 if(configErr)throw Error(configErr)
 return client??=createClient(url,key)
}
export async function api(path:string,body?:unknown,signal?:AbortSignal){
 if(typeof navigator!=='undefined'&&!navigator.onLine)throw Error('You appear to be offline. Check your internet connection and try again.')
 const {data}=await browser().auth.getSession()
 const ctrl=new AbortController()
 const timer=setTimeout(()=>ctrl.abort('timeout'),20000)
 const onAbort=()=>ctrl.abort(signal?.reason)
 if(signal){if(signal.aborted)ctrl.abort(signal.reason);else signal.addEventListener('abort',onAbort,{once:true})}
 try{
  const res=await fetch(apiUrl(path),{
   method:body?'POST':'GET',
   headers:{Authorization:'Bearer '+(data.session?.access_token||''),'Content-Type':'application/json'},
   body:body?JSON.stringify(body):undefined,
   cache:'no-store',
   signal:ctrl.signal,
  })
  if(!res.ok){
   let msg=''
   try{const j=await res.json();msg=j?.error||''}catch{}
   if(!msg){
    if(res.status===401)msg='Session expired. Please sign in again.'
    else if(res.status===403)msg='You are not authorized for this action.'
    else if(res.status===404)msg='Service endpoint not found.'
    else if(res.status===429)msg='Too many requests. Please wait a moment and try again.'
    else if(res.status>=500)msg='Server error ('+res.status+'). Please try again shortly.'
    else msg='Request failed ('+res.status+').'
   }
   throw Error(msg)
  }
  return res
 }catch(e){
  if(ctrl.signal.aborted&&ctrl.signal.reason==='timeout')throw Error('Request timed out. Verify your connection and try again.')
  if(e instanceof TypeError&&/failed to fetch/i.test(e.message))throw Error('Network request could not reach the server. Check connectivity and backend CORS/availability.')
  throw e
 }finally{
  clearTimeout(timer)
  if(signal)signal.removeEventListener('abort',onAbort)
 }
}
export async function act(gym:string,action:string,payload:Record<string,unknown>){return (await (await api('/api/command',{gym,action,payload})).json()).id as string}
