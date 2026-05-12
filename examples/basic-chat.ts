import { createWriteStream, type WriteStream } from 'node:fs'
import { mkdir, readdir, stat } from 'node:fs/promises'
import path from 'node:path'
import process from 'node:process'
import { createInterface } from 'node:readline/promises'
import {
  createClaudeCodeAgentRuntime,
  createFileSystemAgentProvider,
  createFileSystemSkillProvider,
  createLocalStorageAdapter,
  createNodeWorkspaceAdapter,
  createOpenAICompatibleModelAdapter,
  type AgentStreamEvent,
  type ClaudeCodeAgentSession,
  type PermissionAdapter,
  type PermissionDecision,
  type RuntimeAttachment,
  type StorageAdapter,
  type StoredSessionSummary,
  type UserInput,
} from '../src/index.ts'
import { loadExampleProviderConfig } from './providerConfig.ts'

async function main(): Promise<void> {
  let providerConfig
  try {
    providerConfig = await loadExampleProviderConfig()
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error))
    console.error('Example .env.local:')
    console.error('  AI_PROVIDER=centit')
    console.error('  CENTIT_BASE_URL=https://cloud.centit.com/locode/api/llvm')
    console.error('  CENTIT_API_KEY=replace-me')
    console.error('  CENTIT_BLOCK_MODEL=qwq')
    console.error('  pnpm run example:basic -- --cwd C:\\path\\to\\workspace')
    process.exit(1)
  }

  const logger = providerConfig.logFile
    ? await JsonlLogger.create(providerConfig.logFile)
    : undefined

  try {
    const storage = createLocalStorageAdapter({ rootDir: providerConfig.sessionStore })
    logger?.write('run_start', {
      provider: providerConfig.provider,
      baseURL: providerConfig.baseURL,
      runtimeCwd: providerConfig.runtimeCwd,
      cwd: providerConfig.cwd,
      sessionStore: providerConfig.sessionStore,
      resumeSessionId: providerConfig.resumeSessionId,
      resume: providerConfig.resume,
      listSessions: providerConfig.listSessions,
      model: providerConfig.model,
      localSelectionFile: providerConfig.localSelectionFile,
      localSelectionSaved: providerConfig.localSelectionSaved,
      maxTurns: providerConfig.maxTurns,
      maxTokens: providerConfig.maxTokens,
      maxTokensField: providerConfig.maxTokensField,
      logModelStreamRaw: providerConfig.logModelStreamRaw,
      allowAllPermissions: providerConfig.allowAllPermissions,
    })

    if (providerConfig.listSessions) {
      const sessions = await storage.listSessions({ cwd: providerConfig.cwd })
      printSessionList(providerConfig.cwd, providerConfig.sessionStore, sessions)
      logger?.write('session_list', { cwd: providerConfig.cwd, sessions })
      return
    }

    const sessionSelection = await resolveSessionSelection(providerConfig, storage)
    const permissionState: PermissionPromptState = {
      allowAll: providerConfig.allowAllPermissions,
    }

    const permissionAdapter: PermissionAdapter = {
      async decide() {
        return {
          behavior: 'ask',
          message: 'Approve this workspace change?',
          suggestions: [
            { label: 'Allow', decision: { behavior: 'allow' } },
            { label: 'Deny', decision: { behavior: 'deny', message: 'Denied by CLI user.' } },
          ],
        }
      },
    }

    const runtime = await createClaudeCodeAgentRuntime({
      defaultModel: providerConfig.model,
      maxTurns: providerConfig.maxTurns,
      thinking: { mode: 'provider-blocks' },
      attachments: {
        enabled: true,
        cacheDir: path.join(providerConfig.runtimeCwd, '.agent-runtime', 'attachments'),
      },
      adapters: {
        model: createOpenAICompatibleModelAdapter({
          provider: providerConfig.provider,
          baseURL: providerConfig.baseURL,
          apiKey: providerConfig.apiKey,
          model: providerConfig.model,
          maxTokens: providerConfig.maxTokens,
          maxTokensField: providerConfig.maxTokensField,
          debug: providerConfig.debugModelStream,
          debugRaw: providerConfig.debugModelStreamRaw,
          debugSinkRaw: providerConfig.logModelStreamRaw,
          debugSink: logger
            ? (label, payload) => logger.write(`model_${label}`, { payload })
            : undefined,
        }),
        workspace: createNodeWorkspaceAdapter(providerConfig.cwd),
        permissions: permissionAdapter,
        storage,
        agents: createFileSystemAgentProvider(),
        skills: createFileSystemSkillProvider(),
      },
    })

    const session = await runtime.createSession({
      cwd: providerConfig.cwd,
      permissionMode: 'default',
      sessionId: sessionSelection.sessionId,
      resume: sessionSelection.resume,
      metadata: {
        provider: providerConfig.provider,
      },
    })
    logger?.write('session_start', {
      sessionId: session.id,
      sessionMode: sessionSelection.mode,
      sessionStore: providerConfig.sessionStore,
    })

    const rl = createInterface({
      input: process.stdin,
      output: process.stdout,
    })

    console.log('Claude Code Agent Runtime basic chat')
    if (providerConfig.envFile) console.log(`env: ${providerConfig.envFile}`)
    console.log(`provider: ${providerConfig.provider}`)
    console.log(`baseURL: ${providerConfig.baseURL}`)
    console.log(`runtime dir: ${providerConfig.runtimeCwd}`)
    console.log(`workspace cwd: ${providerConfig.cwd}`)
    console.log(`session: ${session.id}`)
    console.log(`session mode: ${sessionSelection.mode}`)
    console.log(`session store: ${providerConfig.sessionStore}`)
    console.log(`model: ${providerConfig.model}`)
    console.log(`selection: ${providerConfig.localSelectionFile}`)
    if (providerConfig.localSelectionSaved) console.log('selection saved for next run')
    console.log(`max turns: ${providerConfig.maxTurns}`)
    if (providerConfig.maxTokens) {
      console.log(`max tokens: ${providerConfig.maxTokens} (${providerConfig.maxTokensField})`)
    }
    if (providerConfig.logFile) console.log(`log: ${providerConfig.logFile}`)
    if (providerConfig.logModelStreamRaw) console.log('model log raw: enabled')
    if (permissionState.allowAll) console.log('permissions: allow all for this process')
    if (providerConfig.debugModelStream) console.log('model debug: enabled')
    console.log('attachments: enabled, use @filename to attach a workspace file')
    console.log('Type /exit to quit.\n')

    try {
      while (true) {
        let input: string
        try {
          input = (await rl.question('you> ')).trim()
        } catch (error) {
          if (isClosedReadlineError(error)) break
          throw error
        }
        if (!input) continue
        if (input === '/exit' || input === '/quit') break

        const preparedInput = await prepareAttachmentInput(input, providerConfig.cwd)
        for (const message of preparedInput.messages) console.log(message)
        if (preparedInput.blocked) continue

        const turnId = createTurnId()
        const turnStartedAt = Date.now()
        logger?.setTurnId(turnId)
        logger?.write('turn_start', {
          turnId,
          input,
          attachments: preparedInput.attachments.map(attachment => attachment.metadata),
          startedAt: new Date(turnStartedAt).toISOString(),
        })
        const activity = new TerminalActivityIndicator()
        const thinking = new TerminalThinkingBuffer()
        const output = new TerminalOutputState()
        let sawTextDelta = false
        let turnStatus: 'complete' | 'error' = 'complete'
        let turnDurationMs = 0
        try {
          activity.start('Waiting for model')
          for await (const event of session.send(preparedInput.input)) {
            if (event.type === 'runtime_error' || (event.type === 'result' && event.isError)) {
              turnStatus = 'error'
            }
            const wroteText = await renderEvent(
              event,
              session,
              rl,
              '',
              activity,
              thinking,
              output,
              permissionState,
              logger,
            )
            sawTextDelta ||= wroteText
          }
          turnDurationMs = Date.now() - turnStartedAt
          logger?.write('turn_end', {
            turnId,
            sawTextDelta,
            durationMs: turnDurationMs,
            duration: formatDuration(turnDurationMs),
            messages: await session.getMessages(),
          })
        } catch (error) {
          turnDurationMs = Date.now() - turnStartedAt
          logger?.write('turn_error', {
            turnId,
            durationMs: turnDurationMs,
            duration: formatDuration(turnDurationMs),
            error,
          })
          activity.clear()
          thinking.flush()
          output.ensureNewline()
          printTurnLog(logger, turnId, 'error', turnDurationMs)
          throw error
        } finally {
          activity.clear()
          thinking.flush()
          activity.stop()
          logger?.setTurnId(undefined)
        }
        output.ensureNewline()
        printTurnLog(logger, turnId, turnStatus, turnDurationMs)
      }
    } finally {
      rl.close()
      await session.dispose()
      await runtime.dispose()
    }
  } finally {
    logger?.write('run_end', {})
    await logger?.close()
  }
}

