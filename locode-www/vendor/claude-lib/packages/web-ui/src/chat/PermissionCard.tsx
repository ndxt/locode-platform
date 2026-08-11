import { memo } from 'react';
import {
  ChevronDown,
  ChevronRight,
  GitCompare,
  ShieldQuestion,
  TerminalSquare,
} from 'lucide-react';
import { useTranslation } from '@shenbi/i18n';
import { ASK_USER_QUESTION_TOOL_NAME } from '@local/claude-code-agent-runtime/browser';
import type { PermissionDecision } from '@local/claude-code-agent-runtime/browser';
import { AskUserQuestionPanel } from './AskUserQuestionPanel.js';
import { DiffPreview } from './DiffPreview.js';
import { formatUnknown } from './format.js';
import { StatusPill } from './timelineRenderUtils.js';
import type { TimelineItem } from './types.js';
import { displayToolName, type AgentChatTranslator } from './i18n.js';

export const PermissionPanel = memo(function PermissionPanel({
  item,
  active,
  onResolvePermission,
}: {
  item: Extract<TimelineItem, { type: 'permission' }>;
  active: boolean;
  onResolvePermission(decision: PermissionDecision, options?: { allowAll?: boolean }): void;
}) {
  const { t } = useTranslation('agentChat');
  const isUserQuestion = item.toolName === ASK_USER_QUESTION_TOOL_NAME;
  const dangerous = isDangerousPermissionTool(item.toolName);
  const cardClassName = [
    'timeline-card',
    'permission-card',
    dangerous ? 'danger' : undefined,
    active ? 'active' : undefined,
  ]
    .filter(Boolean)
    .join(' ');
  const allowMainClassName = [
    'primary-button',
    dangerous ? 'danger-primary-button' : undefined,
    'permission-allow-main',
  ]
    .filter(Boolean)
    .join(' ');
  const allowToggleClassName = [
    'primary-button',
    dangerous ? 'danger-primary-button' : undefined,
    'permission-allow-toggle',
  ]
    .filter(Boolean)
    .join(' ');
  return (
    <details className={cardClassName} open={active || item.status !== 'pending'}>
      <summary>
        <ShieldQuestion size={15} />
        {item.displayName && (
          <span className="permission-agent-identity" title={item.runId}>
            {item.displayName}
          </span>
        )}
        <span>{displayToolName(item.toolName, t)}</span>
        <StatusPill status={item.status} />
      </summary>
      <p>{item.message}</p>
      {isUserQuestion ? (
        <AskUserQuestionPanel
          input={item.input}
          active={active}
          decision={item.decision}
          onResolvePermission={decision => onResolvePermission(decision)}
        />
      ) : (
        <>
          {active && (
            <div className="permission-actions">
              <button
                className="secondary-button"
                onClick={() =>
                  onResolvePermission({ behavior: 'deny', message: t('permissions.deniedByUser') })
                }
              >
                {t('permissions.deny')}
              </button>
              <div className="permission-allow-split">
                <button
                  className={allowMainClassName}
                  onClick={() => onResolvePermission({ behavior: 'allow' })}
                >
                  {t('permissions.allow')}
                </button>
                <details className="permission-allow-menu">
                  <summary
                    className={allowToggleClassName}
                    title={t('permissions.moreAllowOptions')}
                  >
                    <ChevronDown size={14} />
                  </summary>
                  <div className="permission-allow-options">
                    <button
                      onClick={() => onResolvePermission({ behavior: 'allow' }, { allowAll: true })}
                    >
                      {allowAllLabel(item.toolName, t)}
                    </button>
                  </div>
                </details>
              </div>
            </div>
          )}
          {item.preview !== undefined ? (
            <details className="permission-preview-details">
              <summary>
                <GitCompare size={14} />
                <span>{t('permissions.showChanges')}</span>
                <ChevronRight size={14} className="card-chevron" />
              </summary>
              <DiffPreview preview={item.preview} compact />
            </details>
          ) : (
            <details className="permission-preview-details">
              <summary>
                <TerminalSquare size={14} />
                <span>{t('permissions.showInput')}</span>
                <ChevronRight size={14} className="card-chevron" />
              </summary>
              <pre>{formatUnknown(item.input)}</pre>
            </details>
          )}
        </>
      )}
    </details>
  );
});

function isDangerousPermissionTool(toolName: string): boolean {
  return toolName === 'Delete';
}

function allowAllLabel(toolName: string, t: AgentChatTranslator): string {
  if (toolName === 'Delete') return t('permissions.allowAllDeletes');
  if (
    toolName === 'Write' ||
    toolName === 'Edit' ||
    toolName === 'CreateDirectory' ||
    toolName === 'Move'
  ) {
    return t('permissions.allowAllCreatesEdits');
  }
  return t('permissions.allowAllTool', { toolName: displayToolName(toolName, t) });
}
