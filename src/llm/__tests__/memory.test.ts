// Memory estimate and settings rules. Run: npm run test:llm
import { estimateMemory, validateSettings, effectiveFlashAttn, DEFAULT_SETTINGS, COMPUTE_ALLOWANCE_BYTES } from '../runtime/memory';
let f = 0, p = 0;
const check = (n: string, c: boolean, x?: unknown) => { if (c) p++; else { f++; console.log('FAIL:', n, x ?? ''); } };
const arch = { layers: 32, kvHeads: 5, headDim: 64 };
const file = 386404992;

// f16 KV at 2048 tokens: 32 layers * 2 * 5 * 64 * 2048 * 2 bytes = 83886080 bytes (80 MiB)
const e16 = estimateMemory({ fileBytes: file, nCtx: 2048, kvType: 'f16', arch });
check('f16 KV = 80 MiB at 2048', e16.kvBytes === 83886080, e16.kvBytes);
check('total = weights + kv + compute', e16.totalBytes === file + 83886080 + COMPUTE_ALLOWANCE_BYTES, e16.totalBytes);
check('weights are file size', e16.weightsBytes === file);
// q8_0 halves the cache (34/32 bytes vs 2 bytes per value)
const e8 = estimateMemory({ fileBytes: file, nCtx: 2048, kvType: 'q8_0', arch });
check('q8_0 KV is about 53% of f16', Math.abs(e8.kvBytes / e16.kvBytes - 34 / 64) < 0.001, e8.kvBytes / e16.kvBytes);
// Estimate grows linearly with context
const e4k = estimateMemory({ fileBytes: file, nCtx: 4096, kvType: 'f16', arch });
check('KV doubles with context', e4k.kvBytes === 2 * e16.kvBytes);

const base = { ...DEFAULT_SETTINGS, nCtx: 2048, nBatch: 512, nThreads: 2 };
check('defaults are valid', validateSettings(base, 8192).length === 0, validateSettings(base, 8192));
check('ctx above training length refused', validateSettings({ ...base, nCtx: 16384 }, 8192).some((m) => /training length/.test(m)));
check('ctx below 256 refused', validateSettings({ ...base, nCtx: 128, nBatch: 64 }, 8192).length > 0);
check('batch above ctx refused', validateSettings({ ...base, nCtx: 1024, nBatch: 2048 }, 8192).some((m) => /Batch/.test(m)));
check('threads 0 refused', validateSettings({ ...base, nThreads: 0 }, 8192).length > 0);
check('negative idle refused', validateSettings({ ...base, idleUnloadMinutes: -1 }, 8192).length > 0);
check('quantized KV forces flash attention', effectiveFlashAttn({ ...base, kvType: 'q8_0', flashAttn: false }) === true);
check('f16 KV follows the flag', effectiveFlashAttn({ ...base, kvType: 'f16', flashAttn: false }) === false);
console.log(`memory tests: ${p} passed, ${f} failed`);
if (f) process.exit(1);
