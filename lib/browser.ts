import {createClient,type SupabaseClient} from '@supabase/supabase-js'
let client:SupabaseClient|undefined
export function hostedLoopbackError(){
 const url=process.env.NEXT_PUBLIC_SUPABASE_URL
 if(!url)return 'Supabase URL is not configured for this deployment.'
 if(typeof window!=='undefined'){
  try{
   const host=new URL(url).hostname,appHost=window.location.hostname
   if(['127.0.0.1','localhost'].includes(host)&&!['127.0.0.1','localhost'].includes(appHost)){
    return 'Hosted deployment is misconfigured to use local Supabase ('+host+'). Update NEXT_PUBLIC_SUPABASE_URL and redeploy.'
   }
  }catch{return 'Supabase URL is invalid.'}
 }
 return ''
}
export function browser(){
 const url=process.env.NEXT_PUBLIC_SUPABASE_URL,key=process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY||process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY
 if(!url||!key)throw Error('Configure the Supabase URL and public key to sign in.')
 const configErr=hostedLoopbackError()
 if(configErr)throw Error(configErr)
 return client??=createClient(url,key)
}
export async function api(path:string,body?:unknown,signal?:AbortSignal){const {data}=await browser().auth.getSession();const res=await fetch(path,{method:body?'POST':'GET',headers:{Authorization:'Bearer '+data.session?.access_token,'Content-Type':'application/json'},body:body?JSON.stringify(body):undefined,cache:'no-store',signal});if(!res.ok)throw Error((await res.json()).error||'Request failed');return res}
export async function act(gym:string,action:string,payload:Record<string,unknown>){return (await (await api('/api/command',{gym,action,payload})).json()).id as string}
