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
