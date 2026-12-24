import { StoreApi } from './store';
import { Attachment, TimelineEvent, uid } from './types';
import { makeArtifact, planArtifacts, shortTitle } from './artifacts';

// ── Simulated agent runtime ────────────────────────────────────────────────
// In production this would talk to a provider through the BFF (spec §10).
// Here it runs locally and drives the same event model, so every UI state
// in the spec — queued, planning, running, needs_input, completing,
// completed, failed, stopped — is exercised for real.

interface Run {
  taskId: string;
  cancelled: boolean;
  timers: Set<number>;
  waiters: Map<string, (value: any) => void>;
  queuedFollowUps: { text: string; attachments: Attachment[] }[];
}

const runs = new Map<string, Run>();
// Tasks whose simulated failure has already been shown; a retry then succeeds.
const failedOnce = new Set<string>();

function getRun(taskId: string): Run {
  let run = runs.get(taskId);
  if (!run) {
    run = { taskId, cancelled: false, timers: new Set(), waiters: new Map(), queuedFollowUps: [] };
    runs.set(taskId, run);
  }
  return run;
}

function sleep(run: Run, ms: number): Promise<void> {
  return new Promise((resolve) => {
    const id = window.setTimeout(() => {
      run.timers.delete(id);
      resolve();
    }, ms);
    run.timers.add(id);
  });
}

function waitFor(run: Run, key: string): Promise<any> {
  return new Promise((resolve) => {
    run.waiters.set(key, resolve);
  });
}

function resolveWaiter(run: Run, key: string, value: any) {
  const fn = run.waiters.get(key);
  if (fn) {
    run.waiters.delete(key);
    fn(value);
  }
}

export function isRunActive(taskId: string): boolean {
  const run = runs.get(taskId);
  return !!run && !run.cancelled;
}

export function stopRun(taskId: string) {
  const run = runs.get(taskId);
  if (!run) return;
  run.cancelled = true;
  run.timers.forEach((id) => clearTimeout(id));
  run.timers.clear();
  run.waiters.forEach((fn) => fn(undefined));
  run.waiters.clear();
  runs.delete(taskId);
}

function cleanup(taskId: string) {
  runs.delete(taskId);
}

// ── Prompt analysis ────────────────────────────────────────────────────────

const TASK_KEYWORDS = /report|research|deck|slide|presentation|website|web ?page|landing|app|plan|email|send|publish|post|write|create|build|draft|document|spreadsheet|excel|sheet|chart|graph|image|logo|summary|summarize|analyze|analyse|compare|review|budget|tracker/i;
const EXTERNAL_KEYWORDS = /email|send|publish|post|share|deploy|tweet|message/i;

function shouldAskQuestion(prompt: string): boolean {
  return TASK_KEYWORDS.test(prompt) || prompt.trim().length < 24;
}

function questionFor(prompt: string): { question: string; context?: string; options: string[]; multi: boolean } {
  const p = prompt.toLowerCase();
  if (/deck|slide|presentation|pitch/.test(p)) {
    return {
      question: 'Which audience should this be tuned for?',
      context: 'This changes the emphasis between growth metrics and the product roadmap.',
      options: ['Existing investors', 'New investors', 'Board of directors'],
      multi: false,
    };
  }
  if (/website|landing|web ?page|app/.test(p)) {
    return {
      question: 'What style should the page use?',
      context: 'Pick the closest match — you can refine it in follow-up messages.',
      options: ['Minimal and quiet', 'Bold and energetic', 'Corporate and formal'],
      multi: false,
    };
  }
  if (/email/.test(p)) {
    return {
      question: 'What tone should the email use?',
      options: ['Warm and friendly', 'Direct and concise', 'Formal'],
      multi: false,
    };
  }
  if (/research|report|summary|summarize|analyze|analyse|compare/.test(p)) {
    return {
      question: 'How deep should the analysis go?',
      options: ['Quick overview', 'Balanced', 'Deep dive with sources'],
      multi: false,
    };
  }
  return {
    question: 'Which format do you prefer for the deliverable?',
    options: ['Document', 'Presentation', 'Spreadsheet'],
    multi: false,
  };
}

