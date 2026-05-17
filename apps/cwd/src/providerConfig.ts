import { mkdir, readFile, writeFile } from 'node:fs/promises'
import path from 'node:path'
import process from 'node:process'

export interface ExampleProviderConfig {
  provider: string
  apiFormat: ExampleModelApiFormat
  baseURL: string
  apiKey?: string
  apiKeySource?: string
  model: string
  runtimeCwd: string
  cwd: string
  sessionStore: string
  resumeSessionId?: string
  resume: boolean
  listSessions: boolean
  envFile?: string
  localSelectionFile: string
  localSelectionSaved: boolean
  logFile?: string
  maxTurns: number
  maxTokens?: number
  maxTokensField?: 'max_tokens' | 'max_completion_tokens'
  webSearch?: ExampleWebSearchConfig
  thinking?: ExampleThinkingConfig
  logModelStreamRaw: boolean
  allowAllPermissions: boolean
  debugModelStream: boolean
  debugModelStreamRaw: boolean
}

export type ExampleWebSearchMode = 'auto' | 'chat_enable_search' | 'responses_web_search'
export type ExampleModelApiFormat = 'openai' | 'anthropic'
export type ExampleThinkingEffort = 'low' | 'medium' | 'high' | 'max'
export type ExampleThinkingMode = 'none' | 'status' | 'provider-blocks'
export type ExampleThinkingRequestType = 'adaptive' | 'enabled' | 'disabled'

export interface ExampleWebSearchConfig {
  enabled: boolean
  mode?: ExampleWebSearchMode
  forcedSearch?: boolean
  searchOptions?: Record<string, unknown>
}

export interface ExampleThinkingConfig {
  mode?: ExampleThinkingMode
  enabled?: boolean
  type?: ExampleThinkingRequestType
  budgetTokens?: number
  effort?: ExampleThinkingEffort
}

const DEFAULT_EXAMPLE_MAX_TOKENS = 8192
const DEFAULT_EXAMPLE_MAX_TURNS = 80
const DEFAULT_LOCAL_SELECTION_FILE = '.agent-runtime.local.json'

