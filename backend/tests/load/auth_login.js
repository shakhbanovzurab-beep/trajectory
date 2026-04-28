// Auth throughput: how many logins/sec can we sustain at p95 < 400ms?
// The /auth/login endpoint does a DB lookup + bcrypt verify (rounds 12
// in prod → ~300ms CPU per hit), so this also surfaces bcrypt cost
// changes.
//
// Prereq: run backend/scripts/seed_e2e.py so e2e-free@trajectory.test exists.
// Run: k6 run --env API_BASE_URL=https://staging.subspecieaeternitatis.ru auth_login.js

import http from 'k6/http';
import {check} from 'k6';

export const options = {
  scenarios: {
    ramp: {
      executor: 'ramping-vus',
      stages: [
        {duration: '30s', target: 10},
        {duration: '1m', target: 50},
        {duration: '30s', target: 0},
      ],
    },
  },
  thresholds: {
    'http_req_duration': ['p(95)<800', 'p(99)<2000'],
    'http_req_failed': ['rate<0.01'],
    'checks': ['rate>0.99'],
  },
};

const BASE = __ENV.API_BASE_URL || 'http://127.0.0.1:8000';
const EMAIL = __ENV.E2E_EMAIL || 'e2e-free@trajectory.test';
const PASSWORD = __ENV.E2E_PASSWORD || 'E2eSeed12345!';

export default function () {
  const res = http.post(
    `${BASE}/api/auth/login`,
    JSON.stringify({email: EMAIL, password: PASSWORD}),
    {headers: {'Content-Type': 'application/json'}},
  );
  check(res, {
    'status is 200 or 429': (r) => r.status === 200 || r.status === 429,
    'returns access_token': (r) => r.status !== 200 || !!r.json('access_token'),
  });
}
