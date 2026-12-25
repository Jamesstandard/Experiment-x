import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Cpu, Download, Pause, Play, RotateCcw, Trash2, X, Upload, HardDrive } from 'lucide-react';
import { downloads, store, runtime, gateway, LOCAL_CATALOG } from '../llm/service';
import { fmt, type DownloadRecord } from '../llm/download/manager';
import { DEFAULT_SETTINGS, estimateMemory, effectiveFlashAttn, validateSettings, type KvType, type RuntimeSettings } from '../llm/runtime/memory';
import type { RuntimeStatus } from '../llm/runtime/localRuntime';
import { toast } from '../components/common';
import { ProvidersPanel, useKeyVersion } from '../components/ProvidersPanel';
import { MODELS, findProvider } from '../llm/registry';
import { hasKey } from '../llm/keyVault';
import type { ModelProfile } from '../llm/types';

function useDownloads(): DownloadRecord[] {
  const [list, setList] = useState<DownloadRecord[]>(() => downloads.list());
  useEffect(() => downloads.subscribe(setList), []);
  return list;
}

function useRuntime(): RuntimeStatus {
  const [s, setS] = useState<RuntimeStatus>(() => runtime.current);
  useEffect(() => runtime.subscribe(setS), []);
  return s;
}

const STATUS_LABEL: Record<DownloadRecord['status'], string> = {
  queued: 'Queued', downloading: 'Downloading', paused: 'Paused', verifying: 'Checking SHA-256',
  ready: 'Installed', failed: 'Failed', cancelled: 'Cancelled',
};

function ProgressBar({ value, total }: { value: number; total?: number }) {
  const pct = total ? Math.min(100, (value / total) * 100) : 0;
  return (
    <div role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(pct)}
      style={{ height: 8, borderRadius: 4, background: 'var(--bg-muted)', overflow: 'hidden' }}>
      <div style={{ width: `${pct}%`, height: '100%', background: 'var(--accent)', transition: 'width .3s' }} />
    </div>
  );
}

