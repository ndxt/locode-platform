import { useMemo } from 'react';
import { ArrowDown, MessageSquare } from 'lucide-react';
import { useTranslation } from '@shenbi/i18n';
import type { PermissionDecision } from '@local/claude-code-agent-runtime/browser';
import { TimelineItemView } from './TimelineItemView.js';
import { RunningIndicator } from './TimelineStatusCards.js';
import { ContextUsageSummary } from './ContextUsageSummary.js';
import { isContextSnapshot, selectLatestContextUsage } from './contextUsage.js';
import type { ChatContextUsage } from './chatPanelTypes.js';
import { ToolGroupCard } from './ToolCards.js';
import {
  buildTimelineAutoFollowSignature,
  buildTimelineBlocks,
  getActiveThinkingItemId,
  isEmptyTimelineItem,
} from './timelineBlocks.js';
import { useTailFollow } from './useTailFollow.js';
import { reconcileToolPermissions } from './toolPermissionStatus.js';
import type { PermissionRequestEvent, TimelineItem } from './types.js';
import { WorkspacePathDisplayContext } from './workspacePathDisplay.js';

export { buildTimelineAutoFollowSignature } from './timelineBlocks.js';
export { getNextTailFollowState, isNearBottom } from './tailFollow.js';
export { formatResultSummary, getRunningElapsedMs } from './timelineRenderUtils.js';

export function ChatTimeline({
  items,
  running,
  runStartedAt,
  runElapsedOffsetMs = 0,
  contextUsage,
  showContextSummary = true,
  currentSessionId,
  pendingPermissions,
  canRetryLastError,
  onResolvePermission,
  onRetryLastError,
  onOpenFile,
  workspaceRoot,
}: {
  items: TimelineItem[];
  running: boolean;
  runStartedAt?: number;
  runElapsedOffsetMs?: number;
  contextUsage?: ChatContextUsage;
  showContextSummary?: boolean;
  currentSessionId?: string;
  pendingPermissions: PermissionRequestEvent[];
  canRetryLastError?: boolean;
  onResolvePermission(
    requestId: string,
    decision: PermissionDecision,
    options?: { allowAll?: boolean },
  ): void;
  onRetryLastError(): void;
  onOpenFile(path: string): void;
  workspaceRoot?: string;
}) {
  const { t } = useTranslation('agentChat');
  const liveContext = useMemo(
    () =>
      contextUsage && (!currentSessionId || contextUsage.sessionId === currentSessionId)
        ? contextUsage
        : selectLatestContextUsage(items, [], currentSessionId),
    [contextUsage, currentSessionId, items],
  );
  const renderItems = useMemo(
    () =>
      reconcileToolPermissions(items).filter(
        (item) =>
          !isEmptyTimelineItem(item) &&
          (item.type !== 'context' || !!item.agentId || isContextSnapshot(item)),
      ),
    [items],
  );
  const blocks = useMemo(() => buildTimelineBlocks(renderItems), [renderItems]);
  const historicalRecordIds = useMemo(() => {
    let boundary = -1;
    for (let i = renderItems.length - 1; i >= 0; i--) {
      const item = renderItems[i];
      if (item?.type === 'user' && !item.agentId && !item.inputKind) {
        boundary = i;
        break;
      }
    }
    return new Set(renderItems.slice(0, Math.max(0, boundary)).map((item) => item.id));
  }, [renderItems]);
  const working = running && pendingPermissions.length === 0;
  const activeThinkingItemId = useMemo(
    () => getActiveThinkingItemId(renderItems, working),
    [renderItems, working],
  );
  const retryableErrorItemId = useMemo(() => {
    if (!canRetryLastError) return undefined;
    const currentRecords = renderItems
      .filter((item) => !historicalRecordIds.has(item.id) && !item.agentId)
      .reverse();
    const terminal = currentRecords.find((item) => item.type === 'result');
    if (terminal?.type === 'result' && !terminal.isError) return undefined;
    return currentRecords.find(
      (item) => item.type === 'runtime_error' || (item.type === 'result' && item.isError),
    )?.id;
  }, [canRetryLastError, historicalRecordIds, renderItems]);
  const autoFollowSignature = useMemo(
    () => buildTimelineAutoFollowSignature(renderItems, working),
    [renderItems, working],
  );
  const rowCount = blocks.length + (working ? 1 : 0);
  const {
    scrollRef,
    followingTail,
    canScrollToBottom,
    handleTimelineScroll,
    handleTimelineWheel,
    handleTimelineTouchStart,
    handleTimelineTouchMove,
    scrollToBottom,
  } = useTailFollow({ rowCount, autoFollowSignature });
  const activePermissionRequestIds = useMemo(
    () => new Set(pendingPermissions.map((request) => request.requestId)),
    [pendingPermissions],
  );

  return (
    <WorkspacePathDisplayContext.Provider value={workspaceRoot}>
      <div className="chat-timeline-shell">
        {showContextSummary && liveContext && (
          <div className="chat-current-context">
            <ContextUsageSummary usage={liveContext} />
          </div>
        )}
        <div
          className="chat-timeline"
          ref={scrollRef}
          onScroll={handleTimelineScroll}
          onWheel={handleTimelineWheel}
          onTouchStart={handleTimelineTouchStart}
          onTouchMove={handleTimelineTouchMove}
        >
          {blocks.length === 0 && (
            <div className="empty-chat">
              <MessageSquare size={20} />
              <span>{t('timeline.empty')}</span>
            </div>
          )}
          {rowCount > 0 && (
            <div className="chat-timeline-list">
              {blocks.map((block) =>
                block.type === 'tool_group' ? (
                  <ToolGroupCard key={block.id} items={block.items} />
                ) : (
                  <TimelineItemView
                    key={block.item.id}
                    item={block.item}
                    historical={historicalRecordIds.has(block.item.id)}
                    permissionActive={
                      block.item.type === 'permission' &&
                      activePermissionRequestIds.has(block.item.requestId)
                    }
                    activeThinkingItemId={activeThinkingItemId}
                    onResolvePermission={onResolvePermission}
                    retryableErrorItemId={retryableErrorItemId}
                    onRetryLastError={onRetryLastError}
                    onOpenFile={onOpenFile}
                  />
                ),
              )}
              {working && (
                <RunningIndicator startedAt={runStartedAt} elapsedOffsetMs={runElapsedOffsetMs} />
              )}
            </div>
          )}
        </div>
        {rowCount > 0 && canScrollToBottom && !followingTail && (
          <button className="scroll-to-bottom-button" type="button" onClick={scrollToBottom}>
            <ArrowDown size={15} />
            <span>{t('timeline.scrollToBottom')}</span>
          </button>
        )}
      </div>
    </WorkspacePathDisplayContext.Provider>
  );
}
