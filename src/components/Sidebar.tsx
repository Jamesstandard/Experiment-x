import React from 'react';
import { Bot, Cpu, FolderKanban, Files, ListChecks, MessageSquare, Plug, Plus, Settings, Timer, AlertCircle, LogOut, Globe, Star, History, Download, Home, Workflow } from 'lucide-react';
import { useBrowserState, activityCounts, openBrowserPanel, type BrowserPanel } from '../browser/controller';
import { useEffect, useState } from 'react';
import { useStore } from '../store';
import { Route, navigate } from '../router';
import { isLive, STATUS_META } from './common';
import { timeAgo } from '../types';

export function Sidebar({ route, onNavigate, onSignOut }: { route: Route; onNavigate: () => void; onSignOut?: () => void }) {
  const { state } = useStore();
  const needsInput = state.tasks.filter((t) => t.status === 'needs_input' && !t.archived).length;
  const recent = [...state.tasks]
    .filter((t) => !t.archived)
    .sort((a, b) => (a.pinned === b.pinned ? b.updatedAt.localeCompare(a.updatedAt) : a.pinned ? -1 : 1))
    .slice(0, 8);
  const go = (r: Route) => {
    navigate(r);
    onNavigate();
  };
  const cur = (name: Route['name']) => (route.name === name ? 'page' : undefined);
  const name = state.settings.displayName || 'You';
  return (
    <nav className="sidebar" aria-label="Primary">
      <div className="brand">
        <span className="brand-mark" aria-hidden="true">A</span>
        <span>Astra</span>
      </div>
      <div className="sidebar-section">
        <button className="btn primary" style={{ width: '100%', justifyContent: 'flex-start' }} onClick={() => go({ name: 'new' })}>
          <Plus size={16} /> New task
        </button>
      </div>
      <div className="sidebar-section">
        <NavItem icon={<MessageSquare size={18} />} label="Chat" current={cur('new')} onClick={() => go({ name: 'new' })} />
        <NavItem icon={<ListChecks size={18} />} label="Tasks" current={cur('tasks')} onClick={() => go({ name: 'tasks' })}
          count={needsInput} countLabel={`${needsInput} need input`} />
        <NavItem icon={<FolderKanban size={18} />} label="Projects" current={cur('projects')} onClick={() => go({ name: 'projects' })} />
        <NavItem icon={<Files size={18} />} label="Files" current={cur('files')} onClick={() => go({ name: 'files' })} />
        <NavItem icon={<Timer size={18} />} label="Automations" current={cur('automations')} onClick={() => go({ name: 'automations' })} />
        <NavItem icon={<Plug size={18} />} label="Connectors" current={cur('connectors')} onClick={() => go({ name: 'connectors' })} />
        <NavItem icon={<Cpu size={18} />} label="Models" current={cur('models')} onClick={() => go({ name: 'models' })} />
      </div>
      <BrowserGroup onOpen={(p) => { if (route.name !== 'new') navigate({ name: 'new' }); openBrowserPanel(p); onNavigate(); }} />
      <div className="sidebar-label">Recent</div>
      <div className="sidebar-section grow" style={{ overflowY: 'auto', flex: 1, minHeight: 0 }}>
        {recent.length === 0 && <p className="tiny" style={{ padding: '6px 10px' }}>No tasks yet.</p>}
        {recent.map((t) => {
          const active = route.name === 'task' && route.id === t.id;
          return (
            <button key={t.id} className="recent-task" aria-current={active ? 'page' : undefined} onClick={() => go({ name: 'task', id: t.id })}>
              <span className="t">
                {t.pinned && <span aria-label="Pinned">📌 </span>}
                {t.title}
              </span>
              <span className="m" style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                {t.status === 'needs_input' && <AlertCircle size={12} color="var(--warning)" aria-hidden="true" />}
                {isLive(t.status) && <span className="dot pulse" style={{ color: 'var(--accent)', width: 6, height: 6 }} aria-hidden="true" />}
                {STATUS_META[t.status].label} · {timeAgo(t.updatedAt)}
              </span>
            </button>
          );
        })}
      </div>
      <div className="sidebar-foot">
        <NavItem icon={<Settings size={18} />} label="Settings" current={cur('settings')} onClick={() => go({ name: 'settings' })} />
        <div className="user-chip">
          <div className="avatar" aria-hidden="true">{name.split(' ').map((p) => p[0]).slice(0, 2).join('').toUpperCase()}</div>
          <div className="grow" style={{ minWidth: 0 }}>
            <div className="truncate" style={{ fontWeight: 600 }}>{name}</div>
            <div className="tiny truncate">{state.settings.email}</div>
          </div>
          {onSignOut ? (
            <button className="btn icon" onClick={onSignOut} aria-label="Sign out" title="Sign out"><LogOut size={16} /></button>
          ) : <Bot size={16} color="var(--text-2)" aria-hidden="true" />}
        </div>
      </div>
    </nav>
  );
}

