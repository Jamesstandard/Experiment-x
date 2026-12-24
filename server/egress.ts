// Server-side egress boundary for manual browsing of external sites (spec §10.2–10.4).
//
// Every hop is validated, resolved, checked, and then connected to the IP that was
// validated, not to the hostname. That closes the DNS time-of-check/time-of-use gap
// (rebinding): the connection cannot resolve to a different address after the check.
//
// Scope: this path is for the human user's manual browsing only. The agent never
// reaches it; agent tasks are limited to the in-app sample sites on the client.
//
// Output is data only. The reader strips scripts, styles, forms, frames and embeds,
// and the client renders the text as plain text. Nothing from the remote page runs.

import dns from 'node:dns/promises';
import http from 'node:http';
import https from 'node:https';
import net from 'node:net';
import { parse, HTMLElement, Node as HNode } from 'node-html-parser';
import { isPrivateAddress } from '../src/browser/policy.js';

export const MAX_REDIRECTS = 5;
export const TIMEOUT_MS = 8000;
export const MAX_BYTES = 2_000_000;
const USER_AGENT = 'AstraReader/1.0 (+reader view; no scripts)';

/** Hostnames that name local or internal networks, whatever they resolve to. */
const LOCAL_NAME_SUFFIXES = ['localhost', 'local', 'localdomain', 'internal', 'intranet', 'lan', 'corp', 'home.arpa', 'test', 'invalid'];

export class EgressError extends Error {
  constructor(
    message: string,
    public readonly code: 'blocked' | 'upstream' | 'unsupported',
  ) {
    super(message);
  }
}

export interface Resolved {
  address: string;
  family: 4 | 6;
}
export type Resolver = (host: string) => Promise<Resolved[]>;
export interface TransportResult {
  status: number;
  headers: Record<string, string | undefined>;
  body: Buffer;
  truncated: boolean;
}
/** Connects to `address` (already validated) while presenting `url.hostname` for TLS and Host. */
export type Transport = (url: URL, address: string, family: 4 | 6, limits: { timeoutMs: number; maxBytes: number }) => Promise<TransportResult>;

// ── Target validation ───────────────────────────────────────────────────────

export function validateTarget(raw: string): { url: URL } | { error: string } {
  let u: URL;
  try {
    u = new URL(raw);
  } catch {
    return { error: 'That address is not valid.' };
  }
  if (u.protocol !== 'http:' && u.protocol !== 'https:') return { error: 'Only web addresses (http and https) can be opened.' };
  if (u.username || u.password) return { error: 'Addresses with login details are not opened.' };
  if (u.port && u.port !== '80' && u.port !== '443') return { error: 'Only the standard web ports are allowed.' };
  const host = u.hostname.toLowerCase().replace(/\.$/, '').replace(/^\[|\]$/g, '');
  if (!host) return { error: 'That address has no host.' };
  if (net.isIP(host)) return { error: 'Addresses written as numbers are not opened. Use the site’s name.' };
  if (LOCAL_NAME_SUFFIXES.some((s) => host === s || host.endsWith(`.${s}`))) {
    return { error: 'That address points to a local or internal network.' };
  }
  if (!host.includes('.')) return { error: 'That host name is not a public site.' };
  return { url: u };
}

/** IPv6 must be global unicast (2000::/3), excluding ranges that embed or document other addresses. */
function isPublicIpv6(addr: string): boolean {
  const a = addr.toLowerCase();
  if (!/^[23][0-9a-f]{0,3}:/.test(a)) return false;
  if (a.startsWith('2001:db8:') || a === '2001:db8::' || a.startsWith('2002:') || a.startsWith('64:ff9b:')) return false;
  if (a.startsWith('2001:0:') || a.startsWith('2001:10:') || a.startsWith('2001:20:')) return false; // Teredo, ORCHID
  return true;
}

export function isAllowedAddress(addr: Resolved): boolean {
  if (addr.family === 4) return net.isIPv4(addr.address) && !isPrivateAddress(addr.address);
  if (!net.isIPv6(addr.address)) return false;
  if (isPrivateAddress(addr.address)) return false;
  return isPublicIpv6(addr.address);
}

/** DNS preflight. Fails closed: lookup errors, empty answers and any non-public answer all reject. */
export async function resolvePublic(host: string, resolver: Resolver): Promise<Resolved> {
  let records: Resolved[];
  try {
    records = await resolver(host);
  } catch {
    throw new EgressError('That site could not be looked up.', 'blocked');
  }
  if (!records.length) throw new EgressError('That site could not be looked up.', 'blocked');
  if (!records.every(isAllowedAddress)) throw new EgressError('That site resolves to a private or reserved network.', 'blocked');
  return records[0];
}

// ── Pinned transport ────────────────────────────────────────────────────────

export const defaultResolver: Resolver = async (host) => {
  const rs = await dns.lookup(host, { all: true, verbatim: true });
  return rs.map((r) => ({ address: r.address, family: r.family === 6 ? 6 : 4 }));
};