type ExampleConfig = Awaited<ReturnType<typeof loadExampleProviderConfig>>
type SessionSelection = {
  sessionId?: string
  resume: boolean
  mode: 'resumed' | 'new'
}

async function resolveSessionSelection(
  config: ExampleConfig,
  storage: StorageAdapter,
): Promise<SessionSelection> {
  if (config.resumeSessionId) {
    const messages = await storage.readTranscript(config.resumeSessionId)
    if (messages.length === 0) {
      throw new Error(
        `Session not found or empty: ${config.resumeSessionId}. Use --list-sessions to inspect available sessions.`,
      )
    }
    return { sessionId: config.resumeSessionId, resume: true, mode: 'resumed' }
  }

  if (config.resume) {
    const latest = await storage.getLatestSession?.({ cwd: config.cwd })
    if (latest) {
      const messages = await storage.readTranscript(latest.sessionId)
      if (messages.length > 0) {
        return { sessionId: latest.sessionId, resume: true, mode: 'resumed' }
      }
    }
  }

  return { resume: false, mode: 'new' }
}

function printSessionList(
  cwd: string,
  sessionStore: string,
  sessions: StoredSessionSummary[],
): void {
  console.log(`workspace cwd: ${cwd}`)
  console.log(`session store: ${sessionStore}`)
  if (sessions.length === 0) {
    console.log('No sessions found for this workspace.')
    return
  }
  for (const session of sessions) {
    const lastPrompt = session.lastPrompt ? ` | ${session.lastPrompt}` : ''
    const model = session.model ? ` | model=${session.model}` : ''
    const provider = session.provider ? ` | provider=${session.provider}` : ''
    console.log(
      `${session.sessionId} | updated=${session.updatedAt} | messages=${session.messageCount}${provider}${model}${lastPrompt}`,
    )
  }
}

