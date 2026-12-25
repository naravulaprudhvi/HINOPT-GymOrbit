import {afterAll,beforeAll,expect,it,vi} from 'vitest'
import {readFileSync} from 'node:fs'
import {randomUUID} from 'node:crypto'
import {parseEnv} from 'node:util'
import {createClient} from '@supabase/supabase-js'
import {GET as simGet,POST as simPost} from '../app/api/whatsapp/simulator/route'
import {POST as command} from '../app/api/command/route'
import {resolveWhatsAppProviderMode,isSimulatorAllowed} from '../lib/whatsapp-provider'

const local=parseEnv(readFileSync('.env.local','utf8'))
if(local.NEXT_PUBLIC_SUPABASE_URL!=='http://127.0.0.1:54321')throw Error('Local Supabase required')
Object.assign(process.env,local,{
  WHATSAPP_PROVIDER:'mock',
  WHATSAPP_ENABLED:'false',
  WHATSAPP_OPERATOR_AUTHORIZED:'false',
  META_GRAPH_VERSION:'',
  META_PHONE_NUMBER_ID:'',
  META_ACCESS_TOKEN:'',
  META_APP_SECRET:'',
  META_VERIFY_TOKEN:''
})

const db=createClient(local.NEXT_PUBLIC_SUPABASE_URL,local.SUPABASE_SERVICE_ROLE_KEY!,{auth:{persistSession:false}})
const keys=JSON.parse(readFileSync('.local/accounts.json','utf8'))
const demoGym=randomUUID(),prodGym=randomUUID(),memberA=randomUUID(),memberB=randomUUID(),planId=randomUUID()
let ownerToken='',memberToken='',trainerToken='',foreignToken='',metaCalls=0

async function check<T>(r:PromiseLike<{data:T;error:{message:string}|null}>){const res=await r;if(res.error)throw Error(res.error.message);return res.data}
async function login(email:string){const c=createClient('http://127.0.0.1:54321',local.NEXT_PUBLIC_SUPABASE_ANON_KEY!,{auth:{persistSession:false}});const {data,error}=await c.auth.signInWithPassword({email,password:keys[email]});if(error)throw error;return data.session!}

beforeAll(async()=>{
  const original=global.fetch
  vi.stubGlobal('fetch',async(input:RequestInfo|URL,init?:RequestInit)=>{
    const u=new URL(input instanceof Request?input.url:String(input))
    if(u.hostname.includes('graph.facebook.com')){metaCalls++;throw Error('Meta API call forbidden in mock mode')}
    if(u.hostname!=='127.0.0.1')throw Error('External traffic disabled in tests')
    return original(input,init)
  })
  const [o,m,t,f]=await Promise.all([login('owner1@example.test'),login('member1@example.test'),login('trainer1@example.test'),login('owner2@example.test')])
  ownerToken=o.access_token;memberToken=m.access_token;trainerToken=t.access_token;foreignToken=f.access_token
  await check(db.from('gyms').insert([{id:demoGym,name:'Sim Demo Gym',is_demo:true},{id:prodGym,name:'Real Prod Gym',is_demo:false}]))
  await check(db.from('gym_users').insert([
    {gym_id:demoGym,user_id:o.user.id,role:'owner'},
    {gym_id:demoGym,user_id:m.user.id,role:'member'},
    {gym_id:demoGym,user_id:t.user.id,role:'trainer'},
    {gym_id:prodGym,user_id:o.user.id,role:'owner'}
  ]))
  await check(db.from('members').insert([
    {gym_id:demoGym,id:memberA,user_id:m.user.id,full_name:'Sim Mira',phone:'+12025558801'},
    {gym_id:demoGym,id:memberB,user_id:null,full_name:'Sim Other',phone:'+12025558802'}
  ]))
  await check(db.from('plans').insert({gym_id:demoGym,id:planId,name:'Demo Monthly',price:1500,duration_days:30}))
  const start=new Date(Date.now()-27*86400000).toISOString().slice(0,10),end=new Date(Date.now()+3*86400000).toISOString().slice(0,10)
  await check(db.from('memberships').insert([
    {gym_id:demoGym,member_id:memberA,plan_id:planId,start_date:start,end_date:end,plan_price_snapshot:1500,plan_name:'Demo Monthly'},
    {gym_id:demoGym,member_id:memberB,plan_id:planId,start_date:start,end_date:end,plan_price_snapshot:1500,plan_name:'Demo Monthly'}
  ]))
})

afterAll(async()=>{
  vi.unstubAllGlobals()
  for(const g of [demoGym,prodGym]){
    for(const t of ['whatsapp_sim_messages','notification_jobs','receipts','payments','memberships','audit_logs','plans','members','gym_users']){
      await db.from(t).delete().eq('gym_id',g)
    }
    await db.from('gyms').delete().eq('id',g)
  }
})

