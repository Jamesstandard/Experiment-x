// Download manager tests against a real HTTP server with range support.
// Run: npm run test:llm
import http from 'node:http';
import { createHash, randomBytes } from 'node:crypto';
import { mkdtemp, readFile, readdir, rm, stat, writeFile, mkdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import type { FileStore } from '../download/fileStore';
import { DownloadManager, type DownloadRecord, type DownloadSpec } from '../download/manager';
import type { StateStore } from '../download/state';

let failures = 0, passes = 0;
const check = (name: string, cond: boolean, extra?: unknown) => {
  if (cond) passes++;
  else { failures++; console.log('FAIL:', name, extra ?? ''); }
};
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const waitFor = async (pred: () => boolean, ms = 15000) => {
  const t0 = Date.now();
  while (!pred()) { if (Date.now() - t0 > ms) return false; await sleep(20); }
  return true;
};

// ── Node file store with the same shape as the OPFS store ───────────────────
function fsStore(dir: string, quota = 10 * 1024 ** 3): FileStore {
  const p = (n: string) => path.join(dir, n);
  return {
    available: () => true,
    async size(name) { try { return (await stat(p(name))).size; } catch { return null; } },
    async append(name, data) { const { appendFile } = await import('node:fs/promises'); await appendFile(p(name), data); },
    async truncate(name) { await writeFile(p(name), new Uint8Array(0)); },
    async remove(name) { await rm(p(name), { force: true }); },
    async move(from, to) {
      if (await this.size(to) !== null) throw new Error(`A file named ${to} already exists. Nothing was overwritten.`);
      const { rename } = await import('node:fs/promises');
      await rename(p(from), p(to));
    },
    async readRange(name, start, end) {
      const { open } = await import('node:fs/promises');
      const fh = await open(p(name), 'r');
      const buf = Buffer.alloc(end - start);
      await fh.read(buf, 0, end - start, start);
      await fh.close();
      return new Uint8Array(buf);
    },
    async list() { return readdir(dir); },
    async estimate() { const used = (await readdir(dir)).length * 0; return { usage: used, quota }; },
  };
}

function memState(): StateStore<DownloadRecord[]> & { value: DownloadRecord[] | null } {
  const s = { value: null as DownloadRecord[] | null, load() { return s.value; }, save(v: DownloadRecord[]) { s.value = JSON.parse(JSON.stringify(v)); } };
  return s;
}

// ── Test server ──────────────────────────────────────────────────────────────
type ServerOpts = { body: Buffer; ignoreRange?: boolean; chunkBytes?: number; delayMs?: number; etag?: string; contentType?: string };
function startServer(opts: ServerOpts) {
  const requests: { range?: string; ifRange?: string }[] = [];
  const server = http.createServer(async (req, res) => {
    const range = req.headers.range;
    requests.push({ range, ifRange: req.headers['if-range'] as string | undefined });
    const body = opts.body;
    const etag = opts.etag ?? '"v1"';
    let start = 0;
    const m = /bytes=(\d+)-/.exec(range ?? '');
    if (m && !opts.ignoreRange) {
      start = Number(m[1]);
      if (start >= body.length) { res.writeHead(416, { 'content-range': `bytes */${body.length}` }); return res.end(); }
      res.writeHead(206, {
        'content-type': opts.contentType ?? 'application/octet-stream',
        'content-range': `bytes ${start}-${body.length - 1}/${body.length}`,
        'content-length': body.length - start,
        'accept-ranges': 'bytes', etag,
      });
    } else {
      res.writeHead(200, { 'content-type': opts.contentType ?? 'application/octet-stream', 'content-length': body.length, 'accept-ranges': 'bytes', etag });
    }
    const chunk = opts.chunkBytes ?? 64 * 1024;
    for (let off = start; off < body.length; off += chunk) {
      if (opts.delayMs) await sleep(opts.delayMs);
      if (res.destroyed) return;
      res.write(body.subarray(off, Math.min(body.length, off + chunk)));
    }
    res.end();
  });
  return new Promise<{ url: string; requests: typeof requests; close: () => Promise<void> }>((resolve) => {
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address() as { port: number };
      resolve({ url: `http://127.0.0.1:${port}/model.gguf`, requests, close: () => new Promise<void>((r) => { server.closeAllConnections(); server.close(() => r()); }) });
    });
  });
}

