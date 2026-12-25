// Pure memory estimate for an on-device load. Shown before the user loads a model.
// Weights are the file size. The KV cache follows from the architecture.
// Compute buffers are approximated as a fixed allowance, so the total is an estimate.

export type KvType = 'f16' | 'q8_0' | 'q4_0';

/** Bytes per cached element, including block scales. */
const KV_BYTES_PER_ELEMENT: Record<KvType, number> = {
  f16: 2,
  q8_0: 34 / 32, // 32 values in 34 bytes
  q4_0: 18 / 32, // 32 values in 18 bytes
};

export const COMPUTE_ALLOWANCE_BYTES = 64 * 1024 * 1024;

export interface MemoryInput {
  fileBytes: number;
  nCtx: number;
  kvType: KvType;
  arch: { layers: number; kvHeads: number; headDim: number };
}

export interface MemoryEstimate {
  weightsBytes: number;
  kvBytes: number;
  computeBytes: number;
  totalBytes: number;
}

export function estimateMemory(input: MemoryInput): MemoryEstimate {
  const { layers, kvHeads, headDim } = input.arch;
  // K and V each store kvHeads * headDim values per layer per token.
  const elementsPerToken = layers * 2 * kvHeads * headDim;
  const kvBytes = Math.ceil(elementsPerToken * input.nCtx * KV_BYTES_PER_ELEMENT[input.kvType]);
  const weightsBytes = input.fileBytes;
  const computeBytes = COMPUTE_ALLOWANCE_BYTES;
  return { weightsBytes, kvBytes, computeBytes, totalBytes: weightsBytes + kvBytes + computeBytes };
}

export interface RuntimeSettings {
  nCtx: number;
  nBatch: number;
  nThreads: number;
  kvType: KvType;
  flashAttn: boolean;
  idleUnloadMinutes: number;
}

export const DEFAULT_SETTINGS: RuntimeSettings = {
  nCtx: 2048,
  nBatch: 512,
  nThreads: Math.max(1, Math.min(4, (globalThis as any).navigator?.hardwareConcurrency ?? 2)),
  kvType: 'f16',
  flashAttn: false,
  idleUnloadMinutes: 10,
};

/** Returns a list of problems. An empty list means the settings can be used. */
export function validateSettings(s: RuntimeSettings, trainCtx: number): string[] {
  const problems: string[] = [];
  if (!Number.isInteger(s.nCtx) || s.nCtx < 256) problems.push('Context length must be at least 256 tokens.');
  if (s.nCtx > trainCtx) problems.push(`Context length cannot exceed the model's training length (${trainCtx}).`);
  if (!Number.isInteger(s.nBatch) || s.nBatch < 1 || s.nBatch > s.nCtx) problems.push('Batch size must be between 1 and the context length.');
  if (!Number.isInteger(s.nThreads) || s.nThreads < 1 || s.nThreads > 16) problems.push('Threads must be between 1 and 16.');
  if (s.idleUnloadMinutes < 0) problems.push('Idle unload cannot be negative. Use 0 to keep the model loaded.');
  return problems;
}

/** Quantized KV cache needs flash attention in llama.cpp. Returns the effective flag. */
export function effectiveFlashAttn(s: RuntimeSettings): boolean {
  return s.kvType === 'f16' ? s.flashAttn : true;
}
