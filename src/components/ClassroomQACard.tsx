import { FormEvent, RefObject, useEffect, useRef, useState } from 'react';
import { QAMessage } from '../types/classroom';
import { INITIAL_QA_MESSAGES, QUICK_SCIENTIFIC_PROMPTS } from '../data/agronomyData';

interface ClassroomQACardProps {
  messages: QAMessage[];
  onSendQuestion: (text: string) => void;
  onClearMessages: () => void;
  inputRef?: RefObject<HTMLInputElement | null>;
  embedded?: boolean;
}

export function ClassroomQACard({
  messages,
  onSendQuestion,
  onClearMessages,
  inputRef,
  embedded = false,
}: ClassroomQACardProps) {
  const [draft, setDraft] = useState('');
  const listRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (listRef.current) {
      listRef.current.scrollTop = listRef.current.scrollHeight;
    }
  }, [messages.length]);

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    const trimmed = draft.trim();
    if (!trimmed) return;
    onSendQuestion(trimmed);
    setDraft('');
  };

  const hasCustomMessages = messages.length > INITIAL_QA_MESSAGES.length;

  const content = (
    <div id="mentor-feed" className="flex-1 flex flex-col justify-between gap-3">
      {!embedded && (
        <header className="flex items-center justify-between gap-2 pb-2 border-b border-light-outline-variant">
          <h2 className="font-title text-title-md text-light-on-surface">
            Agronomy Guide
          </h2>
          {hasCustomMessages && (
            <button
              type="button"
              onClick={onClearMessages}
              className="font-label text-label-md text-light-on-surface-variant hover:text-light-primary transition-colors duration-150 ease-out cursor-pointer"
            >
              Clear
            </button>
          )}
        </header>
      )}

      {embedded && hasCustomMessages && (
        <div className="flex justify-end">
          <button
            type="button"
            onClick={onClearMessages}
            className="font-label text-label-md text-light-on-surface-variant hover:text-light-primary transition-colors duration-150 ease-out cursor-pointer"
          >
            Clear chat
          </button>
        </div>
      )}

      <div
        ref={listRef}
        id="qa-messages"
        className="flex flex-col gap-3 max-h-64 overflow-y-auto agri-scroll pr-1 divide-y divide-light-outline-variant"
      >
        {messages.map((msg, idx) => {
          const isHighlighted = msg.pinned || msg.isAdvisor;
          return (
            <div
              key={msg.id}
              className={`flex flex-col gap-1 ${idx > 0 ? 'pt-3' : ''}`}
            >
              <div className="flex items-center justify-between gap-2">
                <span
                  className={`font-label text-label-md ${
                    isHighlighted ? 'text-light-primary' : 'text-light-on-surface'
                  }`}
                >
                  {msg.author}
                </span>
                <span className="font-mono text-mono-sm text-light-on-surface-variant tabular-nums">
                  {msg.timestamp}
                </span>
              </div>
              <p
                className={`font-body text-body-md text-pretty leading-relaxed ${
                  isHighlighted
                    ? 'text-light-on-surface'
                    : 'text-light-on-surface-variant'
                }`}
              >
                {msg.body}
              </p>
            </div>
          );
        })}
      </div>

      <div className="flex flex-col gap-2.5 pt-3 border-t border-light-outline-variant">
        <div className="flex flex-wrap items-center gap-1.5">
          {QUICK_SCIENTIFIC_PROMPTS.map((prompt) => (
            <button
              key={prompt}
              type="button"
              onClick={() => onSendQuestion(prompt)}
              className="px-2.5 py-1 rounded-sm bg-light-surface-container-low hover:bg-light-surface-container font-label text-label-sm text-light-on-surface-variant hover:text-light-primary transition-colors duration-150 ease-out cursor-pointer"
            >
              {prompt}
            </button>
          ))}
        </div>

        <form
          id="qa-form"
          onSubmit={handleSubmit}
          className="flex items-center gap-2"
        >
          <input
            ref={inputRef}
            id="qa-input"
            type="text"
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            placeholder="Ask about water, soil, or plant health..."
            aria-label="Ask agronomy guide a question"
            className="flex-1 min-w-0 px-3 py-2 rounded-md bg-light-surface-container-low border border-light-outline-variant font-body text-body-md text-light-on-surface placeholder:text-light-on-surface-variant focus:border-light-primary focus:outline-none focus-visible:ring-2 focus-visible:ring-light-primary"
          />
          <button
            type="submit"
            className="inline-flex items-center justify-center px-4 py-2 rounded-md bg-light-primary text-light-on-primary border border-light-primary hover:bg-light-primary-container font-label text-label-md transition-colors duration-150 ease-out whitespace-nowrap shrink-0 cursor-pointer"
          >
            Ask
          </button>
        </form>
      </div>
    </div>
  );

  if (embedded) {
    return content;
  }

  return (
    <article className="flex flex-col p-gutter-md rounded bg-light-surface-container-lowest border border-light-outline-variant">
      {content}
    </article>
  );
}