export async function loadExampleProviderConfig(): Promise<ExampleProviderConfig> {
  const runtimeCwd = resolveRuntimeCwd()
  const args = parseArgs(process.argv.slice(2))
  if (args.help) {
    printHelp()
    process.exit(0)
  }
  if (args.newSession && args.resumeSessionId) {
    throw new Error('--new-session cannot be used with --resume.')
  }
  const envFile = await loadEnvLocal(runtimeCwd, args.envFile)
  const localSelectionFile = resolveLocalSelectionFile(args, runtimeCwd)
  const localSelection = await loadLocalSelection(localSelectionFile)
  const provider = (args.provider ?? localSelection.provider ?? env('AI_PROVIDER', 'openai')).trim()
  const configuredProviders = parseCsv(process.env.AI_PROVIDERS)
  if (configuredProviders.length > 0 && !configuredProviders.includes(provider)) {
    throw new Error(
      `AI_PROVIDER=${provider} is not listed in AI_PROVIDERS=${configuredProviders.join(',')}.`,
    )
  }

  const prefix = providerPrefix(provider)
  const apiFormat = parseModelApiFormat(
    optionalEnv(`${prefix}_API_FORMAT`) ?? optionalEnv('MODEL_API_FORMAT'),
  )
  const baseURL = env(
    `${prefix}_BASE_URL`,
    apiFormat === 'anthropic'
      ? env('ANTHROPIC_BASE_URL', 'https://api.anthropic.com')
      : env('OPENAI_BASE_URL', 'https://api.openai.com/v1'),
  )
  const apiKeyConfig = firstConfiguredEnv(
    apiFormat === 'anthropic'
      ? [`${prefix}_API_KEY`, 'ANTHROPIC_API_KEY']
      : [`${prefix}_API_KEY`, 'OPENAI_API_KEY'],
  )
  const defaultModel = apiFormat === 'anthropic'
    ? 'claude-sonnet-4-20250514'
    : optionalEnv('OPENAI_MODEL')
  const model =
    args.model ??
    localSelection.models?.[provider] ??
    optionalEnv(`${prefix}_BLOCK_MODEL`) ??
    optionalEnv(`${prefix}_PLANNER_MODEL`) ??
    optionalEnv(`${prefix}_MODEL`) ??
    firstCsvValue(process.env[`${prefix}_MODELS`]) ??
    defaultModel

  if (!model) {
    const modelKeys = [
      `${prefix}_BLOCK_MODEL`,
      `${prefix}_PLANNER_MODEL`,
      `${prefix}_MODEL`,
      `${prefix}_MODELS`,
      ...(apiFormat === 'anthropic' ? [] : ['OPENAI_MODEL']),
    ].filter((key, index, keys) => keys.indexOf(key) === index)
    throw new Error(
      [
        `Missing model for AI_PROVIDER=${provider}.`,
        `Set ${modelKeys.join(', ')}.`,
      ].join(' '),
    )
  }

  const localSelectionSaved =
    Boolean(args.provider || args.model) && !args.noSaveSelection
      ? await saveLocalSelection(localSelectionFile, localSelection, provider, model)
      : false
  const cwd = path.resolve(envFromArgs(args.cwd, 'AGENT_CWD', path.join(runtimeCwd, 'agent-workspace')))
  await mkdir(cwd, { recursive: true })
  const sessionStore = path.resolve(
    args.sessionStore ?? optionalEnv('AGENT_SESSION_STORE') ?? path.join(runtimeCwd, '.agent-runtime', 'sessions'),
  )
  const logFile = resolveLogFile(args, runtimeCwd)
  const maxTokens = optionalIntegerEnv(`${prefix}_MAX_TOKENS`)
    ?? optionalIntegerEnv('OPENAI_MAX_TOKENS')
    ?? optionalIntegerEnv('MODEL_MAX_TOKENS')
    ?? DEFAULT_EXAMPLE_MAX_TOKENS
  const maxTurns = args.maxTurns ?? optionalIntegerEnv('AGENT_MAX_TURNS') ?? DEFAULT_EXAMPLE_MAX_TURNS
  const webSearch = resolveWebSearchConfig(prefix)
  const thinking = resolveThinkingConfig(prefix)

  return {
    provider,
    apiFormat,
    baseURL,
    apiKey: apiKeyConfig?.value,
    apiKeySource: apiKeyConfig?.key,
    model,
    runtimeCwd,
    cwd,
    sessionStore,
    resumeSessionId: args.resumeSessionId,
    resume: !args.newSession,
    listSessions: Boolean(args.listSessions),
    envFile,
    localSelectionFile,
    localSelectionSaved,
    logFile,
    maxTurns,
    maxTokens,
    maxTokensField: parseMaxTokensField(optionalEnv('MODEL_MAX_TOKENS_FIELD')),
    webSearch,
    thinking,
    logModelStreamRaw: booleanEnv('MODEL_LOG_RAW') || booleanEnv('DEBUG_MODEL_LOG_RAW'),
    allowAllPermissions: Boolean(args.allowAll) || booleanEnv('AGENT_ALLOW_ALL'),
    debugModelStream: booleanEnv('MODEL_DEBUG') || booleanEnv('DEBUG_MODEL_STREAM'),
    debugModelStreamRaw: booleanEnv('MODEL_DEBUG_RAW') || booleanEnv('DEBUG_MODEL_STREAM_RAW'),
  }
}

interface ExampleArgs {
  cwd?: string
  envFile?: string
  logFile?: string
  sessionStore?: string
  resumeSessionId?: string
  newSession?: boolean
  listSessions?: boolean
  maxTurns?: number
  provider?: string
  model?: string
  localSelectionFile?: string
  noLog?: boolean
  allowAll?: boolean
  noSaveSelection?: boolean
  help?: boolean
}

function resolveRuntimeCwd(): string {
  return path.resolve(optionalEnv('AGENT_RUNTIME_CWD') ?? process.env.INIT_CWD ?? process.cwd())
}

