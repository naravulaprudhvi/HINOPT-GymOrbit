import {test,expect,type Page} from '@playwright/test'
import AxeBuilder from '@axe-core/playwright'
import {readFileSync} from 'node:fs'

const accounts=JSON.parse(readFileSync('.local/accounts.json','utf8'))

async function signIn(page:Page,email:string){
 await page.goto('/')
 await page.getByLabel('Email address').fill(email)
 await page.getByLabel('Password',{exact:true}).fill(accounts[email])
 await page.getByRole('button',{name:'Sign in'}).click()
}

async function navTo(page:Page,name:string,viewportWidth:number){
 if(viewportWidth<=650){
  await page.getByLabel('Open navigation').click()
 }
 await page.getByRole('navigation',{name:'Main navigation'}).getByRole('button',{name,exact:true}).click()
}

async function assertNoOverflow(page:Page,contextLabel:string){
 const metrics=await page.evaluate(()=>({scrollWidth:document.documentElement.scrollWidth,innerWidth:window.innerWidth}))
 expect(metrics.scrollWidth,`${contextLabel}: overflow ${metrics.scrollWidth} > ${metrics.innerWidth}`).toBeLessThanOrEqual(metrics.innerWidth+1)
}

test('owner UX: grouped nav, server-side payments filter, receipts, role guide & conditional invite',async({page})=>{
 const cspErrors:string[]=[]
 page.on('console',m=>{if(m.type()==='error'&&/Content Security Policy/i.test(m.text()))cspErrors.push(m.text())})
 await page.setViewportSize({width:1440,height:900})
 await signIn(page,'owner1@example.test')
 await expect(page.getByRole('heading',{name:'Studio overview'})).toBeVisible()
 await expect(page.getByRole('navigation',{name:'Main navigation'})).toContainText('Daily operations')
 await expect(page.getByRole('navigation',{name:'Main navigation'})).toContainText('Billing & plans')

 // Server-side Payments search & status filter
 await navTo(page,'Payments & Receipts',1440)
 await expect(page.getByRole('heading',{name:'Payments & Receipts'})).toBeVisible()
 await expect(page.getByLabel('Search payments')).toBeVisible()
 await page.getByLabel('Filter payment status').selectOption('confirmed')
 await expect(page.getByRole('button',{name:'Clear filters'})).toBeVisible()
 await page.getByLabel('Search payments').fill('zzznomatch99999')
 await expect(page.getByText('No payments match the current search or filter.')).toBeVisible()
 await page.getByRole('button',{name:'Clear filters'}).click()
 await expect(page.getByRole('button',{name:'Clear filters'})).toHaveCount(0)

 // Axe accessibility check on Payments
 const a11y=await new AxeBuilder({page}).disableRules(['color-contrast']).analyze()
 expect(a11y.violations).toEqual([])

 // Receipts tab inside merged Payments & Receipts
 await page.getByRole('tab',{name:/^Receipts/}).click()
 await expect(page.getByRole('tab',{name:/^Receipts/})).toHaveAttribute('aria-selected','true')
 await expect(page.getByRole('heading',{name:'Payments & Receipts'})).toBeVisible()

 // Gym accounts role guide & conditional Invite form
 await navTo(page,'Gym settings',1440)
 await expect(page.getByRole('heading',{name:'Gym accounts & roles'})).toBeVisible()
 await expect(page.locator('.role-guide')).toContainText('Reception staff')
 await page.getByRole('button',{name:'Invite account'}).click()
 await expect(page.getByLabel('Member record')).toHaveCount(0)
 await expect(page.getByRole('button',{name:'Send invitation'})).toBeVisible()
 await page.getByLabel('Role').selectOption('member')
 await expect(page.getByLabel('Member record')).toBeVisible()
 await page.getByLabel('Close').click()

 // Attendance modal does not preselect a member
 await navTo(page,'Attendance',1440)
 await expect(page.locator('.hint')).toContainText('How check-in works')
 await page.getByRole('button',{name:'Check in',exact:true}).click()
 await expect(page.getByLabel('Member',{exact:true})).toHaveValue('')
 await page.getByLabel('Close').click()

 expect(cspErrors).toEqual([])
})

test('admin UX: tabbed sections, gym status badges, and demo-default onboarding',async({page})=>{
 await page.setViewportSize({width:1440,height:900})
 await signIn(page,'admin1@example.test')
 await expect(page.getByRole('heading',{name:'Platform administration'})).toBeVisible()
 await expect(page.getByRole('tab',{name:'Gyms'})).toBeVisible()
 await expect(page.getByRole('tab',{name:'Subscriptions'})).toBeVisible()
 await expect(page.getByRole('tab',{name:'Activity log'})).toBeVisible()
 await page.getByRole('button',{name:'Onboard gym'}).click()
 await expect(page.getByLabel('Tenant mode')).toHaveValue('true')
 await expect(page.getByRole('dialog')).toContainText('Auth User UID')
 await page.getByLabel('Close').click()
 await page.getByRole('tab',{name:'Subscriptions'}).click()
 await expect(page.getByRole('heading',{name:'Subscriptions'})).toBeVisible()
 await page.getByRole('tab',{name:'Activity log'}).click()
 await expect(page.getByRole('heading',{name:'Privileged activity'})).toBeVisible()
})

