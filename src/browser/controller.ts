// BrowserController: the single owner of the browser (spec §3.2, §4.1, §6, §8.3).
//
// Human UI, agent tools and task runs all go through this module. One actor
// drives the page at a time: an agent task owns the browser while it is
// running; a human action pauses the agent first ("take control").

import { useSyncExternalStore } from 'react';
import { checkDestination, classifyInput, hostOf, redactUrl } from './policy';
import {
  Content,
  DEFAULT_HOMEPAGE,
  HOMEPAGE_URL,
  PageElement,
  SAMPLE_HOSTS,
  resolveContent,
  siteSearchUrl,
  titleOf,
} from './sites';
import { Decision, Evidence, Memory, Plan, decide, planGoal, snapshotOf } from './agent';
import { nowIso, uid } from '../types';

export type View = 'chat' | 'browser';
export type Actor = 'human' | 'agent';
export type TaskStatus =
  | 'queued'
  | 'running'
  | 'paused'
  | 'needs_approval'
  | 'needs_user'
  | 'completed'
  | 'failed'
  | 'stopped';

export interface Tab {
  id: string;
  url: string;
  title: string;
  loading: boolean;
  content: Content;
  history: string[];
  index: number;
}
export interface Visit {
  url: string;
  title: string;
  at: string;
}
export interface Approval {
  id: string;
  action: string;
  details: { label: string; value: string }[];
  /** What the action will do, shown to the user before approval. */
  effect: string;
  ref: string;
  fingerprint: string;
}
export interface AgentTask {
  id: string;
  conversationId?: string;
  agentName: string;
  goal: string;
  plan: Plan;
  allowedSites: string[];
  status: TaskStatus;
  takeover: boolean;
  steps: number;
  maxSteps: number;
  deadline?: string;
  createdAt: string;
  updatedAt: string;
  tabId?: string;
  currentUrl?: string;
  currentHost?: string;
  lastAction?: string;
  progress: string;
  approval?: Approval;
  evidence: Evidence[];
  result?: string;
  blocker?: string;
  memory: Memory;
}
export interface AuditEntry {
  id: string;
  at: string;
  actor: 'human' | 'agent' | 'system';
  text: string;
}
export interface Bookmark {
  id: string;
  title: string;
  url: string;
  createdAt: string;
}
export interface Download {
  id: string;
  name: string;
  bytes: number;
  sourceUrl: string;
  at: string;
}
export interface WorkflowStep {
  id: string;
  url: string;
  title: string;
  at: string;
}
export interface SavedRecording {
  id: string;
  name: string;
  steps: WorkflowStep[];
  at: string;
}
export interface Recorder {
  /** Workflow recording switch. When on, the floating workflow controls appear. */
  enabled: boolean;
  status: 'idle' | 'recording' | 'paused';
  steps: WorkflowStep[];
  saved: SavedRecording[];
}
/** Agents that can be instructed from the browser composer. */
export const BROWSER_AGENTS: { id: string; name: string }[] = [{ id: 'astra', name: 'Astra' }];
export interface BrowserState {
  tabs: Tab[];
  activeTabId: string;
  visits: Visit[];
  bookmarks: Bookmark[];
  downloads: Download[];
  recorder: Recorder;
  agentId: string;
  homepage: string;
  agentAccess: boolean;
  view: View;
  tasks: AgentTask[];
  audit: AuditEntry[];
  navError?: string;
}
type Result = { ok: boolean; message?: string };

// ── Limits (spec §8.2) ──────────────────────────────────────────────────────
export const MAX_TABS = 4;
export const MAX_STEPS = 80;
export const DEADLINE_MS = 10 * 60 * 1000;
const MAX_TASKS = 30;
const MAX_AUDIT = 120;
const MAX_VISITS = 200;
const KEY = 'astra-browser-v1';

export const ACTIVE_STATUSES: TaskStatus[] = ['queued', 'running', 'paused', 'needs_approval'];
export const isTerminal = (s: TaskStatus) => !ACTIVE_STATUSES.includes(s);

// ── State store ─────────────────────────────────────────────────────────────

function createTab(url: string = HOMEPAGE_URL): Tab {
  const content = resolveContent(url);
  return { id: uid(), url, title: titleOf(content, url), loading: false, content, history: [url], index: 0 };
}

function initialState(): BrowserState {
  const tab = createTab();
  return {
    tabs: [tab],
    activeTabId: tab.id,
    visits: [],
    bookmarks: [],
    downloads: [],
    recorder: { enabled: false, status: 'idle', steps: [], saved: [] },
    agentId: 'astra',
    homepage: DEFAULT_HOMEPAGE,
    agentAccess: true,
    view: 'chat',
    tasks: [],
    audit: [],
  };
}

