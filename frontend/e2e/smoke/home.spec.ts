import {expect, test} from '@playwright/test';

/**
 * Landing page should render without a JS runtime error. Third-party
 * analytics (Yandex Metrica, Sentry) often fail in CI/local due to CORS
 * or missing DSNs — those are not our bugs, so we filter them.
 */
const IGNORED_ERROR_PATTERNS = [
  /mc\.yandex\.ru/,
  /sentry\.io/,
  /ERR_FAILED/,
  /ERR_INTERNET_DISCONNECTED/,
  /Failed to load resource.*50\d/,
];

test('home page renders with title', async ({page}) => {
  const realErrors: string[] = [];
  page.on('pageerror', (err) => realErrors.push(err.message));
  page.on('console', (msg) => {
    if (msg.type() !== 'error') return;
    const text = msg.text();
    if (IGNORED_ERROR_PATTERNS.some((re) => re.test(text))) return;
    realErrors.push(text);
  });

  await page.goto('/');
  await expect(page).toHaveTitle(/Trajectory/i);
  expect(realErrors, realErrors.join('\n')).toHaveLength(0);
});
