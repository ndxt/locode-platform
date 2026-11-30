import { useRef, useState } from 'react';
import { Button, Popconfirm, Tooltip } from 'antd';
import { Eraser } from 'lucide-react';
import { useTranslation } from '@shenbi/i18n';
import { runtimeComponentText } from './i18n';

export type PrepareConversationDelete = (id: string) => Promise<() => Promise<void>>;

type Confirmation =
  | { status: 'loading' | 'deleting' }
  | { status: 'ready'; remove: () => Promise<void> }
  | { status: 'error'; message: string };

export function AgentConversationDelete({
  sessionId,
  prepare,
  disabled,
}: {
  sessionId: string;
  prepare: PrepareConversationDelete;
  disabled: boolean;
}) {
  const { t } = useTranslation('agentChat');
  const [confirmation, setConfirmation] = useState<Confirmation | null>(null);
  const attempt = useRef(0);
  const label = runtimeComponentText('deleteConversation');
  const deleting = confirmation?.status === 'deleting';

  async function changeOpen(open: boolean) {
    if (deleting) return;
    const current = ++attempt.current;
    if (!open || disabled) {
      setConfirmation(null);
      return;
    }
    setConfirmation({ status: 'loading' });
    try {
      const remove = await prepare(sessionId);
      if (current === attempt.current) setConfirmation({ status: 'ready', remove });
    } catch (error) {
      if (current === attempt.current) {
        setConfirmation({
          status: 'error',
          message:
            error instanceof Error ? error.message : t('businessAssistant.cleanup.loadFailed'),
        });
      }
    }
  }

  async function confirm() {
    if (disabled || confirmation?.status !== 'ready') return;
    setConfirmation({ status: 'deleting' });
    try {
      await confirmation.remove();
      setConfirmation(null);
    } catch (error) {
      setConfirmation({
        status: 'error',
        message:
          error instanceof Error ? error.message : t('businessAssistant.cleanup.deleteFailed'),
      });
    }
  }

  return (
    <span
      className="locode-agent-chat__conversation-delete"
      data-open={confirmation ? true : undefined}
      onClick={(event) => event.stopPropagation()}
    >
      <Popconfirm
        open={!!confirmation}
        onOpenChange={changeOpen}
        title={t('businessAssistant.cleanup.confirmTitle')}
        description={
          confirmation?.status === 'error' ? (
            <span role="alert">{confirmation.message}</span>
          ) : (
            runtimeComponentText('deleteConversationDescription')
          )
        }
        okText={t('businessAssistant.cleanup.confirmDelete')}
        cancelText={t('businessAssistant.cleanup.keep')}
        cancelButtonProps={{ disabled: deleting }}
        okButtonProps={{
          danger: true,
          disabled: disabled || confirmation?.status !== 'ready',
          loading: deleting || confirmation?.status === 'loading',
          onClick: confirm,
        }}
      >
        <Tooltip title={confirmation ? undefined : label} trigger={['hover', 'focus']}>
          <Button
            type="text"
            size="small"
            danger
            aria-label={label}
            icon={<Eraser size={16} />}
            disabled={disabled}
          />
        </Tooltip>
      </Popconfirm>
    </span>
  );
}
