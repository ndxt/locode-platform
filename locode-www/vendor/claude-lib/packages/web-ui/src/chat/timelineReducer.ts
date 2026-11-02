import type {
  AgentStreamEvent,
  PermissionDecision,
  RuntimeAttachment,
  SubagentRun,
  SubagentRunState,
} from '@local/claude-code-agent-runtime/browser';
import type {
  ContextTimelineItem,
  FileChangeTimelineItem,
  PermissionTimelineItem,
  RuntimeEventRecord,
  SkillTimelineItem,
  SubagentTimelineItem,
  TimelineItem,
  ToolTimelineItem,
} from './types.js';
import type { LatestContextUsage } from './commands/commandTypes.js';
import { applyToolPermissionDecision } from './toolPermissionStatus.js';
import { toolResultStatus } from './toolResultStatus.js';
import { transcriptToTimelineItems } from './transcriptTimeline.js';

export interface TimelineState {
  order: string[];
  byId: Record<string, TimelineItem>;
}

export function createTimelineState(items: TimelineItem[] = []): TimelineState {
  return hydrateTimelineState(items);
}

export function hydrateTimelineState(items: TimelineItem[]): TimelineState {
  const order: string[] = [];
  const byId: Record<string, TimelineItem> = {};
  for (const item of items) {
    if (!(item.id in byId)) order.push(item.id);
    byId[item.id] = item;
  }
  return { order, byId };
}

export function timelineItemsFromState(state: TimelineState): TimelineItem[] {
  return state.order.flatMap((id) => (state.byId[id] ? [state.byId[id]] : []));
}

export function reduceTimelineStateEvent(
  state: TimelineState,
  event: AgentStreamEvent,
  createdAt = Date.now(),
): TimelineState {
  return hydrateTimelineState(reduceTimelineEvent(timelineItemsFromState(state), event, createdAt));
}

export function createRuntimeEventRecord(
  event: AgentStreamEvent,
  createdAt = Date.now(),
): RuntimeEventRecord {
  return {
    id: `event_${createdAt}_${randomId()}`,
    event,
    createdAt,
  };
}

export function appendRuntimeEvents(
  records: RuntimeEventRecord[],
  events: AgentStreamEvent[],
): RuntimeEventRecord[] {
  // Keep assembled events: token deltas can otherwise evict earlier tool results.
  const retained = events.filter((event) => {
    while (event.type === 'subagent_event') event = event.event;
    return (
      event.type !== 'assistant_text_delta' &&
      event.type !== 'thinking_delta' &&
      (event.type !== 'file_write_stream' || event.complete)
    );
  });
  if (!retained.length) return records;
  return [...records, ...retained.map((event) => createRuntimeEventRecord(event))].slice(-300);
}

export function appendUserTimelineItem(
  items: TimelineItem[],
  text: string,
  attachments: RuntimeAttachment[] = [],
  createdAt = Date.now(),
): TimelineItem[] {
  return [
    ...items,
    {
      type: 'user',
      id: `user_${createdAt}_${randomId()}`,
      text,
      attachments,
      createdAt,
      updatedAt: createdAt,
    },
  ];
}

export function appendLocalSystemTimelineItem(
  items: TimelineItem[],
  title: string,
  detail?: string,
  createdAt = Date.now(),
): TimelineItem[] {
  return [
    ...items,
    {
      type: 'system',
      id: `local_system_${createdAt}_${randomId()}`,
      title,
      detail,
      createdAt,
      updatedAt: createdAt,
    },
  ];
}

export function appendLocalContextTimelineItem(
  items: TimelineItem[],
  usage: LatestContextUsage,
  createdAt = Date.now(),
): TimelineItem[] {
  const item: ContextTimelineItem = {
    ...usage,
    type: 'context',
    snapshot: true,
    id: `local_context_${createdAt}_${randomId()}`,
    status: usage.status,
    messageCount: usage.messageCount,
    inputTokensEstimate: usage.inputTokensEstimate,
    maxInputTokens: usage.maxInputTokens,
    mode: usage.mode,
    measuredAt: usage.measuredAt ?? createdAt,
    createdAt,
    updatedAt: createdAt,
  };
  return [...items, item];
}

