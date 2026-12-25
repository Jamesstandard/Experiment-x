import type { ProviderDefinition, ModelDefinition } from './types';

// Seed registry from the scaffold §6. Entries whose remote model ID is not
// confirmed are left empty (needs configuration). Nothing is invented.

export const PROVIDERS: ProviderDefinition[] = [
  {
    id: 'openrouter', name: 'OpenRouter (gateway)', kind: 'openai-compatible', baseUrl: 'https://openrouter.ai/api/v1',
    authType: 'bearer', supportsStreaming: true, enabled: true, verified: false,
    notes: 'Primary gateway recommended by the scaffold. Model IDs must be confirmed on openrouter.ai.',
  },
  {
    id: 'mistral', name: 'Mistral AI', kind: 'openai-compatible', baseUrl: 'https://api.mistral.ai/v1',
    authType: 'bearer', supportsStreaming: true, enabled: true, verified: false,
  },
  {
    id: 'together', name: 'Together AI', kind: 'openai-compatible', baseUrl: 'https://api.together.xyz/v1',
    authType: 'bearer', supportsStreaming: true, enabled: true, verified: false,
  },
  {
    id: 'deepseek', name: 'DeepSeek API', kind: 'openai-compatible', baseUrl: 'https://api.deepseek.com',
    authType: 'bearer', supportsStreaming: true, enabled: true, verified: false,
    notes: 'Scaffold says "verify path". The base URL here is unconfirmed.',
  },
  {
    id: 'cyberneurova', name: 'CyberNeurova', kind: 'openai-compatible', baseUrl: 'https://api.cyberneurova.ai/v1',
    authType: 'bearer', supportsStreaming: true, enabled: true, verified: false,
    notes: 'Scaffold says "verify". Not checked.',
  },
  {
    id: 'gemini', name: 'Google AI Studio (Gemini)', kind: 'gemini',
    baseUrl: 'https://generativelanguage.googleapis.com/v1beta', authType: 'api-key',
    supportsStreaming: false, enabled: true, verified: true,
  },
  {
    id: 'local', name: 'On-device (llama.cpp WASM)', kind: 'local', authType: 'none',
    supportsStreaming: true, enabled: true, verified: true,
  },
];

export const MODELS: ModelDefinition[] = [
  { id: 'smollm2-360m-instruct-q8', providerId: 'local', displayName: 'SmolLM2 360M (on device)', remoteModelId: 'smollm2-360m-instruct-q8', tasks: ['chat'], isLocal: true, enabled: true, notes: 'Runs in the browser. Download and load it in Models.' },
  { id: 'gemini-2.0-flash', providerId: 'gemini', displayName: 'Gemini 2.0 Flash', remoteModelId: 'gemini-2.0-flash', tasks: ['chat', 'vision'], isLocal: false, enabled: true },
  { id: 'mistral-large-2', providerId: 'mistral', displayName: 'Mistral Large 2', remoteModelId: '', tasks: ['chat', 'reasoning'], isLocal: false, enabled: true, notes: 'Set the exact model ID from Mistral.' },
  { id: 'llama-4-maverick', providerId: 'together', displayName: 'Llama 4 Maverick', remoteModelId: '', tasks: ['chat'], isLocal: false, enabled: true, notes: 'Provider-specific ID required.' },
  { id: 'deepseek-v3', providerId: 'deepseek', displayName: 'DeepSeek V3', remoteModelId: '', tasks: ['chat', 'reasoning'], isLocal: false, enabled: true, notes: 'Set the exact model ID from DeepSeek.' },
  { id: 'cyberneurova-r1', providerId: 'cyberneurova', displayName: 'CyberNeurova R1', remoteModelId: '', tasks: ['reasoning'], isLocal: false, enabled: true, notes: 'Set the exact model ID.' },
  { id: 'cyberneurova-coder-32b', providerId: 'openrouter', displayName: 'CyberNeurova-Coder 32B (via OpenRouter)', remoteModelId: '', tasks: ['coding'], isLocal: false, enabled: true, notes: 'Set the OpenRouter model ID.' },
  { id: 'llama-3.1-405b', providerId: 'openrouter', displayName: 'Llama 3.1 405B Instruct', remoteModelId: '', tasks: ['chat'], isLocal: false, enabled: true, notes: 'Set the OpenRouter or Groq model ID.' },
];

export function findProvider(id: string) {
  return PROVIDERS.find((p) => p.id === id);
}
export function findModel(id: string) {
  return MODELS.find((m) => m.id === id);
}

/**
 * TOP PROVIDERS view (scaffold §5.2): every enabled provider and model, with no
 * category filtering. It does not change the active model.
 */
export function listTopProvidersView(): { provider: ProviderDefinition; models: ModelDefinition[] }[] {
  return PROVIDERS.filter((p) => p.enabled).map((provider) => ({
    provider,
    models: MODELS.filter((m) => m.providerId === provider.id && m.enabled),
  }));
}
