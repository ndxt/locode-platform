import { Button, Tooltip } from 'antd';
import { Plus, RefreshCw } from 'lucide-react';
import { useTranslation } from '@shenbi/i18n';
import { runtimeComponentText } from './i18n';

export interface ConversationWorkbenchActions {
  refreshDisabled: boolean;
  onRefresh: () => void;
}

export function AgentConversationHeader({
  workbench,
  disabled,
  onNewConversation,
}: {
  workbench?: ConversationWorkbenchActions | undefined;
  disabled: boolean;
  onNewConversation?: (() => void) | undefined;
}) {
  const { t } = useTranslation('agentChat');
  if (!workbench && !onNewConversation) return null;
  const refreshLabel = t('businessAssistant.workbench.refresh');
  const newLabel = runtimeComponentText('newConversation');
  return (
    <div className="locode-agent-chat__conversation-header">
      {workbench && <strong>{t('businessAssistant.workbench.title')}</strong>}
      <div className="locode-agent-chat__conversation-actions">
        {workbench && (
          <Tooltip title={refreshLabel} trigger={['hover', 'focus']}>
            <Button
              type="text"
              size="small"
              aria-label={refreshLabel}
              icon={<RefreshCw size={16} />}
              disabled={workbench.refreshDisabled}
              onClick={workbench.onRefresh}
            />
          </Tooltip>
        )}
        {onNewConversation && (
          <Tooltip title={newLabel} trigger={['hover', 'focus']}>
            <Button
              type="text"
              size="small"
              aria-label={newLabel}
              icon={<Plus size={16} />}
              disabled={disabled}
              onClick={onNewConversation}
            />
          </Tooltip>
        )}
      </div>
    </div>
  );
}