export function reduceTimelineEvent(
  items: TimelineItem[],
  event: AgentStreamEvent,
  createdAt = Date.now(),
): TimelineItem[] {
  if (
    (event.type === 'assistant_text_delta' || event.type === 'assistant_message') &&
    Number.isFinite(event.createdAt)
  ) {
    createdAt = event.createdAt!;
  }
  switch (event.type) {
    case 'user_input_status': {
      const message = transcriptToTimelineItems([event.message]).find(
        (item) => item.type === 'user',
      );
      if (!message || message.type !== 'user') return items;
      const id = `queued_input_${event.id}`;
      const index = items.findIndex((item) => item.id === id);
      const previous = index >= 0 ? items[index] : undefined;
      if (
        previous?.type === 'user' &&
        previous.queuedStatus === 'applied' &&
        event.status === 'queued'
      )
        return items;
      const item = {
        ...message,
        id,
        inputKind: 'followup' as const,
        queuedUserInputId: event.id,
        queuedStatus: event.status,
        appliedRunId: event.appliedRunId,
        appliedModelRequestId: event.appliedModelRequestId,
      };
      return index < 0 ? [...items, item] : items.map((value, at) => (at === index ? item : value));
    }
    case 'session_init':
      return [
        ...items,
        {
          type: 'system',
          id: `session_${event.sessionId}_${createdAt}`,
          title: 'Session ready',
          detail: `${event.tools.length} tools · ${event.agents.length} agents · ${event.skills.length} skills`,
          titleI18nKey: 'system.sessionReady',
          detailI18nKey: 'system.sessionReadyDetail',
          detailI18nOptions: {
            tools: event.tools.length,
            agents: event.agents.length,
            skills: event.skills.length,
          },
          createdAt,
          updatedAt: createdAt,
        },
      ];
    case 'context_usage':
      return upsertById(
        items,
        `context_${event.agentId ?? 'main'}`,
        () => ({
          ...event,
          type: 'context',
          id: `context_${event.agentId ?? 'main'}`,
          status: event.status,
          messageCount: event.messageCount,
          inputTokensEstimate: event.inputTokensEstimate,
          maxInputTokens: event.maxInputTokens,
          warnAt: event.warnAt,
          compactAt: event.compactAt,
          blockAt: event.blockAt,
          mode: event.mode,
          agentId: event.agentId,
          createdAt,
          updatedAt: createdAt,
          measuredAt: event.measuredAt ?? createdAt,
        }),
        (item) =>
          item.type === 'context' &&
          (item.sessionId !== event.sessionId ||
            (event.measuredAt ?? createdAt) >= (item.measuredAt ?? item.updatedAt))
            ? {
                ...item,
                ...event,
                type: 'context',
                status: event.status,
                messageCount: event.messageCount,
                inputTokensEstimate: event.inputTokensEstimate,
                maxInputTokens: event.maxInputTokens,
                warnAt: event.warnAt,
                compactAt: event.compactAt,
                blockAt: event.blockAt,
                breakdown: event.breakdown,
                sourceBreakdown: event.sourceBreakdown,
                estimateSource: event.estimateSource,
                providerInputTokens: event.providerInputTokens,
                modelRequestId: event.modelRequestId,
                mode: event.mode,
                updatedAt: createdAt,
                measuredAt: event.measuredAt ?? createdAt,
              }
            : item,
      );
    case 'scheduler_status':
      // Admission updates stay compact in the main timeline. Child runs expose
      // their detailed state in AgentSquadDetails and every event remains in Trace.
      return items;
    case 'assistant_text_delta':
      return upsertById(
        items,
        `assistant_${event.messageId}`,
        () => ({
          type: 'assistant',
          id: `assistant_${event.messageId}`,
          messageId: event.messageId,
          text: event.text,
          streaming: true,
          agentId: event.agentId,
          createdAt,
          updatedAt: createdAt,
        }),
        (item) =>
          item.type === 'assistant'
            ? { ...item, text: item.text + event.text, streaming: true, updatedAt: createdAt }
            : item,
      );
    case 'assistant_message':
      if (!event.text) return updateAssistantStreaming(items, event.messageId, false, createdAt);
      return upsertById(
        items,
        `assistant_${event.messageId}`,
        () => ({
          type: 'assistant',
          id: `assistant_${event.messageId}`,
          messageId: event.messageId,
          text: event.text,
          streaming: false,
          agentId: event.agentId,
          createdAt,
          updatedAt: createdAt,
        }),
        (item) =>
          item.type === 'assistant'
            ? { ...item, text: event.text || item.text, streaming: false, updatedAt: createdAt }
            : item,
      );
    case 'thinking_delta':
      return upsertById(
        items,
        `thinking_${event.messageId}`,
        () => ({
          type: 'thinking',
          id: `thinking_${event.messageId}`,
          messageId: event.messageId,
          text: event.text ?? '',
          redacted: Boolean(event.redacted),
          agentId: event.agentId,
          createdAt,
          updatedAt: createdAt,
        }),
        (item) =>
          item.type === 'thinking'
            ? {
                ...item,
                text: item.text + (event.text ?? ''),
                redacted: item.redacted || Boolean(event.redacted),
                updatedAt: createdAt,
              }
            : item,
      );
    case 'tool_use_start':
      return upsertTool(items, event.toolUseId, createdAt, (tool) => ({
        ...tool,
        toolName: event.toolName,
        input: event.input,
        status: tool.status === 'waiting_permission' ? tool.status : 'running',
        agentId: event.agentId,
        updatedAt: createdAt,
      }));
    case 'tool_progress':
      return upsertTool(items, event.toolUseId, createdAt, (tool) => ({
        ...tool,
        toolName: event.toolName ?? tool.toolName,
        progress: [...tool.progress, event.progress],
        agentId: event.agentId ?? tool.agentId,
        updatedAt: createdAt,
      }));
    case 'tool_preview':
      return upsertTool(items, event.toolUseId, createdAt, (tool) => ({
        ...tool,
        toolName: event.toolName,
        preview: event.preview,
        status: 'preview',
        agentId: event.agentId,
        updatedAt: createdAt,
      }));
    case 'tool_result':
      return upsertTool(items, event.toolUseId, createdAt, (tool) => ({
        ...tool,
        toolName: event.toolName ?? tool.toolName,
        result: event.result,
        isError: Boolean(event.isError),
        status: toolResultStatus(Boolean(event.isError), event.errorCode),
        agentId: event.agentId ?? tool.agentId,
        updatedAt: createdAt,
      }));
    case 'permission_request':
      return upsertPermission(markToolWaitingForPermission(items, event.toolUseId, createdAt), {
        type: 'permission',
        id: `permission_${event.requestId}`,
        requestId: event.requestId,
        toolUseId: event.toolUseId,
        toolName: event.toolName,
        input: event.input,
        message: event.message,
        preview: event.preview,
        status: 'pending',
        agentId: event.agentId,
        runId: event.runId,
        displayName: event.displayName,
        createdAt,
        updatedAt: createdAt,
      });
    case 'permission_resolved':
      return resolvePermissionItem(items, event.requestId, event.decision, createdAt);
    case 'file_read':
      return upsertById(
        items,
        `file_read_${event.toolUseId}`,
        () => ({
          type: 'file_read',
          id: `file_read_${event.toolUseId}`,
          toolUseId: event.toolUseId,
          filePath: event.filePath,
          startLine: event.startLine,
          numLines: event.numLines,
          totalLines: event.totalLines,
          truncated: event.truncated,
          createdAt,
          updatedAt: createdAt,
        }),
        (item) => (item.type === 'file_read' ? { ...item, ...event, updatedAt: createdAt } : item),
      );
    case 'file_write_stream':
      return items;
    case 'file_edit_preview':
      return upsertFileChange(items, {
        type: 'file_change',
        id: `file_change_${event.toolUseId}`,
        toolUseId: event.toolUseId,
        filePath: event.filePath,
        mode: 'edit_preview',
        structuredPatch: event.structuredPatch,
        createdAt,
        updatedAt: createdAt,
      });
    case 'file_edit_applied':
      return upsertFileChange(items, {
        type: 'file_change',
        id: `file_change_${event.toolUseId}`,
        toolUseId: event.toolUseId,
        filePath: event.filePath,
        mode: 'edit_applied',
        structuredPatch: event.structuredPatch,
        userModified: event.userModified,
        createdAt,
        updatedAt: createdAt,
      });
    case 'file_write_applied':
      return upsertFileChange(items, {
        type: 'file_change',
        id: `file_change_${event.toolUseId}`,
        toolUseId: event.toolUseId,
        filePath: event.filePath,
        mode: event.mode === 'create' ? 'write_create' : 'write_update',
        structuredPatch: event.structuredPatch,
        createdAt,
        updatedAt: createdAt,
      });
    case 'file_delete_applied':
      return upsertFileChange(items, {
        type: 'file_change',
        id: `file_change_${event.toolUseId}`,
        toolUseId: event.toolUseId,
        filePath: event.filePath,
        mode: event.isDirectory ? 'delete_directory' : 'delete_file',
        createdAt,
        updatedAt: createdAt,
      });
    case 'file_move_applied':
      return upsertFileChange(items, {
        type: 'file_change',
        id: `file_change_${event.toolUseId}`,
        toolUseId: event.toolUseId,
        filePath: event.destinationPath,
        mode: event.sourceIsDirectory ? 'move_directory' : 'move_file',
        sourcePath: event.sourcePath,
        destinationPath: event.destinationPath,
        createdAt,
        updatedAt: createdAt,
      });
    case 'directory_create_applied':
      return upsertFileChange(items, {
        type: 'file_change',
        id: `file_change_${event.toolUseId}`,
        toolUseId: event.toolUseId,
        filePath: event.path,
        mode: 'create_directory',
        createdAt,
        updatedAt: createdAt,
      });
    case 'skill_start':
      return [
        ...items,
        {
          type: 'skill',
          id: `skill_${event.skill}_${createdAt}_${randomId()}`,
          skill: event.skill,
          args: event.args,
          status: 'running',
          agentId: event.agentId,
          createdAt,
          updatedAt: createdAt,
        },
      ];
    case 'skill_result':
      return updateLast(
        items,
        (item) => item.type === 'skill' && item.skill === event.skill && item.status === 'running',
        (item) =>
          ({
            ...item,
            status: event.isError ? 'error' : 'succeeded',
            result: event.result,
            agentId: event.agentId ?? item.agentId,
            updatedAt: createdAt,
          }) as SkillTimelineItem,
        () => [
          ...items,
          {
            type: 'skill',
            id: `skill_${event.skill}_${createdAt}_${randomId()}`,
            skill: event.skill,
            status: event.isError ? 'error' : 'succeeded',
            result: event.result,
            agentId: event.agentId,
            createdAt,
            updatedAt: createdAt,
          },
        ],
      );
    case 'subagent_start':
      return upsertById(
        items,
        `subagent_${event.agentId}`,
        () => ({
          type: 'subagent',
          id: `subagent_${event.agentId}`,
          agentId: event.agentId,
          runId: event.runId,
          displayName: event.displayName,
          agentType: event.agentType,
          description: event.description,
          async: event.async,
          parentToolUseId: event.parentToolUseId,
          status: 'running',
          eventCount: 0,
          latestActivity: 'Started',
          runState: event.state ?? 'running',
          startedAt: createdAt,
          createdAt,
          updatedAt: createdAt,
        }),
        (item) =>
          item.type === 'subagent'
            ? (!event.runId || event.runId === item.runId) &&
              item.runState !== undefined &&
              isTerminalSubagentRunState(item.runState)
              ? item
              : {
                  ...item,
                  runId: event.runId ?? item.runId,
                  displayName: event.displayName ?? item.displayName,
                  status: 'running',
                  latestActivity: item.runUpdateFingerprint ? item.latestActivity : 'Started',
                  parentToolUseId: event.parentToolUseId ?? item.parentToolUseId,
                  startedAt: item.startedAt ?? createdAt,
                  completedAt: undefined,
                  durationMs: undefined,
                  runState: event.state ?? 'running',
                  updatedAt: createdAt,
                }
            : item,
      );
    case 'subagent_event':
      return upsertById(
        items,
        `subagent_${event.agentId}`,
        () => ({
          type: 'subagent',
          id: `subagent_${event.agentId}`,
          agentId: event.agentId,
          agentType: 'agent',
          description: 'Subagent activity',
          async: false,
          status: 'running',
          eventCount: 1,
          latestEventType: event.event.type,
          latestActivity: describeSubagentActivity(event.event),
          startedAt: createdAt,
          createdAt,
          updatedAt: createdAt,
        }),
        (item) =>
          item.type === 'subagent'
            ? item.runState !== undefined && isTerminalSubagentRunState(item.runState)
              ? item
              : {
                  ...item,
                  eventCount: item.eventCount + 1,
                  latestEventType: event.event.type,
                  latestActivity: describeSubagentActivity(event.event, item.latestActivity),
                  updatedAt: createdAt,
                }
            : item,
      );
    case 'subagent_result':
      return upsertById(
        items,
        `subagent_${event.agentId}`,
        () => ({
          type: 'subagent',
          id: `subagent_${event.agentId}`,
          agentId: event.agentId,
          runId: event.runId,
          displayName: event.displayName,
          agentType: 'agent',
          description: 'Subagent result',
          async: false,
          status: subagentTimelineStatus(event.state ?? (event.isError ? 'failed' : 'completed')),
          eventCount: 0,
          latestActivity: subagentResultActivity(event),
          startedAt: createdAt,
          completedAt: createdAt,
          durationMs: 0,
          result: event.result,
          runState: event.state ?? (event.isError ? 'failed' : 'completed'),
          errorCode: event.errorCode,
          createdAt,
          updatedAt: createdAt,
        }),
        (item) =>
          item.type === 'subagent'
            ? event.runId === item.runId && item.runUpdateFingerprint
              ? item
              : ({
                  ...item,
                  runId: event.runId ?? item.runId,
                  displayName: event.displayName ?? item.displayName,
                  status: subagentTimelineStatus(
                    event.state ?? (event.isError ? 'failed' : 'completed'),
                  ),
                  latestActivity: subagentResultActivity(event),
                  completedAt: createdAt,
                  durationMs: Math.max(0, createdAt - item.startedAt),
                  result: event.result,
                  runState: event.state ?? (event.isError ? 'failed' : 'completed'),
                  errorCode: event.errorCode,
                  updatedAt: createdAt,
                } as SubagentTimelineItem)
            : item,
      );
    case 'task_update':
      return upsertById(
        items,
        `task_${event.taskId}`,
        () => ({
          type: 'task',
          id: `task_${event.taskId}`,
          taskId: event.taskId,
          status: event.status,
          summary: event.summary,
          outputFile: event.outputFile,
          createdAt,
          updatedAt: createdAt,
        }),
        (item) =>
          item.type === 'task'
            ? {
                ...item,
                status: event.status,
                summary: event.summary,
                outputFile: event.outputFile,
                updatedAt: createdAt,
              }
            : item,
      );
    case 'compact_boundary':
      return [
        ...items,
        {
          type: 'compact',
          id: `compact_${createdAt}_${randomId()}`,
          metadata: event.metadata,
          createdAt,
          updatedAt: createdAt,
        },
      ];
    case 'runtime_error':
      return [
        ...items,
        {
          type: 'runtime_error',
          id: `runtime_error_${createdAt}_${randomId()}`,
          message: event.message,
          code: event.code,
          error: event.error,
          agentId: event.agentId,
          traceId: event.traceId,
          runId: event.runId,
          modelRequestId: event.modelRequestId,
          createdAt,
          updatedAt: createdAt,
        },
      ];
    case 'result':
      return [
        ...updateAllAssistantsStreaming(items, false, createdAt),
        {
          type: 'result',
          id: `result_${createdAt}_${randomId()}`,
          text: event.text,
          isError: event.isError,
          stopReason: event.stopReason,
          costUsd: event.costUsd,
          durationMs: event.durationMs,
          errors: event.errors,
          traceId: event.traceId,
          runId: event.runId,
          modelRequestId: event.modelRequestId,
          createdAt,
          updatedAt: createdAt,
        },
      ];
    default:
      return assertNever(event);
  }
}

