import type { AgentStreamEvent } from '@local/claude-code-agent-runtime/browser'
import type { RuntimeEventRecord, TimelineItem } from './types.js'

export type LocalSlashCommand = 'context' | 'compact' | 'help'
export type RuntimeSlashCommand = 'plan' | 'exit-plan'

export interface SlashCommandDefinition {
  name: LocalSlashCommand | RuntimeSlashCommand
  command: string
  title: string
  description: string
  kind: 'local' | 'runtime'
  disabledWhenRunning?: boolean
}

export interface SlashCommandMatch {
  query: string
  start: number
  end: number
}

export interface SlashCommandSuggestion extends SlashCommandDefinition {
  disabled: boolean
}

export type SlashCommandParseResult =
  | { type: 'message' }
  | { type: 'local'; command: LocalSlashCommand }
  | { type: 'runtime'; command: RuntimeSlashCommand }
  | { type: 'unknown'; command: string }

export interface LatestContextUsage {
  status: Extract<AgentStreamEvent, { type: 'context_usage' }>['status']
  messageCount: number
  inputTokensEstimate: number
  maxInputTokens?: number
  mode: Extract<AgentStreamEvent, { type: 'context_usage' }>['mode']
}

export const slashCommandDefinitions: SlashCommandDefinition[] = [
  {
    name: 'context',
    command: '/context',
    title: 'Context usage',
    description: 'Show the latest context estimate for this session.',
    kind: 'local',
  },
  {
    name: 'compact',
    command: '/compact',
    title: 'Compact session',
    description: 'Manually compact the current session transcript.',
    kind: 'local',
    disabledWhenRunning: true,
  },
  {
    name: 'help',
    command: '/help',
    title: 'Command help',
    description: 'Show available web chat commands.',
    kind: 'local',
  },
  {
    name: 'plan',
    command: '/plan',
    title: 'Plan mode',
    description: 'Use the runtime plan mode command.',
    kind: 'runtime',
  },
  {
    name: 'exit-plan',
    command: '/exit-plan',
    title: 'Exit plan mode',
    description: 'Use the runtime plan mode exit command.',
    kind: 'runtime',
  },
]

export function parseSlashCommand(text: string): SlashCommandParseResult {
  const trimmed = text.trimStart()
  if (!trimmed.startsWith('/')) return { type: 'message' }
  const token = trimmed.split(/\s+/, 1)[0]
  const command = token.slice(1).toLowerCase()
  const definition = slashCommandDefinitions.find(item => item.name === command || item.command === `/${command}`)
  if (!definition) return { type: 'unknown', command }
  if (definition.kind === 'runtime') return { type: 'runtime', command: definition.name as RuntimeSlashCommand }
  return { type: 'local', command: definition.name as LocalSlashCommand }
}

export function findSlashCommand(text: string, cursor: number): SlashCommandMatch | undefined {
  const before = text.slice(0, cursor)
  const match = /^\s*\/([^\s/]*)$/.exec(before)
  if (!match) return undefined
  const start = before.indexOf('/')
  return { query: match[1], start, end: cursor }
}

export function insertSlashCommand(text: string, match: SlashCommandMatch, command: string): string {
  return `${text.slice(0, match.start)}${command} ${text.slice(match.end)}`
}

export function buildSlashSuggestions(query: string, running: boolean): SlashCommandSuggestion[] {
  const normalized = query.trim().toLowerCase()
  return slashCommandDefinitions
    .filter(definition =>
      !normalized ||
      definition.name.includes(normalized) ||
      definition.command.includes(normalized) ||
      definition.title.toLowerCase().includes(normalized))
    .map(definition => ({
      ...definition,
      disabled: Boolean(definition.disabledWhenRunning && running),
    }))
}

export function getLatestContextUsage(
  timelineItems: TimelineItem[],
  rawEvents: RuntimeEventRecord[],
): LatestContextUsage | undefined {
  for (let index = timelineItems.length - 1; index >= 0; index -= 1) {
    const item = timelineItems[index]
    if (item.type === 'context') {
      return {
        status: item.status,
        messageCount: item.messageCount,
        inputTokensEstimate: item.inputTokensEstimate,
        maxInputTokens: item.maxInputTokens,
        mode: item.mode,
      }
    }
  }
  for (let index = rawEvents.length - 1; index >= 0; index -= 1) {
    const event = rawEvents[index].event
    if (event.type === 'context_usage') {
      return {
        status: event.status,
        messageCount: event.messageCount,
        inputTokensEstimate: event.inputTokensEstimate,
        maxInputTokens: event.maxInputTokens,
        mode: event.mode,
      }
    }
  }
  return undefined
}

export function formatContextUsage(usage: LatestContextUsage | undefined): string {
  if (!usage) return 'No context usage has been measured yet. Send a message first, then run /context again.'
  const max = usage.maxInputTokens ? ` / ${usage.maxInputTokens.toLocaleString()}` : ''
  return [
    `Status: ${usage.status}`,
    `Input tokens: ${usage.inputTokensEstimate.toLocaleString()}${max}`,
    `Messages: ${usage.messageCount}`,
    `Mode: ${usage.mode}`,
  ].join('\n')
}

export function formatSlashHelp(): string {
  return slashCommandDefinitions
    .map(definition => `${definition.command} - ${definition.description}`)
    .join('\n')
}
