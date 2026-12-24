import React, { useMemo, useState } from 'react';
import { Bot, Download, FileText, FolderKanban, Files as FilesIcon, Grid, List, Pencil, Plus, Search, Timer, Trash2, Plug, Link2, Eye, FolderInput } from 'lucide-react';
import { useStore } from '../store';
import { Artifact, KIND_LABEL, Project, Automation, timeAgo, formatBytes } from '../types';
import { navigate } from '../router';
import { ArtifactCard, ArtifactPreview, previewable } from '../components/Artifacts';
import { Dialog } from '../components/Dialog';
import { EmptyState, LoadingRows, Menu, OfflineNotice, toast, useLoading, formatSize } from '../components/common';
import { downloadArtifact } from '../artifacts';

// ── Projects ───────────────────────────────────────────────────────────────

export function ProjectsPage({ online }: { online: boolean }) {
  const api = useStore();
  const { state } = api;
  const loading = useLoading();
  const [editing, setEditing] = useState<Project | 'new' | null>(null);
  const [deleting, setDeleting] = useState<Project | null>(null);

  return (
    <div className="page"><div className="page-inner">
      <div className="page-head">
        <div className="grow">
          <h1>Projects</h1>
          <p className="muted small">Group related tasks and share instructions across them.</p>
        </div>
        <button className="btn primary" onClick={() => setEditing('new')}><Plus size={16} /> New project</button>
      </div>
      {!online && <OfflineNotice what="You can review projects, but creating or editing is paused." />}
      {loading ? <LoadingRows n={3} /> : state.projects.length === 0 ? (
        <EmptyState icon={<FolderKanban size={28} />} title="No projects yet" body="Projects keep related tasks together and apply shared instructions to new work." action={<button className="btn primary" onClick={() => setEditing('new')}>Create a project</button>} />
      ) : (
        <div className="stack">
          {state.projects.map((p) => {
            const tasks = state.tasks.filter((t) => t.projectId === p.id && !t.archived);
            return (
              <section key={p.id} className="card" aria-labelledby={`p-${p.id}`}>
                <div className="row between" style={{ alignItems: 'flex-start' }}>
                  <div className="grow" style={{ minWidth: 0 }}>
                    <h2 id={`p-${p.id}`} style={{ fontSize: 17 }}>{p.name}</h2>
                    {p.description && <p className="small muted" style={{ marginTop: 4 }}>{p.description}</p>}
                    {p.instructions && <p className="tiny" style={{ marginTop: 6 }}><strong>Instructions:</strong> {p.instructions}</p>}
                  </div>
                  <div className="row">
                    <button className="btn small" onClick={() => setEditing(p)} disabled={!online}><Pencil size={14} /> Edit</button>
                    <button className="btn small danger" onClick={() => setDeleting(p)} disabled={!online} aria-label={`Delete ${p.name}`}><Trash2 size={14} /></button>
                  </div>
                </div>
                <div className="list" style={{ marginTop: 12 }}>
                  {tasks.length === 0 && <div className="list-row small muted">No tasks in this project yet.</div>}
                  {tasks.map((t) => (
                    <button key={t.id} className="list-row" style={{ width: '100%', background: 'none', border: 0, textAlign: 'left', cursor: 'pointer' }} onClick={() => navigate({ name: 'task', id: t.id })}>
                      <span className="main truncate">{t.title}</span>
                      <span className="tiny">{t.status === 'needs_input' ? 'Needs input · ' : ''}{timeAgo(t.updatedAt)}</span>
                    </button>
                  ))}
                </div>
              </section>
            );
          })}
        </div>
      )}

      {editing && (
        <ProjectDialog
          project={editing === 'new' ? undefined : editing}
          onClose={() => setEditing(null)}
          onSave={(v) => {
            if (editing === 'new') api.addProject(v);
            else api.updateProject(editing.id, v);
            setEditing(null);
            toast(editing === 'new' ? 'Project created' : 'Project saved');
          }}
        />
      )}
      {deleting && (
        <Dialog
          title={`Delete “${deleting.name}”?`}
          onClose={() => setDeleting(null)}
          footer={
            <>
              <button className="btn" onClick={() => setDeleting(null)}>Cancel</button>
              <button className="btn" style={{ background: 'var(--error)', color: '#fff', borderColor: 'var(--error)' }} onClick={() => { api.deleteProject(deleting.id); setDeleting(null); toast('Project deleted. Its tasks were kept.'); }}>Delete project</button>
            </>
          }
        >
          <p className="small muted">Tasks in this project are kept and become unassigned.</p>
        </Dialog>
      )}
    </div></div>
  );
}