export const nodeTransport: Transport = (url, address, family, limits) =>
  new Promise((resolve, reject) => {
    const lib = url.protocol === 'https:' ? https : http;
    let settled = false;
    const done = (fn: () => void) => {
      if (!settled) {
        settled = true;
        fn();
      }
    };
    const req = lib.request(
      {
        method: 'GET',
        hostname: url.hostname,
        port: url.port || undefined,
        path: `${url.pathname}${url.search}`,
        servername: url.hostname, // TLS SNI and certificate check use the real name
        headers: {
          host: url.host,
          'user-agent': USER_AGENT,
          accept: 'text/html,application/xhtml+xml;q=0.9',
          'accept-encoding': 'identity', // no decompression of untrusted bodies
        },
        // Pin: connect to the address that was validated. No second DNS lookup happens.
        lookup: (_host, opts, cb) => {
          // Node may ask for one address or a list (all: true). Both return the validated address only.
          if (opts && (opts as { all?: boolean }).all) cb(null, [{ address, family }] as any, family as any);
          else cb(null, address, family);
        },
        timeout: limits.timeoutMs,
      },
      (res) => {
        const headers: Record<string, string | undefined> = {};
        for (const [k, v] of Object.entries(res.headers)) headers[k.toLowerCase()] = Array.isArray(v) ? v[0] : v;
        const status = res.statusCode ?? 0;
        if (status >= 300 && status < 400) {
          res.resume();
          done(() => resolve({ status, headers, body: Buffer.alloc(0), truncated: false }));
          req.destroy();
          return;
        }
        const chunks: Buffer[] = [];
        let size = 0;
        let truncated = false;
        res.on('data', (chunk: Buffer) => {
          size += chunk.length;
          if (size > limits.maxBytes) {
            const room = limits.maxBytes - (size - chunk.length);
            if (room > 0) chunks.push(chunk.subarray(0, room));
            truncated = true;
            req.destroy();
            done(() => resolve({ status, headers, body: Buffer.concat(chunks), truncated }));
            return;
          }
          chunks.push(chunk);
        });
        res.on('end', () => done(() => resolve({ status, headers, body: Buffer.concat(chunks), truncated })));
        res.on('error', (e) => done(() => reject(e)));
      },
    );
    req.on('timeout', () => req.destroy(new Error('timeout')));
    req.on('error', (e) => done(() => reject(e)));
    req.end();
  });

// ── Fetch with per-hop validation ───────────────────────────────────────────

export interface Deps {
  resolver: Resolver;
  transport: Transport;
}
export const defaultDeps: Deps = { resolver: defaultResolver, transport: nodeTransport };

export interface FetchedPage {
  finalUrl: string;
  html: string;
  truncated: boolean;
}

/** Follows redirects manually. Every hop is validated, resolved and pinned again. */
export async function fetchReadable(raw: string, deps: Deps = defaultDeps): Promise<FetchedPage> {
  let current = raw;
  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    const v = validateTarget(current);
    if ('error' in v) throw new EgressError(v.error, 'blocked');
    const pinned = await resolvePublic(v.url.hostname, deps.resolver);
    let res: TransportResult;
    try {
      res = await deps.transport(v.url, pinned.address, pinned.family, { timeoutMs: TIMEOUT_MS, maxBytes: MAX_BYTES });
    } catch {
      throw new EgressError('The site did not respond, or refused the connection.', 'upstream');
    }
    if ([301, 302, 303, 307, 308].includes(res.status)) {
      const loc = res.headers['location'];
      if (!loc) throw new EgressError('The site redirected without a destination.', 'upstream');
      current = new URL(loc, v.url).href; // re-validated at the top of the loop
      continue;
    }
    if (res.status !== 200) throw new EgressError(`The site returned status ${res.status}.`, 'upstream');
    const ct = (res.headers['content-type'] ?? '').toLowerCase();
    if (!/^(text\/html|application\/xhtml\+xml)\b/.test(ct)) {
      throw new EgressError('This page is not HTML, so it can’t be shown in reader view.', 'unsupported');
    }
    return { finalUrl: v.url.href, html: res.body.toString('utf8'), truncated: res.truncated };
  }
  throw new EgressError('The site redirected too many times.', 'upstream');
}

// ── Reader extraction (text only) ───────────────────────────────────────────

export interface ReaderBlock {
  kind: 'heading' | 'paragraph' | 'item' | 'quote';
  text: string;
}
export interface ReaderLink {
  text: string;
  href: string;
}
export interface Reader {
  title: string;
  blocks: ReaderBlock[];
  links: ReaderLink[];
  truncated: boolean;
}

