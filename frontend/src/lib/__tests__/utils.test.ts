import {describe, expect, it, vi, beforeEach, afterEach} from 'vitest';

import {safeRedirect, safeOpenInNewTab, isValidPhone, formatSalary} from '../utils';

describe('safeRedirect', () => {
  let hrefSet: string | null;
  let originalLocation: Location;

  beforeEach(() => {
    hrefSet = null;
    originalLocation = window.location;
    Object.defineProperty(window, 'location', {
      writable: true,
      configurable: true,
      value: {
        origin: 'https://x-trajectory.ru',
        get href() {
          return 'https://x-trajectory.ru/start';
        },
        set href(v: string) {
          hrefSet = v;
        },
      },
    });
  });

  afterEach(() => {
    Object.defineProperty(window, 'location', {
      writable: true,
      configurable: true,
      value: originalLocation,
    });
  });

  it('allows same-origin navigation', () => {
    safeRedirect('/dashboard');
    expect(hrefSet).toBe('/dashboard');
  });

  it('allows trusted external host', () => {
    safeRedirect('https://securepay.tinkoff.ru/checkout/abc');
    expect(hrefSet).toBe('https://securepay.tinkoff.ru/checkout/abc');
  });

  it('allows trusted subdomain', () => {
    safeRedirect('https://api.hh.ru/oauth');
    expect(hrefSet).toBe('https://api.hh.ru/oauth');
  });

  it('blocks unknown external host', () => {
    safeRedirect('https://evil.example.com/steal');
    expect(hrefSet).toBeNull();
  });

  it('blocks javascript: scheme', () => {
    // eslint-disable-next-line no-script-url
    safeRedirect('javascript:alert(1)');
    expect(hrefSet).toBeNull();
  });

  it('blocks non-http(s) scheme', () => {
    safeRedirect('ftp://files.example.com/leak');
    expect(hrefSet).toBeNull();
  });
});

describe('safeOpenInNewTab', () => {
  it('opens trusted URL with noopener', () => {
    const open = vi.spyOn(window, 'open').mockImplementation(() => null);
    safeOpenInNewTab('https://x-trajectory.ru/help');
    expect(open).toHaveBeenCalledWith(
      'https://x-trajectory.ru/help',
      '_blank',
      'noopener,noreferrer',
    );
  });

  it('does not open untrusted URL', () => {
    const open = vi.spyOn(window, 'open').mockImplementation(() => null);
    safeOpenInNewTab('https://attacker.test/');
    expect(open).not.toHaveBeenCalled();
  });
});

describe('isValidPhone', () => {
  it('rejects empty input without throwing', () => {
    expect(isValidPhone('')).toBe(false);
  });

  it('accepts a well-formed Russian mobile', () => {
    expect(isValidPhone('+79161234567')).toBe(true);
  });

  it('rejects garbage input', () => {
    expect(isValidPhone('not-a-phone')).toBe(false);
  });
});

describe('formatSalary', () => {
  it('formats RUR with the ruble symbol', () => {
    const result = formatSalary(100000, 'RUR');
    expect(result).toContain('₽');
    expect(result.replace(/[^\d]/g, '')).toBe('100000');
  });

  it('prefixes USD with the dollar sign', () => {
    const result = formatSalary(5000, 'USD');
    expect(result.startsWith('$')).toBe(true);
    expect(result.replace(/[^\d]/g, '')).toBe('5000');
  });

  it('falls back to RUR when currency is missing', () => {
    expect(formatSalary(1000, null)).toContain('₽');
  });
});
