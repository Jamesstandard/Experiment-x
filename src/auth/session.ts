/**
 * Session handling for Astra. Development uses mock providers. Production has no
 * mock sign-in and no development credentials. Real OAuth and SMS providers come later.
 */

export type AuthMethod = 'google' | 'github' | 'email' | 'phone' | 'password';

export interface Session {
  userId: string;
  displayName: string;
  email: string;
  method: AuthMethod;
  expiresAt: number; // epoch ms
}

const KEY = 'astra.session';
export const SESSION_TTL_MS = 8 * 60 * 60 * 1000;

/** True only in development builds (Vite dev server). Production builds never include the dev login. */
export const IS_DEV_BUILD = import.meta.env.DEV;

export function readSession(now = Date.now()): Session | null {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return null;
    const s = JSON.parse(raw) as Session;
    if (!s || typeof s.expiresAt !== 'number' || s.expiresAt <= now) {
      localStorage.removeItem(KEY);
      return null;
    }
    return s;
  } catch {
    return null;
  }
}

export function writeSession(s: Omit<Session, 'expiresAt'>): Session {
  const full: Session = { ...s, expiresAt: Date.now() + SESSION_TTL_MS };
  localStorage.setItem(KEY, JSON.stringify(full));
  return full;
}

export function clearSession() {
  localStorage.removeItem(KEY);
}

/** Development-only password check. The branch is removed from production builds. */
export function devPasswordLogin(username: string, password: string): Session | null {
  if (!import.meta.env.DEV) return null;
  if (username === 'administrator' && password === 'password') {
    return writeSession({ userId: 'dev-administrator', displayName: 'Administrator', email: 'administrator@localhost', method: 'password' });
  }
  return null;
}
