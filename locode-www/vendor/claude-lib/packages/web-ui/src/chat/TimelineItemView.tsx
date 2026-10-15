import { memo } from 'react'
import type { PermissionDecision } from '@local/claude-code-agent-runtime/browser'
import { AssistantMessageCard, ThinkingCard, UserMessageCard } from './MessageCards.js'
import { PermissionPanel } from './PermissionCard.js'
import {
  CompactCard,
  ContextUsageBar,
  FileChangeCard,
  ResultCard,
  RuntimeErrorCard,
  SkillCard,
  SubagentCard,
  SystemCard,
  TaskCard,
} from './TimelineStatusCards.js'
import { FileReadCard, ToolCallCard } from './ToolCards.js'
import { assertNever } from './timelineRenderUtils.js'
import type { TimelineItem } from './types.js'

export const TimelineItemView = memo(function TimelineItemView({
  item,
  historical,
  permissionActive,
  activeThinkingItemId,
  onResolvePermission,
  retryableErrorItemId,
  onRetryLastError,
  onOpenFile,
}: {
  item: TimelineItem
  historical?: boolean
  permissionActive: boolean
  activeThinkingItemId?: string
  onResolvePermission(requestId: string, decision: PermissionDecision, options?: { allowAll?: boolean }): void
  retryableErrorItemId?: string
  onRetryLastError(): void
  onOpenFile(path: string): void
}) {
  switch (item.type) {
    case 'user':
      return <UserMessageCard item={item} />
    case 'assistant':
      return <AssistantMessageCard item={item} />
    case 'thinking':
      return <ThinkingCard item={item} active={item.id === activeThinkingItemId} />
    case 'tool':
      return <ToolCallCard item={item} />
    case 'file_read':
      return <FileReadCard item={item} />
    case 'file_change':
      return <FileChangeCard item={item} onOpenFile={onOpenFile} />
    case 'permission':
      return (
        <PermissionPanel
          item={item}
          active={permissionActive}
          onResolvePermission={(decision, options) =>
            onResolvePermission(item.requestId, decision, options)}
        />
      )
    case 'skill':
      return <SkillCard item={item} />
    case 'subagent':
      return <SubagentCard item={item} />
    case 'task':
      return <TaskCard item={item} onOpenFile={onOpenFile} />
    case 'context':
      return <ContextUsageBar item={item} />
    case 'system':
      return <SystemCard item={item} historical={historical} />
    case 'runtime_error':
      return (
        <RuntimeErrorCard
          item={item}
          historical={historical}
          onRetry={item.id === retryableErrorItemId ? onRetryLastError : undefined}
        />
      )
    case 'result':
      return (
        <ResultCard
          item={item}
          historical={historical}
          onRetry={item.id === retryableErrorItemId ? onRetryLastError : undefined}
        />
      )
    case 'compact':
      return <CompactCard item={item} />
    default:
      return assertNever(item)
  }
}, areTimelineItemPropsEqual)

function areTimelineItemPropsEqual(
  previous: {
    item: TimelineItem
    historical?: boolean
    permissionActive: boolean
    activeThinkingItemId?: string
    onResolvePermission(requestId: string, decision: PermissionDecision, options?: { allowAll?: boolean }): void
    retryableErrorItemId?: string
    onRetryLastError(): void
    onOpenFile(path: string): void
  },
  next: {
    item: TimelineItem
    historical?: boolean
    permissionActive: boolean
    activeThinkingItemId?: string
    onResolvePermission(requestId: string, decision: PermissionDecision, options?: { allowAll?: boolean }): void
    retryableErrorItemId?: string
    onRetryLastError(): void
    onOpenFile(path: string): void
  },
): boolean {
  if (previous.item !== next.item) return false
  if (previous.historical !== next.historical) return false
  if (previous.item.type === 'thinking') {
    return previous.activeThinkingItemId === next.activeThinkingItemId
  }
  if (previous.item.type === 'permission') {
    return previous.permissionActive === next.permissionActive
      && previous.onResolvePermission === next.onResolvePermission
  }
  if (previous.item.type === 'file_change' || previous.item.type === 'task') {
    return previous.onOpenFile === next.onOpenFile
  }
  if (previous.item.type === 'runtime_error' || previous.item.type === 'result') {
    return previous.retryableErrorItemId === next.retryableErrorItemId
      && previous.onRetryLastError === next.onRetryLastError
  }
  return true
}