type PreparedAttachmentInput = {
  input: string | UserInput
  attachments: RuntimeAttachment[]
  messages: string[]
  blocked: boolean
}

type AttachmentMention = {
  raw: string
  query: string
}

type AttachmentCandidate = {
  filePath: string
  relativePath: string
  rank: number
}

const ATTACHMENT_IGNORE_DIRS = new Set([
  '.agent-runtime',
  '.git',
  '.hg',
  '.svn',
  '.next',
  '.turbo',
  'coverage',
  'dist',
  'node_modules',
  'out',
])
const ATTACHMENT_MAX_SCAN_FILES = 5000
const ATTACHMENT_MAX_DISPLAY_CANDIDATES = 8

async function prepareAttachmentInput(text: string, cwd: string): Promise<PreparedAttachmentInput> {
  const mentions = parseAttachmentMentions(text)
  if (mentions.length === 0) return { input: text, attachments: [], messages: [], blocked: false }

  const attachments: RuntimeAttachment[] = []
  const messages: string[] = []
  let blocked = false
  for (const mention of mentions) {
    const resolved = await resolveAttachmentMention(mention.query, cwd)
    if (resolved.status === 'matched') {
      attachments.push({
        type: attachmentTypeForPath(resolved.candidate.filePath),
        name: path.basename(resolved.candidate.filePath),
        uri: resolved.candidate.filePath,
        metadata: {
          mention: mention.raw,
          query: mention.query,
          path: resolved.candidate.filePath,
          relativePath: resolved.candidate.relativePath,
        },
      })
      messages.push(`[attach] ${mention.raw} -> ${resolved.candidate.relativePath}`)
      continue
    }

    if (resolved.status === 'ambiguous') {
      blocked = true
      messages.push(`[attach] ${mention.raw} matched multiple files. Use a more specific name:`)
      for (const candidate of resolved.candidates.slice(0, ATTACHMENT_MAX_DISPLAY_CANDIDATES)) {
        messages.push(`  - ${candidate.relativePath}`)
      }
      if (resolved.candidates.length > ATTACHMENT_MAX_DISPLAY_CANDIDATES) {
        messages.push(`  ... ${resolved.candidates.length - ATTACHMENT_MAX_DISPLAY_CANDIDATES} more`)
      }
      continue
    }

    blocked = true
    messages.push(`[attach] no workspace file matched ${mention.raw}. Check the file name or use a more specific path.`)
  }

  if (blocked || attachments.length === 0) {
    return { input: text, attachments, messages, blocked }
  }

  return {
    input: {
      text,
      attachments,
      metadata: {
        attachmentMentions: attachments.map(attachment => attachment.metadata),
      },
    },
    attachments,
    messages,
    blocked: false,
  }
}