function ggufBody(size: number): Buffer {
  const b = randomBytes(size);
  b.write('GGUF', 0, 'ascii');
  b.writeUInt32LE(3, 4);
  return b;
}
const sha = (b: Buffer) => createHash('sha256').update(b).digest('hex');

async function main() {
  const root = await mkdtemp(path.join(tmpdir(), 'dl-test-'));
  const dirFor = async (name: string) => { const d = path.join(root, name); await mkdir(d, { recursive: true }); return d; };

  // 1. Full download with checksum
  {
    const body = ggufBody(3 * 1024 * 1024 + 123);
    const srv = await startServer({ body });
    const dir = await dirFor('t1');
    const mgr = new DownloadManager({ store: fsStore(dir), blockBytes: 256 * 1024, headroomBytes: 0 });
    const spec: DownloadSpec = { id: 'm1', fileName: 'm1.gguf', url: srv.url, sourceLabel: 't', expectedBytes: body.length, sha256: sha(body), origin: 'download' };
    const r = await mgr.enqueue(spec);
    check('enqueue ok', r.ok, r);
    check('ready after full download', await waitFor(() => mgr.get('m1')?.status === 'ready'), mgr.get('m1'));
    const out = await readFile(path.join(dir, 'm1.gguf'));
    check('file bytes identical', out.equals(body));
    check('checksum verified', mgr.get('m1')?.checksum === 'verified', mgr.get('m1'));
    check('no .part left behind', !(await readdir(dir)).some((f) => f.endsWith('.part')));
    await srv.close();
  }

  // 2. Pause mid-way, then resume with a range request from the bytes on disk
  {
    const body = ggufBody(2 * 1024 * 1024);
    const srv = await startServer({ body, chunkBytes: 32 * 1024, delayMs: 5 });
    const dir = await dirFor('t2');
    const mgr = new DownloadManager({ store: fsStore(dir), blockBytes: 128 * 1024, headroomBytes: 0 });
    await mgr.enqueue({ id: 'm2', fileName: 'm2.gguf', url: srv.url, sourceLabel: 't', expectedBytes: body.length, sha256: sha(body), origin: 'download' });
    await waitFor(() => (mgr.get('m2')?.downloadedBytes ?? 0) > 300 * 1024);
    mgr.pause('m2');
    check('paused status', await waitFor(() => mgr.get('m2')?.status === 'paused'), mgr.get('m2'));
    const partSize = (await stat(path.join(dir, 'm2.gguf.part'))).size;
    check('partial file kept on pause', partSize > 0 && partSize < body.length, partSize);
    check('record byte count matches disk', mgr.get('m2')?.downloadedBytes === partSize, { rec: mgr.get('m2')?.downloadedBytes, partSize });
    mgr.resume('m2');
    check('completes after resume', await waitFor(() => mgr.get('m2')?.status === 'ready', 20000), mgr.get('m2'));
    const out = await readFile(path.join(dir, 'm2.gguf'));
    check('resumed file identical', out.equals(body));
    const ranged = srv.requests.find((q) => q.range && q.range.startsWith('bytes='));
    check('resume used a range request', !!ranged, srv.requests);
    check('range starts where the file stopped', ranged?.range === `bytes=${partSize}-` || (srv.requests.some((q) => q.range === `bytes=${partSize}-`)), srv.requests.map((q) => q.range));
    await srv.close();
  }

  // 3. Survives a restart: a new manager reads persisted state and resumes
  {
    const body = ggufBody(2 * 1024 * 1024);
    const srv = await startServer({ body, chunkBytes: 32 * 1024, delayMs: 5 });
    const dir = await dirFor('t3');
    const state = memState();
    const mgrA = new DownloadManager({ store: fsStore(dir), state, blockBytes: 128 * 1024, headroomBytes: 0 });
    await mgrA.enqueue({ id: 'm3', fileName: 'm3.gguf', url: srv.url, sourceLabel: 't', expectedBytes: body.length, sha256: sha(body), origin: 'download' });
    await waitFor(() => (mgrA.get('m3')?.downloadedBytes ?? 0) > 200 * 1024);
    mgrA.pause('m3');
    await waitFor(() => mgrA.get('m3')?.status === 'paused');
    const mgrB = new DownloadManager({ store: fsStore(dir), state, blockBytes: 128 * 1024, headroomBytes: 0 });
    const recovered = mgrB.get('m3');
    check('record recovered after restart', recovered?.status === 'paused', recovered);
    mgrB.resume('m3');
    check('resumes in a new session', await waitFor(() => mgrB.get('m3')?.status === 'ready', 20000), mgrB.get('m3'));
    check('restarted file identical', (await readFile(path.join(dir, 'm3.gguf'))).equals(body));
    await srv.close();
  }

  // 4. Server ignores Range: manager restarts cleanly instead of corrupting the file
  {
    const body = ggufBody(1024 * 1024);
    const srv = await startServer({ body, ignoreRange: true, chunkBytes: 16 * 1024, delayMs: 3 });
    const dir = await dirFor('t4');
    await writeFile(path.join(dir, 'm4.gguf.part'), body.subarray(0, 300_000)); // pretend an earlier partial
    const mgr = new DownloadManager({ store: fsStore(dir), blockBytes: 64 * 1024, headroomBytes: 0 });
    await mgr.enqueue({ id: 'm4', fileName: 'm4.gguf', url: srv.url, sourceLabel: 't', expectedBytes: body.length, sha256: sha(body), origin: 'download' });
    check('no-range server finishes correctly', await waitFor(() => mgr.get('m4')?.status === 'ready', 20000), mgr.get('m4'));
    check('no-range server file identical', (await readFile(path.join(dir, 'm4.gguf'))).equals(body));
    await srv.close();
  }

  // 5. Checksum mismatch fails and removes the partial file
  {
    const body = ggufBody(256 * 1024);
    const srv = await startServer({ body });
    const dir = await dirFor('t5');
    const mgr = new DownloadManager({ store: fsStore(dir), headroomBytes: 0 });
    await mgr.enqueue({ id: 'm5', fileName: 'm5.gguf', url: srv.url, sourceLabel: 't', expectedBytes: body.length, sha256: '0'.repeat(64), origin: 'download' });
    check('checksum mismatch fails', await waitFor(() => mgr.get('m5')?.status === 'failed'), mgr.get('m5'));
    check('mismatch recorded', mgr.get('m5')?.checksum === 'failed');
    check('bad file removed', !(await readdir(dir)).some((f) => f.startsWith('m5')));
    await srv.close();
  }

  // 6. Not a GGUF file (e.g. an HTML error page) is rejected
  {
    const body = Buffer.from('<html>not a model</html>'.padEnd(4096, ' '));
    const srv = await startServer({ body, contentType: 'text/html' });
    const dir = await dirFor('t6');
    const mgr = new DownloadManager({ store: fsStore(dir), headroomBytes: 0 });
    await mgr.enqueue({ id: 'm6', fileName: 'm6.gguf', url: srv.url, sourceLabel: 't', origin: 'download' });
    check('non-GGUF rejected', await waitFor(() => mgr.get('m6')?.status === 'failed'), mgr.get('m6'));
    check('error mentions GGUF signature', /GGUF/.test(mgr.get('m6')?.error ?? ''), mgr.get('m6')?.error);
    await srv.close();
  }

  // 7. Server size differs from the expected size: refused before writing
  {
    const body = ggufBody(200 * 1024);
    const srv = await startServer({ body });
    const dir = await dirFor('t7');
    const mgr = new DownloadManager({ store: fsStore(dir), headroomBytes: 0 });
    await mgr.enqueue({ id: 'm7', fileName: 'm7.gguf', url: srv.url, sourceLabel: 't', expectedBytes: 12345, origin: 'download' });
    check('size mismatch fails', await waitFor(() => mgr.get('m7')?.status === 'failed'), mgr.get('m7'));
    await srv.close();
  }

  // 8. Cancel removes the partial file and the record
  {
    const body = ggufBody(2 * 1024 * 1024);
    const srv = await startServer({ body, chunkBytes: 32 * 1024, delayMs: 5 });
    const dir = await dirFor('t8');
    const mgr = new DownloadManager({ store: fsStore(dir), blockBytes: 64 * 1024, headroomBytes: 0 });
    await mgr.enqueue({ id: 'm8', fileName: 'm8.gguf', url: srv.url, sourceLabel: 't', origin: 'download' });
    await waitFor(() => (mgr.get('m8')?.downloadedBytes ?? 0) > 100 * 1024);
    await mgr.cancel('m8');
    check('record removed on cancel', !mgr.get('m8'));
    check('partial removed on cancel', !(await readdir(dir)).some((f) => f.startsWith('m8')));
    await srv.close();
  }

  // 9. Only one large download runs at a time by default
  {
    const body = ggufBody(512 * 1024);
    const srv = await startServer({ body, chunkBytes: 16 * 1024, delayMs: 5 });
    const dir = await dirFor('t9');
    const mgr = new DownloadManager({ store: fsStore(dir), headroomBytes: 0 });
    await mgr.enqueue({ id: 'a', fileName: 'a.gguf', url: srv.url, sourceLabel: 't', origin: 'download' });
    await mgr.enqueue({ id: 'b', fileName: 'b.gguf', url: srv.url, sourceLabel: 't', origin: 'download' });
    await sleep(50);
    const active = mgr.list().filter((r) => r.status === 'downloading').length;
    check('one active download at a time', active === 1, mgr.list().map((r) => r.status));
    check('second finishes after the first', await waitFor(() => mgr.get('b')?.status === 'ready', 20000), mgr.get('b'));
    await srv.close();
  }

  // 10. Refuses when there is not enough space, and refuses installed names
  {
    const dir = await dirFor('t10');
    const mgr = new DownloadManager({ store: fsStore(dir, 1024 * 1024), headroomBytes: 0 });
    const r = await mgr.enqueue({ id: 'big', fileName: 'big.gguf', url: 'http://127.0.0.1:1/x', sourceLabel: 't', expectedBytes: 5 * 1024 * 1024, origin: 'download' });
    check('insufficient space refused', !r.ok && /Not enough free space/.test(r.error), r);
    await writeFile(path.join(dir, 'exists.gguf'), 'x');
    const r2 = await mgr.enqueue({ id: 'e', fileName: 'exists.gguf', url: 'http://127.0.0.1:1/x', sourceLabel: 't', origin: 'download' });
    check('installed name refused', !r2.ok && /already installed/.test(r2.error), r2);
  }

  // 11. Import a local GGUF file: copied, verified, original untouched
  {
    const body = ggufBody(300 * 1024);
    const dir = await dirFor('t11');
    const mgr = new DownloadManager({ store: fsStore(dir), blockBytes: 64 * 1024, headroomBytes: 0 });
    const file = new File([new Uint8Array(body)], 'local-model.gguf');
    const r = await mgr.importFile(file, 'imp1');
    check('import succeeds', r.ok, r);
    check('imported file identical', (await readFile(path.join(dir, 'local-model.gguf'))).equals(body));
    check('imported record ready', mgr.get('imp1')?.status === 'ready' && mgr.get('imp1')?.origin === 'import');
    const bad = await mgr.importFile(new File([new Uint8Array(Buffer.from("nope nope nope"))], 'bad.gguf'), 'imp2');
    check('import rejects non-GGUF', !bad.ok && !(await readdir(dir)).includes('bad.gguf'), bad);
  }

  console.log(`download manager tests: ${passes} passed, ${failures} failed`);
  await rm(root, { recursive: true, force: true });
  if (failures) process.exit(1);
  process.exit(0);
}

main().catch((e) => { console.error(e); process.exit(1); });
