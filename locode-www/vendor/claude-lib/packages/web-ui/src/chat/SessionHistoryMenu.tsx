import { useEffect, useRef, useState } from 'react';
import { History, Trash2 } from 'lucide-react';
import { useTranslation } from '@shenbi/i18n';
import type { ChatSessionSummary } from './chatPanelTypes.js';

export function SessionHistoryMenu({
  sessions,
  canManageSessions,
  onSelectSession,
  onDeleteSession,
}: {
  sessions: ChatSessionSummary[];
  canManageSessions: boolean;
  onSelectSession(sessionId: string): void;
  onDeleteSession(sessionId: string): void;
}) {
  const { t } = useTranslation('agentChat');
  const [historyOpen, setHistoryOpen] = useState(false);
  const historyRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!historyOpen) return;

    function handlePointerDown(event: MouseEvent) {
      if (!historyRef.current?.contains(event.target as Node)) setHistoryOpen(false);
    }

    function handleKeyDown(event: globalThis.KeyboardEvent) {
      if (event.key === 'Escape') setHistoryOpen(false);
    }

    document.addEventListener('pointerdown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [historyOpen]);

  return (
    <div className="chat-history-menu" ref={historyRef}>
      <button
        className="icon-button subtle-button"
        onClick={() => setHistoryOpen((open) => !open)}
        title={t('sessions.history')}
        aria-haspopup="menu"
        aria-expanded={historyOpen}
      >
        <History size={16} />
      </button>
      {historyOpen && (
        <div className="chat-history-dropdown" role="menu" aria-label={t('sessions.history')}>
          {sessions.length === 0 ? (
            <div className="chat-history-empty">{t('sessions.noSaved')}</div>
          ) : (
            sessions.map((session) => (
              <div
                key={session.sessionId}
                className={session.active ? 'chat-history-item active' : 'chat-history-item'}
              >
                <button
                  type="button"
                  role="menuitem"
                  disabled={!canManageSessions || session.active}
                  onClick={() => {
                    setHistoryOpen(false);
                    onSelectSession(session.sessionId);
                  }}
                >
                  <span className="chat-history-title">{session.title}</span>
                  <span className="chat-history-meta">
                    {formatSessionTimestamp(session.updatedAt)} ·{' '}
                    {t('sessions.messages', { count: session.messageCount })}
                  </span>
                </button>
                <button
                  type="button"
                  className="chat-history-delete"
                  disabled={!canManageSessions}
                  onClick={() => onDeleteSession(session.sessionId)}
                  title={t('sessions.delete', { title: session.title })}
                >
                  <Trash2 size={14} />
                </button>
              </div>
            ))
          )}
        </div>
      )}
    </div>
  );
}

function formatSessionTimestamp(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}
