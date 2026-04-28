// Baseline: how fast is the readiness probe under gentle load?
// A degraded /health/ready is the canary for DB/Redis pressure, so
// latency here correlates with user-visible slowness on every page.
//
// Run: k6 run --env API_BASE_URL=https://staging.subspecieaeternitatis.ru health_baseline.js

import http from 'k6/http';
import {check} from 'k6';

export const options = {
  scenarios: {
    baseline: {
      executor: 'constant-vus',
      vus: 20,
      duration: '1m',
    },
  },
  thresholds: {
    'http_req_duration{endpoint:ready}': ['p(95)<200', 'p(99)<500'],
    'http_req_duration{endpoint:live}': ['p(95)<50'],
    'http_req_failed': ['rate<0.01'],
  },
};

const BASE = __ENV.API_BASE_URL || 'http://127.0.0.1:8000';

export default function () {
  const ready = http.get(`${BASE}/api/health/ready`, {
    tags: {endpoint: 'ready'},
  });
  check(ready, {'ready responds 200/503': (r) => r.status === 200 || r.status === 503});

  const live = http.get(`${BASE}/api/health/live`, {tags: {endpoint: 'live'}});
  check(live, {'live responds 200': (r) => r.status === 200});
}
