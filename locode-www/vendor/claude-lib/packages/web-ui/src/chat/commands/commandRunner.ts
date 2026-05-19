import type {
  AgentStreamEvent,
  DirEntry,
  RuntimeAttachment,
  SkillDefinitionView,
  WorkspaceAdapter,
} from '@local/claude-code-agent-runtime/browser'
import { i18n } from '@shenbi/i18n'
import type { ModelOptions, ModelSelection } from '../modelOptions.js'
import { normalizeSelection, providerModels } from '../modelOptions.js'
import type { RuntimeEventRecord, TimelineItem } from '../types.js'
import { commandTitle } from '../i18n.js'
import type { CommandRunResult, CommandRuntimeSnapshot, LatestContextUsage, ParsedWebCommand } from './commandTypes.js'
import { commandInput } from './commandRegistry.js'
import { formatCommandHelp } from './commandSearch.js'

export interface CommandRunnerActions {
  addUserMessage(text: string, attachments?: RuntimeAttachment[]): void
  addLocalSystemMessage(title: string, detail?: string): void
  addLocalContextUsage(usage: LatestContextUsage): void
  addRuntimeEvent(event: AgentStreamEvent): void
  clearConversation(): void | Promise<void>
  applyModelSelection(selection: ModelSelection): void
  openModelSelector(): void
  openFile(path: string): Promise<void>
}

export interface CommandRunnerHost {
  session: {
    compact(options: { reason: 'manual' | 'auto' }): Promise<AgentStreamEvent>
  }
  runtime: {
    listSkills(cwd?: string): Promise<SkillDefinitionView[]>
  }
  workspace: Pick<WorkspaceAdapter, 'cwd'>
}

export interface CommandRunnerContext extends CommandRuntimeSnapshot {
  host?: CommandRunnerHost
  modelOptions: ModelOptions
  workspaceFiles: DirEntry[]
  actions: CommandRunnerActions
  confirm(message: string): boolean
}

export async function runWebCommand(
  parsed: ParsedWebCommand,
  context: CommandRunnerContext,
): Promise<CommandRunResult> {
  if (parsed.type === 'message') return { type: 'prompt', input: '' }
  if (parsed.type === 'unknown') {
    context.actions.addLocalSystemMessage(
      tAgent('commands.messages.unknownTitle'),
      tAgent('commands.messages.unknownDetail', { command: `/${parsed.command}` }),
    )
    return { type: 'handled' }
  }

  const { definition, args } = parsed
  if (definition.runPolicy === 'idle' && context.running) {
    context.actions.addLocalSystemMessage(
      commandTitle(definition, tAgent),
      tAgent('commands.messages.unavailableDetail', { command: commandInput(definition) }),
    )
    return { type: 'handled' }
  }

  switch (definition.kind) {
    case 'runtime':
      return { type: 'runtime', input: commandInput(definition, args) }
    case 'prompt':
    case 'custom':
      return { type: 'prompt', input: commandInput(definition, args) }
    case 'modal':
      context.actions.addLocalSystemMessage(
        commandTitle(definition, tAgent),
        tAgent('commands.messages.panelNotWired', { command: commandInput(definition) }),
      )
      return { type: 'handled' }
    case 'workspace':
    case 'local':
      return await runLocalCommand(definition.name, args, context) ?? { type: 'handled' }
    default:
      return assertNever(definition.kind)
  }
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
        warnAt: item.warnAt,
        compactAt: item.compactAt,
        blockAt: item.blockAt,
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
        warnAt: event.warnAt,
        compactAt: event.compactAt,
        blockAt: event.blockAt,
        mode: event.mode,
      }
    }
  }
  return undefined
}

export function formatContextUsage(usage: LatestContextUsage | undefined): string {
  if (!usage) return 'No context usage has been measured yet. Send a message first, then run /context again.'
  const max = usage.maxInputTokens ? ` / ${usage.maxInputTokens.toLocaleString()}` : ''
  const remaining = usage.maxInputTokens !== undefined
    ? Math.max(0, usage.maxInputTokens - usage.inputTokensEstimate)
    : undefined
  return [
    `Status: ${usage.status}`,
    `Input tokens: ${usage.inputTokensEstimate.toLocaleString()}${max}`,
    usage.compactAt !== undefined ? `Auto-compact at: ${usage.compactAt.toLocaleString()}` : undefined,
    remaining !== undefined ? `Remaining input tokens: ${remaining.toLocaleString()}` : undefined,
    `Messages: ${usage.messageCount}`,
    `Mode: ${usage.mode}`,
  ].filter(Boolean).join('\n')
}

