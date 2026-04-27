/**
 * Thin HTTP client for driving the backend directly during E2E setup.
 * Tests use this to provision users and tokens without going through the
 * email-verification flow.
 */

import {APIRequestContext, expect, request} from '@playwright/test';

const BACKEND = process.env.E2E_BACKEND_URL ?? 'http://127.0.0.1:8000';

export interface TestUser {
  email: string;
  password: string;
  accessToken: string;
  refreshToken: string | null;
}

export async function backendClient(): Promise<APIRequestContext> {
  return request.newContext({
    baseURL: BACKEND,
    extraHTTPHeaders: {'x-e2e': '1'},
  });
}

/**
 * Log in via /api/auth/login. Caller must ensure the user already exists
 * (seeded by backend/scripts/seed_e2e.py).
 */
export async function loginAs(
  api: APIRequestContext, email: string, password: string,
): Promise<TestUser> {
  const res = await api.post('/api/auth/login', {
    data: {email, password},
  });
  expect(res.ok(), `login failed for ${email}: ${await res.text()}`).toBe(true);
  const body = await res.json();
  return {
    email,
    password,
    accessToken: body.access_token,
    refreshToken: body.refresh_token ?? null,
  };
}

export async function storageStateFor(user: TestUser): Promise<{
  origins: {
    origin: string;
    localStorage: {name: string; value: string}[];
  }[];
}> {
  const origin = process.env.E2E_BASE_URL ?? 'http://127.0.0.1:4173';
  const items: {name: string; value: string}[] = [
    {name: 'auth_token', value: user.accessToken},
  ];
  if (user.refreshToken) {
    items.push({name: 'refresh_token', value: user.refreshToken});
  }
  return {origins: [{origin, localStorage: items}]};
}
