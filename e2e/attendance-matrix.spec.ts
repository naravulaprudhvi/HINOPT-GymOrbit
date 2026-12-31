import {test,expect,type Page} from '@playwright/test'
import {readFileSync} from 'node:fs'
import {parseEnv} from 'node:util'
import {createClient} from '@supabase/supabase-js'

const accounts=JSON.parse(readFileSync('.local/accounts.json','utf8'))
const GYM1='10000000-0000-4000-8000-000000000001'

function localDb(){
 const env=parseEnv(readFileSync('.env.local','utf8'))
 if(env.NEXT_PUBLIC_SUPABASE_URL!=='http://127.0.0.1:54321')throw Error('Local tests only')
 return createClient(env.NEXT_PUBLIC_SUPABASE_URL,env.SUPABASE_SERVICE_ROLE_KEY!,{auth:{persistSession:false}})
}

async function signIn(page:Page,email:string){
 await page.goto('/')
 await page.getByLabel('Email address').fill(email)
 await page.getByLabel('Password',{exact:true}).fill(accounts[email])
 await page.getByRole('button',{name:'Sign in'}).click()
}

test('owner views all attendance categories, logs manual status with reason, and sees correction history',async({page})=>{
 const db=localDb()
 const {data:m}=await db.from('members').select('id').eq('gym_id',GYM1).eq('member_code','GO-0010').single()
 const testDate='2026-01-15'
 try{
  await signIn(page,'owner1@example.test')
  await page.getByRole('navigation',{name:'Main navigation'}).getByRole('button',{name:'Attendance',exact:true}).click()
  await expect(page.getByRole('button',{name:'Members',exact:true}).last()).toBeVisible()
  await expect(page.getByRole('button',{name:'Staff',exact:true})).toBeVisible()
  await expect(page.getByRole('button',{name:'Trainers',exact:true})).toBeVisible()
  await expect(page.getByRole('button',{name:'Corrections',exact:true})).toBeVisible()

  // Entrance QR modal renders QR image
  await page.getByRole('button',{name:'Entrance QR'}).click()
  await expect(page.getByAltText('Entrance QR')).toBeVisible()
  await page.getByLabel('Close').click()

  // Record / mark with mandatory audit reason
  await page.getByRole('button',{name:'Record / mark'}).click()
  await page.getByLabel('Member (if Member category)').selectOption(m!.id)
  await page.getByLabel('Date').fill(testDate)
  await page.getByLabel('Status',{exact:true}).selectOption('leave')
  await page.getByLabel('Reason (required, 5+ chars)').fill('QA medical leave record')
  await page.getByRole('button',{name:'Save record'}).click()
  await expect(page.getByRole('status')).toContainText('Attendance recorded')

  // Filter to the recorded date and verify the leave record with audit reason
  await page.getByLabel('From',{exact:true}).fill(testDate)
  await page.getByLabel('To',{exact:true}).fill(testDate)
  const recordRow=page.locator('.desktop-table tbody tr').filter({hasText:'QA medical leave record'})
  await expect(recordRow).toBeVisible()
  await expect(recordRow).toContainText(/leave|absent/i)

  // Apply an audited correction and verify it appears in Corrections tab
  await recordRow.getByRole('button',{name:'Correct'}).click()
  await page.getByLabel('Updated status').selectOption('corrected')
  await page.getByLabel('Correction reason (required, 5+ chars)').fill('QA verified leave correction')
  await page.getByRole('button',{name:'Apply correction'}).click()
  await expect(page.getByRole('status')).toContainText('Attendance corrected')
  await page.getByRole('button',{name:'Corrections',exact:true}).click()
  await expect(page.locator('article')).toContainText('QA verified leave correction')
 }finally{
  await db.from('attendance_corrections').delete().eq('gym_id',GYM1).eq('reason','QA verified leave correction')
  if(m)await db.from('attendance').delete().eq('gym_id',GYM1).eq('member_id',m.id).eq('attendance_date',testDate)
 }
})

test('staff self check-in/out works and owner-only attendance tabs are hidden',async({page})=>{
 const db=localDb()
 const {data:users}=await db.auth.admin.listUsers()
 const staff=users?.users.find(u=>u.email==='staff1@example.test')
 if(staff)await db.from('attendance').delete().eq('gym_id',GYM1).eq('category','staff').eq('user_id',staff.id)
 try{
  await signIn(page,'staff1@example.test')
  await page.getByRole('navigation',{name:'Main navigation'}).getByRole('button',{name:'Attendance',exact:true}).click()
  await expect(page.getByRole('button',{name:'Staff',exact:true})).toHaveCount(0)
  await expect(page.getByRole('button',{name:'Trainers',exact:true})).toHaveCount(0)
  await expect(page.getByRole('button',{name:'Corrections',exact:true})).toHaveCount(0)
  await page.getByRole('button',{name:'Check in (self)'}).click()
  await expect(page.getByRole('status')).toContainText('Self check-in recorded')
  await page.getByRole('button',{name:'Check out (self)'}).click()
  await expect(page.getByRole('status')).toContainText('Self check-out recorded')
 }finally{
  if(staff)await db.from('attendance').delete().eq('gym_id',GYM1).eq('category','staff').eq('user_id',staff.id)
 }
})

test('trainer toggles Assigned only filter and cannot see owner-only tabs',async({page})=>{
 await signIn(page,'trainer1@example.test')
 await page.getByRole('navigation',{name:'Main navigation'}).getByRole('button',{name:'Attendance',exact:true}).click()
 await expect(page.getByRole('button',{name:'Staff',exact:true})).toHaveCount(0)
 await expect(page.getByRole('button',{name:'Trainers',exact:true})).toHaveCount(0)
 await expect(page.getByRole('button',{name:'Corrections',exact:true})).toHaveCount(0)
 const box=page.getByLabel('Assigned only')
 await expect(box).toBeVisible()
 await box.check()
 await expect(box).toBeChecked()
 await box.uncheck()
 await expect(box).not.toBeChecked()
 await page.getByRole('button',{name:'My attendance'}).click()
 await expect(page.getByRole('heading',{name:'My attendance'})).toBeVisible()
})
