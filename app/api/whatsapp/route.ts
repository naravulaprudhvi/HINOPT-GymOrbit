import {timingSafeEqual} from 'node:crypto'
import {z} from 'zod'
import {privileged,fail} from '@/lib/server'
import {metaSettings} from '@/lib/settings'
import {authentic,menu,services} from '@/lib/whatsapp'
export function GET(req:Request){
 const p=new URL(req.url).searchParams
 const expected=process.env.META_VERIFY_TOKEN||''
 const provided=p.get('hub.verify_token')||''
 const match=expected.length>0&&expected.length===provided.length&&timingSafeEqual(Buffer.from(expected),Buffer.from(provided))
 if(p.get('hub.mode')!=='subscribe'||!match)return fail('Unauthorized',403)
 return new Response(p.get('hub.challenge'))
}
const message=z.object({id:z.string().max(256),from:z.string().regex(/^\d{8,15}$/),timestamp:z.string(),text:z.object({body:z.string()}).optional(),interactive:z.object({list_reply:z.object({id:z.string()}).optional(),button_reply:z.object({id:z.string()}).optional()}).optional()})
type Message=z.infer<typeof message>
async function reply(m:Message){
 const db=privileged(),origin=process.env.APP_ORIGIN!,value=m.interactive?.list_reply?.id||m.interactive?.button_reply?.id||m.text?.body?.trim()||''
 const say=(body:string)=>({type:'text',text:{body}})
 if(/^LINK [a-f0-9-]{36}$/i.test(value)){const {data,error}=await db.from('whatsapp_account_links').update({phone:m.from,code:null,expires_at:new Date(Date.now()+30*86400000).toISOString()}).eq('code',value.slice(5)).gt('expires_at',new Date().toISOString()).select('id').maybeSingle();if(error||!data)return say('Link expired. Generate a new code in your signed-in profile.')}
 const {data:links,error}=await db.from('whatsapp_account_links').select('gym_id,member_id,members(active,user_id),gyms(name,active,phone,whatsapp_enabled)').eq('phone',m.from).gt('expires_at',new Date().toISOString());if(error)throw error
 const allowed=[];for(const link of links){const member=link.members as unknown as {active:boolean;user_id:string};const gym=link.gyms as unknown as {name:string;active:boolean;phone:string;whatsapp_enabled:boolean};if(!member?.active||!gym.active||!gym.whatsapp_enabled)continue;const role=await db.from('gym_users').select('id').eq('gym_id',link.gym_id).eq('user_id',member.user_id).eq('role','member').eq('active',true).maybeSingle();if(role.error)throw role.error;if(role.data)allowed.push({...link,gym})}
 if(!allowed.length)return say('Sign in and choose Link WhatsApp in your member profile. '+origin)
 const {data:session}=await db.from('whatsapp_sessions').select('gym_id').eq('phone',m.from).maybeSingle()
 const link=allowed.find(l=>value==='gym/'+l.gym_id)||allowed.find(l=>l.gym_id===session?.gym_id)||(allowed.length===1?allowed[0]:null)
 if(!link||value.toLowerCase()==='switch')return menu(allowed.map(l=>['gym/'+l.gym_id,l.gym.name]),'Choose your gym.')
 if(session?.gym_id!==link.gym_id)await db.from('whatsapp_sessions').upsert({gym_id:link.gym_id,member_id:link.member_id,phone:m.from},{onConflict:'phone'})
 const url=origin+'/?gym='+link.gym_id+'&view='+encodeURIComponent(value)
 if(value==='renew'){const {data,error}=await db.from('plans').select('id,name,price').eq('gym_id',link.gym_id).eq('active',true).order('name').limit(9);if(error)throw error;return data.length?menu([...data.map(p=>['plan/'+p.id,p.name+' INR '+p.price]),['portal','UPI or more plans']],'Select a renewal plan for payment at reception.'):say('Contact your gym for available plans.')}
 if(value==='portal')return say('Open your secure renewal form. '+origin+'/?gym='+link.gym_id+'&view=renew')
 if(value.startsWith('plan/')&&z.uuid().safeParse(value.slice(5)).success)return {type:'interactive',interactive:{type:'button',body:{text:'Request this plan and pay cash at reception? Your membership extends after staff verify payment.'},action:{buttons:[{type:'reply',reply:{id:'request/'+value.slice(5),title:'Request renewal'}},{type:'reply',reply:{id:'menu',title:'Back to menu'}}]}}}
 if(value.startsWith('request/')&&z.uuid().safeParse(value.slice(8)).success){const {error}=await db.rpc('whatsapp_request',{sender:m.from,tenant:link.gym_id,product:value.slice(8),event_id:m.id});if(error)throw error;return say('Your renewal request is pending. Pay at reception for verification.')}
 if(value==='contact')return say(link.gym.name+' '+link.gym.phone)
 if(value==='membership'){const {data,error}=await db.from('member_directory').select('membership_status,end_date').eq('gym_id',link.gym_id).eq('id',link.member_id).single();if(error)throw error;return say('Membership '+data.membership_status+(data.end_date?' through '+data.end_date:'')+'. '+url)}
 if(value==='attendance'||value==='payments'){const {count,error}=await db.from(value).select('id',{count:'exact',head:true}).eq('gym_id',link.gym_id).eq('member_id',link.member_id);if(error)throw error;return say(count+' records. Sign in to view your history. '+url)}
 if(services.some(([id])=>id===value))return say('Open your secure member portal to continue. '+url)
 return menu([...services,...(allowed.length>1?[['switch','Switch gym']]:[])],'Welcome to '+link.gym.name+'. Select a service.')
}
export async function POST(req:Request){
 const raw=await req.text();if(raw.length>1000000)return fail('Too large',413)
 if(!authentic(raw,req.headers.get('x-hub-signature-256'),process.env.META_APP_SECRET||''))return fail('Unauthorized',403)
 if(process.env.WHATSAPP_PROVIDER==='mock')return Response.json({disabled:true,provider:'mock'})
 if(process.env.WHATSAPP_ENABLED!=='true')return Response.json({disabled:true})
 if(!metaSettings().success)return fail('Provider configuration required',503)
 const db=privileged()
 try{for(const e of JSON.parse(raw).entry||[])for(const c of e.changes||[]){
 if(c.value?.metadata?.phone_number_id!==process.env.META_PHONE_NUMBER_ID)continue
 for(const item of c.value.messages||[]){const m=message.parse(item);const age=Date.now()/1000-Number(m.timestamp);if(!Number.isFinite(age)||age< -120||age>23*3600)continue
 const {data:claimed,error}=await db.rpc('claim_webhook',{event_id:m.id});if(error)throw error;if(!claimed){const event=await db.from('webhook_events').select('completed').eq('id',m.id).single();if(!event.data?.completed)return fail('Event being processed',503);continue}
 const content=await reply(m);const response=await fetch('https://graph.facebook.com/'+process.env.META_GRAPH_VERSION+'/'+process.env.META_PHONE_NUMBER_ID+'/messages',{method:'POST',headers:{Authorization:'Bearer '+process.env.META_ACCESS_TOKEN,'Content-Type':'application/json'},body:JSON.stringify({messaging_product:'whatsapp',to:m.from,...content})})
 if(!response.ok)throw Error('Provider unavailable')
 const completed=await db.from('webhook_events').update({completed:true}).eq('id',m.id);if(completed.error)throw completed.error
 }}
 return Response.json({received:true})}catch{return fail('Processing unavailable',503)}
}
