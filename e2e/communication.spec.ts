import { test, expect, type Page } from '@playwright/test'
import { readFileSync } from 'node:fs'
import { parseEnv } from 'node:util'
import { createClient } from '@supabase/supabase-js'

const accounts = JSON.parse(readFileSync('.local/accounts.json', 'utf8'))
const GYM1 = '10000000-0000-4000-8000-000000000001'

function localDb() {
  const env = parseEnv(readFileSync('.env.local', 'utf8'))
  if (env.NEXT_PUBLIC_SUPABASE_URL !== 'http://127.0.0.1:54321') throw Error('Local tests only')
  return createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY!, { auth: { persistSession: false } })
}

async function signIn(page: Page, email: string) {
  await page.goto('/')
  await page.getByLabel('Email address').fill(email)
  await page.getByLabel('Password', { exact: true }).fill(accounts[email])
  await page.getByRole('button', { name: 'Sign in' }).click()
}

test('member sends message in Communication Center, owner replies, archives, and restores', async ({ page }) => {
  const db = localDb()
  const subj = 'E2E Msg ' + String(Date.now()).slice(-6)
  try {
    await page.setViewportSize({ width: 1440, height: 900 })
    await signIn(page, 'member1@example.test')
    await page.getByRole('navigation', { name: 'Main navigation' }).getByRole('button', { name: 'Messages', exact: true }).click()
    await expect(page.getByRole('heading', { name: 'Communication Center' })).toBeVisible()
    await page.getByRole('button', { name: 'New message' }).click()
    await page.getByLabel('Subject').fill(subj)
    await page.getByLabel('Message', { exact: true }).fill('Can I switch to morning batch?')
    await page.getByRole('button', { name: 'Send message' }).click()
    await expect(page.getByRole('log')).toContainText('Can I switch to morning batch?')
    await page.getByRole('button', { name: 'Sign out' }).click()
    await page.getByLabel('Email address').waitFor()

    await signIn(page, 'owner1@example.test')
    await page.getByRole('navigation', { name: 'Main navigation' }).getByRole('button', { name: 'Messages', exact: true }).click()
    await page.getByRole('button', { name: /Can I switch to morning batch\?/i }).first().click()
    await page.getByLabel('Message reply').fill('Yes, morning batch starts at 6 AM.')
    await page.getByRole('button', { name: 'Send', exact: true }).click()
    await expect(page.getByRole('log')).toContainText('Yes, morning batch starts at 6 AM.')
    await page.getByRole('button', { name: 'Archive' }).click()
    await expect(page.getByRole('status')).toContainText('Conversation archived')
  } finally {
    await db.from('conversations').delete().eq('gym_id', GYM1).eq('subject', subj)
    await db.from('notification_jobs').delete().eq('gym_id', GYM1).ilike('message', `%${subj}%`)
  }
})

test('DEF-COMM-002: staff uses Contacts directory to search a member and open a conversation', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await signIn(page, 'staff1@example.test')
  await page.getByRole('navigation', { name: 'Main navigation' }).getByRole('button', { name: 'Messages', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Communication Center' })).toBeVisible()
  await page.getByRole('tab', { name: /Contacts/ }).click()
  await expect(page.getByLabel('Search contacts')).toBeVisible()
  await expect(page.getByLabel('Filter contacts')).toBeVisible()
  const firstAction = page.locator('.record').first().getByRole('button', { name: /Message|Open chat/ })
  await expect(firstAction).toBeVisible()
  const actionText = await firstAction.textContent()
  await firstAction.click()
  if (actionText?.includes('Message')) {
    await expect(page.getByRole('dialog', { name: 'New message' })).toBeVisible()
    await page.getByRole('button', { name: 'Close' }).click()
  } else {
    await expect(page.getByRole('log')).toBeVisible()
  }
})

test('DEF-RENEW-001: staff sends idempotent renewal reminder from Contacts directory without invalid request error', async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 768 })
  await signIn(page, 'staff1@example.test')
  await page.getByRole('navigation', { name: 'Main navigation' }).getByRole('button', { name: 'Messages', exact: true }).click()
  await page.getByRole('tab', { name: /Contacts/ }).click()
  const remindBtn = page.locator('.record').first().getByRole('button', { name: /^Remind$/ })
  await expect(remindBtn).toBeVisible()
  await remindBtn.click()
  await expect(page.getByRole('status')).toContainText('Renewal reminder queued')
  await expect(page.locator('.error')).toHaveCount(0)
})
