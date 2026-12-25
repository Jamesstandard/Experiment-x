// App-wide singletons for the provider gateway, model downloads and the on-device runtime.
import { OpfsStore } from './download/fileStore';
import { DownloadManager } from './download/manager';
import { localStateStore } from './download/state';
import { LocalRuntime } from './runtime/localRuntime';
import { createGateway, Gateway } from './gateway';
import { LOCAL_CATALOG } from './catalog';
import { PROVIDERS, MODELS } from './registry';
import type { ChatMessage } from './types';

export const store = new OpfsStore();
export const downloads = new DownloadManager({
  store,
  state: localStateStore('astra.downloads.v1'),
  maxConcurrent: 1,
  headroomBytes: 64 * 1024 * 1024,
});

export const runtime = new LocalRuntime((fileName) => store.getBlob(fileName));

/** The gateway routes the local provider to the on-device runtime. */
export const gateway: Gateway = createGateway({
  providers: PROVIDERS,
  models: MODELS,
  local: (messages: ChatMessage[], options, modelId) => runtime.generate(messages, options, modelId),
});

export { LOCAL_CATALOG };