export function formatStatus(snapshot: CommandRuntimeSnapshot): string {
  const context = snapshot.latestContextUsage
    ? `${snapshot.latestContextUsage.inputTokensEstimate.toLocaleString()}${snapshot.latestContextUsage.maxInputTokens ? ` / ${snapshot.latestContextUsage.maxInputTokens.toLocaleString()}` : ''} tokens (${snapshot.latestContextUsage.status})`
    : 'not measured yet'
  return [
    `Session: ${snapshot.sessionId ?? snapshot.hostStatus}`,
    `Agent: ${snapshot.running ? 'running' : 'idle'}`,
    `Model: ${snapshot.provider}/${snapshot.model}`,
    `Workspace files: ${snapshot.workspaceFileCount}`,
    `Attachments in composer: ${snapshot.attachmentCount}`,
    `Selected file: ${snapshot.selectedFile ?? 'none'}${snapshot.editorDirty ? ' (unsaved)' : ''}`,
    `Context: ${context}`,
    `Raw events: ${snapshot.rawEvents.length}`,
  ].join('\n')
}

async function runLocalCommand(
  name: string,
  args: string,
  context: CommandRunnerContext,
): Promise<CommandRunResult | void> {
  switch (name) {
    case 'help':
      context.actions.addLocalSystemMessage(
        tAgent('commands.messages.helpTitle'),
        formatCommandHelp(tAgent),
      )
      return
    case 'status':
      context.actions.addLocalSystemMessage('Session status', formatStatus(context))
      return
    case 'context':
      if (!context.latestContextUsage) {
        context.actions.addLocalSystemMessage('Context usage', formatContextUsage(undefined))
        return
      }
      context.actions.addLocalContextUsage(context.latestContextUsage)
      if (args.trim() && args.trim() !== 'all') {
        context.actions.addLocalSystemMessage('Context command', `Unknown /context argument: ${args.trim()}`)
      }
      return
    case 'compact':
      await runCompactCommand(args, context)
      return
    case 'clear':
      await runClearCommand(args, context)
      return
    case 'model':
      runModelCommand(args, context)
      return
    case 'files':
      runFilesCommand(args, context)
      return
    case 'diff':
      runDiffCommand(context)
      return
    case 'skills':
      return await runSkillsCommand(args, context)
    default:
      context.actions.addLocalSystemMessage('Command not implemented', `/${name} is registered but has no Web runner yet.`)
  }
}

async function runSkillsCommand(
  args: string,
  context: CommandRunnerContext,
): Promise<CommandRunResult | void> {
  if (!context.host) {
    context.actions.addLocalSystemMessage('Skills unavailable', 'Runtime is not ready yet.')
    return
  }
  const skills = await context.host.runtime.listSkills(context.host.workspace.cwd())
  const trimmed = args.trim()
  if (!trimmed) {
    context.actions.addLocalSystemMessage(
      'Skills',
      skills.length
        ? skills.map(skill => {
          const invocable = skill.userInvocable === false ? 'model-only' : 'slash'
          const when = skill.whenToUse ? ` | ${skill.whenToUse}` : ''
          return `/${skill.name} [${invocable}] - ${skill.description}${when}`
        }).join('\n')
        : 'No skills are configured.',
    )
    return
  }
  const [name, ...rest] = trimmed.split(/\s+/)
  const skill = skills.find(candidate => candidate.name === name)
  if (!skill) {
    context.actions.addLocalSystemMessage('Skill not found', `/${name ?? ''} is not configured in this workspace.`)
    return
  }
  if (skill.userInvocable === false) {
    context.actions.addLocalSystemMessage('Skill not invocable', `/${skill.name} is model-only and cannot be invoked directly.`)
    return
  }
  const skillArgs = rest.join(' ').trim()
  return {
    type: 'prompt',
    input: skillArgs
      ? `Invoke the /${skill.name} skill with these arguments: ${skillArgs}`
      : `Invoke the /${skill.name} skill.`,
  }
}

