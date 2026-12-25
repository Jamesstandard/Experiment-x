// Domain contracts for the provider/gateway framework and local models.
// Source: mobile_llm_image_generation_scaffold §5–§9 (adapted to the web app).

export type ProviderKind = 'openai-compatible' | 'gemini' | 'local';

export interface ProviderDefinition {
  id: string;
  name: string;
  kind: ProviderKind;
  baseUrl?: string;
  authType: 'bearer' | 'api-key' | 'none';
  supportsStreaming: boolean;
  enabled: boolean;
  /** False until the endpoint has been checked against the provider's docs. */
  verified: boolean;
  notes?: string;
}

export type ModelTask = 'chat' | 'reasoning' | 'coding' | 'vision' | 'image';

export interface ModelDefinition {
  id: string;
  providerId: string;
  displayName: string;
  /** Provider's own model identifier. Empty means the user must set it before use. */
  remoteModelId: string;
  tasks: ModelTask[];
  contextWindow?: number;
  maxOutputTokens?: number;
  isLocal: boolean;
  enabled: boolean;
  notes?: string;
}

export interface ModelProfile {
  id: string;
  name: string;
  modelId: string;
  temperature: number;
  maxOutputTokens: number;
  systemPrompt?: string;
  /** Explicit fallback. Undefined means no fallback: failures surface as errors. */
  fallbackModelId?: string;
  isDefault: boolean;
  createdAt: number;
  updatedAt: number;
}

export interface ChatMessage {
  role: 'system' | 'user' | 'assistant';
  content: string;
}

export interface GenerateOptions {
  temperature: number;
  maxOutputTokens: number;
  signal?: AbortSignal;
}

export interface GenerateResult {
  text: string;
  providerId: string;
  modelId: string;
  usage?: { inputTokens?: number; outputTokens?: number };
  /** True when the fallback model answered instead of the profile's primary model. */
  fallbackUsed: boolean;
  /** Human-readable reason shown in chat status, e.g. "Primary failed: rate limited". */
  fallbackReason?: string;
}

export type ProviderErrorCode =
  | 'auth'
  | 'rate_limited'
  | 'quota'
  | 'timeout'
  | 'network'
  | 'invalid_request'
  | 'model_unavailable'
  | 'aborted'
  | 'not_configured'
  | 'unknown';

/** Errors from providers are normalized to this shape. Messages never contain secrets. */
export class ProviderError extends Error {
  constructor(
    readonly code: ProviderErrorCode,
    message: string,
    readonly providerId: string,
    readonly status?: number,
  ) {
    super(message);
    this.name = 'ProviderError';
  }
}

export interface ChatProviderAdapter {
  readonly providerId: string;
  generate(
    model: ModelDefinition,
    messages: ChatMessage[],
    options: GenerateOptions,
    apiKey: string,
    baseUrl: string,
  ): Promise<GenerateResult>;
  testConnection(baseUrl: string, apiKey: string, model: ModelDefinition): Promise<{ ok: boolean; message: string }>;
}
