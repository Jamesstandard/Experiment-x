import React from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { Bot, Pause, Play, ShieldAlert, Square, Check, X, HandMetal, Undo2 } from 'lucide-react';
import {
  useBrowserState,
  activeTab,
  activateElement,
  typeInto,
  navigateInput,
  pauseTask,
  resumeTask,
  cancelTask,
  decideApproval,
  AgentTask,
  ACTIVE_STATUSES,
  isTerminal,
  Tab,
} from '../browser/controller';
import type { PageElement, SitePage, Content } from '../browser/sites';
import { toast } from './common';
import { HomeDashboard } from './HomeDashboard';
import { WorkflowControls } from './WorkflowControls';

const STATUS_LABEL: Record<AgentTask['status'], string> = {
  queued: 'Queued',
  running: 'Browsing',
  paused: 'Paused',
  needs_approval: 'Needs your approval',
  needs_user: 'Needs you',
  completed: 'Completed',
  failed: 'Failed',
  stopped: 'Stopped',
};

export function agentBadgeClass(status: AgentTask['status']) {
  if (status === 'completed') return 'badge success';
  if (status === 'failed') return 'badge error';
  if (status === 'needs_approval' || status === 'needs_user' || status === 'paused') return 'badge warning';
  if (status === 'running' || status === 'queued') return 'badge accent';
  return 'badge';
}

export function AgentStatusBadge({ status }: { status: AgentTask['status'] }) {
  return <span className={agentBadgeClass(status)} data-agent-status={status}>{STATUS_LABEL[status]}</span>;
}

/** The task the browser should show: an active one, or the latest that ran in this tab. */
export function currentAgentTask(tab: Tab, tasks: AgentTask[]): AgentTask | undefined {
  return tasks.find((t) => ACTIVE_STATUSES.includes(t.status)) ?? tasks.find((t) => t.tabId === tab.id);
}

export function BrowserView({ onEditHomepage }: { onEditHomepage: () => void }) {
  const s = useBrowserState();
  const tab = activeTab();
  const task = currentAgentTask(tab, s.tasks);
  const locked = !!task && (task.status === 'running' || task.status === 'needs_approval');

  return (
    <div
      className="browser-canvas"
      style={{
        position: 'relative',
        minHeight: '100%',
        backgroundImage: "linear-gradient(rgba(8,12,22,0.78), rgba(8,12,22,0.88)), url('/browser.jpg')",
        backgroundSize: 'cover',
        backgroundPosition: 'center',
      }}
    >
      {task && <AgentStrip task={task} />}
      <div className="browser-page" aria-busy={tab.loading} style={{ background: "color-mix(in srgb, var(--bg) 94%, transparent)" }}>
        {locked && (
          <div className="lock-note" role="status">
            <HandMetal size={16} aria-hidden="true" />
            <span>Astra is controlling this page. Take control to interact, or use the address bar.</span>
          </div>
        )}
        <div className={locked ? 'page-locked' : undefined} aria-disabled={locked || undefined}>
          <PageContent tab={tab} onEditHomepage={onEditHomepage} />
        </div>
      </div>
      <WorkflowControls />
    </div>
  );
}

function PageContent({ tab, onEditHomepage }: { tab: Tab; onEditHomepage: () => void }) {
  const c = tab.content;
  if (c.kind === 'home') {
    const md = useBrowserState().homepage;
    return (
      <div className="browser-inner">
        <div className="row between" style={{ marginBottom: 8 }}>
          <span className="badge">Astra home · editable</span>
          <button className="btn small" onClick={onEditHomepage}>Edit homepage</button>
        </div>
        <div className="md">
          <ReactMarkdown
            remarkPlugins={[remarkGfm]}
            components={{
              a: ({ href, children }) => (
                <a
                  href={href}
                  onClick={(e) => {
                    e.preventDefault();
                    if (href) void navigateInput(href, 'human');
                  }}
                >
                  {children}
                </a>
              ),
            }}
          >
            {md}
          </ReactMarkdown>
        </div>
        <HomeDashboard />
      </div>
    );
  }
  if (c.kind === 'error') {
    return (
      <div className="browser-inner">
        <div className={`card ${c.code === 'blocked' ? 'error' : 'needs'}`} role="alert">
          <strong>
            {c.code === 'blocked'
              ? 'Blocked for your safety'
              : c.code === 'offline'
                ? 'You’re offline'
                : c.code === 'upstream'
                  ? 'This page couldn’t be loaded'
                  : 'Page not found'}
          </strong>
          <p className="small muted" style={{ marginTop: 6 }}>{c.message}</p>
          <p className="tiny" style={{ marginTop: 8, wordBreak: 'break-all' }}>{tab.url}</p>
        </div>
      </div>
    );
  }
  if (c.kind === 'external') {
    return (
      <div className="browser-inner">
        <p className="small muted" role="status">Loading reader view…</p>
      </div>
    );
  }
  if (c.kind === 'reader') {
    return <ReaderPage content={c} />;
  }
  return <SamplePage page={c.page} />;
}

