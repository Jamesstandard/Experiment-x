import type { AuthMethod } from './session';

export interface ProviderInfo {
  id: AuthMethod;
  label: string;
  /** True when the provider works in this build. */
  available: boolean;
  /** Short note shown under the button. */
  note: string;
}

export const PROVIDERS: ProviderInfo[] = [
  { id: 'google', label: 'Continue with Google', available: true, note: import.meta.env.DEV ? 'Development mock: local sign-in step.' : 'Not configured in this build.' },
  { id: 'github', label: 'Continue with GitHub', available: true, note: import.meta.env.DEV ? 'Development mock: local sign-in step.' : 'Not configured in this build.' },
];

/** Dev mocks: a 6-digit code is generated and printed to the console. Real delivery comes later. */
const pending = new Map<string, { code: string; expires: number }>();

export function issueCode(target: string): string {
  const code = String(Math.floor(100000 + Math.random() * 900000));
  pending.set(target, { code, expires: Date.now() + 10 * 60 * 1000 });
  if (import.meta.env.DEV) console.info(`[astra dev] sign-in code for ${target}: ${code}`);
  return code;
}

export function checkCode(target: string, input: string): boolean {
  const p = pending.get(target);
  if (!p || p.expires < Date.now()) return false;
  const ok = p.code === input.trim();
  if (ok) pending.delete(target);
  return ok;
}

export function isEmail(v: string) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v.trim());
}

/** E.164-style check, e.g. +2348012345678. */
export function isPhone(v: string) {
  return /^\+[1-9]\d{6,14}$/.test(v.replace(/[\s-]/g, ''));
}
