// OPFS operations run in a worker because only workers can use any.
// Sync handles append in place. The main-thread createWritable path copies the whole file
// on every write, which fails with a quota error for model-sized files.

type Req =
  | { id: number; op: 'size'; name: string }
  | { id: number; op: 'append'; name: string; data: Uint8Array }
  | { id: number; op: 'truncate'; name: string }
  | { id: number; op: 'remove'; name: string }
  | { id: number; op: 'move'; from: string; to: string }
  | { id: number; op: 'readRange'; name: string; start: number; end: number }
  | { id: number; op: 'list' };

async function dir(): Promise<FileSystemDirectoryHandle> {
  const root = await navigator.storage.getDirectory();
  return root.getDirectoryHandle('astra-models', { create: true });
}

const notFound = (e: unknown) => e instanceof DOMException && e.name === 'NotFoundError';

async function withSync<T>(name: string, create: boolean, fn: (h: any) => T): Promise<T | null> {
  const d = await dir();
  let fh: FileSystemFileHandle;
  try {
    fh = await d.getFileHandle(name, { create });
  } catch (e) {
    if (notFound(e)) return null;
    throw e;
  }
  const h = await (fh as any).createSyncAccessHandle();
  try {
    return fn(h);
  } finally {
    h.flush();
    h.close();
  }
}

async function run(req: Req): Promise<unknown> {
  switch (req.op) {
    case 'size': {
      const r = await withSync(req.name, false, (h) => h.getSize());
      return r;
    }
    case 'append':
      await withSync(req.name, true, (h) => {
        // write() can accept fewer bytes than given without throwing. Keep writing the rest,
        // and fail if the browser stops accepting data, so a short file is never reported as done.
        const base = h.getSize();
        let off = 0;
        while (off < req.data.length) {
          const n = h.write(req.data.subarray(off), { at: base + off });
          if (!(n > 0)) throw new Error(`The browser stopped accepting data after ${base + off} bytes. Storage may be full.`);
          off += n;
        }
        const now = h.getSize();
        if (now !== base + req.data.length) throw new Error(`The write was incomplete (${now} of ${base + req.data.length} bytes). Storage may be full.`);
      });
      return null;
    case 'truncate':
      await withSync(req.name, true, (h) => h.truncate(0));
      return null;
    case 'remove': {
      const d = await dir();
      try { await d.removeEntry(req.name); } catch (e) { if (!notFound(e)) throw e; }
      return null;
    }
    case 'move': {
      const d = await dir();
      let fh: any;
      try { fh = await d.getFileHandle(req.from); } catch (e) { if (notFound(e)) throw new Error(`${req.from} is missing.`); throw e; }
      if (typeof fh.move !== 'function') throw new Error('This browser cannot rename model files. Update the browser.');
      await fh.move(req.to);
      return null;
    }
    case 'readRange': {
      const out = await withSync(req.name, false, (h) => {
        const buf = new Uint8Array(req.end - req.start);
        const n = h.read(buf, { at: req.start });
        return n === buf.length ? buf : buf.subarray(0, n);
      });
      if (out === null) throw new Error(`${req.name} is missing.`);
      return out;
    }
    case 'list': {
      const d = await dir();
      const names: string[] = [];
      for await (const [name, entry] of (d as any).entries()) if (entry.kind === 'file') names.push(name);
      return names;
    }
  }
}

self.onmessage = async (ev: MessageEvent<Req>) => {
  const req = ev.data;
  try {
    const result = await run(req);
    const transfer = result instanceof Uint8Array ? [result.buffer as ArrayBuffer] : [];
    (self as any).postMessage({ id: req.id, ok: true, result }, transfer);
  } catch (e) {
    (self as any).postMessage({ id: req.id, ok: false, error: e instanceof Error ? `${e.name}: ${e.message}` : String(e) });
  }
};
