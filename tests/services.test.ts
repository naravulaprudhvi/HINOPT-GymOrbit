import {afterAll,beforeAll,expect,it,vi} from 'vitest'
import {readFileSync} from 'node:fs'
import {createHmac,randomUUID} from 'node:crypto'
import {createClient} from '@supabase/supabase-js'
import * as push from 'web-push'
import {POST as webhook} from '../app/api/whatsapp/route'
import {POST as jobs} from '../app/api/jobs/route'
import {GET as receipt} from '../app/api/receipt/[id]/route'
import {POST as command} from '../app/api/command/route'
import {PDFDocument} from 'pdf-lib'
import {parseEnv} from 'node:util'
const local=parseEnv(readFileSync('.env.local','utf8'));if(!local.SUPABASE_SERVICE_ROLE_KEY||!local.NEXT_PUBLIC_SUPABASE_ANON_KEY)throw Error('Set local test keys')
if(local.NEXT_PUBLIC_SUPABASE_URL!=='http://127.0.0.1:54321')throw Error('Integration tests require local Supabase')
Object.assign(process.env,local,{WHATSAPP_PROVIDER:'meta',WHATSAPP_ENABLED:'true',META_PHONE_NUMBER_ID:'fictional',META_GRAPH_VERSION:'v24.0',META_VERIFY_TOKEN:'fixture',WHATSAPP_OPERATOR_AUTHORIZED:'true',META_ACCESS_TOKEN:'fixture',META_APP_SECRET:'test-secret'})
const db=createClient(local.NEXT_PUBLIC_SUPABASE_URL,local.SUPABASE_SERVICE_ROLE_KEY,{auth:{persistSession:false}}),keys=JSON.parse(readFileSync('.local/accounts.json','utf8'))
const gym=randomUUID(),member=randomUUID(),plan=randomUUID(),phone='1202555'+String(Date.now()).slice(-4)
const events:string[]=[],outbound:{text?:{body:string};interactive?:unknown}[]=[],uploadedPaths:string[]=[]
let memberToken='',ownerToken='',foreignToken='',trainerToken='',trainerId='',pushStatus=410
async function check<T>(r:PromiseLike<{data:T,error:{message:string}|null}>){const res=await r;if(res.error)throw Error(res.error.message);return res.data}
async function login(email:string){const client=createClient('http://127.0.0.1:54321',local.NEXT_PUBLIC_SUPABASE_ANON_KEY!,{auth:{persistSession:false}});const {data,error}=await client.auth.signInWithPassword({email,password:keys[email]});if(error)throw error;return data.session!}
function authedClient(token:string){return createClient(local.NEXT_PUBLIC_SUPABASE_URL!,local.NEXT_PUBLIC_SUPABASE_ANON_KEY!,{auth:{persistSession:false},global:{headers:{Authorization:'Bearer '+token}}})}
beforeAll(async()=>{const original=global.fetch;vi.stubGlobal('fetch',async(input:RequestInfo|URL,init?:RequestInit)=>{const u=new URL(input instanceof Request?input.url:String(input));if(u.hostname==='graph.facebook.com'){outbound.push(JSON.parse(String(init?.body)));return Response.json({messages:[{id:'fixture'}]})}if(u.hostname==='fcm.googleapis.com')return new Response('',{status:pushStatus});if(u.hostname!=='127.0.0.1')throw Error('External traffic disabled in tests');return original(input,init)})
 const [m,o,f,t]=await Promise.all([login('member1@example.test'),login('owner1@example.test'),login('owner2@example.test'),login('trainer1@example.test')]);memberToken=m.access_token;ownerToken=o.access_token;foreignToken=f.access_token;trainerToken=t.access_token;trainerId=t.user.id
 await check(db.from('gyms').insert({id:gym,name:'Service fixture',whatsapp_enabled:true}));await check(db.from('gym_users').insert([{gym_id:gym,user_id:m.user.id,role:'member'},{gym_id:gym,user_id:o.user.id,role:'owner'},{gym_id:gym,user_id:t.user.id,role:'trainer'}]));await check(db.from('members').insert({gym_id:gym,id:member,user_id:m.user.id,full_name:'मीरा Fixture',phone:'+'+phone}));await check(db.from('plans').insert({gym_id:gym,id:plan,name:'Fixture monthly',price:100,duration_days:30}))
})
afterAll(async()=>{vi.unstubAllGlobals();if(uploadedPaths.length)await db.storage.from('gym-private').remove(uploadedPaths);for(const t of ['workout_plans','diet_plans','notification_logs','notification_jobs','push_subscriptions','notification_preferences','payment_corrections','receipts','payments','memberships','whatsapp_sessions','whatsapp_account_links','audit_logs','plans','members','gym_users'])await check(db.from(t).delete().eq('gym_id',gym));await check(db.from('gyms').delete().eq('id',gym));if(events.length)await check(db.from('webhook_events').delete().in('id',events))})
async function send(text:string,id=randomUUID()){events.push(id);const raw=JSON.stringify({entry:[{changes:[{value:{metadata:{phone_number_id:'fictional'},messages:[{id,from:phone,timestamp:String(Math.floor(Date.now()/1000)),text:{body:text}}]}}]}]});return webhook(new Request('http://localhost/api/whatsapp',{method:'POST',headers:{'x-hub-signature-256':'sha256='+createHmac('sha256','test-secret').update(raw).digest('hex')},body:raw}))}
async function act(token:string,action:string,payload:Record<string,unknown>){const r=await command(new Request('http://localhost/api/command',{method:'POST',headers:{Authorization:'Bearer '+token},body:JSON.stringify({gym,action,payload})}));expect(r.status).toBe(200);return (await r.json()).id}
it('gates WhatsApp records, verifies one-time link, routes a renewal and deduplicates replay',async()=>{
 expect((await send('membership')).ok).toBe(true);expect(outbound.at(-1)?.text?.body).toContain('Sign in');expect(outbound.at(-1)?.text?.body).not.toContain('मीरा Fixture')
 const code=await act(memberToken,'wa_link',{member});expect((await send('LINK '+code)).ok).toBe(true);expect(outbound.at(-1)?.interactive).toBeTruthy()
 expect((await send('membership')).ok).toBe(true);expect(outbound.at(-1)?.text?.body).toContain('unpaid')
 const id=randomUUID();expect((await send('request/'+plan,id)).ok).toBe(true);const n=outbound.length;expect((await send('request/'+plan,id)).ok).toBe(true);expect(outbound).toHaveLength(n)
 const payments=await check(db.from('payments').select('*').eq('gym_id',gym));expect(payments).toHaveLength(1);expect(payments![0].status).toBe('pending')
})
it('confirms concurrently once, produces a private PDF, rejects unauthorized callers and syncs WhatsApp',async()=>{
 const payment=await act(memberToken,'request',{member,plan,mode:'upi',reference:'FIXTURE-REFERENCE',key:randomUUID()})
 const unauth=await command(new Request('http://localhost/api/command',{method:'POST',headers:{Authorization:'Bearer '+memberToken},body:JSON.stringify({gym,action:'confirm',payload:{id:payment,verified:true}})}));expect(unauth.status).toBe(403)
 await Promise.all([act(ownerToken,'confirm',{id:payment,verified:true}),act(ownerToken,'confirm',{id:payment,verified:true})])
 await act(ownerToken,'correction',{id:payment,amount:'90',mode:'upi',reference:'AMENDED',reason:'Verified cashbook correction',verified:true,key:randomUUID()});expect(await check(db.from('payment_corrections').select('id').eq('gym_id',gym))).toHaveLength(1)
 const dir=await check(db.from('member_directory').select('membership_status,end_date').eq('gym_id',gym).eq('id',member).single())
 expect(dir!.membership_status).toBe('active')
 expect((await send('membership')).ok).toBe(true);expect(outbound.at(-1)?.text?.body).toContain('active through '+dir!.end_date)
 const receipts=await check(db.from('receipts').select('id').eq('gym_id',gym).eq('payment_id',payment));expect(receipts).toHaveLength(1)
 const ctx={params:Promise.resolve({id:receipts![0].id})};const req=(token:string)=>new Request('http://localhost/api/receipt',{headers:{Authorization:'Bearer '+token}})
 expect((await receipt(req(foreignToken),ctx)).status).toBe(404);expect((await receipt(req(trainerToken),ctx)).status).toBe(404)
 const started=Date.now();const pdf=await receipt(req(memberToken),ctx);expect(pdf.headers.get('Content-Type')).toBe('application/pdf');expect((await PDFDocument.load(await pdf.arrayBuffer())).getPageCount()).toBe(1);expect(Date.now()-started).toBeLessThan(3000)
 const unassigned=await command(new Request('http://localhost/api/command',{method:'POST',headers:{Authorization:'Bearer '+trainerToken},body:JSON.stringify({gym,action:'workout',payload:{member,title:'Split',content:[{day:'Monday',exercise:'Squat'}]}})}));expect(unassigned.status).toBe(403)
})
it('rejects payments safely, handles idempotent corrections, and protects diet PDF & profile photo',async()=>{
 const rejected=await act(memberToken,'request',{member,plan,mode:'upi',reference:'REJECT-ME',key:randomUUID()})
 await act(ownerToken,'reject',{id:rejected})
 const rejRow=await check(db.from('payments').select('status,membership_id').eq('gym_id',gym).eq('id',rejected).single())
 expect(rejRow!.status).toBe('rejected');expect(rejRow!.membership_id).toBeNull()
 const reconfirm=await command(new Request('http://localhost/api/command',{method:'POST',headers:{Authorization:'Bearer '+ownerToken},body:JSON.stringify({gym,action:'confirm',payload:{id:rejected,verified:true}})}));expect(reconfirm.status).toBe(403)
 const paid=await act(memberToken,'request',{member,plan,mode:'cash',key:randomUUID()})
 await act(ownerToken,'confirm',{id:paid,verified:true})
 const corrKey=randomUUID()
 await act(ownerToken,'correction',{id:paid,amount:'95',mode:'upi',reference:'CORR-95',reason:'Verified bank adjustment',verified:true,key:corrKey})
 await act(ownerToken,'correction',{id:paid,amount:'95',mode:'upi',reference:'CORR-95',reason:'Verified bank adjustment',verified:true,key:corrKey})
 const corrs=await check(db.from('payment_corrections').select('id').eq('gym_id',gym).eq('payment_id',paid));expect(corrs).toHaveLength(1)
 const amendedReceipt=await check(db.from('receipts').select('snapshot').eq('gym_id',gym).eq('payment_id',paid).single());expect(Number(amendedReceipt!.snapshot.amount)).toBe(95);expect(amendedReceipt!.snapshot.amended).toBeTruthy()
 await check(db.from('members').update({trainer_id:trainerId}).eq('gym_id',gym).eq('id',member))
 const trainerClient=authedClient(trainerToken),memberClient=authedClient(memberToken),foreignClient=authedClient(foreignToken),ownerClient=authedClient(ownerToken)
 const pdfDoc=await PDFDocument.create();pdfDoc.addPage([200,200]);const dietBytes=await pdfDoc.save()
 const dietPath=gym+'/'+member+'/'+randomUUID()+'.pdf';uploadedPaths.push(dietPath)
 expect((await trainerClient.storage.from('gym-private').upload(dietPath,dietBytes,{contentType:'application/pdf'})).error).toBeNull()
 await act(trainerToken,'diet',{member,title:'Balanced Plan',content:[{day:'Monday',instructions:'Hydrate well'}],attachment:dietPath})
 expect((await memberClient.storage.from('gym-private').download(dietPath)).error).toBeNull()
 expect((await foreignClient.storage.from('gym-private').download(dietPath)).error).toBeTruthy()
 const pngBytes=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=','base64')
 const photoPath=gym+'/'+member+'/'+randomUUID()+'.png';uploadedPaths.push(photoPath)
 expect((await ownerClient.storage.from('gym-private').upload(photoPath,pngBytes,{contentType:'image/png'})).error).toBeNull()
 await act(ownerToken,'asset',{member,path:photoPath})
 expect((await memberClient.storage.from('gym-private').download(photoPath)).error).toBeNull()
 expect((await foreignClient.storage.from('gym-private').download(photoPath)).error).toBeTruthy()
})
it('retries temporary push failures and removes a gone subscription',async()=>{
 const keypair=push.generateVAPIDKeys(),endpoint='https://fcm.googleapis.com/send/'+randomUUID()
 await act(memberToken,'push',{member,subscription:{endpoint,keys:{p256dh:keypair.publicKey,auth:Buffer.alloc(16,8).toString('base64url')}}})
 await act(memberToken,'preferences',{member,enabled:true})
 await check(db.from('notification_jobs').insert({gym_id:gym,member_id:member,kind:'test',dedupe:'test'}));const run=()=>jobs(new Request('http://localhost/api/jobs',{method:'POST',headers:{Authorization:'Bearer '+local.CRON_SECRET}}))
 pushStatus=503;expect((await run()).status).toBe(200);const pending=await check(db.from('notification_jobs').select('*').eq('gym_id',gym).eq('dedupe','test').single());expect(pending.completed_at).toBeNull();expect(pending.attempts).toBe(1)
 await check(db.from('notification_jobs').update({due_at:new Date(0).toISOString()}).eq('id',pending.id));pushStatus=410;expect((await run()).status).toBe(200);expect(await check(db.from('push_subscriptions').select('*').eq('endpoint',endpoint))).toHaveLength(0)
})