/** Renders a sample page. Interactions go through the controller as the human actor. */
function SamplePage({ page }: { page: SitePage }) {
  return (
    <article className="browser-inner sample-page" aria-label={page.title}>
      <div className="row" style={{ marginBottom: 12 }}>
        <span className="badge">Sample site · runs inside Astra</span>
        <span className="tiny truncate">{page.url}</span>
      </div>
      {page.elements.map((el) => (
        <SampleElement key={el.ref} el={el} />
      ))}
    </article>
  );
}

function SampleElement({ el }: { el: PageElement }) {
  switch (el.kind) {
    case 'heading':
      return <h2 className="sample-heading">{el.name}</h2>;
    case 'text':
      return <p className="sample-text">{el.name}</p>;
    case 'link':
      return (
        <p>
          <a
            href={el.href}
            data-testid={el.testid}
            onClick={(e) => {
              e.preventDefault();
              void activateElement(el.ref, 'human');
            }}
          >
            {el.name}
          </a>
        </p>
      );
    case 'button':
      return (
        <p>
          <button
            className="btn primary"
            data-testid={el.testid}
            disabled={el.disabled}
            onClick={async () => {
              const r = await activateElement(el.ref, 'human');
              if (!r.ok && r.message) toast(r.message, 'error');
            }}
          >
            {el.name}
          </button>
        </p>
      );
    case 'input':
      return (
        <label className="field sample-field">
          <span>{el.name}</span>
          <input
            className="input"
            data-testid={el.testid}
            value={el.value ?? ''}
            onChange={async (e) => {
              const r = await typeInto(el.ref, e.target.value, 'human');
              if (!r.ok && r.message) toast(r.message, 'error');
            }}
          />
        </label>
      );
    case 'password':
      return (
        <label className="field sample-field">
          <span>{el.name} (not stored by Astra)</span>
          <input type="password" className="input" data-testid={el.testid} disabled placeholder="Complete sign-in yourself" />
        </label>
      );
    case 'checkbox':
      return (
        <label className="check-row">
          <input
            type="checkbox"
            data-testid={el.testid}
            checked={!!el.checked}
            onChange={() => void activateElement(el.ref, 'human')}
          />
          <span>{el.name}</span>
        </label>
      );
  }
}

/** Agent activity: identity, goal, host, last action, budget, and the control set (spec §6.5, §12.1). */
function AgentStrip({ task }: { task: AgentTask }) {
  const active = ACTIVE_STATUSES.includes(task.status);
  return (
    <section className="agent-strip" aria-label="Agent activity">
      <div className="row between" style={{ flexWrap: 'wrap', gap: 8 }}>
        <div className="row" style={{ minWidth: 0, flex: 1 }}>
          <Bot size={18} aria-hidden="true" />
          <div style={{ minWidth: 0 }}>
            <div className="truncate" style={{ fontWeight: 600 }}>{task.agentName} · {task.goal}</div>
            <div className="tiny truncate">
              {task.currentHost ? `Host: ${task.currentHost}` : 'No page yet'} · Steps {task.steps}/{task.maxSteps}
              {task.lastAction ? ` · Last: ${task.lastAction}` : ''}
              {task.deadline && active ? ` · Deadline ${new Date(task.deadline).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })}` : ''}
            </div>
          </div>
        </div>
        <AgentStatusBadge status={task.status} />
      </div>

      {task.status === 'needs_approval' && <ApprovalPanel task={task} />}

      {task.status === 'needs_user' && task.blocker && <p className="small" style={{ marginTop: 8, color: 'var(--warning)' }}>{task.blocker}</p>}
      {task.status === 'failed' && task.blocker && <p className="small" style={{ marginTop: 8, color: 'var(--error)' }}>{task.blocker}</p>}
      {task.status === 'stopped' && task.blocker && <p className="small muted" style={{ marginTop: 8 }}>{task.blocker}</p>}

      {(task.status === 'running' || task.status === 'paused' || task.status === 'queued') && (
        <div className="row wrap" style={{ marginTop: 10, justifyContent: 'flex-end' }}>
          {task.status === 'running' && (
            <button className="btn small" onClick={() => pauseTask(task.id, false)}><Pause size={14} /> Pause</button>
          )}
          {task.status === 'running' && (
            <button className="btn small" onClick={() => pauseTask(task.id, true)}><HandMetal size={14} /> Take control</button>
          )}
          {task.status === 'paused' && !task.takeover && (
            <button className="btn small primary" onClick={() => toast(resumeTask(task.id).message ?? 'Resumed')}><Play size={14} /> Resume</button>
          )}
          {task.status === 'paused' && task.takeover && (
            <button className="btn small primary" onClick={() => {
              const r = resumeTask(task.id);
              toast(r.ok ? 'Control returned to Astra' : r.message ?? 'Could not return control', r.ok ? 'info' : 'error');
            }}>
              <Undo2 size={14} /> Return control to Astra
            </button>
          )}
          <button className="btn small danger" onClick={() => cancelTask(task.id)}><Square size={12} fill="currentColor" /> Stop</button>
        </div>
      )}
      {isTerminal(task.status) && task.status === 'completed' && (
        <p className="small" style={{ marginTop: 8 }}>{task.result}</p>
      )}
    </section>
  );
}

