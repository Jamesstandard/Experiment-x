import { Sha256 } from './sha256';
import { checkGgufHeader } from './gguf';
import type { FileStore } from './fileStore';
import type { StateStore } from './state';

export type DownloadStatus = 'queued' | 'downloading' | 'paused' | 'verifying' | 'ready' | 'failed' | 'cancelled';
export type ChecksumState = 'pending' | 'verified' | 'not-provided' | 'failed';

export interface DownloadSpec {
  id: string;
  fileName: string;
  url: string;
  sourceLabel: string;
  licenseNote?: string;
  expectedBytes?: number;
  sha256?: string;
  origin: 'download' | 'import';
}

export interface DownloadRecord extends DownloadSpec {
  status: DownloadStatus;
  downloadedBytes: number;
  totalBytes?: number;
  etag?: string;
  rateBps: number;
  error?: string;
  checksum: ChecksumState;
  attempts: number;
  updatedAt: number;
}

export interface ManagerOptions {
  store: FileStore;
  state?: StateStore<DownloadRecord[]>;
  fetchImpl?: typeof fetch;
  /** Downloads running at once. Default 1, so large files do not compete. */
  maxConcurrent?: number;
  /** Free space kept back on top of the file size. */
  headroomBytes?: number;
  /** Bytes buffered before each write. Bounds memory use during transfers. */
  blockBytes?: number;
  now?: () => number;
  onChange?: (records: DownloadRecord[]) => void;
}

export const partName = (fileName: string) => `${fileName}.part`;
const MB = 1024 * 1024;

class HttpError extends Error {
  constructor(readonly status: number) {
    super(`The server responded with HTTP ${status}.`);
  }
}

export class DownloadManager {
  private records = new Map<string, DownloadRecord>();
  private running = new Map<string, { ctrl: AbortController; done: Promise<void> }>();
  private readonly store: FileStore;
  private readonly fetchImpl: typeof fetch;
  private readonly maxConcurrent: number;
  private readonly headroom: number;
  private readonly blockBytes: number;
  private readonly now: () => number;
  private listeners = new Set<(r: DownloadRecord[]) => void>();
  private lastSave = 0;

  constructor(private readonly opts: ManagerOptions) {
    this.store = opts.store;
    this.fetchImpl = opts.fetchImpl ?? fetch.bind(globalThis);
    this.maxConcurrent = opts.maxConcurrent ?? 1;
    this.headroom = opts.headroomBytes ?? 256 * MB;
    this.blockBytes = opts.blockBytes ?? 8 * MB;
    this.now = opts.now ?? Date.now;
    if (opts.onChange) this.listeners.add(opts.onChange);
    // Recover after a reload: anything mid-flight becomes paused, never silently restarted.
    for (const r of opts.state?.load() ?? []) {
      const interrupted = r.status === 'downloading' || r.status === 'verifying' || r.status === 'queued';
      this.records.set(r.id, interrupted ? { ...r, status: 'paused', rateBps: 0, error: 'Interrupted when the page closed. Resume to continue.' } : { ...r, rateBps: 0 });
    }
  }

