import {readFileSync} from 'node:fs'
import {expect,test,type Page} from '@playwright/test'
const accounts=JSON.parse(readFileSync('.local/accounts.json','utf8'))

async function login(page:Page,email:string){
 await page.goto('/')
 await page.getByLabel('Email address').fill(email)
 await page.getByLabel('Password',{exact:true}).fill(accounts[email])
 await page.getByRole('button',{name:'Sign in'}).click()
}

test('v1.5.0 security headers: single nonce CSP, no-store HTML/API, no CORS on API',async({request})=>{
 const home=await request.get('/')
 expect(home.status()).toBe(200)
 const cspHeaders=home.headersArray().filter(h=>h.name.toLowerCase()==='content-security-policy')
 expect(cspHeaders.length).toBe(1)
 expect(cspHeaders[0].value).not.toContain('unsafe-eval')
 expect(cspHeaders[0].value).toMatch(/script-src[^;]*'nonce-/)
 expect(cspHeaders[0].value).not.toMatch(/script-src[^;]*'unsafe-inline'/)
 expect(home.headers()['cache-control']).toContain('no-store')

 const health=await request.get('/api/health')
 expect(health.status()).toBe(200)
 expect(health.headers()['cache-control']).toContain('no-store')
 expect(health.headers()['vary']||'').toContain('Authorization')
 expect(health.headers()['access-control-allow-origin']).toBeUndefined()

 const robots=await request.get('/robots.txt')
 expect(robots.headers()['content-security-policy']).toBeTruthy()
})

test('v1.5.0 owner dashboard, renewal queue categories, merged Payments & Receipts, DD-MM-YYYY',async({page})=>{
 await login(page,'owner1@example.test')
 await expect(page.getByRole('heading',{name:'Studio overview'})).toBeVisible()
 // Dashboard header displays DD-MM-YYYY and Member Attendance shortcut
 await expect(page.locator('.titlebar p')).toContainText(/\d{2}-\d{2}-\d{4}/)
 await expect(page.getByRole('button',{name:'Member Attendance'})).toBeVisible()

 // Renewal queue shows categorized metric cards
 await page.getByRole('navigation',{name:'Main navigation'}).getByRole('button',{name:'Renewal queue',exact:true}).click()
 await expect(page.getByRole('heading',{name:'Renewal queue'})).toBeVisible()
 await expect(page.getByRole('button',{name:/Expiring today/})).toBeVisible()
 await expect(page.getByRole('button',{name:/Within 3 days/})).toBeVisible()
 await expect(page.getByRole('button',{name:/Within 7 days/})).toBeVisible()
 await expect(page.getByRole('button',{name:/Expired/})).toBeVisible()

 // Merged Payments & Receipts module preserves both tabs
 await page.getByRole('navigation',{name:'Main navigation'}).getByRole('button',{name:'Payments & Receipts',exact:true}).click()
 await expect(page.getByRole('heading',{name:'Payments & Receipts'})).toBeVisible()
 await expect(page.getByRole('tab',{name:'Payments'})).toBeVisible()
 await expect(page.getByRole('tab',{name:/^Receipts/})).toBeVisible()
 await page.getByRole('tab',{name:/^Receipts/}).click()
 await expect(page.getByRole('tab',{name:/^Receipts/})).toHaveAttribute('aria-selected','true')

 // __gymorbitGoHome returns owner directly to Studio overview (Android back-button contract)
 const wentHome=await page.evaluate(()=>(window as unknown as {__gymorbitGoHome?:()=>boolean}).__gymorbitGoHome?.())
 expect(wentHome).toBe(true)
 await expect(page.getByRole('heading',{name:'Studio overview'})).toBeVisible()
})

test('v1.5.0 mobile drawer backdrop closes drawer and locks background scroll',async({page})=>{
 await page.setViewportSize({width:390,height:844})
 await login(page,'member1@example.test')
 await expect(page.getByRole('heading',{name:'Digital membership card'})).toBeVisible()
 await page.getByLabel('Open navigation').click()
 await expect(page.locator('aside.open')).toBeVisible()
 await expect(page.locator('.drawer-backdrop')).toBeVisible()
 expect(await page.evaluate(()=>document.body.style.overflow)).toBe('hidden')
 // Tap outside backdrop closes drawer and restores scroll
 await page.locator('.drawer-backdrop').click({position:{x:360,y:200}})
 await expect(page.locator('aside.open')).toHaveCount(0)
 expect(await page.evaluate(()=>document.body.style.overflow)).not.toBe('hidden')

 // Member attendance shows Present (P) / Absent (A) legend
 await page.getByLabel('Open navigation').click()
 await page.getByRole('navigation',{name:'Main navigation'}).getByRole('button',{name:'Attendance',exact:true}).click()
 await expect(page.locator('.cal-legend')).toContainText('Present (P)')
 await expect(page.locator('.cal-legend')).toContainText('Absent (A)')
})

test('v1.5.0 trainer home includes Member Attendance shortcut',async({page})=>{
 await login(page,'trainer1@example.test')
 await expect(page.getByRole('heading',{name:'Member directory'})).toBeVisible()
 await page.getByRole('button',{name:'Member Attendance'}).click()
 await expect(page.getByRole('heading',{name:'Attendance desk'})).toBeVisible()
})
