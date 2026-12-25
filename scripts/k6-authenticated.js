import http from 'k6/http'
import { check, sleep } from 'k6'

const APP_URL = __ENV.APP_URL || 'http://127.0.0.1:3000'
const SUPA_URL = __ENV.SUPA_URL || 'http://127.0.0.1:54321'
const ANON_KEY = __ENV.ANON_KEY || ''
const CRON_SECRET = __ENV.CRON_SECRET || ''
const ACCOUNTS_JSON = __ENV.ACCOUNTS_JSON || '{}'

if (!/^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?/.test(APP_URL) || !/^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?/.test(SUPA_URL)) {
  throw new Error('Authenticated k6 test MUST target isolated localhost only.')
}

const GYM_1 = '10000000-0000-4000-8000-000000000001'
const ACCOUNTS = JSON.parse(ACCOUNTS_JSON)

export const options = {
  stages: [
    { duration: '10s', target: 5 },
    { duration: '25s', target: 15 },
    { duration: '10s', target: 0 }
  ],
  thresholds: {
    http_req_failed: ['rate<0.02'],
    http_req_duration: ['p(95)<2000']
  }
}

function signIn(email) {
  const password = ACCOUNTS[email]
  if (!password) throw new Error('Missing fixture password for ' + email)
  const res = http.post(
    `${SUPA_URL}/auth/v1/token?grant_type=password`,
    JSON.stringify({ email, password }),
    { headers: { apikey: ANON_KEY, 'Content-Type': 'application/json' } }
  )
  check(res, { [`login ${email}`]: (r) => r.status === 200 })
  return res.json('access_token')
}

export function setup() {
  const owner = signIn('owner1@example.test')
  const staff = signIn('staff1@example.test')
  const trainer = signIn('trainer1@example.test')
  const member = signIn('member1@example.test')
  const admin = signIn('admin1@example.test')

  // Discover Mira Shah member ID and one active plan ID via owner JWT
  const mRes = http.get(
    `${SUPA_URL}/rest/v1/member_directory?gym_id=eq.${GYM_1}&select=id,full_name&limit=10`,
    { headers: { apikey: ANON_KEY, Authorization: `Bearer ${owner}` } }
  )
  const members = mRes.json() || []
  const mira = members.find((m) => m.full_name === 'Mira Shah') || members[0]
  return { owner, staff, trainer, member, admin, miraId: mira?.id || '' }
}

export default function runAuthenticatedLoad(data) {
  const roleIdx = __VU % 5
  const h = (tok) => ({ headers: { Authorization: `Bearer ${tok}`, 'Content-Type': 'application/json' } })

  if (roleIdx === 0) {
    // Owner: dashboard aggregate + WhatsApp simulator read
    const sum = http.post(`${SUPA_URL}/rest/v1/rpc/gym_summary`, JSON.stringify({ g: GYM_1 }), {
      headers: { apikey: ANON_KEY, Authorization: `Bearer ${data.owner}`, 'Content-Type': 'application/json' }
    })
    check(sum, { 'owner gym_summary 200': (r) => r.status === 200 })
    const sim = http.get(`${APP_URL}/api/whatsapp/simulator?gym=${GYM_1}`, h(data.owner))
    check(sim, { 'owner simulator 200': (r) => r.status === 200 })
  } else if (roleIdx === 1) {
    // Staff: concurrent idempotent self check-in (200 or rate-limited 429) + unauthorized correction blocked (403/429)
    const ci = http.post(
      `${APP_URL}/api/command`,
      JSON.stringify({ gym: GYM_1, action: 'att_checkin', payload: { category: 'staff' } }),
      { headers: { Authorization: `Bearer ${data.staff}`, 'Content-Type': 'application/json' }, responseCallback: http.expectedStatuses(200, 429) }
    )
    check(ci, { 'staff att_checkin 200 or 429': (r) => r.status === 200 || r.status === 429 })
    const deny = http.post(
      `${APP_URL}/api/command`,
      JSON.stringify({ gym: GYM_1, action: 'att_correct', payload: { id: '00000000-0000-4000-8000-000000000099', status: 'present', reason: 'Unauth' } }),
      { headers: { Authorization: `Bearer ${data.staff}`, 'Content-Type': 'application/json' }, responseCallback: http.expectedStatuses(403, 429) }
    )
    check(deny, { 'staff att_correct 403 or 429': (r) => r.status === 403 || r.status === 429 })
  } else if (roleIdx === 2) {
    // Trainer: concurrent self check-in (200 or rate-limited 429) + workout plans read
    const ci = http.post(
      `${APP_URL}/api/command`,
      JSON.stringify({ gym: GYM_1, action: 'att_checkin', payload: { category: 'trainer' } }),
      { headers: { Authorization: `Bearer ${data.trainer}`, 'Content-Type': 'application/json' }, responseCallback: http.expectedStatuses(200, 429) }
    )
    check(ci, { 'trainer att_checkin 200 or 429': (r) => r.status === 200 || r.status === 429 })
    const wp = http.get(`${SUPA_URL}/rest/v1/workout_plans?gym_id=eq.${GYM_1}&select=id,status`, {
      headers: { apikey: ANON_KEY, Authorization: `Bearer ${data.trainer}` }
    })
    check(wp, { 'trainer workout_plans 200': (r) => r.status === 200 })
  } else if (roleIdx === 3 && data.miraId) {
    // Member: WhatsApp simulator read + unauthorized plan tamper blocked (403)
    const sim = http.get(`${APP_URL}/api/whatsapp/simulator?gym=${GYM_1}&member=${data.miraId}`, h(data.member))
    check(sim, { 'member simulator 200': (r) => r.status === 200 })
    const tamper = http.post(
      `${APP_URL}/api/command`,
      JSON.stringify({ gym: GYM_1, action: 'wk_plan_save', payload: { member: data.miraId, title: 'Tamper', content: [] } }),
      { headers: { Authorization: `Bearer ${data.member}`, 'Content-Type': 'application/json' }, responseCallback: http.expectedStatuses(403) }
    )
    check(tamper, { 'member wk_plan_save 403': (r) => r.status === 403 })
  } else {
    // Platform admin + scheduled jobs endpoint
    const gyms = http.get(`${SUPA_URL}/rest/v1/gyms?select=id,name`, {
      headers: { apikey: ANON_KEY, Authorization: `Bearer ${data.admin}` }
    })
    check(gyms, { 'admin gyms 200': (r) => r.status === 200 })
    if (CRON_SECRET && __ITER === 0) {
      const job = http.post(`${APP_URL}/api/jobs`, '{}', {
        headers: { Authorization: `Bearer ${CRON_SECRET}`, 'Content-Type': 'application/json' }
      })
      check(job, { 'cron /api/jobs 200': (r) => r.status === 200 })
    }
  }

  sleep(0.5)
}
