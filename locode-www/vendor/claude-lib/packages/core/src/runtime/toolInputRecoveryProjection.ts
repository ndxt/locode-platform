import type { RuntimeMessage } from '../protocol/events.js';

/** Keep repair directives in the audit transcript, but only send the active one to the model. */
export function projectToolInputRecoveryMessages(
  messages: RuntimeMessage[],
  activeGroupId?: string,
): RuntimeMessage[] {
  return messages.filter(
    (message) =>
      message.metadata?.runtime !== 'tool_input_recovery' ||
      (activeGroupId !== undefined && message.metadata.recoveryGroupId === activeGroupId),
  );
}