/**
 * Projects background snapshots and authoritative foreground terminals into
 * the parent timeline. Active foreground output uses its ordered stream events.
 */
export function reduceBackgroundSubagentRunUpdate(
  items: TimelineItem[],
  run: SubagentRun,
  event?: AgentStreamEvent,
  createdAt = Date.now(),
): TimelineItem[] {
  if (!run.background && !isTerminalSubagentRunState(run.state)) return items;
  const existingIndex = items.findIndex(
    (item) =>
      item.type === 'subagent' &&
      (item.runId === run.runId || (!item.runId && item.agentId === run.agentId)),
  );
  const existing = existingIndex >= 0 ? items[existingIndex] : undefined;
  const previous = existing?.type === 'subagent' ? existing : undefined;
  if (
    previous?.runId === run.runId &&
    previous.runState !== undefined &&
    isTerminalSubagentRunState(previous.runState) &&
    !isTerminalSubagentRunState(run.state)
  ) {
    return items;
  }
  const status = subagentTimelineStatus(run.state);
  const result = run.result;
  const errorCode = result?.errorCode ?? run.schedulerErrorCode;
  const activity = subagentRunActivity(run, errorCode);
  const fingerprint = [
    run.state,
    event?.type ?? '',
    activity,
    result?.summary ?? '',
    errorCode ?? '',
  ].join('\u0000');
  if (previous?.runUpdateFingerprint === fingerprint) return items;

  const startedAt = timestampValue(run.startedAt) ?? timestampValue(run.createdAt) ?? createdAt;
  const completedAt = isTerminalSubagentRunState(run.state)
    ? (timestampValue(run.completedAt) ?? createdAt)
    : undefined;
  const next: SubagentTimelineItem = {
    type: 'subagent',
    id: previous?.id ?? `subagent_${run.agentId}`,
    agentId: run.agentId,
    runId: run.runId,
    displayName: run.displayName,
    agentType: run.agentType,
    description: run.description,
    async: run.background === true,
    parentToolUseId: previous?.parentToolUseId,
    status,
    eventCount:
      previous && event && event.type !== 'subagent_start'
        ? previous.eventCount + 1
        : (previous?.eventCount ?? 0),
    latestEventType:
      event?.type ?? (isTerminalSubagentRunState(run.state) ? 'subagent_result' : 'subagent_start'),
    latestActivity: activity,
    startedAt: previous?.startedAt ?? startedAt,
    completedAt,
    durationMs:
      completedAt === undefined
        ? undefined
        : Math.max(0, completedAt - (previous?.startedAt ?? startedAt)),
    result: result ?? previous?.result,
    runState: run.state,
    errorCode,
    runUpdateFingerprint: fingerprint,
    createdAt: previous?.createdAt ?? startedAt,
    updatedAt: createdAt,
  };
  if (existingIndex < 0) return [...items, next];
  const updated = items.slice();
  updated[existingIndex] = next;
  return updated;
}