const DROP_TAGS = new Set(['script', 'style', 'noscript', 'template', 'iframe', 'frame', 'frameset', 'object', 'embed', 'svg', 'canvas', 'form', 'input', 'button', 'select', 'textarea', 'nav', 'footer', 'aside', 'video', 'audio', 'head']);
const BLOCK_TAGS: Record<string, ReaderBlock['kind']> = { h1: 'heading', h2: 'heading', h3: 'heading', h4: 'heading', p: 'paragraph', li: 'item', blockquote: 'quote' };
const MAX_BLOCKS = 300;
const MAX_BLOCK_CHARS = 600;
const MAX_LINKS = 60;

const clean = (s: string) => s.replace(/\s+/g, ' ').trim();

function insideDropped(el: HNode): boolean {
  let p: HNode | null = el.parentNode;
  while (p) {
    if (p instanceof HTMLElement && DROP_TAGS.has((p.tagName ?? '').toLowerCase())) return true;
    p = p.parentNode;
  }
  return false;
}

function insideBlock(el: HNode): boolean {
  let p: HNode | null = el.parentNode;
  while (p) {
    if (p instanceof HTMLElement && BLOCK_TAGS[(p.tagName ?? '').toLowerCase()]) return true;
    p = p.parentNode;
  }
  return false;
}

/** Extracts readable text and safe links. Output is plain data; it never contains markup. */
export function extractReadable(html: string, baseUrl: string): Reader {
  const root = parse(html, { blockTextElements: { script: false, style: false, pre: true } });
  const titleEl = root.querySelector('title');
  let title = clean(titleEl?.text ?? '');
  const blocks: ReaderBlock[] = [];
  let truncated = false;

  for (const el of root.querySelectorAll(Object.keys(BLOCK_TAGS).join(','))) {
    if (insideDropped(el) || insideBlock(el)) continue; // nested li/p inside a block is part of that block
    const text = clean(el.text);
    if (!text) continue;
    if (blocks.length >= MAX_BLOCKS) {
      truncated = true;
      break;
    }
    blocks.push({ kind: BLOCK_TAGS[(el.tagName ?? '').toLowerCase()], text: text.slice(0, MAX_BLOCK_CHARS) });
  }
  if (!title) title = blocks.find((b) => b.kind === 'heading')?.text ?? baseUrl;

  const seen = new Set<string>();
  const links: ReaderLink[] = [];
  for (const a of root.querySelectorAll('a[href]')) {
    if (insideDropped(a)) continue;
    let href: URL;
    try {
      href = new URL(a.getAttribute('href') ?? '', baseUrl);
    } catch {
      continue;
    }
    if (href.protocol !== 'http:' && href.protocol !== 'https:') continue; // drops javascript:, data:, mailto:
    const text = clean(a.text).slice(0, 120) || href.hostname;
    const key = href.href;
    if (seen.has(key)) continue;
    seen.add(key);
    if (links.length >= MAX_LINKS) break;
    links.push({ text, href: href.href });
  }
  return { title: title.slice(0, 200), blocks, links, truncated };
}

// ── HTTP handler (shared by the Vite dev server and the Vercel function) ────

export interface HandlerReq {
  url?: string;
  method?: string;
  headers: Record<string, string | string[] | undefined>;
}
export interface HandlerRes {
  statusCode: number;
  setHeader(name: string, value: string): void;
  end(body?: string): void;
}

const header = (req: HandlerReq, name: string) => {
  const v = req.headers[name];
  return Array.isArray(v) ? v[0] : v;
};

export async function handleBrowse(req: HandlerReq, res: HandlerRes, deps: Deps = defaultDeps): Promise<void> {
  const send = (status: number, body: unknown) => {
    res.statusCode = status;
    res.setHeader('content-type', 'application/json; charset=utf-8');
    res.setHeader('cache-control', 'no-store');
    res.setHeader('x-content-type-options', 'nosniff');
    res.end(JSON.stringify(body));
  };
  if ((req.method ?? 'GET') !== 'GET') return send(405, { error: 'Method not allowed.' });

  // Same-origin only: other sites must not use this as an open reader.
  const site = header(req, 'sec-fetch-site');
  if (site && site !== 'same-origin' && site !== 'none') return send(403, { error: 'Forbidden.' });
  const host = header(req, 'host') ?? '';
  const origin = header(req, 'origin');
  if (origin && origin !== `http://${host}` && origin !== `https://${host}`) return send(403, { error: 'Forbidden.' });

  const target = new URL(req.url ?? '/', 'http://local').searchParams.get('url');
  if (!target || target.length > 2048) return send(400, { error: 'A web address is required.' });

  try {
    const page = await fetchReadable(target, deps);
    const reader = extractReadable(page.html, page.finalUrl);
    return send(200, { finalUrl: page.finalUrl, ...reader, truncated: reader.truncated || page.truncated });
  } catch (e) {
    if (e instanceof EgressError) return send(e.code === 'blocked' ? 403 : 422, { error: e.message, code: e.code });
    return send(502, { error: 'The page could not be loaded.', code: 'upstream' });
  }
}
