import { isInternalRecoveryPrompt } from '@local/claude-code-agent-runtime/browser';
import type { RuntimeAttachment, RuntimeMessage } from '@local/claude-code-agent-runtime/browser';
import type { TimelineItem, ToolTimelineItem } from './types.js';
import { toolResultStatus } from './toolResultStatus.js';

export const WEB_UI_CLEAR_AFTER_MESSAGE_ID = 'webUiClearAfterMessageId';
type TranscriptToolCall = NonNullable<RuntimeMessage['toolCalls']>[number];

export function transcriptToTimelineItems(
  messages: RuntimeMessage[],
  options: { clearAfterMessageId?: string } = {},
): TimelineItem[] {
  const visibleMessages = sliceAfterMessage(messages, options.clearAfterMessageId);
  const items: TimelineItem[] = [];

  for (const message of visibleMessages) {
    const createdAt = message.createdAt ?? 0;
    if (message.role === 'user') {
      appendUserMessage(items, message, createdAt);
      continue;
    }
    if (message.role === 'assistant') {
      appendAssistantMessage(items, message, createdAt);
      continue;
    }
    if (message.role === 'tool') {
      appendToolMessage(items, message, createdAt);
    }
  }

  return items;
}

function sliceAfterMessage(
  messages: RuntimeMessage[],
  messageId: string | undefined,
): RuntimeMessage[] {
  if (!messageId) return messages;
  const index = messages.findIndex((message) => message.id === messageId);
  return index === -1 ? messages : messages.slice(index + 1);
}

function appendUserMessage(
  items: TimelineItem[],
  message: RuntimeMessage,
  createdAt: number,
): void {
  const runtime = runtimeMetadata(message);
  if (isInternalRecoveryPrompt(message)) return;
  if (runtime === 'compact_summary') {
    items.push({
      type: 'compact',
      id: `history_compact_${message.id}`,
      metadata: {
        summary: message.content,
        ...(message.metadata ?? {}),
      },
      createdAt,
      updatedAt: createdAt,
    });
    return;
  }

  items.push({
    type: 'user',
    id:
      typeof message.metadata?.queuedUserInputId === 'string'
        ? `queued_input_${message.metadata.queuedUserInputId}`
        : `history_user_${message.id}`,
    text: stripAttachmentSections(message.content),
    attachments: attachmentsFromMetadata(message.metadata),
    ...(typeof message.metadata?.queuedUserInputId === 'string'
      ? { queuedUserInputId: message.metadata.queuedUserInputId }
      : {}),
    ...(message.metadata?.queuedUserInputId || runtime === 'queued_user_input'
      ? { inputKind: 'followup' as const }
      : runtime || message.metadata?.isMeta === true
        ? { inputKind: 'runtime' as const }
        : {}),
    createdAt,
    updatedAt: createdAt,
  });
}

function appendAssistantMessage(
  items: TimelineItem[],
  message: RuntimeMessage,
  createdAt: number,
): void {
  for (const webSearch of webSearchesFromMetadata(message.metadata)) {
    items.push(webSearchItemFromMetadata(webSearch, createdAt));
  }

  if (message.content.trim()) {
    items.push({
      type: 'assistant',
      id: `history_assistant_${message.id}`,
      messageId: message.id,
      text: message.content,
      streaming: false,
      createdAt,
      updatedAt: createdAt,
    });
  }

  for (const toolCall of message.toolCalls ?? []) {
    items.push(toolItemFromCall(toolCall, createdAt));
  }

  const partialResponseStatus = resolvePartialResponseStatus(message.metadata);
  if (partialResponseStatus) {
    const errorCode =
      stringValue(message.metadata?.errorCode) ??
      (partialResponseStatus === 'incomplete'
        ? 'MODEL_STREAM_INCOMPLETE'
        : partialResponseStatus === 'aborted'
          ? 'MODEL_STREAM_ABORTED'
          : 'MODEL_STREAM_ERROR');
    items.push({
      type: 'result',
      id: `history_partial_${message.id}`,
      text: message.content,
      isError: true,
      stopReason: partialResponseStatus,
      errors: [errorCode],
      traceId: stringValue(message.metadata?.traceId),
      runId: stringValue(message.metadata?.runId),
      modelRequestId: stringValue(message.metadata?.modelRequestId),
      createdAt,
      updatedAt: createdAt,
    });
  }
}