async function loadEnvLocal(runtimeCwd: string, envFileArg?: string): Promise<string | undefined> {
  const envFileValue = envFileArg ?? env('ENV_FILE', '.env.local')
  const envFile = path.isAbsolute(envFileValue)
    ? envFileValue
    : path.resolve(runtimeCwd, envFileValue)
  let content: string
  try {
    content = await readFile(envFile, 'utf8')
  } catch {
    return undefined
  }
  for (const [key, value] of parseEnv(content)) {
    if (process.env[key] === undefined) process.env[key] = value
  }
  return envFile
}

function parseArgs(args: string[]): ExampleArgs {
  const parsed: ExampleArgs = {}
  for (let index = 0; index < args.length; index++) {
    const arg = args[index]
    if (arg === '--help' || arg === '-h') {
      parsed.help = true
      continue
    }
    if (arg === '--cwd' || arg === '--workspace') {
      parsed.cwd = requireValue(args, ++index, arg)
      continue
    }
    if (arg.startsWith('--cwd=')) {
      parsed.cwd = arg.slice('--cwd='.length)
      continue
    }
    if (arg.startsWith('--workspace=')) {
      parsed.cwd = arg.slice('--workspace='.length)
      continue
    }
    if (arg === '--env-file') {
      parsed.envFile = requireValue(args, ++index, arg)
      continue
    }
    if (arg.startsWith('--env-file=')) {
      parsed.envFile = arg.slice('--env-file='.length)
      continue
    }
    if (arg === '--provider') {
      parsed.provider = requireValue(args, ++index, arg)
      continue
    }
    if (arg.startsWith('--provider=')) {
      parsed.provider = arg.slice('--provider='.length)
      continue
    }
    if (arg === '--model' || arg === '-m') {
      parsed.model = requireValue(args, ++index, arg)
      continue
    }
    if (arg.startsWith('--model=')) {
      parsed.model = arg.slice('--model='.length)
      continue
    }
    if (arg === '--selection-file') {
      parsed.localSelectionFile = requireValue(args, ++index, arg)
      continue
    }
    if (arg.startsWith('--selection-file=')) {
      parsed.localSelectionFile = arg.slice('--selection-file='.length)
      continue
    }
    if (arg === '--no-save-selection') {
      parsed.noSaveSelection = true
      continue
    }
    if (arg === '--session-store') {
      parsed.sessionStore = requireValue(args, ++index, arg)
      continue
    }
    if (arg.startsWith('--session-store=')) {
      parsed.sessionStore = arg.slice('--session-store='.length)
      continue
    }
    if (arg === '--new-session') {
      parsed.newSession = true
      continue
    }
    if (arg === '--resume') {
      parsed.resumeSessionId = requireValue(args, ++index, arg)
      continue
    }
    if (arg.startsWith('--resume=')) {
      parsed.resumeSessionId = arg.slice('--resume='.length)
      continue
    }
    if (arg === '--list-sessions') {
      parsed.listSessions = true
      continue
    }
    if (arg === '--log-file') {
      parsed.logFile = requireValue(args, ++index, arg)
      continue
    }
    if (arg.startsWith('--log-file=')) {
      parsed.logFile = arg.slice('--log-file='.length)
      continue
    }
    if (arg === '--max-turns') {
      parsed.maxTurns = parsePositiveInteger(requireValue(args, ++index, arg), arg)
      continue
    }
    if (arg.startsWith('--max-turns=')) {
      parsed.maxTurns = parsePositiveInteger(arg.slice('--max-turns='.length), '--max-turns')
      continue
    }
    if (arg === '--no-log') {
      parsed.noLog = true
      continue
    }
    if (arg === '--allow-all' || arg === '--yes' || arg === '-y') {
      parsed.allowAll = true
      continue
    }
    throw new Error(`Unknown argument: ${arg}`)
  }
  return parsed
}

function requireValue(args: string[], index: number, flag: string): string {
  const value = args[index]
  if (!value || value.startsWith('--')) throw new Error(`Missing value for ${flag}`)
  return value
}