function parseAttachmentMentions(text: string): AttachmentMention[] {
  const mentions: AttachmentMention[] = []
  const pattern = /(^|\s)@(?:"([^"]+)"|'([^']+)'|\(([^)\r\n]+)\)|（([^）\r\n]+)）|([^\s,，;；：!?！？。)、）]+))/g
  for (const match of text.matchAll(pattern)) {
    const quoted = match[2] ?? match[3]
    const parenthesized = match[4] ?? match[5]
    const unquoted = match[6]
    const rawValue = quoted ?? parenthesized ?? unquoted ?? ''
    const query = normalizeMentionQuery(rawValue)
    const raw = `@${quoted ? quoteMention(quoted) : parenthesized ? `(${parenthesized})` : rawValue}`
    if (query) mentions.push({ raw, query })
  }
  return mentions
}

function quoteMention(value: string): string {
  return value.includes('"') ? `'${value}'` : `"${value}"`
}

function normalizeMentionQuery(value: string): string {
  let out = value.trim()
  while (/^[([{（【]/u.test(out)) out = out.slice(1).trimStart()
  while (/[)\]}）】]+$/u.test(out)) out = out.slice(0, -1).trimEnd()
  const separator = out.search(/[，,；;：。!?！？、]/u)
  if (separator >= 0) out = out.slice(0, separator)
  return out.trim()
}

async function resolveAttachmentMention(
  query: string,
  cwd: string,
): Promise<
  | { status: 'matched'; candidate: AttachmentCandidate }
  | { status: 'ambiguous'; candidates: AttachmentCandidate[] }
  | { status: 'missing' }
> {
  const direct = await resolveDirectAttachmentPath(query, cwd)
  if (direct) return { status: 'matched', candidate: direct }

  const candidates = await findAttachmentCandidates(query, cwd)
  if (candidates.length === 0) return { status: 'missing' }
  const bestRank = candidates[0]?.rank ?? Number.MAX_SAFE_INTEGER
  const best = candidates.filter(candidate => candidate.rank === bestRank)
  if (best.length === 1) return { status: 'matched', candidate: best[0] }
  return { status: 'ambiguous', candidates: best }
}

async function resolveDirectAttachmentPath(query: string, cwd: string): Promise<AttachmentCandidate | undefined> {
  if (!looksLikePath(query)) return undefined
  const resolved = path.isAbsolute(query) ? path.resolve(query) : path.resolve(cwd, query)
  if (!isInsidePath(cwd, resolved)) return undefined
  try {
    const s = await stat(resolved)
    if (!s.isFile()) return undefined
  } catch {
    return undefined
  }
  return {
    filePath: resolved,
    relativePath: slashPath(path.relative(cwd, resolved)),
    rank: 0,
  }
}

function looksLikePath(value: string): boolean {
  return path.isAbsolute(value) || value.includes('/') || value.includes('\\') || value.startsWith('.')
}

async function findAttachmentCandidates(query: string, cwd: string): Promise<AttachmentCandidate[]> {
  const normalizedQuery = normalizeMatchText(query)
  if (!normalizedQuery) return []
  const candidates: AttachmentCandidate[] = []
  let scanned = 0

  async function walk(dir: string): Promise<void> {
    if (scanned >= ATTACHMENT_MAX_SCAN_FILES) return
    let entries
    try {
      entries = await readdir(dir, { withFileTypes: true })
    } catch {
      return
    }
    entries.sort((a, b) => a.name.localeCompare(b.name))
    for (const entry of entries) {
      if (scanned >= ATTACHMENT_MAX_SCAN_FILES) return
      if (entry.isDirectory()) {
        if (!ATTACHMENT_IGNORE_DIRS.has(entry.name)) await walk(path.join(dir, entry.name))
        continue
      }
      if (!entry.isFile()) continue
      scanned += 1
      const filePath = path.join(dir, entry.name)
      const relativePath = slashPath(path.relative(cwd, filePath))
      const rank = rankAttachmentCandidate(query, normalizedQuery, relativePath, entry.name)
      if (rank !== undefined) candidates.push({ filePath, relativePath, rank })
    }
  }

  await walk(cwd)
  return candidates.sort((a, b) =>
    a.rank - b.rank ||
    a.relativePath.split('/').length - b.relativePath.split('/').length ||
    a.relativePath.length - b.relativePath.length ||
    a.relativePath.localeCompare(b.relativePath),
  )
}

