import type { AgentStreamEvent, RuntimeMessage } from '../../protocol/events.js'
import type { RuntimeContainer } from '../../runtime/RuntimeContainer.js'
import type { CompactSessionOptions } from '../../runtime/types.js'
import { createMessageId } from './queryHelpers.js'

export function cloneRuntimeMessages(messages: RuntimeMessage[]): RuntimeMessage[] {
  return messages.map(message => ({
    ...message,
    contentBlocks: message.contentBlocks?.map(block => ({ ...block })),
    toolCalls: message.toolCalls?.map(call => ({ ...call })),
    metadata: message.metadata ? { ...message.metadata } : undefined,
  }))
}

export async function persistTranscript(input: {
  container: RuntimeContainer
  agentId?: string
  messages: RuntimeMessage[]
}): Promise<void> {
  if (input.agentId) return
  const storage = input.container.adapters.storage
  if (!storage) return
  const messages = cloneRuntimeMessages(input.messages)
  const metadata = {
    cwd: input.container.currentDirectory,
    model: input.container.model,
    ...(input.container.metadata ?? {}),
  }
  if (storage.writeTranscript) {
    await storage.writeTranscript(input.container.sessionId, messages, metadata)
    return
  }
  await storage.appendTranscript(input.container.sessionId, messages)
}

export function compactMessages(input: {
  container: RuntimeContainer
  messages: RuntimeMessage[]
  options: CompactSessionOptions
}): AgentStreamEvent {
  const keepLastMessages = Math.max(2, input.options.keepLastMessages ?? 12)
  const summaryMaxChars = Math.max(1000, input.options.summaryMaxChars ?? 8000)
  if (input.messages.length <= keepLastMessages) {
    return {
      type: 'compact_boundary',
      metadata: {
        reason: input.options.reason ?? 'manual',
        compacted: false,
        messageCountBefore: input.messages.length,
        messageCountAfter: input.messages.length,
      },
    }
  }

  const before = input.messages.length
  const retained = input.messages.slice(-keepLastMessages)
  const summarized = input.messages.slice(0, -keepLastMessages)
  while (
    retained.length > 0 &&
    retained[0]?.role === 'tool' &&
    summarized.length > 0
  ) {
    retained.unshift(summarized.pop() as RuntimeMessage)
  }
  const summary = buildCompactSummary({
    messages: summarized,
    reason: input.options.reason ?? 'manual',
    summaryMaxChars,
    agents: input.container.agents.map(agent => agent.name),
    skills: input.container.skills.filter(skill => !skill.hidden).map(skill => skill.name),
  })
  const summaryMessage: RuntimeMessage = {
    id: createMessageId('compact'),
    role: 'user',
    content: summary,
    metadata: {
      runtime: 'compact_summary',
      reason: input.options.reason ?? 'manual',
      summarizedMessages: summarized.length,
    },
  }
  input.messages.splice(0, input.messages.length, summaryMessage, ...retained)
  return {
    type: 'compact_boundary',
    metadata: {
      reason: input.options.reason ?? 'manual',
      compacted: true,
      messageCountBefore: before,
      messageCountAfter: input.messages.length,
      summarizedMessages: summarized.length,
      retainedMessages: retained.length,
    },
  }
}

function buildCompactSummary(input: {
  messages: RuntimeMessage[]
  reason: 'manual' | 'auto'
  summaryMaxChars: number
  agents: string[]
  skills: string[]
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
  ]
  for (const message of input.messages) {
    const prefix = message.role === 'tool' && message.name ? `tool:${message.name}` : message.role
    const content = message.content.replace(/\s+/g, ' ').trim()
    if (!content) continue
    lines.push(`- ${prefix}: ${content.slice(0, 700)}`)
  }
  const summary = lines.join('\n')
  return summary.length <= input.summaryMaxChars
    ? summary
    : `${summary.slice(0, input.summaryMaxChars)}\n\n[Compact summary truncated to ${input.summaryMaxChars} chars.]`
}
