import React, { useMemo, useState } from 'react';
import { Archive, Pin, Search, Trash2, FolderInput, Link2, Pencil, MoreHorizontal, ListChecks, Plus, AlertCircle } from 'lucide-react';
import { useStore } from '../store';
import { Task, timeAgo, titleFromPrompt } from '../types';
import { navigate } from '../router';
import { stopTask, isRunActive } from '../engine';
import { EmptyState, LoadingRows, Menu, OfflineNotice, StatusBadge, isLive, toast, useLoading } from '../components/common';
import { Dialog } from '../components/Dialog';
import { RenameDialog, MoveDialog } from '../components/TaskView';

type StatusFilter = 'all' | 'active' | 'needs_input' | 'completed' | 'failed' | 'stopped' | 'archived';
type Sort = 'recent' | 'created' | 'title';
interface Filters { q: string; status: StatusFilter; project: string; range: 'any' | 'today' | '7d' | '30d'; sort: Sort }

const KEY = 'astra-task-filters';
const DEFAULTS: Filters = { q: '', status: 'all', project: '', range: 'any', sort: 'recent' };

// Filters persist for the browser session so returning to the list keeps the user's query.
function loadFilters(): Filters {
  try {
    return { ...DEFAULTS, ...JSON.parse(sessionStorage.getItem(KEY) ?? '{}') };
  } catch {
    return DEFAULTS;
  }
}

const STATUS_CHIPS: { id: StatusFilter; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'active', label: 'Active' },
  { id: 'needs_input', label: 'Needs input' },
  { id: 'completed', label: 'Completed' },
  { id: 'failed', label: 'Failed' },
  { id: 'stopped', label: 'Stopped' },
  { id: 'archived', label: 'Archived' },
];

