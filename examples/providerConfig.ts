import { mkdir, readFile } from 'node:fs/promises'
import path from 'node:path'
import process from 'node:process'

export interface ExampleProviderConfig {
  provider: string
  baseURL: string
  apiKey?: string
  model: string
  runtimeCwd: string
  cwd: string
  envFile?: string
  debugModelStream: boolean
  debugModelStreamRaw: boolean
}

export async function loadExampleProviderConfig(): Promise<ExampleProviderConfig> {
  const args = parseArgs(process.argv.slice(2))
  if (args.help) {
    printHelp()
    process.exit(0)
  }
  const envFile = await loadEnvLocal(args.envFile)
  const provider = env('AI_PROVIDER', 'openai').trim()
  const configuredProviders = parseCsv(process.env.AI_PROVIDERS)
  if (configuredProviders.length > 0 && !configuredProviders.includes(provider)) {
    throw new Error(
      `AI_PROVIDER=${provider} is not listed in AI_PROVIDERS=${configuredProviders.join(',')}.`,
    )
  }

  const prefix = providerPrefix(provider)
  const baseURL = env(`${prefix}_BASE_URL`, env('OPENAI_BASE_URL', 'https://api.openai.com/v1'))
  const apiKey = optionalEnv(`${prefix}_API_KEY`) ?? optionalEnv('OPENAI_API_KEY')
  const model =
    optionalEnv(`${prefix}_BLOCK_MODEL`) ??
    optionalEnv(`${prefix}_PLANNER_MODEL`) ??
    optionalEnv(`${prefix}_MODEL`) ??
    firstCsvValue(process.env[`${prefix}_MODELS`]) ??
    optionalEnv('OPENAI_MODEL')

  if (!model) {
    const modelKeys = [
      `${prefix}_BLOCK_MODEL`,
      `${prefix}_PLANNER_MODEL`,
      `${prefix}_MODEL`,
      `${prefix}_MODELS`,
      'OPENAI_MODEL',
    ].filter((key, index, keys) => keys.indexOf(key) === index)
    throw new Error(
      [
        `Missing model for AI_PROVIDER=${provider}.`,
        `Set ${modelKeys.join(', ')}.`,
      ].join(' '),
    )
  }

  const runtimeCwd = process.cwd()
  const cwd = path.resolve(envFromArgs(args.cwd, 'AGENT_CWD', path.join(runtimeCwd, 'agent-workspace')))
  await mkdir(cwd, { recursive: true })

  return {
    provider,
    baseURL,
    apiKey,
    model,
    runtimeCwd,
    cwd,
    envFile,
    debugModelStream: booleanEnv('MODEL_DEBUG') || booleanEnv('DEBUG_MODEL_STREAM'),
    debugModelStreamRaw: booleanEnv('MODEL_DEBUG_RAW') || booleanEnv('DEBUG_MODEL_STREAM_RAW'),
  }
}

interface ExampleArgs {
  cwd?: string
  envFile?: string
  help?: boolean
}

async function loadEnvLocal(envFileArg?: string): Promise<string | undefined> {
  const envFile = path.resolve(process.cwd(), envFileArg ?? env('ENV_FILE', '.env.local'))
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
  -h, --help            Show this help.

Environment:
  AGENT_CWD             Workspace directory fallback when --cwd is omitted.
                        Defaults to ./agent-workspace.
  AI_PROVIDER           Provider key, for example centit.
  <PROVIDER>_BASE_URL   OpenAI-compatible base URL.
  <PROVIDER>_API_KEY    Provider API key.
  <PROVIDER>_BLOCK_MODEL or <PROVIDER>_MODELS
                        Model selection.
`)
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

function booleanEnv(name: string): boolean {
  const value = optionalEnv(name)?.toLowerCase()
  return value === '1' || value === 'true' || value === 'yes' || value === 'on'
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