// On reload, anything in flight is interrupted. Consequential steps are never replayed (spec §9.2).
function reconcile(s: BrowserState): BrowserState {
  const tabs = s.tabs.map((t) => ({ ...t, loading: false }));
  const activeTabId = tabs.some((t) => t.id === s.activeTabId) ? s.activeTabId : tabs[0].id;
  const tasks = (s.tasks ?? []).map((t): AgentTask => {
    if (!ACTIVE_STATUSES.includes(t.status)) return t;
    return {
      ...t,
      status: 'stopped',
      approval: undefined,
      takeover: false,
      progress: 'Interrupted',
      blocker:
        'Interrupted when the app reloaded. Completed steps are kept. Consequential actions were not repeated.',
      updatedAt: nowIso(),
    };
  });
  return {
    ...s,
    tabs,
    activeTabId,
    tasks,
    navError: undefined,
    homepage: s.homepage || DEFAULT_HOMEPAGE,
    agentAccess: s.agentAccess ?? true,
    view: s.view === 'browser' ? 'browser' : 'chat',
    visits: s.visits ?? [],
    bookmarks: s.bookmarks ?? [],
    downloads: s.downloads ?? [],
    // After a reload a recording in progress resumes paused, so nothing is captured silently.
    recorder: s.recorder
      ? { enabled: !!s.recorder.enabled, status: s.recorder.status === 'recording' ? 'paused' : s.recorder.status ?? 'idle', steps: s.recorder.steps ?? [], saved: s.recorder.saved ?? [] }
      : { enabled: false, status: 'idle', steps: [], saved: [] },
    agentId: BROWSER_AGENTS.some((a) => a.id === s.agentId) ? s.agentId : 'astra',
    audit: s.audit ?? [],
  };
}

function load(): BrowserState {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as BrowserState;
      if (parsed && Array.isArray(parsed.tabs) && parsed.tabs.length) return reconcile(parsed);
    }
  } catch {
    /* ignore corrupt storage */
  }
  return initialState();
}

let state: BrowserState = load();
const listeners = new Set<() => void>();

// Every commit is written immediately so a reload always restores the latest
// authoritative state (spec §9.2). The state is small and capped.
function commit(next: BrowserState) {
  state = next;
  listeners.forEach((l) => l());
  try {
    localStorage.setItem(KEY, JSON.stringify({ ...state, navError: undefined }));
  } catch {
    /* storage full or unavailable: keep working in memory */
  }
}

function patch(fn: (s: BrowserState) => BrowserState) {
  commit(fn(state));
}

export function getBrowserState(): BrowserState {
  return state;
}
export function subscribeBrowser(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
export function useBrowserState(): BrowserState {
  return useSyncExternalStore(subscribeBrowser, getBrowserState);
}

const delay = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

function addAudit(s: BrowserState, actor: AuditEntry['actor'], text: string): BrowserState {
  return { ...s, audit: [{ id: uid(), at: nowIso(), actor, text }, ...s.audit].slice(0, MAX_AUDIT) };
}
function mapTab(s: BrowserState, id: string, fn: (t: Tab) => Tab): BrowserState {
  return { ...s, tabs: s.tabs.map((t) => (t.id === id ? fn(t) : t)) };
}
function mapTask(s: BrowserState, id: string, fn: (t: AgentTask) => AgentTask): BrowserState {
  return { ...s, tasks: s.tasks.map((t) => (t.id === id ? fn(t) : t)) };
}

export function getTab(id?: string): Tab | undefined {
  return state.tabs.find((t) => t.id === id);
}
export function activeTab(): Tab {
  return state.tabs.find((t) => t.id === state.activeTabId) ?? state.tabs[0];
}
export function getTask(id?: string): AgentTask | undefined {
  return state.tasks.find((t) => t.id === id);
}

// ── Views and tabs ──────────────────────────────────────────────────────────

export function setView(view: View) {
  if (state.view !== view) patch((s) => ({ ...s, view }));
}

const navTokens = new Map<string, number>();
function bumpNav(tabId: string): number {
  const n = (navTokens.get(tabId) ?? 0) + 1;
  navTokens.set(tabId, n);
  return n;
}

/** Stop button: cancels the in-flight load for a tab. */
export function stopLoading(tabId?: string) {
  const id = tabId ?? state.activeTabId;
  bumpNav(id);
  patch((s) => mapTab(s, id, (t) => ({ ...t, loading: false })));
}

export function selectTab(id: string) {
  if (state.tabs.some((t) => t.id === id)) patch((s) => ({ ...s, activeTabId: id }));
}

export function openTab(url: string = HOMEPAGE_URL, actor: Actor = 'human'): string | undefined {
  if (state.tabs.length >= MAX_TABS) {
    patch((s) => ({ ...s, navError: `You can have up to ${MAX_TABS} tabs open. Close one first.` }));
    return undefined;
  }
  const tab = createTab(HOMEPAGE_URL);
  patch((s) => ({
    ...s,
    tabs: [...s.tabs, tab],
    activeTabId: tab.id,
    view: actor === 'human' ? 'browser' : s.view,
  }));
  if (url !== HOMEPAGE_URL) void loadUrl(url, actor, tab.id, 'replace');
  return tab.id;
}

export function closeTab(id: string) {
  const idx = state.tabs.findIndex((t) => t.id === id);
  if (idx < 0) return;
  state.tasks
    .filter((t) => t.tabId === id && ACTIVE_STATUSES.includes(t.status))
    .forEach((t) => finishTask(t.id, 'stopped', 'The agent’s tab was closed. Completed steps are kept.'));
  stopLoading(id);
  if (state.tabs.length === 1) {
    const fresh = createTab();
    patch((s) => ({ ...s, tabs: [fresh], activeTabId: fresh.id }));
    return;
  }
  const remaining = state.tabs.filter((t) => t.id !== id);
  const nextActive =
    state.activeTabId === id ? remaining[Math.max(0, Math.min(idx - 1, remaining.length - 1))].id : state.activeTabId;
  patch((s) => ({ ...s, tabs: remaining, activeTabId: nextActive }));
}

export function goStep(delta: -1 | 1) {
  const tab = activeTab();
  const i = tab.index + delta;
  if (i < 0 || i >= tab.history.length) return;
  void loadUrl(tab.history[i], 'human', tab.id, 'traverse', undefined, i);
}

export function reloadTab() {
  const tab = activeTab();
  void loadUrl(tab.url, 'human', tab.id, 'replace');
}

// ── Navigation ──────────────────────────────────────────────────────────────

type LoadMode = 'push' | 'replace' | 'traverse';

/** Reader fetch through the server egress. The client never fetches the remote site itself. */
export async function fetchReader(url: string): Promise<Content> {
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    return { kind: 'error', code: 'offline', message: 'You are offline. External pages need a connection.' };
  }
  try {
    const res = await fetch(`/api/browse?url=${encodeURIComponent(url)}`, {
      cache: 'no-store',
      credentials: 'omit',
      redirect: 'error',
      headers: { accept: 'application/json' },
    });
    const body = await res.json().catch(() => ({} as any));
    if (!res.ok) {
      return {
        kind: 'error',
        code: res.status === 403 ? 'blocked' : 'upstream',
        message: typeof body.error === 'string' ? body.error : 'The page could not be loaded.',
      };
    }
    return {
      kind: 'reader',
      finalUrl: String(body.finalUrl ?? url),
      title: String(body.title ?? ''),
      blocks: Array.isArray(body.blocks) ? body.blocks : [],
      links: Array.isArray(body.links) ? body.links : [],
      truncated: !!body.truncated,
    };
  } catch {
    return { kind: 'error', code: 'offline', message: 'Could not reach Astra to load this page. Check your connection.' };
  }
}

