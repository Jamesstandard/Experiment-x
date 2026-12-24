import React, { useState } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { useBrowserState, saveHomepage, resetHomepage, clearHistory, setAgentAccess, navigateInput, removeBookmark, openTab, clearDownloads } from '../browser/controller';
import { SEARCH_BASE } from '../browser/sites';
import { Dialog } from './Dialog';
import { EmptyState, toast } from './common';

export function HomepageDialog({ onClose }: { onClose: () => void }) {
  const { homepage } = useBrowserState();
  const [text, setText] = useState(homepage);
  const [confirmReset, setConfirmReset] = useState(false);
  const dirty = text !== homepage;
  return (
    <Dialog
      title="Edit homepage"
      onClose={onClose}
      footer={
        <>
          {confirmReset ? (
            <button className="btn danger" onClick={() => { resetHomepage(); setText(homepage); setConfirmReset(false); toast('Homepage reset to default'); }}>
              Confirm reset
            </button>
          ) : (
            <button className="btn danger" onClick={() => setConfirmReset(true)}>Reset to default</button>
          )}
          <button className="btn primary" disabled={!dirty} onClick={() => { saveHomepage(text); toast('Homepage saved'); }}>Save</button>
        </>
      }
    >
      <p className="small muted">Your homepage is Markdown. Links open inside the browser. Scripts and raw HTML are not run.</p>
      <label htmlFor="hp-text" className="label">Content</label>
      <textarea id="hp-text" className="textarea" style={{ minHeight: 220, fontFamily: 'var(--mono)', fontSize: 13 }} value={text} onChange={(e) => setText(e.target.value)} />
      <div className="label">Preview</div>
      <div className="card md" style={{ maxHeight: 200, overflow: 'auto' }}>
        <ReactMarkdown remarkPlugins={[remarkGfm]}>{text}</ReactMarkdown>
      </div>
    </Dialog>
  );
}

export function BookmarksDialog({ onClose }: { onClose: () => void }) {
  const { bookmarks } = useBrowserState();
  return (
    <Dialog title="Bookmarks" onClose={onClose} footer={<button className="btn" onClick={onClose}>Close</button>}>
      {bookmarks.length === 0 ? (
        <EmptyState title="No bookmarks yet" body="Use the page menu to bookmark the page you are viewing." />
      ) : (
        <ul className="stack" style={{ listStyle: 'none', padding: 0, margin: 0 }} aria-label="Saved bookmarks">
          {bookmarks.map((b) => (
            <li key={b.id} className="row" style={{ gap: 8, padding: '8px 0', borderBottom: '1px solid var(--border)' }}>
              <div className="grow" style={{ minWidth: 0 }}>
                <div className="truncate" style={{ fontWeight: 600 }}>{b.title}</div>
                <div className="tiny truncate">{b.url}</div>
              </div>
              <button className="btn small" onClick={() => { openTab(b.url, 'human'); onClose(); }}>Open</button>
              <button className="btn small" onClick={() => { removeBookmark(b.id); toast('Bookmark removed'); }} aria-label={`Remove bookmark ${b.title}`}>Remove</button>
            </li>
          ))}
        </ul>
      )}
    </Dialog>
  );
}

export function HistoryDialog({ onClose }: { onClose: () => void }) {
  const { visits } = useBrowserState();
  return (
    <Dialog
      title="Browser history"
      onClose={onClose}
      footer={
        <>
          <button className="btn" onClick={() => { clearHistory(); toast('History cleared'); }} disabled={!visits.length}>Clear history</button>
          <button className="btn primary" onClick={onClose}>Done</button>
        </>
      }
    >
      {visits.length === 0 ? (
        <EmptyState title="No history yet" body="Pages you visit in the browser appear here." />
      ) : (
        <div className="list" role="list" style={{ maxHeight: 360, overflowY: 'auto' }}>
          {visits.slice(0, 100).map((v, i) => (
            <button
              key={`${v.url}-${i}`}
              className="list-row"
              role="listitem"
              style={{ width: '100%', background: 'none', border: 0, textAlign: 'left', cursor: 'pointer' }}
              onClick={() => { onClose(); void navigateInput(v.url, 'human'); }}
            >
              <span className="main">
                <span className="title truncate">{v.title}</span>
                <span className="sub">{v.url} · {new Date(v.at).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })}</span>
              </span>
            </button>
          ))}
        </div>
      )}
    </Dialog>
  );
}

export function BrowserSettingsDialog({ onClose }: { onClose: () => void }) {
  const { agentAccess, tasks } = useBrowserState();
  const activeCount = tasks.filter((t) => t.status === 'queued' || t.status === 'running' || t.status === 'paused' || t.status === 'needs_approval').length;
  return (
    <Dialog title="Browser settings" onClose={onClose} footer={<button className="btn primary" onClick={onClose}>Done</button>}>
      <div className="setting-row">
        <div>
          <div style={{ fontWeight: 600 }} id="agent-access-label">Agent access</div>
          <div className="tiny">
            Lets Astra use the browser for tasks. Turning it off stops queued and running agent work at the next safe point.
            {activeCount > 0 ? ` ${activeCount} active.` : ''}
          </div>
        </div>
        <label className="switch">
          <input type="checkbox" aria-labelledby="agent-access-label" checked={agentAccess} onChange={(e) => setAgentAccess(e.target.checked)} />
          <span />
        </label>
      </div>
      <div className="setting-row">
        <div>
          <div style={{ fontWeight: 600 }}>Search provider</div>
          <div className="tiny">Sample Search ({SEARCH_BASE}), configured and healthy.</div>
        </div>
      </div>
      <div className="setting-row">
        <div>
          <div style={{ fontWeight: 600 }}>Agent scope</div>
          <div className="tiny">Agent tasks may only use the sample sites: search, news, shop, and sign-in samples.</div>
        </div>
      </div>
      <div className="tiny">Not available in this prototype: downloads, cookies, workflow recording, and Android default-browser registration.</div>
    </Dialog>
  );
}

export function DownloadsDialog({ onClose }: { onClose: () => void }) {
  const { downloads } = useBrowserState();
  return (
    <Dialog
      title="Downloads"
      onClose={onClose}
      footer={
        <>
          {downloads.length > 0 && <button className="btn danger" onClick={() => { clearDownloads(); toast('Downloads list cleared'); }}>Clear list</button>}
          <button className="btn" onClick={onClose}>Close</button>
        </>
      }
    >
      <p className="small muted">Files saved from the browser. Each entry shows the source address, with query strings removed.</p>
      {downloads.length === 0 ? (
        <EmptyState title="No downloads yet" body="Use Download page in the browser menu to save a page as text." />
      ) : (
        <ul style={{ listStyle: 'none', padding: 0, margin: 0 }} aria-label="Saved downloads">
          {downloads.map((d) => (
            <li key={d.id} style={{ padding: '8px 0', borderBottom: '1px solid var(--border)' }}>
              <div style={{ fontWeight: 600 }}>{d.name}</div>
              <div className="tiny truncate">{d.sourceUrl} · {(d.bytes / 1024).toFixed(1)} KB · {new Date(d.at).toLocaleString()}</div>
            </li>
          ))}
        </ul>
      )}
    </Dialog>
  );
}