function resolvePartialResponseStatus(
  metadata: RuntimeMessage['metadata'],
): 'incomplete' | 'error' | 'aborted' | undefined {
  const explicit = stringValue(metadata?.partialResponseStatus);
  if (explicit === 'incomplete' || explicit === 'error' || explicit === 'aborted') {
    return explicit;
  }
  if (metadata?.incomplete === true) return 'incomplete';
  if (metadata?.aborted === true) return 'aborted';
  return undefined;
}

function appendToolMessage(
  items: TimelineItem[],
  message: RuntimeMessage,
  createdAt: number,
): void {
  const toolUseId = message.toolCallId ?? `history_tool_${message.id}`;
  const existingIndex = items.findIndex(
    (item) => item.type === 'tool' && item.toolUseId === toolUseId,
  );
  const result = toolResultFromMessage(message);
  const isError = message.metadata?.isError === true;
  const status = toolResultStatus(isError, stringValue(message.metadata?.errorCode));

  if (existingIndex >= 0) {
    const existing = items[existingIndex];
    if (existing.type === 'tool') {
      items[existingIndex] = {
        ...existing,
        toolName: message.name ?? existing.toolName,
        result,
        status,
        isError,
        updatedAt: createdAt,
      };
    }
  } else {
    items.push({
      type: 'tool',
      id: `history_tool_${toolUseId}`,
      toolUseId,
      toolName: message.name ?? 'Tool',
      input: undefined,
      status,
      isError,
      progress: [],
      result,
      createdAt,
      updatedAt: createdAt,
    });
  }

  if (!isError) appendFileSummary(items, message, toolUseId, createdAt);
}

function appendFileSummary(
  items: TimelineItem[],
  message: RuntimeMessage,
  toolUseId: string,
  createdAt: number,
): void {
  const data = objectValue(message.metadata?.data);
  const sourcePath = stringValue(data?.sourcePath);
  const destinationPath = stringValue(data?.destinationPath);
  if (sourcePath && destinationPath) {
    items.push({
      type: 'file_change',
      id: `history_file_change_${toolUseId}`,
      toolUseId,
      filePath: destinationPath,
      mode: data?.sourceIsDirectory === true ? 'move_directory' : 'move_file',
      sourcePath,
      destinationPath,
      createdAt,
      updatedAt: createdAt,
    });
    return;
  }

  const filePath = stringValue(data?.filePath);
  if (!filePath) return;

  const startLine = numberValue(data?.startLine);
  const numLines = numberValue(data?.numLines);
  const totalLines = numberValue(data?.totalLines);
  if (startLine !== undefined && numLines !== undefined && totalLines !== undefined) {
    items.push({
      type: 'file_read',
      id: `history_file_read_${toolUseId}`,
      toolUseId,
      filePath,
      startLine,
      numLines,
      totalLines,
      truncated: Boolean(data?.truncated),
      createdAt,
      updatedAt: createdAt,
    });
    return;
  }

  const structuredPatch = structuredPatchValue(data?.structuredPatch);
  if (!structuredPatch) return;
  items.push({
    type: 'file_change',
    id: `history_file_change_${toolUseId}`,
    toolUseId,
    filePath,
    mode: fileChangeMode(message.name),
    structuredPatch,
    userModified: Boolean(data?.userModified),
    createdAt,
    updatedAt: createdAt,
  });
}

function toolItemFromCall(toolCall: TranscriptToolCall, createdAt: number): ToolTimelineItem {
  return {
    type: 'tool',
    id: `history_tool_${toolCall.id}`,
    toolUseId: toolCall.id,
    toolName: toolCall.name,
    input: toolCall.input,
    status: 'incomplete',
    progress: [],
    createdAt,
    updatedAt: createdAt,
  };
}

function fileChangeMode(
  toolName: string | undefined,
): Extract<TimelineItem, { type: 'file_change' }>['mode'] {
  if (toolName === 'Edit') return 'edit_applied';
  if (toolName === 'Write') return 'write_update';
  return 'edit_applied';
}