async function loadUrl(
  rawUrl: string,
  actor: Actor,
  tabId: string,
  mode: LoadMode = 'push',
  scope?: string[],
  index?: number,
): Promise<Result> {
  if (!getTab(tabId)) return { ok: false, message: 'That tab is closed.' };
  const token = bumpNav(tabId);
  patch((s) => ({ ...mapTab(s, tabId, (t) => ({ ...t, loading: true })), navError: undefined }));
  await delay(actor === 'agent' ? 450 : 250);
  if (navTokens.get(tabId) !== token) return { ok: false, message: 'Loading was stopped.' };

  const blocked = checkDestination(rawUrl, scope);
  const resolved = resolveContent(rawUrl);
  let content: Content;
  if (blocked) content = { kind: 'error', code: 'blocked', message: blocked };
  else if (resolved.kind === 'external') {
    // Agent work never reads external sites (spec §6.3). Only the human's reader uses the egress.
    content = actor === 'agent'
      ? { kind: 'error', code: 'blocked', message: 'Agent tasks can only use the sample sites.' }
      : await fetchReader(rawUrl);
  } else content = resolved;

  const title = titleOf(content, rawUrl);
  const ok = content.kind !== 'error';
  const message = content.kind === 'error' ? content.message : undefined;

  patch((s) => {
    const tab = s.tabs.find((t) => t.id === tabId);
    if (!tab) return s;
    let history = tab.history;
    let idx = tab.index;
    if (mode === 'push') {
      history = [...tab.history.slice(0, tab.index + 1), rawUrl];
      idx = history.length - 1;
    } else if (mode === 'replace') {
      history = tab.history.map((h, i) => (i === tab.index ? rawUrl : h));
    } else {
      idx = index ?? tab.index;
    }
    const nextTab: Tab = { ...tab, url: rawUrl, title, content, loading: false, history, index: idx };
    let next: BrowserState = {
      ...s,
      tabs: s.tabs.map((t) => (t.id === tabId ? nextTab : t)),
      visits: ok && content.kind !== 'home' ? [{ url: rawUrl, title, at: nowIso() }, ...s.visits].slice(0, MAX_VISITS) : s.visits,
      view: actor === 'human' ? 'browser' : s.view,
    };
    // The recorder captures the human's page visits only (spec: workflows come from what the user does).
    if (s.recorder.status === 'recording' && actor === 'human' && ok && content.kind !== 'home') {
      next = {
        ...next,
        recorder: {
          ...s.recorder,
          steps: [...s.recorder.steps, { id: uid(), url: redactUrl(rawUrl), title, at: nowIso() }].slice(0, 200),
        },
      };
    }
    if (actor === 'agent' || blocked) {
      next = addAudit(next, actor === 'agent' ? 'agent' : 'system', blocked ? `Blocked ${redactUrl(rawUrl)}: ${blocked}` : `Opened ${redactUrl(rawUrl)}`);
    }
    return next;
  });
  return { ok, message };
}

