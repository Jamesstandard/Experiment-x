import React, { useState } from 'react';
import { ArrowUp, ChevronUp } from 'lucide-react';

/** Slim composer shown while the Browser canvas is active. Expanding returns to the full Composer. */
export function CollapsedComposer({ onSend, onExpand, disabled }: {
  onSend: (text: string) => void;
  onExpand: () => void;
  disabled?: boolean;
}) {
  const [text, setText] = useState('');
  const send = () => {
    const t = text.trim();
    if (!t || disabled) return;
    setText('');
    onSend(t);
  };
  return (
    <div className="composer-wrap composer-collapsed-wrap">
      <div className="composer-collapsed" role="group" aria-label="Ask Astra">
        <button className="btn icon small ghost" onClick={onExpand} aria-label="Expand the chat composer" title="Expand chat composer">
          <ChevronUp size={18} />
        </button>
        <label htmlFor="collapsed-composer" className="sr-only">Ask Astra</label>
        <input
          id="collapsed-composer"
          className="collapsed-input"
          value={text}
          placeholder="Ask Astra…"
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
              e.preventDefault();
              send();
            }
          }}
        />
        <button className="btn primary icon small" onClick={send} disabled={!text.trim() || disabled} aria-label="Send">
          <ArrowUp size={16} />
        </button>
      </div>
    </div>
  );
}
