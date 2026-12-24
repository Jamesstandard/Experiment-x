import { BrowserTaskCard } from './BrowserTaskCard';
import React, { useState } from 'react';
import { AlertTriangle, Check, CheckCircle2, Copy, HelpCircle, ShieldCheck, X, XCircle } from 'lucide-react';
import { Artifact, Task, TimelineEvent } from '../types';
import { ArtifactCard } from './Artifacts';
import { Markdown, StatusBadge, isLive, toast } from './common';

export interface TimelineProps {
  task: Task;
  events: TimelineEvent[];
  artifacts: Artifact[];
  onOpenArtifact: (a: Artifact) => void;
  onAnswer: (eventId: string, value: string | string[]) => void;
  onConfirm: (eventId: string, approved: boolean) => void;
  onRetry: () => void;
  onEditPrompt: (text: string) => void;
}

export function Timeline(props: TimelineProps) {
  const { task, events, artifacts, onOpenArtifact, onAnswer, onConfirm, onRetry, onEditPrompt } = props;
  const lastUserId = [...events].reverse().find((e) => e.type === 'user_message' && !e.payload.queued)?.id;
  return (
    <>
      {events.map((e) => {
        switch (e.type) {
          case 'user_message':
            return <UserTurn key={e.id} event={e} canEdit={e.id === lastUserId && task.status !== 'queued'} onEdit={onEditPrompt} />;
          case 'assistant_message':
            return <AssistantTurn key={e.id} event={e} />;
          case 'status_update':
            return (
              <div key={e.id} className="event-compact" role="status">
                <span aria-hidden="true">•</span> {e.payload.label}
                <span className="tiny">{time(e.createdAt)}</span>
              </div>
            );
          case 'tool_milestone':
            return (
              <div key={e.id} className="event-compact">
                <CheckCircle2 size={14} aria-hidden="true" color="var(--success)" /> {e.payload.label}
                <span className="tiny">{time(e.createdAt)}</span>
              </div>
            );
          case 'plan_update':
            return <PlanSteps key={e.id} steps={e.payload.steps ?? []} />;
          case 'browser_task':
            return <BrowserTaskCard key={e.id} browserTaskId={e.payload.browserTaskId} />;
          case 'question':
            return (
              <ClarificationCard
                key={e.id}
                event={e}
                live={task.status === 'needs_input'}
                onSubmit={(v) => onAnswer(e.id, v)}
              />
            );
          case 'confirmation':
            return (
              <ConfirmationCard
                key={e.id}
                event={e}
                live={task.status === 'needs_input'}
                onDecide={(ok) => onConfirm(e.id, ok)}
              />
            );
          case 'artifact': {
            const a = artifacts.find((x) => x.id === e.payload.artifactId);
            if (!a) {
              return (
                <div key={e.id} className="card small muted">This file was removed from your Files library.</div>
              );
            }
            return (
              <div key={e.id} className="artifact-grid">
                <ArtifactCard artifact={a} onOpen={() => onOpenArtifact(a)} />
              </div>
            );
          }
          case 'error':
            return (
              <div key={e.id} className="card error" role="alert">
                <div className="row"><XCircle size={18} color="var(--error)" /><strong>Something went wrong</strong></div>
                <p className="small muted" style={{ marginTop: 6 }}>{e.payload.message}</p>
                <div className="row" style={{ marginTop: 10 }}>
                  <button className="btn primary small" onClick={onRetry}>Retry</button>
                  <button className="btn small" onClick={() => onEditPrompt(lastUserText(events))}>Edit prompt</button>
                </div>
              </div>
            );
          default:
            return null;
        }
      })}
      {task.status === 'failed' && !events.some((e) => e.type === 'error') && (
        <div className="card error" role="alert">
          <strong>This task failed.</strong>
          <div className="row" style={{ marginTop: 10 }}>
            <button className="btn primary small" onClick={onRetry}>Retry</button>
          </div>
        </div>
      )}
    </>
  );
}

function lastUserText(events: TimelineEvent[]) {
  return [...events].reverse().find((e) => e.type === 'user_message')?.payload.text ?? '';
}

export function time(iso: string) {
  return new Date(iso).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
}

