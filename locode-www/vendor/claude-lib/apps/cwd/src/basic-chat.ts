import { readdir, stat } from 'node:fs/promises'
import path from 'node:path'
import process from 'node:process'
import { createInterface } from 'node:readline/promises'
import {
  createClaudeCodeAgentRuntime,
  createFileSystemAgentProvider,
  createFileSystemSkillProvider,
  createLocalStorageAdapter,
  createNodeWorkspaceAdapter,
  createModelAdapter,
  type PermissionAdapter,
  type RuntimeAttachment,
  type StorageAdapter,
  type StoredSessionSummary,
  type UserInput,
} from '@local/claude-code-agent-runtime'
import { createTurnId, JsonlLogger, printTurnLog } from './jsonlLogger.js'
import { type PermissionPromptState } from './permissionPrompt.js'
import { loadExampleProviderConfig } from './providerConfig.js'
import { formatDuration } from './terminalFormat.js'
import {
  renderEvent,
  TerminalActivityIndicator,
  TerminalOutputState,
  TerminalThinkingBuffer,
} from './terminalRenderer.js'

async function main(): Promise<void> {
  let providerConfig
  try {
    providerConfig = await loadExampleProviderConfig()
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error))
    console.error('Example locode-www/.env.local:')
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
      apiFormat: providerConfig.apiFormat,
      baseURL: providerConfig.baseURL,
      apiKeySource: providerConfig.apiKeySource,
      apiKeyPresent: Boolean(providerConfig.apiKey),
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
      thinking: providerConfig.thinking,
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
      thinking: { mode: 'provider-blocks', ...providerConfig.thinking },
      attachments: {
        enabled: true,
        cacheDir: path.join(providerConfig.runtimeCwd, '.agent-runtime', 'attachments'),
      },
      adapters: {
        model: createModelAdapter({
          apiFormat: providerConfig.apiFormat,
          provider: providerConfig.provider,
          baseURL: providerConfig.baseURL,
          apiKey: providerConfig.apiKey,
          model: providerConfig.model,
          maxTokens: providerConfig.maxTokens,
          maxTokensField: providerConfig.maxTokensField,
          webSearch: providerConfig.webSearch,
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
        apiFormat: providerConfig.apiFormat,
        webSearch: providerConfig.webSearch ? {
          enabled: true,
          mode: providerConfig.webSearch.mode,
        } : undefined,
        thinking: providerConfig.thinking,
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
    console.log(`api format: ${providerConfig.apiFormat}`)
    console.log(`baseURL: ${providerConfig.baseURL}`)
    console.log(`runtime dir: ${providerConfig.runtimeCwd}`)
    console.log(`workspace cwd: ${providerConfig.cwd}`)
    console.log(`session: ${session.id}`)
    console.log(`session mode: ${sessionSelection.mode}`)
    console.log(`session store: ${providerConfig.sessionStore}`)
    console.log(`model: ${providerConfig.model}`)
    console.log(`api key: ${formatApiKeyStatus(
      providerConfig.apiKey,
      providerConfig.apiKeySource,
      providerConfig.provider,
      providerConfig.apiFormat,
    )}`)
    console.log(`selection: ${providerConfig.localSelectionFile}`)
    if (providerConfig.localSelectionSaved) console.log('selection saved for next run')
    console.log(`max turns: ${providerConfig.maxTurns}`)
    if (providerConfig.maxTokens) {
      console.log(`max tokens: ${providerConfig.maxTokens} (${providerConfig.maxTokensField})`)
    }
    if (providerConfig.webSearch) {
      console.log(`web search: ${providerConfig.webSearch.mode ?? 'auto'}`)
    }
    if (providerConfig.thinking?.effort) {
      console.log(`thinking effort: ${providerConfig.thinking.effort}`)
    }
    if (providerConfig.thinking?.budgetTokens !== undefined) {
      console.log(`thinking budget: ${providerConfig.thinking.budgetTokens}`)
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
        if (input === '/skills') {
          await printSkills(runtime, providerConfig.cwd)
          continue
        }
        const skillSlash = await resolveSkillSlashInput(input, runtime, providerConfig.cwd)
        if (skillSlash.blocked) {
          console.log(skillSlash.message)
          continue
        }
        input = skillSlash.input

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

async function printSkills(
  runtime: Awaited<ReturnType<typeof createClaudeCodeAgentRuntime>>,
  cwd: string,
): Promise<void> {
  const skills = await runtime.listSkills(cwd)
  if (skills.length === 0) {
    console.log('No skills are configured.')
    return
  }
  for (const skill of skills) {
    const invocable = skill.userInvocable === false ? 'model-only' : 'slash'
    const when = skill.whenToUse ? ` | ${skill.whenToUse}` : ''
    console.log(`/${skill.name} [${invocable}] - ${skill.description}${when}`)
  }
}

async function resolveSkillSlashInput(
  input: string,
  runtime: Awaited<ReturnType<typeof createClaudeCodeAgentRuntime>>,
  cwd: string,
): Promise<{ input: string; blocked: boolean; message: string }> {
  if (!input.startsWith('/') || input.includes('\n')) {
    return { input, blocked: false, message: '' }
  }
  const [token, ...rest] = input.slice(1).split(/\s+/)
  const name = token?.trim()
  if (!name) return { input, blocked: false, message: '' }
  const skills = await runtime.listSkills(cwd)
  const skill = skills.find(candidate => candidate.name === name)
  if (!skill) return { input, blocked: false, message: '' }
  if (skill.userInvocable === false) {
    return {
      input,
      blocked: true,
      message: `[skill] /${name} is model-only and cannot be invoked directly.`,
    }
  }
  const args = rest.join(' ').trim()
  return {
    input: args
      ? `Invoke the /${name} skill with these arguments: ${args}`
      : `Invoke the /${name} skill.`,
    blocked: false,
    message: '',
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

function isClosedReadlineError(error: unknown): boolean {
  return error instanceof Error && 'code' in error && error.code === 'ERR_USE_AFTER_CLOSE'
}

function formatApiKeyStatus(
  apiKey: string | undefined,
  source: string | undefined,
  provider: string,
  apiFormat: 'openai' | 'anthropic',
): string {
  const expected = `${provider.replace(/[^A-Za-z0-9]/g, '_').toUpperCase()}_API_KEY`
  const fallback = apiFormat === 'anthropic' ? 'ANTHROPIC_API_KEY' : 'OPENAI_API_KEY'
  if (!apiKey) return `missing (expected ${expected} or ${fallback})`
  const masked = apiKey.length <= 8
    ? '***'
    : `${apiKey.slice(0, 3)}...${apiKey.slice(-4)}`
  return `${source ?? 'configured'} loaded (${masked})`
}

await main()