function printHelp(): void {
  console.log(`Usage: pnpm run example:basic -- [options]

Options:
  --cwd <path>          Workspace directory the agent can read/write.
  --workspace <path>    Alias for --cwd.
  --env-file <path>     Env file to load. Defaults to .env.local.
  --provider <name>     Provider key, for example qwen. Saved locally by default.
  -m, --model <name>    Model id. Saved locally by default.
  --selection-file <path>
                        Local provider/model selection file.
                        Defaults to ./${DEFAULT_LOCAL_SELECTION_FILE}.
  --no-save-selection   Do not persist --provider or --model.
  --new-session         Start a fresh conversation instead of resuming latest.
  --resume <sessionId>  Resume a specific session from local storage.
  --list-sessions       List resumable sessions for the selected workspace and exit.
  --session-store <path>
                        Local session storage directory.
                        Defaults to ./.agent-runtime/sessions.
  --max-turns <count>   Maximum model/tool loop turns per user input.
                        Defaults to ${DEFAULT_EXAMPLE_MAX_TURNS}.
  --log-file <path>     JSONL event/model log file. Defaults to ./logs/basic-chat-*.jsonl.
  --no-log              Disable the default JSONL log file.
  -y, --yes, --allow-all
                        Allow all permission requests for this process.
  -h, --help            Show this help.

Environment:
  AGENT_CWD             Workspace directory fallback when --cwd is omitted.
                        Defaults to ./agent-workspace.
  AI_PROVIDER           Provider key, for example centit.
                        Overridden by saved local selection or --provider.
  <PROVIDER>_BASE_URL   Provider base URL.
  <PROVIDER>_API_KEY    Provider API key.
  <PROVIDER>_API_FORMAT or MODEL_API_FORMAT
                        openai or anthropic. Defaults to openai.
  <PROVIDER>_BLOCK_MODEL or <PROVIDER>_MODELS
                        Model selection, overridden by saved local selection or --model.
  AGENT_SELECTION_FILE  Override local provider/model selection file.
  AGENT_SESSION_STORE   Override local session storage directory.
  AGENT_MAX_TURNS       Maximum model/tool loop turns per user input.
                        Defaults to ${DEFAULT_EXAMPLE_MAX_TURNS}.
  AGENT_LOG_FILE        Override the JSONL log file path.
  AGENT_LOG=0           Disable the default JSONL log file.
  <PROVIDER>_MAX_TOKENS, OPENAI_MAX_TOKENS, or MODEL_MAX_TOKENS
                        Model output token limit. Defaults to ${DEFAULT_EXAMPLE_MAX_TOKENS}.
  MODEL_MAX_TOKENS_FIELD
                        max_tokens or max_completion_tokens. Defaults to max_tokens.
  MODEL_WEB_SEARCH      off, auto, chat_enable_search, or responses_web_search.
                        Can be overridden by <PROVIDER>_WEB_SEARCH.
  MODEL_WEB_SEARCH_FORCE
                        Set forced_search for providers that support it.
  MODEL_WEB_SEARCH_OPTIONS
                        JSON object merged into search_options.
  MODEL_THINKING        off, status, provider-blocks, auto, adaptive, or enabled.
                        Can be overridden by <PROVIDER>_THINKING.
  MODEL_THINKING_EFFORT low, medium, high, max, auto, or off.
                        Can be overridden by <PROVIDER>_THINKING_EFFORT.
                        CLAUDE_CODE_EFFORT_LEVEL is also accepted.
  MAX_THINKING_TOKENS   Anthropic-compatible explicit thinking budget.
                        Set to 0 to disable provider thinking.
  MODEL_LOG_RAW=1       Include raw provider stream chunks in the JSONL log file.
  AGENT_ALLOW_ALL=1     Allow all permission requests for this process.
`)
}

function resolveLogFile(args: ExampleArgs, runtimeCwd: string): string | undefined {
  if (args.noLog || falseEnv('AGENT_LOG')) return undefined
  const configured = args.logFile ?? optionalEnv('AGENT_LOG_FILE')
  if (configured) return path.resolve(configured)
  return path.join(runtimeCwd, 'logs', `basic-chat-${timestampForFile(new Date())}.jsonl`)
}

