import { collectImmediateToolResults } from '../adapters/toolResultGroups.js';
import type { RuntimeMessage } from '../protocol/events.js';
import type { RuntimeToolCall } from '../protocol/tools.js';
import { isRawToolInput } from '../tools/toolInputAdmission.js';

/**
 * Rebuild resource references for this request only. Persisted results remain intact,
 * so a retained duplicate can become the full source after the earlier read is compacted.
 */
export function projectResourceMessages(messages: RuntimeMessage[]): RuntimeMessage[] {
  let projected: RuntimeMessage[] | undefined;
  const latest = new Map<string, { content: string; toolCallId: string }>();
  for (let index = 0; index < messages.length; index += 1) {
    const assistant = messages[index]!;
    if (assistant.role !== 'assistant') continue;
    const allCalls = (assistant.toolCalls ?? []).filter((call) => call.id && call.name);
    const ignored = new Set(
      allCalls.filter((call) => isRawToolInput(call.input)).map((call) => call.id),
    );
    const calls = allCalls.filter((call) => !ignored.has(call.id));
    if (!calls.length) continue;
    const group = collectImmediateToolResults(
      messages,
      index,
      calls.map((call) => call.id),
      ignored,
    );
    if (!group.complete) {
      clearFileReads(latest);
      continue;
    }
    const callsById = new Map(calls.map((call) => [call.id, call]));
    for (let resultIndex = index + 1; resultIndex <= group.endIndex; resultIndex += 1) {
      const message = messages[resultIndex]!;
      const call = callsById.get(message.toolCallId ?? '');
      const key = call && resourceKey(call);
      if (!key) {
        // Unknown or mutating tools may have changed files, even on a failed write.
        if (
          call &&
          !['Read', 'mcp__locode_file__read', 'ReadMcpResource', 'ReadSkillResource'].includes(
            call.name,
          )
        )
          clearFileReads(latest);
        continue;
      }
      const body = completeResourceBody(message, call);
      if (body === undefined) {
        // A newer failure, unknown shape or clipped version is not proof that an
        // older matching resource remains the current full contract.
        latest.delete(key);
        continue;
      }
      const previous = latest.get(key);
      if (previous?.content === body) {
        const content = key.startsWith('file:')
          ? JSON.stringify({
              duplicateBodyOf: previous.toolCallId,
              observation:
                'This call actually read. Identical source bytes are retained in the referenced tool result; reuse only the source, not its old verification or publication status.',
              // Preserve this call's identity/version/range envelope, never invent a version.
              read:
                call!.name === 'Read'
                  ? message.metadata!.data
                  : fileReadEnvelope(message.metadata!.data as Record<string, unknown>),
            })
          : `Resource content is unchanged and is already included in full in tool result ${previous.toolCallId}. Reuse that content.`;
        if (content.length >= body.length) continue;
        projected ??= messages.slice();
        projected[resultIndex] = {
          ...message,
          content,
        };
      } else {
        // A -> B -> A must retain the new A; an older matching version is insufficient.
        latest.set(key, { content: body, toolCallId: call.id });
      }
    }
    index = group.endIndex;
  }
  return projected ?? messages;
}

function resourceKey(call: RuntimeToolCall): string | undefined {
  if (['Read', 'mcp__locode_file__read'].includes(call.name) && isRecord(call.input)) {
    const allowed =
      call.name === 'Read' ? ['file_path', 'offset', 'limit'] : ['fileId', 'path', 'fileType'];
    if (Object.keys(call.input).some((key) => !allowed.includes(key))) return undefined;
    const target =
      call.name === 'Read' ? call.input.file_path : (call.input.fileId ?? call.input.path);
    if (typeof target !== 'string' || !target) return undefined;
    return `file:${JSON.stringify([call.name, allowed.map((key) => (call.input && (call.input as Record<string, unknown>)[key]) ?? null)])}`;
  }
  if (!['ReadMcpResource', 'ReadSkillResource'].includes(call.name) || !isRecord(call.input))
    return undefined;
  const { uri, server } = call.input;
  if (
    typeof uri !== 'string' ||
    !uri ||
    (server !== undefined && typeof server !== 'string') ||
    Object.keys(call.input).some(
      (key) => key !== 'uri' && (call.name !== 'ReadMcpResource' || key !== 'server'),
    )
  ) {
    return undefined;
  }
  return JSON.stringify([call.name, uri, server ?? null]);
}

function completeResourceBody(message: RuntimeMessage, call: RuntimeToolCall): string | undefined {
  const data = message.metadata?.data;
  if (['Read', 'mcp__locode_file__read'].includes(call.name)) {
    if (
      message.name !== call.name ||
      message.metadata?.isError === true ||
      message.metadata?.errorCode !== undefined ||
      message.contentBlocks?.length ||
      message.metadata?.modelVisibleContent !== undefined ||
      !isRecord(data) ||
      !message.content ||
      data.continuation !== undefined ||
      data.truncated === true
    )
      return undefined;
    if (call.name === 'Read') {
      if (
        data.startLine !== 1 ||
        !Number.isSafeInteger(data.numLines) ||
        data.numLines !== data.totalLines ||
        typeof data.filePath !== 'string'
      )
        return undefined;
      return JSON.stringify([data.version ?? null, message.content]);
    }
    if (
      !isRecord(data.ref) ||
      typeof data.ref.fileId !== 'string' ||
      (isRecord(call.input) &&
        typeof call.input.fileId === 'string' &&
        data.ref.fileId !== call.input.fileId) ||
      (isRecord(call.input) &&
        typeof call.input.fileType === 'string' &&
        data.ref.fileType !== call.input.fileType) ||
      (typeof data.source !== 'string' && !isRecord(data.content)) ||
      message.content !== JSON.stringify(data)
    )
      return undefined;
    return message.content;
  }
  if (
    message.name !== call.name ||
    message.metadata?.isError === true ||
    message.metadata?.errorCode !== undefined ||
    !isRecord(data) ||
    !isRecord(call.input) ||
    data.uri !== call.input.uri ||
    !message.content
  ) {
    return undefined;
  }
  if (call.name === 'ReadMcpResource') {
    return typeof data.resource === 'string' && message.content === data.resource
      ? data.resource
      : undefined;
  }
  // Pi records the original text length without another copy of the body.
  // Budget-clipped results and continuation chunks are never full references.
  return data.resourceTextLength === message.content.length && data.continuation === undefined
    ? message.content
    : undefined;
}

function clearFileReads(latest: Map<string, { content: string; toolCallId: string }>) {
  for (const key of latest.keys()) if (key.startsWith('file:')) latest.delete(key);
}

function fileReadEnvelope(data: Record<string, unknown>) {
  const { source, content, modules, ...envelope } = data;
  return {
    ...envelope,
    omittedBodyFields: ['source', 'content', 'modules'].filter((key) => Object.hasOwn(data, key)),
    ...(typeof source === 'string' ? { sourceChars: source.length } : {}),
    ...(isRecord(content) ? { contentRootKeyCount: Object.keys(content).length } : {}),
    ...(isRecord(modules) ? { moduleCount: Object.keys(modules).length } : {}),
  };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value && typeof value === 'object' && !Array.isArray(value));
}
