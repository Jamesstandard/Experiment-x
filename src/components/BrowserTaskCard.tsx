import React from 'react';
import { Globe } from 'lucide-react';
import { useBrowserState, setView, ACTIVE_STATUSES, cancelTask } from '../browser/controller';
import { AgentStatusBadge, ApprovalPanel } from './BrowserView';

/** Timeline card for an agent browser task. Live status comes from the controller. */
export function BrowserTaskCard({ browserTaskId }: { browserTaskId: string }) {
  const { tasks } = useBrowserState();
  const t = tasks.find((x) => x.id === browserTaskId);
  if (!t) {
    return <div className="card small muted">This browser task is no longer in the browser history.</div>;
  }
  const active = ACTIVE_STATUSES.includes(t.status);
  return (
    <section className="card browser-task-card" aria-label={`Browser task: ${t.goal}`} data-event="browser_task">
      <div className="row between" style={{ alignItems: 'flex-start' }}>
        <div className="row" style={{ minWidth: 0 }}>
          <Globe size={18} aria-hidden="true" />
          <div style={{ minWidth: 0 }}>
            <div style={{ fontWeight: 600 }}>Browser task</div>
            <div className="small muted truncate">{t.goal}</div>
          </div>
        </div>
        <AgentStatusBadge status={t.status} />
      </div>
      <div className="tiny" style={{ marginTop: 6 }}>
        {active ? t.progress : t.lastAction ? `Last step: ${t.lastAction}` : t.progress}
        {t.currentHost ? ` · ${t.currentHost}` : ''} · {t.steps}/{t.maxSteps} steps
      </div>

      {t.status === 'completed' && t.result && <p className="small" style={{ marginTop: 10 }}>{t.result}</p>}
      {t.evidence.length > 0 && (
        <ul className="evidence-list">
          {t.evidence.map((e) => (
            <li key={e.url}>
              <a href={e.url} target="_blank" rel="noopener noreferrer">{e.title}</a>
              <div className="tiny">{e.url}</div>
              <p className="small muted">{e.excerpt}</p>
            </li>
          ))}
        </ul>
      )}
      {(t.status === 'failed' || t.status === 'stopped' || t.status === 'needs_user') && t.blocker && (
        <p className="small" style={{ marginTop: 10, color: t.status === 'failed' ? 'var(--error)' : 'var(--text-2)' }}>{t.blocker}</p>
      )}
      {t.status === 'needs_approval' && <div style={{ marginTop: 10 }}><ApprovalPanel task={t} /></div>}

      <div className="row" style={{ marginTop: 10, justifyContent: 'flex-end' }}>
        {active && <button className="btn small danger" onClick={() => cancelTask(t.id)}>Stop</button>}
        <button className="btn small" onClick={() => setView('browser')}>
          {active || t.status === 'needs_user' ? 'Open browser' : 'Show in browser'}
        </button>
      </div>
    </section>
  );
}