test('trainer UX: blank schedule editor shows inline validation inside modal',async({page})=>{
 await page.setViewportSize({width:1440,height:900})
 await signIn(page,'trainer1@example.test')
 await expect(page.getByRole('heading',{name:'Member directory'})).toBeVisible()
 await navTo(page,'Training plans',1440)
 await page.getByRole('button',{name:'Edit weekly schedule'}).click()
 await expect(page.getByLabel('Member',{exact:true})).toHaveValue('')
 await page.getByRole('button',{name:'Save',exact:true}).click()
 await expect(page.getByRole('dialog').getByRole('alert')).toContainText('Please select a member')
 await page.getByLabel('Close').click()
})

test('member UX: card QR explanation and attendance calendar legend',async({page})=>{
 await page.setViewportSize({width:390,height:844})
 await signIn(page,'member1@example.test')
 await expect(page.getByAltText('Member identity QR')).toBeVisible()
 await expect(page.locator('.hint')).toContainText('Show this card’s QR to reception staff')
 await navTo(page,'Attendance',390)
 await expect(page.getByLabel('Monthly attendance calendar')).toBeVisible()
 await expect(page.locator('.cal-legend')).toContainText('Present (P)')
 await expect(page.locator('.cal-head')).toContainText('Sun')
 await expect(page.locator('.cal-head')).toContainText('Sat')
})

for(const width of [320,390,768,1440]){
 test(`responsive ${width}px: zero horizontal overflow across key views`,async({page})=>{
  const height=width<=390?844:width===768?1024:900
  await page.setViewportSize({width,height})
  await signIn(page,'owner1@example.test')
  await expect(page.getByRole('heading',{name:'Studio overview'})).toBeVisible()
  await assertNoOverflow(page,`owner overview @${width}`)
  await navTo(page,'Payments & Receipts',width)
  await expect(page.getByRole('heading',{name:'Payments & Receipts'})).toBeVisible()
  await assertNoOverflow(page,`owner payments @${width}`)
  await navTo(page,'Attendance',width)
  await expect(page.getByRole('heading',{name:'Attendance desk'})).toBeVisible()
  await assertNoOverflow(page,`owner attendance @${width}`)
  await navTo(page,'Training plans',width)
  await expect(page.getByRole('heading',{name:'Workout & diet scheduling'})).toBeVisible()
  await assertNoOverflow(page,`owner training @${width}`)
  await navTo(page,'Gym settings',width)
  await expect(page.getByRole('heading',{name:'Gym settings'})).toBeVisible()
  await assertNoOverflow(page,`owner settings @${width}`)
 })
}

const a11yRoles:[string,string,string][]=[
 ['admin','admin1@example.test','Platform administration'],
 ['owner','owner1@example.test','Studio overview'],
 ['staff','staff1@example.test','Studio overview'],
 ['trainer','trainer1@example.test','Member directory'],
 ['member','member1@example.test','Digital membership card'],
]

for(const [role,email,heading] of a11yRoles){
 test(`a11y light & dark: ${role} passes axe-core with color-contrast`,async({page})=>{
  await page.setViewportSize({width:1440,height:900})
  await signIn(page,email)
  await expect(page.getByRole('heading',{name:heading})).toBeVisible()
  const light=await new AxeBuilder({page}).analyze()
  expect(light.violations,`${role} light mode axe violations`).toEqual([])
  await page.getByLabel('Toggle theme').click()
  await expect(page.locator('.shell')).toHaveAttribute('data-dark','true')
  await page.waitForTimeout(250)
  const dark=await new AxeBuilder({page}).analyze()
  expect(dark.violations,`${role} dark mode axe violations`).toEqual([])
 })
}

test('modal unsaved-data guard: Escape warns when dirty and preserves input on Keep editing',async({page})=>{
 await page.setViewportSize({width:1440,height:900})
 await signIn(page,'owner1@example.test')
 await expect(page.getByRole('heading',{name:'Studio overview'})).toBeVisible()
 await page.getByRole('button',{name:'Add member'}).click()
 await expect(page.getByRole('dialog')).toBeVisible()
 // Clean modal closes immediately on Escape
 await page.keyboard.press('Escape')
 await expect(page.getByRole('dialog')).toHaveCount(0)
 // Dirty modal prompts before discarding on Escape
 await page.getByRole('button',{name:'Add member'}).click()
 await expect(page.getByRole('dialog')).toBeVisible()
 await page.getByLabel('Full name').fill('Unsaved Test Member')
 await page.keyboard.press('Escape')
 await expect(page.getByRole('alertdialog',{name:'Unsaved changes'})).toBeVisible()
 await page.getByRole('button',{name:'Keep editing'}).click()
 await expect(page.getByLabel('Full name')).toHaveValue('Unsaved Test Member')
 await page.keyboard.press('Escape')
 await page.getByRole('button',{name:'Discard & close'}).click()
 await expect(page.getByRole('dialog')).toHaveCount(0)
})

test('webfonts load cleanly via self-hosted font declarations',async({page})=>{
 await page.setViewportSize({width:1440,height:900})
 await signIn(page,'owner1@example.test')
 await expect(page.getByRole('heading',{name:'Studio overview'})).toBeVisible()
 const loaded=await page.evaluate(async()=>{
  await document.fonts.ready
  return Array.from(document.fonts).filter(f=>f.status==='loaded').map(f=>f.family.replace(/["']/g,''))
 })
 const joined=loaded.join(' | ')
 expect(joined,'Inter should be loaded').toMatch(/Inter/i)
 expect(joined,'Plus Jakarta Sans should be loaded').toMatch(/Plus Jakarta Sans/i)
 expect(joined,'Manrope should be loaded').toMatch(/Manrope/i)
})
