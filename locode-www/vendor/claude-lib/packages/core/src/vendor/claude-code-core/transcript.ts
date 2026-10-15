import type { AgentStreamEvent, RuntimeMessage } from '../../protocol/events.js';
import type { RuntimeContainer } from '../../runtime/RuntimeContainer.js';
import type { CompactSessionOptions } from '../../runtime/types.js';
import { createMessageId } from './queryHelpers.js';
import type { AgentTraceContext } from '../../protocol/trace.js';
import { isRawToolInput } from '../../tools/toolInputAdmission.js';
import { analyzeContextUsage } from '../../runtime/contextBudget.js';
import { projectModelRecoveryMessages } from '../../runtime/modelRecoveryProjection.js';
import {
  clipCompactText,
  COMPACT_FILE_REFERENCE_POLICY,
} from '../../runtime/compactFileReferences.js';

const COMPACT_SUMMARY_INPUT_MAX_CHARS = 80_000;

export interface CompactMeasurement {
  measureInputTokens(messages: RuntimeMessage[]): Promise<number>;
}

export function cloneRuntimeMessages(messages: RuntimeMessage[]): RuntimeMessage[] {
  return messages.map((message) => ({
    ...message,
    contentBlocks: message.contentBlocks?.map((block) => ({ ...block })),
    toolCalls: message.toolCalls?.map((call) => ({ ...call })),
    metadata: message.metadata ? { ...message.metadata } : undefined,
  }));
}

export async function persistTranscript(input: {
  container: RuntimeContainer;
  agentId?: string;
  messages: RuntimeMessage[];
}): Promise<void> {
  if (input.agentId) return;
  const storage = input.container.adapters.storage;
  if (!storage) return;
  const messages = cloneRuntimeMessages(input.messages);
  const metadata = {
    cwd: input.container.currentDirectory,
    model: input.container.model,
    ...(input.container.metadata ?? {}),
  };
  if (storage.writeTranscript) {
    await storage.writeTranscript(input.container.sessionId, messages, metadata);
    return;
  }
  await storage.appendTranscript(input.container.sessionId, messages);
}