function ProjectDialog({ project, onSave, onClose }: {
  project?: Project;
  onSave: (v: { name: string; description?: string; instructions?: string }) => void;
  onClose: () => void;
}) {
  const [name, setName] = useState(project?.name ?? '');
  const [description, setDescription] = useState(project?.description ?? '');
  const [instructions, setInstructions] = useState(project?.instructions ?? '');
  const err = !name.trim() ? 'Give the project a name.' : name.length > 80 ? 'Keep the name under 80 characters.' : '';
  return (
    <Dialog
      title={project ? 'Edit project' : 'New project'}
      onClose={onClose}
      footer={
        <>
          <button className="btn" onClick={onClose}>Cancel</button>
          <button className="btn primary" disabled={!!err} onClick={() => onSave({ name: name.trim(), description: description.trim(), instructions: instructions.trim() })}>Save</button>
        </>
      }
    >
      <div className="field">
        <label htmlFor="pname">Name</label>
        <input id="pname" className="input" value={name} aria-invalid={!!err} aria-describedby="pname-err" onChange={(e) => setName(e.target.value)} />
        <span id="pname-err" className="error-text">{name ? err : ''}</span>
      </div>
      <div className="field">
        <label htmlFor="pdesc">Description</label>
        <input id="pdesc" className="input" value={description} onChange={(e) => setDescription(e.target.value)} />
      </div>
      <div className="field">
        <label htmlFor="pinst">Shared instructions</label>
        <textarea id="pinst" className="textarea" value={instructions} onChange={(e) => setInstructions(e.target.value)} placeholder="e.g. Use British spelling and keep summaries under 200 words." />
      </div>
    </Dialog>
  );
}

// ── Files ──────────────────────────────────────────────────────────────────

type TypeFilter = 'all' | 'document' | 'presentation' | 'spreadsheet' | 'web' | 'data' | 'image';
const TYPE_GROUP: Record<Artifact['kind'], TypeFilter> = {
  markdown: 'document', docx: 'document', pptx: 'presentation', xlsx: 'spreadsheet', csv: 'data', html: 'web', image: 'image', text: 'document',
};

