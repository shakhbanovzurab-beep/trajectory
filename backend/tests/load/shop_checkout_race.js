// Shop stock safety under load.
// We pre-seed one product with known stock and fire N concurrent
// checkouts. The invariant: successful orders must be <= initial stock.
// Anything more would mean the SELECT FOR UPDATE guard regressed.
//
// Prereq: seed a product id via API (this script expects the caller to
// pass PRODUCT_ID and a pre-fetched ACCESS_TOKEN per VU, or a shared
// token for a single user loop-buying).
//
// Run:
//   k6 run --env API_BASE_URL=... \
//          --env PRODUCT_ID=<uuid> \
//          --env ACCESS_TOKEN=<jwt> \
//          shop_checkout_race.js

import http from 'k6/http';
import {check, fail} from 'k6';
import {Counter} from 'k6/metrics';

const successCount = new Counter('checkout_success');
const outOfStockCount = new Counter('checkout_out_of_stock');

export const options = {
  scenarios: {
    burst: {
      executor: 'per-vu-iterations',
      vus: 50,
      iterations: 1,
      maxDuration: '30s',
    },
  },
  thresholds: {
    'http_req_duration': ['p(95)<1500'],
    'http_req_failed': ['rate<0.10'],  // 400 (out-of-stock) counts as failed
  },
};

const BASE = __ENV.API_BASE_URL || 'http://127.0.0.1:8000';
const PRODUCT_ID = __ENV.PRODUCT_ID || (() => {
  fail('PRODUCT_ID is required');
})();
const TOKEN = __ENV.ACCESS_TOKEN || (() => {
  fail('ACCESS_TOKEN is required');
})();

const HEADERS = {
  'Content-Type': 'application/json',
  'Authorization': `Bearer ${TOKEN}`,
};

export default function () {
  const add = http.post(
    `${BASE}/api/shop/cart`,
    JSON.stringify({product_id: PRODUCT_ID, quantity: 1}),
    {headers: HEADERS},
  );
  if (add.status !== 200) return;

  const order = http.post(
    `${BASE}/api/shop/orders`,
    JSON.stringify({shipping_method: 'digital'}),
    {headers: HEADERS},
  );

  check(order, {
    'order resolves deterministically': (r) =>
      r.status === 200 || r.status === 400,
  });
  if (order.status === 200) successCount.add(1);
  if (order.status === 400) outOfStockCount.add(1);
}