function confirmationFor(prompt: string): { action: string; target: string; details: { label: string; value: string }[] } | null {
  const p = prompt.toLowerCase();
  if (/email|send/.test(p)) {
    return {
      action: 'Send email',
      target: 'Gmail',
      details: [
        { label: 'To', value: 'team@example.com' },
        { label: 'Subject', value: shortTitle(prompt) },
        { label: 'Attachment', value: 'Generated deliverable' },
      ],
    };
  }
  if (/publish|post/.test(p)) {
    return {
      action: 'Publish to the web',
      target: 'Static hosting',
      details: [
        { label: 'Page', value: shortTitle(prompt) },
        { label: 'Visibility', value: 'Public' },
      ],
    };
  }
  if (/share/.test(p)) {
    return {
      action: 'Share with workspace',
      target: 'Slack #general',
      details: [
        { label: 'Channel', value: '#general' },
        { label: 'Message', value: shortTitle(prompt) },
      ],
    };
  }
  return null;
}

// ── Answer builders ────────────────────────────────────────────────────────

function agentSummary(prompt: string, answerNote?: string): string {
  const title = shortTitle(prompt);
  const note = answerNote ? `\n\n> Your input: **${answerNote}**` : '';
  return `## ${title} — done${note}

The work is complete. The deliverable${planArtifacts(prompt).length > 1 ? 's are' : ' is'} attached below and saved to your Files library.

### What was produced
- A polished first version covering the main sections of your request.
- Supporting notes so you can review or hand it off without re-reading the thread.

### Suggested next steps
1. Open the deliverable and mark anything that needs changing.
2. Send a follow-up here to refine it in place — context is preserved.
3. Share or download when you are happy with it.`;
}

function chatAnswer(prompt: string): string {
  const p = prompt.toLowerCase();
  if (/hello|hi|hey/.test(p) && p.length < 20) {
    return `Hello! I'm Astra, your AI workspace assistant. I can answer questions directly here in **Chat mode**, or switch to **Agent mode** when you want me to do multi-step work — research, documents, decks, spreadsheets, or web pages.

Try asking something like:
- “Explain the difference between TCP and UDP”
- “Draft a launch plan for a coffee subscription”
- “Summarize the pros and cons of remote work”`;
  }
  if (/email/.test(p)) {
    return `Here's a draft you can adapt:

---

**Subject:** ${shortTitle(prompt)}

Hi team,

${prompt.replace(/^(please\s+)?(write|draft|create)\s+/i, '').replace(/^email\s+/i, '') || 'Following up on the item we discussed.'}

Thanks,
Adaeze

---

Want a different tone or a shorter version? Tell me and I'll revise it.`;
  }
  if (/plan|roadmap|strategy/.test(p)) {
    return `## A practical plan for “${prompt}”

### Phase 1 — Clarify (days 1–2)
- Define the outcome in one sentence and the metric that proves it.
- List the constraints: budget, time, owners.

### Phase 2 — Draft (days 3–5)
- Produce the smallest complete version.
- Review against the acceptance criteria, not taste.

### Phase 3 — Validate (days 6–7)
- Test with real users or real data.
- Keep what works, cut what doesn't.

### Risks to watch
| Risk | Mitigation |
|---|---|
| Scope creep | Freeze the outcome statement |
| Slow feedback | Time-box reviews to 24h |
| Rework | Iterate in place, don't restart |

If you'd like, switch to **Agent mode** and I'll turn this into a full document with owners and dates.`;
  }
  return `## ${shortTitle(prompt)}

Here's a concise take on your question:

### The short answer
${prompt.replace(/\?$/, '')} — the key thing to understand is the trade-off between effort and outcome. In most cases, a smaller, well-scoped version delivered quickly beats a larger one delivered late.

### Main points
- **Start with the outcome**, not the method. Define what “done” looks like first.
- **Keep it reversible.** Decisions you can undo cheaply should be made quickly.
- **Measure something real.** Pick one metric and check it after you ship.
- **Iterate in place.** Refining existing work preserves context better than starting over.

### When to go deeper
If this needs to become a document, a deck, or a data-backed analysis, switch to **Agent mode** and I'll research it, draft it, and attach the deliverable.

Want me to expand any of these points?`;
}

// ── Runs ───────────────────────────────────────────────────────────────────

