import { Bug, Eraser, Plus } from 'lucide-react';
import { useTranslation } from '@shenbi/i18n';
import type { ChatContextUsage, ChatSessionSummary } from './chatPanelTypes.js';
import { ModelSelector } from './ModelSelector.js';
import type { ModelOptions, ModelSelection } from './modelOptions.js';
import { RuntimeControls } from './RuntimeControls.js';
import { SessionHistoryMenu } from './SessionHistoryMenu.js';
import { SessionTitleEditor } from './SessionTitleEditor.js';
import type { ThinkingEffortOption } from '../protocol.js';

export function ChatHeader({
  hostStatus,
  rawEventCount,
  running,
  modelOptions,
  modelSelection,
  modelSelectorFocusToken,
  subagentsEnabled,
  thinkingEnabled,
  thinkingEffort,
  contextUsage,
  canClearSessionHistory,
  currentSessionId,
  currentSessionTitle,
  sessions,
  canManageSessions,
  onModelSelectionChange,
  onSubagentsEnabledChange,
  onThinkingEnabledChange,
  onThinkingEffortChange,
  onClearSessionHistory,
  onNewSession,
  onSelectSession,
  onRenameSession,
  onDeleteSession,
  onShowDebug,
}: {
  hostStatus: 'loading' | 'ready' | 'error';
  rawEventCount: number;
  running: boolean;
  modelOptions: ModelOptions;
  modelSelection: ModelSelection;
  modelSelectorFocusToken: number;
  subagentsEnabled: boolean;
  thinkingEnabled: boolean;
  thinkingEffort: ThinkingEffortOption;
  contextUsage?: ChatContextUsage;
  canClearSessionHistory: boolean;
  currentSessionId?: string;
  currentSessionTitle: string;
  sessions: ChatSessionSummary[];
  canManageSessions: boolean;
  onModelSelectionChange(selection: ModelSelection): void;
  onSubagentsEnabledChange(enabled: boolean): void;
  onThinkingEnabledChange(enabled: boolean): void;
  onThinkingEffortChange(effort: ThinkingEffortOption): void;
  onClearSessionHistory(): void;
  onNewSession(): void;
  onSelectSession(sessionId: string): void;
  onRenameSession(sessionId: string, title: string): void;
  onDeleteSession(sessionId: string): void;
  onShowDebug(): void;
}) {
  const { t } = useTranslation('agentChat');
  const controlsDisabled = running || hostStatus === 'loading';
  return (
    <div className="chat-header">
      <div className="chat-title-row">
        <SessionTitleEditor
          currentSessionId={currentSessionId}
          currentSessionTitle={currentSessionTitle}
          canManageSessions={canManageSessions}
          onRenameSession={onRenameSession}
        />
        <div className="chat-header-actions">
          <button
            className="icon-button subtle-button"
            disabled={!canManageSessions}
            onClick={onNewSession}
            title={t('header.newSession')}
          >
            <Plus size={16} />
          </button>
          <SessionHistoryMenu
            sessions={sessions}
            canManageSessions={canManageSessions}
            onSelectSession={onSelectSession}
            onDeleteSession={onDeleteSession}
          />
          <button
            className="icon-button subtle-button danger-icon-button"
            disabled={!canClearSessionHistory}
            onClick={onClearSessionHistory}
            title={t('header.clearSessionHistory')}
          >
            <Eraser size={15} />
          </button>
          <button
            className="icon-button subtle-button"
            onClick={onShowDebug}
            title={t('header.showRawEvents')}
          >
            <Bug size={16} />
          </button>
        </div>
      </div>
      <div className="chat-model-row">
        <ModelSelector
          disabled={controlsDisabled}
          options={modelOptions}
          selection={modelSelection}
          focusToken={modelSelectorFocusToken}
          onApply={onModelSelectionChange}
        />
        <RuntimeControls
          hostStatus={hostStatus}
          rawEventCount={rawEventCount}
          running={running}
          subagentsEnabled={subagentsEnabled}
          thinkingEnabled={thinkingEnabled}
          thinkingEffort={thinkingEffort}
          contextUsage={contextUsage}
          onSubagentsEnabledChange={onSubagentsEnabledChange}
          onThinkingEnabledChange={onThinkingEnabledChange}
          onThinkingEffortChange={onThinkingEffortChange}
        />
      </div>
    </div>
  );
}