function rankAttachmentCandidate(
  query: string,
  normalizedQuery: string,
  relativePath: string,
  basename: string,
): number | undefined {
  const normalizedRelative = normalizeMatchText(relativePath)
  const normalizedBase = normalizeMatchText(basename)
  const normalizedBaseWithoutExt = normalizeMatchText(basename.slice(0, basename.length - path.extname(basename).length))
  const normalizedQueryPath = normalizeMatchText(slashPath(query))

  if (normalizedRelative === normalizedQueryPath) return 0
  if (normalizedBase === normalizedQuery) return 1
  if (normalizedBaseWithoutExt === normalizedQuery) return 2
  if (normalizedBase.startsWith(normalizedQuery)) return 3
  if (normalizedBaseWithoutExt.startsWith(normalizedQuery)) return 4
  if (normalizedRelative.endsWith(`/${normalizedQueryPath}`)) return 5
  if (normalizedRelative.includes(normalizedQueryPath)) return 6
  if (normalizedBase.includes(normalizedQuery)) return 7
  return undefined
}

function attachmentTypeForPath(filePath: string): RuntimeAttachment['type'] {
  const ext = path.extname(filePath).toLowerCase()
  if (['.png', '.jpg', '.jpeg', '.gif', '.webp', '.bmp', '.svg'].includes(ext)) return 'image'
  if (['.pdf', '.docx', '.doc', '.md', '.markdown', '.txt', '.rtf'].includes(ext)) return 'document'
  return 'file'
}

function normalizeMatchText(value: string): string {
  return slashPath(value).trim().toLowerCase()
}

function slashPath(value: string): string {
  return value.replace(/\\/g, '/')
}

function isInsidePath(root: string, target: string): boolean {
  const relative = path.relative(path.resolve(root), path.resolve(target))
  return relative === '' || (!relative.startsWith('..') && !path.isAbsolute(relative))
}

