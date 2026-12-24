import React from 'react';
import { Bot } from 'lucide-react';
import { useBrowserState, setSelectedAgent, setRecorderEnabled, BROWSER_AGENTS } from '../browser/controller';

/**
 * Sits above the composer while the browser is active. Chooses which connected
 * agent receives the next instruction, and switches workflow recording on or off.
 */
export function BrowserActionBar() {
  const s = useBrowserState();
  const agentsOn = s.agentAccess;
  return (
    <div className="browser-action-bar" role="toolbar" aria-label="Browser agent controls" style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap', padding: '6px 10px', borderBottom: '1px solid var(--border)' }}>
      <label className="row" style={{ gap: 6, alignItems: 'center' }}>
        <Bot size={16} aria-hidden="true" />
        <span className="small muted">Agent</span>
        <select
          className="select"
          aria-label="Connected agent"
          value={s.agentId}
          disabled={!agentsOn}
          onChange={(e) => setSelectedAgent(e.target.value)}
        >
          {BROWSER_AGENTS.map((a) => (
            <option key={a.id} value={a.id}>{a.name}</option>
          ))}
        </select>
      </label>
      <span className="small muted">{agentsOn ? 'Connected to browser' : 'Agent browser access is off'}</span>
      <label className="row" style={{ gap: 8, alignItems: 'center', marginLeft: 'auto', cursor: 'pointer' }}>
        <span className="small">Workflow recording</span>
        <input
          type="checkbox"
          role="switch"
          aria-checked={s.recorder.enabled}
          checked={s.recorder.enabled}
          onChange={(e) => setRecorderEnabled(e.target.checked)}
        />
      </label>
    </div>
  );
}
