import React from 'react';
import { useBrowserState, navigateInput, isTerminal } from '../browser/controller';

/** Labelled source for each dashboard panel (spec §5.1: live, unavailable or sample data). */
function Label({ kind }: { kind: 'live' | 'unavailable' | 'sample' }) {
  const text = kind === 'live' ? 'Live' : kind === 'sample' ? 'Sample data' : 'Unavailable';
  return <span className="badge" style={{ marginLeft: 6 }}>{text}</span>;
}

function Panel({ title, kind, children }: { title: string; kind: 'live' | 'unavailable' | 'sample'; children: React.ReactNode }) {
  return (
    <section className="card" style={{ padding: 12 }} aria-label={title}>
      <div style={{ fontWeight: 600, marginBottom: 6 }}>
        {title}
        <Label kind={kind} />
      </div>
      {children}
    </section>
  );
}

const open = (url: string) => void navigateInput(url, 'human');

export function HomeDashboard() {
  const s = useBrowserState();
  const day = Date.now() - 24 * 60 * 60 * 1000;

  // Recent pages: newest first, one per URL.
  const seen = new Set<string>();
  const recent = s.visits.filter((v) => (seen.has(v.url) ? false : (seen.add(v.url), true))).slice(0, 5);

  const tasks = [...s.tasks].sort((a, b) => (b.updatedAt ?? '').localeCompare(a.updatedAt ?? '')).slice(0, 5);
  const activeTasks = s.tasks.filter((t) => !isTerminal(t.status)).length;
  const actionsToday = s.audit.filter((a) => Date.parse(a.at) >= day).length;

  const list = (items: React.ReactNode[], empty: string) =>
    items.length ? <ul style={{ listStyle: 'none', margin: 0, padding: 0 }}>{items}</ul> : <p className="small muted" style={{ margin: 0 }}>{empty}</p>;

  return (
    <div className="home-dashboard" style={{ display: 'grid', gap: 12, gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', marginTop: 16 }}>
      <Panel title="Quick links" kind="sample">
        <p className="small muted" style={{ margin: 0 }}>Quick links are the sample sites listed above.</p>
      </Panel>

      <Panel title="Bookmarks" kind="live">
        {list(
          s.bookmarks.slice(0, 5).map((b) => (
            <li key={b.id}><button className="btn ghost small" onClick={() => open(b.url)}>{b.title}</button></li>
          )),
          'No bookmarks yet.',
        )}
      </Panel>

      <Panel title="Recent pages" kind="live">
        {list(
          recent.map((v) => (
            <li key={v.url}><button className="btn ghost small" onClick={() => open(v.url)}>{v.title || v.url}</button></li>
          )),
          'No pages visited yet.',
        )}
      </Panel>

      <Panel title="Recent agent tasks" kind="live">
        {list(
          tasks.map((t) => (
            <li key={t.id} className="small" style={{ padding: '2px 0' }}>
              {t.goal.slice(0, 80)} <span className="muted">· {t.status}</span>
            </li>
          )),
          'No agent tasks yet.',
        )}
      </Panel>

      <Panel title="Saved workflows" kind="unavailable">
        <p className="small muted" style={{ margin: 0 }}>Workflows arrive with Workflow Studio.</p>
      </Panel>

      <Panel title="Activity" kind="live">
        <p className="small" style={{ margin: 0 }}>
          Open tabs: {s.tabs.length} · Active agent tasks: {activeTasks} · Recorded actions (24h): {actionsToday}
        </p>
      </Panel>
    </div>
  );
}