interface LocalSelection {
  provider?: string
  models?: Record<string, string>
}

function resolveLocalSelectionFile(args: ExampleArgs, runtimeCwd: string): string {
  const configured =
    args.localSelectionFile ?? optionalEnv('AGENT_SELECTION_FILE') ?? DEFAULT_LOCAL_SELECTION_FILE
  return path.resolve(runtimeCwd, configured)
}

async function loadLocalSelection(filePath: string): Promise<LocalSelection> {
  let content: string
  try {
    content = await readFile(filePath, 'utf8')
  } catch {
    return {}
  }
  let parsed: unknown
  try {
    parsed = JSON.parse(content)
  } catch (error) {
    throw new Error(
      `Invalid local selection file ${filePath}: ${error instanceof Error ? error.message : String(error)}`,
    )
  }
  if (!parsed || typeof parsed !== 'object') return {}
  const value = parsed as Record<string, unknown>
  return {
    provider: typeof value.provider === 'string' && value.provider ? value.provider : undefined,
    models: normalizeModelSelection(value.models),
  }
}

async function saveLocalSelection(
  filePath: string,
  current: LocalSelection,
  provider: string,
  model: string,
): Promise<boolean> {
  const next: LocalSelection = {
    ...current,
    provider,
    models: {
      ...(current.models ?? {}),
      [provider]: model,
    },
  }
  await mkdir(path.dirname(filePath), { recursive: true })
  await writeFile(filePath, `${JSON.stringify(next, null, 2)}\n`, 'utf8')
  return true
}

function normalizeModelSelection(value: unknown): Record<string, string> | undefined {
  if (!value || typeof value !== 'object') return undefined
  const out: Record<string, string> = {}
  for (const [provider, model] of Object.entries(value)) {
    if (typeof model === 'string' && model) out[provider] = model
  }
  return Object.keys(out).length > 0 ? out : undefined
}

function timestampForFile(date: Date): string {
  return date.toISOString().replace(/[:.]/g, '-')
}

function parseEnv(content: string): Array<[string, string]> {
  const entries: Array<[string, string]> = []
  for (const rawLine of content.replace(/\r\n/g, '\n').split('\n')) {
    const line = rawLine.trim()
    if (!line || line.startsWith('#')) continue
    const normalized = line.startsWith('export ') ? line.slice(7).trim() : line
    const index = normalized.indexOf('=')
    if (index <= 0) continue
    const key = normalized.slice(0, index).trim()
    const value = parseEnvValue(normalized.slice(index + 1).trim())
    if (/^[A-Za-z_][A-Za-z0-9_]*$/.test(key)) entries.push([key, value])
  }
  return entries
}

function parseEnvValue(value: string): string {
  if (value.startsWith('"')) return parseDoubleQuoted(value)
  if (value.startsWith("'")) return parseSingleQuoted(value)
  const commentIndex = value.indexOf(' #')
  return (commentIndex === -1 ? value : value.slice(0, commentIndex)).trim()
}

