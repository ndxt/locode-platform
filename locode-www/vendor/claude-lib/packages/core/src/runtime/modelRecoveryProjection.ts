import { MODEL_MALFORMED_TOOL_CALL_CODE } from '../adapters/modelErrors.js';
import type { RuntimeMessage } from '../protocol/events.js';

/** Project recovery history for inference and summaries without modifying the audit transcript. */
export function projectModelRecoveryMessages(messages: RuntimeMessage[]): RuntimeMessage[] {
  return messages.map((message) => {
    if (
      message.role !== 'assistant' ||
      message.metadata?.partialResponseStatus !== 'error' ||
      message.metadata.errorCode !== MODEL_MALFORMED_TOOL_CALL_CODE ||
      (message.toolCalls?.length ?? 0) > 0
    ) {
      return message;
    }

    // Rejected protocol text is not an accepted instruction or evidence of a tool effect.
    const projected = {
      ...message,
      content:
        'Protocol rejected the tool arguments. No tools from this response executed. Continue the current task and read back uncertain earlier writes.',
      metadata: { ...message.metadata },
    };
    delete projected.contentBlocks;
    delete projected.metadata.reasoningContent;
    return projected;
  });
}
