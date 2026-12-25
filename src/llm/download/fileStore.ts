// Storage boundary for model files. The browser implementation uses the Origin
// Private File System (OPFS). Tests use a Node fs implementation with the same shape.

export interface FileStore {
  available(): boolean;
  /** Size in bytes, or null if the file does not exist. */
  size(name: string): Promise<number | null>;
  append(name: string, data: Uint8Array): Promise<void>;
  /** Creates the file, or empties it if it exists. */
  truncate(name: string): Promise<void>;
  remove(name: string): Promise<void>;
  /** Atomic rename where supported. Refuses to overwrite an existing target. */
  move(from: string, to: string): Promise<void>;
  /** Reads bytes [start, end). */
  readRange(name: string, start: number, end: number): Promise<Uint8Array>;
  list(): Promise<string[]>;
  estimate(): Promise<{ usage: number; quota: number } | null>;
}

/** Browser store. File operations run in a worker (see opfs.worker.ts). */
export class OpfsStore implements FileStore {
  private worker?: Worker;
  private nextId = 1;
  private pending = new Map<number, { resolve: (v: any) => void; reject: (e: Error) => void }>();

  available(): boolean {
    return typeof navigator !== 'undefined' && !!navigator.storage && typeof navigator.storage.getDirectory === 'function' && typeof Worker !== 'undefined';
  }

  private rpc<T>(msg: Record<string, unknown> & { op: string }, transfer: Transferable[] = []): Promise<T> {
    if (!this.worker) {
      this.worker = new Worker(new URL('./opfs.worker.ts', import.meta.url), { type: 'module' });
      this.worker.onmessage = (ev: MessageEvent) => {
        const { id, ok, result, error } = ev.data;
        const p = this.pending.get(id);
        if (!p) return;
        this.pending.delete(id);
        if (ok) p.resolve(result); else p.reject(new Error(error));
      };
    }
    const id = this.nextId++;
    return new Promise<T>((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.worker!.postMessage({ id, ...msg }, transfer);
    });
  }

  async size(name: string): Promise<number | null> {
    return this.rpc<number | null>({ op: 'size', name });
  }

  async append(name: string, data: Uint8Array): Promise<void> {
    // Copy first: the caller may reuse its buffer after this returns.
    const copy = new Uint8Array(data);
    await this.rpc<null>({ op: 'append', name, data: copy }, [copy.buffer]);
  }

  async truncate(name: string): Promise<void> {
    await this.rpc<null>({ op: 'truncate', name });
  }

  async remove(name: string): Promise<void> {
    await this.rpc<null>({ op: 'remove', name });
  }

  async move(from: string, to: string): Promise<void> {
    if (await this.size(to) !== null) throw new Error(`A file named ${to} already exists. Nothing was overwritten.`);
    await this.rpc<null>({ op: 'move', from, to });
  }

  async readRange(name: string, start: number, end: number): Promise<Uint8Array> {
    return this.rpc<Uint8Array>({ op: 'readRange', name, start, end });
  }

  /** Returns the stored file as a Blob for the on-device runtime. No copy is made. */
  async getBlob(name: string): Promise<Blob> {
    const d = await (await navigator.storage.getDirectory()).getDirectoryHandle('astra-models', { create: true });
    try {
      const fh = await d.getFileHandle(name);
      return fh.getFile();
    } catch {
      throw new Error(`${name} is not installed.`);
    }
  }

  async list(): Promise<string[]> {
    return this.rpc<string[]>({ op: 'list' });
  }

  async estimate(): Promise<{ usage: number; quota: number } | null> {
    if (!navigator.storage?.estimate) return null;
    const e = await navigator.storage.estimate();
    return { usage: e.usage ?? 0, quota: e.quota ?? 0 };
  }
}