  subscribe(listener: (r: DownloadRecord[]) => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  list(): DownloadRecord[] {
    return [...this.records.values()].sort((a, b) => b.updatedAt - a.updatedAt);
  }

  get(id: string): DownloadRecord | undefined {
    return this.records.get(id);
  }

  private emit(force = false) {
    const snapshot = this.list();
    if (force || this.now() - this.lastSave > 1000) {
      this.opts.state?.save(snapshot);
      this.lastSave = this.now();
    }
    this.listeners.forEach((l) => l(snapshot));
  }

  private update(id: string, patch: Partial<DownloadRecord>, force = false) {
    const r = this.records.get(id);
    if (!r) return;
    this.records.set(id, { ...r, ...patch, updatedAt: this.now() });
    this.emit(force || patch.status !== undefined);
  }

  /** Checks free space before starting. Returns the error text, or null when there is room. */
  private async checkSpace(bytes: number): Promise<string | null> {
    const est = await this.store.estimate();
    if (!est || !est.quota) return null; // Unknown quota: allowed, but the browser may still refuse writes.
    const free = est.quota - est.usage;
    const need = bytes + this.headroom;
    if (free < need) return `Not enough free space: about ${fmt(need)} needed, ${fmt(Math.max(0, free))} free.`;
    return null;
  }

  async enqueue(spec: DownloadSpec): Promise<{ ok: true } | { ok: false; error: string }> {
    if (!this.store.available()) return { ok: false, error: 'This browser cannot store large model files (Origin Private File System is unavailable).' };
    if (this.records.has(spec.id)) return { ok: false, error: 'This model is already in the queue.' };
    if ((await this.store.size(spec.fileName)) !== null) return { ok: false, error: `${spec.fileName} is already installed. Delete it first to download again.` };
    const space = await this.checkSpace(spec.expectedBytes ?? 0);
    if (space) return { ok: false, error: space };
    const have = (await this.store.size(partName(spec.fileName))) ?? 0;
    this.records.set(spec.id, {
      ...spec,
      status: 'queued',
      downloadedBytes: have,
      totalBytes: spec.expectedBytes,
      rateBps: 0,
      checksum: spec.sha256 ? 'pending' : 'not-provided',
      attempts: 0,
      updatedAt: this.now(),
    });
    this.emit(true);
    this.pump();
    return { ok: true };
  }

  private pump() {
    for (const r of this.records.values()) {
      if (this.running.size >= this.maxConcurrent) break;
      if (r.status === 'queued' && !this.running.has(r.id)) this.start(r.id);
    }
  }

  private start(id: string) {
    const ctrl = new AbortController();
    const done = this.run(id, ctrl.signal).catch((err) => this.fail(id, err instanceof Error ? err.message : 'Download failed.')).finally(() => {
      this.running.delete(id);
      this.pump();
    });
    this.running.set(id, { ctrl, done });
    const r = this.records.get(id)!;
    this.update(id, { status: 'downloading', attempts: r.attempts + 1, error: undefined }, true);
  }

  private fail(id: string, error: string, extra: Partial<DownloadRecord> = {}) {
    this.update(id, { status: 'failed', error, rateBps: 0, ...extra }, true);
  }

  private async run(id: string, signal: AbortSignal): Promise<void> {
    const rec = this.records.get(id)!;
    const part = partName(rec.fileName);
    let have = (await this.store.size(part)) ?? 0;
    if (rec.totalBytes && have > rec.totalBytes) {
      await this.store.truncate(part);
      have = 0;
    }
    if (rec.totalBytes && have === rec.totalBytes) return this.verify(id, signal);

    let attempt = 0;
    let res: Response | undefined;
    let start = have;
    let total = rec.totalBytes;
    // Ask for the rest of the file. Restart from zero if the server cannot resume.
    while (attempt < 2) {
      attempt++;
      const headers: Record<string, string> = {};
      if (start > 0) {
        headers.Range = `bytes=${start}-`;
        if (rec.etag) headers['If-Range'] = rec.etag;
      }
      res = await this.fetchImpl(rec.url, { headers, signal, cache: 'no-store' });
      if (res.status === 416 && start > 0) {
        if (rec.totalBytes === start) return this.verify(id, signal);
        await this.store.truncate(part);
        start = 0;
        continue;
      }
      if (res.status === 206 && start > 0) {
        const cr = /bytes (\d+)-(\d+)\/(\d+|\*)/.exec(res.headers.get('content-range') ?? '');
        if (!cr || Number(cr[1]) !== start) {
          await res.body?.cancel();
          await this.store.truncate(part);
          start = 0;
          continue;
        }
        if (cr[3] !== '*') total = Number(cr[3]);
        break;
      }
      if (res.status === 200) {
        if (start > 0) await this.store.truncate(part);
        start = 0;
        const len = Number(res.headers.get('content-length'));
        total = total ?? (Number.isFinite(len) && len > 0 ? len : undefined);
        break;
      }
      if (res.status === 206) break;
      await res.body?.cancel();
      if (res.status === 429 || res.status >= 500) throw new HttpError(res.status);
      throw new HttpError(res.status);
    }
    if (!res || !res.body) throw new Error('The server sent no data.');

    if (rec.expectedBytes && total && total !== rec.expectedBytes) {
      await res.body.cancel();
      throw new Error(`The server file is ${total} bytes, but ${rec.expectedBytes} were expected. The source may have changed.`);
    }
    const etag = res.headers.get('etag') ?? rec.etag;
    this.update(id, { totalBytes: total, etag, downloadedBytes: start }, true);

    const reader = res.body.getReader();
    let buffered: Uint8Array[] = [];
    let bufferedLen = 0;
    let written = start;
    let windowBytes = 0;
    let windowStart = this.now();
    const flush = async () => {
      if (!bufferedLen) return;
      const block = new Uint8Array(bufferedLen);
      let o = 0;
      for (const c of buffered) {
        block.set(c, o);
        o += c.length;
      }
      buffered = [];
      bufferedLen = 0;
      await this.store.append(part, block);
      written += block.length;
    };
    try {
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        if (signal.aborted) break;
        buffered.push(value);
        bufferedLen += value.length;
        windowBytes += value.length;
        if (bufferedLen >= this.blockBytes) await flush();
        const t = this.now();
        if (t - windowStart >= 500) {
          const rate = windowBytes / ((t - windowStart) / 1000);
          this.update(id, { downloadedBytes: written + bufferedLen, rateBps: rate });
          windowBytes = 0;
          windowStart = t;
        } else {
          this.update(id, { downloadedBytes: written + bufferedLen });
        }
      }
    } catch (err) {
      // Pause or cancel while reading. Keep what was received unless cancelled.
      if (signal.reason !== 'cancel') await flush();
      if (signal.aborted && signal.reason === 'pause') {
        this.update(id, { status: 'paused', rateBps: 0, downloadedBytes: written, error: undefined }, true);
        return;
      }
      if (signal.aborted) return;
      throw err;
    }
    if (signal.aborted) {
      if (signal.reason !== 'cancel') await flush();
      if (signal.reason === 'pause') this.update(id, { status: 'paused', rateBps: 0, downloadedBytes: written }, true);
      return;
    }
    await flush();
    const fresh = this.records.get(id)!;
    if (fresh.totalBytes && written < fresh.totalBytes) {
      this.update(id, { status: 'paused', rateBps: 0, downloadedBytes: written, error: 'The connection ended early. Resume to continue.' }, true);
      return;
    }
    return this.verify(id, signal);
  }

