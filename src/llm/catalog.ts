// On-device model catalogue. An entry is downloadable only when its repo, file,
// size, SHA-256 and licence have been checked against the source. Add nothing else.

export interface LocalModelEntry {
  id: string;
  displayName: string;
  sourceLabel: string;
  url: string;
  fileName: string;
  expectedBytes: number;
  sha256: string;
  license: string;
  licenseUrl: string;
  /** Architecture numbers from the model's config.json, used for the memory estimate. */
  arch: { layers: number; kvHeads: number; headDim: number; trainCtx: number };
  notes?: string;
}

export const LOCAL_CATALOG: LocalModelEntry[] = [
  {
    id: 'smollm2-360m-instruct-q8',
    displayName: 'SmolLM2 360M Instruct (Q8_0)',
    sourceLabel: 'Hugging Face · HuggingFaceTB/SmolLM2-360M-Instruct-GGUF',
    url: 'https://huggingface.co/HuggingFaceTB/SmolLM2-360M-Instruct-GGUF/resolve/main/smollm2-360m-instruct-q8_0.gguf',
    fileName: 'smollm2-360m-instruct-q8_0.gguf',
    expectedBytes: 386404992,
    sha256: '48ab3034d0dd401fbc721eb1df3217902fee7dab9078992d66431f09b7750201',
    license: 'Apache-2.0',
    licenseUrl: 'https://www.apache.org/licenses/LICENSE-2.0',
    arch: { layers: 32, kvHeads: 5, headDim: 64, trainCtx: 8192 },
    notes: 'Small chat model for trying the on-device runtime. Runs in the browser with no server.',
  },
];

export function findLocal(id: string) {
  return LOCAL_CATALOG.find((m) => m.id === id);
}
