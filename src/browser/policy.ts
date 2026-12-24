// Address classification and destination policy for the Agent Browser prototype.
//
// Scope note (spec §10.2–10.4, §15.8): this runs in the browser client. It can
// validate URLs and literal IP addresses, but it cannot resolve DNS, pin
// connections, or intercept subresources. Those are release blockers for a
// production build and are NOT claimed as implemented here.

export type InputResult =
  | { kind: 'url'; url: string }
  | { kind: 'search'; query: string }
  | { kind: 'rejected'; reason: string };

/** Classify what the user typed into the address bar (spec §4.2). */
export function classifyInput(raw: string, searchEnabled = true): InputResult {
  const s = raw.trim();
  if (!s) return { kind: 'rejected', reason: 'Enter a web address or a search term.' };

  const looksLikeHostPort = /^[a-z0-9.-]+:\d+(\/|$|\?|#)/i.test(s);
  const scheme = s.match(/^([a-z][a-z0-9+.-]*):/i);

  if (scheme && !looksLikeHostPort) {
    const name = scheme[1].toLowerCase();
    if (name === 'http' || name === 'https') {
      let u: URL;
      try {
        u = new URL(s);
      } catch {
        return { kind: 'rejected', reason: 'That address is not valid.' };
      }
      if (u.username || u.password) {
        return { kind: 'rejected', reason: 'Addresses with embedded usernames or passwords are not allowed.' };
      }
      return { kind: 'url', url: u.href };
    }
    if (name === 'astra') {
      if (s.toLowerCase().replace(/\/$/, '') === 'astra://home') return { kind: 'url', url: 'astra://home' };
      return { kind: 'rejected', reason: 'That internal page does not exist.' };
    }
    if (name === 'javascript') return { kind: 'rejected', reason: 'javascript: addresses are blocked.' };
    return { kind: 'rejected', reason: `${name}: addresses are not opened in this browser.` };
  }

  const hostLike =
    /^(localhost|[^\s/?#]+\.[a-z]{2,})(:\d+)?([/?#]\S*)?$/i.test(s) ||
    /^\d{1,3}(\.\d{1,3}){3}(:\d+)?([/?#]\S*)?$/.test(s) ||
    looksLikeHostPort;
  if (hostLike) {
    try {
      const u = new URL(`https://${s}`);
      if (u.username || u.password) {
        return { kind: 'rejected', reason: 'Addresses with embedded usernames or passwords are not allowed.' };
      }
      return { kind: 'url', url: u.href };
    } catch {
      // fall through to search
    }
  }

  if (!searchEnabled) return { kind: 'rejected', reason: 'Search is turned off. Enter a full address.' };
  return { kind: 'search', query: s };
}

export function hostOf(url: string): string {
  try {
    // IPv6 hostnames come back bracketed, e.g. "[::1]"; strip them for range checks.
    return new URL(url).hostname.toLowerCase().replace(/^\[|\]$/g, '').replace(/\.$/, '');
  } catch {
    return '';
  }
}

function isLocalName(host: string): boolean {
  return (
    host === 'localhost' ||
    host.endsWith('.localhost') ||
    host.endsWith('.local') ||
    host.endsWith('.internal')
  );
}

/** Special-purpose IPv4/IPv6 ranges, loopback, link-local, metadata, multicast, reserved. */
export function isPrivateAddress(host: string): boolean {
  const v4 = host.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (v4) {
    const a = Number(v4[1]);
    const b = Number(v4[2]);
    const c = Number(v4[3]);
    return (
      a === 0 ||
      a === 10 ||
      a === 127 ||
      (a === 100 && b >= 64 && b <= 127) ||
      (a === 169 && b === 254) || // link-local incl. cloud metadata 169.254.169.254
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 0 && c === 0) ||
      (a === 192 && b === 0 && c === 2) ||
      (a === 192 && b === 168) ||
      (a === 198 && (b === 18 || b === 19)) ||
      (a === 198 && b === 51 && c === 100) ||
      (a === 203 && b === 0 && c === 113) ||
      a >= 224 // multicast, reserved, broadcast
    );
  }
  if (host.includes(':')) {
    if (host === '::1' || host === '::') return true;
    // IPv4-mapped IPv6. URL parsing rewrites ::ffff:a.b.c.d into hex groups, so handle both forms.
    const mapped = host.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/);
    if (mapped) return isPrivateAddress(mapped[1]);
    const hexMapped = host.match(/^::ffff:([0-9a-f]{1,4}):([0-9a-f]{1,4})$/);
    if (hexMapped) {
      const hi = parseInt(hexMapped[1], 16);
      const lo = parseInt(hexMapped[2], 16);
      return isPrivateAddress(`${hi >> 8}.${hi & 255}.${lo >> 8}.${lo & 255}`);
    }
    const first = parseInt(host.split(':')[0] || '0', 16);
    if ((first & 0xfe00) === 0xfc00) return true; // fc00::/7 unique-local
    if ((first & 0xffc0) === 0xfe80) return true; // fe80::/10 link-local
    if ((first & 0xff00) === 0xff00) return true; // ff00::/8 multicast
    if (host.startsWith('2001:db8')) return true; // documentation
    if ((first & 0xe000) !== 0x2000) return true; // outside 2000::/3 global unicast
    return false;
  }
  return false;
}

/**
 * Check a destination before it is opened. Returns a human-readable reason when
 * blocked, or null when allowed. `scope` is the task's allowed host list (§6.3).
 */
export function checkDestination(raw: string, scope?: string[]): string | null {
  let u: URL;
  try {
    u = new URL(raw);
  } catch {
    return 'That address is not valid.';
  }
  if (u.protocol === 'astra:') {
    return u.hostname === 'home' ? null : 'Unknown internal page.';
  }
  if (u.protocol !== 'https:' && u.protocol !== 'http:') {
    return `${u.protocol} destinations are not allowed.`;
  }
  if (u.username || u.password) return 'Addresses with embedded credentials are not allowed.';
  const host = hostOf(raw);
  if (!host) return 'That address has no host.';
  if (isLocalName(host)) return 'Local addresses are blocked.';
  if (isPrivateAddress(host)) return 'Private or reserved network addresses are blocked.';
  if (scope && !scope.some((s) => host === s || host.endsWith(`.${s}`))) {
    return `${host} is outside this task's allowed sites.`;
  }
  return null;
}

/**
 * Strip query strings, fragments and credentials before a URL is written to the
 * audit trail or shown in logs (spec §7.3, §10.1: no secret leakage through logs).
 */
export function redactUrl(raw: string): string {
  try {
    const u = new URL(raw);
    return `${u.protocol}//${u.host}${u.pathname}`;
  } catch {
    return '[invalid address]';
  }
}
