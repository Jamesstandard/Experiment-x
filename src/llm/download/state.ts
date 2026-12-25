// Persists download metadata (never file contents) so progress survives reloads.

export interface StateStore<T> {
  load(): T | null;
  save(value: T): void;
}

export function localStateStore<T>(key: string): StateStore<T> {
  return {
    load() {
      try {
        const raw = typeof localStorage !== 'undefined' ? localStorage.getItem(key) : null;
        return raw ? (JSON.parse(raw) as T) : null;
      } catch {
        return null;
      }
    },
    save(value: T) {
      try {
        if (typeof localStorage !== 'undefined') localStorage.setItem(key, JSON.stringify(value));
      } catch {
        /* storage full: keep working in memory */
      }
    },
  };
}
