import React from 'react';
import { Circle, Pause, Square, SkipBack, SkipForward } from 'lucide-react';
import {
  useBrowserState,
  activeTab,
  recorderRecord,
  recorderPause,
  recorderStop,
  recorderStepBack,
  recorderStepForward,
} from '../browser/controller';

/** Floating workflow controls, shown only while workflow recording is on (BR-020). */
export function WorkflowControls() {
  const s = useBrowserState();
  const tab = activeTab();
  const r = s.recorder;
  if (!r.enabled) return null;
  const canBack = tab.index > 0;
  const canForward = tab.index < tab.history.length - 1;
  const label = r.status === 'recording' ? 'Recording' : r.status === 'paused' ? 'Paused' : 'Ready';
  const btn = (name: string, icon: React.ReactNode, onClick: () => void, disabled = false, active = false) => (
    <button
      type="button"
      className={`btn icon touch ${active ? 'primary' : 'ghost'}`}
      onClick={onClick}
      disabled={disabled}
      aria-label={name}
      title={name}
      aria-pressed={active || undefined}
    >
      {icon}
    </button>
  );
  return (
    <div
      className="workflow-controls"
      role="group"
      aria-label="Workflow controls"
      style={{
        position: 'absolute',
        right: 16,
        bottom: 16,
        display: 'flex',
        alignItems: 'center',
        gap: 4,
        padding: 6,
        borderRadius: 12,
        background: 'var(--bg, #fff)',
        boxShadow: '0 8px 24px rgba(0,0,0,.25)',
        zIndex: 5,
      }}
    >
      <span className="small muted" role="status" style={{ padding: '0 6px' }}>
        {label} · {r.steps.length} steps
      </span>
      {btn('Record', <Circle size={16} color="#dc2626" fill={r.status === 'recording' ? '#dc2626' : 'none'} />, recorderRecord, r.status === 'recording', r.status === 'recording')}
      {btn('Pause', <Pause size={16} />, recorderPause, r.status !== 'recording')}
      {btn('Stop', <Square size={14} />, recorderStop, r.status === 'idle')}
      {btn('Step back', <SkipBack size={16} />, recorderStepBack, !canBack)}
      {btn('Step forward', <SkipForward size={16} />, recorderStepForward, !canForward)}
    </div>
  );
}