  private async verify(id: string, signal: AbortSignal): Promise<void> {
    const rec = this.records.get(id)!;
    const part = partName(rec.fileName);
    this.update(id, { status: 'verifying', rateBps: 0 }, true);
    const size = (await this.store.size(part)) ?? 0;
    if (rec.totalBytes && size !== rec.totalBytes) {
      return this.fail(id, `The file is incomplete (${fmt(size)} of ${fmt(rec.totalBytes)}).`, { downloadedBytes: size });
    }
    const head = await this.store.readRange(part, 0, 8);
    const gguf = checkGgufHeader(head);
    if (!gguf.ok) {
      await this.store.remove(part);
      return this.fail(id, gguf.reason, { downloadedBytes: 0, checksum: rec.sha256 ? 'failed' : rec.checksum });
    }
    let checksum: ChecksumState = rec.sha256 ? 'pending' : 'not-provided';
    if (rec.sha256) {
      const hash = new Sha256();
      const CHUNK = 4 * MB;
      for (let off = 0; off < size; off += CHUNK) {
        if (signal.aborted) return;
        hash.update(await this.store.readRange(part, off, Math.min(size, off + CHUNK)));
      }
      const digest = hash.digestHex();
      if (digest !== rec.sha256.toLowerCase()) {
        await this.store.remove(part);
        return this.fail(id, 'Checksum mismatch. The partial file was removed. Retry to download it again.', { downloadedBytes: 0, checksum: 'failed' });
      }
      checksum = 'verified';
    }
    try {
      await this.store.move(part, rec.fileName);
    } catch (err) {
      return this.fail(id, err instanceof Error ? err.message : 'Could not move the file into the library.', { checksum });
    }
    this.update(id, { status: 'ready', rateBps: 0, downloadedBytes: size, totalBytes: size, checksum, error: undefined }, true);
  }

