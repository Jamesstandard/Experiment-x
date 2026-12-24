import React, { useState } from 'react';
import { ArrowLeft, ArrowRight, Bot, Download, Star, History, Home, ListTree, MessageSquare, MoreHorizontal, Plus, RotateCw, Settings2, Globe, Pencil, Square, X, Lock } from 'lucide-react';
import { useBrowserState, navigateInput, goStep, reloadTab, stopLoading, selectTab, closeTab, openTab, setView, View, AgentTask, clearNavError, isTerminal , isBookmarked, toggleBookmark, activeTab, pageText, recordDownload } from '../browser/controller';
import { HOMEPAGE_URL } from '../browser/sites';
import { Menu, toast } from './common';

/** Saves the current page's text as a file and records it in Downloads (BR-007). */
function downloadCurrentPage() {
  const tab = activeTab();
  if (tab.content.kind === 'home' || tab.content.kind === 'error') {
    return toast('Nothing to download on this page.', 'error');
  }
  const text = pageText(tab);
  const blob = new Blob([text], { type: 'text/plain;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const name = `${(tab.title || 'page').replace(/[^\w\- ]+/g, '').trim().slice(0, 60) || 'page'}.txt`;
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  recordDownload({ name, bytes: blob.size, sourceUrl: tab.url });
  toast(`Saved ${name}`);
}

export function BrowserToolbar({ view, onDialog, agentTask, onShowBrowser }: {
  view: View;
  onDialog: (name: 'homepage' | 'history' | 'settings' | 'bookmarks' | 'downloads') => void;
  agentTask?: AgentTask;
  onShowBrowser: () => void;
}) {
  const s = useBrowserState();
  const tab = s.tabs.find((t) => t.id === s.activeTabId) ?? s.tabs[0];
  const [draft, setDraft] = useState<string | null>(null);
  const shown = draft ?? (tab.url === HOMEPAGE_URL ? 'astra://home' : tab.url);
  const canBack = tab.index > 0;
  const canForward = tab.index < tab.history.length - 1;

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    setDraft(null);
    void navigateInput(shown, 'human');
  };

  const tabItems = [
    ...s.tabs.map((t) => ({
      label: `${t.id === tab.id ? '• ' : ''}${t.title}`,
      icon: <Globe size={16} />,
      onSelect: () => selectTab(t.id),
    })),
    { label: 'New tab', icon: <Plus size={16} />, onSelect: () => openTab(HOMEPAGE_URL, 'human'), disabled: s.tabs.length >= 4 },
    { label: 'Close this tab', icon: <X size={16} />, onSelect: () => closeTab(tab.id), danger: true },
  ];

  const menuItems = [
    { label: 'New tab', icon: <Plus size={16} />, onSelect: () => openTab(HOMEPAGE_URL, 'human') },
    { label: 'Go to homepage', icon: <Home size={16} />, onSelect: () => void navigateInput('astra://home') },
    { label: 'Edit homepage', icon: <Pencil size={16} />, onSelect: () => onDialog('homepage') },
    { label: isBookmarked(tab.url) ? 'Remove bookmark' : 'Bookmark this page', icon: <Star size={16} />, onSelect: () => toggleBookmark(tab.url, tab.title) },
    { label: 'Bookmarks', icon: <Star size={16} />, onSelect: () => onDialog('bookmarks') },
    { label: 'Download page as text', icon: <Download size={16} />, onSelect: downloadCurrentPage },
    { label: 'Downloads', icon: <Download size={16} />, onSelect: () => onDialog('downloads') },
    { label: 'History', icon: <History size={16} />, onSelect: () => onDialog('history') },
    { label: 'Browser settings', icon: <Settings2 size={16} />, onSelect: () => onDialog('settings') },
  ];

  const activeAgent = agentTask && !isTerminal(agentTask.status) ? agentTask : undefined;

  return (
    <div className="browser-toolbar" role="toolbar" aria-label="Browser">
      <div className="bt-row">
        <button className="btn icon touch ghost" onClick={() => goStep(-1)} disabled={!canBack} aria-label="Back">
          <ArrowLeft size={18} />
        </button>
        <button className="btn icon touch ghost" onClick={() => goStep(1)} disabled={!canForward} aria-label="Forward">
          <ArrowRight size={18} />
        </button>
        {tab.loading ? (
          <button className="btn icon touch ghost" onClick={() => stopLoading(tab.id)} aria-label="Stop loading">
            <Square size={16} />
          </button>
        ) : (
          <button className="btn icon touch ghost" onClick={reloadTab} aria-label="Reload">
            <RotateCw size={18} />
          </button>
        )}
        <form className="address" onSubmit={submit} role="search">
          {tab.url.startsWith('https:') ? <Lock size={14} aria-hidden="true" color="var(--success)" /> : <Globe size={14} aria-hidden="true" />}
          <label htmlFor="browser-address" className="sr-only">Address or search</label>
          <input
            id="browser-address"
            value={shown}
            onChange={(e) => {
              setDraft(e.target.value);
              clearNavError();
            }}
            onBlur={() => setDraft(null)}
            onFocus={(e) => e.currentTarget.select()}
            placeholder="Search or enter an address"
            autoComplete="off"
            spellCheck={false}
          />
        </form>
        <Menu
          label="Tabs"
          items={tabItems}
          trigger={({ onClick, expanded }) => (
            <button className="btn small touch" onClick={onClick} aria-haspopup="menu" aria-expanded={expanded} aria-label={`Tabs, ${s.tabs.length} open`}>
              <ListTree size={16} /> <span className="hide-sm">{s.tabs.length}</span>
            </button>
          )}
        />
        <Menu
          label="Browser menu"
          items={menuItems}
          trigger={({ onClick, expanded }) => (
            <button className="btn icon touch ghost" onClick={onClick} aria-haspopup="menu" aria-expanded={expanded} aria-label="Browser menu">
              <MoreHorizontal size={18} />
            </button>
          )}
        />
      </div>
      <div className="bt-row" style={{ justifyContent: 'space-between' }}>
        <div className="row" style={{ minWidth: 0, flex: 1 }}>
          {activeAgent ? (
            <button className="agent-chip" onClick={onShowBrowser} aria-label="Show the agent's browser view">
              <Bot size={14} aria-hidden="true" />
              <span className="truncate">Astra is browsing{activeAgent.currentHost ? ` · ${activeAgent.currentHost}` : ''} · step {activeAgent.steps}</span>
            </button>
          ) : (
            <span className="tiny truncate">{s.navError ? <span style={{ color: 'var(--error)' }} role="alert">{s.navError}</span> : tab.loading ? 'Loading…' : tab.title}</span>
          )}
        </div>
        <div className="canvas-switch" role="radiogroup" aria-label="Canvas view">
          <button role="radio" aria-checked={view === 'chat'} onClick={() => setView('chat')}>
            <MessageSquare size={14} aria-hidden="true" /> Chat
          </button>
          <button role="radio" aria-checked={view === 'browser'} onClick={() => setView('browser')}>
            <Globe size={14} aria-hidden="true" /> Browser
          </button>
        </div>
      </div>
      {tab.loading && <div className="progress-bar" aria-hidden="true"><span /></div>}
    </div>
  );
}
