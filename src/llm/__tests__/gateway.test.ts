// Gateway tests with a fake fetch. Run: npm run test:llm
import { Gateway, createAdapters } from '../gateway';
import { OpenAiCompatibleAdapter } from '../adapters/openaiCompatible';
import { ProviderError, type ModelDefinition, type ModelProfile, type ProviderDefinition } from '../types';

let failures = 0, passes = 0;
const check = (name: string, cond: boolean, extra?: unknown) => {
  if (cond) passes++; else { failures++; console.log('FAIL:', name, extra ?? ''); }
};

const providers: ProviderDefinition[] = [
  { id: 'p1', name: 'Primary', kind: 'openai-compatible', baseUrl: 'https://primary.test/v1', authType: 'bearer', enabled: true, verified: true } as ProviderDefinition,
  { id: 'p2', name: 'Backup', kind: 'openai-compatible', baseUrl: 'https://backup.test/v1', authType: 'bearer', enabled: true, verified: true } as ProviderDefinition,
  { id: 'local', name: 'On-device', kind: 'local', baseUrl: '', authType: 'none', enabled: true, verified: true } as ProviderDefinition,
];
const models: ModelDefinition[] = [
  { id: 'm-primary', providerId: 'p1', remoteModelId: 'a', displayName: 'Primary model' } as ModelDefinition,
  { id: 'm-backup', providerId: 'p2', remoteModelId: 'b', displayName: 'Backup model' } as ModelDefinition,
  { id: 'm-local', providerId: 'local', remoteModelId: '', displayName: 'Local model' } as ModelDefinition,
];
const profile = (over: Partial<ModelProfile> = {}): ModelProfile => ({
  id: 'prof', name: 'Test', modelId: 'm-primary', fallbackModelId: 'm-backup', temperature: 0.2, maxOutputTokens: 64, systemPrompt: 'Be brief.', ...over,
} as ModelProfile);
const msgs = [{ role: 'user' as const, content: 'hi' }];

type Hit = { url: string; auth?: string; body: any };
function fakeFetch(plan: Record<string, () => Response | Promise<Response>>) {
  const hits: Hit[] = [];
  const f = async (input: any, init?: any) => {
    const url = String(input);
    const base = Object.keys(plan).find((k) => url.startsWith(k));
    hits.push({ url, auth: init?.headers?.Authorization ?? init?.headers?.authorization, body: init?.body ? JSON.parse(init.body) : undefined });
    if (!base) return new Response('no route', { status: 404 });
    return plan[base]();
  };
  return { f: f as unknown as typeof fetch, hits };
}
const ok = (text: string) => () => new Response(JSON.stringify({ choices: [{ message: { content: text } }] }), { status: 200, headers: { 'content-type': 'application/json' } });
const status = (code: number, body = '{"error":{"message":"x"}}') => () => new Response(body, { status: code, headers: { 'content-type': 'application/json' } });
const keys: Record<string, string | undefined> = { p1: 'sk-PRIMARY-SECRET-123456', p2: 'sk-BACKUP-SECRET-654321' };

function gw(fetchImpl: typeof fetch, extra: any = {}) {
  const diags: any[] = [];
  const g = new Gateway({
    providers, models, apiKey: (id: string) => keys[id], adapters: createAdapters(fetchImpl), timeoutMs: 500,
    onDiagnostic: (e: any) => diags.push(e), ...extra,
  } as any);
  return { g, diags };
}

async function expectErr(p: Promise<unknown>): Promise<ProviderError | null> {
  try { await p; return null; } catch (e: any) { return e instanceof ProviderError ? e : e; }
}