function NavItem({ icon, label, current, onClick, count, countLabel, disabled, title }: {
  icon: React.ReactNode;
  label: string;
  current?: string;
  onClick: () => void;
  count?: number;
  countLabel?: string;
  disabled?: boolean;
  title?: string;
}) {
  return (
    <button className="nav-item" aria-current={current ? 'page' : undefined} onClick={onClick} disabled={disabled} title={title} style={disabled ? { opacity: 0.5 } : undefined}>
      {icon}
      <span>{label}</span>
      {!!count && <span className="count" aria-label={countLabel}>{count}</span>}
    </button>
  );
}

/** Browser shortcuts and live activity (BR-016, BR-017). Each indicator reads state; none are estimated. */
function BrowserGroup({ onOpen }: { onOpen: (p: BrowserPanel) => void }) {
  const s = useBrowserState();
  const c = activityCounts(s);
  const online = useOnlineStatus();
  return (
    <>
      <div className="sidebar-label">Browser <span className="badge" style={{ marginLeft: 4 }}>Live</span></div>
      <div className="sidebar-section">
        <NavItem icon={<Home size={18} />} label="Homepage" onClick={() => onOpen('homepage')} />
        <NavItem icon={<Star size={18} />} label="Bookmarks" count={s.bookmarks.length} countLabel={`${s.bookmarks.length} bookmarks`} onClick={() => onOpen('bookmarks')} />
        <NavItem icon={<History size={18} />} label="History" onClick={() => onOpen('history')} />
        <NavItem icon={<Download size={18} />} label="Downloads" count={s.downloads.length} countLabel={`${s.downloads.length} downloads`} onClick={() => onOpen('downloads')} />
        <NavItem icon={<Workflow size={18} />} label="Workflows" disabled title="Arrives with Workflow Studio" onClick={() => undefined} />
        <div className="tiny" role="status" aria-label="Browser activity" style={{ padding: '4px 10px', display: 'grid', gap: 3 }}>
          <Indicator on={c.activeAgentTasks > 0} pulse text={c.activeAgentTasks > 0 ? `Agent: ${c.activeAgentTasks} active` : 'Agent: idle'} />
          <Indicator on={c.loadingTabs > 0} pulse text={c.loadingTabs > 0 ? `Loading ${c.loadingTabs} tab${c.loadingTabs > 1 ? 's' : ''}` : 'No pages loading'} />
          <Indicator on={c.recording} pulse text={c.recording ? 'Recording workflow' : 'Not recording'} />
          <Indicator on={online} text={online ? 'Online' : 'Offline'} />
        </div>
      </div>
    </>
  );
}

function Indicator({ on, pulse, text }: { on: boolean; pulse?: boolean; text: string }) {
  return (
    <span style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
      <span className={pulse && on ? 'dot pulse' : 'dot'} style={{ color: on ? 'var(--accent)' : 'var(--text-3)', width: 6, height: 6 }} aria-hidden="true" />
      {text}
    </span>
  );
}

function useOnlineStatus(): boolean {
  const [on, setOn] = useState(() => (typeof navigator === 'undefined' ? true : navigator.onLine));
  useEffect(() => {
    const up = () => setOn(true);
    const down = () => setOn(false);
    window.addEventListener('online', up);
    window.addEventListener('offline', down);
    return () => { window.removeEventListener('online', up); window.removeEventListener('offline', down); };
  }, []);
  return on;
}
