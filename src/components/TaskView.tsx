import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Archive, FolderInput, Link2, PanelRight, PanelLeft, Pencil, Pin, Trash2, MoreHorizontal, Square, Lock, Menu as MenuIcon, Sparkles } from 'lucide-react';
import { useStore } from '../store';
import { Artifact, Task, titleFromPrompt } from '../types';
import { navigate } from '../router';
import { answerQuestion, confirmAction, queueOrStart, retryRun, stopTask, isRunActive, kickoff } from '../engine';
import { Composer, Mode, clearDraft, setDraft } from './Composer';
import { Timeline, ProgressCard, PlanSteps } from './Timeline';
import { ArtifactCard, ArtifactPreview } from './Artifacts';
import { Dialog } from './Dialog';
import { EmptyState, Menu, StatusBadge, isLive, toast } from './common';
import { BrowserToolbar } from './BrowserToolbar';
import { BrowserView } from './BrowserView';
import { HomepageDialog, HistoryDialog, BrowserSettingsDialog, BookmarksDialog, DownloadsDialog } from './BrowserDialogs';
import { BrowserActionBar } from './BrowserActionBar';
import { useBrowserState, setView, AgentTask, ACTIVE_STATUSES, startAgentTask, cancelConversationTasks, subscribeBrowserPanel, takePendingPanel } from '../browser/controller';
import { planGoal } from '../browser/agent';

const SUGGESTIONS: { text: string; mode: Mode }[] = [
  { text: 'Explain how a database index speeds up queries, with a simple example', mode: 'chat' },
  { text: 'Research competitor landing pages and summarize the patterns that convert', mode: 'agent' },
  { text: 'Create a 5-slide pitch deck for a community bike-repair cooperative', mode: 'agent' },
  { text: 'Build a spreadsheet tracker for our Q1 hiring pipeline', mode: 'agent' },
  { text: 'Search the web for coffee roasters in Lagos and summarize the top results', mode: 'agent' },
];

type Dialogs = null | 'rename' | 'delete' | 'move' | 'homepage' | 'history' | 'settings' | 'bookmarks' | 'downloads';

/**
 * The unified workspace. One screen holds the browser toolbar, a canvas that
 * shows either the conversation (Chat) or the browser page (Browser), and a
 * composer that expands in Chat and collapses in Browser.
 * With no taskId it is a new conversation.
 */
