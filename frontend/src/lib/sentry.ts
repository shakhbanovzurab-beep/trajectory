import * as Sentry from '@sentry/react';

const IGNORED_ERRORS = [
  /^NetworkError/,
  /Failed to fetch/,
  /Load failed/,
  /Loading chunk \d+ failed/,
  /ResizeObserver loop/,
];

export function initSentry(): void {
  const dsn = import.meta.env.VITE_SENTRY_DSN;
  if (!dsn) return;

  Sentry.init({
    dsn,
    environment: import.meta.env.MODE,
    release: import.meta.env.VITE_RELEASE || undefined,
    tracesSampleRate: 0.1,
    replaysSessionSampleRate: 0,
    replaysOnErrorSampleRate: 0,
    ignoreErrors: IGNORED_ERRORS,
    integrations: [
      Sentry.browserTracingIntegration(),
    ],
  });
}
