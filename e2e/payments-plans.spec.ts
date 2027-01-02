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

test('owner creates and edits a membership plan',async({page})=>{
 const db=localDb()
 const planName='QA Plan '+String(Date.now()).slice(-6)
 try{
  await signIn(page,'owner1@example.test')
  await page.getByRole('navigation',{name:'Main navigation'}).getByRole('button',{name:'Membership plans',exact:true}).click()
  await page.getByRole('button',{name:'Create plan'}).click()
  await page.getByLabel('Plan name').fill(planName)
  await page.getByLabel('Duration in days').fill('45')
  await page.getByLabel('Price in INR').fill('2500')
  await page.getByRole('button',{name:'Save',exact:true}).click()
  const card=page.locator('.tiles article').filter({hasText:planName})
  await expect(card).toContainText('45 days')
  await card.getByRole('button',{name:'Edit plan'}).click()
  await page.getByLabel('Price in INR').fill('2750')
  await page.getByRole('button',{name:'Save',exact:true}).click()
  await expect(card).toContainText('2,750.00')
 }finally{
  await db.from('plans').delete().eq('gym_id',GYM1).eq('name',planName)
 }
})

test('owner searches payments by UPI ref, escapes wildcards, corrects payment, and views print receipt',async({page})=>{
 const db=localDb()
 const suffix=String(Date.now()).slice(-6)
 const phone='+1202'+String(Date.now()).slice(-7)
 const name='Pay QA '+suffix
 const upiRef='UPIQA'+suffix
 try{
  await signIn(page,'owner1@example.test')
  await page.getByRole('navigation',{name:'Main navigation'}).getByRole('button',{name:'Members',exact:true}).click()
  await page.getByRole('button',{name:'Add member'}).click()
  await page.getByLabel('Full name').fill(name)
  await page.getByLabel('Mobile number with country code').fill(phone)
  await page.getByRole('button',{name:'Save',exact:true}).click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await page.getByLabel('Search members').fill(phone)
  await page.getByRole('button',{name,exact:true}).click()
  await page.getByRole('button',{name:'Record payment'}).click()
  await page.getByLabel('Plan',{exact:true}).selectOption({index:0})
  await page.getByLabel('Payment method').selectOption('upi')
  await page.getByLabel('Transaction reference (required for UPI)').fill(upiRef)
  await page.getByRole('button',{name:'Submit for verification'}).click()

  // Search by UPI reference (server-side search_payments RPC)
  await page.getByLabel('Search payments').fill(upiRef)
  const row=page.locator('.desktop-table tbody tr').filter({hasText:name})
  await expect(row).toBeVisible()
  await expect(row.locator('.txn-copy')).toHaveAttribute('title',new RegExp(upiRef))

  // Confirm payment
  await row.getByRole('button',{name:'Review'}).click()
  await page.getByLabel('Payment verification').selectOption('true')
  await page.getByRole('button',{name:'Confirm verified payment'}).click()
  await expect(row).toContainText('confirmed')

  // Correct payment with mandatory reason
  await row.getByRole('button',{name:'Correct'}).click()
  await page.getByLabel('Correct verified amount').fill('1999')
  await page.getByLabel('Correction reason').fill('Verified bank settlement adjustment')
  await page.getByLabel('Verification').selectOption('true')
  await page.getByRole('button',{name:'Save',exact:true}).click()
  await expect(row).toContainText('1,999.00')

  // Wildcard escaping check: %_% must not match unrelated payments
  await page.getByLabel('Search payments').fill('%_%')
  await expect(page.getByText('No payments match the current search or filter.')).toBeVisible()
  await page.getByRole('button',{name:'Clear filters'}).click()

  // Printable receipt dialog check
  await page.getByRole('navigation',{name:'Main navigation'}).getByRole('button',{name:'Payments & Receipts',exact:true}).click()
  await page.getByRole('tab',{name:/^Receipts/}).click()
  const receiptRow=page.locator('.desktop-table tbody tr').filter({hasText:name}).first()
  await expect(receiptRow).toContainText('1,999.00')
  await receiptRow.getByRole('button',{name:'Print'}).click()
  await expect(page.getByRole('dialog')).toContainText('DEMO RECEIPT')
  await page.getByLabel('Close').click()
 }finally{
  const {data:m}=await db.from('members').select('id').eq('gym_id',GYM1).eq('phone',phone).maybeSingle()
  if(m){
   for(const table of ['notification_jobs','receipts','payments','memberships','attendance']){
    await db.from(table).delete().eq('gym_id',GYM1).eq('member_id',m.id)
   }
   await db.from('members').delete().eq('gym_id',GYM1).eq('id',m.id)
  }
 }
})

test('owner posts gym announcement and sees readable notification label',async({page})=>{
 const db=localDb()
 const msg='QA maintenance notice '+String(Date.now()).slice(-6)
 try{
  await signIn(page,'owner1@example.test')
  await page.getByRole('navigation',{name:'Main navigation'}).getByRole('button',{name:'Messages',exact:true}).click()
  await page.getByRole('tab',{name:/^Announcements/}).click()
  await page.getByRole('button',{name:'Post announcement'}).first().click()
  await page.getByLabel('Message for members').fill(msg)
  await page.getByRole('button',{name:'Publish announcement'}).click()
  await expect(page.getByRole('status')).toContainText('Announcement published')
  await expect(page.locator('.record').filter({hasText:msg})).toBeVisible()
 }finally{
  await db.from('notification_jobs').delete().eq('gym_id',GYM1).eq('message',msg)
 }
})
