import type { PermissionDecision } from '@local/claude-code-agent-runtime/browser';
import { useCallback, useEffect, useState, type ReactNode } from 'react';
import type { AtMentionMatch, AtSuggestion } from './atSuggestions.js';
import { ChatHeader } from './ChatHeader.js';
import { ChatTimeline } from './ChatTimeline.js';
import type { ChatSnapshot } from './chatPanelTypes.js';
import type { CommandMatch, CommandSuggestion } from './commands/commandTypes.js';
import { Composer } from './Composer.js';
import { RetryWaitNotice } from './RetryWaitNotice.js';
import { DebugEventDrawer } from './DebugEventDrawer.js';
import { AgentSquadDetails } from './AgentSquadDetails.js';
import { getSubagentSquadCounts } from './subagentSquadCounts.js';
import type { ModelSelection } from './modelOptions.js';
import type { ChatModeOption, ThinkingEffortOption, WebUiEventBus } from '../protocol.js';

export type {
  AgentDebugSnapshot,
  AgentSubagentRole,
  AgentSubagentRunState,
  AgentSubagentRunView,
  AgentSubagentSquadSnapshot,
  AgentSubagentThreadMessageView,
  AgentSubagentThreadView,
  AgentTraceCaptureLevel,
  AgentTraceEventView,
  AgentTraceRunView,
  ChatContextUsage,
  ChatEngineOption,
  ChatSessionSummary,
  ChatSnapshot,
} from './chatPanelTypes.js';

export function ChatPanel({
  snapshot,
  bus,
  headerTrailingActionSlot,
  headerActionsContainer,
  onRetryModelOptions,
  onOpenModelSettings,
  showContextSummary = true,
  showEventCount = true,
  workspaceRoot,
}: {
  snapshot: ChatSnapshot;
  bus: WebUiEventBus;
  headerTrailingActionSlot?: ReactNode;
  headerActionsContainer?: HTMLElement | null | undefined;
  onRetryModelOptions?(): void;
  onOpenModelSettings?(): void;
  showContextSummary?: boolean;
  showEventCount?: boolean;
  workspaceRoot?: string;
}) {
  const onDebugVisibilityChange = useCallback(
    (open: boolean) => bus.publish({ type: 'chat.debug.visibility', open }),
    [bus],
  );
  return (
    <ChatPanelView
      {...snapshot}
      headerTrailingActionSlot={headerTrailingActionSlot}
      headerActionsContainer={headerActionsContainer}
      onRetryModelOptions={onRetryModelOptions}
      onOpenModelSettings={onOpenModelSettings}
      showContextSummary={showContextSummary}
      showEventCount={showEventCount}
      workspaceRoot={workspaceRoot}
      onChatModeChange={(mode) => bus.publish({ type: 'chat.mode.select', mode })}
      onEngineChange={(engineId) => bus.publish({ type: 'chat.engine.select', engineId })}
      onModelSelectionChange={(selection) => bus.publish({ type: 'chat.model.select', selection })}
      onSubagentsEnabledChange={(enabled) =>
        bus.publish({ type: 'chat.subagents.toggle', enabled })
      }
      onSubagentRoleModelChange={(role, model) =>
        bus.publish({ type: 'chat.subagents.roleModel', role, model })
      }
      onOpenSubagent={(runId) => bus.publish({ type: 'chat.subagent.open', runId })}
      onCloseSubagent={() => bus.publish({ type: 'chat.subagent.close' })}
      onCancelSubagent={(runId) => bus.publish({ type: 'chat.subagent.cancel', runId })}
      onCancelAllSubagents={() => bus.publish({ type: 'chat.subagent.cancelAll' })}
      onThinkingEnabledChange={(enabled) => bus.publish({ type: 'chat.thinking.toggle', enabled })}
      onThinkingEffortChange={(effort) =>
        bus.publish({ type: 'chat.thinkingEffort.select', effort })
      }
      onClearSessionHistory={() => bus.publish({ type: 'chat.clearSessionHistory' })}
      onNewSession={() => bus.publish({ type: 'chat.session.new' })}
      onSelectSession={(sessionId) => bus.publish({ type: 'chat.session.select', sessionId })}
      onRenameSession={(sessionId, title) =>
        bus.publish({ type: 'chat.session.rename', sessionId, title })
      }
      onDeleteSession={(sessionId) => bus.publish({ type: 'chat.session.delete', sessionId })}
      onPromptChange={(value) => bus.publish({ type: 'chat.prompt.change', value })}
      onAtQueryChange={(match) => bus.publish({ type: 'chat.atQuery.change', match })}
      onSelectAtSuggestion={(suggestion, match) =>
        bus.publish({ type: 'chat.atSuggestion.select', suggestion, match })
      }
      onCommandQueryChange={(match) => bus.publish({ type: 'chat.commandQuery.change', match })}
      onSelectCommandSuggestion={(suggestion, match) =>
        bus.publish({ type: 'chat.commandSuggestion.select', suggestion, match })
      }
      onCompleteCommand={() => bus.publish({ type: 'chat.command.complete' })}
      onAttachFiles={(files, source) => bus.publish({ type: 'chat.attachFiles', files, source })}
      onClearAttachment={(index) => bus.publish({ type: 'chat.attachment.clear', index })}
      onSend={() => bus.publish({ type: 'chat.send' })}
      onRetryLastError={() => bus.publish({ type: 'chat.retryLastError' })}
      onStop={() => bus.publish({ type: 'chat.stop' })}
      onDebugVisibilityChange={onDebugVisibilityChange}
      onDebugLevelChange={(level) => bus.publish({ type: 'chat.debug.level', level })}
      onDebugConsoleMirrorChange={(enabled) =>
        bus.publish({ type: 'chat.debug.consoleMirror', enabled })
      }
      onDebugTraceSelect={(traceId, runId) =>
        bus.publish({ type: 'chat.debug.trace.select', traceId, runId })
      }
      onDebugExport={(traceId) => bus.publish({ type: 'chat.debug.export', traceId })}
      onDebugClear={(traceId) => bus.publish({ type: 'chat.debug.clear', traceId })}
      onResolvePermission={(requestId, decision, options) =>
        bus.publish({ type: 'permission.resolve', requestId, decision, options })
      }
      onOpenFile={(path) =>
        bus.publish({ type: 'file.open', path, options: { revealInFileTree: true } })
      }
    />
  );
}

