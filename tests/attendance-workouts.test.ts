import {afterAll,beforeAll,expect,it} from 'vitest'
import {readFileSync} from 'node:fs'
import {randomUUID} from 'node:crypto'
import {parseEnv} from 'node:util'
import {createClient} from '@supabase/supabase-js'
import {POST as command} from '../app/api/command/route'
import {POST as simPost} from '../app/api/whatsapp/simulator/route'

const local=parseEnv(readFileSync('.env.local','utf8'))
if(local.NEXT_PUBLIC_SUPABASE_URL!=='http://127.0.0.1:54321')throw Error('Local Supabase required')
Object.assign(process.env,local,{WHATSAPP_PROVIDER:'mock',WHATSAPP_ENABLED:'false',WHATSAPP_OPERATOR_AUTHORIZED:'false'})

const db=createClient(local.NEXT_PUBLIC_SUPABASE_URL,local.SUPABASE_SERVICE_ROLE_KEY!,{auth:{persistSession:false}})
const keys=JSON.parse(readFileSync('.local/accounts.json','utf8'))
const gym=randomUUID(),foreignGym=randomUUID(),memberId=randomUUID(),planId=randomUUID()
let ownerToken='',staffToken='',trainerToken='',memberToken='',foreignToken='',trainerId='',staffId=''

async function check<T>(r:PromiseLike<{data:T;error:{message:string}|null}>){const res=await r;if(res.error)throw Error(res.error.message);return res.data as NonNullable<T>}
async function login(email:string){const c=createClient('http://127.0.0.1:54321',local.NEXT_PUBLIC_SUPABASE_ANON_KEY!,{auth:{persistSession:false}});const {data,error}=await c.auth.signInWithPassword({email,password:keys[email]});if(error)throw error;return data.session!}
function clientFor(token:string){return createClient(local.NEXT_PUBLIC_SUPABASE_URL!,local.NEXT_PUBLIC_SUPABASE_ANON_KEY!,{auth:{persistSession:false},global:{headers:{Authorization:'Bearer '+token}}})}
async function act(token:string,action:string,payload:Record<string,unknown>,g=gym){
  const res=await command(new Request('http://localhost/api/command',{method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify({gym:g,action,payload})}))
  return {status:res.status,data:await res.json()}
}

beforeAll(async()=>{
  const [o,s,t,m,f]=await Promise.all([login('owner1@example.test'),login('staff1@example.test'),login('trainer1@example.test'),login('member1@example.test'),login('owner2@example.test')])
  ownerToken=o.access_token;staffToken=s.access_token;trainerToken=t.access_token;memberToken=m.access_token;foreignToken=f.access_token
  trainerId=t.user.id;staffId=s.user.id
  await check(db.from('gyms').insert([{id:gym,name:'Attendance & Workout Gym',is_demo:true,timezone:'Asia/Kolkata'},{id:foreignGym,name:'Foreign Gym',is_demo:true,timezone:'Asia/Kolkata'}]))
  await check(db.from('gym_users').insert([
    {gym_id:gym,user_id:o.user.id,role:'owner'},
    {gym_id:gym,user_id:staffId,role:'staff'},
    {gym_id:gym,user_id:trainerId,role:'trainer'},
    {gym_id:gym,user_id:m.user.id,role:'member'},
    {gym_id:foreignGym,user_id:f.user.id,role:'owner'}
  ]))
  await check(db.from('members').insert({gym_id:gym,id:memberId,user_id:m.user.id,trainer_id:trainerId,full_name:'Workout Member',phone:'+12025557701'}))
  await check(db.from('plans').insert({gym_id:gym,id:planId,name:'Monthly',price:1200,duration_days:30}))
  await check(db.from('memberships').insert({gym_id:gym,member_id:memberId,plan_id:planId,start_date:new Date(Date.now()-86400000).toISOString().slice(0,10),end_date:new Date(Date.now()+29*86400000).toISOString().slice(0,10),plan_price_snapshot:1200,plan_name:'Monthly'}))
})

afterAll(async()=>{
  for(const g of [gym,foreignGym]){
    for(const t of ['workout_logs','workout_templates','workout_plans','diet_plans','attendance_corrections','attendance','notification_logs','notification_jobs','whatsapp_sim_messages','payment_corrections','receipts','payments','audit_logs','memberships','plans','members','gym_users']){
      await check(db.from(t).delete().eq('gym_id',g))
    }
    await check(db.from('gyms').delete().eq('id',g))
  }
})

