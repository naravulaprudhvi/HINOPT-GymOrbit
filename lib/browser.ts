import {createClient,type SupabaseClient} from '@supabase/supabase-js'
let client:SupabaseClient|undefined
export function browser(){const url=process.env.NEXT_PUBLIC_SUPABASE_URL,key=process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;if(!url||!key)throw Error('Configure the Supabase URL and public key in .env.local to sign in.');return client??=createClient(url,key)}
export async function api(path:string,body?:unknown){const {data}=await browser().auth.getSession();const res=await fetch(path,{method:body?'POST':'GET',headers:{Authorization:'Bearer '+data.session?.access_token,'Content-Type':'application/json'},body:body?JSON.stringify(body):undefined,cache:'no-store'});if(!res.ok)throw Error((await res.json()).error||'Request failed');return res}
export async function act(gym:string,action:string,payload:Record<string,unknown>){return (await (await api('/api/command',{gym,action,payload})).json()).id as string}
