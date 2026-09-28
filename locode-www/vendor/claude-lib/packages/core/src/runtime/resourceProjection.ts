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
    if (!group.complete) continue;
    const callsById = new Map(calls.map((call) => [call.id, call]));
    for (let resultIndex = index + 1; resultIndex <= group.endIndex; resultIndex += 1) {
      const message = messages[resultIndex]!;
      const call = callsById.get(message.toolCallId ?? '');
      const key = call && resourceKey(call);
      if (!key) continue;
      const body = completeResourceBody(message, call);
      if (body === undefined) {
        // A newer failure, unknown shape or clipped version is not proof that an
        // older matching resource remains the current full contract.
        latest.delete(key);
        continue;
      }
      const previous = latest.get(key);
      if (previous?.content === body) {
        const content = `Resource content is unchanged and is already included in full in tool result ${previous.toolCallId}. Reuse that content.`;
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

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value && typeof value === 'object' && !Array.isArray(value));
}