function subagentTimelineStatus(state: SubagentRunState): SubagentTimelineItem['status'] {
  if (state === 'completed') return 'succeeded';
  if (state === 'incomplete') return 'incomplete';
  return isTerminalSubagentRunState(state) ? 'error' : 'running';
}

function subagentResultActivity(event: Extract<AgentStreamEvent, { type: 'subagent_result' }>) {
  const state = event.state ?? (event.isError ? 'failed' : 'completed');
  return state === 'completed' ? 'Completed' : (event.errorCode ?? state.replaceAll('_', ' '));
}

function isTerminalSubagentRunState(state: SubagentRunState): boolean {
  return (
    state === 'completed' ||
    state === 'incomplete' ||
    state === 'failed' ||
    state === 'conflicted' ||
    state === 'canceled' ||
    state === 'interrupted'
  );
}

function subagentRunActivity(run: SubagentRun, errorCode?: string): string {
  const summary = run.result?.summary?.trim();
  if (run.state === 'completed') return summary || run.currentActivity || 'Completed';
  if (isTerminalSubagentRunState(run.state)) {
    if (errorCode && summary) return `${errorCode}: ${summary}`;
    return summary || errorCode || run.currentActivity || run.state.replaceAll('_', ' ');
  }
  return run.currentActivity || run.state.replaceAll('_', ' ');
}

