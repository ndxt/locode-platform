import { useEffect, useId, useRef, useState, type ComponentProps, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { Bug, Eraser, History, Plus, Settings, Trash2 } from 'lucide-react';
import { useTranslation } from '@shenbi/i18n';
import type { ChatContextUsage, ChatEngineOption, ChatSessionSummary } from './chatPanelTypes.js';
import { ModelSelector } from './ModelSelector.js';
import type { ModelOptions, ModelSelection } from './modelOptions.js';
import { RuntimeControls } from './RuntimeControls.js';
import { ContextUsageRing } from './ContextUsageRing.js';
import { SessionTitleEditor } from './SessionTitleEditor.js';
import type { ThinkingEffortOption } from '../protocol.js';
import type { AgentCapabilities, AgentEngineId } from '@local/claude-code-agent-runtime/browser';
import { AgentEngineSelector } from './AgentEngineSelector.js';

function getSessionEngineLabel(
  engineOptions: ChatEngineOption[],
  engineId: AgentEngineId | undefined,
): string {
  const normalizedEngineId = engineId ?? 'claude';
  return (
    engineOptions.find((option) => option.id === normalizedEngineId)?.label ??
    (normalizedEngineId === 'pi' ? 'ShenBi Mini' : 'ShenBi Max')
  );
}

export function ChatHeader({
  engineId,
  engineOptions,
  capabilities,
  hostStatus,
  rawEventCount,
  showEventCount = true,
  running,
  modelOptions,
  modelOptionsStatus,
  modelSelection,
  modelSelectorFocusToken,
  subagentsEnabled,
  subagentCounts,
  subagentDetailsOpen,
  onToggleSubagentDetails,
  thinkingEnabled,
  thinkingEffort,
  contextUsage,
  canClearSessionHistory,
  currentSessionId,
  currentSessionTitle,
  sessions,
  canManageSessions,
  onModelSelectionChange,
  onRetryModelOptions,
  onOpenModelSettings,
  onEngineChange,
  onSubagentsEnabledChange,
  onThinkingEnabledChange,
  onThinkingEffortChange,
  onClearSessionHistory,
  onNewSession,
  onSelectSession,
  onRenameSession,
  onDeleteSession,
  onShowDebug,
  headerTrailingActionSlot,
  headerActionsContainer,
}: {
  engineId: AgentEngineId;
  engineOptions: import('./chatPanelTypes.js').ChatEngineOption[];
  capabilities: AgentCapabilities;
  hostStatus: 'loading' | 'ready' | 'error';
  rawEventCount: number;
  showEventCount?: boolean;
  running: boolean;
  modelOptions: ModelOptions;
  modelOptionsStatus?: 'loading' | 'ready' | 'error';
  modelSelection: ModelSelection;
  modelSelectorFocusToken: number;
  subagentsEnabled: boolean;
  subagentCounts: { active: number; total: number; completed: number; failed: number };
  subagentDetailsOpen: boolean;
  onToggleSubagentDetails(): void;
  thinkingEnabled: boolean;
  thinkingEffort: ThinkingEffortOption;
  contextUsage?: ChatContextUsage;
  canClearSessionHistory: boolean;
  currentSessionId?: string;
  currentSessionTitle: string;
  sessions: ChatSessionSummary[];
  canManageSessions: boolean;
  onModelSelectionChange(selection: ModelSelection): void;
  onRetryModelOptions?(): void;
  onOpenModelSettings?(): void;
  onEngineChange(engineId: AgentEngineId): void;
  onSubagentsEnabledChange(enabled: boolean): void;
  onThinkingEnabledChange(enabled: boolean): void;
  onThinkingEffortChange(effort: ThinkingEffortOption): void;
  onClearSessionHistory(): void;
  onNewSession(): void;
  onSelectSession(sessionId: string): void;
  onRenameSession(sessionId: string, title: string): void;
  onDeleteSession(sessionId: string): void;
  onShowDebug(): void;
  headerTrailingActionSlot?: ReactNode;
  headerActionsContainer?: HTMLElement | null | undefined;
}) {
  const { t } = useTranslation('agentChat');
  const [historyOpen, setHistoryOpen] = useState(false);
  const headerRef = useRef<HTMLDivElement | null>(null);
  const actionsRef = useRef<HTMLDivElement | null>(null);
  const controlsDisabled = running || hostStatus === 'loading';

  useEffect(() => {
    if (!historyOpen) return;

    function handlePointerDown(event: MouseEvent) {
      if (
        !headerRef.current?.contains(event.target as Node) &&
        !actionsRef.current?.contains(event.target as Node)
      ) {
        setHistoryOpen(false);
      }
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

  const actions = (
    <div
      className={`chat-header-actions${headerActionsContainer ? ' chat-header-actions--host' : ''}`}
      ref={actionsRef}
    >
      <HeaderActionButton
        className="icon-button subtle-button"
        disabled={!canManageSessions}
        onClick={onNewSession}
        label={t('header.newSession')}
      >
        <Plus size={16} />
      </HeaderActionButton>
      <HeaderActionButton
        className="icon-button subtle-button"
        onClick={() => setHistoryOpen((open) => !open)}
        label={t('sessions.history')}
        aria-haspopup="menu"
        aria-expanded={historyOpen}
      >
        <History size={16} />
      </HeaderActionButton>
      <HeaderActionButton
        className="icon-button subtle-button danger-icon-button"
        disabled={!canClearSessionHistory}
        onClick={onClearSessionHistory}
        label={t('header.clearSessionHistory')}
      >
        <Eraser size={15} />
      </HeaderActionButton>
      {headerTrailingActionSlot}
      <HeaderActionButton
        className="icon-button subtle-button"
        onClick={onShowDebug}
        label={t('header.showRawEvents')}
      >
        <Bug size={16} />
      </HeaderActionButton>
    </div>
  );
  const showTitleRow =
    !headerActionsContainer ||
    currentSessionTitle.trim() ||
    showEventCount ||
    hostStatus !== 'ready';

  return (
    <div
      className={`chat-header${headerActionsContainer ? ' chat-header--hosted' : ''}`}
      ref={headerRef}
    >
      {headerActionsContainer ? createPortal(actions, headerActionsContainer) : null}
      {showTitleRow ? (
        <div className="chat-title-row">
          <SessionTitleEditor
            currentSessionId={currentSessionId}
            currentSessionTitle={currentSessionTitle}
            canManageSessions={canManageSessions}
            onRenameSession={onRenameSession}
          />
          {(showEventCount || hostStatus !== 'ready') && (
            <span className="chat-event-count">
              {hostStatus === 'ready'
                ? t('runtime.events', { count: rawEventCount })
                : t(`runtime.hostStatus.${hostStatus}`)}
            </span>
          )}
          {!headerActionsContainer ? actions : null}
        </div>
      ) : null}
      <div className="chat-model-row">
        <AgentEngineSelector
          value={engineId}
          options={engineOptions}
          disabled={controlsDisabled}
          onChange={onEngineChange}
        />
        <div className="chat-model-controls">
          {onOpenModelSettings && (
            <button
              className="chat-model-settings"
              type="button"
              onClick={onOpenModelSettings}
              aria-label={t('model.configure')}
              title={t('model.configure')}
            >
              <Settings size={16} aria-hidden />
            </button>
          )}
          <ModelSelector
            disabled={controlsDisabled}
            options={modelOptions}
            status={modelOptionsStatus}
            selection={modelSelection}
            focusToken={modelSelectorFocusToken}
            onApply={onModelSelectionChange}
            onRetry={onRetryModelOptions}
          />
        </div>
        <ContextUsageRing usage={contextUsage} />
        <RuntimeControls
          hostStatus={hostStatus}
          running={running}
          subagentsEnabled={subagentsEnabled}
          subagentCounts={subagentCounts}
          subagentDetailsOpen={subagentDetailsOpen}
          onToggleSubagentDetails={onToggleSubagentDetails}
          thinkingEnabled={thinkingEnabled}
          thinkingEffort={thinkingEffort}
          showSubagents={engineId === 'claude' || engineId === 'pi'}
          showThinking={capabilities.thinking}
          onSubagentsEnabledChange={onSubagentsEnabledChange}
          onThinkingEnabledChange={onThinkingEnabledChange}
          onThinkingEffortChange={onThinkingEffortChange}
        />
      </div>
      {historyOpen && (
        <div className="chat-history-panel" role="menu" aria-label={t('sessions.history')}>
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
                  <span
                    className={`chat-history-engine chat-history-engine--${session.engineId ?? 'claude'}`}
                  >
                    {getSessionEngineLabel(engineOptions, session.engineId)}
                  </span>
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

function HeaderActionButton({
  label,
  children,
  ...props
}: Omit<ComponentProps<'button'>, 'title'> & { label: string }) {
  const tooltipId = useId();
  return (
    <span className="chat-header-action">
      <button {...props} type="button" aria-label={label} aria-describedby={tooltipId}>
        {children}
      </button>
      <span id={tooltipId} className="chat-header-action-tooltip" role="tooltip">
        {label}
      </span>
    </span>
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