export async function compactMessages(input: {
  container: RuntimeContainer;
  messages: RuntimeMessage[];
  options: CompactSessionOptions;
  trace?: AgentTraceContext;
  measurement?: CompactMeasurement;
  activeToolInputRecoveryGroupId?: string;
  protectedMessageIds?: ReadonlySet<string>;
}): Promise<AgentStreamEvent> {
  const keepLastMessages = Math.max(2, input.options.keepLastMessages ?? 12);
  const summaryMaxChars = Math.max(1000, input.options.summaryMaxChars ?? 8000);
  const before = input.messages.length;
  const reason = input.options.reason ?? 'manual';
  const measure =
    input.measurement?.measureInputTokens ??
    (async (messages: RuntimeMessage[]) =>
      (
        await analyzeContextUsage({
          adapter: input.container.adapters.model,
          request: {
            sessionId: input.container.sessionId,
            model: input.container.model,
            system: '',
            messages,
            tools: [],
          },
        })
      ).inputTokensEstimate);
  const inputTokensBefore = await measure(input.messages);
  const configuredTarget =
    input.container.context?.maxInputTokens === undefined
      ? undefined
      : Math.floor(input.container.context.maxInputTokens * 0.6);
  const targetInputTokens =
    input.options.targetInputTokens ??
    (configuredTarget !== undefined && inputTokensBefore > configuredTarget
      ? configuredTarget
      : undefined);
  const boundary = (metadata: Record<string, unknown>): AgentStreamEvent => ({
    type: 'compact_boundary',
    metadata: {
      reason,
      compacted: false,
      outcome: 'skipped',
      messageCountBefore: before,
      messageCountAfter: input.messages.length,
      inputTokensBefore,
      inputTokensAfter: inputTokensBefore,
      targetInputTokens,
      ...metadata,
    },
  });
  const agents = input.container.agents.map((agent) => agent.name);
  const skills = input.container.skills.filter((skill) => !skill.hidden).map((skill) => skill.name);
  const groups = compactMessageGroups(
    input.messages,
    input.activeToolInputRecoveryGroupId,
    input.protectedMessageIds,
  );
  const selected = new Set<RuntimeMessage>();
  let summarized: RuntimeMessage[] = [];
  let retained = [...input.messages];
  let localSummary = '';
  for (const group of groups) {
    if (group.protected) continue;
    // The message count preference is only a manual default. Budget recovery
    // may summarize recent, completed groups even in a very short conversation.
    if (targetInputTokens === undefined && group.end > before - keepLastMessages) break;
    for (const message of group.messages) selected.add(message);
    summarized = input.messages.filter((message) => selected.has(message));
    retained = input.messages.filter((message) => !selected.has(message));
    localSummary = buildLocalCompactSummary({
      messages: projectModelRecoveryMessages(summarized),
      reason,
      summaryMaxChars,
      agents,
      skills,
    });
    if (targetInputTokens !== undefined) {
      const candidateTokens = await measure([
        compactSummaryMessage(localSummary, reason, summarized.length, 'local'),
        ...retained,
      ]);
      if (candidateTokens <= targetInputTokens) break;
    }
  }
  if (summarized.length === 0) return boundary({ statusReason: 'no_eligible_history' });

  let { summary, source, fallbackReason } = await buildCompactSummary({
    container: input.container,
    messages: projectModelRecoveryMessages(summarized),
    reason,
    summaryMaxChars,
    localSummary,
    mode: input.options.summaryMode ?? 'model-first',
    agents,
    skills,
    trace: input.trace,
  });
  let summaryMessage = compactSummaryMessage(summary, reason, summarized.length, source);
  let inputTokensAfter = await measure([summaryMessage, ...retained]);
  if (
    source === 'model' &&
    (inputTokensAfter >= inputTokensBefore ||
      (targetInputTokens !== undefined && inputTokensAfter > targetInputTokens))
  ) {
    const localMessage = compactSummaryMessage(localSummary, reason, summarized.length, 'local');
    const localTokens = await measure([localMessage, ...retained]);
    if (localTokens < inputTokensAfter && localTokens < inputTokensBefore) {
      summaryMessage = localMessage;
      inputTokensAfter = localTokens;
      source = 'local';
      fallbackReason = 'summary_over_budget';
    }
  }
  if (inputTokensAfter >= inputTokensBefore) {
    return boundary({
      outcome: fallbackReason ? 'failed' : 'skipped',
      statusReason: fallbackReason ?? 'no_token_reduction',
      summarySource: source,
      summaryFallbackReason: fallbackReason,
    });
  }
  input.messages.splice(0, input.messages.length, summaryMessage, ...retained);
  return boundary({
    compacted: true,
    outcome: 'compacted',
    inputTokensAfter,
    summarizedMessages: summarized.length,
    retainedMessages: retained.length,
    summarySource: source,
    summaryFallbackReason: fallbackReason,
    ...(targetInputTokens !== undefined && inputTokensAfter > targetInputTokens
      ? { statusReason: 'target_not_reached' }
      : {}),
  });
}

function compactSummaryMessage(
  summary: string,
  reason: 'auto' | 'manual',
  count: number,
  source: 'model' | 'local',
): RuntimeMessage {
  return {
    id: createMessageId('compact'),
    role: 'user',
    content: summary,
    metadata: {
      runtime: 'compact_summary',
      reason,
      summarizedMessages: count,
      summarySource: source,
    },
  };
}

