import {createClient} from '@supabase/supabase-js'
export function database(token?:string){return createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!,process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,{auth:{persistSession:false,autoRefreshToken:false},global:{headers:token?{Authorization:'Bearer '+token}:{}}})}
export function privileged(){return createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!,process.env.SUPABASE_SERVICE_ROLE_KEY!,{auth:{persistSession:false,autoRefreshToken:false}})}
export async function caller(req:Request){const token=req.headers.get('authorization')?.match(/^Bearer (.+)$/)?.[1];if(!token)return null;const db=database(token);const {data,error}=await db.auth.getUser(token);return error||!data.user?null:{db,user:data.user}}
export function fail(message:string,status:number){return Response.json({error:message},{status,headers:{'Cache-Control':'no-store'}})}
export function sameOrigin(req:Request){const origin=req.headers.get('origin');return !origin||origin===(process.env.APP_ORIGIN||new URL(req.url).origin)}
