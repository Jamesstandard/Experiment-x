// Egress regression tests (spec §10.2–10.5). Run: npm run test:browser
// Real loopback sockets are used for the pinning and handler tests.
import http from 'node:http';
import { AddressInfo } from 'node:net';
import {
  validateTarget, resolvePublic, fetchReadable, extractReadable, nodeTransport, handleBrowse, EgressError,
  Resolver, Transport, Deps,
} from './egress';

let failures = 0;
let passes = 0;
const check = (name: string, cond: boolean, extra?: unknown) => {
  if (cond) passes++;
  else {
    failures++;
    console.log('FAIL:', name, extra === undefined ? '' : JSON.stringify(extra));
  }
};
const pub = (address: string) => ({ address, family: (address.includes(':') ? 6 : 4) as 4 | 6 });

async function expectReject(p: Promise<unknown>): Promise<string | null> {
  try {
    await p;
    return null;
  } catch (e) {
    return e instanceof Error ? e.message : String(e);
  }
}

async function main() {
  // ── Target validation ──
  for (const bad of [
    'file:///etc/passwd', 'javascript:alert(1)', 'ftp://example.com/', 'https://user:pw@example.com/',
    'http://127.0.0.1/', 'http://8.8.8.8/', 'http://[2606:4700::1111]/', 'http://localhost/', 'http://printer.local/',
    'http://metadata.internal/', 'http://intranet/', 'http://example.com:8080/', 'http://0x7f.1/', 'http://[::1]/',
  ]) {
    check(`target rejected: ${bad}`, 'error' in validateTarget(bad), validateTarget(bad));
  }
  check('target accepted: https://example.com/', 'url' in validateTarget('https://example.com/'));
  check('target accepted: standard port 443', 'url' in validateTarget('https://example.com:443/a'));

  // ── DNS preflight fails closed ──
  const throwing: Resolver = async () => { throw new Error('ENOTFOUND'); };
  check('lookup error rejects', (await expectReject(resolvePublic('example.com', throwing)))?.includes('could not be looked up') === true);
  check('empty answer rejects', (await expectReject(resolvePublic('example.com', async () => [])))?.includes('could not be looked up') === true);
  check('private answer rejects', (await expectReject(resolvePublic('example.com', async () => [pub('10.0.0.5')])))?.includes('private') === true);
  check('mixed public+private answer rejects', (await expectReject(resolvePublic('example.com', async () => [pub('8.8.8.8'), pub('192.168.1.1')])))?.includes('private') === true);
  check('metadata answer rejects', (await expectReject(resolvePublic('example.com', async () => [pub('169.254.169.254')]))) !== null);
  check('public answer accepted', (await resolvePublic('example.com', async () => [pub('93.184.216.34')])).address === '93.184.216.34');

  // IPv6 global-unicast restrictions and IPv4-mapped forms
  for (const v6 of ['fe80::1', 'fc00::1', '::1', '::ffff:10.0.0.1', '::ffff:127.0.0.1', '2001:db8::1', '2002:0a00:0001::1', '64:ff9b::0a00:0001']) {
    check(`ipv6 rejected: ${v6}`, (await expectReject(resolvePublic('example.com', async () => [pub(v6)]))) !== null);
  }
  check('ipv6 public accepted', (await resolvePublic('example.com', async () => [pub('2606:4700:10::6814:179a')])).address.startsWith('2606'));

  // ── Redirects are re-validated; the pinned address is what gets connected ──
  const calls: { host: string; address: string }[] = [];
  const fakeTransport = (routes: Record<string, { status: number; headers?: Record<string, string>; body?: string; type?: string }>): Transport =>
    async (url, address) => {
      calls.push({ host: url.hostname, address });
      const r = routes[url.href];
      if (!r) return { status: 404, headers: {}, body: Buffer.alloc(0), truncated: false };
      return { status: r.status, headers: { 'content-type': r.type ?? 'text/html; charset=utf-8', ...(r.headers ?? {}) }, body: Buffer.from(r.body ?? ''), truncated: false };
    };
  const dnsMap: Record<string, string> = { 'news.test.example': '93.184.216.34', 'other.example': '93.184.216.35' };
  const resolver: Resolver = async (h) => (dnsMap[h] ? [pub(dnsMap[h])] : []);

  // Redirect from public host to a private literal host name: second hop resolves private → blocked
  const dnsWithPrivate: Resolver = async (h) => (h === 'hop2.example' ? [pub('10.1.2.3')] : resolver(h));
  const redirectDeps: Deps = {
    resolver: dnsWithPrivate,
    transport: fakeTransport({
      'https://news.test.example/': { status: 302, headers: { location: 'https://hop2.example/admin' } },
    }),
  };
  const err1 = await expectReject(fetchReadable('https://news.test.example/', redirectDeps));
  check('redirect to a private-resolving host is blocked', err1?.includes('private') === true, err1);
  check('private hop was never connected', !calls.some((c) => c.address === '10.1.2.3'), calls);

  // Redirect to a local name is blocked before DNS
  const err2 = await expectReject(fetchReadable('https://news.test.example/', {
    resolver,
    transport: fakeTransport({ 'https://news.test.example/': { status: 301, headers: { location: 'http://localhost/' } } }),
  }));
  check('redirect to localhost blocked', err2 !== null && err2.includes('local'), err2);

  // Pinning: the connection goes to the validated IP
  calls.length = 0;
  const ok = await fetchReadable('https://news.test.example/a', {
    resolver,
    transport: fakeTransport({
      'https://news.test.example/a': { status: 302, headers: { location: '/b' } },
      'https://news.test.example/b': { status: 200, body: '<h1>Hi</h1>' },
    }),
  });
  check('redirect followed to same-host path', ok.finalUrl === 'https://news.test.example/b', ok);
  check('every hop connected to the validated IP', calls.every((c) => c.address === '93.184.216.34'), calls);

  // Redirect loop
  const loopErr = await expectReject(fetchReadable('https://news.test.example/loop', {
    resolver,
    transport: fakeTransport({ 'https://news.test.example/loop': { status: 302, headers: { location: '/loop' } } }),
  }));
  check('redirect loop stops', loopErr?.includes('too many') === true, loopErr);

  // Content type gate
  const notHtml = await expectReject(fetchReadable('https://news.test.example/file', {
    resolver,
    transport: fakeTransport({ 'https://news.test.example/file': { status: 200, type: 'application/octet-stream', body: 'x' } }),
  }));
  check('non-HTML content refused', notHtml?.includes('not HTML') === true, notHtml);

  // Transport failure fails closed
  const down = await expectReject(fetchReadable('https://news.test.example/', {
    resolver,
    transport: async () => { throw new Error('ECONNRESET'); },
  }));
  check('transport error becomes a neutral upstream error', down?.includes('did not respond') === true, down);

  // ── Reader extraction: text only, no active content ──
  const reader = extractReadable(`<!doctype html><html><head><title>Solar &amp; wind</title><script>alert(1)</script><style>p{}</style></head>
    <body><nav><a href="/menu">Menu</a></nav><h1>Headline</h1>
    <p>Sun <b>rises</b> &amp; sets.</p>
    <ul><li>One <a href="https://example.com/x">link</a></li></ul>
    <form action="/steal"><input name="pw"><button>Go</button></form>
    <iframe src="http://127.0.0.1/"></iframe>
    <a href="javascript:alert(2)">bad</a><a href="data:text/html,hi">bad2</a><a href="/rel">rel</a>
    <p onclick="alert(3)">clicky</p></body></html>`, 'https://news.test.example/');
  const flat = JSON.stringify(reader);
  check('title decoded', reader.title === 'Solar & wind', reader.title);
  check('scripts not in output', !flat.includes('alert(1)') && !flat.includes('alert(3)'));
  check('form controls not in output', !flat.includes('steal') && !flat.includes('pw'));
  check('frames not in output', !flat.includes('127.0.0.1'));
  check('paragraph text kept, entities decoded', reader.blocks.some((b) => b.text === 'Sun rises & sets.'), reader.blocks);
  check('list item kept as item', reader.blocks.some((b) => b.kind === 'item' && b.text.startsWith('One')));
  check('javascript: and data: links dropped', !reader.links.some((l) => /^(javascript|data):/.test(l.href)), reader.links);
  check('relative links resolved', reader.links.some((l) => l.href === 'https://news.test.example/rel'), reader.links);
  check('nav links dropped', !reader.links.some((l) => l.text === 'Menu'));

  // ── Real loopback socket: pinning ignores DNS for the hostname ──
  const server = http.createServer((req, res) => {
    res.writeHead(200, { 'content-type': 'text/html' });
    res.end(`<h1>Served to ${req.headers.host}</h1>`);
  });
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', () => r()));
  const port = (server.address() as AddressInfo).port;
  // The name "pinned.example" does not resolve. Connecting via the pinned loopback address still works,
  // which proves the transport uses the validated address and performs no second lookup.
  const pinnedUrl = new URL(`http://pinned.example:${port}/`);
  const real = await nodeTransport(pinnedUrl, '127.0.0.1', 4, { timeoutMs: 3000, maxBytes: 100000 });
  check('pinned connection reaches the validated address', real.status === 200 && real.body.toString().includes('pinned.example'), real.status);
  // Body limit: a large response is cut off
  server.removeAllListeners('request');
  server.on('request', (_req, res) => {
    res.writeHead(200, { 'content-type': 'text/html' });
    res.end('x'.repeat(50000));
  });
  const big = await nodeTransport(pinnedUrl, '127.0.0.1', 4, { timeoutMs: 3000, maxBytes: 1000 });
  check('oversized body is truncated at the limit', big.truncated === true && big.body.length === 1000, { t: big.truncated, n: big.body.length });
  await new Promise<void>((r) => server.close(() => r()));

  // ── HTTP handler: same-origin only, validated input ──
  const resOf = () => {
    const out = { statusCode: 0, headers: {} as Record<string, string>, body: '' };
    return {
      out,
      res: {
        get statusCode() { return out.statusCode; },
        set statusCode(v: number) { out.statusCode = v; },
        setHeader(n: string, v: string) { out.headers[n] = v; },
        end(b?: string) { out.body = b ?? ''; },
      },
    };
  };
  const hostHdr = { host: 'astra.example' };
  let r = resOf();
  await handleBrowse({ url: '/?url=https%3A%2F%2Fnews.test.example%2F', method: 'POST', headers: hostHdr }, r.res, { resolver, transport: fakeTransport({}) });
  check('POST rejected', r.out.statusCode === 405, r.out.statusCode);
  r = resOf();
  await handleBrowse({ url: '/?url=https%3A%2F%2Fnews.test.example%2F', headers: { ...hostHdr, 'sec-fetch-site': 'cross-site' } }, r.res, { resolver, transport: fakeTransport({}) });
  check('cross-site use rejected', r.out.statusCode === 403, r.out.statusCode);
  r = resOf();
  await handleBrowse({ url: '/?url=https%3A%2F%2Fnews.test.example%2F', headers: { ...hostHdr, origin: 'https://evil.example' } }, r.res, { resolver, transport: fakeTransport({}) });
  check('foreign Origin rejected', r.out.statusCode === 403, r.out.statusCode);
  r = resOf();
  await handleBrowse({ url: '/', headers: { ...hostHdr, 'sec-fetch-site': 'same-origin' } }, r.res, { resolver, transport: fakeTransport({}) });
  check('missing url is 400', r.out.statusCode === 400, r.out.statusCode);
  r = resOf();
  await handleBrowse({ url: '/?url=http%3A%2F%2F127.0.0.1%2F', headers: { ...hostHdr, 'sec-fetch-site': 'same-origin' } }, r.res, { resolver, transport: fakeTransport({}) });
  check('loopback target is 403 blocked', r.out.statusCode === 403 && r.out.body.includes('blocked') === true, { s: r.out.statusCode, b: r.out.body });
  r = resOf();
  await handleBrowse({ url: '/?url=https%3A%2F%2Fnews.test.example%2F', headers: { ...hostHdr, 'sec-fetch-site': 'same-origin' } }, r.res, {
    resolver,
    transport: fakeTransport({ 'https://news.test.example/': { status: 200, body: '<title>T</title><p>Body text</p>' } }),
  });
  const parsed = JSON.parse(r.out.body);
  check('valid request returns reader JSON', r.out.statusCode === 200 && parsed.blocks?.[0]?.text === 'Body text', r.out);
  check('reader response is no-store and nosniff', r.out.headers['cache-control'] === 'no-store' && r.out.headers['x-content-type-options'] === 'nosniff', r.out.headers);
  r = resOf();
  await handleBrowse({ url: '/?url=https%3A%2F%2Fnews.test.example%2F', headers: { ...hostHdr, 'sec-fetch-site': 'same-origin' } }, r.res, {
    resolver, transport: async () => { throw new Error('boom: internal details'); },
  });
  check('internal errors do not leak details', r.out.statusCode === 422 && !r.out.body.includes('boom'), r.out);

  console.log(`egress tests: ${passes} passed, ${failures} failed`);
  if (failures) throw new Error(`${failures} egress test(s) failed`);
}

main().then(() => process.exit(0), (e) => { console.error(e); process.exit(1); });
