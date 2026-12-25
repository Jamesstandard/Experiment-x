// API keys live only in memory for this browser session. A web page has no
// platform secure storage, so keys are never written to localStorage, IndexedDB,
// logs, or the workspace. Reloading the page clears them.

const keys = new Map<string, string>();
const listeners = new Set<() => void>();

export function setKey(providerId: string, key: string) {
  const trimmed = key.trim();
  if (trimmed) keys.set(providerId, trimmed);
  else keys.delete(providerId);
  listeners.forEach((l) => l());
}

export function getKey(providerId: string): string | undefined {
  return keys.get(providerId);
}

export function hasKey(providerId: string): boolean {
  return keys.has(providerId);
}

export function deleteKey(providerId: string) {
  keys.delete(providerId);
  listeners.forEach((l) => l());
}

/** Masked display, e.g. "sk-…wxyz". Never returns the full key. */
export function maskKey(providerId: string): string | undefined {
  const k = keys.get(providerId);
  if (!k) return undefined;
  return k.length <= 8 ? '••••' : `${k.slice(0, 3)}…${k.slice(-4)}`;
}

export function subscribeKeys(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}