export function ModelsPage() {
  const list = useDownloads();
  const rt = useRuntime();
  const [settings, setSettings] = useState<RuntimeSettings>(DEFAULT_SETTINGS);
  const [quota, setQuota] = useState<{ usage: number; quota: number } | null>(null);
  const [busy, setBusy] = useState(false);
  const [chat, setChat] = useState<{ role: 'user' | 'assistant'; content: string }[]>([]);
  const [draft, setDraft] = useState('');
  const [chatModelId, setChatModelId] = useState('');
  const keyVersion = useKeyVersion();
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    void store.estimate().then(setQuota);
  }, [list.length]);

  const entry = LOCAL_CATALOG[0];
  const rec = downloads.get(entry.id);
  const installed = rec?.status === 'ready';
  const problems = validateSettings(settings, entry.arch.trainCtx);
  const flash = effectiveFlashAttn(settings);
  const mem = useMemo(() => estimateMemory({ fileBytes: entry.expectedBytes, nCtx: settings.nCtx, kvType: settings.kvType, arch: entry.arch }), [settings.nCtx, settings.kvType, entry]);
  const free = quota ? quota.quota - quota.usage : null;
  const lowSpace = free !== null && free < entry.expectedBytes * 2;

  const startDownload = async () => {
    const r = await downloads.enqueue({
      id: entry.id, fileName: entry.fileName, url: entry.url, sourceLabel: entry.sourceLabel,
      licenseNote: `${entry.license}`, expectedBytes: entry.expectedBytes, sha256: entry.sha256, origin: 'download',
    });
    if (!r.ok) toast(r.error, 'error');
  };

  const onImport = async (file: File | undefined) => {
    if (!file) return;
    const r = await downloads.importFile(file, `import-${Date.now()}`);
    if (!r.ok) toast(r.error, 'error');
    else toast('File imported. It has not been checked against a published SHA-256.');
  };

  const load = async () => {
    setBusy(true);
    try {
      await runtime.load(entry, settings);
      toast('Model loaded.');
    } catch (e) {
      toast(e instanceof Error ? e.message : 'Load failed.', 'error');
    } finally { setBusy(false); }
  };

  // Models that can answer right now: on-device once loaded, cloud models once their key is set.
  const chatOptions = useMemo(() => {
    void keyVersion;
    return MODELS.filter((m) => {
      if (!m.enabled) return false;
      if (m.isLocal) return rt.state === 'loaded';
      const p = findProvider(m.providerId);
      if (!p || !p.enabled || !m.remoteModelId) return false;
      return p.authType === 'none' || hasKey(p.id);
    });
  }, [rt.state, keyVersion]);
  const activeChatId = chatOptions.some((m) => m.id === chatModelId) ? chatModelId : chatOptions[0]?.id ?? '';

  const send = async () => {
    const text = draft.trim();
    if (!text || busy || !activeChatId) return;
    setDraft('');
    const next = [...chat, { role: 'user' as const, content: text }];
    setChat(next);
    setBusy(true);
    try {
      const profile: ModelProfile = { id: 'chat', name: 'Chat', modelId: activeChatId, temperature: 0.7, maxOutputTokens: 256, isDefault: false, createdAt: 0, updatedAt: 0 };
      const res = await gateway.generate(profile, next.map(({ role, content }) => ({ role, content })));
      setChat((c) => [...c, { role: 'assistant', content: res.text }]);
    } catch (e) {
      toast(e instanceof Error ? e.message : 'Generation failed.', 'error');
    } finally { setBusy(false); }
  };

  const set = <K extends keyof RuntimeSettings>(k: K, v: RuntimeSettings[K]) => setSettings((s) => ({ ...s, [k]: v }));

  return (
    <div className="page"><div className="page-inner">
      <div className="page-head">
        <div className="grow">
          <h1>Models</h1>
          <p className="muted small">Download and run models on this device. Downloads resume after pauses and page reloads.</p>
        </div>
      </div>

      <section className="card" style={{ padding: 16, display: 'grid', gap: 12 }} aria-labelledby="model-card">
        <div style={{ display: 'flex', gap: 12, alignItems: 'center' }}>
          <Cpu size={22} />
          <div className="grow">
            <h2 id="model-card" style={{ margin: 0, fontSize: 16 }}>{entry.displayName}</h2>
            <div className="small muted">{entry.sourceLabel} · {fmt(entry.expectedBytes)} · {entry.license}</div>
          </div>
          <span className="small">{rec ? STATUS_LABEL[rec.status] : 'Not downloaded'}</span>
        </div>

        {rec && rec.status !== 'ready' && (
          <div style={{ display: 'grid', gap: 6 }}>
            <ProgressBar value={rec.downloadedBytes} total={rec.totalBytes ?? entry.expectedBytes} />
            <div className="small muted">
              {fmt(rec.downloadedBytes)} of {fmt(rec.totalBytes ?? entry.expectedBytes)}
              {' · '}{Math.round((rec.downloadedBytes / (rec.totalBytes ?? entry.expectedBytes)) * 100)}%
              {rec.status === 'downloading' && rec.rateBps > 0 && ` · ${fmt(rec.rateBps)}/s`}
            </div>
            {rec.error && <div role="alert" className="small" style={{ color: 'var(--error)' }}>{rec.error}</div>}
          </div>
        )}

        {lowSpace && !installed && (
          <div role="alert" className="small" style={{ color: 'var(--error)' }}>
            Storage is low: {free !== null ? fmt(Math.max(0, free)) : 'unknown'} free. The browser may refuse the download.
          </div>
        )}
        {installed && <div className="small muted">Installed and checked against SHA-256 · stored on this device.</div>}

        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          {(!rec || rec.status === 'cancelled') && <button className="btn primary" onClick={startDownload}><Download size={16} /> Download</button>}
          {rec?.status === 'downloading' && <button className="btn" onClick={() => downloads.pause(entry.id)}><Pause size={16} /> Pause</button>}
          {rec?.status === 'paused' && <button className="btn primary" onClick={() => downloads.resume(entry.id)}><Play size={16} /> Resume</button>}
          {rec?.status === 'failed' && <button className="btn" onClick={() => downloads.retry(entry.id)}><RotateCcw size={16} /> Retry</button>}
          {rec && !installed && rec.status !== 'verifying' && <button className="btn danger" onClick={() => downloads.cancel(entry.id)}><X size={16} /> Cancel</button>}
          {installed && <button className="btn danger" onClick={() => downloads.deleteInstalled(entry.id)}><Trash2 size={16} /> Delete file</button>}
          <button className="btn" onClick={() => fileRef.current?.click()}><Upload size={16} /> Import GGUF file</button>
          <input ref={fileRef} type="file" accept=".gguf" hidden onChange={(e) => { void onImport(e.target.files?.[0]); e.target.value = ''; }} />
        </div>
        <div className="small muted"><HardDrive size={12} /> Storage: {quota ? `${fmt(quota.usage)} used of ${fmt(quota.quota)}` : 'not available in this browser'}</div>
      </section>

      <section className="card" style={{ padding: 16, marginTop: 16, display: 'grid', gap: 12 }} aria-labelledby="mem-card">
        <h2 id="mem-card" style={{ margin: 0, fontSize: 16 }}>Memory and runtime</h2>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(180px,1fr))', gap: 12 }}>
          <label className="small">Context length
            <select className="input" value={settings.nCtx} onChange={(e) => set('nCtx', Number(e.target.value))}>
              {[1024, 2048, 4096].map((n) => <option key={n} value={n}>{n} tokens</option>)}
            </select>
          </label>
          <label className="small">Batch size
            <select className="input" value={settings.nBatch} onChange={(e) => set('nBatch', Number(e.target.value))}>
              {[128, 256, 512].map((n) => <option key={n} value={n}>{n}</option>)}
            </select>
          </label>
          <label className="small">Threads
            <input className="input" type="number" min={1} max={16} value={settings.nThreads} onChange={(e) => set('nThreads', Number(e.target.value))} />
          </label>
          <label className="small">KV cache precision
            <select className="input" value={settings.kvType} onChange={(e) => set('kvType', e.target.value as KvType)}>
              <option value="f16">16-bit (default)</option>
              <option value="q8_0">8-bit (half the cache)</option>
              <option value="q4_0">4-bit (smallest, lower quality)</option>
            </select>
          </label>
          <label className="small">Idle unload (minutes, 0 = never)
            <input className="input" type="number" min={0} value={settings.idleUnloadMinutes} onChange={(e) => set('idleUnloadMinutes', Number(e.target.value))} />
          </label>
          <label className="small" title="Required for quantized cache. Turned on automatically.">
            <input type="checkbox" checked={flash} disabled={settings.kvType !== 'f16'} onChange={(e) => set('flashAttn', e.target.checked)} /> Flash attention
          </label>
        </div>
        <div className="small" aria-live="polite">
          <strong>Estimated memory before load: {fmt(mem.totalBytes)}</strong>
          <span className="muted"> — weights {fmt(mem.weightsBytes)} + KV cache {fmt(mem.kvBytes)} + compute allowance {fmt(mem.computeBytes)}. An estimate, not a guarantee.</span>
        </div>
        {problems.map((p) => <div key={p} className="small" role="alert" style={{ color: 'var(--error)' }}>{p}</div>)}

        <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
          <span className="small">
            {rt.state === 'loaded' ? `Loaded · context ${rt.nCtx}` : rt.state === 'loading' ? `Loading (${rt.phase})…` : rt.state === 'error' ? rt.message : 'Not loaded'}
          </span>
          {rt.state === 'loaded'
            ? <button className="btn" onClick={() => runtime.unload()}>Unload</button>
            : <button className="btn primary" disabled={!installed || problems.length > 0 || busy || rt.state === 'loading'} onClick={load}>Load model</button>}
        </div>
      </section>

      <ProvidersPanel />

      {chatOptions.length > 0 && (
        <section className="card" style={{ padding: 16, marginTop: 16, display: 'grid', gap: 10 }} aria-labelledby="test-card">
          <h2 id="test-card" style={{ margin: 0, fontSize: 16 }}>Try it</h2>
          <label className="small">Model
            <select className="input" value={activeChatId} onChange={(e) => setChatModelId(e.target.value)}>
              {chatOptions.map((m) => <option key={m.id} value={m.id}>{m.displayName}{m.isLocal ? ' (on device)' : ''}</option>)}
            </select>
          </label>
          <div style={{ display: 'grid', gap: 8, maxHeight: 320, overflow: 'auto' }} aria-live="polite">
            {chat.map((m, i) => <div key={i} className="small"><strong>{m.role === 'user' ? 'You' : 'Model'}:</strong> {m.content}</div>)}
            {busy && <div className="small muted">Generating…</div>}
          </div>
          <form onSubmit={(e) => { e.preventDefault(); void send(); }} style={{ display: 'flex', gap: 8 }}>
            <input className="input grow" aria-label="Message" value={draft} onChange={(e) => setDraft(e.target.value)} placeholder="Ask a model" />
            <button className="btn primary" disabled={busy || !draft.trim() || !activeChatId}>Send</button>
          </form>
        </section>
      )}
    </div></div>
  );
}
