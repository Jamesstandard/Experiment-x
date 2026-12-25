// GGUF header check. Confirms the file starts with the GGUF magic and a known
// format version. It does not prove that llama.cpp supports the architecture.

export const GGUF_MAGIC = 'GGUF';
export const SUPPORTED_GGUF_VERSIONS = [2, 3];

export function checkGgufHeader(head: Uint8Array): { ok: true; version: number } | { ok: false; reason: string } {
  if (head.length < 8) return { ok: false, reason: 'File is too small to be a GGUF model.' };
  const magic = String.fromCharCode(head[0], head[1], head[2], head[3]);
  if (magic !== GGUF_MAGIC) return { ok: false, reason: 'File does not start with the GGUF signature. It may be an HTML error page or another format.' };
  const version = new DataView(head.buffer, head.byteOffset, head.byteLength).getUint32(4, true);
  if (!SUPPORTED_GGUF_VERSIONS.includes(version)) return { ok: false, reason: `Unsupported GGUF version ${version}.` };
  return { ok: true, version };
}