function timestampValue(value: string | undefined): number | undefined {
  if (!value) return undefined;
  const timestamp = Date.parse(value);
  return Number.isFinite(timestamp) ? timestamp : undefined;
}

export function resolveTimelinePermission(
  items: TimelineItem[],
  requestId: string,
  decision: PermissionDecision,
  createdAt = Date.now(),
): TimelineItem[] {
  return resolvePermissionItem(items, requestId, decision, createdAt);
}

function upsertTool(
  items: TimelineItem[],
  toolUseId: string,
  createdAt: number,
  update: (item: ToolTimelineItem) => ToolTimelineItem,
): TimelineItem[] {
  return upsertById(
    items,
    `tool_${toolUseId}`,
    () =>
      update({
        type: 'tool',
        id: `tool_${toolUseId}`,
        toolUseId,
        toolName: 'Tool',
        input: undefined,
        status: 'running',
        progress: [],
        createdAt,
        updatedAt: createdAt,
      }),
    (item) => (item.type === 'tool' ? update(item) : item),
  );
}

function markToolWaitingForPermission(
  items: TimelineItem[],
  toolUseId: string | undefined,
  createdAt: number,
): TimelineItem[] {
  if (!toolUseId) return items;
  const index = items.findIndex((item) => item.type === 'tool' && item.toolUseId === toolUseId);
  if (index === -1) return items;
  const item = items[index];
  if (item.type !== 'tool') return items;
  const next = items.slice();
  next[index] = {
    ...item,
    status: 'waiting_permission',
    permissionDecision: undefined,
    updatedAt: createdAt,
  };
  return next;
}