export async function startAgentRun(api: StoreApi, taskId: string, prompt: string, attachments: Attachment[] = []) {
  const run = getRun(taskId);
  run.cancelled = false;
  const add = (type: TimelineEvent['type'], payload: Record<string, any>) => api.addEvent(taskId, type, payload);

  api.setStatus(taskId, 'queued');
  add('status_update', { label: 'Queued' });
  await sleep(run, 500);
  if (run.cancelled) return;

  api.setStatus(taskId, 'planning');
  const planEvent = add('plan_update', {
    steps: [
      { label: 'Understand the request', status: 'current' },
      { label: 'Gather sources and context', status: 'pending' },
      { label: 'Draft the deliverable', status: 'pending' },
      { label: 'Review and package', status: 'pending' },
    ],
  });
  await sleep(run, 1100);
  if (run.cancelled) return;

  api.setStatus(taskId, 'running');
  const setStep = (idx: number, status: string) => {
    const steps = (planEvent.payload.steps as any[]).map((s, i) => ({
      ...s,
      status: i < idx ? 'done' : i === idx ? status : 'pending',
    }));
    api.updateEvent(planEvent.id, { steps });
  };
  // Deterministic failure path for testing the Failed state and Retry (spec §6).
  if (/simulate (a )?failure/i.test(prompt) && !failedOnce.has(taskId)) {
    failedOnce.add(taskId);
    await sleep(run, 900);
    if (run.cancelled) return;
    add('error', { message: 'The research service timed out before finishing. Work completed so far is saved.' });
    api.setStatus(taskId, 'failed');
    cleanup(taskId);
    return;
  }

  setStep(0, 'done');
  setStep(1, 'current');

  const milestones = [
    'Analyzed your request',
    attachments.length ? `Read ${attachments.length} attachment${attachments.length > 1 ? 's' : ''}` : 'Searched the web for sources',
    'Read 6 sources',
    'Synthesized findings',
  ];
  for (const label of milestones) {
    add('tool_milestone', { label, status: 'done' });
    await sleep(run, 700 + Math.random() * 600);
    if (run.cancelled) return;
  }
  setStep(1, 'done');
  setStep(2, 'current');

  let answerNote: string | undefined;

  // Clarification question (spec §6)
  if (shouldAskQuestion(prompt)) {
    const q = questionFor(prompt);
    const qEvent = add('question', { ...q, answer: undefined });
    api.setStatus(taskId, 'needs_input');
    const answer = await waitFor(run, qEvent.id);
    if (run.cancelled) return;
    if (answer != null) {
      answerNote = Array.isArray(answer) ? answer.join(', ') : String(answer);
      api.updateEvent(qEvent.id, { answer, answeredAt: new Date().toISOString() });
    }
    api.setStatus(taskId, 'running');
  }

  add('tool_milestone', { label: 'Drafted the deliverable', status: 'done' });
  await sleep(run, 900);
  if (run.cancelled) return;

  // Confirmation for external actions (spec §6)
  const conf = confirmationFor(prompt);
  if (conf) {
    const cEvent = add('confirmation', { ...conf, approved: undefined });
    api.setStatus(taskId, 'needs_input');
    const approved = await waitFor(run, cEvent.id);
    if (run.cancelled) return;
    api.updateEvent(cEvent.id, { approved: approved === true });
    api.setStatus(taskId, 'running');
    if (approved === true) {
      add('tool_milestone', { label: `Completed via ${conf.target}`, status: 'done' });
    } else {
      add('status_update', { label: 'External action skipped' });
    }
    await sleep(run, 500);
    if (run.cancelled) return;
  }

  setStep(2, 'done');
  setStep(3, 'current');
  add('tool_milestone', { label: 'Formatted and packaged', status: 'done' });

  api.setStatus(taskId, 'completing');
  add('status_update', { label: 'Packaging results' });
  await sleep(run, 700);
  if (run.cancelled) return;

  setStep(3, 'done');
  const specs = planArtifacts(prompt);
  const artifactIds: string[] = [];
  for (const spec of specs) {
    const artifact = makeArtifact(taskId, spec);
    api.addArtifact(artifact);
    artifactIds.push(artifact.id);
    add('artifact', { artifactId: artifact.id });
  }

  add('assistant_message', { text: agentSummary(prompt, answerNote) });
  api.setStatus(taskId, 'completed');
  add('status_update', { label: 'Completed' });
  cleanup(taskId);

  // Pick up queued follow-ups
  const next = run.queuedFollowUps.shift();
  if (next) {
    api.addEvent(taskId, 'user_message', { text: next.text, attachments: next.attachments });
    startAgentRun(api, taskId, next.text, next.attachments);
  }
}

