import React, { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { AlertTriangle, CheckCircle2, Clock, Loader2, OctagonX, PauseCircle, XCircle } from 'lucide-react';
import { TaskStatus } from '../types';

// ── Status ─────────────────────────────────────────────────────────────────

export const STATUS_META: Record<TaskStatus, { label: string; cls: string; icon: React.ReactNode; live?: boolean }> = {
  queued: { label: 'Queued', cls: '', icon: <Clock size={12} />, live: true },
  planning: { label: 'Planning', cls: 'accent', icon: <Loader2 size={12} />, live: true },
  running: { label: 'Working', cls: 'accent', icon: <Loader2 size={12} />, live: true },
  needs_input: { label: 'Needs input', cls: 'warning', icon: <AlertTriangle size={12} /> },
  completing: { label: 'Packaging', cls: 'accent', icon: <Loader2 size={12} />, live: true },
  completed: { label: 'Completed', cls: 'success', icon: <CheckCircle2 size={12} /> },
  failed: { label: 'Failed', cls: 'error', icon: <XCircle size={12} /> },
  stopped: { label: 'Stopped', cls: '', icon: <OctagonX size={12} /> },
};

export function StatusBadge({ status }: { status: TaskStatus }) {
  const m = STATUS_META[status];
  return (
    <span className={`badge ${m.cls}`} data-status={status}>
      <span className={m.live ? 'dot pulse' : ''} style={m.live ? undefined : { display: 'none' }} />
      {!m.live && m.icon}
      {m.label}
    </span>
  );
}

export function isLive(status: TaskStatus) {
  return !!STATUS_META[status].live;
}

// ── Markdown (raw HTML is not rendered; links are opened safely) ───────────

export function Markdown({ text, className }: { text: string; className?: string }) {
  return (
    <div className={`md ${className ?? ''}`}>
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        components={{
          a: ({ href, children }) => (
            <a href={href} target="_blank" rel="noopener noreferrer">
              {children}
            </a>
          ),
        }}
      >
        {text}
      </ReactMarkdown>
    </div>
  );
}

// ── Toasts ─────────────────────────────────────────────────────────────────

type Toast = { id: number; msg: string; kind: 'info' | 'error' };
let toasts: Toast[] = [];
const listeners = new Set<() => void>();
let nextToastId = 1;
export function toast(msg: string, kind: 'info' | 'error' = 'info') {
  const t = { id: nextToastId++, msg, kind };
  toasts = [...toasts, t];
  listeners.forEach((l) => l());
  setTimeout(() => {
    toasts = toasts.filter((x) => x.id !== t.id);
    listeners.forEach((l) => l());
  }, 3600);
}
function subscribe(l: () => void) {
  listeners.add(l);
  return () => listeners.delete(l);
}
export function Toaster() {
  const list = useSyncExternalStore(subscribe, () => toasts);
  return (
    <div className="toast-stack" role="status" aria-live="polite">
      {list.map((t) => (
        <div key={t.id} className={`toast ${t.kind}`}>
          {t.msg}
        </div>
      ))}
    </div>
  );
}

// ── Menu (accessible popover) ──────────────────────────────────────────────

export interface MenuItem {
  label: string;
  icon?: React.ReactNode;
  onSelect: () => void;
  danger?: boolean;
  disabled?: boolean;
}

export function Menu({ items, label, trigger, align = 'right' }: {
  items: MenuItem[];
  label: string;
  trigger: (props: { onClick: () => void; expanded: boolean }) => React.ReactNode;
  align?: 'left' | 'right';
}) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent | KeyboardEvent) => {
      if (e instanceof KeyboardEvent) {
        if (e.key === 'Escape') setOpen(false);
        return;
      }
      if (!ref.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', close);
    document.addEventListener('keydown', close);
    return () => {
      document.removeEventListener('mousedown', close);
      document.removeEventListener('keydown', close);
    };
  }, [open]);
  return (
    <div className="menu-wrap" ref={ref}>
      {trigger({ onClick: () => setOpen((o) => !o), expanded: open })}
      {open && (
        <div
          className="menu"
          role="menu"
          aria-label={label}
          style={{ [align]: 0, top: '100%', marginTop: 4 }}
        >
          {items.map((it) => (
            <button
              key={it.label}
              role="menuitem"
              className={it.danger ? 'danger' : ''}
              disabled={it.disabled}
              onClick={() => {
                setOpen(false);
                it.onSelect();
              }}
            >
              {it.icon}
              {it.label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

// ── Empty / notice states ──────────────────────────────────────────────────

export function EmptyState({ icon, title, body, action }: {
  icon?: React.ReactNode;
  title: string;
  body?: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="empty" role="status">
      {icon}
      <h3>{title}</h3>
      {body && <p>{body}</p>}
      {action}
    </div>
  );
}

export function LoadingRows({ n = 4 }: { n?: number }) {
  return (
    <div aria-busy="true" aria-label="Loading">
      {Array.from({ length: n }).map((_, i) => (
        <div key={i} className="skeleton" />
      ))}
    </div>
  );
}

export function useLoading(ms = 350) {
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    const id = setTimeout(() => setLoading(false), ms);
    return () => clearTimeout(id);
  }, [ms]);
  return loading;
}

export function OfflineNotice({ what }: { what: string }) {
  return (
    <div className="card needs" role="alert" style={{ marginBottom: 14 }}>
      <div className="row">
        <PauseCircle size={18} />
        <div>
          <strong>You're offline.</strong> {what} Your changes are saved on this device and will sync when you reconnect.
        </div>
      </div>
    </div>
  );
}

export function formatSize(bytes?: number) {
  if (bytes == null) return '—';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

export function Spinner() {
  return <Loader2 size={16} className="spin" aria-hidden="true" />;
}
