import type { RuntimeMessage } from '../protocol/events.js';
import type { ModelContextSource } from './types.js';

/** Read only host-owned markers. Do not inspect prose, paths, invocation args or tool names. */
export function runtimeMessageContextSource(message: RuntimeMessage): ModelContextSource {
  if (
    message.role === 'user' &&
    message.metadata?.runtime === 'skill' &&
    typeof message.metadata.skill === 'string'
  ) {
    return 'skill_entry';
  }
  if (message.role === 'tool') {
    return message.metadata?.contextSource === 'skill_reference'
      ? 'skill_reference'
      : 'tool_result';
  }
  // Compacted summaries describe history; they no longer contain the original skill body.
  return 'history';
}
