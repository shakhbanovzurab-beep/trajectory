import '@testing-library/jest-dom/vitest';
import {afterEach, vi} from 'vitest';
import {cleanup} from '@testing-library/react';

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

class _ResizeObserver {
  observe() {}
  unobserve() {}
  disconnect() {}
}

class _IntersectionObserver {
  root = null;
  rootMargin = '';
  thresholds = [];
  observe() {}
  unobserve() {}
  disconnect() {}
  takeRecords() {
    return [];
  }
}

if (!('ResizeObserver' in globalThis)) {
  (globalThis as unknown as {ResizeObserver: unknown}).ResizeObserver =
    _ResizeObserver;
}
if (!('IntersectionObserver' in globalThis)) {
  (globalThis as unknown as {IntersectionObserver: unknown}).IntersectionObserver =
    _IntersectionObserver;
}
