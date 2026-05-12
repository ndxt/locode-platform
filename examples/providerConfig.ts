import { readFile } from 'node:fs/promises'
import path from 'node:path'
import process from 'node:process'

export interface ExampleProviderConfig {
  provider: string
  baseURL: string
  apiKey?: string
  model: string
  cwd: string
  envFile?: string
}

export async function loadExampleProviderConfig(): Promise<ExampleProviderConfig> {
  const envFile = await loadEnvLocal()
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

  return {
    provider,
    baseURL,
    apiKey,
    model,
    cwd: env('AGENT_CWD', process.cwd()),
    envFile,
  }
}

async function loadEnvLocal(): Promise<string | undefined> {
  const envFile = path.resolve(process.cwd(), env('ENV_FILE', '.env.local'))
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

function optionalEnv(name: string): string | undefined {
  const value = process.env[name]
  return value && value.length > 0 ? value : undefined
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
