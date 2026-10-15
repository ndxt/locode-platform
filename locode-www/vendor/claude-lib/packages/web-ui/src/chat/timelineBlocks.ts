import { isCompactToolName } from './toolDisplay.js';
import type { FileReadTimelineItem, TimelineItem, ToolTimelineItem } from './types.js';

export type CompactGroupItem = ToolTimelineItem | FileReadTimelineItem;

export type TimelineBlock =
  | { type: 'single'; item: TimelineItem }
  | { type: 'tool_group'; id: string; items: CompactGroupItem[] };

export function isEmptyTimelineItem(item: TimelineItem): boolean {
  if (item.type === 'assistant') return item.text.trim().length === 0;
  return false;
}

export function buildTimelineBlocks(items: TimelineItem[]): TimelineBlock[] {
  const blocks: TimelineBlock[] = [];
  let group: CompactGroupItem[] = [];
  for (const item of items) {
    if (isCompactGroupItem(item)) {
      group.push(item);
      continue;
    }
    flushGroup(blocks, group);
    group = [];
    blocks.push({ type: 'single', item });
  }
  flushGroup(blocks, group);
  return blocks;
}

export function getActiveThinkingItemId(
  renderItems: TimelineItem[],
  working: boolean,
): string | undefined {
  if (!working) return undefined;
  const lastItem = renderItems.at(-1);
  return lastItem?.type === 'thinking' ? lastItem.id : undefined;
}

export function buildTimelineAutoFollowSignature(items: TimelineItem[], running: boolean): string {
  const renderItems = items.filter((item) => !isEmptyTimelineItem(item));
  const activeThinkingItemId = getActiveThinkingItemId(renderItems, running);
  const blocks = buildTimelineBlocks(renderItems);
  const itemSignature = (item: TimelineItem) =>
    timelineItemAutoFollowSignature(item, activeThinkingItemId);
  return [
    running ? 'running' : 'idle',
    ...blocks.map((block) =>
      block.type === 'tool_group'
        ? `group:${block.id}:${block.items.map(itemSignature).join(',')}`
        : itemSignature(block.item),
    ),
  ].join('|');
}

function timelineItemAutoFollowSignature(
  item: TimelineItem,
  activeThinkingItemId?: string,
): string {
  switch (item.type) {
    case 'assistant':
      return `assistant:${item.id}:${item.text.length}:${item.streaming ? 1 : 0}`;
    case 'thinking':
      return `thinking:${item.id}:${item.id === activeThinkingItemId ? item.text.length : 0}:${item.redacted ? 1 : 0}`;
    case 'user':
      return `user:${item.id}:${item.text.length}:${item.attachments.length}:${item.queuedStatus ?? ''}`;
    case 'tool':
      return `tool:${item.id}:${item.toolName}:${item.status}:${item.progress.length}:${item.preview === undefined ? 0 : 1}:${item.result === undefined ? 0 : 1}:${item.isError ? 1 : 0}`;
    case 'file_read':
      return `file_read:${item.id}:${item.filePath}:${item.startLine}:${item.numLines}:${item.totalLines}:${item.truncated ? 1 : 0}`;
    case 'file_change':
      return `file_change:${item.id}:${item.mode}:${item.filePath}:${item.sourcePath ?? ''}:${item.destinationPath ?? ''}:${item.userModified ? 1 : 0}:${item.structuredPatch?.length ?? 0}`;
    case 'permission':
      return `permission:${item.id}:${item.status}:${item.toolName}:${item.message.length}:${item.preview === undefined ? 0 : 1}`;
    case 'skill':
      return `skill:${item.id}:${item.skill}:${item.status}:${item.args?.length ?? 0}:${item.result === undefined ? 0 : 1}`;
    case 'subagent':
      return `subagent:${item.id}:${item.status}:${item.eventCount}:${item.latestEventType ?? ''}:${item.result === undefined ? 0 : 1}`;
    case 'task':
      return `task:${item.id}:${item.status}:${item.summary?.length ?? 0}:${item.outputFile ?? ''}`;
    case 'context':
      return `context:${item.id}:${item.status}:${item.inputTokensEstimate}:${item.maxInputTokens ?? ''}`;
    case 'system':
      return `system:${item.id}:${item.title.length}:${item.detail?.length ?? 0}`;
    case 'runtime_error':
      return `runtime_error:${item.id}:${item.message.length}:${item.code ?? ''}:${item.error === undefined ? 0 : 1}`;
    case 'result':
      return `result:${item.id}:${item.isError ? 1 : 0}:${item.stopReason ?? ''}:${item.durationMs ?? ''}:${item.errors?.length ?? 0}`;
    case 'compact':
      return `compact:${item.id}`;
    default:
      return assertNever(item);
  }
}

function flushGroup(blocks: TimelineBlock[], group: CompactGroupItem[]) {
  if (group.length === 0) return;
  if (group.length === 1) {
    blocks.push({ type: 'single', item: group[0] });
    return;
  }
  blocks.push({
    type: 'tool_group',
    id: `tool_group_${group[0].id}_${group.at(-1)?.id}`,
    items: group,
  });
}

function isCompactGroupItem(item: TimelineItem): item is CompactGroupItem {
  return item.type === 'file_read' || (item.type === 'tool' && isCompactToolName(item.toolName));
}

function assertNever(value: never): never {
  throw new Error(`Unhandled value: ${JSON.stringify(value)}`);
}
