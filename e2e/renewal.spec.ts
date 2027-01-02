import {test,expect} from '@playwright/test'
import {readFileSync} from 'node:fs'
import {parseEnv} from 'node:util'
import {createClient} from '@supabase/supabase-js'
test('front desk registers a member, confirms cash, downloads receipt and records attendance',async({page})=>{
 const env=parseEnv(readFileSync('.env.local','utf8'));if(env.NEXT_PUBLIC_SUPABASE_URL!=='http://127.0.0.1:54321')throw Error('Local tests only')
 const db=createClient(env.NEXT_PUBLIC_SUPABASE_URL,env.SUPABASE_SERVICE_ROLE_KEY!,{auth:{persistSession:false}})
 const phone='+1202'+String(Date.now()).slice(-7),name='QA Member '+phone.slice(-5),gym='10000000-0000-4000-8000-000000000001'
 try{
 await page.goto('/');await page.getByLabel('Email address').fill('staff1@example.test');await page.getByLabel('Password',{exact:true}).fill(JSON.parse(readFileSync('.local/accounts.json','utf8'))['staff1@example.test']);await page.getByRole('button',{name:'Sign in'}).click()
 await page.getByRole('button',{name:'Add member'}).click();await page.getByLabel('Full name').fill(name);await page.getByLabel('Mobile number with country code').fill(phone);await page.getByRole('button',{name:'Save',exact:true}).click();await expect(page.getByRole('dialog')).toHaveCount(0)
 await page.getByLabel('Search members').fill(phone);await page.getByRole('button',{name,exact:true}).click();await page.getByRole('button',{name:'Record payment'}).click();await page.getByLabel('Plan',{exact:true}).selectOption({index:0})
 await page.getByRole('button',{name:'Submit for verification'}).click();const record=page.locator('.desktop-table tbody tr').filter({hasText:name});await record.getByRole('button',{name:'Review'}).click();await page.getByLabel('Payment verification').selectOption('true');await page.getByRole('button',{name:'Confirm verified payment'}).click();await expect(record).toContainText('confirmed')
 await page.getByRole('button',{name:'Payments & Receipts',exact:true}).click();await page.getByRole('tab',{name:/^Receipts/}).click();const download=page.waitForEvent('download');await page.locator('.desktop-table tbody tr').filter({hasText:name}).getByRole('button',{name:'PDF'}).click();expect((await download).suggestedFilename()).toMatch(/\.pdf$/)
 await page.getByRole('button',{name:'Attendance',exact:true}).click();await page.getByRole('button',{name:'Check in',exact:true}).click();await expect(page.locator('dialog select option').filter({hasText:name})).toBeAttached();await page.getByLabel('Member',{exact:true}).selectOption({label:(await page.locator('dialog select option').allTextContents()).find(s=>s.includes(name))!});await page.getByRole('dialog').getByRole('button',{name:'Check in',exact:true}).click();await expect(page.locator('article').filter({hasText:name})).toBeVisible()
 }finally{
 const {data:m}=await db.from('members').select('id').eq('gym_id',gym).eq('phone',phone).maybeSingle();if(m){for(const table of ['notification_jobs','receipts','payments','memberships','attendance']){const {error}=await db.from(table).delete().eq('gym_id',gym).eq('member_id',m.id);if(error)throw error}await db.from('members').delete().eq('gym_id',gym).eq('id',m.id)}
 }
})
