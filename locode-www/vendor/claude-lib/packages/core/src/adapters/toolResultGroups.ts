import type { RuntimeMessage } from '../protocol/events.js';

/** Only contiguous, complete tool-call groups can be included in provider requests. */
export function collectImmediateToolResults(
  messages: readonly RuntimeMessage[],
  assistantIndex: number,
  toolCallIds: string[],
  ignoredToolCallIds: ReadonlySet<string> = new Set(),
): { complete: boolean; messages: RuntimeMessage[]; endIndex: number } {
  const expected = new Set(toolCallIds);
  const seen = new Set<string>();
  const toolMessages: RuntimeMessage[] = [];
  let index = assistantIndex + 1;

  while (index < messages.length) {
    const candidate = messages[index]!;
    if (candidate.role !== 'tool') break;
    const id = candidate.toolCallId;
    if (id && ignoredToolCallIds.has(id)) {
      index += 1;
      continue;
    }
    if (!id || !expected.has(id) || seen.has(id)) break;
    seen.add(id);
    toolMessages.push(candidate);
    index += 1;
    if (seen.size === expected.size) {
      return { complete: true, messages: toolMessages, endIndex: index - 1 };
    }
  }

  return { complete: false, messages: [], endIndex: assistantIndex };
}