/** Address bar and search entry. Classifies input, then navigates the active tab. */
export async function navigateInput(raw: string, actor: Actor = 'human'): Promise<Result> {
  const c = classifyInput(raw, true);
  if (c.kind === 'rejected') {
    patch((s) => ({ ...s, navError: c.reason }));
    return { ok: false, message: c.reason };
  }
  const url = c.kind === 'search' ? siteSearchUrl(c.query) : c.url;
  if (actor === 'human') claimForHuman();
  return loadUrl(url, actor, state.activeTabId, 'push');
}

// ── Page interaction ────────────────────────────────────────────────────────

function findElement(tab: Tab, ref: string): PageElement | undefined {
  return tab.content.kind === 'sample' ? tab.content.page.elements.find((e) => e.ref === ref) : undefined;
}

function setElement(t: Tab, ref: string, p: Partial<PageElement>): Tab {
  if (t.content.kind !== 'sample') return t;
  const page = t.content.page;
  return {
    ...t,
    content: { kind: 'sample', page: { ...page, elements: page.elements.map((e) => (e.ref === ref ? { ...e, ...p } : e)) } },
  };
}

function withFields(href: string, fields: string[], tab: Tab): string {
  const u = new URL(href);
  const page = tab.content.kind === 'sample' ? tab.content.page : undefined;
  for (const f of fields) {
    const v = page?.elements.find((e) => e.field === f)?.value ?? '';
    u.searchParams.set(f, v);
  }
  return u.href;
}

/** Activate a link, button or checkbox. Consequential approval is enforced by the agent loop. */
export async function activateElement(ref: string, actor: Actor = 'human', tabId?: string, scope?: string[]): Promise<Result> {
  const tab = getTab(tabId ?? state.activeTabId);
  if (!tab) return { ok: false, message: 'No active tab.' };
  const el = findElement(tab, ref);
  if (!el) return { ok: false, message: 'That element is no longer on the page. Take a new snapshot.' };
  if (el.disabled) return { ok: false, message: 'That control is disabled.' };
  if (actor === 'human') claimForHuman();
  switch (el.kind) {
    case 'link':
      return loadUrl(el.href ?? '', actor, tab.id, 'push', scope);
    case 'button': {
      if (!el.href) return { ok: false, message: 'Nothing happens when this button is pressed.' };
      return loadUrl(withFields(el.href, el.submitFields ?? [], tab), actor, tab.id, 'push', scope);
    }
    case 'checkbox': {
      // Agent checkbox changes are consequential (spec §10.6) and are never performed directly.
      if (actor === 'agent') return { ok: false, message: `Changing “${el.name}” needs your approval.` };
      patch((s) => mapTab(s, tab.id, (t) => setElement(t, ref, { checked: !el.checked })));
      return { ok: true };
    }
    default:
      return { ok: false, message: `There is nothing to activate on a ${el.kind}.` };
  }
}

/** Type into an eligible text field. Sensitive fields are never filled by Astra. */
export async function typeInto(ref: string, text: string, actor: Actor = 'human', tabId?: string): Promise<Result> {
  const tab = getTab(tabId ?? state.activeTabId);
  if (!tab) return { ok: false, message: 'No active tab.' };
  const el = findElement(tab, ref);
  if (!el) return { ok: false, message: 'That field is no longer on the page.' };
  if (el.kind === 'password') return { ok: false, message: 'Sensitive fields are not filled by Astra.' };
  if (actor === 'agent' && !el.agentFillable) return { ok: false, message: `Astra does not type into “${el.name}”. Take control to fill it in.` };
  if (el.kind !== 'input') return { ok: false, message: `A ${el.kind} can’t be typed into.` };
  if (el.disabled) return { ok: false, message: 'That field is disabled.' };
  if (text.length > 200) return { ok: false, message: 'Text is too long (max 200 characters).' };
  if (actor === 'human') claimForHuman();
  patch((s) => mapTab(s, tab.id, (t) => setElement(t, ref, { value: text })));
  const after = findElement(getTab(tab.id)!, ref);
  if (after?.value !== text) return { ok: false, message: 'The text did not land in the field. Nothing was assumed.' };
  return { ok: true };
}

// ── Agent tasks ─────────────────────────────────────────────────────────────

const approvalWaiters = new Map<string, (r: 'approved' | 'rejected' | 'interrupted') => void>();
const resumeWaiters = new Map<string, () => void>();
const terminalWaiters = new Map<string, Array<(t: AgentTask) => void>>();

/**
 * Binds an approval to the exact page, target, action, parameters and every field
 * value on the page at the time of approval (spec §10.6). Any change invalidates it.
 */
