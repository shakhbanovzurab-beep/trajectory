import {expect, test} from '@playwright/test';

import {backendClient} from '../fixtures/api';

/**
 * Backend readiness probe. Works against any env where E2E_BACKEND_URL
 * is reachable; otherwise skipped so pure-frontend smoke stays green.
 */
test('/api/health/live returns ok', async () => {
  const api = await backendClient();
  try {
    const res = await api.get('/api/health/live');
    expect(res.status()).toBe(200);
    const body = await res.json();
    expect(body).toEqual({status: 'ok'});
  } finally {
    await api.dispose();
  }
});
