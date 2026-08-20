export const LOCODE_AGENT_DEBUG_COMMAND_EVENT = 'locode:ai-agent-debug-command';

export type LocodeAgentDebugCommand =
  | 'open'
  | 'toggle-capture'
  | 'toggle-detailed'
  | 'export'
  | 'clear'
  | 'toggle-console';

export function dispatchLocodeAgentDebugCommand(command: LocodeAgentDebugCommand): void {
  if (typeof globalThis.dispatchEvent !== 'function' || typeof CustomEvent === 'undefined') return;
  globalThis.dispatchEvent(
    new CustomEvent<LocodeAgentDebugCommand>(LOCODE_AGENT_DEBUG_COMMAND_EVENT, {
      detail: command,
    }),
  );
}

export function isLocodeAgentDebugCommand(value: unknown): value is LocodeAgentDebugCommand {
  return (
    value === 'open' ||
    value === 'toggle-capture' ||
    value === 'toggle-detailed' ||
    value === 'export' ||
    value === 'clear' ||
    value === 'toggle-console'
  );
}
