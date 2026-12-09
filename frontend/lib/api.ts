// Small fetch wrapper for the Venture-Pro backend.
// The session is an HttpOnly cookie on this site. A 401 sends the user to /login.

export const AUTH_KEYS = ['token', 'userId', 'userName', 'vp_signed_in'] as const;

export function hasSession(): boolean {
  if (typeof window === 'undefined') return false;
  return localStorage.getItem('vp_signed_in') === '1';
}

export function saveSession(user: { id: string; name?: string | null }) {
  localStorage.removeItem('token');
  localStorage.setItem('vp_signed_in', '1');
  localStorage.setItem('userId', user.id);
  localStorage.setItem('userName', user.name || '');
}

export function clearSession() {
  AUTH_KEYS.forEach((key) => localStorage.removeItem(key));
}

type ApiOptions = RequestInit & {
  /** Set false for login/signup so a 401 (wrong password) does not redirect */
  auth?: boolean;
  /** Set false when a 401 is an expected answer, such as checking a new sign-up */
  redirectOn401?: boolean;
  /** JSON body; sets Content-Type automatically */
  json?: unknown;
};

export async function apiFetch(path: string, options: ApiOptions = {}): Promise<Response> {
  const { auth = true, redirectOn401 = true, json, headers, ...rest } = options;
  const finalHeaders = new Headers(headers);

  if (json !== undefined) {
    finalHeaders.set('Content-Type', 'application/json');
    rest.body = JSON.stringify(json);
  }

  const response = await fetch(path, { ...rest, headers: finalHeaders, credentials: 'include' });

  if (auth && redirectOn401 && response.status === 401 && typeof window !== 'undefined') {
    clearSession();
    // Hard redirect on purpose: drops any in-memory state from the expired session
    // eslint-disable-next-line @next/next/no-location-assign-relative-destination
    if (window.location.pathname !== '/login') window.location.assign('/login');
  }

  return response;
}
