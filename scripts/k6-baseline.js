import http from 'k6/http'
import { check, sleep } from 'k6'

const BASE_URL = __ENV.BASE_URL || 'http://127.0.0.1:3000'
if (!/^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?/.test(BASE_URL)) {
  throw new Error('k6 baseline test must target an isolated local instance only.')
}

export const options = {
  stages: [
    { duration: '10s', target: 5 },
    { duration: '20s', target: 15 },
    { duration: '10s', target: 0 }
  ],
  thresholds: {
    http_req_failed: ['rate<0.01'],
    http_req_duration: ['p(95)<1500']
  }
}

export default function runBaseline() {
  const home = http.get(`${BASE_URL}/`)
  check(home, { 'home 200': (r) => r.status === 200 })

  const health = http.get(`${BASE_URL}/api/health`)
  check(health, { 'health 200': (r) => r.status === 200 })

  const unauth = http.post(`${BASE_URL}/api/command`, '{}', {
    headers: { 'Content-Type': 'application/json' },
    responseCallback: http.expectedStatuses(401)
  })
  check(unauth, { 'command 401': (r) => r.status === 401 })

  sleep(0.5)
}