function toolResultFromMessage(message: RuntimeMessage): unknown {
  const metadata = message.metadata ?? {};
  return metadata.data ?? metadata.fullResult ?? message.content;
}

function runtimeMetadata(message: RuntimeMessage): string | undefined {
  const runtime = message.metadata?.runtime;
  return typeof runtime === 'string' ? runtime : undefined;
}

function attachmentsFromMetadata(metadata: RuntimeMessage['metadata']): RuntimeAttachment[] {
  const attachments = metadata?.attachments;
  if (!Array.isArray(attachments)) return [];
  return attachments.flatMap((attachment) => {
    const record = objectValue(attachment);
    const type = attachmentTypeValue(record?.type);
    const name = stringValue(record?.name);
    if (!type || !name) return [];
    const id = stringValue(record?.id);
    return [
      {
        type,
        name,
        mimeType: stringValue(record?.mimeType),
        uri: id ? `idb://attachments/${id}` : stringValue(record?.sourceUri),
        metadata: {
          source: 'history',
          attachmentId: id,
        },
      },
    ];
  });
}

function stripAttachmentSections(content: string): string {
  const stripped = content.replace(/\n{0,2}<attachments>[\s\S]*<\/attachments>\s*$/m, '').trim();
  return stripped || content.trim();
}

function objectValue(value: unknown): Record<string, unknown> | undefined {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : undefined;
}

function stringValue(value: unknown): string | undefined {
  return typeof value === 'string' && value.length > 0 ? value : undefined;
}

function numberValue(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isFinite(value) ? value : undefined;
}

function attachmentTypeValue(value: unknown): RuntimeAttachment['type'] | undefined {
  return value === 'image' || value === 'file' || value === 'document' ? value : undefined;
}

type TranscriptWebSearch = {
  id: string;
  provider?: string;
  query?: string;
  resultCount?: number;
  sources?: Array<{
    title?: string;
    url: string;
    snippet?: string;
    siteName?: string;
    index?: number;
  }>;
};

function webSearchesFromMetadata(metadata: RuntimeMessage['metadata']): TranscriptWebSearch[] {
  const raw = metadata?.webSearches;
  if (!Array.isArray(raw)) return [];
  return raw.flatMap((item) => {
    const record = objectValue(item);
    const id = stringValue(record?.id);
    if (!id) return [];
    const sources = Array.isArray(record?.sources)
      ? record.sources.flatMap((source) => {
          const sourceRecord = objectValue(source);
          const url = stringValue(sourceRecord?.url);
          if (!url) return [];
          return [
            {
              url,
              title: stringValue(sourceRecord?.title),
              snippet: stringValue(sourceRecord?.snippet),
              siteName: stringValue(sourceRecord?.siteName),
              index: numberValue(sourceRecord?.index),
            },
          ];
        })
      : undefined;
    return [
      {
        id,
        provider: stringValue(record?.provider),
        query: stringValue(record?.query),
        resultCount: numberValue(record?.resultCount),
        sources,
      },
    ];
  });
}

function webSearchItemFromMetadata(
  webSearch: TranscriptWebSearch,
  createdAt: number,
): ToolTimelineItem {
  return {
    type: 'tool',
    id: `history_tool_${webSearch.id}`,
    toolUseId: webSearch.id,
    toolName: 'WebSearch',
    input: {
      ...(webSearch.query ? { query: webSearch.query } : {}),
      ...(webSearch.provider ? { provider: webSearch.provider } : {}),
    },
    status: 'succeeded',
    progress: [],
    result: {
      ...(webSearch.query ? { query: webSearch.query } : {}),
      ...(webSearch.provider ? { provider: webSearch.provider } : {}),
      resultCount: webSearch.resultCount ?? webSearch.sources?.length ?? 0,
      sources: webSearch.sources ?? [],
    },
    createdAt,
    updatedAt: createdAt,
  };
}

function structuredPatchValue(
  value: unknown,
): Extract<TimelineItem, { type: 'file_change' }>['structuredPatch'] | undefined {
  if (!Array.isArray(value)) return undefined;
  return value as Extract<TimelineItem, { type: 'file_change' }>['structuredPatch'];
}