/** Approval for a consequential step. Shows the exact action, target and values (spec §10.6). */
export function ApprovalPanel({ task }: { task: AgentTask }) {
  if (task.status !== 'needs_approval' || !task.approval) return null;
  return (
        <div className="approval-card" role="group" aria-label="Approval needed">
          <div className="row" style={{ alignItems: 'flex-start' }}>
            <ShieldAlert size={18} color="var(--warning)" aria-hidden="true" />
            <div className="grow">
              <div style={{ fontWeight: 600 }}>Approve: {task.approval.action}?</div>
              <p className="small">{task.approval.effect}</p>
              <p className="small muted">Astra will do this exact action. If the page changes before you decide, this approval is cancelled.</p>
            </div>
          </div>
          <dl className="confirm-detail">
            {task.approval.details.map((d) => (
              <React.Fragment key={d.label}>
                <dt>{d.label}</dt>
                <dd>{d.value}</dd>
              </React.Fragment>
            ))}
          </dl>
          <div className="row wrap" style={{ justifyContent: 'flex-end' }}>
            <button className="btn" onClick={() => cancelTask(task.id)}><X size={14} /> Stop task</button>
            <button className="btn" onClick={() => decideApproval(task.id, task.approval!.id, false)}>Reject</button>
            <button className="btn primary" onClick={() => decideApproval(task.id, task.approval!.id, true)}>
              <Check size={14} /> Approve
            </button>
          </div>
        </div>
      );
}

/**
 * Reader view for external sites. Text only: scripts, styles, forms, frames and images are
 * never loaded or run. Every link goes back through Astra's address checks.
 */
function ReaderPage({ content }: { content: Extract<Content, { kind: 'reader' }> }) {
  return (
    <article className="browser-inner reader-page" aria-label={content.title}>
      <div className="row" style={{ marginBottom: 12, flexWrap: 'wrap', gap: 8 }}>
        <span className="badge">Reader view · text only · scripts, images and forms are not loaded</span>
        <span className="tiny truncate">{content.finalUrl}</span>
      </div>
      {content.truncated && <p className="small muted">This page was too long. Only the first part is shown.</p>}
      <h1 className="reader-title">{content.title}</h1>
      {content.blocks.map((b, i) => {
        switch (b.kind) {
          case 'heading':
            return <h2 key={i} className="sample-heading">{b.text}</h2>;
          case 'item':
            return <ul key={i} className="reader-list"><li>{b.text}</li></ul>;
          case 'quote':
            return <blockquote key={i} className="reader-quote">{b.text}</blockquote>;
          default:
            return <p key={i} className="sample-text">{b.text}</p>;
        }
      })}
      {content.links.length > 0 && (
        <section aria-label="Links on this page" style={{ marginTop: 20 }}>
          <h3 style={{ fontSize: 14, marginBottom: 8 }}>Links</h3>
          <ul className="reader-links">
            {content.links.map((l) => (
              <li key={l.href}>
                <button className="link-button" onClick={() => void navigateInput(l.href, 'human')}>
                  {l.text}
                </button>
                <div className="tiny truncate">{l.href}</div>
              </li>
            ))}
          </ul>
        </section>
      )}
    </article>
  );
}
