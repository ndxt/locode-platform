import { useCurrentLocale } from '@shenbi/i18n';
import { useEffect, useRef, useState } from 'react';
import { Alert, Button, Modal, Popconfirm, Space } from 'antd';
import { useTranslation } from '@shenbi/i18n';
import {
  AgentRuntimeRequestError,
  type AgentRuntimeClient,
  type AgentRuntimeSession,
  type AgentSessionSummary,
} from './agent-runtime-client';

/** Explicit cleanup of owned conversation records; never resumes or cancels a business operation. */
export function AgentConversationManager({
  client,
  applicationId,
  onClose,
  onDeleted,
}: {
  client: AgentRuntimeClient;
  applicationId: string;
  onClose(): void;
  onDeleted(id: string): void;
}) {
  useCurrentLocale();
  const { t } = useTranslation('agentChat');
  const [sessions, setSessions] = useState<AgentRuntimeSession[]>([]);
  const [summary, setSummary] = useState<AgentSessionSummary>();
  const [pending, setPending] = useState(true);
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);
  const [cursor, setCursor] = useState<string>();
  const [nextCursor, setNextCursor] = useState<string>();
  const alive = useRef(false);
  const acting = useRef(false);
  const key = 'businessAssistant.cleanup.';
  useEffect(() => {
    alive.current = true;
    let cancelled = false;
    acting.current = true;
    setPending(true);
    setError('');
    void client
      .listSessions(applicationId, '', cursor)
      .then(({ sessions: items, nextCursor: next }) => {
        if (!cancelled) {
          setSessions((previous) => [
            ...new Map(
              [...(cursor ? previous : []), ...items].map((item) => [item.sessionId, item]),
            ).values(),
          ]);
          setNextCursor(next);
        }
      })
      .catch(() => {
        if (!cancelled) setError('loadFailed');
      })
      .finally(() => {
        if (!cancelled) {
          setPending(false);
          acting.current = false;
        }
      });
    return () => {
      cancelled = true;
      alive.current = false;
    };
  }, [client, applicationId, attempt, cursor]);

  const inspect = async (id: string) => {
    if (acting.current) return;
    acting.current = true;
    setPending(true);
    setSummary(undefined);
    setError('');
    try {
      const result = await client.getSessionSummary(id);
      if (alive.current) setSummary(result);
    } catch {
      if (alive.current) setError('loadFailed');
    } finally {
      if (alive.current) {
        setPending(false);
        acting.current = false;
      }
    }
  };
  const remove = async () => {
    if (!summary?.canDelete || acting.current) return;
    acting.current = true;
    setPending(true);
    setError('');
    try {
      await client.deleteSession(summary.sessionId, {
        revision: summary.revision,
        ...(summary.formRevision ? { discardFormRevision: summary.formRevision } : {}),
      });
      if (alive.current) onDeleted(summary.sessionId);
    } catch (failure) {
      if (alive.current) {
        setSummary(undefined);
        setError(
          failure instanceof AgentRuntimeRequestError && failure.status === 409
            ? 'changed'
            : 'deleteFailed',
        );
      }
    } finally {
      if (alive.current) {
        setPending(false);
        acting.current = false;
      }
    }
  };
  return (
    <Modal
      open
      title={t(key + 'title')}
      footer={null}
      onCancel={onClose}
      closable={!pending}
      mask={{ closable: !pending }}
      keyboard={!pending}
    >
      <Space orientation="vertical" style={{ width: '100%' }}>
        <p>{t(key + 'explanation')}</p>
        {error && <Alert type="warning" title={t(key + error)} />}
        <Button
          disabled={pending}
          onClick={() => {
            setSummary(undefined);
            setCursor(undefined);
            setAttempt((value) => value + 1);
          }}
        >
          {t('businessAssistant.workbench.refresh')}
        </Button>
        {!pending && !sessions.length && !error && <span>{t(key + 'empty')}</span>}
        {sessions.map((item) => (
          <Button
            block
            key={item.sessionId}
            disabled={pending}
            onClick={() => void inspect(item.sessionId)}
          >
            {item.title || t('businessAssistant.workbench.savedConversation')}
          </Button>
        ))}
        {nextCursor && (
          <Button
            disabled={pending}
            onClick={() => {
              setCursor(nextCursor);
              setAttempt((value) => value + 1);
            }}
          >
            {t('businessAssistant.workbench.loadMore')}
          </Button>
        )}
        {summary && (
          <Space orientation="vertical" style={{ width: '100%' }}>
            <strong>{summary.title}</strong>
            {!summary.canDelete ? (
              <Alert type="warning" title={t(key + (summary.reason || 'unknown'))} />
            ) : (
              <>
                <span>{t(key + (summary.formRevision ? 'hasForm' : 'noForm'))}</span>
                <Popconfirm
                  title={t(key + 'confirmTitle')}
                  description={t(key + 'confirmDescription')}
                  okText={t(key + 'confirmDelete')}
                  cancelText={t(key + 'keep')}
                  onConfirm={remove}
                  disabled={pending}
                >
                  <Button danger disabled={pending}>
                    {t(key + 'delete')}
                  </Button>
                </Popconfirm>
              </>
            )}
          </Space>
        )}
      </Space>
    </Modal>
  );
}