function UserTurn({ event, canEdit, onEdit }: { event: TimelineEvent; canEdit: boolean; onEdit: (t: string) => void }) {
  const atts: any[] = event.payload.attachments ?? [];
  return (
    <div className="user-turn" data-event="user">
      {atts.length > 0 && (
        <div className="row wrap" style={{ marginBottom: 6, justifyContent: 'flex-end' }}>
          {atts.map((a) => (
            <span key={a.id} className="badge">
              {a.kind === 'image' && a.dataUrl ? <img src={a.dataUrl} alt="" style={{ width: 24, height: 24, borderRadius: 4, objectFit: 'cover' }} /> : null}
              {a.name}
            </span>
          ))}
        </div>
      )}
      <div className="body">{event.payload.text}</div>
      <div className="meta">
        {event.payload.queued && <span className="badge">Queued after current run</span>}
        <span className="tiny" title={new Date(event.createdAt).toLocaleString()}>{time(event.createdAt)}</span>
        <button className="btn ghost small icon" aria-label="Copy message" onClick={() => navigator.clipboard?.writeText(event.payload.text).then(() => toast('Copied'))}>
          <Copy size={14} />
        </button>
        {canEdit && (
          <button className="btn ghost small" onClick={() => onEdit(event.payload.text)}>Edit</button>
        )}
      </div>
    </div>
  );
}

function AssistantTurn({ event }: { event: TimelineEvent }) {
  const text: string = event.payload.text ?? '';
  const streaming = !!event.payload.streaming;
  return (
    <div className="assistant-turn" data-event="assistant">
      {text ? (
        <div className={streaming ? 'cursor' : ''}>
          <Markdown text={text} />
        </div>
      ) : (
        <span className="cursor muted small">Thinking</span>
      )}
      {!streaming && text && (
        <div className="turn-actions">
          <button className="btn ghost small" onClick={() => navigator.clipboard?.writeText(text).then(() => toast('Copied'))}>
            <Copy size={14} /> Copy
          </button>
        </div>
      )}
    </div>
  );
}

export function PlanSteps({ steps }: { steps: { label: string; status: string }[] }) {
  if (!steps.length) return null;
  return (
    <div className="card" aria-label="Plan" style={{ padding: '10px 14px' }}>
      <div className="tiny" style={{ marginBottom: 4, fontWeight: 600 }}>Plan</div>
      {steps.map((s, i) => (
        <div key={i} className={`step ${s.status}`} aria-current={s.status === 'current' ? 'step' : undefined}>
          <span className="step-mark" aria-hidden="true">{s.status === 'done' ? '✓' : i + 1}</span>
          <span>{s.label}</span>
          <span className="sr-only">{s.status === 'done' ? '(completed)' : s.status === 'current' ? '(current)' : '(remaining)'}</span>
        </div>
      ))}
    </div>
  );
}

