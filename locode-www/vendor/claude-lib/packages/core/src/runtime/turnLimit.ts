import type { AgentStreamEvent } from '../protocol/events.js';
import type { PermissionChannel } from './permissionChannel.js';
import { randomUUID } from './ids.js';

export const AGENT_TURN_LIMIT_PERMISSION_NAME = 'AgentTurnLimit';

export type TurnLimitExtension = { mode: 'reset'; additionalTurns: number } | { mode: 'unlimited' };

/** A run-local extension, independent of tool grants and cumulative usage accounting. */
export async function* requestTurnLimitExtension(options: {
  channel: PermissionChannel;
  completedTurns: number;
  segmentTurns: number;
  runId?: string;
  signal?: AbortSignal;
}): AsyncGenerator<AgentStreamEvent, TurnLimitExtension | undefined> {
  const decision = yield* options.channel.request(
    {
      requestId: `turn-limit-${randomUUID()}`,
      toolName: AGENT_TURN_LIMIT_PERMISSION_NAME,
      input: { completedTurns: options.completedTurns, segmentTurns: options.segmentTurns },
      message: `The current run has reached its ${options.segmentTurns}-turn limit (${options.completedTurns} turns total). Continue for another segment or remove the turn limit for this run.`,
      forceAsk: true,
      runId: options.runId,
    },
    options.signal,
  );
  options.signal?.throwIfAborted();
  if (decision.behavior !== 'allow') return undefined;
  // Plain allow from a text client means one more segment, never unlimited execution.
  const input = decision.updatedInput ?? { mode: 'reset', additionalTurns: options.segmentTurns };
  if (typeof input !== 'object' || input === null) throw new Error('Invalid turn limit decision.');
  const choice = input as Record<string, unknown>;
  if (choice.mode === 'unlimited') return { mode: 'unlimited' };
  if (
    choice.mode !== 'reset' ||
    typeof choice.additionalTurns !== 'number' ||
    !Number.isSafeInteger(choice.additionalTurns) ||
    choice.additionalTurns < 1 ||
    !Number.isSafeInteger(options.completedTurns + choice.additionalTurns)
  ) {
    throw new Error('Additional turns must be a positive safe integer.');
  }
  return { mode: 'reset', additionalTurns: choice.additionalTurns };
}