export function TaskView({ taskId, online, onToggleNav, onOpenDrawer, navCollapsed }: {
  taskId?: string;
  online: boolean;
  onToggleNav: () => void;
  onOpenDrawer: () => void;
  navCollapsed: boolean;
}) {
  const api = useStore();
  const { state } = api;
  const browser = useBrowserState();
  const view = browser.view;
  const task = taskId ? state.tasks.find((t) => t.id === taskId) : undefined;
  const events = useMemo(
    () => (taskId ? state.events.filter((e) => e.taskId === taskId).sort((a, b) => a.sequence - b.sequence) : []),
    [state.events, taskId],
  );
  const artifacts = useMemo(
    () => (taskId ? state.artifacts.filter((a) => a.taskId === taskId && !a.deleted) : []),
    [state.artifacts, taskId],
  );
  const project = task?.projectId ? state.projects.find((p) => p.id === task.projectId) : undefined;
  const parent = task?.parentTaskId ? state.tasks.find((t) => t.id === task.parentTaskId) : undefined;

  const [mode, setMode] = useState<Mode>(task?.mode ?? 'chat');
  const [preview, setPreview] = useState<Artifact | null>(null);
  // Details start open only where there is room beside the conversation; on narrow screens they open as an overlay.
  const [contextOpen, setContextOpen] = useState(() => typeof window !== 'undefined' && window.matchMedia('(min-width: 1100px)').matches);
  const [dialog, setDialog] = useState<Dialogs>(null);
  // Sidebar requests (BR-016): open a browser dialog, whether this view was mounted before or not.
  useEffect(() => {
    const pending = takePendingPanel();
    if (pending) setDialog(pending);
    return subscribeBrowserPanel((p) => { takePendingPanel(); setDialog(p); });
  }, []);
  const [composerKey, setComposerKey] = useState(0);
  const threadRef = useRef<HTMLDivElement>(null);
  const nearBottom = useRef(true);
  const draftKey = task ? `task:${task.id}` : 'new';

  useEffect(() => {
    setMode(task?.mode ?? 'chat');
  }, [task?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const el = threadRef.current;
    if (el && nearBottom.current) el.scrollTop = el.scrollHeight;
  }, [events.length, events[events.length - 1]?.payload?.text, view]);

  // Browser tasks started from this conversation, for the toolbar chip.
  const activeBrowserTask = task ? browser.tasks.find((t) => t.conversationId === task.id && ACTIVE_STATUSES.includes(t.status)) : undefined;
  const browserStatus = task ? browser.tasks.find((t) => t.conversationId === task.id)?.status : undefined;
  useEffect(() => {
    // The conversation status follows its browser task so it never shows "Queued" or "Completed" wrongly.
    if (!task || !browserStatus) return;
    const map: Record<string, Task['status']> = {
      queued: 'queued', running: 'running', paused: 'needs_input', needs_approval: 'needs_input',
      needs_user: 'needs_input', completed: 'completed', failed: 'failed', stopped: 'stopped',
    };
    const next = map[browserStatus];
    if (next && next !== task.status) api.setStatus(task.id, next);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [browserStatus, task?.id]);
  const linkedAgentTask: AgentTask | undefined = task
    ? browser.tasks.find((t) => t.conversationId === task.id && ACTIVE_STATUSES.includes(t.status)) ??
      browser.tasks.find((t) => t.conversationId === task.id)
    : undefined;

  if (taskId && !task) {
    return (
      <div className="main"><div className="page"><div className="page-inner">
        <EmptyState
          title="Task not found"
          body="This task doesn't exist or isn't available in your workspace. Check the link, or open your task list."
          action={<button className="btn primary" onClick={() => navigate({ name: 'tasks' })}>Go to Tasks</button>}
        />
      </div></div></div>
    );
  }

  const live = !!task && isLive(task.status);
  const awaiting = task?.status === 'needs_input';
  const lastPlan = [...events].reverse().find((e) => e.type === 'plan_update');

  const onSend = (text: string, attachments: any[], m: Mode, fromBrowser = false) => {
    // In the browser, every message instructs the selected connected agent.
    if (fromBrowser && view === 'browser' && attachments.length === 0 && text && !(planGoal(text).intent !== 'unknown')) {
      return toast('Astra can’t plan that in the browser yet. Try “search the web for …”, “order … from the shop”, or “sign in”.', 'error');
    }
    // Browser goals (search, order, sign in) run as an identity-bound browser task
    // and appear as a card in this conversation (spec §6.1).
    const isBrowserGoal = !!text && attachments.length === 0 && (m === 'agent' || fromBrowser) && planGoal(text).intent !== 'unknown';
    if (isBrowserGoal) {
      if (!online) return toast('You are offline. Reconnect to start a browser task.', 'error');
      if (task && task.status === 'needs_input') {
        // An open question takes priority over a new browser goal.
        const q = [...events].reverse().find((e) => e.type === 'question' && e.payload.answer === undefined);
        if (q) return answerQuestion(task.id, q.id, text);
      }
      let conversationId = task?.id;
      if (!task) {
        conversationId = api.createTask({ title: titleFromPrompt(text), mode: 'agent', prompt: text }).id;
        clearDraft('new');
      } else {
        api.addEvent(task.id, 'user_message', { text });
        clearDraft(draftKey);
      }
      const res = startAgentTask({ conversationId, goal: text, agentId: browser.agentId });
      if ('error' in res) {
        api.addEvent(conversationId!, 'status_update', { label: res.error });
      } else {
        api.addEvent(conversationId!, 'browser_task', { browserTaskId: res.id });
      }
      if (!task) navigate({ name: 'task', id: conversationId! });
      return;
    }
    if (task && activeBrowserTask && !(task.status === 'needs_input' && [...events].some((e) => e.type === 'question' && e.payload.answer === undefined))) {
      // The browser task owns the conversation until it finishes. Don't start a second run.
      api.addEvent(task.id, 'user_message', { text });
      api.addEvent(task.id, 'status_update', { label: 'Astra is busy in the browser. Your message was saved; send it again after the browser task finishes or stop it.' });
      clearDraft(draftKey);
      return;
    }
    setView('chat');
    if (!task) {
      if (!online) return toast('You are offline. Reconnect to start a task.', 'error');
      const created = api.createTask({
        title: titleFromPrompt(text || attachments.map((a) => a.name).join(', ')),
        mode: m,
        prompt: text || `Attached: ${attachments.map((a) => a.name).join(', ')}`,
        attachments,
      });
      clearDraft('new');
      kickoff(api, created.id, m, text, attachments);
      navigate({ name: 'task', id: created.id });
      return;
    }
    if (live && !awaiting) {
      queueOrStart(api, task.id, task.mode, text, attachments);
      return;
    }
    if (task.status === 'completed' || task.status === 'stopped' || task.status === 'failed') {
      api.updateTask(task.id, { mode: m });
      queueOrStart(api, task.id, m, text, attachments);
      return;
    }
    if (awaiting) {
      const q = [...events].reverse().find((e) => e.type === 'question' && e.payload.answer === undefined);
      if (q) {
        answerQuestion(task.id, q.id, text);
        return;
      }
    }
    queueOrStart(api, task.id, m, text, attachments);
  };

  const onStop = () => {
    if (!task) return;
    stopTask(api, task.id);
    cancelConversationTasks(task.id);
    toast('Task stopped. Completed work is saved.');
  };

  const onAnswer = (eventId: string, value: string | string[]) => {
    if (!online) return toast('You are offline. Reconnect to answer.', 'error');
    answerQuestion(task!.id, eventId, value);
  };

  const onConfirm = (eventId: string, approved: boolean) => {
    if (!online) return toast('You are offline. Reconnect to confirm.', 'error');
    confirmAction(task!.id, eventId, approved);
  };

  const onRetry = () => {
    if (!task) return;
    if (!online) return toast('You are offline. Reconnect to retry.', 'error');
    retryRun(api, task.id, task.mode);
  };

  const onEditPrompt = (text: string) => {
    setDraft(draftKey, text);
    setComposerKey((k) => k + 1);
  };

  const rename = (name: string) => {
    if (!task) return;
    api.updateTask(task.id, { title: name });
    setDialog(null);
    toast('Task renamed');
  };

  const copyLink = () => {
    if (!task) return;
    const url = `${window.location.origin}${window.location.pathname}#/task/${task.id}`;
    navigator.clipboard?.writeText(url).then(() => toast('Link copied'), () => toast('Could not copy link', 'error'));
  };

  const headerMenu = task ? [
    { label: 'Rename', icon: <Pencil size={16} />, onSelect: () => setDialog('rename') },
    { label: 'Move to project', icon: <FolderInput size={16} />, onSelect: () => setDialog('move') },
    { label: task.pinned ? 'Unpin' : 'Pin', icon: <Pin size={16} />, onSelect: () => { api.updateTask(task.id, { pinned: !task.pinned }); toast(task.pinned ? 'Unpinned' : 'Pinned'); } },
    { label: 'Copy link', icon: <Link2 size={16} />, onSelect: copyLink },
    { label: task.archived ? 'Unarchive' : 'Archive', icon: <Archive size={16} />, onSelect: () => { api.updateTask(task.id, { archived: !task.archived }); toast(task.archived ? 'Restored from archive' : 'Archived'); } },
    { label: 'Delete', icon: <Trash2 size={16} />, onSelect: () => setDialog('delete'), danger: true },
  ] : [];

  const conversation = (
    <div className="thread-scroll" ref={threadRef} onScroll={(e) => {
      const el = e.currentTarget;
      nearBottom.current = el.scrollHeight - el.scrollTop - el.clientHeight < 120;
    }}>
      <div className="thread" aria-label="Conversation">
        {!task && (
          <div className="new-hero">
            <h1 style={{ fontSize: 26, marginBottom: 10 }}>What can I help you with?</h1>
            <p className="muted" style={{ marginBottom: 18 }}>
              Ask a quick question in <strong>Chat</strong>, or switch to <strong>Agent</strong> for research, documents, decks, spreadsheets, and browser tasks.
            </p>
            <div className="suggestions" aria-label="Example prompts">
              {SUGGESTIONS.map((s) => (
                <button key={s.text} className="suggestion" onClick={() => {
                  setDraft('new', s.text);
                  setMode(s.mode);
                  setComposerKey((k) => k + 1);
                }}>
                  <span className="tiny" style={{ display: 'block', marginBottom: 4 }}>{s.mode === 'agent' ? 'Agent' : 'Chat'}</span>
                  <span className="small">{s.text}</span>
                </button>
              ))}
            </div>
          </div>
        )}
        {task && task.status === 'stopped' && (
          <div className="card" role="status" style={{ fontSize: 14 }}>
            <strong>Stopped.</strong> Completed messages and files are kept. Send a message to continue this work.
          </div>
        )}
        {task && (
          <Timeline
            task={task}
            events={events}
            artifacts={artifacts}
            onOpenArtifact={setPreview}
            onAnswer={onAnswer}
            onConfirm={onConfirm}
            onRetry={onRetry}
            onEditPrompt={onEditPrompt}
          />
        )}
        {task && live && !awaiting && <ProgressCard task={task} events={events} onStop={onStop} />}
        {awaiting && (
          <p className="small" style={{ color: 'var(--warning)', fontWeight: 600 }} role="status">
            Waiting for your response above.
          </p>
        )}
      </div>
    </div>
  );

  return (
    <div className="main" style={{ flexDirection: 'row' }}>
      <div className="grow workspace-col">
        <header className="topbar">
          <button className="btn icon touch ghost menu-btn" onClick={onOpenDrawer} aria-label="Open navigation">
            <MenuIcon size={18} />
          </button>
          <button className="btn icon touch ghost hide-sm" onClick={onToggleNav} aria-label={navCollapsed ? 'Show navigation' : 'Hide navigation'}>
            <PanelLeft size={18} />
          </button>
          <div className="grow" style={{ minWidth: 0 }}>
            {task && project && (
              <div className="breadcrumb hide-sm">
                <a href="#/tasks" style={{ color: 'inherit' }}>Tasks</a> / <a href="#/projects" style={{ color: 'inherit' }}>{project.name}</a>
              </div>
            )}
            <div className="row" style={{ minWidth: 0 }}>
              <span className="task-title truncate">{task ? task.title : 'New task'}</span>
              {task && <StatusBadge status={task.status} />}
            </div>
          </div>
          {task && live && !awaiting && (
            <button className="btn small danger" onClick={onStop}><Square size={13} fill="currentColor" /> Stop</button>
          )}
          {task && (
            <button className="btn icon touch ghost" onClick={() => setContextOpen((o) => !o)} aria-label={contextOpen ? 'Hide details panel' : 'Show details panel'} aria-expanded={contextOpen}>
              <PanelRight size={18} />
            </button>
          )}
          {task && (
            <Menu
              label="Task actions"
              items={headerMenu}
              trigger={({ onClick, expanded }) => (
                <button className="btn icon touch ghost" onClick={onClick} aria-label="Task actions" aria-haspopup="menu" aria-expanded={expanded}>
                  <MoreHorizontal size={18} />
                </button>
              )}
            />
          )}
        </header>

        <BrowserToolbar
          view={view}
          agentTask={linkedAgentTask}
          onShowBrowser={() => setView('browser')}
          onDialog={(name) => setDialog(name)}
        />

        {!online && <div className="offline-banner" role="status">You're offline. Sample pages still work; sending, answers, and external sites are paused.</div>}

        <div className="canvas">
          {view === 'browser' ? (
            <BrowserView onEditHomepage={() => setDialog('homepage')} />
          ) : (
            conversation
          )}
        </div>

        <div style={{ borderTop: '1px solid var(--border)' }}>
            <Composer
              key={`${draftKey}:${composerKey}`}
              topBar={view === 'browser' ? <BrowserActionBar /> : undefined}
              draftKey={draftKey}
              mode={mode}
              onModeChange={setMode}
              modeLocked={live && !awaiting}
              offline={!online}
              autoFocus={!task}
              placeholder={
                awaiting ? 'Type a custom answer to the question above…'
                  : live ? 'Add a note — it will run after the current step…'
                  : task ? 'Continue this work…'
                  : mode === 'agent' ? 'Describe the work you want done…' : 'Ask anything…'
              }
              onSend={(text, attachments, m) => onSend(text, attachments, m, view === 'browser')}
              footerHint={
                live && !awaiting ? (
                  <span className="row" style={{ justifyContent: 'center' }}>
                    <Lock size={12} /> Mode is fixed while this task runs. Messages queue until the current run finishes.
                  </span>
                ) : undefined
              }
            />
        </div>
      </div>

      {task && contextOpen && (
        <aside className="context" aria-label="Task details">
          <section>
            <h3>Plan</h3>
            {lastPlan ? <PlanSteps steps={lastPlan.payload.steps ?? []} /> : <p className="small muted">No plan yet.</p>}
          </section>
          <section>
            <h3>Files ({artifacts.length})</h3>
            {artifacts.length === 0 && <p className="small muted">Files this task produces appear here.</p>}
            <div className="stack" style={{ gap: 8 }}>
              {artifacts.map((a) => (
                <ArtifactCard key={a.id} artifact={a} onOpen={() => setPreview(a)} />
              ))}
            </div>
          </section>
          <section>
            <h3>Details</h3>
            <dl className="confirm-detail" style={{ gridTemplateColumns: '90px 1fr' }}>
              <dt>Status</dt><dd><StatusBadge status={task.status} /></dd>
              <dt>Mode</dt><dd>{task.mode === 'agent' ? 'Agent' : 'Chat'}</dd>
              <dt>Project</dt><dd>{project ? <a href="#/projects">{project.name}</a> : 'None'}</dd>
              <dt>Created</dt><dd>{new Date(task.createdAt).toLocaleString()}</dd>
              <dt>Updated</dt><dd>{new Date(task.updatedAt).toLocaleString()}</dd>
              {parent && <><dt>Continued from</dt><dd><a href={`#/task/${parent.id}`}>{parent.title}</a></dd></>}
            </dl>
          </section>
        </aside>
      )}

      {preview && <ArtifactPreview artifact={preview} onClose={() => setPreview(null)} />}

      {dialog === 'homepage' && <HomepageDialog onClose={() => setDialog(null)} />}
      {dialog === 'history' && <HistoryDialog onClose={() => setDialog(null)} />}
      {dialog === 'settings' && <BrowserSettingsDialog onClose={() => setDialog(null)} />}
      {dialog === 'bookmarks' && <BookmarksDialog onClose={() => setDialog(null)} />}
      {dialog === 'downloads' && <DownloadsDialog onClose={() => setDialog(null)} />}

      {task && dialog === 'rename' && (
        <RenameDialog initial={task.title} onClose={() => setDialog(null)} onSave={rename} />
      )}
      {task && dialog === 'move' && (
        <MoveDialog
          current={task.projectId}
          onClose={() => setDialog(null)}
          onSave={(projectId) => {
            api.updateTask(task.id, { projectId });
            setDialog(null);
            toast(projectId ? 'Moved to project' : 'Removed from project');
          }}
        />
      )}
      {task && dialog === 'delete' && (
        <Dialog
          title="Delete this task?"
          onClose={() => setDialog(null)}
          footer={
            <>
              <button className="btn" onClick={() => setDialog(null)}>Cancel</button>
              <button
                className="btn danger"
                style={{ background: 'var(--error)', color: '#fff', borderColor: 'var(--error)' }}
                onClick={() => {
                  if (isRunActive(task.id)) stopTask(api, task.id);
                  cancelConversationTasks(task.id);
                  api.deleteTask(task.id);
                  setDialog(null);
                  toast('Task deleted');
                  navigate({ name: 'new' });
                }}
              >
                Delete task
              </button>
            </>
          }
        >
          <p className="small muted">This removes the conversation and its files from your workspace. This can't be undone.</p>
        </Dialog>
      )}
    </div>
  );
}

export function RenameDialog({ initial, onSave, onClose }: { initial: string; onSave: (v: string) => void; onClose: () => void }) {
  const [v, setV] = useState(initial);
  const err = v.trim().length === 0 ? 'Title can\u2019t be empty.' : v.length > 120 ? 'Keep it under 120 characters.' : '';
  return (
    <Dialog
      title="Rename task"
      onClose={onClose}
      footer={
        <>
          <button className="btn" onClick={onClose}>Cancel</button>
          <button className="btn primary" disabled={!!err} onClick={() => onSave(v.trim())}>Save</button>
        </>
      }
    >
      <div className="field">
        <label htmlFor="rename-input">Title</label>
        <input
          id="rename-input"
          className="input"
          value={v}
          aria-invalid={!!err}
          aria-describedby="rename-err"
          onChange={(e) => setV(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && !err && onSave(v.trim())}
        />
        <span id="rename-err" className="error-text">{err}</span>
      </div>
    </Dialog>
  );
}

export function MoveDialog({ current, onSave, onClose }: { current?: string; onSave: (id?: string) => void; onClose: () => void }) {
  const { state } = useStore();
  const [sel, setSel] = useState(current ?? '');
  return (
    <Dialog
      title="Move to project"
      onClose={onClose}
      footer={
        <>
          <button className="btn" onClick={onClose}>Cancel</button>
          <button className="btn primary" onClick={() => onSave(sel || undefined)}>Move</button>
        </>
      }
    >
      <div className="field">
        <label htmlFor="move-select">Project</label>
        <select id="move-select" className="select" value={sel} onChange={(e) => setSel(e.target.value)}>
          <option value="">No project</option>
          {state.projects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
        </select>
      </div>
    </Dialog>
  );
}