export function TasksPage({ online }: { online: boolean }) {
  const api = useStore();
  const { state } = api;
  const loading = useLoading();
  const [filters, setFilters] = useState<Filters>(loadFilters);
  const [selected, setSelected] = useState<string[]>([]);
  const [confirmDelete, setConfirmDelete] = useState<Task | null>(null);
  const [renaming, setRenaming] = useState<Task | null>(null);
  const [moving, setMoving] = useState<Task | null>(null);
  const [bulkMove, setBulkMove] = useState(false);

  const update = (patch: Partial<Filters>) => {
    const next = { ...filters, ...patch };
    setFilters(next);
    sessionStorage.setItem(KEY, JSON.stringify(next));
  };

  const artifactsByTask = useMemo(() => {
    const m = new Map<string, string>();
    state.artifacts.filter((a) => !a.deleted).forEach((a) => m.set(a.taskId, `${m.get(a.taskId) ?? ''} ${a.name}`));
    return m;
  }, [state.artifacts]);

  const promptsByTask = useMemo(() => {
    const m = new Map<string, string>();
    state.events.forEach((e) => {
      if (e.type === 'user_message') m.set(e.taskId, `${m.get(e.taskId) ?? ''} ${e.payload.text ?? ''}`);
    });
    return m;
  }, [state.events]);

  const projectName = (id?: string) => state.projects.find((p) => p.id === id)?.name ?? '';

  const matchesStatus = (t: Task) => {
    switch (filters.status) {
      case 'all': return !t.archived;
      case 'archived': return !!t.archived;
      case 'active': return !t.archived && (isLive(t.status));
      default: return !t.archived && t.status === filters.status;
    }
  };

  const filtered = useMemo(() => {
    const q = filters.q.trim().toLowerCase();
    const now = Date.now();
    const rangeMs = { any: Infinity, today: 86400000, '7d': 7 * 86400000, '30d': 30 * 86400000 }[filters.range];
    let list = state.tasks.filter((t) => {
      if (!matchesStatus(t)) return false;
      if (filters.project && t.projectId !== filters.project) return false;
      if (now - new Date(t.updatedAt).getTime() > rangeMs) return false;
      if (q) {
        const hay = `${t.title} ${promptsByTask.get(t.id) ?? ''} ${projectName(t.projectId)} ${artifactsByTask.get(t.id) ?? ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
    list = list.sort((a, b) => {
      if (filters.sort === 'title') return a.title.localeCompare(b.title);
      if (filters.sort === 'created') return b.createdAt.localeCompare(a.createdAt);
      return b.updatedAt.localeCompare(a.updatedAt);
    });
    // Pinned first in recent-activity sort only.
    if (filters.sort === 'recent') list = [...list.filter((t) => t.pinned), ...list.filter((t) => !t.pinned)];
    return list;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.tasks, state.projects, filters, promptsByTask, artifactsByTask]);

  const needsInput = filtered.filter((t) => t.status === 'needs_input');
  const others = filtered.filter((t) => t.status !== 'needs_input');
  const hasAnyTasks = state.tasks.length > 0;
  const filtersActive = filters.q || filters.status !== 'all' || filters.project || filters.range !== 'any';

  const toggleSel = (id: string) => setSelected((s) => (s.includes(id) ? s.filter((x) => x !== id) : [...s, id]));

  const deleteTask = (t: Task) => {
    if (isRunActive(t.id)) stopTask(api, t.id);
    api.deleteTask(t.id);
    setSelected((s) => s.filter((x) => x !== t.id));
    toast('Task deleted');
  };

  const bulkArchive = () => {
    selected.forEach((id) => api.updateTask(id, { archived: true }));
    toast(`Archived ${selected.length} task${selected.length === 1 ? '' : 's'}`);
    setSelected([]);
  };

  const row = (t: Task) => {
    const live = isLive(t.status);
    const menu = [
      { label: 'Open', icon: <ListChecks size={16} />, onSelect: () => navigate({ name: 'task', id: t.id }) },
      { label: 'Rename', icon: <Pencil size={16} />, onSelect: () => setRenaming(t) },
      { label: 'Move to project', icon: <FolderInput size={16} />, onSelect: () => setMoving(t) },
      { label: t.pinned ? 'Unpin' : 'Pin', icon: <Pin size={16} />, onSelect: () => api.updateTask(t.id, { pinned: !t.pinned }) },
      { label: 'Copy link', icon: <Link2 size={16} />, onSelect: () => navigator.clipboard?.writeText(`${location.origin}${location.pathname}#/task/${t.id}`).then(() => toast('Link copied')) },
      { label: t.archived ? 'Unarchive' : 'Archive', icon: <Archive size={16} />, onSelect: () => { api.updateTask(t.id, { archived: !t.archived }); toast(t.archived ? 'Restored' : 'Archived'); } },
      { label: 'Delete', icon: <Trash2 size={16} />, onSelect: () => setConfirmDelete(t), danger: true },
    ];
    const checked = selected.includes(t.id);
    return (
      <div key={t.id} className="list-row" data-status={t.status} style={t.status === 'needs_input' ? { background: 'var(--warning-soft)' } : undefined}>
        <input
          type="checkbox"
          checked={checked}
          onChange={() => toggleSel(t.id)}
          aria-label={`Select ${t.title}`}
          style={{ width: 18, height: 18, flex: '0 0 18px' }}
        />
        <button
          className="main"
          style={{ textAlign: 'left', background: 'none', border: 0, padding: 0, minWidth: 0, cursor: 'pointer' }}
          onClick={() => navigate({ name: 'task', id: t.id })}
        >
          <span className="title truncate">
            {t.pinned && <span aria-label="Pinned">📌 </span>}
            {t.title}
          </span>
          <span className="sub">
            {projectName(t.projectId) ? `${projectName(t.projectId)} · ` : ''}
            {t.mode === 'agent' ? 'Agent' : 'Chat'} · {live ? `Updated ${timeAgo(t.updatedAt)} · live` : `Updated ${timeAgo(t.updatedAt)}`}
          </span>
        </button>
        <StatusBadge status={t.status} />
        <Menu
          label={`Actions for ${t.title}`}
          items={menu}
          trigger={({ onClick, expanded }) => (
            <button className="btn icon touch ghost" onClick={onClick} aria-label={`Actions for ${t.title}`} aria-haspopup="menu" aria-expanded={expanded}>
              <MoreHorizontal size={18} />
            </button>
          )}
        />
      </div>
    );
  };

  return (
    <div className="page">
      <div className="page-inner">
        <div className="page-head">
          <div className="grow">
            <h1>Tasks</h1>
            <p className="muted small">Resume active work, answer questions, and review finished results.</p>
          </div>
          <button className="btn primary" onClick={() => navigate({ name: 'new' })}><Plus size={16} /> New task</button>
        </div>

        {!online && <OfflineNotice what="Task list shows saved data; actions that change tasks are still saved locally." />}

        <div className="toolbar">
          <div className="search">
            <Search size={16} aria-hidden="true" />
            <input
              className="input"
              type="search"
              placeholder="Search titles, prompts, projects, files"
              aria-label="Search tasks"
              value={filters.q}
              onChange={(e) => update({ q: e.target.value })}
            />
          </div>
          <select className="select" aria-label="Project" value={filters.project} onChange={(e) => update({ project: e.target.value })}>
            <option value="">All projects</option>
            {state.projects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select>
          <select className="select" aria-label="Date range" value={filters.range} onChange={(e) => update({ range: e.target.value as Filters['range'] })}>
            <option value="any">Any time</option>
            <option value="today">Last 24 hours</option>
            <option value="7d">Last 7 days</option>
            <option value="30d">Last 30 days</option>
          </select>
          <select className="select" aria-label="Sort" value={filters.sort} onChange={(e) => update({ sort: e.target.value as Sort })}>
            <option value="recent">Recent activity</option>
            <option value="created">Created date</option>
            <option value="title">Title</option>
          </select>
        </div>

        <div className="filters" role="group" aria-label="Filter by status">
          {STATUS_CHIPS.map((c) => (
            <button key={c.id} className="chip" aria-pressed={filters.status === c.id} onClick={() => update({ status: c.id })}>
              {c.id === 'needs_input' && <AlertCircle size={14} aria-hidden="true" />}
              {c.label}
            </button>
          ))}
        </div>

        {selected.length > 0 && (
          <div className="card row between" role="region" aria-label="Bulk actions" style={{ marginBottom: 12, position: 'sticky', top: 0, zIndex: 5 }}>
            <span className="small"><strong>{selected.length}</strong> selected</span>
            <div className="row">
              <button className="btn small" onClick={bulkArchive}><Archive size={14} /> Archive</button>
              <button className="btn small" onClick={() => setBulkMove(true)}><FolderInput size={14} /> Move to project</button>
              <button className="btn small ghost" onClick={() => setSelected([])}>Clear</button>
            </div>
          </div>
        )}

        {loading ? (
          <LoadingRows n={5} />
        ) : !hasAnyTasks ? (
          <EmptyState
            icon={<ListChecks size={28} aria-hidden="true" />}
            title="No tasks yet"
            body="Start a conversation in Chat, or switch to Agent for longer work. Everything you start shows up here."
            action={<button className="btn primary" onClick={() => navigate({ name: 'new' })}>Start a task</button>}
          />
        ) : filtered.length === 0 ? (
          <EmptyState
            icon={<Search size={28} aria-hidden="true" />}
            title="No tasks match these filters"
            body="Try a different search term or status."
            action={
              filtersActive ? (
                <button className="btn" onClick={() => update({ ...DEFAULTS })}>Clear filters</button>
              ) : undefined
            }
          />
        ) : (
          <>
            {needsInput.length > 0 && (
              <>
                <div className="list-section" id="needs-input-heading">Needs input · {needsInput.length}</div>
                <div className="list" role="list" aria-labelledby="needs-input-heading">{needsInput.map(row)}</div>
              </>
            )}
            {others.length > 0 && (
              <>
                {needsInput.length > 0 && <div className="list-section">All tasks</div>}
                <div className="list" role="list">{others.map(row)}</div>
              </>
            )}
          </>
        )}
      </div>

      {renaming && (
        <RenameDialog
          initial={renaming.title}
          onClose={() => setRenaming(null)}
          onSave={(v) => { api.updateTask(renaming.id, { title: v }); setRenaming(null); toast('Renamed'); }}
        />
      )}
      {moving && (
        <MoveDialog
          current={moving.projectId}
          onClose={() => setMoving(null)}
          onSave={(projectId) => { api.updateTask(moving.id, { projectId }); setMoving(null); toast('Moved'); }}
        />
      )}
      {bulkMove && (
        <MoveDialog
          onClose={() => setBulkMove(false)}
          onSave={(projectId) => {
            selected.forEach((id) => api.updateTask(id, { projectId }));
            toast(`Moved ${selected.length} task${selected.length === 1 ? '' : 's'}`);
            setSelected([]);
            setBulkMove(false);
          }}
        />
      )}
      {confirmDelete && (
        <Dialog
          title="Delete task?"
          onClose={() => setConfirmDelete(null)}
          footer={
            <>
              <button className="btn" onClick={() => setConfirmDelete(null)}>Cancel</button>
              <button className="btn" style={{ background: 'var(--error)', color: '#fff', borderColor: 'var(--error)' }} onClick={() => { deleteTask(confirmDelete); setConfirmDelete(null); }}>Delete</button>
            </>
          }
        >
          <p className="small muted">“{titleFromPrompt(confirmDelete.title)}” and its files will be removed. This can't be undone.</p>
        </Dialog>
      )}
    </div>
  );
}

