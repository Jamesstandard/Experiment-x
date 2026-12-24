import React from 'react';
import { Sparkles } from 'lucide-react';
import { useStore } from '../store';
import { titleFromPrompt, Attachment } from '../types';
import { navigate } from '../router';
import { kickoff } from '../engine';
import { Composer, Mode, clearDraft, setDraft } from '../components/Composer';
import { OfflineNotice, toast } from '../components/common';

const SUGGESTIONS: { text: string; mode: Mode }[] = [
  { text: 'Explain how a database index speeds up queries, with a simple example', mode: 'chat' },
  { text: 'Research competitor landing pages and summarize the patterns that convert', mode: 'agent' },
  { text: 'Create a 5-slide pitch deck for a community bike-repair cooperative', mode: 'agent' },
  { text: 'Build a spreadsheet tracker for our Q1 hiring pipeline', mode: 'agent' },
];

export function NewTaskPage({ online }: { online: boolean }) {
  const api = useStore();
  const [mode, setMode] = React.useState<Mode>('chat');
  const [fill, setFill] = React.useState<{ text: string; n: number } | null>(null);

  const onSend = (text: string, attachments: Attachment[], m: Mode) => {
    if (!online) return toast('You are offline. Reconnect to start a task.', 'error');
    const task = api.createTask({
      title: titleFromPrompt(text || attachments.map((a) => a.name).join(', ')),
      mode: m,
      prompt: text || `Attached: ${attachments.map((a) => a.name).join(', ')}`,
      attachments,
    });
    clearDraft('new');
    kickoff(api, task.id, m, text, attachments);
    navigate({ name: 'task', id: task.id });
  };

  return (
    <div className="main" style={{ display: 'flex', flexDirection: 'column' }}>
      {!online && <OfflineNotice what="You can draft here, but starting a task is paused." />}
      <div className="page" style={{ display: 'flex', flexDirection: 'column', justifyContent: 'center' }}>
        <div className="page-inner" style={{ maxWidth: 760, paddingTop: 48, paddingBottom: 16, width: '100%' }}>
          <div className="row" style={{ marginBottom: 14 }}>
            <Sparkles size={22} color="var(--accent)" aria-hidden="true" />
            <h1 style={{ fontSize: 26 }}>What can I help you with?</h1>
          </div>
          <p className="muted" style={{ marginBottom: 20 }}>
            Ask a quick question in <strong>Chat</strong>, or switch to <strong>Agent</strong> for research, documents, decks, spreadsheets, and web pages.
          </p>
          <div className="suggestions" aria-label="Example prompts">
            {SUGGESTIONS.map((s) => (
              <button
                key={s.text}
                className="suggestion"
                onClick={() => {
                  setDraft('new', s.text);
                  setMode(s.mode);
                  setFill({ text: s.text, n: (fill?.n ?? 0) + 1 });
                }}
              >
                <span className="tiny" style={{ display: 'block', marginBottom: 4 }}>{s.mode === 'agent' ? 'Agent' : 'Chat'}</span>
                <span className="small">{s.text}</span>
              </button>
            ))}
          </div>
        </div>
      </div>
      <Composer
        key={fill?.n ?? 0}
        draftKey="new"
        mode={mode}
        onModeChange={setMode}
        autoFocus
        offline={!online}
        onSend={onSend}
        placeholder={mode === 'agent' ? 'Describe the work you want done…' : 'Ask anything…'}
        footerHint={undefined}
      />
    </div>
  );
}
