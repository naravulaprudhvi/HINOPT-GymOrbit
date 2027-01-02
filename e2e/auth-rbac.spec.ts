import {test,expect,type Page} from '@playwright/test'
import {readFileSync} from 'node:fs'
import {parseEnv} from 'node:util'
import {createClient} from '@supabase/supabase-js'

const accounts=JSON.parse(readFileSync('.local/accounts.json','utf8'))

async function signIn(page:Page,email:string,password=accounts[email]){
 await page.goto('/')
 await page.getByLabel('Email address').fill(email)
 await page.getByLabel('Password',{exact:true}).fill(password)
 await page.getByRole('button',{name:'Sign in'}).click()
}

test('invalid login shows error alert and forgot password toggles cleanly',async({page})=>{
 await signIn(page,'owner1@example.test','wrong-password-123')
 await expect(page.getByRole('alert')).toBeVisible()
 await expect(page.getByRole('heading',{name:'Welcome back.'})).toBeVisible()
 await page.getByRole('button',{name:'Forgot password?'}).click()
 await expect(page.getByRole('button',{name:'Return to sign in'})).toBeVisible()
 await page.getByRole('button',{name:'Return to sign in'}).click()
 await expect(page.getByLabel('Password',{exact:true})).toBeVisible()
})

test('unauthenticated API endpoints fail closed with 401/403',async({request})=>{
 expect((await request.post('/api/command',{data:{}})).status()).toBe(401)
 expect((await request.post('/api/invite',{data:{}})).status()).toBe(401)
 expect((await request.get('/api/receipt/00000000-0000-4000-8000-000000000000')).status()).toBe(401)
 expect((await request.post('/api/whatsapp/simulator',{data:{}})).status()).toBe(401)
 expect((await request.post('/api/whatsapp',{data:{entry:[]}})).status()).toBe(403)
 const jobs=await request.post('/api/jobs',{data:{}})
 expect([401,403]).toContain(jobs.status())
})

test('role-based navigation strictly scopes menus for owner, staff, trainer, and member',async({page})=>{
 // Owner: has Gym settings, no Platform admin
 await signIn(page,'owner1@example.test')
 await expect(page.getByRole('heading',{name:'Studio overview'})).toBeVisible()
 const nav=page.getByRole('navigation',{name:'Main navigation'})
 await expect(nav.getByRole('button',{name:'Gym settings',exact:true})).toBeVisible()
 await expect(nav.getByRole('button',{name:'Platform admin',exact:true})).toHaveCount(0)
 await page.getByRole('button',{name:'Sign out'}).click()
 await page.getByLabel('Email address').waitFor()

 // Staff: has Payments & WhatsApp demo, no Gym settings or Platform admin
 await signIn(page,'staff1@example.test')
 await expect(page.getByRole('heading',{name:'Studio overview'})).toBeVisible()
 await expect(nav.getByRole('button',{name:'Payments & Receipts',exact:true})).toBeVisible()
 await expect(nav.getByRole('button',{name:'Gym settings',exact:true})).toHaveCount(0)
 await expect(nav.getByRole('button',{name:'Platform admin',exact:true})).toHaveCount(0)
 await page.getByRole('button',{name:'Sign out'}).click()
 await page.getByLabel('Email address').waitFor()

 // Trainer: only Members, Attendance, Training plans
 await signIn(page,'trainer1@example.test')
 await expect(page.getByRole('heading',{name:'Member directory'})).toBeVisible()
 await expect(nav.getByRole('button',{name:'Training plans',exact:true})).toBeVisible()
 await expect(nav.getByRole('button',{name:'Payments & Receipts',exact:true})).toHaveCount(0)
 await expect(nav.getByRole('button',{name:'Gym settings',exact:true})).toHaveCount(0)
 await expect(nav.getByRole('button',{name:'Platform admin',exact:true})).toHaveCount(0)
 await page.getByRole('button',{name:'Sign out'}).click()
 await page.getByLabel('Email address').waitFor()

 // Member: has card, payments, receipts, training, notifications, profile; no Gym settings or admin
 await signIn(page,'member1@example.test')
 await expect(page.getByRole('heading',{name:'Digital membership card'})).toBeVisible()
 await expect(nav.getByRole('button',{name:'Profile',exact:true})).toBeVisible()
 await expect(nav.getByRole('button',{name:'Messages',exact:true})).toBeVisible()
 await expect(nav.getByRole('button',{name:'Notifications',exact:true})).toHaveCount(0)
 await expect(nav.getByRole('button',{name:'Gym settings',exact:true})).toHaveCount(0)
 await expect(nav.getByRole('button',{name:'Platform admin',exact:true})).toHaveCount(0)
})