async function renderEvent(
  event: AgentStreamEvent,
  session: ClaudeCodeAgentSession,
  rl: ReturnType<typeof createInterface>,
  indent: string,
  activity: TerminalActivityIndicator,
  thinking: TerminalThinkingBuffer,
  output: TerminalOutputState,
  permissionState: PermissionPromptState,
  logger?: JsonlLogger,
): Promise<boolean> {
  logger?.write('event', { indent, event })
  if (!isThinkingEvent(event)) {
    activity.clear()
    thinking.flush()
  }
  switch (event.type) {
    case 'session_init':
      activity.clear()
      console.log(
        `${indent}[session] tools=${event.tools.join(', ')} agents=${event.agents
          .map(agent => agent.name)
          .join(', ')}`,
      )
      activity.start('Waiting for model')
      return false
    case 'context_usage':
      activity.update(
        'Context',
        `~${event.inputTokensEstimate} tokens, ${event.messageCount} messages, ${event.status}`,
      )
      return false
    case 'thinking_delta':
      if (event.text) {
        thinking.append(event.text, indent)
      }
      activity.update('Thinking', thinking.size > 0 ? `${thinking.size} chars` : undefined)
      return false
    case 'assistant_text_delta':
      activity.stop()
      output.write(event.text)
      return true
    case 'assistant_message':
      return false
    case 'tool_use_start':
      activity.clear()
      console.log(`\n${indent}[tool] ${event.toolName} ${JSON.stringify(event.input)}`)
      activity.start(`Running ${event.toolName}`, summarizeActivityDetail(event.input))
      return false
    case 'file_read':
      activity.clear()
      console.log(
        `${indent}[file_read] ${event.filePath}:${event.startLine} lines=${event.numLines}/${event.totalLines}`,
      )
      activity.update('Reading file', `${event.numLines}/${event.totalLines} lines`)
      return false
    case 'file_edit_preview':
      activity.clear()
      console.log(`${indent}[edit_preview] ${event.filePath}`)
      console.log(formatPreview(event.structuredPatch, indent))
      activity.update('Preparing edit', event.filePath)
      return false
    case 'file_edit_applied':
      activity.clear()
      console.log(`${indent}[edit_applied] ${event.filePath}`)
      activity.update('Edit applied', event.filePath)
      return false
    case 'file_write_applied':
      activity.clear()
      console.log(`${indent}[write_applied] ${event.mode} ${event.filePath}`)
      activity.update('Write applied', event.filePath)
      return false
    case 'permission_request':
      activity.stop()
      console.log(`\n${indent}[permission] ${event.message}`)
      if (event.preview) console.log(formatPreview(event.preview, indent))
      if (permissionState.allowAll) {
        console.log(`${indent}[permission] auto-allow`)
        logger?.write('permission_auto_allow', {
          requestId: event.requestId,
          toolName: event.toolName,
          input: event.input,
        })
        await session.resolvePermission(event.requestId, { behavior: 'allow' })
      } else {
        await session.resolvePermission(
          event.requestId,
          await askPermissionDecision(rl, permissionState),
        )
      }
      return false
    case 'permission_resolved':
      activity.clear()
      console.log(`${indent}[permission] ${event.decision.behavior}`)
      activity.start('Continuing after permission')
      return false
    case 'tool_result':
      activity.clear()
      if (event.isError) console.log(`${indent}[tool_error] ${String(event.result)}`)
      else console.log(`${indent}[tool_result] ${summarizeToolResult(event.result)}`)
      activity.start('Waiting for model')
      return false
    case 'skill_start':
      activity.clear()
      console.log(`${indent}[skill] ${event.skill}`)
      activity.start(`Running skill ${event.skill}`)
      return false
    case 'skill_result':
      activity.clear()
      if (event.isError) console.log(`${indent}[skill_error] ${String(event.result)}`)
      else console.log(`${indent}[skill_result] ${summarizeToolResult(event.result)}`)
      activity.start('Waiting for model')
      return false
    case 'subagent_start':
      activity.clear()
      console.log(`${indent}[subagent] ${event.agentType}: ${event.description}`)
      activity.start(`Subagent ${event.agentType}`, event.description)
      return false
    case 'subagent_event':
      activity.update('Subagent running')
      return await renderEvent(
        event.event,
        session,
        rl,
        `${indent}  `,
        activity,
        thinking,
        output,
        permissionState,
        logger,
      )
    case 'subagent_result':
      activity.clear()
      console.log(`${indent}[subagent_result] ${String(event.result)}`)
      activity.start('Waiting for model')
      return false
    case 'compact_boundary':
      activity.clear()
      console.log(`${indent}[compact] ${trimForConsole(JSON.stringify(event.metadata))}`)
      activity.start('Waiting for model')
      return false
    case 'runtime_error':
      activity.stop()
      output.ensureNewline()
      console.error(`${indent}[error] ${event.message}`)
      return false
    case 'result':
      activity.stop()
      output.ensureNewline()
      if (event.isError) console.error(`${indent}[result:error] ${formatResultError(event)}`)
      else console.log(`${indent}[done] stopReason=${event.stopReason ?? 'unknown'}`)
      return false
    case 'tool_progress':
    case 'tool_preview':
    case 'task_update':
    case 'compact_boundary':
      activity.clear()
      console.log(`${indent}[${event.type}] ${JSON.stringify(event)}`)
      activity.start('Working')
      return false
    default:
      return assertNever(event)
  }
}

type PermissionPromptState = {
  allowAll: boolean
}

async function askPermissionDecision(
  rl: ReturnType<typeof createInterface>,
  state: PermissionPromptState,
): Promise<PermissionDecision> {
  while (true) {
    const answer = (await rl.question('Allow this change? [y/N/a] ')).trim().toLowerCase()
    if (answer === 'y' || answer === 'yes' || answer === 'allow') return { behavior: 'allow' }
    if (answer === 'a' || answer === 'all' || answer === 'always') {
      state.allowAll = true
      console.log('Future permission requests will be allowed for this process.')
      return { behavior: 'allow' }
    }
    if (!answer || answer === 'n' || answer === 'no' || answer === 'deny') {
      return { behavior: 'deny', message: 'Denied by CLI user.' }
    }
    console.log('Enter y to allow, n to deny, or a to allow all future requests.')
  }
}

function formatPreview(preview: unknown, indent: string): string {
  if (Array.isArray(preview)) {
    return preview
      .flatMap(item => {
        if (item && typeof item === 'object' && 'lines' in item && Array.isArray(item.lines)) {
          return item.lines.map((line: unknown) => `${indent}${line}`)
        }
        return `${indent}${JSON.stringify(item)}`
      })
      .join('\n')
  }
  return `${indent}${JSON.stringify(preview, null, 2)}`
}

