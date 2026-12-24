import React, { useEffect, useRef, useState } from 'react';
import { ArrowUp, Mic, MicOff, Plus, Square, X, RotateCw, Check, Plug, Paperclip } from 'lucide-react';
import { useStore } from '../store';
import { Attachment, uid } from '../types';
import { toast } from './common';

export type Mode = 'chat' | 'agent';
export interface PendingAttachment extends Attachment {
  status: 'uploading' | 'ready' | 'error';
  error?: string;
  file?: File;
}

// Drafts live outside component state so they survive route changes and remounts.
const drafts = new Map<string, { text: string; attachments: PendingAttachment[]; connectorIds?: string[] }>();

const MAX_BYTES = 10 * 1024 * 1024;
const ACCEPT = 'image/*,.pdf,.txt,.md,.csv,.json,.docx,.xlsx,.pptx';

function readAttachment(file: File): Promise<PendingAttachment> {
  const base: PendingAttachment = {
    id: uid(),
    name: file.name,
    sizeBytes: file.size,
    mimeType: file.type || 'application/octet-stream',
    kind: file.type.startsWith('image/') ? 'image' : 'file',
    status: 'uploading',
    file,
  };
  if (file.size > MAX_BYTES) {
    return Promise.resolve({ ...base, status: 'error', error: 'Too large (max 10 MB)' });
  }
  if (!base.kind || base.kind === 'file') {
    return Promise.resolve({ ...base, status: 'ready' });
  }
  return new Promise((resolve) => {
    const reader = new FileReader();
    reader.onload = () => resolve({ ...base, status: 'ready', dataUrl: String(reader.result) });
    reader.onerror = () => resolve({ ...base, status: 'error', error: 'Upload failed. Remove and try again.' });
    reader.readAsDataURL(file);
  });
}

function isTouchDevice() {
  return typeof window !== 'undefined' && window.matchMedia?.('(pointer: coarse)').matches;
}

