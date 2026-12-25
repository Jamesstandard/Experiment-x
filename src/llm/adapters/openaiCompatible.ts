import { ProviderError, type ChatMessage, type ChatProviderAdapter, type GenerateOptions, type GenerateResult, type ModelDefinition } from '../types';
import { normalizeProviderError, networkError } from '../errors';

/** Adapter for any host that speaks the OpenAI chat-completions format. */
export class OpenAiCompatibleAdapter implements ChatProviderAdapter {
  constructor(readonly providerId: string, private readonly fetchImpl: typeof fetch = fetch.bind(globalThis)) {}

  async generate(model: ModelDefinition, messages: ChatMessage[], options: GenerateOptions, apiKey: string, baseUrl: string): Promise<GenerateResult> {
    if (!model.remoteModelId) {
      throw new ProviderError('not_configured', 'Set the provider model ID for this model first.', this.providerId);
    }
    let response: Response;
    try {
      response = await this.fetchImpl(`${baseUrl.replace(/\/$/, '')}/chat/completions`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${apiKey}` },
        body: JSON.stringify({
          model: model.remoteModelId,
          messages,
          temperature: options.temperature,
          max_tokens: options.maxOutputTokens,
        }),
        signal: options.signal,
      });
    } catch (err) {
      throw networkError(this.providerId, err);
    }
    if (!response.ok) throw await normalizeProviderError(response, this.providerId);
    const payload = (await response.json()) as {
      choices?: { message?: { content?: string } }[];
      usage?: { prompt_tokens?: number; completion_tokens?: number };
    };
    const text = payload.choices?.[0]?.message?.content ?? '';
    return {
      text,
      providerId: this.providerId,
      modelId: model.id,
      usage: { inputTokens: payload.usage?.prompt_tokens, outputTokens: payload.usage?.completion_tokens },
      fallbackUsed: false,
    };
  }

  async testConnection(baseUrl: string, apiKey: string, model: ModelDefinition) {
    try {
      await this.generate(model, [{ role: 'user', content: 'Reply with OK.' }], { temperature: 0, maxOutputTokens: 4 }, apiKey, baseUrl);
      return { ok: true, message: 'Connected.' };
    } catch (err) {
      return { ok: false, message: err instanceof Error ? err.message : 'Connection failed.' };
    }
  }
}
