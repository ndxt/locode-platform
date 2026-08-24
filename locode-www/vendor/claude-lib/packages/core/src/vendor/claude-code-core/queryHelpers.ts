import type { AgentDefinition } from '../../protocol/agents.js';
import type { AgentStreamEvent } from '../../protocol/events.js';
import { randomUUID } from '../../runtime/ids.js';
import type { AgentTraceContext } from '../../protocol/trace.js';
import { isStructuredModelError } from '../../adapters/modelErrors.js';
import type { RunModelTurnOptions } from './modelTurn.js';

export function createMessageId(prefix: string): string {
  return `${prefix}_${randomUUID()}`;
}

export function finalResult(
  sessionId: string,
  text: string,
  isError: boolean,
  stopReason?: string | null,
  usage?: unknown,
  options: { errors?: string[]; durationMs?: number; trace?: AgentTraceContext } = {},
): AgentStreamEvent {
  return {
    type: 'result',
    sessionId,
    text,
    isError,
    stopReason,
    usage,
    durationMs: options.durationMs,
    errors: options.errors,
    traceId: options.trace?.traceId,
    runId: options.trace?.runId,
    modelRequestId: options.trace?.modelRequestId,
  };
}

export function runtimeError(
  message: string,
  agentId?: string,
  error?: unknown,
  trace?: AgentTraceContext,
): AgentStreamEvent {
  return {
    type: 'runtime_error',
    message,
    error,
    agentId,
    code: isStructuredModelError(error) ? error.code : undefined,
    traceId: trace?.traceId,
    runId: trace?.runId,
    modelRequestId: trace?.modelRequestId,
  };
}

export function errorToMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

export function isToolStopReason(stopReason?: string | null): boolean {
  return stopReason === 'tool_calls' || stopReason === 'function_call' || stopReason === 'tool_use';
}

export function isOutputTokenLimitStopReason(stopReason?: string | null): boolean {
  return (
    stopReason === 'length' ||
    stopReason === 'max_tokens' ||
    stopReason === 'max_output_tokens' ||
    stopReason === 'model_context_window_exceeded'
  );
}

export function outputTokenRecoveryMessage(attempt: number, limit: number): string {
  return [
    `Output token limit hit during the previous assistant message. Recovery attempt ${attempt}/${limit}.`,
    'Resume directly with no apology and no recap.',
    'If the user requested workspace changes, stop writing long prose and make smaller tool calls now.',
    'Break remaining work into smaller steps and continue from the exact point where the previous response was cut off.',
  ].join(' ');
}

export function directedToolRecoveryModelOptions(active: boolean): RunModelTurnOptions {
  return active ? { toolChoice: 'required' } : {};
}

export function toolAllowedForAgent(toolName: string, definition?: AgentDefinition): boolean {
  if (!definition) return true;
  if (definition.disallowedTools?.includes(toolName)) return false;
  if (definition.tools && definition.tools.length > 0) return definition.tools.includes(toolName);
  return true;
}

export function defaultAgentPrompt(agentType: string): string {
  return `You are the ${agentType} sub-agent. Complete the delegated task and return a concise result.`;
}

export function assertNeverModelEvent(event: never): never {
  throw new Error(`Unhandled model stream event: ${JSON.stringify(event)}`);
}
