import { memo } from 'react';
import {
  ChevronDown,
  ChevronRight,
  GitCompare,
  ShieldQuestion,
  TerminalSquare,
} from 'lucide-react';
import { useTranslation } from '@shenbi/i18n';
import {
  ASK_USER_QUESTION_TOOL_NAME,
  AGENT_TURN_LIMIT_PERMISSION_NAME,
} from '@local/claude-code-agent-runtime/browser';
import type { PermissionDecision } from '@local/claude-code-agent-runtime/browser';
import { AskUserQuestionPanel } from './AskUserQuestionPanel.js';
import { DiffPreview } from './DiffPreview.js';
import { formatUnknown } from './format.js';
import { StatusPill } from './timelineRenderUtils.js';
import type { TimelineItem } from './types.js';
import { displayToolName } from './i18n.js';
import { permissionDisplayStatus } from './toolPermissionStatus.js';
import { TurnLimitPermissionPanel } from './TurnLimitPermissionPanel.js';
import {
  formatWorkspacePathText,
  formatWorkspaceToolValue,
  isWorkspaceFileTool,
  useWorkspaceRoot,
} from './workspacePathDisplay.js';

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
  const workspaceRoot = useWorkspaceRoot();
  const message = isWorkspaceFileTool(item.toolName)
    ? formatWorkspacePathText(item.message, workspaceRoot)
    : item.message;
  const isUserQuestion = item.toolName === ASK_USER_QUESTION_TOOL_NAME;
  const isTurnLimit = item.toolName === AGENT_TURN_LIMIT_PERMISSION_NAME;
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
        <StatusPill status={permissionDisplayStatus(item.decision, item.status)} />
      </summary>
      {!isTurnLimit && <p>{message}</p>}
      {isTurnLimit ? (
        <TurnLimitPermissionPanel
          input={item.input}
          active={active}
          decision={item.decision}
          onResolvePermission={onResolvePermission}
        />
      ) : isUserQuestion ? (
        <AskUserQuestionPanel
          input={item.input}
          active={active}
          decision={item.decision}
          onResolvePermission={(decision) => onResolvePermission(decision)}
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
                <details
                  className="permission-allow-menu"
                  onToggle={(event) => {
                    if (event.currentTarget.open) {
                      event.currentTarget
                        .querySelector<HTMLElement>('.permission-allow-options')
                        ?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
                    }
                  }}
                  onBlur={(event) => {
                    if (!event.currentTarget.contains(event.relatedTarget)) {
                      event.currentTarget.open = false;
                    }
                  }}
                  onKeyDown={(event) => {
                    if (event.key === 'Escape') {
                      event.currentTarget.open = false;
                      event.currentTarget.querySelector('summary')?.focus();
                      event.stopPropagation();
                    }
                  }}
                >
                  <summary
                    className={`primary-button permission-allow-toggle${dangerous ? ' danger-primary-button' : ''}`}
                    aria-label={t('permissions.moreAllowOptions')}
                    title={t('permissions.moreAllowOptions')}
                  >
                    <ChevronDown size={14} />
                  </summary>
                  <div className="permission-allow-options">
                    <button
                      title={t('permissions.allowSimilarHint')}
                      onClick={() => onResolvePermission({ behavior: 'allow', scope: 'similar' })}
                    >
                      {t('permissions.allowSimilarShort')}
                    </button>
                    <button
                      title={t('permissions.allowSessionHint')}
                      onClick={() => onResolvePermission({ behavior: 'allow', scope: 'session' })}
                    >
                      {t('permissions.allowAllShort')}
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
              <pre>{formatUnknown(formatWorkspaceToolValue(item.input, workspaceRoot))}</pre>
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