function upsertPermission(items: TimelineItem[], next: PermissionTimelineItem): TimelineItem[] {
  return upsertById(
    items,
    next.id,
    () => next,
    (item) => (item.type === 'permission' ? { ...item, ...next, createdAt: item.createdAt } : item),
  );
}

function upsertFileChange(items: TimelineItem[], next: FileChangeTimelineItem): TimelineItem[] {
  return upsertById(
    items,
    next.id,
    () => next,
    (item) =>
      item.type === 'file_change' ? { ...item, ...next, createdAt: item.createdAt } : item,
  );
}

function resolvePermissionItem(
  items: TimelineItem[],
  requestId: string,
  decision: PermissionDecision,
  createdAt: number,
): TimelineItem[] {
  const index = items.findIndex(
    (item) => item.type === 'permission' && item.requestId === requestId,
  );
  if (index === -1) return items;
  const item = items[index];
  if (item.type !== 'permission') return items;
  const next = items.slice();
  next[index] = { ...item, status: decision.behavior, decision, updatedAt: createdAt };
  const toolIndex = next.findIndex(
    (candidate) => candidate.type === 'tool' && candidate.toolUseId === item.toolUseId,
  );
  const tool = next[toolIndex];
  if (tool?.type === 'tool') {
    next[toolIndex] = applyToolPermissionDecision(tool, decision, createdAt);
  }
  return next;
}

