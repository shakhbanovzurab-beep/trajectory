# Load tests (k6)

These scripts are **not** part of the PR-blocking pipeline. They run on
manual dispatch against staging via `.github/workflows/load.yml`, or
locally when you're changing a hot path (auth, checkout, health probe).

## Local prerequisites

1. Install k6: https://grafana.com/docs/k6/latest/set-up/install-k6/
2. Point at a running backend:

```bash
export API_BASE_URL=http://127.0.0.1:8000
```

3. Seed test users (once per env):

```bash
cd backend && python -m scripts.seed_e2e
```

## Scripts

| Script | What it measures | Thresholds |
|---|---|---|
| `health_baseline.js` | Readiness probe latency under gentle load | ready p95 < 200ms, live p95 < 50ms |
| `auth_login.js` | Login throughput (DB + bcrypt) | p95 < 800ms, error rate < 1% |
| `shop_checkout_race.js` | Stock invariant under burst | successes ≤ initial stock |

## Running

```bash
k6 run tests/load/health_baseline.js
k6 run --env E2E_EMAIL=e2e-free@trajectory.test \
       --env E2E_PASSWORD=E2eSeed12345! \
       tests/load/auth_login.js
k6 run --env PRODUCT_ID=<uuid> \
       --env ACCESS_TOKEN=<jwt> \
       tests/load/shop_checkout_race.js
```

The checkout script requires a product pre-seeded with known stock.
Assert on `checkout_success` ≤ stock in your runbook.
