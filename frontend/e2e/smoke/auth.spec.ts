import {expect, test} from '@playwright/test';

/**
 * Smoke-check the login page renders and refuses empty submit.
 * A real credential-based login runs in auth-login.spec.ts once the
 * seed script is wired in CI.
 */
test('login page renders form', async ({page}) => {
  await page.goto('/login');
  await expect(page.getByRole('textbox', {name: /email/i}).first()).toBeVisible();
  await expect(page.getByRole('textbox', {name: /пароль|password/i}).first()).toBeVisible();
});

test('login page blocks submit with empty fields', async ({page}) => {
  await page.goto('/login');
  const submit = page.getByRole('button', {name: /войти|log ?in|sign ?in/i}).first();
  await submit.click().catch(() => { /* button may be disabled */ });
  // Still on /login (form validation prevents navigation to /dashboard etc.)
  await expect(page).toHaveURL(/\/login/);
});