  /** Pauses an active download and keeps its partial file. */
  pause(id: string): boolean {
    const r = this.records.get(id);
    if (!r) return false;
    const run = this.running.get(id);
    if (run) {
      run.ctrl.abort('pause');
      return true;
    }
    if (r.status === 'queued') this.update(id, { status: 'paused' }, true);
    return true;
  }

  /** Resumes from the bytes already on disk, using an HTTP range request when the server supports it. */
  resume(id: string): boolean {
    const r = this.records.get(id);
    if (!r || !['paused', 'failed'].includes(r.status)) return false;
    this.update(id, { status: 'queued', error: undefined }, true);
    this.pump();
    return true;
  }

  retry(id: string): boolean {
    const r = this.records.get(id);
    if (!r || r.status !== 'failed') return false;
    return this.resume(id);
  }

  /** Stops the download and deletes its partial file. Installed models are not touched. */
  async cancel(id: string): Promise<void> {
    const r = this.records.get(id);
    if (!r) return;
    const run = this.running.get(id);
    if (run) {
      run.ctrl.abort('cancel');
      await run.done;
    }
    await this.store.remove(partName(r.fileName));
    this.records.delete(id);
    this.emit(true);
  }

  /** Removes a finished or failed record from the list. Does not delete the installed file. */
  dismiss(id: string) {
    const r = this.records.get(id);
    if (r && (r.status === 'failed' || r.status === 'cancelled' || r.status === 'ready')) {
      this.records.delete(id);
      this.emit(true);
    }
  }

  /** Deletes an installed model. Callers must confirm with the user first. */
  async deleteInstalled(id: string): Promise<void> {
    const r = this.records.get(id);
    if (!r) return;
    if (this.running.has(id)) await this.cancel(id);
    await this.store.remove(r.fileName);
    await this.store.remove(partName(r.fileName));
    this.records.delete(id);
    this.emit(true);
  }

  /** Copies a local GGUF file into the library. Keeps the original file untouched. */
  async importFile(file: File, id: string): Promise<{ ok: true } | { ok: false; error: string }> {
    if (!this.store.available()) return { ok: false, error: 'This browser cannot store large model files.' };
    if (!/\.gguf$/i.test(file.name)) return { ok: false, error: 'Choose a .gguf model file.' };
    if ((await this.store.size(file.name)) !== null) return { ok: false, error: `${file.name} is already installed.` };
    const space = await this.checkSpace(file.size);
    if (space) return { ok: false, error: space };
    const spec: DownloadSpec = { id, fileName: file.name, url: 'local-file', sourceLabel: 'Imported from this device', expectedBytes: file.size, origin: 'import' };
    this.records.set(id, { ...spec, status: 'verifying', downloadedBytes: 0, totalBytes: file.size, rateBps: 0, checksum: 'not-provided', attempts: 1, updatedAt: this.now() });
    this.emit(true);
    try {
      await this.store.truncate(partName(file.name));
      for (let off = 0; off < file.size; off += this.blockBytes) {
        const block = new Uint8Array(await file.slice(off, Math.min(file.size, off + this.blockBytes)).arrayBuffer());
        await this.store.append(partName(file.name), block);
        this.update(id, { downloadedBytes: off + block.length, status: 'verifying' });
      }
      await this.verify(id, new AbortController().signal);
      const done = this.records.get(id);
      if (done?.status !== 'ready') return { ok: false, error: done?.error ?? 'Import failed.' };
      return { ok: true };
    } catch (err) {
      await this.store.remove(partName(file.name));
      this.fail(id, err instanceof Error ? err.message : 'Import failed.');
      return { ok: false, error: this.records.get(id)?.error ?? 'Import failed.' };
    }
  }
}

export function fmt(bytes: number): string {
  if (bytes >= 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  if (bytes >= 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${bytes} B`;
}