async function main() {
  // 1. Happy path: primary answers, no fallback, key sent as bearer
  {
    const { f, hits } = fakeFetch({ 'https://primary.test': ok('hello') });
    const { g } = gw(f);
    const r = await g.generate(profile(), msgs);
    check('primary answers', r.text === 'hello' && r.modelId === 'm-primary' && !r.fallbackUsed, r);
    check('system prompt prepended', hits[0]?.body?.messages?.[0]?.role === 'system' && hits[0].body.messages[0].content === 'Be brief.', hits[0]?.body);
    check('bearer key sent to primary only', hits.length === 1 && hits[0].auth === 'Bearer sk-PRIMARY-SECRET-123456', hits);
  }

  // 2. Retryable error (429) falls back to the backup and says why
  {
    const { f, hits } = fakeFetch({ 'https://primary.test': status(429), 'https://backup.test': ok('from backup') });
    const { g, diags } = gw(f);
    const r = await g.generate(profile(), msgs);
    check('fallback answers', r.text === 'from backup' && r.fallbackUsed === true, r);
    check('fallback reason names both models', /Primary model failed \(rate_limited\)/.test(r.fallbackReason ?? ''), r.fallbackReason);
    check('backup called with its own key', hits.some((h) => h.url.startsWith('https://backup.test') && h.auth === 'Bearer sk-BACKUP-SECRET-654321'));
    check('primary key not sent to backup', !hits.some((h) => h.url.startsWith('https://backup.test') && h.auth?.includes('PRIMARY')));
    const dumped = JSON.stringify(diags);
    check('diagnostics contain no keys', !/sk-(PRIMARY|BACKUP)-SECRET/.test(dumped), dumped);
  }

  // 3. Auth error never falls back
  {
    const { f, hits } = fakeFetch({ 'https://primary.test': status(401), 'https://backup.test': ok('nope') });
    const { g } = gw(f);
    const e = await expectErr(g.generate(profile(), msgs));
    check('auth error surfaces', e?.code === 'auth', e);
    check('auth error did not call backup', !hits.some((h) => h.url.startsWith('https://backup')), hits);
  }

  // 4. Bad request never falls back
  {
    const { f, hits } = fakeFetch({ 'https://primary.test': status(400), 'https://backup.test': ok('nope') });
    const { g } = gw(f);
    const e = await expectErr(g.generate(profile(), msgs));
    check('invalid_request surfaces', e?.code === 'invalid_request', e);
    check('bad request did not fall back', !hits.some((h) => h.url.startsWith('https://backup')));
  }

  // 5. No fallback configured: retryable error is thrown, not hidden
  {
    const { f, hits } = fakeFetch({ 'https://primary.test': status(503), 'https://backup.test': ok('x') });
    const { g } = gw(f);
    const e = await expectErr(g.generate(profile({ fallbackModelId: undefined as any }), msgs));
    check('no fallback configured: error thrown', e?.code === 'model_unavailable' || e?.code === 'unknown', e);
    check('no call to backup without fallback', !hits.some((h) => h.url.startsWith('https://backup')));
  }

  // 6. Timeout is classified and falls back
  {
    const slow = () => new Promise<Response>((_, rej) => setTimeout(() => rej(Object.assign(new Error('aborted'), { name: 'AbortError' })), 2000));
    const { f } = fakeFetch({ 'https://primary.test': slow, 'https://backup.test': ok('backup after timeout') });
    const { g } = gw(f, { timeoutMs: 100 });
    const r = await g.generate(profile(), msgs);
    check('timeout falls back', r.text === 'backup after timeout' && r.fallbackUsed, r);
  }

  // 7. Caller cancellation aborts and never falls back
  {
    const hang = (init?: any) => new Promise<Response>((_, rej) => init?.signal?.addEventListener('abort', () => rej(Object.assign(new Error('aborted'), { name: 'AbortError' }))));
    const { f, hits } = fakeFetch({ 'https://primary.test': () => new Promise<Response>((_, rej) => setTimeout(() => rej(Object.assign(new Error('aborted'), { name: 'AbortError' })), 1500)), 'https://backup.test': ok('nope') });
    const { g } = gw(f, { timeoutMs: 5000 });
    const ctrl = new AbortController();
    setTimeout(() => ctrl.abort(), 50);
    const e = await expectErr(g.generate(profile(), msgs, ctrl.signal));
    check('caller abort surfaces as aborted', e?.code === 'aborted', e);
    check('caller abort did not fall back', !hits.some((h) => h.url.startsWith('https://backup')));
  }

  // 8. Missing key: auth error before any network call
  {
    const { f, hits } = fakeFetch({ 'https://primary.test': ok('x') });
    const { g } = gw(f, { apiKey: () => undefined });
    const e = await expectErr(g.generate(profile({ fallbackModelId: undefined as any }), msgs));
    check('missing key -> auth', e?.code === 'auth', e);
    check('missing key -> no request sent', hits.length === 0);
  }

  // 9. Local model with nothing loaded gives a clear not_configured error
  {
    const { f } = fakeFetch({});
    const { g } = gw(f);
    const e = await expectErr(g.generate(profile({ modelId: 'm-local', fallbackModelId: undefined as any }), msgs));
    check('local not loaded -> not_configured', e?.code === 'not_configured', e);
  }

  // 10. Local model answers through the local runtime hook
  {
    const { f } = fakeFetch({});
    const { g } = gw(f, { local: async (_m: any, _o: any, id: string) => ({ text: 'on device ' + id, modelId: id }) });
    const r = await g.generate(profile({ modelId: 'm-local', fallbackModelId: undefined as any }), msgs);
    check('local answers', r.text === 'on device m-local' && r.providerId === 'local', r);
  }

  // 11. Local failure falls back to a remote backup
  {
    const { f, hits } = fakeFetch({ 'https://backup.test': ok('cloud backup') });
    const { g } = gw(f, { local: async () => { throw new ProviderError('unknown', 'local crashed', 'local'); } });
    const r = await g.generate(profile({ modelId: 'm-local', fallbackModelId: 'm-backup' }), msgs);
    check('local failure falls back to remote', r.text === 'cloud backup' && r.fallbackUsed === true, r);
    check('fallback used backup key', hits.some((h) => h.auth === 'Bearer sk-BACKUP-SECRET-654321'));
  }

  // 12. Disabled provider is not_configured
  {
    const { f, hits } = fakeFetch({ 'https://primary.test': ok('x') });
    const { g } = gw(f, { providers: providers.map((p) => (p.id === 'p1' ? { ...p, enabled: false } : p)) });
    const e = await expectErr(g.generate(profile({ fallbackModelId: undefined as any }), msgs));
    check('disabled provider -> not_configured', e?.code === 'not_configured', e);
    check('disabled provider -> no request', hits.length === 0);
  }

  // 13. Redaction: a key echoed in an upstream error body never reaches the thrown message or diagnostics
  {
    const leaky = () => new Response(JSON.stringify({ error: { message: 'Bad key sk-PRIMARY-SECRET-123456 for you' } }), { status: 400, headers: { 'content-type': 'application/json' } });
    const { f } = fakeFetch({ 'https://primary.test': leaky });
    const { g, diags } = gw(f);
    const e = await expectErr(g.generate(profile({ fallbackModelId: undefined as any }), msgs));
    check('thrown message redacted', !!e && !String(e.message).includes('sk-PRIMARY-SECRET'), e?.message);
    check('diagnostics redacted', !JSON.stringify(diags).includes('sk-PRIMARY-SECRET'));
  }

  // 14. testProvider: never echoes the key; reports unset model id
  {
    const { f } = fakeFetch({ 'https://primary.test': ok('pong') });
    const { g } = gw(f);
    const r = await g.testProvider('p1', 'm-primary', 'sk-PRIMARY-SECRET-123456');
    check('testProvider success', r.ok === true, r);
    check('testProvider never echoes key', !JSON.stringify(r).includes('sk-PRIMARY-SECRET'), r);
    const { g: g2 } = gw(f);
    const r2 = await g2.testProvider('p1', 'm-primary', '');
    check('testProvider without key says so', r2.ok === false && /API key/.test(r2.message), r2);
  }

  await browserFetchCheck();
  console.log(`gateway tests: ${passes} passed, ${failures} failed`);
  if (failures) process.exit(1);
}

main().catch((e) => { console.error(e); process.exit(1); });

// Regression: browsers throw "Illegal invocation" when fetch is called with the wrong `this`.
// Node does not check this, so the test replaces fetch with a function that does.
export async function browserFetchCheck() {
  const realFetch = globalThis.fetch;
  const strict = function (this: unknown, input: any, init?: any) {
    if (this !== undefined && this !== globalThis) throw new TypeError("Failed to execute 'fetch' on 'Window': Illegal invocation");
    return realFetch(input, init);
  };
  (globalThis as any).fetch = strict;
  try {
    const { OpenAiCompatibleAdapter } = await import('../adapters/openaiCompatible');
    const a = new OpenAiCompatibleAdapter('x');
    const m = { id: 'm', providerId: 'x', displayName: 'm', remoteModelId: 'r', tasks: [], isLocal: false, enabled: true } as any;
    const e = await a.generate(m, [{ role: 'user', content: 'hi' }], { temperature: 0, maxOutputTokens: 1 }, 'k', 'http://127.0.0.1:9/v1').catch((err: any) => err);
    check('adapter fetch keeps its receiver (no Illegal invocation)', !String(e?.message).includes('Illegal invocation'), e?.message);
  } finally { (globalThis as any).fetch = realFetch; }
}
