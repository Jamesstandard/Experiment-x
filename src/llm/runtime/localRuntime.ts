// Wraps wllama (llama.cpp compiled to WebAssembly). One model is loaded at a time.
// The model is read from the OPFS file the download manager verified, so no second download happens.
import { Wllama, LogLevel } from '@wllama/wllama';
import type { ChatMessage, GenerateResult } from '../types';
import { effectiveFlashAttn, validateSettings, type RuntimeSettings } from './memory';
import type { LocalModelEntry } from '../catalog';

export type RuntimeStatus =
  | { state: 'idle' }
  | { state: 'loading'; modelId: string; phase: 'reading' | 'initialising' }
  | { state: 'loaded'; modelId: string; nCtx: number; loadedAt: number }
  | { state: 'error'; message: string };

const WASM_PATH = '/wllama/wllama.wasm';

type Listener = (s: RuntimeStatus) => void;

export class LocalRuntime {
  private wllama: Wllama | null = null;
  private status: RuntimeStatus = { state: 'idle' };
  private listeners = new Set<Listener>();
  private idleTimer: ReturnType<typeof setTimeout> | null = null;
  private busy = false;
  private idleMinutes = 0;

  constructor(private readonly readFile: (fileName: string) => Promise<Blob>) {}

  get current(): RuntimeStatus { return this.status; }

  subscribe(fn: Listener): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  private set(s: RuntimeStatus) {
    this.status = s;
    this.listeners.forEach((l) => l(s));
  }

  /** Loads a verified model file. Replaces any model already loaded. */
  async load(entry: LocalModelEntry, settings: RuntimeSettings): Promise<void> {
    const problems = validateSettings(settings, entry.arch.trainCtx);
    if (problems.length) throw new Error(problems.join(' '));
    if (this.busy) throw new Error('A response is being generated. Wait for it to finish.');
    await this.unload();
    this.idleMinutes = settings.idleUnloadMinutes;
    this.set({ state: 'loading', modelId: entry.id, phase: 'reading' });
    try {
      const blob = await this.readFile(entry.fileName);
      this.set({ state: 'loading', modelId: entry.id, phase: 'initialising' });
      const w = new Wllama({ default: WASM_PATH }, { suppressNativeLog: true, logger: silentLogger(), allowOffline: true });
      await w.loadModel([blob], {
        log_level: LogLevel.ERROR,
        n_ctx: settings.nCtx,
        n_batch: settings.nBatch,
        n_threads: settings.nThreads,
        cache_type_k: settings.kvType,
        cache_type_v: settings.kvType,
        flash_attn: effectiveFlashAttn(settings),
        warmup: false,
      });
      this.wllama = w;
      this.set({ state: 'loaded', modelId: entry.id, nCtx: settings.nCtx, loadedAt: Date.now() });
      this.armIdle();
    } catch (err) {
      await this.unload(false);
      const message = err instanceof Error ? err.message : String(err);
      this.set({ state: 'error', message: `The model could not be loaded: ${message}` });
      throw err;
    }
  }

  /** Frees the WASM heap and the KV cache. */
  async unload(report = true): Promise<void> {
    this.clearIdle();
    const w = this.wllama;
    this.wllama = null;
    if (w) {
      try { await w.exit(); } catch { /* already gone */ }
    }
    if (report && this.status.state !== 'error') this.set({ state: 'idle' });
  }

  private armIdle() {
    this.clearIdle();
    if (this.idleMinutes > 0) {
      this.idleTimer = setTimeout(() => { if (!this.busy) void this.unload(); }, this.idleMinutes * 60_000);
    }
  }

  private clearIdle() {
    if (this.idleTimer) clearTimeout(this.idleTimer);
    this.idleTimer = null;
  }

  /**
   * Gateway hook. Streams a chat reply from the loaded model.
   * `onToken` receives each piece of text as it arrives.
   */
  async generate(
    messages: ChatMessage[],
    options: { temperature: number; maxOutputTokens: number; signal?: AbortSignal; onToken?: (t: string) => void },
    modelId: string,
  ): Promise<{ text: string; modelId: string }> {
    const w = this.wllama;
    if (!w || this.status.state !== 'loaded' || this.status.modelId !== modelId) {
      throw new Error('This on-device model is not loaded. Load it in Models.');
    }
    if (this.busy) throw new Error('Another reply is still being generated.');
    this.busy = true;
    this.clearIdle();
    let text = '';
    try {
      await w.createChatCompletion({
        messages: messages.map((m) => ({ role: m.role, content: m.content })),
        max_tokens: options.maxOutputTokens,
        temperature: options.temperature,
        top_p: 0.9,
        stream: true,
        abortSignal: options.signal,
        onData: (chunk) => {
          const piece = chunk.choices?.[0]?.delta?.content ?? '';
          if (piece) { text += piece; options.onToken?.(piece); }
        },
      });
      if (options.signal?.aborted) throw new Error('aborted');
      return { text, modelId };
    } finally {
      this.busy = false;
      if (this.wllama) this.armIdle();
    }
  }
}

function silentLogger() {
  const noop = () => {};
  return { debug: noop, log: noop, warn: noop, error: noop } as any;
}

export type { GenerateResult };