function updateAssistantStreaming(
  items: TimelineItem[],
  messageId: string,
  streaming: boolean,
  createdAt: number,
): TimelineItem[] {
  const index = items.findIndex(
    (item) => item.type === 'assistant' && item.messageId === messageId,
  );
  if (index === -1) return items;
  const item = items[index];
  if (item.type !== 'assistant') return items;
  const next = items.slice();
  next[index] = { ...item, streaming, updatedAt: createdAt };
  return next;
}

function updateAllAssistantsStreaming(
  items: TimelineItem[],
  streaming: boolean,
  createdAt: number,
): TimelineItem[] {
  return items.map((item) =>
    item.type === 'assistant' && item.streaming
      ? { ...item, streaming, updatedAt: createdAt }
      : item,
  );
}

function upsertById(
  items: TimelineItem[],
  id: string,
  create: () => TimelineItem,
  update: (item: TimelineItem) => TimelineItem,
): TimelineItem[] {
  const index = items.findIndex((item) => item.id === id);
  if (index === -1) return [...items, create()];
  const next = items.slice();
  next[index] = update(items[index]);
  return next;
}

function updateLast(
  items: TimelineItem[],
  predicate: (item: TimelineItem) => boolean,
  update: (item: TimelineItem) => TimelineItem,
  fallback: () => TimelineItem[],
): TimelineItem[] {
  for (let index = items.length - 1; index >= 0; index -= 1) {
    const item = items[index];
    if (predicate(item)) {
      const next = items.slice();
      next[index] = update(item);
      return next;
    }
  }
  return fallback();
}

