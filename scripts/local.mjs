import {execFileSync} from 'node:child_process'
import {mkdirSync,writeFileSync,readFileSync,existsSync} from 'node:fs'
import {randomBytes} from 'node:crypto'
import {createClient} from '@supabase/supabase-js'
import * as webpush from 'web-push'
const bin=process.platform==='win32'?'npx.cmd':'npx'
const status=JSON.parse(execFileSync(bin,['--yes','supabase@3.8.0','status','-o','json'],{encoding:'utf8',shell:process.platform==='win32',stdio:['ignore','pipe','ignore']}).trim())
if(new URL(status.API_URL).hostname!=='127.0.0.1')throw Error('Local Supabase required')
mkdirSync('.local',{recursive:true})
const path='.local/accounts.json'
const accounts=existsSync(path)?JSON.parse(readFileSync(path,'utf8')):{}
const db=createClient(status.API_URL,status.SERVICE_ROLE_KEY,{auth:{persistSession:false}})
function check(result){if(result.error)throw Error(result.error.message);return result.data}
const gyms=check(await db.from('gyms').select('id,name').order('id'))
if(gyms.length!==2)throw Error('Expected two seeded gyms')
for(const g of gyms){check(await db.from('gyms').update({is_demo:true}).eq('id',g.id))}
for(const [index,g] of gyms.entries()){
 for(const role of ['owner','staff','trainer','member','admin']){
 const email=role+(index+1)+'@example.test'
 const password=accounts[email]||randomBytes(24).toString('base64url')
 const users=check(await db.auth.admin.listUsers()).users
 const user=users.find(u=>u.email===email)
 const data=user?check(await db.auth.admin.updateUserById(user.id,{password})):check(await db.auth.admin.createUser({email,password,email_confirm:true}))
 const id=data.user.id
 accounts[email]=password;writeFileSync(path,JSON.stringify(accounts,null,2),{mode:0o600})
 check(await db.from('profiles').upsert({id,email,full_name:role+' '+(index+1)}))
 if(role==='admin'){check(await db.from('platform_admins').upsert({user_id:id}));continue}
 check(await db.from('gym_users').upsert({gym_id:g.id,user_id:id,role},{onConflict:'gym_id,user_id'}))
 if(role==='member'||role==='trainer')check(await db.from('members').update(role==='member'?{user_id:id}:{trainer_id:id}).eq('gym_id',g.id).eq('member_code','GO-0010'))
 }}
if(!existsSync('.env.local')){const vapid=webpush.generateVAPIDKeys();writeFileSync('.env.local',['APP_ORIGIN=http://localhost:3000','NEXT_PUBLIC_SUPABASE_URL='+status.API_URL,'NEXT_PUBLIC_SUPABASE_ANON_KEY='+status.ANON_KEY,'SUPABASE_SERVICE_ROLE_KEY='+status.SERVICE_ROLE_KEY,'NEXT_PUBLIC_VAPID_PUBLIC_KEY='+vapid.publicKey,'VAPID_PRIVATE_KEY='+vapid.privateKey,'VAPID_SUBJECT=mailto:local@example.test','CRON_SECRET='+randomBytes(32).toString('hex'),'WHATSAPP_PROVIDER=mock','WHATSAPP_ENABLED=false','WHATSAPP_OPERATOR_AUTHORIZED=false','NEXT_PUBLIC_MANUAL_WHATSAPP=true'].join('\n'),{mode:0o600})}
for(const [index,g] of gyms.entries()){
 const cashier=createClient(status.API_URL,status.ANON_KEY,{auth:{persistSession:false}})
 const email='owner'+(index+1)+'@example.test'
 check(await cashier.auth.signInWithPassword({email,password:accounts[email]}))
 const plans=check(await cashier.from('plans').select('id').eq('gym_id',g.id).eq('name','Monthly'))
 const members=check(await cashier.from('members').select('id,member_code').eq('gym_id',g.id).in('member_code',['GO-0014','GO-0015','GO-0016']))
 for(const m of members){
 const key='71000000-0000-4000-8000-'+String(index+1).padStart(4,'0')+m.member_code.slice(-4).padStart(8,'0')
 const issued=check(await cashier.from('payments').select('id').eq('gym_id',g.id).eq('request_key',key))
 if(issued.length)continue
 const command=async(action,p)=>check(await cashier.rpc('gym_command',{g:g.id,action,p}))
 const id=await command('request',{member:m.id,plan:plans[0].id,mode:'cash',key})
 if(m.member_code!=='GO-0016')await command('confirm',{id,verified:true})
 await command('checkin',{member:m.id})
 }
}
console.log('Local configuration ready. Read .local/accounts.json for fictional account credentials.')