export function ChatPanelView({
  showContextSummary = true,
  showEventCount = true,
  workspaceRoot,
  items,
  engineId,
  engineOptions,
  capabilities,
  rawEvents,
  pendingPermissions,
  pendingPermission,
  running,
  canQueueUserInput,
  userInputQueue,
  runStartedAt,
  runElapsedOffsetMs,
  hostStatus,
  modelOptions,
  modelOptionsStatus,
  modelSelection,
  modelSelectorFocusToken,
  chatMode,
  subagentsEnabled,
  subagentSquad,
  thinkingEnabled,
  thinkingEffort,
  prompt,
  attachments,
  atQuery,
  atSuggestions,
  commandQuery,
  commandSuggestions,
  commandArgumentHint,
  commandCompletion,
  commandPaletteTitle,
  statusItems,
  contextUsage,
  canSend,
  canRetryLastError,
  canClearSessionHistory,
  currentSessionId,
  currentSessionTitle,
  sessions,
  canManageSessions,
  agentDebug,
  onChatModeChange,
  onEngineChange,
  onModelSelectionChange,
  onRetryModelOptions,
  onOpenModelSettings,
  onSubagentsEnabledChange,
  onSubagentRoleModelChange,
  onOpenSubagent,
  onCloseSubagent,
  onCancelSubagent,
  onCancelAllSubagents,
  onThinkingEnabledChange,
  onThinkingEffortChange,
  onClearSessionHistory,
  onNewSession,
  onSelectSession,
  onRenameSession,
  onDeleteSession,
  onPromptChange,
  onAtQueryChange,
  onSelectAtSuggestion,
  onCommandQueryChange,
  onSelectCommandSuggestion,
  onCompleteCommand,
  onAttachFiles,
  onClearAttachment,
  onSend,
  onRetryLastError,
  onStop,
  onResolvePermission,
  onOpenFile,
  headerTrailingActionSlot,
  headerActionsContainer,
  onDebugLevelChange,
  onDebugVisibilityChange,
  onDebugConsoleMirrorChange,
  onDebugTraceSelect,
  onDebugExport,
  onDebugClear,
}: ChatSnapshot & {
  showContextSummary?: boolean;
  showEventCount?: boolean;
  workspaceRoot?: string;
  onChatModeChange(mode: ChatModeOption): void;
  onEngineChange(engineId: ChatSnapshot['engineId']): void;
  onModelSelectionChange(selection: ModelSelection): void;
  onRetryModelOptions?(): void;
  onOpenModelSettings?(): void;
  onSubagentsEnabledChange(enabled: boolean): void;
  onSubagentRoleModelChange(
    role: import('./chatPanelTypes.js').AgentSubagentRole,
    model?: string,
  ): void;
  onOpenSubagent(runId: string): void;
  onCloseSubagent(): void;
  onCancelSubagent(runId: string): void;
  onCancelAllSubagents(): void;
  onThinkingEnabledChange(enabled: boolean): void;
  onThinkingEffortChange(effort: ThinkingEffortOption): void;
  onClearSessionHistory(): void;
  onNewSession(): void;
  onSelectSession(sessionId: string): void;
  onRenameSession(sessionId: string, title: string): void;
  onDeleteSession(sessionId: string): void;
  onPromptChange(value: string): void;
  onAtQueryChange(match: AtMentionMatch | undefined): void;
  onSelectAtSuggestion(suggestion: AtSuggestion, match: AtMentionMatch): void;
  onCommandQueryChange(match: CommandMatch | undefined): void;
  onSelectCommandSuggestion(suggestion: CommandSuggestion, match: CommandMatch): void;
  onCompleteCommand(): void;
  onAttachFiles(files: FileList | File[] | null, source?: 'uploaded' | 'pasted'): void;
  onClearAttachment(index: number): void;
  onSend(): void;
  onRetryLastError(): void;
  onStop(): void;
  onResolvePermission(
    requestId: string,
    decision: PermissionDecision,
    options?: { allowAll?: boolean },
  ): void;
  onOpenFile(path: string): void;
  headerTrailingActionSlot?: ReactNode;
  headerActionsContainer?: HTMLElement | null | undefined;
  onDebugLevelChange(level: NonNullable<ChatSnapshot['agentDebug']>['level']): void;
  onDebugVisibilityChange?(open: boolean): void;
  onDebugConsoleMirrorChange(enabled: boolean): void;
  onDebugTraceSelect(traceId: string, runId?: string): void;
  onDebugExport(traceId?: string): void;
  onDebugClear(traceId?: string): void;
}) {
  const [debugOpen, setDebugOpen] = useState(false);
  const [subagentDetailsOpen, setSubagentDetailsOpen] = useState(false);
  useEffect(() => {
    setSubagentDetailsOpen(false);
  }, [currentSessionId, engineId]);
  const subagentCounts = getSubagentSquadCounts(subagentSquad?.runs ?? []);
  const closeSubagentDetails = useCallback(() => {
    setSubagentDetailsOpen(false);
    if (subagentSquad?.thread) onCloseSubagent();
  }, [subagentSquad?.thread, onCloseSubagent]);
  useEffect(() => {
    if (!subagentDetailsOpen && !subagentSquad?.thread) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') closeSubagentDetails();
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [subagentDetailsOpen, subagentSquad?.thread, closeSubagentDetails]);
  useEffect(() => {
    onDebugVisibilityChange?.(debugOpen);
    return () => onDebugVisibilityChange?.(false);
  }, [debugOpen, onDebugVisibilityChange]);

  useEffect(() => {
    if ((agentDebug?.openToken ?? 0) > 0) setDebugOpen(true);
  }, [agentDebug?.openToken]);

  const subagentBusy = subagentCounts.active > 0;
  const permissionQueue = pendingPermissions ?? (pendingPermission ? [pendingPermission] : []);
  // The elapsed timer pauses for permissions; the root prompt remains the same run boundary.
  const retryRun = [...items]
    .reverse()
    .find((item) => item.type === 'user' && !item.agentId && !item.inputKind);

  return (
    <aside className="chat-pane">
      <ChatHeader
        engineId={engineId}
        engineOptions={engineOptions}
        capabilities={capabilities}
        hostStatus={hostStatus}
        rawEventCount={rawEvents.length}
        showEventCount={showEventCount}
        running={running || subagentBusy}
        modelOptions={modelOptions}
        modelOptionsStatus={modelOptionsStatus}
        modelSelection={modelSelection}
        modelSelectorFocusToken={modelSelectorFocusToken}
        subagentsEnabled={subagentsEnabled}
        subagentCounts={subagentCounts}
        subagentDetailsOpen={subagentDetailsOpen || Boolean(subagentSquad?.thread)}
        onToggleSubagentDetails={() => {
          if (subagentDetailsOpen || subagentSquad?.thread) closeSubagentDetails();
          else setSubagentDetailsOpen(true);
        }}
        thinkingEnabled={thinkingEnabled}
        thinkingEffort={thinkingEffort}
        contextUsage={contextUsage}
        canClearSessionHistory={canClearSessionHistory}
        currentSessionId={currentSessionId}
        currentSessionTitle={currentSessionTitle}
        sessions={sessions}
        canManageSessions={canManageSessions}
        onModelSelectionChange={onModelSelectionChange}
        onRetryModelOptions={onRetryModelOptions}
        onOpenModelSettings={onOpenModelSettings}
        onEngineChange={onEngineChange}
        onSubagentsEnabledChange={onSubagentsEnabledChange}
        onThinkingEnabledChange={onThinkingEnabledChange}
        onThinkingEffortChange={onThinkingEffortChange}
        onClearSessionHistory={onClearSessionHistory}
        onNewSession={onNewSession}
        onSelectSession={onSelectSession}
        onRenameSession={onRenameSession}
        onDeleteSession={onDeleteSession}
        onShowDebug={() => setDebugOpen(true)}
        headerTrailingActionSlot={headerTrailingActionSlot}
        headerActionsContainer={headerActionsContainer}
      />
      <AgentSquadDetails
        enabled={subagentsEnabled}
        expanded={subagentDetailsOpen}
        onClose={closeSubagentDetails}
        snapshot={subagentSquad}
        onRoleModelChange={onSubagentRoleModelChange}
        onOpen={onOpenSubagent}
        onCloseThread={onCloseSubagent}
        onCancel={onCancelSubagent}
        onCancelAll={onCancelAllSubagents}
      />
      <ChatTimeline
        workspaceRoot={workspaceRoot}
        showContextSummary={showContextSummary}
        contextUsage={contextUsage}
        currentSessionId={currentSessionId}
        items={items}
        running={running}
        runStartedAt={runStartedAt}
        runElapsedOffsetMs={runElapsedOffsetMs}
        pendingPermissions={permissionQueue}
        canRetryLastError={canRetryLastError === true}
        onResolvePermission={onResolvePermission}
        onRetryLastError={onRetryLastError}
        onOpenFile={onOpenFile}
      />
      {running && (
        <RetryWaitNotice
          key={`${engineId}:${currentSessionId ?? ''}:${retryRun?.id ?? runStartedAt ?? ''}`}
          events={rawEvents}
          runStartedAt={retryRun?.createdAt ?? runStartedAt}
          onStop={onStop}
        />
      )}
      <Composer
        canQueueUserInput={canQueueUserInput}
        userInputQueue={userInputQueue}
        engineLabel={
          engineOptions.find((option) => option.id === engineId)?.label ??
          (engineId === 'pi' ? 'ShenBi Mini' : 'ShenBi Max')
        }
        prompt={prompt}
        chatMode={chatMode}
        attachments={attachments}
        atQuery={atQuery}
        atSuggestions={atSuggestions}
        commandQuery={commandQuery}
        commandSuggestions={commandSuggestions}
        commandArgumentHint={commandArgumentHint}
        commandCompletion={commandCompletion}
        commandPaletteTitle={commandPaletteTitle}
        statusItems={statusItems}
        running={running}
        canSend={canSend}
        onChatModeChange={onChatModeChange}
        onPromptChange={onPromptChange}
        onAtQueryChange={onAtQueryChange}
        onSelectAtSuggestion={onSelectAtSuggestion}
        onCommandQueryChange={onCommandQueryChange}
        onSelectCommandSuggestion={onSelectCommandSuggestion}
        onCompleteCommand={onCompleteCommand}
        onAttachFiles={onAttachFiles}
        onClearAttachment={onClearAttachment}
        onSend={onSend}
        onStop={onStop}
      />
      <DebugEventDrawer
        events={rawEvents}
        debug={agentDebug}
        open={debugOpen}
        onClose={() => setDebugOpen(false)}
        onLevelChange={onDebugLevelChange}
        onConsoleMirrorChange={onDebugConsoleMirrorChange}
        onTraceSelect={onDebugTraceSelect}
        onExport={onDebugExport}
        onClear={onDebugClear}
      />
    </aside>
  );
}
