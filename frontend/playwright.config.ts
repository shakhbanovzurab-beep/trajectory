import {defineConfig, devices} from '@playwright/test';

const PORT = Number(process.env.E2E_PORT ?? 4173);
const BASE_URL = process.env.E2E_BASE_URL ?? `http://127.0.0.1:${PORT}`;
const BACKEND_URL = process.env.E2E_BACKEND_URL ?? 'http://127.0.0.1:8000';
const isCI = Boolean(process.env.CI);

export default defineConfig({
  testDir: './e2e',
  testMatch: /.*\.spec\.ts$/,
  fullyParallel: true,
  forbidOnly: isCI,
  retries: isCI ? 2 : 0,
  workers: isCI ? 2 : undefined,
  reporter: isCI ? [['github'], ['html', {open: 'never'}]] : 'list',
  timeout: 30_000,
  expect: {
    timeout: 5_000,
  },
  use: {
    baseURL: BASE_URL,
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    video: isCI ? 'retain-on-failure' : 'off',
    extraHTTPHeaders: {
      'x-e2e': '1',
    },
  },
  projects: [
    {
      name: 'chromium',
      use: {...devices['Desktop Chrome']},
    },
    // Enable when needed — chromium is enough for smoke.
    // {name: 'firefox', use: {...devices['Desktop Firefox']}},
    // {name: 'webkit', use: {...devices['Desktop Safari']}},
  ],
  webServer: process.env.E2E_BASE_URL
    ? undefined
    : {
        command: 'npm run build && npm run preview -- --port ' + PORT,
        url: BASE_URL,
        reuseExistingServer: !isCI,
        timeout: 120_000,
        env: {
          VITE_E2E: '1',
          VITE_API_BASE_URL: BACKEND_URL,
        },
      },
});
