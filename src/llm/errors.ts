import { ProviderError, type ProviderErrorCode } from './types';

const SECRET_PATTERNS: RegExp[] = [
  /Bearer\s+[A-Za-z0-9._\-]+/gi,
  /(api[-_ ]?key|x-api-key|authorization|token)["'\s:=]+[^\s"',}]+/gi,
  /\bsk-[A-Za-z0-9_\-]{8,}/g,
  /\bghp_[A-Za-z0-9]{8,}/g,
  /[?&](key|api_key|token)=[^&\s"']+/gi,
];

/** Removes anything that looks like a credential from text that may reach logs or the UI. */
export function redact(text: string): string {
  let out = text;
  for (const re of SECRET_PATTERNS) out = out.replace(re, '[redacted]');
  return out;
}

export function classifyStatus(status: number): ProviderErrorCode {
  if (status === 401 || status === 403) return 'auth';
  if (status === 429) return 'rate_limited';
  if (status === 402) return 'quota';
  if (status === 404) return 'model_unavailable';
  if (status === 408 || status === 504) return 'timeout';
  if (status >= 400 && status < 500) return 'invalid_request';
  if (status >= 500) return 'unknown';
  return 'unknown';
}

const FRIENDLY: Record<ProviderErrorCode, string> = {
  auth: 'The provider rejected the API key. Check the key in Providers.',
  rate_limited: 'The provider is rate limiting requests. Wait a moment or use a fallback.',
  quota: 'The provider reports the quota is used up.',
  timeout: 'The provider took too long to respond.',
  network: 'Could not reach the provider. Check the connection.',
  invalid_request: 'The provider rejected the request.',
  model_unavailable: 'That model is not available from this provider.',
  aborted: 'The request was cancelled.',
  not_configured: 'This model is not configured yet.',
  unknown: 'The provider returned an unexpected error.',
};

/** Maps an HTTP failure to a typed error. The provider's body is redacted and truncated before use. */
export async function normalizeProviderError(response: Response, providerId: string): Promise<ProviderError> {
  const code = classifyStatus(response.status);
  let detail = '';
  try {
    const body = await response.text();
    detail = redact(body).slice(0, 200);
  } catch {
    /* ignore unreadable bodies */
  }
  const message = detail ? `${FRIENDLY[code]} (${response.status}: ${detail})` : `${FRIENDLY[code]} (${response.status})`;
  return new ProviderError(code, message, providerId, response.status);
}

export function networkError(providerId: string, err: unknown): ProviderError {
  if (err instanceof DOMException && err.name === 'AbortError') {
    return new ProviderError('aborted', FRIENDLY.aborted, providerId);
  }
  return new ProviderError('network', FRIENDLY.network, providerId);
}
