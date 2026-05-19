import { type KeyboardEvent, useEffect, useRef, useState } from 'react';
import { useTranslation } from '@shenbi/i18n';

export function SessionTitleEditor({
  currentSessionId,
  currentSessionTitle,
  canManageSessions,
  onRenameSession,
}: {
  currentSessionId?: string;
  currentSessionTitle: string;
  canManageSessions: boolean;
  onRenameSession(sessionId: string, title: string): void;
}) {
  const { t } = useTranslation('agentChat');
  const [editingTitle, setEditingTitle] = useState(false);
  const [titleDraft, setTitleDraft] = useState(currentSessionTitle);
  const skipNextTitleCommitRef = useRef(false);
  const hasTitle = currentSessionTitle.trim().length > 0;

  useEffect(() => {
    if (!editingTitle) setTitleDraft(currentSessionTitle);
  }, [currentSessionTitle, editingTitle]);

  function beginTitleEdit() {
    if (!canManageSessions || !currentSessionId) return;
    setTitleDraft(currentSessionTitle);
    setEditingTitle(true);
  }

  function commitTitleEdit() {
    if (!editingTitle) return;
    if (skipNextTitleCommitRef.current) {
      skipNextTitleCommitRef.current = false;
      setTitleDraft(currentSessionTitle);
      return;
    }
    const nextTitle = titleDraft.trim();
    setEditingTitle(false);
    if (!currentSessionId || !nextTitle || nextTitle === currentSessionTitle) {
      setTitleDraft(currentSessionTitle);
      return;
    }
    onRenameSession(currentSessionId, nextTitle);
  }

  function cancelTitleEdit() {
    skipNextTitleCommitRef.current = true;
    setTitleDraft(currentSessionTitle);
    setEditingTitle(false);
    window.setTimeout(() => {
      skipNextTitleCommitRef.current = false;
    }, 0);
  }

  function handleTitleKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === 'Enter') {
      event.preventDefault();
      commitTitleEdit();
    }
    if (event.key === 'Escape') {
      event.preventDefault();
      cancelTitleEdit();
    }
  }

  function handleLabelKeyDown(event: KeyboardEvent<HTMLElement>) {
    if (event.key !== 'Enter') return;
    event.preventDefault();
    beginTitleEdit();
  }

  return (
    <div className={hasTitle || editingTitle ? 'chat-session-title' : 'chat-session-title empty'}>
      {editingTitle ? (
        <input
          value={titleDraft}
          autoFocus
          aria-label={t('header.sessionTitle')}
          onChange={(event) => setTitleDraft(event.target.value)}
          onBlur={commitTitleEdit}
          onKeyDown={handleTitleKeyDown}
        />
      ) : hasTitle ? (
        <strong
          tabIndex={canManageSessions && currentSessionId ? 0 : undefined}
          title={canManageSessions ? t('header.renameSessionHint') : currentSessionTitle}
          onDoubleClick={beginTitleEdit}
          onKeyDown={handleLabelKeyDown}
        >
          {currentSessionTitle}
        </strong>
      ) : (
        <span aria-hidden="true" />
      )}
    </div>
  );
}
