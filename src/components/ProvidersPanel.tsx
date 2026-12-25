import React, { useEffect, useState } from 'react';
import { Cpu, KeyRound, Trash2, Plug } from 'lucide-react';
import { PROVIDERS, MODELS } from '../llm/registry';
import { setKey, deleteKey, hasKey, maskKey, subscribeKeys } from '../llm/keyVault';
import { gateway } from '../llm/service';
import { toast } from './common';
import type { ProviderDefinition } from '../llm/types';

/** Re-renders when a key is saved or removed. The value itself is never returned. */
export function useKeyVersion(): number {
  const [v, setV] = useState(0);
  useEffect(() => subscribeKeys(() => setV((n) => n + 1)), []);
  return v;
}

/** Models a provider can serve. A model with no remote ID is not usable until the ID is set. */
export function usableModelsFor(providerId: string) {
  return MODELS.filter((m) => m.enabled && m.providerId === providerId && m.remoteModelId);
}

function ProviderRow({ provider }: { provider: ProviderDefinition }) {
  const keyVersion = useKeyVersion();
  void keyVersion;
  const [draft, setDraft] = useState('');
  const [testing, setTesting] = useState(false);
  const [result, setResult] = useState<{ ok: boolean; message: string } | null>(null);
  const isLocal = provider.kind === 'local';
  const needsKey = provider.authType !== 'none';
  const stored = hasKey(provider.id);
  const models = MODELS.filter((m) => m.enabled && m.providerId === provider.id);
  const testModel = usableModelsFor(provider.id)[0];

  const save = () => {
    if (!draft.trim()) return;
    setKey(provider.id, draft);
    setDraft('');
    setResult(null);
    toast(`Key saved for ${provider.name} for this session only.`);
  };

  const remove = () => {
    deleteKey(provider.id);
    setResult(null);
    toast(`Key removed for ${provider.name}.`);
  };

  const test = async () => {
    if (!testModel) return;
    setTesting(true);
    setResult(null);
    try {
      // A typed but unsaved key is tested directly and not stored.
      const r = await gateway.testProvider(provider.id, testModel.id, draft.trim() || undefined);
      setResult(r);
    } finally {
      setTesting(false);
    }
  };

  return (
    <div style={{ display: 'grid', gap: 8, padding: '12px 0', borderTop: '1px solid var(--border, #e5e5e5)' }}>
      <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
        {isLocal ? <Cpu size={18} /> : <KeyRound size={18} />}
        <div className="grow" style={{ minWidth: 180 }}>
          <div style={{ fontWeight: 600 }}>{provider.name}</div>
          <div className="small muted">
            {models.map((m) => m.displayName).join(', ') || 'No models'}
            {provider.baseUrl ? ` · ${provider.baseUrl}` : ''}
          </div>
        </div>
        <span className="small" style={{ padding: '2px 8px', borderRadius: 999, border: '1px solid currentColor' }}>
          {provider.verified ? 'Verified' : 'Unverified'}
        </span>
        {isLocal && <span className="small">Ready when a model is loaded</span>}
        {needsKey && <span className="small">{stored ? `Key set · ${maskKey(provider.id)}` : 'No key'}</span>}
      </div>

      {provider.notes && <div className="small muted">{provider.notes}</div>}
      {!provider.verified && needsKey && (
        <div className="small muted">Model IDs for this provider are not confirmed yet. Chat is available only after you set one.</div>
      )}

      {needsKey && (
        <form
          onSubmit={(e) => { e.preventDefault(); save(); }}
          style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}
        >
          <label className="small grow" style={{ minWidth: 220 }}>
            API key
            <input
              className="input"
              type="password"
              autoComplete="off"
              spellCheck={false}
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              placeholder={stored ? 'Enter a new key to replace it' : 'Paste your key'}
            />
          </label>
          <button type="submit" className="btn primary" disabled={!draft.trim()}>Save key</button>
          {stored && <button type="button" className="btn danger" onClick={remove}><Trash2 size={16} /> Remove key</button>}
          <button type="button" className="btn" onClick={test} disabled={testing || !testModel || (!stored && !draft.trim())}>
            <Plug size={16} /> {testing ? 'Testing…' : 'Test connection'}
          </button>
        </form>
      )}
      {needsKey && !testModel && <div className="small muted">Set a model ID to enable the connection test.</div>}
      {needsKey && (
        <div className="small muted">
          The key is kept in memory for this browser tab only. It is not saved to disk and is cleared when you reload the page.
        </div>
      )}
      {result && (
        <div role="status" className="small" style={{ color: result.ok ? 'var(--success, inherit)' : 'var(--error)' }}>
          {result.message}
        </div>
      )}
    </div>
  );
}

export function ProvidersPanel() {
  const list = PROVIDERS.filter((p) => p.enabled);
  return (
    <section className="card" style={{ padding: 16, marginTop: 16 }} aria-labelledby="providers-card">
      <h2 id="providers-card" style={{ margin: 0, fontSize: 16 }}>Providers</h2>
      <p className="small muted" style={{ margin: '4px 0 0' }}>
        Add a key to use a cloud model in chat. Keys stay in this browser tab only.
      </p>
      {list.map((p) => <ProviderRow key={p.id} provider={p} />)}
    </section>
  );
}