function fingerprint(tab: Tab | undefined, ref: string, action: string, details: { label: string; value: string }[], effect: string): string {
  const page = tab && tab.content.kind === 'sample' ? tab.content.page : undefined;
  const values = page?.elements.map((e) => [e.ref, e.kind, e.value ?? '', e.checked ?? '', e.disabled ?? '']) ?? [];
  return JSON.stringify([tab?.url ?? '', ref, action, details, effect, values]);
}

/** Queue a browser task for an agent. Starts immediately if the browser is free. */
export function startAgentTask(opts: { conversationId?: string; goal: string; agentId?: string }): { id: string } | { error: string } {
  if (!state.agentAccess) {
    return { error: 'Agent browser access is turned off. Turn it on in the browser menu, then try again.' };
  }
  const plan = planGoal(opts.goal);
  if (plan.intent === 'unknown') {
    return {
      error:
        'The browser prototype can’t plan that goal yet. Try “search the web for …”, “order … from the shop”, or “sign in”.',
    };
  }
  const now = nowIso();
  const task: AgentTask = {
    id: uid(),
    conversationId: opts.conversationId,
    agentName: BROWSER_AGENTS.find((a) => a.id === (opts.agentId ?? state.agentId))?.name ?? 'Astra',
    goal: opts.goal,
    plan,
    allowedSites: SAMPLE_HOSTS,
    status: 'queued',
    takeover: false,
    steps: 0,
    maxSteps: MAX_STEPS,
    createdAt: now,
    updatedAt: now,
    progress: 'Waiting for the browser',
    evidence: [],
    memory: {},
  };
  patch((s) => addAudit({ ...s, tasks: [task, ...s.tasks].slice(0, MAX_TASKS) }, 'agent', `Queued: ${opts.goal}`));
  pump();
  return { id: task.id };
}

function pump() {
  if (state.tasks.some((t) => t.status === 'running' || t.status === 'paused' || t.status === 'needs_approval')) return;
  const next = [...state.tasks].reverse().find((t) => t.status === 'queued');
  if (next) void runTask(next.id);
}

export function waitForTask(id: string): Promise<AgentTask> {
  const t = getTask(id);
  if (t && isTerminal(t.status)) return Promise.resolve(t);
  return new Promise((resolve) => {
    const list = terminalWaiters.get(id) ?? [];
    list.push(resolve);
    terminalWaiters.set(id, list);
  });
}

function finishTask(id: string, status: TaskStatus, message: string, evidence?: Evidence[]) {
  const t = getTask(id);
  if (!t || isTerminal(t.status)) return;
  approvalWaiters.get(id)?.('interrupted');
  approvalWaiters.delete(id);
  resumeWaiters.get(id)?.();
  resumeWaiters.delete(id);
  const label: Record<string, string> = {
    completed: 'Completed',
    failed: 'Failed',
    stopped: 'Stopped',
    needs_user: 'Waiting for you',
  };
  patch((s) =>
    addAudit(
      mapTask(s, id, (x) => ({
        ...x,
        status,
        progress: label[status] ?? status,
        result: status === 'completed' ? message : undefined,
        blocker: status === 'completed' ? undefined : message,
        approval: undefined,
        takeover: false,
        evidence: evidence ?? x.evidence,
        updatedAt: nowIso(),
      })),
      'agent',
      `${label[status] ?? status}: ${message}`,
    ),
  );
  const finished = getTask(id);
  if (finished?.tabId && getTab(finished.tabId)?.loading) stopLoading(finished.tabId);
  terminalWaiters.get(id)?.forEach((r) => r(getTask(id)!));
  terminalWaiters.delete(id);
  pump();
}

