import type { AgentExecutionPolicy } from '@local/claude-code-agent-runtime/browser';

export const LOCODE_AGENT_DEBUG_COMMAND_EVENT = 'locode:ai-agent-debug-command';

export interface ArmLocodeExecutionPolicyCommand {
  type: 'arm-execution-policy';
  sessionId: string;
  maxCompletedModelRequests: number;
  maxRunMs: number;
  stopOnOutputTokenLimit: true;
  maxConsecutiveUnchangedToolResults?: number;
}

export type LocodeAgentDebugCommand =
  | 'open'
  | 'toggle-capture'
  | 'toggle-detailed'
  | 'export'
  | 'clear'
  | 'toggle-console'
  | ArmLocodeExecutionPolicyCommand;

type ExecutionPolicyState = {
  status: 'idle' | 'armed' | 'consumed' | 'rejected' | 'cleared';
  sessionId?: string;
  policy?: Pick<
    AgentExecutionPolicy,
    | 'maxCompletedModelRequests'
    | 'maxRunMs'
    | 'stopOnOutputTokenLimit'
    | 'maxConsecutiveUnchangedToolResults'
  >;
  armedAt?: number;
  consumedAt?: number;
  reason?: string;
};

let executionPolicyState: ExecutionPolicyState = { status: 'idle' };

/** Safe, in-memory admission evidence; never persisted as a user preference. */
export function getLocodeAgentExecutionPolicyState(): ExecutionPolicyState {
  return {
    ...executionPolicyState,
    ...(executionPolicyState.policy ? { policy: { ...executionPolicyState.policy } } : {}),
  };
}

export function armLocodeAgentExecutionPolicy(
  command: ArmLocodeExecutionPolicyCommand,
  currentSessionId: string | undefined,
  running: boolean,
  engineId: string | undefined,
): boolean {
  const validLimits =
    Number.isSafeInteger(command.maxCompletedModelRequests) &&
    command.maxCompletedModelRequests > 0 &&
    Number.isSafeInteger(command.maxRunMs) &&
    command.maxRunMs > 0 &&
    command.maxRunMs <= 2_147_483_647 &&
    command.stopOnOutputTokenLimit === true &&
    (command.maxConsecutiveUnchangedToolResults === undefined ||
      (Number.isSafeInteger(command.maxConsecutiveUnchangedToolResults) &&
        command.maxConsecutiveUnchangedToolResults > 0));
  const reason = running
    ? 'session_running'
    : !currentSessionId || currentSessionId !== command.sessionId
      ? 'session_mismatch'
      : engineId !== 'claude'
        ? 'unsupported_execution_policy'
        : !validLimits
          ? 'invalid_execution_policy'
          : undefined;
  executionPolicyState = reason
    ? { status: 'rejected', sessionId: command.sessionId, reason }
    : {
        status: 'armed',
        sessionId: command.sessionId,
        policy: {
          maxCompletedModelRequests: command.maxCompletedModelRequests,
          maxRunMs: command.maxRunMs,
          stopOnOutputTokenLimit: true,
          ...(command.maxConsecutiveUnchangedToolResults !== undefined
            ? { maxConsecutiveUnchangedToolResults: command.maxConsecutiveUnchangedToolResults }
            : {}),
        },
        armedAt: Date.now(),
      };
  return reason === undefined;
}

export function consumeLocodeAgentExecutionPolicy(
  sessionId: string,
): AgentExecutionPolicy | undefined {
  if (executionPolicyState.status !== 'armed' || executionPolicyState.sessionId !== sessionId) {
    return undefined;
  }
  executionPolicyState = {
    ...executionPolicyState,
    status: 'consumed',
    consumedAt: Date.now(),
  };
  return { ...executionPolicyState.policy };
}

export function clearLocodeAgentExecutionPolicy(sessionId: string): void {
  if (executionPolicyState.status !== 'armed' || executionPolicyState.sessionId !== sessionId)
    return;
  executionPolicyState = { ...executionPolicyState, status: 'cleared', reason: 'host_changed' };
}

export function dispatchLocodeAgentDebugCommand(command: LocodeAgentDebugCommand): void {
  if (typeof globalThis.dispatchEvent !== 'function' || typeof CustomEvent === 'undefined') return;
  globalThis.dispatchEvent(
    new CustomEvent<LocodeAgentDebugCommand>(LOCODE_AGENT_DEBUG_COMMAND_EVENT, {
      detail: command,
    }),
  );
}

export function isLocodeAgentDebugCommand(value: unknown): value is LocodeAgentDebugCommand {
  if (value && typeof value === 'object') {
    const command = value as Record<string, unknown>;
    return (
      command.type === 'arm-execution-policy' &&
      typeof command.sessionId === 'string' &&
      typeof command.maxCompletedModelRequests === 'number' &&
      typeof command.maxRunMs === 'number' &&
      command.stopOnOutputTokenLimit === true &&
      (command.maxConsecutiveUnchangedToolResults === undefined ||
        typeof command.maxConsecutiveUnchangedToolResults === 'number')
    );
  }
  return (
    value === 'open' ||
    value === 'toggle-capture' ||
    value === 'toggle-detailed' ||
    value === 'export' ||
    value === 'clear' ||
    value === 'toggle-console'
  );
}
