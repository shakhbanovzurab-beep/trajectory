import * as Sentry from '@sentry/react';

const IGNORED_ERRORS = [
  /^NetworkError/,
  /Failed to fetch/,
  /Load failed/,
  /Loading chunk \d+ failed/,
  /ResizeObserver loop/,
  // Yandex SmartCaptcha ships its own React build; its internal hydration
  // errors (#418/#423) surface in our console but are not our code.
  /Minified React error #4(18|19|22|23|25)/,
];

// Drop events whose stack originates from third-party widgets we don't own.
const DENY_URLS = [
  /smartcaptcha\.yandexcloud\.net/,
  /react-with-dom-and-polyfills/,
  /mc\.yandex\.ru/,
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
    denyUrls: DENY_URLS,
    integrations: [
      Sentry.browserTracingIntegration(),
    ],
  });
}