export async function startChatRun(api: StoreApi, taskId: string, prompt: string) {
  const run = getRun(taskId);
  run.cancelled = false;
  api.setStatus(taskId, 'running');
  const event = api.addEvent(taskId, 'assistant_message', { text: '', streaming: true });
  const full = chatAnswer(prompt);
  const words = full.split(/(\s+)/);
  let text = '';
  for (const word of words) {
    if (run.cancelled) return;
    text += word;
    api.updateEvent(event.id, { text });
    await sleep(run, 12 + Math.random() * 22);
  }
  api.updateEvent(event.id, { text: full, streaming: false });
  api.setStatus(taskId, 'completed');
  cleanup(taskId);

  const next = run.queuedFollowUps.shift();
  if (next) {
    api.addEvent(taskId, 'user_message', { text: next.text, attachments: next.attachments });
    startChatRun(api, taskId, next.text);
  }
}

export function queueOrStart(
  api: StoreApi,
  taskId: string,
  mode: 'chat' | 'agent',
  text: string,
  attachments: Attachment[],
) {
  if (isRunActive(taskId)) {
    const run = getRun(taskId);
    run.queuedFollowUps.push({ text, attachments });
    api.addEvent(taskId, 'user_message', { text, attachments, queued: true });
    return 'queued';
  }
  api.addEvent(taskId, 'user_message', { text, attachments });
  if (mode === 'agent') {
    void startAgentRun(api, taskId, text, attachments);
  } else {
    void startChatRun(api, taskId, text);
  }
  return 'started';
}

export function answerQuestion(taskId: string, questionEventId: string, answer: string | string[]) {
  const run = runs.get(taskId);
  if (run) resolveWaiter(run, questionEventId, answer);
}

export function confirmAction(taskId: string, confirmationEventId: string, approved: boolean) {
  const run = runs.get(taskId);
  if (run) resolveWaiter(run, confirmationEventId, approved);
}

export function retryRun(api: StoreApi, taskId: string, mode: 'chat' | 'agent') {
  const events = api.eventsFor(taskId);
  const lastUser = [...events].reverse().find((e) => e.type === 'user_message');
  const prompt = lastUser?.payload.text ?? 'Continue';
  api.setStatus(taskId, 'queued');
  if (mode === 'agent') {
    void startAgentRun(api, taskId, prompt);
  } else {
    void startChatRun(api, taskId, prompt);
  }
}

export { uid };

/**
 * Start the run for a task whose first user message was already written by
 * createTask. Does not add another user_message event.
 */
export function kickoff(
  api: StoreApi,
  taskId: string,
  mode: 'chat' | 'agent',
  text: string,
  attachments: Attachment[] = [],
) {
  if (mode === 'agent') {
    void startAgentRun(api, taskId, text, attachments);
  } else {
    void startChatRun(api, taskId, text);
  }
}

/**
 * Stop a task. Completed messages and artifacts stay; any streaming answer is
 * frozen at the text produced so far; any pending question or confirmation is
 * closed as unanswered.
 */
export function stopTask(api: StoreApi, taskId: string) {
  const events = api.eventsFor(taskId);
  stopRun(taskId);
  for (const e of events) {
    if (e.type === 'assistant_message' && e.payload.streaming) {
      api.updateEvent(e.id, { streaming: false });
    }
    if (e.type === 'question' && e.payload.answer === undefined) {
      api.updateEvent(e.id, { answer: null, closedBy: 'stop' });
    }
    if (e.type === 'confirmation' && e.payload.approved === undefined) {
      api.updateEvent(e.id, { approved: null, closedBy: 'stop' });
    }
  }
  api.addEvent(taskId, 'status_update', { label: 'Stopped by you' });
  api.setStatus(taskId, 'stopped');
}
