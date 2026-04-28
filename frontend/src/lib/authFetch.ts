/**
 * Global fetch interceptor for /api calls:
 *
 *  1. If the response is 401 and a refresh_token is stored, POST /api/auth/refresh
 *     once (coalesced across concurrent 401s via a shared promise).
 *  2. On success, replay the original request with the new access token.
 *  3. On failure, clear both tokens and invoke the supplied onAuthFailure hook.
 *
 * The interceptor is idempotent for already-handled requests and explicitly
 * skips itself for the refresh endpoint to prevent recursion.
 */

type FetchFn = typeof fetch;

const ACCESS_KEY = 'auth_token';
const REFRESH_KEY = 'refresh_token';
const REFRESH_URL = '/api/auth/refresh';

let sharedRefresh: Promise<string | null> | null = null;

function _readRefresh(): string | null {
  try {
    return localStorage.getItem(REFRESH_KEY);
  } catch {
    return null;
  }
}

function _writeTokens(access: string, refresh: string | null): void {
  try {
    localStorage.setItem(ACCESS_KEY, access);
    if (refresh) localStorage.setItem(REFRESH_KEY, refresh);
  } catch {
    /* storage disabled */
  }
}

function _clearTokens(): void {
  try {
    localStorage.removeItem(ACCESS_KEY);
    localStorage.removeItem(REFRESH_KEY);
  } catch {
    /* storage disabled */
  }
}

async function _performRefresh(origFetch: FetchFn): Promise<string | null> {
  const refresh = _readRefresh();
  if (!refresh) return null;
  try {
    const res = await origFetch(REFRESH_URL, {
      method: 'POST',
      headers: {'Content-Type': 'application/json'},
      body: JSON.stringify({refresh_token: refresh}),
    });
    if (!res.ok) return null;
    const data = (await res.json()) as {
      access_token?: string;
      refresh_token?: string;
    };
    if (!data.access_token) return null;
    _writeTokens(data.access_token, data.refresh_token ?? null);
    return data.access_token;
  } catch {
    return null;
  }
}

function _urlOf(input: RequestInfo | URL): string {
  if (typeof input === 'string') return input;
  if (input instanceof URL) return input.toString();
  return input.url;
}

function _shouldIntercept(url: string): boolean {
  return url.includes('/api/') && !url.includes(REFRESH_URL);
}

function _withAuth(init: RequestInit | undefined, token: string): RequestInit {
  const headers = new Headers(init?.headers);
  headers.set('Authorization', `Bearer ${token}`);
  return {...(init ?? {}), headers};
}

export function installAuthFetch(onAuthFailure: () => void): void {
  if ((window.fetch as unknown as {__trajectoryAuth?: boolean}).__trajectoryAuth) return;
  const origFetch: FetchFn = window.fetch.bind(window);

  const wrapped: FetchFn = async (input, init) => {
    const url = _urlOf(input);
    const res = await origFetch(input, init);
    if (res.status !== 401 || !_shouldIntercept(url)) return res;

    if (!sharedRefresh) {
      sharedRefresh = _performRefresh(origFetch).finally(() => {
        sharedRefresh = null;
      });
    }
    const newToken = await sharedRefresh;
    if (!newToken) {
      _clearTokens();
      onAuthFailure();
      return res;
    }
    return origFetch(input, _withAuth(init, newToken));
  };

  (wrapped as unknown as {__trajectoryAuth: boolean}).__trajectoryAuth = true;
  window.fetch = wrapped;
}