it('enforces category-based attendance access, prevents duplicates, and audits owner corrections',async()=>{
  expect((await act(memberToken,'att_checkin',{category:'member',member:memberId,entrance:gym})).status).toBe(200)
  expect((await act(memberToken,'att_checkin',{category:'member',member:memberId,entrance:gym})).status).toBe(200)
  expect((await act(staffToken,'att_checkin',{category:'staff'})).status).toBe(200)
  expect((await act(trainerToken,'att_checkin',{category:'trainer'})).status).toBe(200)
  expect((await act(trainerToken,'att_checkin',{category:'trainer'})).status).toBe(200)

  const ownerRows=await check(clientFor(ownerToken).from('attendance').select('id,category').eq('gym_id',gym))
  expect(ownerRows).toHaveLength(3)

  const staffRows=await check(clientFor(staffToken).from('attendance').select('category').eq('gym_id',gym))
  expect(staffRows.map(r=>r.category).sort()).toEqual(['member','staff'])

  const trainerRows=await check(clientFor(trainerToken).from('attendance').select('category').eq('gym_id',gym))
  expect(trainerRows.map(r=>r.category).sort()).toEqual(['member','trainer'])

  const memberRows=await check(clientFor(memberToken).from('attendance').select('category').eq('gym_id',gym))
  expect(memberRows.map(r=>r.category)).toEqual(['member'])

  const foreignRows=await check(clientFor(foreignToken).from('attendance').select('id').eq('gym_id',gym))
  expect(foreignRows).toHaveLength(0)

  const staffAttId=ownerRows.find(r=>r.category==='staff')!.id
  expect((await act(staffToken,'att_correct',{id:staffAttId,status:'present',reason:'Unauthorized'})).status).toBe(403)
  expect((await act(ownerToken,'att_correct',{id:staffAttId,status:'corrected',reason:'Adjusted shift start time'})).status).toBe(200)
  expect(await check(db.from('attendance_corrections').select('id').eq('gym_id',gym))).toHaveLength(1)
})

it('manages templates, structured workout plans, partial logs, archiving, reassignment, and WhatsApp retrieval',async()=>{
  const tpl=await act(trainerToken,'wk_template_save',{name:'Upper Lower Demo',goal:'strength',experience_level:'intermediate',weekly_days:4,schedule:[{day:'Monday',focus:'Upper',exercises:[{name:'Bench Press',muscle_group:'Chest',order:1,type:'strength',sets:'4',reps:'8',rest_seconds:90}]}]})
  expect(tpl.status).toBe(200)

  const created=await act(trainerToken,'wk_plan_save',{member:memberId,title:'Strength Block 1',goal:'strength',experience_level:'intermediate',weekly_days:4,status:'active',content:[{day:'Monday',focus:'Upper Power',duration_minutes:50,rest_day:false,exercises:[{name:'Bench Press',muscle_group:'Chest',order:1,type:'strength',sets:'4',reps:'8',rest_seconds:90}]}]})
  expect(created.status).toBe(200)
  const wpId=created.data.id as string

  expect((await act(memberToken,'wk_plan_save',{id:wpId,member:memberId,title:'Tamper',content:[]})).status).toBe(403)

  const partial=await act(memberToken,'wk_log_save',{id:wpId,session_date:'2026-12-25',day_of_week:'Monday',status:'in_progress',completed_exercises:[{order:1,name:'Bench Press',completed:false,actual_sets:'2',actual_reps:'8',actual_weight:'50kg'}]})
  expect(partial.status).toBe(200)

  const resumed=await act(memberToken,'wk_log_save',{id:wpId,session_date:'2026-12-25',day_of_week:'Monday',status:'completed',completed_exercises:[{order:1,name:'Bench Press',completed:true,actual_sets:'4',actual_reps:'8',actual_weight:'50kg'}]})
  expect(resumed.status).toBe(200)

  expect((await act(trainerToken,'wk_log_feedback',{id:resumed.data.id,member:memberId,feedback:'Great bar speed!'})).status).toBe(200)

  const simRes=await simPost(new Request('http://localhost/api/whatsapp/simulator',{method:'POST',headers:{Authorization:'Bearer '+memberToken,'Content-Type':'application/json'},body:JSON.stringify({gym,action:'send',member:memberId,text:'workout'})}))
  expect(simRes.status).toBe(200)
  expect((await simRes.json()).outbound.body).toContain('Strength Block 1')

  expect((await act(ownerToken,'wk_plan_reassign',{member:memberId,trainer:null})).status).toBe(200)
  expect((await act(trainerToken,'wk_plan_archive',{id:wpId})).status).toBe(403)
  expect((await act(ownerToken,'wk_plan_archive',{id:wpId})).status).toBe(200)
})