function summarizeToolResult(result: unknown): string {
  if (typeof result === 'string') return trimForConsole(result)
  if (result && typeof result === 'object') {
    if ('matches' in result && Array.isArray(result.matches)) {
      return `matches=${result.matches.length}`
    }
    if ('todos' in result && Array.isArray(result.todos)) {
      return `todos=${result.todos.length}`
    }
    return trimForConsole(JSON.stringify(result))
  }
  return String(result)
}

function trimForConsole(value: string): string {
  const normalized = value.replace(/\s+/g, ' ').trim()
  return normalized.length > 160 ? `${normalized.slice(0, 157)}...` : normalized
}

function summarizeActivityDetail(value: unknown): string | undefined {
  const summary = trimForConsole(JSON.stringify(value))
  return summary || undefined
}

function formatResultError(event: Extract<AgentStreamEvent, { type: 'result' }>): string {
  const details = [
    `stopReason=${event.stopReason ?? 'unknown'}`,
    event.text.trim(),
    ...(event.errors ?? []),
  ].filter(Boolean)
  return details.length > 0 ? details.join(' | ') : 'unknown error'
}

class TerminalOutputState {
  private hasAssistantText = false
  private textEndedWithNewline = true

  write(text: string): void {
    if (!text) return
    process.stdout.write(text)
    this.hasAssistantText = true
    this.textEndedWithNewline = /(?:\r\n|\r|\n)$/.test(text)
  }

  ensureNewline(): void {
    if (!this.hasAssistantText || this.textEndedWithNewline) return
    process.stdout.write('\n')
    this.textEndedWithNewline = true
  }
}

class TerminalActivityIndicator {
  private readonly frames = ['-', '\\', '|', '/']
  private readonly isInteractive = Boolean(process.stderr.isTTY)
  private active:
    | {
        label: string
        detail?: string
        startedAt: number
        lastEventAt: number
        frameIndex: number
      }
    | undefined
  private timer: ReturnType<typeof setInterval> | undefined
  private lineVisible = false

  start(label: string, detail?: string): void {
    const now = Date.now()
    this.active = {
      label,
      detail: detail ? trimForConsole(detail) : undefined,
      startedAt: this.active?.startedAt ?? now,
      lastEventAt: now,
      frameIndex: this.active?.frameIndex ?? 0,
    }
    if (!this.isInteractive) return
    this.timer ??= setInterval(() => this.render(), 120)
    this.render()
  }

  update(label: string, detail?: string): void {
    if (!this.active) {
      this.start(label, detail)
      return
    }
    this.active.label = label
    this.active.detail = detail ? trimForConsole(detail) : undefined
    this.active.lastEventAt = Date.now()
    this.render()
  }

  clear(): void {
    if (!this.isInteractive || !this.lineVisible) return
    process.stderr.write('\r\x1b[K')
    this.lineVisible = false
  }

  stop(): void {
    if (this.timer) clearInterval(this.timer)
    this.timer = undefined
    this.active = undefined
    this.clear()
  }

  private render(): void {
    if (!this.isInteractive || !this.active) return
    const now = Date.now()
    const frame = this.frames[this.active.frameIndex % this.frames.length]
    this.active.frameIndex += 1

    const elapsed = formatDuration(now - this.active.startedAt)
    const eventAge = now - this.active.lastEventAt
    const stalled = eventAge > 5000 ? ` | no events ${formatDuration(eventAge)}` : ''
    const detail = this.active.detail ? ` | ${this.active.detail}` : ''
    const line = `${frame} ${this.active.label} ${elapsed}${detail}${stalled}`
    const columns = process.stderr.columns ?? 100
    process.stderr.write(`\r${line.slice(0, Math.max(columns - 1, 20))}\x1b[K`)
    this.lineVisible = true
  }
}

class TerminalThinkingBuffer {
  private buffer = ''
  private indent = ''

  get size(): number {
    return this.buffer.length
  }

  append(text: string, indent: string): void {
    if (this.buffer && this.indent !== indent) this.flush()
    this.indent = indent
    this.buffer += text
  }

  flush(): void {
    if (!this.buffer.trim()) {
      this.buffer = ''
      return
    }
    const formatted = formatThinkingForTerminal(this.buffer)
    const body = formatted
      .split('\n')
      .map(line => `${this.indent}${line}`)
      .join('\n')
    process.stderr.write(`${this.indent}[thinking]\n${body}\n`)
    this.buffer = ''
  }
}