export function Composer({
  draftKey,
  mode,
  onModeChange,
  modeLocked,
  placeholder,
  onSend,
  showStop,
  onStop,
  busy,
  offline,
  autoFocus,
  footerHint,
  topBar,
}: {
  draftKey: string;
  mode: Mode;
  onModeChange: (m: Mode) => void;
  modeLocked?: boolean;
  placeholder?: string;
  onSend: (text: string, attachments: Attachment[], mode: Mode, connectorIds?: string[]) => void;
  showStop?: boolean;
  onStop?: () => void;
  busy?: boolean;
  offline?: boolean;
  autoFocus?: boolean;
  footerHint?: React.ReactNode;
  /** Optional bar above the composer (used for browser agent controls). */
  topBar?: React.ReactNode;
}) {
  const initial = drafts.get(draftKey);
  const [text, setText] = useState(initial?.text ?? '');
  const [attachments, setAttachments] = useState<PendingAttachment[]>(initial?.attachments ?? []);
  const [connectorIds, setConnectorIds] = useState<string[]>(initial?.connectorIds ?? []);
  const [menuOpen, setMenuOpen] = useState(false);
  const plusRef = useRef<HTMLDivElement>(null);
  const { state: storeState } = useStore();
  const connectedConnectors = storeState.connectors.filter((c) => c.connected);
  const selectedConnectors = storeState.connectors.filter((c) => connectorIds.includes(c.id));
  const [dragging, setDragging] = useState(false);
  const [modeNote, setModeNote] = useState<string | null>(null);
  const [listening, setListening] = useState(false);
  const taRef = useRef<HTMLTextAreaElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const recRef = useRef<any>(null);
  const SpeechCtor: any = typeof window !== 'undefined' ? (window as any).SpeechRecognition ?? (window as any).webkitSpeechRecognition : null;

  // Persist draft on every change so a remount or route change restores it.
  useEffect(() => {
    drafts.set(draftKey, { text, attachments, connectorIds });
  }, [draftKey, text, attachments, connectorIds]);

  // The + menu closes on outside click and Escape.
  useEffect(() => {
    if (!menuOpen) return;
    const onDown = (e: MouseEvent) => {
      if (!plusRef.current?.contains(e.target as Node)) setMenuOpen(false);
    };
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setMenuOpen(false);
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [menuOpen]);

  useEffect(() => {
    if (autoFocus) taRef.current?.focus();
  }, [autoFocus, draftKey]);

  // Auto-grow up to a cap, then scroll inside the textarea.
  useEffect(() => {
    const el = taRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 200)}px`;
  }, [text]);

  const ready = attachments.filter((a) => a.status === 'ready');
  const uploading = attachments.some((a) => a.status === 'uploading');
  const canSend = !offline && !uploading && (text.trim().length > 0 || ready.length > 0) && !busy;

  const send = () => {
    if (!canSend) return;
    onSend(text.trim(), ready.map(({ file, status, error, ...a }) => a), mode, connectorIds);
    setText('');
    setAttachments([]);
    setConnectorIds([]);
    setModeNote(null);
  };

  const onKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.nativeEvent.isComposing) return;
    // Desktop: Enter sends, Shift+Enter inserts a newline. Touch: Enter is a newline; use the send button.
    if (e.key === 'Enter' && !e.shiftKey && !isTouchDevice()) {
      e.preventDefault();
      send();
    }
  };

  const addFiles = async (files: FileList | File[]) => {
    const list = Array.from(files);
    if (!list.length) return;
    const placeholders = list.map((f) => ({
      id: uid(), name: f.name, sizeBytes: f.size, mimeType: f.type, kind: 'file' as const, status: 'uploading' as const,
    }));
    setAttachments((prev) => [...prev, ...placeholders]);
    const results = await Promise.all(list.map(readAttachment));
    setAttachments((prev) =>
      prev.map((a) => {
        const idx = placeholders.findIndex((p) => p.id === a.id);
        return idx >= 0 ? results[idx] : a;
      }),
    );
    results.forEach((r) => r.status === 'error' && toast(`${r.name}: ${r.error}`, 'error'));
  };

  const retryAttachment = (a: PendingAttachment) => {
    if (!a.file) return;
    const file = a.file;
    setAttachments((prev) => prev.filter((x) => x.id !== a.id));
    void addFiles([file]);
  };

  const switchMode = (m: Mode) => {
    if (m === mode || modeLocked) return;
    onModeChange(m);
    setModeNote(
      m === 'agent'
        ? 'Agent mode runs longer, multi-step work. Your draft is kept — press Send when ready.'
        : 'Chat mode gives quick answers. Your draft is kept.',
    );
  };

  const toggleVoice = () => {
    if (!SpeechCtor) return;
    if (listening) {
      recRef.current?.stop();
      setListening(false);
      return;
    }
    const rec = new SpeechCtor();
    rec.lang = 'en-US';
    rec.interimResults = false;
    rec.onresult = (ev: any) => {
      const transcript = Array.from(ev.results).map((r: any) => r[0].transcript).join(' ');
      setText((t) => (t ? `${t} ${transcript}` : transcript));
    };
    rec.onerror = () => {
      setListening(false);
      toast('Voice input failed. Check microphone permission and try again.', 'error');
    };
    rec.onend = () => setListening(false);
    recRef.current = rec;
    rec.start();
    setListening(true);
  };

  return (
    <div className="composer-wrap">
      {topBar}
      {modeNote && (
        <div className="mode-note" role="status">
          {modeNote}
        </div>
      )}
      <div
        className={`composer ${dragging ? 'drop' : ''}`}
        onDragOver={(e) => {
          if (e.dataTransfer.types.includes('Files')) {
            e.preventDefault();
            setDragging(true);
          }
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragging(false);
          void addFiles(e.dataTransfer.files);
        }}
      >
        {dragging && <div className="help" style={{ textAlign: 'center', padding: 8 }}>Drop files to attach</div>}
        {selectedConnectors.length > 0 && (
          <div className="connector-tray" aria-label="Connectors for this message">
            {selectedConnectors.map((c) => (
              <span key={c.id} className="connector-chip">
                {c.logo && <img src={c.logo} alt="" width={14} height={14} />}
                <span className="truncate">{c.name}</span>
                <button className="chip-x" onClick={() => setConnectorIds((ids) => ids.filter((x) => x !== c.id))} aria-label={`Remove ${c.name} from this message`}>
                  <X size={12} />
                </button>
              </span>
            ))}
          </div>
        )}
        {attachments.length > 0 && (
          <div className="attach-tray" aria-label="Attachments">
            {attachments.map((a) => (
              <div key={a.id} className={`attach ${a.status === 'error' ? 'error' : a.status === 'uploading' ? 'uploading' : ''}`}>
                {a.dataUrl ? <img src={a.dataUrl} alt="" /> : null}
                <span className="truncate" style={{ maxWidth: 140 }}>{a.name}</span>
                <span className="tiny">
                  {a.status === 'uploading' ? 'Uploading…' : a.status === 'error' ? a.error : ''}
                </span>
                {a.status === 'error' && (
                  <button className="btn icon small ghost" onClick={() => retryAttachment(a)} aria-label={`Retry ${a.name}`}>
                    <RotateCw size={14} />
                  </button>
                )}
                <button
                  className="btn icon small ghost"
                  onClick={() => setAttachments((prev) => prev.filter((x) => x.id !== a.id))}
                  aria-label={`Remove ${a.name}`}
                >
                  <X size={14} />
                </button>
              </div>
            ))}
          </div>
        )}
        <label className="sr-only" htmlFor={`composer-${draftKey}`}>Message</label>
        <textarea
          id={`composer-${draftKey}`}
          ref={taRef}
          rows={1}
          value={text}
          placeholder={offline ? 'Offline — you can draft, but sending is paused' : placeholder ?? 'Message Astra…'}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={onKeyDown}
          aria-describedby={`hint-${draftKey}`}
        />
        <div className="composer-bar">
          <input
            ref={fileRef}
            type="file"
            multiple
            accept={ACCEPT}
            hidden
            onChange={(e) => {
              if (e.target.files) void addFiles(e.target.files);
              e.target.value = '';
            }}
          />
          <div className="plus-wrap" ref={plusRef}>
            <button
              className="btn icon touch"
              onClick={() => setMenuOpen((o) => !o)}
              aria-haspopup="menu"
              aria-expanded={menuOpen}
              aria-label="Add files or connectors"
              title="Add files or connectors"
            >
              <Plus size={18} />
            </button>
            {menuOpen && (
              <div className="plus-menu" role="menu" aria-label="Add to message">
                <button role="menuitem" className="plus-item" onClick={() => { setMenuOpen(false); fileRef.current?.click(); }}>
                  <Paperclip size={16} aria-hidden="true" /> Attach files
                </button>
                <div className="plus-section" role="group" aria-label="Connectors">
                  <div className="tiny plus-heading">Connectors</div>
                  {connectedConnectors.length === 0 && <div className="tiny plus-empty">No connected connectors yet.</div>}
                  {connectedConnectors.map((c) => {
                    const on = connectorIds.includes(c.id);
                    return (
                      <button
                        key={c.id}
                        role="menuitemcheckbox"
                        aria-checked={on}
                        className="plus-item"
                        onClick={() => setConnectorIds((ids) => (on ? ids.filter((x) => x !== c.id) : [...ids, c.id]))}
                      >
                        {c.logo ? <img src={c.logo} alt="" width={16} height={16} /> : <Plug size={16} aria-hidden="true" />}
                        <span className="grow truncate">{c.name}</span>
                        {on && <Check size={14} aria-hidden="true" />}
                      </button>
                    );
                  })}
                  <a className="plus-item" href="#/connectors" onClick={() => setMenuOpen(false)}>
                    <Plug size={16} aria-hidden="true" /> Manage connectors
                  </a>
                </div>
              </div>
            )}
          </div>
          <button
            className={`btn icon touch ${listening ? 'primary' : ''}`}
            onClick={toggleVoice}
            disabled={!SpeechCtor}
            aria-pressed={listening}
            aria-label={listening ? 'Stop voice input' : 'Start voice input'}
            title={SpeechCtor ? 'Voice input' : 'Voice input is not supported in this browser'}
          >
            {listening ? <MicOff size={18} /> : <Mic size={18} />}
          </button>
          <div className="mode-select" role="radiogroup" aria-label="Mode" title={modeLocked ? 'Mode is fixed while this task runs' : undefined}>
            {(['chat', 'agent'] as Mode[]).map((m) => (
              <button
                key={m}
                role="radio"
                aria-checked={mode === m}
                disabled={modeLocked && mode !== m}
                onClick={() => switchMode(m)}
              >
                {m === 'chat' ? 'Chat' : 'Agent'}
              </button>
            ))}
          </div>
          <div className="grow" />
          {showStop ? (
            <button className="btn touch" onClick={onStop} aria-label="Stop task">
              <Square size={14} fill="currentColor" /> Stop
            </button>
          ) : (
            <button
              className="btn primary icon touch"
              onClick={send}
              disabled={!canSend}
              aria-label="Send message"
              title={uploading ? 'Waiting for uploads' : 'Send (Enter)'}
            >
              <ArrowUp size={18} />
            </button>
          )}
        </div>
      </div>
      <div className="hint" id={`hint-${draftKey}`}>
        {footerHint ?? (
          <>
            <span className="kbd">Enter</span> to send · <span className="kbd">Shift</span>+<span className="kbd">Enter</span> for a new line
          </>
        )}
      </div>
    </div>
  );
}

export function clearDraft(key: string) {
  drafts.delete(key);
}

export function setDraft(key: string, text: string) {
  const cur = drafts.get(key);
  drafts.set(key, { text, attachments: cur?.attachments ?? [], connectorIds: cur?.connectorIds });
}