async function runCompactCommand(args: string, context: CommandRunnerContext): Promise<void> {
  if (!context.host) {
    context.actions.addLocalSystemMessage('Compact unavailable', 'Runtime is not ready yet.')
    return
  }
  const commandText = args.trim() ? `/compact ${args.trim()}` : '/compact'
  context.actions.addUserMessage(commandText)
  if (args.trim()) {
    context.actions.addLocalSystemMessage(
      'Compact instructions',
      `Instructions were captured in the command record, but the current runtime compact API does not accept custom instructions yet: ${args.trim()}`,
    )
  }
  try {
    const event = await context.host.session.compact({ reason: 'manual' })
    context.actions.addRuntimeEvent(event)
  } catch (error) {
    context.actions.addLocalSystemMessage(
      'Compact failed',
      error instanceof Error ? error.message : String(error),
    )
  }
}

async function runClearCommand(args: string, context: CommandRunnerContext): Promise<void> {
  const label = args.trim()
  const message = label
    ? `Clear the visible conversation and label the previous context "${label}"?`
    : 'Clear the visible conversation? Persisted IndexedDB session data will remain available.'
  if (!context.confirm(message)) return
  await context.actions.clearConversation()
  context.actions.addLocalSystemMessage(
    'Conversation cleared',
    label ? `Previous context label: ${label}` : 'Timeline and raw debug events were cleared for this Web view.',
  )
}

function runModelCommand(args: string, context: CommandRunnerContext): void {
  const raw = args.trim()
  if (!raw) {
    const models = providerModels(context.modelOptions, context.provider)
    context.actions.openModelSelector()
    context.actions.addLocalSystemMessage(
      'Model selection',
      [
        `Current: ${context.provider}/${context.model}`,
        models.length ? `Available for ${context.provider}: ${models.join(', ')}` : 'No enumerated models for this provider.',
        'Use /model provider/model, /model provider model, or the selector in the chat header.',
      ].join('\n'),
    )
    return
  }
  const parsed = parseModelArgument(raw, context.provider)
  const next = normalizeSelection(parsed, context.modelOptions)
  context.actions.applyModelSelection(next)
  context.actions.addLocalSystemMessage('Model selection', `Next turns will use ${next.provider}/${next.model}.`)
}

function runFilesCommand(args: string, context: CommandRunnerContext): void {
  const filter = args.trim().toLowerCase()
  const files = context.workspaceFiles
    .filter(entry => !entry.isDirectory)
    .filter(entry => !filter || entry.path.toLowerCase().includes(filter) || entry.name.toLowerCase().includes(filter))
    .slice(0, 30)
  const suffix = context.workspaceFiles.length > files.length ? `\nShowing ${files.length} of ${context.workspaceFiles.length} indexed entries.` : ''
  context.actions.addLocalSystemMessage(
    'Workspace files',
    files.length ? `${files.map(file => file.path).join('\n')}${suffix}` : 'No matching workspace files.',
  )
}

function runDiffCommand(context: CommandRunnerContext): void {
  const recentChanges = context.timelineItems
    .filter(item => item.type === 'file_change')
    .slice(-8)
    .map(item => `${item.mode}: ${item.filePath}`)
  const editorLine = context.selectedFile
    ? `${context.selectedFile}: ${context.editorDirty ? 'unsaved editor changes' : 'saved'}`
    : 'No file selected in the editor.'
  context.actions.addLocalSystemMessage(
    'Workspace diff',
    [editorLine, ...recentChanges].join('\n') || 'No recent file changes.',
  )
}

function parseModelArgument(raw: string, currentProvider: string): Partial<ModelSelection> {
  if (raw.includes('/')) {
    const [provider, ...modelParts] = raw.split('/')
    return { provider, model: modelParts.join('/') }
  }
  if (raw.includes(',')) {
    const [provider, ...modelParts] = raw.split(',')
    return { provider, model: modelParts.join(',') }
  }
  const [first, ...rest] = raw.split(/\s+/)
  if (rest.length > 0) return { provider: first, model: rest.join(' ') }
  return { provider: currentProvider, model: raw }
}

function tAgent(key: string, options?: Record<string, unknown>): string {
  return i18n.t(key, { ns: 'agentChat', ...options })
}

function assertNever(value: never): never {
  throw new Error(`Unhandled command kind: ${value}`)
}