function parseDoubleQuoted(value: string): string {
  const end = findClosingQuote(value, '"')
  const body = end === -1 ? value.slice(1) : value.slice(1, end)
  return body
    .replace(/\\n/g, '\n')
    .replace(/\\r/g, '\r')
    .replace(/\\t/g, '\t')
    .replace(/\\"/g, '"')
    .replace(/\\\\/g, '\\')
}

function parseSingleQuoted(value: string): string {
  const end = findClosingQuote(value, "'")
  return end === -1 ? value.slice(1) : value.slice(1, end)
}

function findClosingQuote(value: string, quote: '"' | "'"): number {
  for (let index = 1; index < value.length; index++) {
    if (value[index] === quote && value[index - 1] !== '\\') return index
  }
  return -1
}

function providerPrefix(provider: string): string {
  return provider.replace(/[^A-Za-z0-9]/g, '_').toUpperCase()
}

function env(name: string, fallback: string): string {
  return optionalEnv(name) ?? fallback
}

function envFromArgs(value: string | undefined, name: string, fallback: string): string {
  return value ?? env(name, fallback)
}

function optionalEnv(name: string): string | undefined {
  const value = process.env[name]
  return value && value.length > 0 ? value : undefined
}

function firstConfiguredEnv(keys: string[]): { key: string; value: string } | undefined {
  for (const key of keys) {
    const value = optionalEnv(key)
    if (value) return { key, value }
  }
  return undefined
}

function booleanEnv(name: string): boolean {
  const value = optionalEnv(name)?.toLowerCase()
  return value === '1' || value === 'true' || value === 'yes' || value === 'on'
}

function falseEnv(name: string): boolean {
  const value = optionalEnv(name)?.toLowerCase()
  return value === '0' || value === 'false' || value === 'no' || value === 'off'
}

function optionalBooleanEnv(name: string): boolean | undefined {
  if (booleanEnv(name)) return true
  if (falseEnv(name)) return false
  return undefined
}

function resolveWebSearchConfig(prefix: string): ExampleWebSearchConfig | undefined {
  const modeValue = optionalEnv(`${prefix}_WEB_SEARCH`) ?? optionalEnv('MODEL_WEB_SEARCH')
  if (!modeValue || isOffValue(modeValue)) return undefined
  const mode = parseWebSearchMode(modeValue)
  const forcedSearch =
    optionalBooleanEnv(`${prefix}_WEB_SEARCH_FORCE`) ??
    optionalBooleanEnv('MODEL_WEB_SEARCH_FORCE')
  const searchOptions =
    parseJsonObjectEnv(`${prefix}_WEB_SEARCH_OPTIONS`) ??
    parseJsonObjectEnv('MODEL_WEB_SEARCH_OPTIONS')
  return {
    enabled: true,
    ...(mode ? { mode } : {}),
    ...(forcedSearch !== undefined ? { forcedSearch } : {}),
    ...(searchOptions ? { searchOptions } : {}),
  }
}

function resolveThinkingConfig(prefix: string): ExampleThinkingConfig | undefined {
  const modeConfig = parseThinkingConfigValue(
    optionalEnv(`${prefix}_THINKING`) ?? optionalEnv('MODEL_THINKING'),
  )
  const effort = parseThinkingEffort(
    optionalEnv(`${prefix}_THINKING_EFFORT`) ??
      optionalEnv('MODEL_THINKING_EFFORT') ??
      optionalEnv('CLAUDE_CODE_EFFORT_LEVEL'),
  )
  const budgetTokens =
    optionalNonNegativeIntegerEnv(`${prefix}_MAX_THINKING_TOKENS`) ??
    optionalNonNegativeIntegerEnv(`${prefix}_THINKING_BUDGET_TOKENS`) ??
    optionalNonNegativeIntegerEnv('MODEL_MAX_THINKING_TOKENS') ??
    optionalNonNegativeIntegerEnv('MODEL_THINKING_BUDGET_TOKENS') ??
    optionalNonNegativeIntegerEnv('MAX_THINKING_TOKENS')
  const config: ExampleThinkingConfig = { ...modeConfig }
  if (effort) config.effort = effort
  if (budgetTokens !== undefined) {
    if (budgetTokens === 0) {
      config.mode = 'none'
      config.enabled = false
      config.type = 'disabled'
    } else {
      config.mode ??= 'provider-blocks'
      config.enabled = true
      config.type = 'enabled'
      config.budgetTokens = budgetTokens
    }
  }
  return Object.keys(config).length > 0 ? config : undefined
}

function parseThinkingConfigValue(value: string | undefined): ExampleThinkingConfig {
  if (!value) return {}
  const normalized = value.trim().toLowerCase()
  if (normalized === '0' || normalized === 'false' || normalized === 'no' ||
    normalized === 'off' || normalized === 'none' || normalized === 'disabled') {
    return { mode: 'none', enabled: false, type: 'disabled' }
  }
  if (normalized === 'status') return { mode: 'status' }
  if (normalized === '1' || normalized === 'true' || normalized === 'yes' ||
    normalized === 'on' || normalized === 'provider-blocks' || normalized === 'blocks') {
    return { mode: 'provider-blocks' }
  }
  if (normalized === 'auto') {
    return { mode: 'provider-blocks', enabled: true }
  }
  if (normalized === 'adaptive') {
    return { mode: 'provider-blocks', enabled: true, type: 'adaptive' }
  }
  if (normalized === 'enabled' || normalized === 'budget') {
    return { mode: 'provider-blocks', enabled: true, type: 'enabled' }
  }
  throw new Error('MODEL_THINKING must be off, status, provider-blocks, auto, adaptive, or enabled.')
}

function parseThinkingEffort(value: string | undefined): ExampleThinkingEffort | undefined {
  if (!value) return undefined
  const normalized = value.trim().toLowerCase()
  if (normalized === 'unset' || normalized === 'auto' || isOffValue(normalized)) return undefined
  if (normalized === 'low' || normalized === 'medium' || normalized === 'high' || normalized === 'max') {
    return normalized
  }
  throw new Error('MODEL_THINKING_EFFORT must be low, medium, high, max, auto, or off.')
}

function parseWebSearchMode(value: string): ExampleWebSearchMode | undefined {
  const normalized = value.trim().toLowerCase()
  if (normalized === '1' || normalized === 'true' || normalized === 'yes' || normalized === 'on') return 'auto'
  if (normalized === 'auto' || normalized === 'chat_enable_search' || normalized === 'responses_web_search') {
    return normalized
  }
  throw new Error('MODEL_WEB_SEARCH must be off, auto, chat_enable_search, or responses_web_search.')
}

function isOffValue(value: string): boolean {
  const normalized = value.trim().toLowerCase()
  return normalized === '0' || normalized === 'false' || normalized === 'no' || normalized === 'off'
}

function parseJsonObjectEnv(name: string): Record<string, unknown> | undefined {
  const value = optionalEnv(name)
  if (!value) return undefined
  let parsed: unknown
  try {
    parsed = JSON.parse(value)
  } catch (error) {
    throw new Error(`${name} must be a JSON object: ${error instanceof Error ? error.message : String(error)}`)
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error(`${name} must be a JSON object.`)
  }
  return parsed as Record<string, unknown>
}

function optionalIntegerEnv(name: string): number | undefined {
  const value = optionalEnv(name)
  if (!value) return undefined
  return parsePositiveInteger(value, name)
}

function optionalNonNegativeIntegerEnv(name: string): number | undefined {
  const value = optionalEnv(name)
  if (!value) return undefined
  const parsed = Number(value)
  if (!Number.isInteger(parsed) || parsed < 0) {
    throw new Error(`${name} must be a non-negative integer.`)
  }
  return parsed
}

function parsePositiveInteger(value: string, label: string): number {
  const parsed = Number(value)
  if (!Number.isInteger(parsed) || parsed <= 0) {
    throw new Error(`${label} must be a positive integer.`)
  }
  return parsed
}

function parseMaxTokensField(value: string | undefined): 'max_tokens' | 'max_completion_tokens' {
  if (!value) return 'max_tokens'
  if (value === 'max_tokens' || value === 'max_completion_tokens') return value
  throw new Error('MODEL_MAX_TOKENS_FIELD must be max_tokens or max_completion_tokens.')
}

function parseModelApiFormat(value: string | undefined): ExampleModelApiFormat {
  if (!value) return 'openai'
  const normalized = value.trim().toLowerCase()
  if (normalized === 'openai' || normalized === 'anthropic') return normalized
  throw new Error('MODEL_API_FORMAT must be openai or anthropic.')
}

function parseCsv(value: string | undefined): string[] {
  if (!value) return []
  return value
    .split(',')
    .map(item => item.trim())
    .filter(Boolean)
}

function firstCsvValue(value: string | undefined): string | undefined {
  return parseCsv(value)[0]
}