export function FilesPage({ online }: { online: boolean }) {
  const api = useStore();
  const { state } = api;
  const loading = useLoading();
  const [q, setQ] = useState('');
  const [type, setType] = useState<TypeFilter>('all');
  const [project, setProject] = useState('');
  const [view, setView] = useState<'list' | 'grid'>('list');
  const [preview, setPreview] = useState<Artifact | null>(null);
  const [renaming, setRenaming] = useState<Artifact | null>(null);
  const [moving, setMoving] = useState<Artifact | null>(null);
  const [deleting, setDeleting] = useState<Artifact | null>(null);

  const live = state.artifacts.filter((a) => !a.deleted);
  const taskOf = (id: string) => state.tasks.find((t) => t.id === id);
  const projOf = (taskId: string) => {
    const pid = taskOf(taskId)?.projectId;
    return state.projects.find((p) => p.id === pid);
  };
  const items = useMemo(() => live.filter((a) => {
    if (type !== 'all' && TYPE_GROUP[a.kind] !== type) return false;
    if (project && projOf(a.taskId)?.id !== project) return false;
    if (q.trim() && !`${a.name} ${taskOf(a.taskId)?.title ?? ''}`.toLowerCase().includes(q.trim().toLowerCase())) return false;
    return true;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }), [live, type, project, q, state.tasks, state.projects]);

  const actions = (a: Artifact) => [
    { label: 'Open source task', icon: <FileText size={16} />, onSelect: () => navigate({ name: 'task', id: a.taskId }) },
    ...(previewable(a) ? [{ label: 'Preview', icon: <Eye size={16} />, onSelect: () => setPreview(a) }] : []),
    { label: 'Download', icon: <Download size={16} />, onSelect: () => downloadArtifact(a).catch(() => toast('Download failed', 'error')) },
    { label: 'Rename', icon: <Pencil size={16} />, onSelect: () => setRenaming(a), disabled: !online },
    { label: 'Move to project', icon: <FolderInput size={16} />, onSelect: () => setMoving(a), disabled: !online },
    { label: 'Delete', icon: <Trash2 size={16} />, onSelect: () => setDeleting(a), danger: true, disabled: !online },
  ];

  const typeChips: { id: TypeFilter; label: string }[] = [
    { id: 'all', label: 'All' }, { id: 'document', label: 'Documents' }, { id: 'presentation', label: 'Presentations' },
    { id: 'spreadsheet', label: 'Spreadsheets' }, { id: 'web', label: 'Web pages' }, { id: 'data', label: 'Data' }, { id: 'image', label: 'Images' },
  ];

  return (
    <div className="page"><div className="page-inner">
      <div className="page-head">
        <div className="grow">
          <h1>Files</h1>
          <p className="muted small">Deliverables from all your tasks. Conversation messages stay in Tasks.</p>
        </div>
        <div className="row" role="group" aria-label="View">
          <button className="btn icon small" aria-pressed={view === 'list'} onClick={() => setView('list')} aria-label="List view"><List size={16} /></button>
          <button className="btn icon small" aria-pressed={view === 'grid'} onClick={() => setView('grid')} aria-label="Grid view"><Grid size={16} /></button>
        </div>
      </div>
      {!online && <OfflineNotice what="Files you already have can be previewed and downloaded; changes are paused." />}
      <div className="toolbar">
        <div className="search">
          <Search size={16} aria-hidden="true" />
          <input className="input" type="search" placeholder="Search files and source tasks" aria-label="Search files" value={q} onChange={(e) => setQ(e.target.value)} />
        </div>
        <select className="select" aria-label="Project" value={project} onChange={(e) => setProject(e.target.value)}>
          <option value="">All projects</option>
          {state.projects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
        </select>
      </div>
      <div className="filters" role="group" aria-label="Filter by type">
        {typeChips.map((c) => (
          <button key={c.id} className="chip" aria-pressed={type === c.id} onClick={() => setType(c.id)}>{c.label}</button>
        ))}
      </div>

      {loading ? <LoadingRows n={4} /> : live.length === 0 ? (
        <EmptyState icon={<FilesIcon size={28} />} title="No files yet" body="When a task produces a document, deck, spreadsheet, or web page, it appears here." action={<button className="btn primary" onClick={() => navigate({ name: 'new' })}>Start an Agent task</button>} />
      ) : items.length === 0 ? (
        <EmptyState icon={<Search size={28} />} title="No files match" body="Try another search or clear the type filter." action={<button className="btn" onClick={() => { setQ(''); setType('all'); setProject(''); }}>Clear filters</button>} />
      ) : view === 'list' ? (
        <div className="list" role="list">
          {items.map((a) => {
            const t = taskOf(a.taskId);
            const pr = projOf(a.taskId);
            return (
              <div key={a.id} className="list-row" role="listitem">
                <div className={`artifact-icon ${a.kind}`} style={{ width: 36, height: 42, flex: '0 0 36px', fontSize: 10 }} aria-hidden="true">{KIND_LABEL[a.kind].slice(0, 3).toUpperCase()}</div>
                <div className="main">
                  <span className="title truncate">{a.name}</span>
                  <span className="sub">
                    {KIND_LABEL[a.kind]} · {formatBytes(a.sizeBytes)} · {new Date(a.createdAt).toLocaleDateString()}
                    {pr ? ` · ${pr.name}` : ''}
                    {' · '}
                    {t ? <a href={`#/task/${t.id}`} onClick={(e) => e.stopPropagation()}>{t.title}</a> : <span>Source task removed</span>}
                  </span>
                </div>
                <span className="badge">{previewable(a) ? 'Preview' : 'Download only'}</span>
                <div className="row">
                  {previewable(a) && <button className="btn icon small ghost" onClick={() => setPreview(a)} aria-label={`Preview ${a.name}`}><Eye size={16} /></button>}
                  <button className="btn icon small ghost" onClick={() => downloadArtifact(a).catch(() => toast('Download failed', 'error'))} aria-label={`Download ${a.name}`}><Download size={16} /></button>
                  <Menu label={`Actions for ${a.name}`} items={actions(a)} trigger={({ onClick, expanded }) => (
                    <button className="btn icon small ghost" onClick={onClick} aria-label={`More actions for ${a.name}`} aria-haspopup="menu" aria-expanded={expanded}><Link2 size={16} style={{ display: 'none' }} />⋯</button>
                  )} />
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        <div className="grid-files">
          {items.map((a) => (
            <div key={a.id} className="file-card">
              <div className="thumb">
                {a.kind === 'image' && a.content ? (
                  <img alt={a.name} src={`data:image/svg+xml;utf8,${encodeURIComponent(a.content)}`} />
                ) : (
                  <div className={`artifact-icon ${a.kind}`} style={{ width: 56, height: 68 }} aria-hidden="true">{KIND_LABEL[a.kind].slice(0, 3).toUpperCase()}</div>
                )}
              </div>
              <div className="truncate" style={{ fontWeight: 600 }} title={a.name}>{a.name}</div>
              <div className="tiny truncate">{KIND_LABEL[a.kind]} · {formatSize(a.sizeBytes)}</div>
              <div className="row">
                {previewable(a) && <button className="btn small" onClick={() => setPreview(a)}>Open</button>}
                <button className="btn small" onClick={() => downloadArtifact(a).catch(() => toast('Download failed', 'error'))}>Download</button>
                <button className="btn small ghost" onClick={() => navigate({ name: 'task', id: a.taskId })}>Source</button>
              </div>
            </div>
          ))}
        </div>
      )}

      {preview && <ArtifactPreview artifact={preview} onClose={() => setPreview(null)} />}
      {renaming && (
        <NameDialog
          title="Rename file"
          initial={renaming.name}
          onClose={() => setRenaming(null)}
          onSave={(name) => { api.updateArtifact(renaming.id, { name }); setRenaming(null); toast('Renamed'); }}
        />
      )}
      {moving && (
        <Dialog
          title="Move to project"
          onClose={() => setMoving(null)}
          footer={<><button className="btn" onClick={() => setMoving(null)}>Cancel</button></>}
        >
          <p className="small muted">A file belongs to the project of its source task. Choose where that task lives.</p>
          <ProjectPicker onPick={(pid) => { api.updateTask(moving.taskId, { projectId: pid }); setMoving(null); toast('Moved'); }} />
        </Dialog>
      )}
      {deleting && (
        <Dialog
          title="Delete file?"
          onClose={() => setDeleting(null)}
          footer={
            <>
              <button className="btn" onClick={() => setDeleting(null)}>Cancel</button>
              <button className="btn" style={{ background: 'var(--error)', color: '#fff', borderColor: 'var(--error)' }} onClick={() => { api.deleteArtifact(deleting.id); setDeleting(null); toast('File deleted'); }}>Delete</button>
            </>
          }
        >
          <p className="small muted">“{deleting.name}” will be removed from Files. Its source task is kept.</p>
        </Dialog>
      )}
    </div></div>
  );
}

function ProjectPicker({ onPick }: { onPick: (id?: string) => void }) {
  const { state } = useStore();
  const [v, setV] = useState('');
  return (
    <div className="row">
      <select className="select" aria-label="Project" value={v} onChange={(e) => setV(e.target.value)}>
        <option value="">No project</option>
        {state.projects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
      </select>
      <button className="btn primary" onClick={() => onPick(v || undefined)}>Move</button>
    </div>
  );
}

function NameDialog({ title, initial, onSave, onClose }: { title: string; initial: string; onSave: (v: string) => void; onClose: () => void }) {
  const [v, setV] = useState(initial);
  const err = !v.trim() ? 'Name can\u2019t be empty.' : '';
  return (
    <Dialog title={title} onClose={onClose} footer={<><button className="btn" onClick={onClose}>Cancel</button><button className="btn primary" disabled={!!err} onClick={() => onSave(v.trim())}>Save</button></>}>
      <div className="field">
        <label htmlFor="nd">Name</label>
        <input id="nd" className="input" value={v} aria-invalid={!!err} aria-describedby="nd-err" onChange={(e) => setV(e.target.value)} />
        <span id="nd-err" className="error-text">{err}</span>
      </div>
    </Dialog>
  );
}

// ── Automations ────────────────────────────────────────────────────────────

export function AutomationsPage({ online }: { online: boolean }) {
  const api = useStore();
  const { state } = api;
  const loading = useLoading();
  const [creating, setCreating] = useState<string | null>(null);
  const [deleting, setDeleting] = useState<Automation | null>(null);
  const [prompt, setPrompt] = useState('');

  return (
    <div className="page"><div className="page-inner">
      <div className="page-head">
        <div className="grow">
          <h1>Automations</h1>
          <p className="muted small">Run a workflow on a schedule or when something happens. Setup stays here, not in chat.</p>
        </div>
        <button className="btn primary" onClick={() => setCreating('')} disabled={!online}><Plus size={16} /> New automation</button>
      </div>
      {!online && <OfflineNotice what="Creating and toggling automations is paused." />}
      <form className="card row wrap" style={{ marginBottom: 16 }} onSubmit={(e) => { e.preventDefault(); if (prompt.trim()) { setCreating(prompt.trim()); setPrompt(''); } }}>
        <Bot size={18} aria-hidden="true" />
        <label htmlFor="auto-prompt" className="sr-only">Describe an automation</label>
        <input id="auto-prompt" className="input grow" style={{ flex: '1 1 260px' }} placeholder='Describe it, e.g. "Every Monday, summarize last week’s support tickets"' value={prompt} onChange={(e) => setPrompt(e.target.value)} />
        <button className="btn" type="submit" disabled={!prompt.trim() || !online}>Draft from prompt</button>
      </form>
      {loading ? <LoadingRows n={2} /> : state.automations.length === 0 ? (
        <EmptyState icon={<Timer size={28} />} title="No automations yet" body="Automations run a saved task on a schedule or when an event happens." action={<button className="btn primary" onClick={() => setCreating('')}>Create one</button>} />
      ) : (
        <div className="list" role="list">
          {state.automations.map((a) => (
            <div key={a.id} className="list-row" role="listitem">
              <Timer size={18} aria-hidden="true" />
              <div className="main">
                <span className="title truncate">{a.name}</span>
                <span className="sub">{a.trigger === 'schedule' ? `Schedule: ${a.schedule}` : `On event: ${a.schedule}`}{a.lastRunAt ? ` · Last run ${timeAgo(a.lastRunAt)}` : ' · Not run yet'}</span>
              </div>
              <span className={`badge ${a.enabled ? 'success' : ''}`}>{a.enabled ? 'On' : 'Paused'}</span>
              <label className="switch" title={a.enabled ? 'Pause' : 'Enable'}>
                <input type="checkbox" checked={a.enabled} disabled={!online} aria-label={`Enable ${a.name}`} onChange={() => { api.updateAutomation(a.id, { enabled: !a.enabled }); toast(a.enabled ? 'Paused' : 'Enabled'); }} />
                <span />
              </label>
              <button className="btn icon small ghost" onClick={() => setDeleting(a)} disabled={!online} aria-label={`Delete ${a.name}`}><Trash2 size={16} /></button>
            </div>
          ))}
        </div>
      )}
      {creating !== null && (
        <AutomationDialog
          initialName={creating}
          onClose={() => setCreating(null)}
          onSave={(v) => { api.addAutomation({ ...v, enabled: true }); setCreating(null); toast('Automation created'); }}
        />
      )}
      {deleting && (
        <Dialog title="Delete automation?" onClose={() => setDeleting(null)} footer={<><button className="btn" onClick={() => setDeleting(null)}>Cancel</button><button className="btn" style={{ background: 'var(--error)', color: '#fff', borderColor: 'var(--error)' }} onClick={() => { api.deleteAutomation(deleting.id); setDeleting(null); toast('Automation deleted'); }}>Delete</button></>}>
          <p className="small muted">“{deleting.name}” will stop running. Past task results are kept.</p>
        </Dialog>
      )}
    </div></div>
  );
}

function AutomationDialog({ initialName, onSave, onClose }: {
  initialName: string;
  onSave: (v: { name: string; trigger: 'schedule' | 'event'; schedule: string }) => void;
  onClose: () => void;
}) {
  const [name, setName] = useState(initialName);
  const [trigger, setTrigger] = useState<'schedule' | 'event'>('schedule');
  const [schedule, setSchedule] = useState('Weekdays at 9:00');
  const err = !name.trim() ? 'Name is required.' : !schedule.trim() ? 'Describe when this should run.' : '';
  return (
    <Dialog title="New automation" onClose={onClose} footer={<><button className="btn" onClick={onClose}>Cancel</button><button className="btn primary" disabled={!!err} onClick={() => onSave({ name: name.trim(), trigger, schedule: schedule.trim() })}>Create</button></>}>
      <div className="field"><label htmlFor="an">Name</label><input id="an" className="input" value={name} onChange={(e) => setName(e.target.value)} /></div>
      <fieldset style={{ border: 0, padding: 0, margin: 0 }}>
        <legend className="label" style={{ marginBottom: 6 }}>Trigger</legend>
        <div className="row wrap">
          <button type="button" className="chip" role="radio" aria-checked={trigger === 'schedule'} onClick={() => setTrigger('schedule')}>On a schedule</button>
          <button type="button" className="chip" role="radio" aria-checked={trigger === 'event'} onClick={() => setTrigger('event')}>When an event happens</button>
        </div>
      </fieldset>
      <div className="field"><label htmlFor="as">{trigger === 'schedule' ? 'When' : 'Event'}</label><input id="as" className="input" value={schedule} aria-invalid={!!err && !schedule.trim()} onChange={(e) => setSchedule(e.target.value)} />{err && <span className="error-text">{err}</span>}</div>
    </Dialog>
  );
}

// ── Connectors ─────────────────────────────────────────────────────────────

export function ConnectorsPage({ online }: { online: boolean }) {
  const api = useStore();
  const { state } = api;
  const loading = useLoading();
  const [confirm, setConfirm] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const target = state.connectors.find((c) => c.id === confirm);
  const q = query.trim().toLowerCase();
  const matches = state.connectors.filter((c) => !q || c.name.toLowerCase().includes(q) || (c.category ?? '').toLowerCase().includes(q));
  const groups = Array.from(new Set(matches.map((c) => c.category ?? 'Other')));
  return (
    <div className="page"><div className="page-inner">
      <div className="page-head">
        <div className="grow">
          <h1>Connectors</h1>
          <p className="muted small">Let Astra read or act in the apps you use. You can disconnect any time.</p>
        </div>
      </div>
      {!online && <OfflineNotice what="Connection changes are paused until you're back online." />}
      {loading ? <LoadingRows n={4} /> : state.connectors.length === 0 ? (
        <EmptyState icon={<Plug size={28} />} title="No connectors available" body="Connectors appear here when your workspace has apps enabled." />
      ) : (
        <>
          <div className="field" style={{ maxWidth: 360, marginBottom: 16 }}>
            <label htmlFor="connector-search" className="sr-only">Search connectors</label>
            <input id="connector-search" className="input" placeholder="Search connectors" value={query} onChange={(e) => setQuery(e.target.value)} />
          </div>
          {matches.length === 0 && <EmptyState title="No connectors match" body="Try a different name or category." />}
          {groups.map((g) => (
            <section key={g} aria-label={g} style={{ marginBottom: 24 }}>
              <h2 style={{ fontSize: 15, marginBottom: 10 }}>{g}</h2>
              <div className="connectors-grid">
                {matches.filter((c) => (c.category ?? 'Other') === g).map((c) => (
                  <div key={c.id} className="connector-card">
                    <div className="row">
                      <div className="logo-tile" aria-hidden="true">
                        {c.logo ? <img src={c.logo} alt="" width={26} height={26} /> : c.name.slice(0, 1)}
                      </div>
                      <div className="grow" style={{ minWidth: 0 }}>
                        <div style={{ fontWeight: 600 }}>{c.name}</div>
                        <div className="tiny">{c.connected ? 'Connected' : 'Not connected'}</div>
                      </div>
                      <span className={`badge ${c.connected ? 'success' : ''}`}>{c.connected ? '● Connected' : 'Not connected'}</span>
                    </div>
                    <p className="small muted">{c.description}</p>
                    {c.endpoint && <p className="tiny truncate" title={c.endpoint}>{c.connectorType} · {c.endpoint}</p>}
                    <div className="row" style={{ justifyContent: 'flex-end' }}>
                      {c.connected ? (
                        <button className="btn small" disabled={!online} onClick={() => setConfirm(c.id)}>Disconnect</button>
                      ) : (
                        <button className="btn small primary" disabled={!online} onClick={() => { api.setConnector(c.id, true); toast(`${c.name} connected`); }}>Connect</button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </section>
          ))}
        </>
      )}
      {target && (
        <Dialog title={`Disconnect ${target.name}?`} onClose={() => setConfirm(null)} footer={<><button className="btn" onClick={() => setConfirm(null)}>Cancel</button><button className="btn" style={{ background: 'var(--error)', color: '#fff', borderColor: 'var(--error)' }} onClick={() => { api.setConnector(target.id, false); setConfirm(null); toast(`${target.name} disconnected`); }}>Disconnect</button></>}>
          <p className="small muted">Tasks that depend on {target.name} will ask you to reconnect before they run again.</p>
        </Dialog>
      )}
    </div></div>
  );
}

// ── Settings ───────────────────────────────────────────────────────────────

export function SettingsPage() {
  const api = useStore();
  const { settings, artifacts, tasks } = api.state;
  const [name, setName] = useState(settings.displayName);
  const [email, setEmail] = useState(settings.email);
  const [resetting, setResetting] = useState(false);
  const emailOk = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
  const nameErr = !name.trim() ? 'Enter a display name.' : '';
  const dirty = name !== settings.displayName || email !== settings.email;
  const saveProfile = () => {
    if (nameErr || !emailOk) return;
    api.setSettings({ displayName: name.trim(), email: email.trim() });
    toast('Profile saved');
  };
  return (
    <div className="page"><div className="page-inner" style={{ maxWidth: 760 }}>
      <div className="page-head"><div className="grow"><h1>Settings</h1></div></div>

      <section className="settings-section" aria-labelledby="s-profile">
        <header><h2 id="s-profile" style={{ fontSize: 16 }}>Profile</h2></header>
        <div className="body">
          <div className="field">
            <label htmlFor="sname">Display name</label>
            <input id="sname" className="input" value={name} aria-invalid={!!nameErr} aria-describedby="sname-err" onChange={(e) => setName(e.target.value)} />
            <span id="sname-err" className="error-text">{nameErr}</span>
          </div>
          <div className="field">
            <label htmlFor="semail">Email</label>
            <input id="semail" className="input" type="email" value={email} aria-invalid={!emailOk} aria-describedby="semail-err" onChange={(e) => setEmail(e.target.value)} />
            <span id="semail-err" className="error-text">{!emailOk ? 'Enter a valid email address.' : ''}</span>
          </div>
          <div className="row" style={{ justifyContent: 'flex-end' }}>
            <button className="btn" onClick={() => { setName(settings.displayName); setEmail(settings.email); }} disabled={!dirty}>Discard</button>
            <button className="btn primary" onClick={saveProfile} disabled={!dirty || !!nameErr || !emailOk}>Save profile</button>
          </div>
        </div>
      </section>

      <section className="settings-section" aria-labelledby="s-appearance">
        <header><h2 id="s-appearance" style={{ fontSize: 16 }}>Appearance</h2></header>
        <div className="body">
          <div className="setting-row">
            <div><div style={{ fontWeight: 600 }}>Theme</div><div className="tiny">Applies immediately on this device.</div></div>
            <div className="row" role="radiogroup" aria-label="Theme">
              {(['light', 'dark', 'system'] as const).map((t) => (
                <button key={t} className="chip" role="radio" aria-checked={settings.theme === t} onClick={() => api.setSettings({ theme: t })}>
                  {t[0].toUpperCase() + t.slice(1)}
                </button>
              ))}
            </div>
          </div>
        </div>
      </section>

      <section className="settings-section" aria-labelledby="s-notif">
        <header><h2 id="s-notif" style={{ fontSize: 16 }}>Notifications</h2></header>
        <div className="body">
          {([
            ['taskComplete', 'Task completed', 'When a background task finishes.'],
            ['needsInput', 'Needs your input', 'When a task is waiting on a question or approval.'],
            ['weeklyDigest', 'Weekly digest', 'A summary of finished work each Monday.'],
          ] as const).map(([key, label, desc]) => (
            <div key={key} className="setting-row">
              <div><div style={{ fontWeight: 600 }} id={`n-${key}`}>{label}</div><div className="tiny">{desc}</div></div>
              <label className="switch">
                <input type="checkbox" aria-labelledby={`n-${key}`} checked={settings.notifications[key]} onChange={(e) => api.setSettings({ notifications: { ...settings.notifications, [key]: e.target.checked } })} />
                <span />
              </label>
            </div>
          ))}
        </div>
      </section>

      <section className="settings-section" aria-labelledby="s-privacy">
        <header><h2 id="s-privacy" style={{ fontSize: 16 }}>Privacy & data</h2></header>
        <div className="body">
          <p className="small muted">Tasks, files, and settings are stored on this device in this browser. No provider keys are stored in the app; server-side connections are handled by the backend service.</p>
          <div className="setting-row">
            <div className="small">{tasks.length} tasks · {artifacts.filter((a) => !a.deleted).length} files stored locally</div>
            <button className="btn danger small" onClick={() => setResetting(true)}>Reset workspace</button>
          </div>
        </div>
      </section>

      <section className="settings-section" aria-labelledby="s-billing">
        <header><h2 id="s-billing" style={{ fontSize: 16 }}>Plan & billing</h2></header>
        <div className="body"><p className="small muted">Billing is managed by your organization. No payment details are stored in this app.</p></div>
      </section>

      {resetting && (
        <Dialog title="Reset workspace?" onClose={() => setResetting(false)} footer={<><button className="btn" onClick={() => setResetting(false)}>Cancel</button><button className="btn" style={{ background: 'var(--error)', color: '#fff', borderColor: 'var(--error)' }} onClick={() => { api.resetAll(); setResetting(false); toast('Workspace reset to sample data'); navigate({ name: 'new' }); }}>Reset</button></>}>
          <p className="small muted">All tasks, files, projects, and automations on this device will be replaced with sample data.</p>
        </Dialog>
      )}
    </div></div>
  );
}

export { FolderKanban as _unused };
