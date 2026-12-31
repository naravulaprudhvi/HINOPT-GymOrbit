import {describe,it,expect} from 'vitest'
import {createHmac} from 'node:crypto'
import {PDFDocument} from 'pdf-lib'
import {authentic,menu} from '../lib/whatsapp'
import {csvCell,reminder,validEndpoint} from '../lib/domain'
import {receiptWriter} from '../lib/receipt-text'
import {buildCsp} from '../lib/csp.mjs'
import {formatDate,formatDateTime,formatDuration,formatTime,formatWeekday,isDateWithinTerm,sessionMinutes} from '../lib/date'
describe('manual follow-ups',()=>{it('encodes recipient and personalized text',()=>{const url=new URL(reminder('+12025550101','A & B',0,'Orbit',1200));expect(url.pathname).toBe('/12025550101');expect(url.searchParams.get('text')).toContain('A & B');expect(url.searchParams.get('text')).toContain('expires today')});it('requires international phone',()=>expect(()=>reminder('1234','Test',1,'Orbit',1)).toThrow());it('escapes spreadsheet formulas',()=>expect(csvCell(' =1+2')).toBe('"\' =1+2"'))})
describe('signed fictional Meta message',()=>{const body=JSON.stringify({entry:[{changes:[{value:{messages:[{id:'fixture',from:'12025550101',text:{body:'Hi'}}]}}]}]});const secret='fictional-test-only';const sig='sha256='+createHmac('sha256',secret).update(body).digest('hex');it('accepts exact signed bytes',()=>expect(authentic(body,sig,secret)).toBe(true));it('rejects changes and missing signatures',()=>{expect(authentic(body+' ',sig,secret)).toBe(false);expect(authentic(body,null,secret)).toBe(false)});it('renders official list format',()=>expect(menu([['renew','Renew']],'Choose').interactive.action.sections[0].rows[0]).toEqual({id:'renew',title:'Renew'}))})
it('restricts push endpoints',()=>{expect(validEndpoint('https://fcm.googleapis.com/send/example')).toBe(true);expect(validEndpoint('https://localhost/send')).toBe(false);expect(validEndpoint('https://fcm.googleapis.com.example.test/send')).toBe(false)})
it('renders multilingual and fallback glyphs in PDF receipts without failing',async()=>{
 const pdf=await PDFDocument.create(),page=pdf.addPage([500,620])
 const strings=['Orbit Fitness · मीरा शाह','హైదరాబాద్ జిమ్','Łukasz · Δ · Ж','INR 1800.00 ₹ 💪']
 const line=await receiptWriter(pdf,page,strings)
 strings.forEach((s,i)=>line(s,565-i*40,i===0?23:12))
 expect((await PDFDocument.load(await pdf.save())).getPageCount()).toBe(1)
})
describe('Content Security Policy',()=>{
 it('allows unsafe-eval only in development and uses strict nonce CSP in production',()=>{
  const dev=buildCsp('development','http://127.0.0.1:54321')
  const prod=buildCsp('production','https://example.supabase.co',{nonce:'abc123',vercelEnv:'production'})
  const prodLoopback=buildCsp('production','http://127.0.0.1:54321',{nonce:'abc123',vercelEnv:'production'})
  const testEnv=buildCsp('test','http://127.0.0.1:54321',{nonce:'xyz789'})
  const unset=buildCsp(undefined,'https://example.supabase.co')
  expect(dev).toContain("script-src 'self' 'unsafe-inline' 'unsafe-eval'")
  expect(prod).not.toContain('unsafe-eval')
  expect(prod).toContain("script-src 'self' 'nonce-abc123' 'strict-dynamic'")
  expect(prod).not.toMatch(/script-src[^;]*unsafe-inline/)
  expect(prod).toContain("style-src-elem 'self' 'nonce-abc123'")
  expect(prod).toContain("style-src-attr 'unsafe-inline'")
  expect(prod).toContain("frame-ancestors 'none'")
  expect(prod).toContain('https://example.supabase.co')
  expect(prod).not.toContain('127.0.0.1')
  expect(prod).not.toContain('localhost')
  expect(prodLoopback).not.toContain('127.0.0.1')
  expect(prodLoopback).not.toContain('localhost')
  expect(testEnv).not.toContain('unsafe-eval')
  expect(testEnv).toContain("script-src 'self' 'nonce-xyz789' 'strict-dynamic'")
  expect(unset).not.toContain('unsafe-eval')
  expect(unset).not.toMatch(/script-src[^;]*unsafe-inline/)
 })
})
describe('date and time formatting',()=>{
 it('formats dates as DD-MM-YYYY and times in 12-hour AM/PM',()=>{
  expect(formatDate('2026-12-31')).toBe('31-12-2026')
  expect(formatDate('2027-01-01')).toBe('01-01-2027')
  expect(formatDate(null)).toBe('—')
  expect(formatTime('2026-12-31T13:05:00Z','Asia/Kolkata')).toBe('06:35 PM')
  expect(formatDateTime('2026-12-31T13:05:00Z','Asia/Kolkata')).toBe('31-12-2026, 06:35 PM')
  expect(formatDuration('2026-12-31T06:00:00Z','2026-12-31T07:15:00Z')).toBe('1h 15m')
  expect(formatDuration('2026-12-31T06:00:00Z','2026-12-31T06:45:00Z')).toBe('45m')
  expect(formatDuration('2026-12-31T09:34:00Z','2026-12-31T10:15:00Z')).toBe('41m')
  expect(formatDuration('2026-12-31T09:34:00Z','2026-12-31T09:15:00Z')).toBe('Invalid timestamp')
  expect(sessionMinutes('2026-12-31T09:34:00Z','2026-12-31T09:15:00Z')).toBe(-19)
  expect(formatWeekday('2026-12-31','Asia/Kolkata')).toBe('Thursday')
  expect(formatWeekday('2026-12-24','Asia/Kolkata')).toBe('Thursday')
 })
 it('checks membership eligibility within inclusive term dates',()=>{
  expect(isDateWithinTerm('2026-12-15','2026-12-01','2026-12-31')).toBe(true)
  expect(isDateWithinTerm('2026-11-30','2026-12-01','2026-12-31')).toBe(false)
  expect(isDateWithinTerm('2027-01-01','2026-12-01','2026-12-31')).toBe(false)
  expect(isDateWithinTerm('2026-12-15',null,null)).toBe(false)
 })
})