test('cross-gym and privilege-escalation API commands are rejected',async({request})=>{
 const env=parseEnv(readFileSync('.env.local','utf8'))
 if(env.NEXT_PUBLIC_SUPABASE_URL!=='http://127.0.0.1:54321')throw Error('Local tests only')
 const anon=createClient(env.NEXT_PUBLIC_SUPABASE_URL,env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,{auth:{persistSession:false}})
 const gym2='10000000-0000-4000-8000-000000000002'
 const gym1='10000000-0000-4000-8000-000000000001'

 const owner1=await anon.auth.signInWithPassword({email:'owner1@example.test',password:accounts['owner1@example.test']})
 expect(owner1.error).toBeNull()
 const crossGym=await request.post('/api/command',{
  headers:{Authorization:'Bearer '+owner1.data.session!.access_token},
  data:{gym:gym2,action:'settings',payload:{name:'Hijack'}},
 })
 expect(crossGym.status()).toBe(403)

 const member1=await anon.auth.signInWithPassword({email:'member1@example.test',password:accounts['member1@example.test']})
 expect(member1.error).toBeNull()
 const memberEscalation=await request.post('/api/command',{
  headers:{Authorization:'Bearer '+member1.data.session!.access_token},
  data:{gym:gym1,action:'settings',payload:{name:'Member Edit'}},
 })
 expect(memberEscalation.status()).toBe(403)
})

test('signOut resets active view so next role lands on its default home screen',async({page})=>{
 await signIn(page,'owner1@example.test')
 const nav=page.getByRole('navigation',{name:'Main navigation'})
 await nav.getByRole('button',{name:'Payments & Receipts',exact:true}).click()
 await expect(page.getByRole('heading',{name:'Payments & Receipts'})).toBeVisible()
 await page.getByRole('button',{name:'Sign out'}).click()
 await page.getByLabel('Email address').waitFor()

 await signIn(page,'member1@example.test')
 await expect(page.getByRole('heading',{name:'Digital membership card'})).toBeVisible()
 await expect(page.getByRole('heading',{name:'Payments & Receipts'})).toHaveCount(0)
})

test('GYM-AUTH-001: password toggle stays right-aligned, input receives center taps, and labels render inline',async({page})=>{
 await page.setViewportSize({width:360,height:760})
 await page.goto('/')
 const pw=page.locator('.pw-wrap input[name="password"]')
 const toggle=page.locator('.pw-wrap button.pw-toggle')
 await expect(pw).toBeVisible()
 await expect(toggle).toBeVisible()
 await expect(toggle).toHaveAttribute('type','button')

 const geom=await page.evaluate(()=>{
  const inp=document.querySelector('.pw-wrap input[name="password"]')!
  const btn=document.querySelector('.pw-wrap button.pw-toggle')!
  const lbl=document.querySelector('label.req-label')!
  const ir=inp.getBoundingClientRect()
  const br=btn.getBoundingClientRect()
  const hit=document.elementFromPoint(ir.left+ir.width*0.35,ir.top+ir.height/2)
  const hitCenter=document.elementFromPoint(ir.left+ir.width*0.5,ir.top+ir.height/2)
  return {
   btnWidth:br.width,
   btnLeft:br.left,
   inpLeft:ir.left,
   inpRight:ir.right,
   inpWidth:ir.width,
   hitTag:hit?.tagName,
   hitCenterTag:hitCenter?.tagName,
   lblDisplay:getComputedStyle(lbl).display,
  }
 })
 expect(geom.btnWidth).toBeLessThanOrEqual(48)
 expect(geom.btnLeft).toBeGreaterThan(geom.inpLeft+geom.inpWidth*0.7)
 expect(geom.hitTag).toBe('INPUT')
 expect(geom.hitCenterTag).toBe('INPUT')
 expect(geom.lblDisplay).not.toBe('flex')

 await pw.tap().catch(()=>pw.click())
 await pw.fill('SecretPass123')
 await expect(pw).toHaveAttribute('type','password')
 await toggle.click()
 await expect(pw).toHaveAttribute('type','text')
 await expect(pw).toHaveValue('SecretPass123')
 await toggle.click()
 await expect(pw).toHaveAttribute('type','password')
})

test('DEF-AUTH-001: Remember email restores email after sign-out, Forget clears it, and no password is stored',async({page})=>{
 const secret=accounts['staff1@example.test']
 await page.goto('/')
 await page.getByLabel('Email address').fill('staff1@example.test')
 await page.getByLabel('Password',{exact:true}).fill(secret)
 await page.getByLabel('Remember email').check()
 await page.getByRole('button',{name:'Sign in'}).click()
 await expect(page.getByRole('heading',{name:'Studio overview'})).toBeVisible()

 const stored=await page.evaluate((s)=>({
  remembered:localStorage.getItem('orbit-remembered-email'),
  matchingAppKeys:Object.entries(localStorage).filter(([k,v])=>!k.startsWith('sb-')&&v.includes(s)).map(([k])=>k),
  allKeys:Object.keys(localStorage),
 }),secret)
 expect(stored.remembered).toBe('staff1@example.test')
 expect(stored.matchingAppKeys).toEqual([])
 expect(stored.allKeys.some(k=>/password|passwd|pwd/i.test(k))).toBe(false)

 await page.getByRole('button',{name:'Sign out'}).click()
 await expect(page.getByLabel('Email address')).toHaveValue('staff1@example.test')
 await page.getByRole('button',{name:'Forget saved email'}).click()
 await expect(page.getByLabel('Email address')).toHaveValue('')
 const cleared=await page.evaluate(()=>localStorage.getItem('orbit-remembered-email'))
 expect(cleared).toBeNull()
})