function compactMessageGroups(
  messages: RuntimeMessage[],
  activeToolInputRecoveryGroupId?: string,
  protectedMessageIds?: ReadonlySet<string>,
): Array<{ messages: RuntimeMessage[]; end: number; protected: boolean }> {
  let currentUser = -1;
  const activeSkills = new Map<string, RuntimeMessage>();
  for (let index = messages.length - 1; index >= 0; index -= 1) {
    const message = messages[index]!;
    if (currentUser < 0 && message.role === 'user' && !message.metadata?.runtime) {
      currentUser = index;
    }
    const skill = message.metadata?.skill;
    if (
      message.role === 'user' &&
      message.metadata?.runtime === 'skill' &&
      typeof skill === 'string' &&
      skill &&
      !activeSkills.has(skill)
    ) {
      activeSkills.set(skill, message);
    }
  }
  // Loaded instructions remain applicable after compaction. Retain the latest
  // invocation per skill verbatim rather than relying on a lossy history summary.
  const retainedSkills = new Set(activeSkills.values());
  const groups: Array<{ messages: RuntimeMessage[]; end: number; protected: boolean }> = [];
  for (let start = 0; start < messages.length; ) {
    const first = messages[start]!;
    let end = start + 1;
    let incomplete = first.role === 'tool';
    if (first.role === 'assistant' && first.toolCalls?.length) {
      const pending = new Set(first.toolCalls.map((call) => call.id));
      // A protocol group contains only this assistant's contiguous receipts.
      // An interrupted historical call must retain its own partial group, not
      // absorb later user turns and otherwise complete tool exchanges forever.
      while (end < messages.length && pending.size > 0) {
        const next = messages[end]!;
        if (next.role !== 'tool' || !next.toolCallId || !pending.has(next.toolCallId)) break;
        pending.delete(next.toolCallId);
        end += 1;
      }
      incomplete = pending.size > 0;
    }
    groups.push({
      messages: messages.slice(start, end),
      end,
      protected:
        incomplete ||
        (currentUser >= start && currentUser < end) ||
        messages
          .slice(start, end)
          .some(
            (message) =>
              retainedSkills.has(message) ||
              protectedMessageIds?.has(message.id) ||
              (activeToolInputRecoveryGroupId !== undefined &&
                message.metadata?.runtime === 'tool_input_recovery' &&
                message.metadata.recoveryGroupId === activeToolInputRecoveryGroupId),
          ),
    });
    start = end;
  }
  return groups;
}

async function buildCompactSummary(input: {
  container: RuntimeContainer;
  messages: RuntimeMessage[];
  reason: 'manual' | 'auto';
  summaryMaxChars: number;
  localSummary: string;
  mode: NonNullable<CompactSessionOptions['summaryMode']>;
  agents: string[];
  skills: string[];
  trace?: AgentTraceContext;
}): Promise<{ summary: string; source: 'model' | 'local'; fallbackReason?: string }> {
  let fallbackReason: string | undefined;
  if (input.mode !== 'local') {
    try {
      const modelSummary = await buildModelCompactSummary(input);
      if (modelSummary) return { summary: modelSummary, source: 'model' };
      fallbackReason = 'empty_summary';
    } catch {
      // Compaction is a recovery path; fall back to deterministic local summary.
      fallbackReason = 'summary_failed';
    }
  }
  return { summary: input.localSummary, source: 'local', fallbackReason };
}

async function buildModelCompactSummary(input: {
  container: RuntimeContainer;
  messages: RuntimeMessage[];
  reason: 'manual' | 'auto';
  summaryMaxChars: number;
  agents: string[];
  skills: string[];
  trace?: AgentTraceContext;
}): Promise<string | undefined> {
  let text = '';
  let stopped = false;
  for await (const event of input.container.adapters.model.stream({
    model: input.container.model,
    system: [
      'You summarize earlier conversation history for an agent session.',
      'Preserve user intent, decisions, constraints, completed work, tool outcomes, and open tasks.',
      COMPACT_FILE_REFERENCE_POLICY,
      'Be concise but specific enough that the next assistant can continue without the original messages.',
      'Return only the summary.',
    ].join(' '),
    messages: [
      {
        id: 'compact_summary_request',
        role: 'user',
        content: [
          `Summarize the compacted portion of this session. reason=${input.reason}; messages=${input.messages.length}.`,
          `Available agents at compaction time: ${input.agents.join(', ') || 'none'}.`,
          `Available skills at compaction time: ${input.skills.join(', ') || 'none'}.`,
          '',
          'Transcript:',
          formatMessagesForModelSummary(input.messages),
        ].join('\n'),
      },
    ],
    tools: [],
    thinking: { mode: 'none', enabled: false, type: 'disabled' },
    signal: input.container.abortController.signal,
    metadata: {
      ...(input.container.metadata ?? {}),
      querySource: 'compact_summary',
      compactReason: input.reason,
    },
    trace: input.trace
      ? {
          ...input.trace,
          modelRequestId: `compact_${input.trace.modelRequestId ?? input.trace.turnId ?? input.trace.runId}`,
          spanId: createMessageId('span'),
          parentSpanId: input.trace.spanId,
        }
      : undefined,
  })) {
    if (event.type === 'text_delta') text += event.text;
    if (event.type === 'message_stop') stopped = true;
    if (event.type === 'error') throw event.error;
  }
  if (!stopped) throw new Error('Compaction summary stream did not finish.');
  const trimmed = text.trim();
  if (!trimmed) return undefined;
  return truncateSummary(
    [
      `[Conversation compacted: reason=${input.reason}, summarizedMessages=${input.messages.length}]`,
      '',
      'The earlier conversation has been summarized to keep future model requests within context budget.',
      'Preserve the user intent, completed decisions, tool outcomes, and constraints below.',
      '',
      'AI-generated summary:',
      trimmed,
    ].join('\n'),
    input.summaryMaxChars,
  );
}

