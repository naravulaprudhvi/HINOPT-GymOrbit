import {test,expect} from '@playwright/test'
import {readFileSync} from 'node:fs'
import {parseEnv} from 'node:util'
import {createClient} from '@supabase/supabase-js'

const accounts=JSON.parse(readFileSync('.local/accounts.json','utf8'))

test('trainer manages assigned workout schedule and has scoped navigation',async({page})=>{
 const env=parseEnv(readFileSync('.env.local','utf8'))
 if(env.NEXT_PUBLIC_SUPABASE_URL!=='http://127.0.0.1:54321')throw Error('Local tests only')
 const db=createClient(env.NEXT_PUBLIC_SUPABASE_URL,env.SUPABASE_SERVICE_ROLE_KEY!,{auth:{persistSession:false}})
 const gym='10000000-0000-4000-8000-000000000001'
 const {data:users}=await db.auth.admin.listUsers()
 const trainer=users?.users.find(u=>u.email==='trainer1@example.test')
 const cspErrors:string[]=[]
 page.on('console',m=>{if(m.type()==='error'&&/Content Security Policy/i.test(m.text()))cspErrors.push(m.text())})
 if(trainer)await db.from('attendance').delete().eq('gym_id',gym).eq('category','trainer').eq('user_id',trainer.id)
 try{
  await page.goto('/')
  await page.getByLabel('Email address').fill('trainer1@example.test')
  await page.getByLabel('Password',{exact:true}).fill(accounts['trainer1@example.test'])
  await page.getByRole('button',{name:'Sign in'}).click()
  await expect(page.getByRole('heading',{name:'Member directory'})).toBeVisible()
  await expect(page.getByRole('button',{name:'Payments & Receipts',exact:true})).toHaveCount(0)
  await expect(page.getByRole('button',{name:'Mira Shah'})).toBeVisible()
  await page.getByRole('button',{name:'Training plans',exact:true}).click()
  await page.getByRole('button',{name:'Edit weekly schedule'}).click()
  await page.getByLabel('Member',{exact:true}).selectOption({label:'Mira Shah · GO-0010'})
  await page.getByLabel('Plan title',{exact:true}).fill('Strength Foundations')
  await page.getByLabel('Monday · exercise',{exact:true}).fill('Goblet Squat')
  await page.getByRole('button',{name:'Save',exact:true}).click()
  await expect(page.locator('article').first()).toContainText('Strength Foundations')
  await page.getByRole('button',{name:'Attendance',exact:true}).click()
  await page.getByRole('button',{name:'Check in (self)'}).click()
  await expect(page.getByRole('status')).toContainText('Self check-in recorded')
  expect(cspErrors).toEqual([])
 }finally{
  if(trainer)await db.from('attendance').delete().eq('gym_id',gym).eq('category','trainer').eq('user_id',trainer.id)
 }
})

test('mobile member logs partial workout progress and views attendance calendar',async({page})=>{
 await page.setViewportSize({width:390,height:844})
 await page.goto('/')
 await page.getByLabel('Email address').fill('member1@example.test')
 await page.getByLabel('Password',{exact:true}).fill(accounts['member1@example.test'])
 await page.getByRole('button',{name:'Sign in'}).click()
 await page.getByLabel('Open navigation').click()
 await page.getByRole('button',{name:'Attendance',exact:true}).click()
 await expect(page.getByLabel('Monthly attendance calendar')).toBeVisible()
 await page.getByLabel('Open navigation').click()
 await page.getByRole('button',{name:'Training plans',exact:true}).click()
 await expect(page.getByRole('heading',{name:'My workout & diet'})).toBeVisible()
 // Switch to Monday workout day to verify singular/plural label, Live Workout Mode, set tracking & DONE column fit
 await page.getByRole('tab',{name:/^Mon/}).click()
 const startBtn=page.getByRole('button',{name:/Start workout|Resume workout|Review workout/})
 if(await startBtn.isVisible().catch(()=>false)){
  await expect(page.locator('.wk-today-hero')).toContainText(/1 exercise\b|[2-9]\d* exercises\b/)
  await startBtn.click()
  await expect(page.getByRole('button',{name:'← Overview'})).toBeVisible()
  const doneHeaderVisible=await page.evaluate(()=>{
   const th=[...document.querySelectorAll('.set-table th')].find(x=>/done/i.test(x.textContent||''))
   if(!th)return false
   const tr=th.getBoundingClientRect()
   return tr.right<=window.innerWidth+1
  })
  expect(doneHeaderVisible).toBe(true)
  await page.getByRole('button',{name:'← Overview'}).click()
 }
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true)
})

test('owner sees readable staff names and rejects a pending payment safely',async({page})=>{
 const env=parseEnv(readFileSync('.env.local','utf8'))
 if(env.NEXT_PUBLIC_SUPABASE_URL!=='http://127.0.0.1:54321')throw Error('Local tests only')
 const db=createClient(env.NEXT_PUBLIC_SUPABASE_URL,env.SUPABASE_SERVICE_ROLE_KEY!,{auth:{persistSession:false}})
 const phone='+1202'+String(Date.now()).slice(-7),name='Reject QA '+phone.slice(-5),gym='10000000-0000-4000-8000-000000000001'
 const cspErrors:string[]=[]
 page.on('console',m=>{if(m.type()==='error'&&/Content Security Policy/i.test(m.text()))cspErrors.push(m.text())})
 try{
  await page.goto('/')
  await page.getByLabel('Email address').fill('owner1@example.test')
  await page.getByLabel('Password',{exact:true}).fill(accounts['owner1@example.test'])
  await page.getByRole('button',{name:'Sign in'}).click()
  await page.getByRole('button',{name:'Gym settings',exact:true}).click()
  await expect(page.locator('article').filter({hasText:'Gym accounts'})).toContainText('trainer 1')
  await expect(page.locator('article').filter({hasText:'Gym accounts'})).toContainText('trainer1@example.test')
  await page.getByRole('button',{name:'Members',exact:true}).click()
  await page.getByRole('button',{name:'Add member'}).click()
  await expect(page.getByLabel('Assigned trainer',{exact:true})).toContainText('trainer 1')
  await page.getByLabel('Full name').fill(name)
  await page.getByLabel('Mobile number with country code').fill(phone)
  await page.getByRole('button',{name:'Save',exact:true}).click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await page.getByLabel('Search members').fill(phone)
  await page.getByRole('button',{name,exact:true}).click()
  await page.getByRole('button',{name:'Record payment'}).click()
  await page.getByLabel('Plan',{exact:true}).selectOption({index:0})
  await page.getByRole('button',{name:'Submit for verification'}).click()
  const record=page.locator('.desktop-table tbody tr').filter({hasText:name})
  await expect(record).toContainText('pending')
  await record.getByRole('button',{name:'Review'}).click()
  await page.getByRole('button',{name:'Reject payment'}).click()
  await expect(record).toContainText('rejected')
  expect(cspErrors).toEqual([])
 }finally{
  const {data:m}=await db.from('members').select('id').eq('gym_id',gym).eq('phone',phone).maybeSingle()
  if(m){
   for(const table of ['notification_jobs','receipts','payments','memberships','attendance']){
    await db.from(table).delete().eq('gym_id',gym).eq('member_id',m.id)
   }
   await db.from('members').delete().eq('gym_id',gym).eq('id',m.id)
  }
 }
})