async function runTask(id: string) {
  const first = getTask(id);
  if (!first) return;
  if (!makeRoomForAgentTab()) {
    finishTask(id, 'failed', 'The browser already has 4 tabs open, and none can be closed safely. Close one so the agent can open its own tab.');
    return;
  }
  const tab = createTab(HOMEPAGE_URL);
  const deadline = Date.now() + DEADLINE_MS;
  patch((s) =>
    addAudit(
      {
        ...mapTask(s, id, (x) => ({
          ...x,
          status: 'running',
          tabId: tab.id,
          deadline: new Date(deadline).toISOString(),
          progress: 'Opening a tab',
          updatedAt: nowIso(),
        })),
        tabs: [...s.tabs, tab],
      },
      'agent',
      `Started: ${first.goal}`,
    ),
  );
  const tabId = tab.id;

  for (;;) {
    const task = getTask(id);
    if (!task || isTerminal(task.status)) return;
    if (!state.agentAccess) {
      finishTask(id, 'stopped', 'Browser access was turned off. Nothing further was done.');
      return;
    }
    if (task.status === 'paused') {
      // Synchronous check and waiter creation: no resume can slip in between.
      await new Promise<void>((r) => resumeWaiters.set(id, r));
      continue;
    }
    if (Date.now() > deadline) {
      finishTask(id, 'failed', 'The 10-minute deadline passed before the goal was complete.');
      return;
    }
    if (task.steps >= task.maxSteps) {
      finishTask(id, 'failed', 'The step budget (80 steps) was reached before the goal was complete.');
      return;
    }
    const current = getTab(tabId);
    if (!current) {
      finishTask(id, 'stopped', 'The agent’s tab was closed.');
      return;
    }

    const snap = snapshotOf(current.content, current.url, current.title);
    const d: Decision = decide(task.plan, task.memory, snap);

    if (d.kind === 'finish') return finishTask(id, 'completed', d.summary, d.evidence);
    if (d.kind === 'fail') return finishTask(id, 'failed', d.blocker);
    if (d.kind === 'needs_user') return finishTask(id, 'needs_user', d.blocker);

    if (d.kind === 'open') {
      const blocked = checkDestination(d.url, task.allowedSites);
      if (blocked) return finishTask(id, 'failed', `Blocked before opening: ${blocked}`);
    }

    if (d.kind === 'click' && d.consequential) {
      const outcome = await requestApproval(id, tabId, d);
      if (outcome === 'interrupted') continue; // paused or finished; loop re-checks
      if (outcome === 'rejected') {
        finishTask(id, 'stopped', 'Approval was not granted. Nothing was submitted.');
        return;
      }
    }

    patch((s) => mapTask(s, id, (x) => ({ ...x, progress: d.label, updatedAt: nowIso() })));

    let r: Result;
    if (d.kind === 'open') r = await loadUrl(d.url, 'agent', tabId, 'push', task.allowedSites);
    else if (d.kind === 'click') r = await activateElement(d.ref, 'agent', tabId, task.allowedSites);
    else r = await typeInto(d.ref, d.text, 'agent', tabId);

    const after = getTask(id);
    if (!after || isTerminal(after.status)) return;
    if (after.status === 'paused') continue;
    if (!r.ok) {
      finishTask(id, 'failed', `Step failed: ${r.message ?? 'unknown error'}`);
      return;
    }
    const landed = getTab(tabId);
    if (!landed) {
      finishTask(id, 'stopped', 'The agent’s tab was closed.');
      return;
    }
    const snapAfter = snapshotOf(landed.content, landed.url, landed.title);
    if (!d.verify(snapAfter)) {
      finishTask(id, 'failed', `The expected page was not reached after “${d.label}”. Stopping rather than guessing.`);
      return;
    }
    patch((s) =>
      mapTask(s, id, (x) => ({
        ...x,
        steps: x.steps + 1,
        lastAction: d.label,
        currentUrl: landed.url,
        currentHost: hostOf(landed.url),
        progress: d.label,
        memory: { ...x.memory, ...(d.memory ?? {}) },
        updatedAt: nowIso(),
      })),
    );
    await delay(350);
  }
}

/**
 * Agent tabs are kept after a task ends so the user can read the result. When the
 * limit is reached, the oldest finished agent tab (not the active one) is closed.
 * User-opened tabs are never closed automatically.
 */
function makeRoomForAgentTab(): boolean {
  if (state.tabs.length < MAX_TABS) return true;
  const agentTabIds = new Set(state.tasks.filter((t) => t.tabId && isTerminal(t.status)).map((t) => t.tabId as string));
  const victim = [...state.tabs].reverse().find((t) => agentTabIds.has(t.id) && t.id !== state.activeTabId);
  if (!victim) return false;
  const remaining = state.tabs.filter((t) => t.id !== victim.id);
  patch((s) => addAudit({ ...s, tabs: remaining }, 'system', 'Closed a finished agent tab to make room'));
  return true;
}

function requestApproval(
  id: string,
  tabId: string,
  d: Extract<Decision, { kind: 'click' }>,
): Promise<'approved' | 'rejected' | 'interrupted'> {
  const tab = getTab(tabId);
  const details = [{ label: 'Page', value: redactUrl(tab?.url ?? '') }, ...d.details];
  const effect = d.effect ?? `Performs “${d.action}”.`;
  const approval: Approval = {
    id: uid(),
    action: d.action,
    details,
    effect,
    ref: d.ref,
    fingerprint: fingerprint(tab, d.ref, d.action, details, effect),
  };
  patch((s) =>
    addAudit(
      mapTask(s, id, (x) => ({
        ...x,
        status: 'needs_approval',
        approval,
        progress: `Waiting for your approval: ${d.action}`,
        updatedAt: nowIso(),
      })),
      'agent',
      `Requested approval: ${d.action}`,
    ),
  );
  return new Promise((resolve) => approvalWaiters.set(id, resolve));
}

/** Approve or reject a pending action. Approval binds to the exact page and target (spec §10.6). */
export function decideApproval(taskId: string, approvalId: string, approve: boolean) {
  const t = getTask(taskId);
  if (!t?.approval || t.approval.id !== approvalId || t.status !== 'needs_approval') return;
  const tab = t.tabId ? getTab(t.tabId) : undefined;
  const ap = t.approval;
  let ok = approve;
  // Re-derive the fingerprint from the page as it is now. Any change invalidates the approval.
  if (approve && (!tab || fingerprint(tab, ap.ref, ap.action, ap.details, ap.effect) !== ap.fingerprint)) {
    ok = false;
    patch((s) => addAudit(s, 'system', 'Approval invalidated: the page or target changed.'));
  }
  const action = t.approval.action;
  const waiter = approvalWaiters.get(taskId);
  approvalWaiters.delete(taskId);
  patch((s) =>
    addAudit(
      mapTask(s, taskId, (x) => ({
        ...x,
        status: 'running',
        approval: undefined,
        progress: ok ? `Approved: ${action}` : 'Not approved',
        updatedAt: nowIso(),
      })),
      'human',
      ok ? `Approved: ${action}` : `Rejected: ${action}`,
    ),
  );
  waiter?.(ok ? 'approved' : 'rejected');
}

