import type { CommandMatch, CommandSuggestion, ParsedWebCommand, WebCommandDefinition } from './commandTypes.js'
import { commandCategoryOrder, commandInput, findCommandDefinition, webCommandRegistry } from './commandRegistry.js'
import type { AgentChatTranslator } from '../i18n.js'
import { commandArgumentHint, commandDescription } from '../i18n.js'

const WORD_SEPARATORS = /[:_-]/g

export function parseWebCommand(text: string): ParsedWebCommand {
  const trimmed = text.trimStart()
  if (!trimmed.startsWith('/')) return { type: 'message' }
  const token = trimmed.split(/\s+/, 1)[0]
  const command = token.slice(1).toLowerCase()
  const args = trimmed.slice(token.length).trimStart()
  const definition = findCommandDefinition(command)
  if (!definition) return { type: 'unknown', command, args }
  return { type: 'known', definition, command, args }
}

export function findCommandMatch(text: string, cursor: number): CommandMatch | undefined {
  const before = text.slice(0, cursor)
  const match = /^\s*\/([a-zA-Z0-9:_-]*)$/.exec(before)
  if (!match) return undefined
  const start = before.indexOf('/')
  return { query: match[1] ?? '', start, end: cursor }
}

export function insertCommand(text: string, match: CommandMatch, command: string): string {
  return `${text.slice(0, match.start)}${command} ${text.slice(match.end)}`
}

export function applyCommandSuggestionText(
  text: string,
  match: CommandMatch,
  suggestion: CommandSuggestion,
): string {
  return insertCommand(text, match, suggestion.command)
}

export function buildCommandSuggestions(query: string, running: boolean): CommandSuggestion[] {
  const normalized = normalizeQuery(query)
  const scored = webCommandRegistry
    .map(definition => scoreCommand(definition, normalized))
    .filter((item): item is ScoredCommand => Boolean(item))
    .sort(compareScoredCommands)

  return scored.map(({ definition, matchedAlias }) => {
    const disabledReason = disabledReasonForCommand(definition, running)
    return {
      id: `${definition.source}:${definition.name}`,
      command: `/${definition.name}`,
      definition,
      matchedAlias,
      disabled: Boolean(disabledReason),
      disabledReason,
    }
  })
}

export function getCommandArgumentHint(text: string): string | undefined {
  const parsed = parseWebCommand(text)
  if (parsed.type !== 'known') return undefined
  if (!text.trimStart().includes(' ')) return parsed.definition.argumentHint
  return parsed.definition.argumentHint
    ? `/${parsed.definition.name} ${parsed.definition.argumentHint}`
    : undefined
}

export function getBestCommandCompletion(query: string, running: boolean): CommandSuggestion | undefined {
  const normalized = normalizeQuery(query)
  if (!normalized) return undefined
  return buildCommandSuggestions(query, running).find(suggestion =>
    !suggestion.disabled &&
    suggestion.definition.name.toLowerCase().startsWith(normalized))
}

export function formatCommandHelp(t?: AgentChatTranslator): string {
  const lines: string[] = []
  for (const category of commandCategoryOrder) {
    const commands = webCommandRegistry
      .filter(command => command.category === category)
      .sort((a, b) => a.name.localeCompare(b.name))
    if (commands.length === 0) continue
    lines.push(`[${category}]`)
    for (const command of commands) {
      const aliases = command.aliases.length ? ` (${command.aliases.map(alias => `/${alias}`).join(', ')})` : ''
      const translatedHint = t ? commandArgumentHint(command, t) : command.argumentHint
      const hint = translatedHint ? ` ${translatedHint}` : ''
      const description = t ? commandDescription(command, t) : command.description
      lines.push(`/${command.name}${hint}${aliases} - ${description}`)
    }
  }
  return lines.join('\n')
}

export { commandInput }

interface ScoredCommand {
  definition: WebCommandDefinition
  rank: number
  categoryIndex: number
  matchedAlias?: string
}

function scoreCommand(definition: WebCommandDefinition, query: string): ScoredCommand | undefined {
  const name = definition.name.toLowerCase()
  const aliases = definition.aliases.map(alias => alias.toLowerCase())
  const categoryIndex = commandCategoryOrder.indexOf(definition.category)

  if (!query) return { definition, rank: 50, categoryIndex }
  if (name === query) return { definition, rank: 0, categoryIndex }
  const exactAlias = aliases.find(alias => alias === query)
  if (exactAlias) return { definition, rank: 1, categoryIndex, matchedAlias: exactAlias }
  if (name.startsWith(query)) return { definition, rank: 10 + name.length / 100, categoryIndex }
  const prefixAlias = aliases.find(alias => alias.startsWith(query))
  if (prefixAlias) return { definition, rank: 12 + prefixAlias.length / 100, categoryIndex, matchedAlias: prefixAlias }
  if (splitCommandParts(name).some(part => part.startsWith(query))) {
    return { definition, rank: 20 + name.length / 100, categoryIndex }
  }
  const haystack = `${definition.title} ${definition.description}`.toLowerCase()
  if (haystack.includes(query)) return { definition, rank: 40 + haystack.indexOf(query) / 100, categoryIndex }
  return undefined
}

function compareScoredCommands(a: ScoredCommand, b: ScoredCommand): number {
  if (a.rank !== b.rank) return a.rank - b.rank
  if (a.categoryIndex !== b.categoryIndex) return a.categoryIndex - b.categoryIndex
  return a.definition.name.localeCompare(b.definition.name)
}

function disabledReasonForCommand(definition: WebCommandDefinition, running: boolean): string | undefined {
  if (definition.runPolicy === 'idle' && running) return 'Unavailable while the agent is running'
  return undefined
}

function normalizeQuery(query: string): string {
  return query.trim().toLowerCase().replace(/^\//, '')
}

function splitCommandParts(name: string): string[] {
  return name.split(WORD_SEPARATORS).filter(Boolean)
}
