import {test,expect} from '@playwright/test'
import {readFileSync} from 'node:fs'

const accounts=JSON.parse(readFileSync('.local/accounts.json','utf8'))

test('owner runs WhatsApp simulator, retries simulated failure, and resets chat',async({page})=>{
 const cspErrors:string[]=[]
 page.on('console',m=>{if(m.type()==='error'&&/Content Security Policy/i.test(m.text()))cspErrors.push(m.text())})
 await page.goto('/')
 await page.getByLabel('Email address').fill('owner1@example.test')
 await page.getByLabel('Password',{exact:true}).fill(accounts['owner1@example.test'])
 await page.getByRole('button',{name:'Sign in'}).click()
 await page.getByRole('button',{name:'WhatsApp demo',exact:true}).click()
 await expect(page.getByText('WhatsApp Simulation — No Real Messages').first()).toBeVisible()
 await page.getByLabel('Simulated WhatsApp message').fill('Hi')
 await page.getByRole('button',{name:'Send',exact:true}).click()
 await expect(page.getByRole('log')).toContainText('Namaskaram')
 await page.getByLabel('Simulate delivery failure').check()
 await page.getByRole('button',{name:'Send reminder',exact:true}).click()
 await expect(page.getByRole('button',{name:'Retry',exact:true})).toBeVisible()
 await page.getByRole('button',{name:'Retry',exact:true}).click()
 await expect(page.getByRole('status')).toContainText('Retry delivered.')
 await page.getByRole('button',{name:'Reset chat'}).click()
 await expect(page.getByRole('status')).toContainText('Simulated conversation cleared.')
 expect(cspErrors).toEqual([])
})

test('mobile member uses WhatsApp simulator with zero overflow and Telugu command',async({page})=>{
 await page.setViewportSize({width:390,height:844})
 await page.goto('/')
 await page.getByLabel('Email address').fill('member1@example.test')
 await page.getByLabel('Password',{exact:true}).fill(accounts['member1@example.test'])
 await page.getByRole('button',{name:'Sign in'}).click()
 await page.getByLabel('Open navigation').click()
 await page.getByRole('button',{name:'WhatsApp demo',exact:true}).click()
 await expect(page.getByText('WhatsApp Simulation — No Real Messages').first()).toBeVisible()
 await page.getByRole('button',{name:'తెలుగు'}).click()
 await expect(page.getByRole('log')).toContainText('Mira Shah')
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true)
})

test('rapid sign-out after opening WhatsApp simulator cancels in-flight fetch without 401 console error',async({page})=>{
 const unexpectedErrors:string[]=[]
 page.on('console',m=>{if(m.type()==='error'&&!/favicon/i.test(m.text()))unexpectedErrors.push(m.text())})
 await page.goto('/')
 await page.getByLabel('Email address').fill('owner1@example.test')
 await page.getByLabel('Password',{exact:true}).fill(accounts['owner1@example.test'])
 await page.getByRole('button',{name:'Sign in'}).click()
 await page.getByRole('button',{name:'WhatsApp demo',exact:true}).waitFor()
 await page.getByRole('button',{name:'WhatsApp demo',exact:true}).click()
 await page.getByRole('button',{name:'Sign out'}).click()
 await page.getByLabel('Email address').waitFor()
 expect(unexpectedErrors).toEqual([])
})

test('DEF-WA-RESP-001: WhatsApp simulator adapts cleanly across laptop, desktop, tablet, and mobile viewports',async({page})=>{
 const viewports:[number,number][]=[
  [320,640],[360,800],[390,844],[768,1024],[1024,768],[1280,720],[1366,768],[1440,900],[1920,1080],
 ]
 await page.setViewportSize({width:1366,height:768})
 await page.goto('/')
 await page.getByLabel('Email address').fill('owner1@example.test')
 await page.getByLabel('Password',{exact:true}).fill(accounts['owner1@example.test'])
 await page.getByRole('button',{name:'Sign in'}).click()
 await page.getByRole('button',{name:'WhatsApp demo',exact:true}).click()
 await expect(page.getByText('WhatsApp Simulation — No Real Messages').first()).toBeVisible()
 await expect(page.locator('.sim-composer input')).toBeVisible()

 for(const [w,h] of viewports){
  await page.setViewportSize({width:w,height:h})
  await page.waitForTimeout(100)
  const check=await page.evaluate(()=>{
   const docOverflow=document.documentElement.scrollWidth>window.innerWidth+1
   const chat=document.querySelector('.sim-chat')
   const comp=document.querySelector('.sim-composer')
   const cr=comp?.getBoundingClientRect()
   const ch=chat?.getBoundingClientRect()
   return {
    docOverflow,
    hasChat:!!chat,
    hasComp:!!comp,
    compWithinChat:cr&&ch?cr.right<=ch.right+2:false,
    compWithinViewport:cr?cr.right<=window.innerWidth+2:false,
   }
  })
  expect(check.docOverflow,`${w}x${h} doc overflow`).toBe(false)
  expect(check.hasChat,`${w}x${h} chat visible`).toBe(true)
  expect(check.hasComp,`${w}x${h} composer visible`).toBe(true)
  expect(check.compWithinChat,`${w}x${h} composer fits chat`).toBe(true)
  expect(check.compWithinViewport,`${w}x${h} composer fits viewport`).toBe(true)
 }

 // Collapsed sidebar check on 1366x768 laptop
 await page.setViewportSize({width:1366,height:768})
 await page.getByRole('button',{name:'Collapse sidebar'}).click()
 await page.waitForTimeout(120)
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+1)).toBe(true)
 await expect(page.locator('.sim-composer input')).toBeVisible()
})