/** Pause the agent. `takeover` gives the human control until they return it. */
export function pauseTask(id: string, takeover = false) {
  const t = getTask(id);
  if (!t || (t.status !== 'running' && t.status !== 'needs_approval')) return;
  const hadApproval = t.status === 'needs_approval';
  patch((s) =>
    addAudit(
      mapTask(s, id, (x) => ({
        ...x,
        status: 'paused',
        takeover,
        approval: undefined,
        progress: takeover ? 'You have control of the browser' : 'Paused',
        updatedAt: nowIso(),
      })),
      'human',
      takeover ? 'Took control of the browser from the agent' : 'Paused the agent',
    ),
  );
  if (hadApproval) {
    const w = approvalWaiters.get(id);
    approvalWaiters.delete(id);
    w?.('interrupted');
  }
}

/** Resume or return control. The page is revalidated against the task scope first (spec §5.3, §6.5). */
export function resumeTask(id: string): Result {
  const t = getTask(id);
  if (!t || t.status !== 'paused') return { ok: false, message: 'The task is not paused.' };
  const tab = t.tabId ? getTab(t.tabId) : undefined;
  const host = tab ? hostOf(tab.url) : '';
  // Internal pages (home, error) are in scope; sample pages must match the task's allowed sites;
  // external pages are never in scope for agent work.
  const inScope =
    !!tab &&
    (tab.content.kind === 'home' ||
      tab.content.kind === 'error' ||
      (tab.content.kind === 'sample' && checkDestination(tab.url, t.allowedSites) === null));
  if (!tab || !inScope) {
    const msg = `After the handoff the page is outside this task’s allowed sites (${host || 'unknown'}). The task was stopped; nothing else was done.`;
    finishTask(id, 'stopped', msg);
    return { ok: false, message: msg };
  }
  patch((s) =>
    addAudit(
      mapTask(s, id, (x) => ({
        ...x,
        status: 'running',
        takeover: false,
        progress: 'Resumed after handoff',
        currentUrl: tab.url,
        currentHost: hostOf(tab.url) || undefined,
        updatedAt: nowIso(),
      })),
      'agent',
      'Resumed after handoff; page revalidated',
    ),
  );
  const r = resumeWaiters.get(id);
  resumeWaiters.delete(id);
  r?.();
  return { ok: true };
}

export function cancelTask(id: string) {
  finishTask(id, 'stopped', 'Stopped by you. Completed steps are kept.');
}

export function cancelConversationTasks(conversationId: string) {
  state.tasks
    .filter((t) => t.conversationId === conversationId && ACTIVE_STATUSES.includes(t.status))
    .forEach((t) => cancelTask(t.id));
}

/** Global revocation: queued work is dropped and active work stops at the next boundary (spec §6.4). */
export function setAgentAccess(enabled: boolean) {
  patch((s) =>
    addAudit(
      { ...s, agentAccess: enabled },
      'human',
      enabled ? 'Agent browser access turned on' : 'Agent browser access turned off; agent work stopped',
    ),
  );
  if (!enabled) {
    state.tasks
      .filter((t) => ACTIVE_STATUSES.includes(t.status))
      .forEach((t) => finishTask(t.id, 'stopped', 'Browser access was turned off. Nothing further was done.'));
  }
}

function claimForHuman() {
  const active = state.tasks.find((t) => t.status === 'running' || t.status === 'needs_approval');
  if (active) pauseTask(active.id, true);
}

// ── Homepage, history, settings ─────────────────────────────────────────────

export function saveHomepage(markdown: string) {
  patch((s) => addAudit({ ...s, homepage: markdown }, 'human', 'Edited the homepage'));
}
export function resetHomepage() {
  patch((s) => addAudit({ ...s, homepage: DEFAULT_HOMEPAGE }, 'human', 'Reset the homepage to the default'));
}
export function isBookmarked(url: string): boolean {
  return state.bookmarks.some((b) => b.url === url);
}
/** Adds the page to bookmarks, or removes it when already saved. Only http(s) and sample pages can be saved. */
export function toggleBookmark(url: string, title: string) {
  if (!/^(https?:|astra:)/.test(url)) return;
  if (isBookmarked(url)) {
    patch((s) => addAudit({ ...s, bookmarks: s.bookmarks.filter((b) => b.url !== url) }, 'human', 'Removed a bookmark'));
    return;
  }
  const bm: Bookmark = { id: uid(), title: (title || url).slice(0, 200), url, createdAt: new Date().toISOString() };
  patch((s) => addAudit({ ...s, bookmarks: [bm, ...s.bookmarks].slice(0, 200) }, 'human', 'Bookmarked a page'));
}
export function removeBookmark(id: string) {
  patch((s) => addAudit({ ...s, bookmarks: s.bookmarks.filter((b) => b.id !== id) }, 'human', 'Removed a bookmark'));
}
export function clearHistory() {
  patch((s) => addAudit({ ...s, visits: [] }, 'human', 'Cleared browsing history'));
}
export function clearNavError() {
  if (state.navError) patch((s) => ({ ...s, navError: undefined }));
}