function formatThinkingForTerminal(value: string): string {
  const lines = value
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .replace(/<\/?think>/gi, '')
    .trim()
    .split('\n')
    .map(line => line.trim())

  const out: string[] = []
  for (const line of lines) {
    if (!line) {
      if (out.length > 0 && out[out.length - 1] !== '') out.push('')
      continue
    }

    const previous = out[out.length - 1]
    if (previous && shouldJoinThinkingLine(previous, line)) {
      out[out.length - 1] = joinThinkingLines(previous, line)
      continue
    }

    out.push(line)
  }

  while (out[0] === '') out.shift()
  while (out[out.length - 1] === '') out.pop()
  return out.join('\n')
}

function shouldJoinThinkingLine(previous: string, next: string): boolean {
  if (isThinkingBlockLine(previous) || isThinkingBlockLine(next)) return false
  if (/[。！？.!?]$/.test(previous)) return false
  if (/[:：]$/.test(previous)) return false
  return true
}

function isThinkingBlockLine(line: string): boolean {
  return (
    /^#{1,6}\s/.test(line) ||
    /^[-*+]\s/.test(line) ||
    /^\d+[.)]\s/.test(line) ||
    /^`{3,}/.test(line) ||
    /^\|/.test(line) ||
    /^[-:| ]{3,}$/.test(line)
  )
}

function joinThinkingLines(previous: string, next: string): string {
  if (/^[,.;:!?，。；：！？、）)\]}]/.test(next)) return `${previous}${next}`
  if (/[(（[{]$/.test(previous)) return `${previous}${next}`
  return `${previous} ${next}`
}

function formatDuration(ms: number): string {
  const seconds = Math.max(0, Math.floor(ms / 1000))
  if (seconds < 60) return `${seconds}s`
  const minutes = Math.floor(seconds / 60)
  const remainder = seconds % 60
  return `${minutes}m${remainder.toString().padStart(2, '0')}s`
}

class JsonlLogger {
  private closed = false
  private turnId: string | undefined

  private constructor(
    readonly filePath: string,
    private readonly stream: WriteStream,
  ) {}

  static async create(filePath: string): Promise<JsonlLogger> {
    await mkdir(path.dirname(filePath), { recursive: true })
    return new JsonlLogger(filePath, createWriteStream(filePath, { flags: 'a' }))
  }

  setTurnId(turnId: string | undefined): void {
    this.turnId = turnId
  }

  write(type: string, data: Record<string, unknown>): void {
    if (this.closed) return
    this.stream.write(
      `${JSON.stringify(
        {
          ts: new Date().toISOString(),
          type,
          ...(this.turnId ? { turnId: this.turnId } : {}),
          data,
        },
        logReplacer,
      )}\n`,
    )
  }

  async close(): Promise<void> {
    if (this.closed) return
    this.closed = true
    await new Promise<void>((resolve, reject) => {
      this.stream.once('error', reject)
      this.stream.end(() => resolve())
    })
  }
}

function printTurnLog(
  logger: JsonlLogger | undefined,
  turnId: string,
  status: 'complete' | 'error',
  durationMs: number,
): void {
  const elapsed = `elapsed=${formatDuration(durationMs)}`
  if (!logger) {
    console.log(`[turn:${status}] turn=${turnId} ${elapsed}`)
    return
  }
  console.log(`[log:${status}] ${logger.filePath} turn=${turnId} ${elapsed}`)
}

function createTurnId(): string {
  return `turn_${new Date().toISOString().replace(/[:.]/g, '-')}_${Math.random()
    .toString(36)
    .slice(2, 8)}`
}

function logReplacer(_key: string, value: unknown): unknown {
  if (value instanceof Error) {
    return {
      name: value.name,
      message: value.message,
      stack: value.stack,
    }
  }
  if (typeof value === 'bigint') return value.toString()
  return value
}

function assertNever(value: never): never {
  throw new Error(`Unhandled event: ${JSON.stringify(value)}`)
}

function isThinkingEvent(event: AgentStreamEvent): boolean {
  return event.type === 'thinking_delta' || (event.type === 'subagent_event' && isThinkingEvent(event.event))
}

function isClosedReadlineError(error: unknown): boolean {
  return error instanceof Error && 'code' in error && error.code === 'ERR_USE_AFTER_CLOSE'
}

await main()