export function ClarificationCard({ event, live, onSubmit }: {
  event: TimelineEvent;
  live: boolean;
  onSubmit: (v: string | string[]) => void;
}) {
  const { question, context, options = [], multi, answer } = event.payload;
  const answered = answer !== undefined;
  const [selected, setSelected] = useState<string[]>([]);
  const [custom, setCustom] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const toggle = (o: string) =>
    setSelected((s) => (multi ? (s.includes(o) ? s.filter((x) => x !== o) : [...s, o]) : [o]));
  const value = [...selected, ...(custom.trim() ? [custom.trim()] : [])];
  const submit = () => {
    if (!value.length || submitting) return;
    setSubmitting(true);
    onSubmit(multi ? value : value[0]);
  };
  const closedByStop = answer === null;
  return (
    <section className={`card ${answered || closedByStop ? '' : 'needs'}`} aria-labelledby={`q-${event.id}`} data-event="question">
      <div className="row" style={{ alignItems: 'flex-start' }}>
        <HelpCircle size={18} color="var(--warning)" style={{ marginTop: 2, flex: '0 0 auto' }} />
        <div className="grow">
          <div id={`q-${event.id}`} style={{ fontWeight: 600 }}>{question}</div>
          {context && <p className="small muted" style={{ marginTop: 4 }}>{context}</p>}
        </div>
        {!answered && !closedByStop && <span className="badge warning">Needs input</span>}
      </div>
      {answered && (
        <div className="answered" role="status">
          <Check size={16} /> You answered: {Array.isArray(answer) ? answer.join(', ') : answer}
        </div>
      )}
      {closedByStop && <p className="small muted" style={{ marginTop: 8 }}>Not answered — the task was stopped.</p>}
      {!answered && !closedByStop && (
        <fieldset disabled={!live || submitting} style={{ border: 0, padding: 0, margin: 0, minWidth: 0 }}>
          <legend className="sr-only">Choose an answer</legend>
          {options.length > 0 && (
            <div className="options" role={multi ? 'group' : 'radiogroup'}>
              {options.map((o: string) => {
                const on = selected.includes(o);
                return (
                  <button
                    key={o}
                    className="chip"
                    role={multi ? 'checkbox' : 'radio'}
                    aria-checked={on}
                    onClick={() => toggle(o)}
                  >
                    {on && <Check size={14} />} {o}
                  </button>
                );
              })}
            </div>
          )}
          <div className="answer-box">
            <input
              className="input"
              placeholder="Or type your own answer"
              aria-label="Custom answer"
              value={custom}
              onChange={(e) => setCustom(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && submit()}
            />
          </div>
          <div className="row" style={{ marginTop: 10, justifyContent: 'flex-end' }}>
            <button className="btn ghost" onClick={() => { setSelected([]); setCustom(''); }}>Clear</button>
            <button className="btn primary" onClick={submit} disabled={!value.length || !live || submitting} aria-busy={submitting}>
              {submitting ? 'Sending…' : 'Submit'}
            </button>
          </div>
        </fieldset>
      )}
      {!live && !answered && !closedByStop && (
        <p className="tiny" style={{ marginTop: 8 }}>This question is no longer active. Send a follow-up message to continue.</p>
      )}
    </section>
  );
}

export function ConfirmationCard({ event, live, onDecide }: {
  event: TimelineEvent;
  live: boolean;
  onDecide: (ok: boolean) => void;
}) {
  const { action, target, details = [], approved } = event.payload;
  const decided = approved !== undefined && approved !== null;
  const closedByStop = approved === null;
  return (
    <section className={`card ${decided || closedByStop ? '' : 'needs'}`} aria-labelledby={`c-${event.id}`} data-event="confirmation">
      <div className="row">
        <ShieldCheck size={18} color="var(--warning)" />
        <div className="grow">
          <div id={`c-${event.id}`} style={{ fontWeight: 600 }}>Confirm: {action}</div>
          <div className="small muted">Target: {target}</div>
        </div>
        {!decided && !closedByStop && <span className="badge warning">Approval needed</span>}
      </div>
      <dl className="confirm-detail">
        {details.map((d: { label: string; value: string }) => (
          <React.Fragment key={d.label}>
            <dt>{d.label}</dt>
            <dd>{d.value}</dd>
          </React.Fragment>
        ))}
      </dl>
      {decided && (
        <div className="answered" style={{ color: approved ? 'var(--success)' : 'var(--text-2)' }} role="status">
          {approved ? <><Check size={16} /> You approved this action</> : <><X size={16} /> You cancelled this action</>}
        </div>
      )}
      {closedByStop && <p className="small muted">Not decided — the task was stopped. Nothing was sent.</p>}
      {!decided && !closedByStop && (
        <div className="row" style={{ justifyContent: 'flex-end' }}>
          <button className="btn" onClick={() => onDecide(false)} disabled={!live}>Cancel</button>
          <button className="btn primary" onClick={() => onDecide(true)} disabled={!live}>Confirm</button>
        </div>
      )}
      {!live && !decided && !closedByStop && (
        <p className="tiny" style={{ marginTop: 8 }}>This request is no longer active. Nothing was sent.</p>
      )}
    </section>
  );
}

export function ProgressCard({ task, events, onStop }: { task: Task; events: TimelineEvent[]; onStop: () => void }) {
  const live = isLive(task.status);
  const label = {
    queued: 'Waiting to start',
    planning: 'Planning the approach',
    running: 'Working on it',
    completing: 'Packaging results',
  }[task.status as 'queued' | 'planning' | 'running' | 'completing'];
  const last = [...events].reverse().find((e) => e.type === 'tool_milestone');
  const shown = events.filter((e) => e.type === 'tool_milestone').slice(-4);
  if (!live) return null;
  return (
    <section className="card current" aria-live="polite" aria-label="Task progress" data-event="progress">
      <div className="row between">
        <div className="row">
          <StatusBadge status={task.status} />
          <span className="small" style={{ fontWeight: 600 }}>{label}</span>
        </div>
        <button className="btn small danger" onClick={onStop}>Stop</button>
      </div>
      <div className="progress-bar" style={{ marginTop: 10 }} aria-hidden="true"><span /></div>
      {shown.length > 0 && (
        <ul className="milestone-list" style={{ marginTop: 10 }}>
          {shown.map((m) => (
            <li key={m.id}>
              <CheckCircle2 size={14} color="var(--success)" aria-hidden="true" style={{ marginTop: 3 }} />
              <span>{m.payload.label}</span>
              <span className="tiny" style={{ marginLeft: 'auto' }}>{time(m.createdAt)}</span>
            </li>
          ))}
        </ul>
      )}
      {last == null && <p className="tiny" style={{ marginTop: 8 }}>You can leave this page — the task keeps running.</p>}
    </section>
  );
}

export function ErrorIcon() {
  return <AlertTriangle size={16} />;
}