function randomId(): string {
  return Math.random().toString(36).slice(2);
}

function describeSubagentActivity(event: AgentStreamEvent, previous?: string): string | undefined {
  switch (event.type) {
    case 'context_usage':
      return previous;
    case 'assistant_text_delta':
    case 'assistant_message':
      return 'Responding';
    case 'thinking_delta':
      return previous ?? 'Thinking';
    case 'tool_use_start':
      return `Running ${event.toolName}`;
    case 'tool_progress':
      return event.toolName ? `Running ${event.toolName}` : 'Tool progress';
    case 'tool_preview':
      return `Previewing ${event.toolName}`;
    case 'tool_result':
      return `${event.toolName ?? 'Tool'} ${event.isError ? 'failed' : 'completed'}`;
    case 'permission_request':
      return `Waiting for ${event.toolName} permission`;
    case 'permission_resolved':
      return `Permission ${event.decision.behavior}`;
    case 'scheduler_status':
      return event.limitingDimension
        ? `${event.phase}: ${event.limitingDimension}`
        : event.phase.replaceAll('_', ' ');
    case 'file_read':
      return `Read ${event.filePath}`;
    case 'file_write_stream':
      return `Writing ${event.filePath}`;
    case 'file_edit_preview':
      return `Editing ${event.filePath}`;
    case 'file_edit_applied':
    case 'file_write_applied':
      return `Wrote ${event.filePath}`;
    case 'file_delete_applied':
      return `Deleted ${event.filePath}`;
    case 'file_move_applied':
      return `Moved ${event.sourcePath} to ${event.destinationPath}`;
    case 'directory_create_applied':
      return `Created directory ${event.path}`;
    case 'runtime_error':
      return 'Runtime error';
    case 'result':
      return event.isError ? 'Failed' : 'Completed';
    default:
      return event.type.replaceAll('_', ' ');
  }
}

function assertNever(value: never): never {
  throw new Error(`Unhandled event: ${JSON.stringify(value)}`);
}
