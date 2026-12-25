import { ProviderError, type ChatMessage, type ChatProviderAdapter, type GenerateOptions, type GenerateResult, type ModelDefinition } from '../types';
import { normalizeProviderError, networkError } from '../errors';

/** Gemini generateContent. Uses Gemini's own schema, not the OpenAI format. */
export class GeminiAdapter implements ChatProviderAdapter {
  constructor(readonly providerId: string, private readonly fetchImpl: typeof fetch = fetch.bind(globalThis)) {}

  async generate(model: ModelDefinition, messages: ChatMessage[], options: GenerateOptions, apiKey: string, baseUrl: string): Promise<GenerateResult> {
    if (!model.remoteModelId) {
      throw new ProviderError('not_configured', 'Set the Gemini model ID for this model first.', this.providerId);
    }
    const system = messages.filter((m) => m.role === 'system').map((m) => m.content).join('\n');
    const contents = messages
      .filter((m) => m.role !== 'system')
      .map((m) => ({ role: m.role === 'assistant' ? 'model' : 'user', parts: [{ text: m.content }] }));
    const url = `${baseUrl.replace(/\/$/, '')}/models/${encodeURIComponent(model.remoteModelId)}:generateContent`;
    let response: Response;
    try {
      response = await this.fetchImpl(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey },
        body: JSON.stringify({
          ...(system ? { systemInstruction: { parts: [{ text: system }] } } : {}),
          contents,
          generationConfig: { temperature: options.temperature, maxOutputTokens: options.maxOutputTokens },
        }),
        signal: options.signal,
      });
    } catch (err) {
      throw networkError(this.providerId, err);
    }
    if (!response.ok) throw await normalizeProviderError(response, this.providerId);
    const payload = (await response.json()) as {
      candidates?: { content?: { parts?: { text?: string }[] } }[];
      usageMetadata?: { promptTokenCount?: number; candidatesTokenCount?: number };
    };
    const text = (payload.candidates?.[0]?.content?.parts ?? []).map((p) => p.text ?? '').join('');
    return {
      text,
      providerId: this.providerId,
      modelId: model.id,
      usage: { inputTokens: payload.usageMetadata?.promptTokenCount, outputTokens: payload.usageMetadata?.candidatesTokenCount },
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