function formatMessagesForModelSummary(messages: RuntimeMessage[]): string {
  const lines: string[] = [];
  const ignoredToolCallIds = rawToolCallIds(messages);
  for (const message of messages) {
    if (
      message.role === 'tool' &&
      message.toolCallId &&
      ignoredToolCallIds.has(message.toolCallId)
    ) {
      continue;
    }
    const label = message.role === 'tool' && message.name ? `tool:${message.name}` : message.role;
    const content = message.content.trim();
    if (!content) continue;
    lines.push(`<${label} id="${message.id}">`);
    lines.push(content);
    lines.push(`</${label}>`);
  }
  const text = lines.join('\n');
  if (text.length <= COMPACT_SUMMARY_INPUT_MAX_CHARS) return text;
  return `${clipCompactText(text, COMPACT_SUMMARY_INPUT_MAX_CHARS)}\n\n[Transcript truncated for summary input.]`;
}

function buildLocalCompactSummary(input: {
  messages: RuntimeMessage[];
  reason: 'manual' | 'auto';
  summaryMaxChars: number;
  agents: string[];
  skills: string[];
}): string {
  const lines = [
    `[Conversation compacted: reason=${input.reason}, summarizedMessages=${input.messages.length}]`,
    '',
    'The earlier conversation has been summarized to keep future model requests within context budget.',
    'Preserve the user intent, completed decisions, tool outcomes, and constraints below.',
    '',
    `Available agents at compaction time: ${input.agents.join(', ') || 'none'}`,
    `Available skills at compaction time: ${input.skills.join(', ') || 'none'}`,
    '',
    'Summary of compacted messages:',
  ];
  const ignoredToolCallIds = rawToolCallIds(input.messages);
  for (const message of input.messages) {
    if (
      message.role === 'tool' &&
      message.toolCallId &&
      ignoredToolCallIds.has(message.toolCallId)
    ) {
      continue;
    }
    const prefix = message.role === 'tool' && message.name ? `tool:${message.name}` : message.role;
    const content = message.content.trim();
    if (!content) continue;
    const excerpt = clipCompactText(content, 700);
    if (excerpt) lines.push(`- ${prefix}: ${excerpt}`);
  }
  const summary = lines.join('\n');
  return truncateSummary(summary, input.summaryMaxChars);
}

function rawToolCallIds(messages: RuntimeMessage[]): Set<string> {
  const ids = new Set<string>();
  for (const message of messages) {
    if (message.role !== 'assistant') continue;
    for (const call of message.toolCalls ?? []) {
      if (call.id && isRawToolInput(call.input)) ids.add(call.id);
    }
  }
  return ids;
}

function truncateSummary(summary: string, maxChars: number): string {
  return summary.length <= maxChars
    ? summary
    : `${clipCompactText(summary, maxChars)}\n\n[Compact summary truncated to ${maxChars} chars.]`;
}