const callPost=(token:string,body:Record<string,unknown>)=>simPost(new Request('http://localhost/api/whatsapp/simulator',{method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify(body)}))
const callGet=(token:string,gym:string)=>simGet(new Request('http://localhost/api/whatsapp/simulator?gym='+gym,{headers:{Authorization:'Bearer '+token}}))

it('activates mock provider without Meta credentials and makes zero Meta calls',()=>{
  expect(resolveWhatsAppProviderMode()).toBe('mock')
  expect(isSimulatorAllowed()).toBe(true)
  expect(metaCalls).toBe(0)
})

it('blocks unauthenticated, trainer, cross-gym, impersonation, reset-by-member, and non-demo gyms',async()=>{
  expect((await callGet('',demoGym)).status).toBe(401)
  expect((await callGet(trainerToken,demoGym)).status).toBe(403)
  expect((await callGet(foreignToken,demoGym)).status).toBe(403)
  expect((await callGet(ownerToken,prodGym)).status).toBe(403)
  // RLS hides other members from memberToken entirely (404 avoids existence oracle).
  expect((await callPost(memberToken,{gym:demoGym,action:'send',member:memberB,text:'Hi'})).status).toBe(404)
  expect((await callPost(memberToken,{gym:demoGym,action:'reset',member:memberA})).status).toBe(403)
})

it('handles interactive English/Telugu menu, real pending renewal request, and demo receipt stamp',async()=>{
  const hi=await callPost(memberToken,{gym:demoGym,action:'send',member:memberA,text:'Hi'})
  expect(hi.status).toBe(200)
  const hiJson=await hi.json()
  expect(hiJson.outbound.metadata.buttons.length).toBeGreaterThan(5)

  const te=await callPost(memberToken,{gym:demoGym,action:'send',member:memberA,text:'సభ్యత్వం'})
  expect(te.status).toBe(200)
  const teJson=await te.json()
  expect(teJson.outbound.body).toContain('EXPIRING')

  const req=await callPost(memberToken,{gym:demoGym,action:'send',member:memberA,text:'request/'+planId})
  expect(req.status).toBe(200)
  const reqJson=await req.json()
  expect(reqJson.outbound.message_type).toBe('payment_request')
  expect(reqJson.outbound.metadata.payment_status).toBe('pending')

  const paymentId=reqJson.outbound.metadata.payment_id as string
  const payRow=await check(db.from('payments').select('status,is_demo').eq('gym_id',demoGym).eq('id',paymentId).single())
  expect(payRow!.status).toBe('pending')
  expect(payRow!.is_demo).toBe(true)

  const conf=await command(new Request('http://localhost/api/command',{method:'POST',headers:{Authorization:'Bearer '+ownerToken},body:JSON.stringify({gym:demoGym,action:'confirm',payload:{id:paymentId,verified:true}})}))
  expect(conf.status).toBe(200)

  const recMsg=await callPost(memberToken,{gym:demoGym,action:'send',member:memberA,text:'receipts'})
  const recJson=await recMsg.json()
  expect(recJson.outbound.message_type).toBe('receipt')
  expect(recJson.outbound.metadata.receipt_demo).toBe(true)
  expect(metaCalls).toBe(0)
})

it('sends bulk reminders with daily dedupe, simulates failure & retry, and resets cleanly',async()=>{
  const first=await (await callPost(ownerToken,{gym:demoGym,action:'bulk_remind',bucket:'3',simulateFailure:true})).json()
  expect(first.failed).toBe(1)
  const second=await (await callPost(ownerToken,{gym:demoGym,action:'bulk_remind',bucket:'3'})).json()
  expect(second.skipped).toBe(1)

  const history=await (await simGet(new Request('http://localhost/api/whatsapp/simulator?gym='+demoGym+'&member='+memberB,{headers:{Authorization:'Bearer '+ownerToken}}))).json()
  const failed=history.messages.find((m:{delivery_status:string})=>m.delivery_status==='failed')
  expect(failed).toBeTruthy()

  const retried=await (await callPost(ownerToken,{gym:demoGym,action:'retry',messageId:failed.id,simulateFailure:false})).json()
  expect(retried.message.delivery_status).toBe('delivered')
  expect(retried.message.attempts).toBe(2)

  const rst=await callPost(ownerToken,{gym:demoGym,action:'reset',member:memberB})
  expect(rst.status).toBe(200)
  const after=await (await simGet(new Request('http://localhost/api/whatsapp/simulator?gym='+demoGym+'&member='+memberB,{headers:{Authorization:'Bearer '+ownerToken}}))).json()
  expect(after.messages).toHaveLength(0)
  expect(metaCalls).toBe(0)
})