// ── Agent selection, downloads and workflow recording ──────────────────────

export function setSelectedAgent(id: string) {
  if (!BROWSER_AGENTS.some((a) => a.id === id)) return;
  patch((s) => ({ ...s, agentId: id }));
}

/** Plain text of the current page, used for downloads. */
export function pageText(tab: Tab): string {
  const c = tab.content;
  const lines: string[] = [tab.title || tab.url, tab.url, ''];
  if (c.kind === 'reader') {
    for (const b of c.blocks) lines.push(b.kind === 'item' ? `- ${b.text}` : b.kind === 'quote' ? `> ${b.text}` : b.text);
  } else if (c.kind === 'sample') {
    for (const e of c.page.elements) if (e.kind === 'heading' || e.kind === 'text') lines.push(e.name);
  }
  return lines.join('\n') + '\n';
}

export function recordDownload(meta: { name: string; bytes: number; sourceUrl: string }) {
  const d: Download = { id: uid(), name: meta.name.slice(0, 200), bytes: meta.bytes, sourceUrl: redactUrl(meta.sourceUrl), at: nowIso() };
  patch((s) => addAudit({ ...s, downloads: [d, ...s.downloads].slice(0, 50) }, 'human', `Downloaded ${d.name}`));
}
export function clearDownloads() {
  patch((s) => addAudit({ ...s, downloads: [] }, 'human', 'Cleared downloads list'));
}

export function setRecorderEnabled(on: boolean) {
  patch((s) => {
    const r = s.recorder;
    const saved = !on && r.steps.length ? [{ id: uid(), name: `Workflow ${r.saved.length + 1}`, steps: r.steps, at: nowIso() }, ...r.saved].slice(0, 20) : r.saved;
    const next = { ...r, enabled: on, status: 'idle' as const, steps: on ? r.steps : [], saved };
    return addAudit({ ...s, recorder: next }, 'human', on ? 'Workflow recording on' : 'Workflow recording off');
  });
}
export function recorderRecord() {
  if (!state.recorder.enabled) return;
  patch((s) => addAudit({ ...s, recorder: { ...s.recorder, status: 'recording' } }, 'human', 'Recording workflow'));
}
export function recorderPause() {
  if (state.recorder.status !== 'recording') return;
  patch((s) => addAudit({ ...s, recorder: { ...s.recorder, status: 'paused' } }, 'human', 'Paused workflow recording'));
}
/** Ends the recording and keeps its steps as a saved workflow draft. */
export function recorderStop() {
  const r = state.recorder;
  if (r.status === 'idle') return;
  patch((s) => {
    const saved = r.steps.length ? [{ id: uid(), name: `Workflow ${r.saved.length + 1}`, steps: r.steps, at: nowIso() }, ...r.saved].slice(0, 20) : r.saved;
    return addAudit({ ...s, recorder: { ...s.recorder, status: 'idle', steps: [], saved } }, 'human', `Stopped recording (${r.steps.length} steps saved as a draft)`);
  });
}
export function recorderStepBack() { goStep(-1); }
export function recorderStepForward() { goStep(1); }

// ── Browser panels from outside the browser (sidebar, BR-016) ─────────────

export type BrowserPanel = 'homepage' | 'history' | 'settings' | 'bookmarks' | 'downloads';
let pendingPanel: BrowserPanel | null = null;
const panelListeners = new Set<(p: BrowserPanel) => void>();

/** Shows the browser and opens one of its dialogs. Works whether or not the browser is mounted. */
export function openBrowserPanel(panel: BrowserPanel) {
  setView('browser');
  pendingPanel = panel;
  panelListeners.forEach((l) => l(panel));
}
export function subscribeBrowserPanel(listener: (p: BrowserPanel) => void): () => void {
  panelListeners.add(listener);
  return () => panelListeners.delete(listener);
}
/** Returns and clears a panel request made while the browser was not mounted. */
export function takePendingPanel(): BrowserPanel | null {
  const p = pendingPanel;
  pendingPanel = null;
  return p;
}

// ── Live activity (BR-017). Counts come from state only; nothing is estimated. ──

export interface ActivityCounts {
  activeAgentTasks: number;
  loadingTabs: number;
  recording: boolean;
}
export function activityCounts(s: BrowserState): ActivityCounts {
  return {
    activeAgentTasks: s.tasks.filter((t) => !isTerminal(t.status)).length,
    loadingTabs: s.tabs.filter((t) => t.loading).length,
    recording: s.recorder.status === 'recording',
  };
}
