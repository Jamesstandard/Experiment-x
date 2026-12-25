import { PROVIDERS, MODELS, findModel, findProvider } from './registry';
import { getKey } from './keyVault';
import { OpenAiCompatibleAdapter } from './adapters/openaiCompatible';
import { GeminiAdapter } from './adapters/gemini';
import { ProviderError, type ChatMessage, type ChatProviderAdapter, type GenerateResult, type ModelDefinition, type ModelProfile, type ProviderDefinition, type ProviderErrorCode } from './types';
import { redact } from './errors';

/** Errors that justify trying the profile's configured fallback. Auth, bad-request and abort errors never do. */
const FALLBACKABLE: ProviderErrorCode[] = ['rate_limited', 'quota', 'timeout', 'network', 'model_unavailable', 'unknown'];

export interface GatewayDeps {
  providers: ProviderDefinition[];
  models: ModelDefinition[];
  apiKey: (providerId: string) => string | undefined;
  adapters: Record<string, ChatProviderAdapter>;
  /** Generates with the on-device model. Set by the local runtime when a model is loaded. */
  local?: (messages: ChatMessage[], options: { temperature: number; maxOutputTokens: number; signal?: AbortSignal }, modelId: string) => Promise<{ text: string; modelId: string }>;
  timeoutMs?: number;
  /** Receives redacted diagnostics. Never receives keys or message bodies. */
  onDiagnostic?: (event: { at: number; kind: string; detail: string }) => void;
}

export function createAdapters(fetchImpl: typeof fetch = fetch.bind(globalThis)): Record<string, ChatProviderAdapter> {
  const openai = new OpenAiCompatibleAdapter('openai-compatible', fetchImpl);
  const gemini = new GeminiAdapter('gemini', fetchImpl);
  return { 'openai-compatible': openai, gemini };
}

export function createGateway(overrides: Partial<GatewayDeps> = {}, fetchImpl: typeof fetch = fetch.bind(globalThis)): Gateway {
  const deps: GatewayDeps = {
    providers: PROVIDERS,
    models: MODELS,
    apiKey: getKey,
    adapters: createAdapters(fetchImpl),
    timeoutMs: 60_000,
    ...overrides,
  };
  return new Gateway(deps);
}

export class Gateway {
  constructor(private readonly deps: GatewayDeps) {}

  private diag(kind: string, detail: string) {
    this.deps.onDiagnostic?.({ at: Date.now(), kind, detail: redact(detail).slice(0, 300) });
  }

  private resolve(modelId: string) {
    const model = this.deps.models.find((m) => m.id === modelId);
    if (!model) throw new ProviderError('not_configured', 'The selected model is not in the registry.', 'none');
    const provider = this.deps.providers.find((p) => p.id === model.providerId);
    if (!provider || !provider.enabled) throw new ProviderError('not_configured', 'The provider for this model is disabled.', model.providerId);
    return { model, provider };
  }

  /** Runs one model. Adds a timeout and merges it with the caller's cancellation signal. */
  private async runOne(modelId: string, messages: ChatMessage[], options: { temperature: number; maxOutputTokens: number }, signal?: AbortSignal, baseUrlOverride?: string): Promise<GenerateResult> {
    const { model, provider } = this.resolve(modelId);
    const ctrl = new AbortController();
    let timedOut = false;
    const timer = setTimeout(() => { timedOut = true; ctrl.abort(); }, this.deps.timeoutMs ?? 60_000);
    const onAbort = () => ctrl.abort();
    signal?.addEventListener('abort', onAbort);
    try {
      if (provider.kind === 'local') {
        if (!this.deps.local) throw new ProviderError('not_configured', 'No on-device model is loaded. Load one in Models.', 'local');
        const out = await this.deps.local(messages, { ...options, signal: ctrl.signal }, model.id);
        return { text: out.text, providerId: 'local', modelId: model.id, fallbackUsed: false };
      }
      const adapter = this.deps.adapters[provider.kind === 'gemini' ? 'gemini' : 'openai-compatible'];
      if (!adapter) throw new ProviderError('not_configured', 'No adapter for this provider.', provider.id);
      const key = this.deps.apiKey(provider.id);
      if (provider.authType !== 'none' && !key) {
        throw new ProviderError('auth', `Add an API key for ${provider.name} in Models > Providers.`, provider.id, 401);
      }
      if (!provider.baseUrl && !baseUrlOverride) throw new ProviderError('not_configured', 'This provider has no base URL.', provider.id);
      return await adapter.generate(model, messages, { ...options, signal: ctrl.signal }, key ?? '', baseUrlOverride ?? provider.baseUrl!);
    } catch (err) {
      // The adapter cannot tell a caller cancel from a timeout, so classify here.
      if (signal?.aborted) throw new ProviderError('aborted', 'Cancelled.', provider.id);
      if (timedOut && err instanceof ProviderError) throw new ProviderError('timeout', 'The provider took too long to answer.', provider.id);
      throw err;
    } finally {
      clearTimeout(timer);
      signal?.removeEventListener('abort', onAbort);
    }
  }

  /**
   * Generates a reply for a profile. Uses the profile's fallback only when it is
   * configured and the primary failed with a retryable error. The result says
   * which model answered and why the fallback ran.
   */
  async generate(profile: ModelProfile, messages: ChatMessage[], signal?: AbortSignal): Promise<GenerateResult> {
    const withSystem = profile.systemPrompt ? [{ role: 'system' as const, content: profile.systemPrompt }, ...messages] : messages;
    const options = { temperature: profile.temperature, maxOutputTokens: profile.maxOutputTokens };
    const primary = this.deps.models.find((m) => m.id === profile.modelId);
    this.diag('request', `profile=${profile.id} model=${profile.modelId}`);
    try {
      const result = await this.runOne(profile.modelId, withSystem, options, signal);
      this.diag('ok', `model=${profile.modelId}`);
      return result;
    } catch (err) {
      if (!(err instanceof ProviderError)) throw err;
      this.diag('error', `model=${profile.modelId} code=${err.code}`);
      const canFallback = profile.fallbackModelId && FALLBACKABLE.includes(err.code) && !signal?.aborted;
      if (!canFallback) throw err;
      const fallback = this.deps.models.find((m) => m.id === profile.fallbackModelId);
      const result = await this.runOne(profile.fallbackModelId!, withSystem, options, signal);
      const reason = `${primary?.displayName ?? profile.modelId} failed (${err.code}). Answered by ${fallback?.displayName ?? profile.fallbackModelId}.`;
      this.diag('fallback', reason);
      return { ...result, fallbackUsed: true, fallbackReason: reason };
    }
  }

  /** Connection test for a provider: one tiny request with the given key. The key is never echoed back. */
  async testProvider(providerId: string, modelId: string, apiKey?: string, baseUrl?: string) {
    const provider = this.deps.providers.find((p) => p.id === providerId);
    const model = this.deps.models.find((m) => m.id === modelId);
    if (!provider || !model) return { ok: false, message: 'Unknown provider or model.' };
    if (provider.kind === 'local') return { ok: true, message: 'On-device runtime is checked when a model is loaded.' };
    if (!model.remoteModelId) return { ok: false, message: 'Set the provider model ID first.' };
    const adapter = this.deps.adapters[provider.kind === 'gemini' ? 'gemini' : 'openai-compatible'];
    const key = apiKey ?? this.deps.apiKey(providerId) ?? '';
    if (provider.authType !== 'none' && !key) return { ok: false, message: 'Enter an API key first.' };
    return adapter.testConnection(baseUrl ?? provider.baseUrl ?? '', key, model);
  }
}
