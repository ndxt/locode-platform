import { useCurrentLocale } from '@shenbi/i18n';
import { useEffect, useRef, useState } from 'react';
import { Alert, Button, Modal, Popconfirm, Space } from 'antd';
import { useTranslation } from '@shenbi/i18n';
import { applicationsText } from '../../i18n';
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
  withLocalTitles,
  currentSessionId,
  onClearLocal,
}: {
  client: AgentRuntimeClient;
  applicationId: string;
  onClose(): void;
  onDeleted(id: string, profileId?: string): void | Promise<void>;
  withLocalTitles?(sessions: AgentRuntimeSession[]): Promise<AgentRuntimeSession[]>;
  currentSessionId?: string | undefined;
  onClearLocal?(id: string, profileId?: string): Promise<boolean>;
}) {
  useCurrentLocale();
  const { t } = useTranslation('agentChat');
  const [sessions, setSessions] = useState<AgentRuntimeSession[]>([]);
  const [summary, setSummary] = useState<AgentSessionSummary>();
  const [pending, setPending] = useState(true);
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);
  const [localNotice, setLocalNotice] = useState<'agentLocalCleared' | 'agentLocalClearFailed'>();
  const [cursor, setCursor] = useState<string>();
  const [nextCursor, setNextCursor] = useState<string>();
  const alive = useRef(false);
  const acting = useRef(false);
  const key = 'businessAssistant.cleanup.';
  const localId = summary?.sessionId ?? currentSessionId;
  const localTitle =
    summary?.title ||
    sessions.find((item) => item.sessionId === localId)?.title ||
    t('businessAssistant.workbench.savedConversation');
  const clearLocal = async () => {
    if (!onClearLocal || !localId || acting.current) return;
    acting.current = true;
    setPending(true);
    try {
      const item = sessions.find((entry) => entry.sessionId === localId);
      const cleared = await onClearLocal(localId, item?.profileId);
      if (alive.current) {
        setLocalNotice(cleared ? 'agentLocalCleared' : 'agentLocalClearFailed');
        if (cleared) {
          setSummary(undefined);
          setCursor(undefined);
          setAttempt((value) => value + 1);
        }
      }
    } finally {
      if (alive.current) {
        setPending(false);
        acting.current = false;
      }
    }
  };
  useEffect(() => {
    alive.current = true;
    let cancelled = false;
    acting.current = true;
    setPending(true);
    setError('');
    void client
      .listSessions(applicationId, '', cursor)
      .then(async ({ sessions, nextCursor: next }) => {
        const items = withLocalTitles ? await withLocalTitles(sessions) : sessions;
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
  }, [client, applicationId, attempt, cursor, withLocalTitles]);

  const inspect = async (id: string) => {
    if (acting.current) return;
    acting.current = true;
    setPending(true);
    setSummary(undefined);
    setLocalNotice(undefined);
    setError('');
    try {
      const result = await client.getSessionSummary(id);
      if (alive.current)
        setSummary({
          ...result,
          title: sessions.find((item) => item.sessionId === id)?.title || result.title,
        });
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
      await client.deleteSession(summary);
      if (alive.current) {
        const profile = sessions.find((item) => item.sessionId === summary.sessionId)?.profileId;
        if (profile) await onDeleted(summary.sessionId, profile);
        else await onDeleted(summary.sessionId);
      }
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
        {localNotice && (
          <Alert
            type={localNotice === 'agentLocalCleared' ? 'success' : 'warning'}
            title={applicationsText(localNotice)}
          />
        )}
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
        {localId && onClearLocal && (
          <Popconfirm
            title={applicationsText('agentClearLocalTitle', { title: localTitle })}
            description={applicationsText('agentClearLocalDescription')}
            okText={applicationsText('agentClearLocalApprove')}
            cancelText={t(key + 'keep')}
            disabled={pending}
            onConfirm={clearLocal}
          >
            <Button disabled={pending}>{applicationsText('agentClearLocalConfirm')}</Button>
          </Popconfirm>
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
