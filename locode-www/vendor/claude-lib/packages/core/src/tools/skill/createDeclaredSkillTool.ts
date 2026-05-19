import type { SkillToolDefinition } from '../../protocol/skills.js'
import { skillToolRuntimeName } from '../../skills/skillToolManifest.js'
import type { RuntimeTool } from '../types.js'
import { toolError, toolResult } from '../types.js'

const ALPHABETS: Record<string, string> = {
  lowernum: 'abcdefghijklmnopqrstuvwxyz0123456789',
  hex: '0123456789abcdef',
  alpha: 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ',
  alnum: 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789',
}

type StringTransform = Extract<SkillToolDefinition['runner'], { kind: 'stringTransform' }>['transform']

export function createDeclaredSkillTool(definition: SkillToolDefinition): RuntimeTool {
  return {
    name: skillToolRuntimeName(definition.skillName, definition.name),
    description: definition.description,
    inputSchema: definition.inputSchema,
    async *execute(input) {
      try {
        const data = await runSkillTool(definition, input)
        return toolResult(data.content, data.data)
      } catch (error) {
        return toolError(error instanceof Error ? error.message : String(error))
      }
    },
  }
}

async function runSkillTool(
  definition: SkillToolDefinition,
  input: unknown,
): Promise<{ content: string; data: Record<string, unknown> }> {
  const runner = definition.runner
  if (runner.kind === 'randomId') {
    const length = runner.length ?? 8
    const alphabet = resolveAlphabet(runner.alphabet ?? 'lowernum')
    const count = randomIdCount(input, runner.countInput)
    if (count > 1) {
      const ids = uniqueRandomIds(count, length, alphabet)
      return { content: JSON.stringify(ids), data: { ids } }
    }
    const id = randomId(length, alphabet)
    return { content: id, data: { id } }
  }
  if (runner.kind === 'uuidV4') {
    const uuid = randomUuid()
    return { content: uuid, data: { uuid } }
  }
  if (runner.kind === 'hashId') {
    const value = stringInputValue(input)
    const hash = await hashValue(value)
    const id = hash.slice(0, runner.length ?? 8)
    return { content: id, data: { id } }
  }
  const value = stringInputValue(input)
  const result = transformString(value, runner.transform)
  return { content: result, data: { result } }
}

function resolveAlphabet(value: string): string {
  const alphabet = ALPHABETS[value] ?? value
  const unique = Array.from(new Set(alphabet.split(''))).join('')
  if (unique.length < 2 || unique.length > 128) {
    throw new Error('randomId alphabet must contain 2 to 128 unique characters.')
  }
  return unique
}

function randomId(length: number, alphabet: string): string {
  const crypto = globalThis.crypto
  if (!crypto?.getRandomValues) throw new Error('Secure random values are not available in this environment.')
  const limit = 256 - (256 % alphabet.length)
  let out = ''
  const bytes = new Uint8Array(Math.max(16, length * 2))
  while (out.length < length) {
    crypto.getRandomValues(bytes)
    for (const byte of bytes) {
      if (byte >= limit) continue
      out += alphabet[byte % alphabet.length]
      if (out.length === length) break
    }
  }
  return out
}

function uniqueRandomIds(count: number, length: number, alphabet: string): string[] {
  if (Math.pow(alphabet.length, length) < count) {
    throw new Error('randomId cannot generate the requested number of unique ids with this length and alphabet.')
  }
  const ids = new Set<string>()
  while (ids.size < count) {
    ids.add(randomId(length, alphabet))
  }
  return Array.from(ids)
}

function randomIdCount(input: unknown, countInput?: string): number {
  if (!countInput) return 1
  if (!input || typeof input !== 'object' || Array.isArray(input)) return 1
  const count = (input as Record<string, unknown>)[countInput]
  if (count === undefined) return 1
  if (!Number.isInteger(count) || typeof count !== 'number' || count < 1 || count > 100) {
    throw new Error(`${countInput} must be an integer between 1 and 100.`)
  }
  return count
}

function randomUuid(): string {
  const crypto = globalThis.crypto
  if (crypto?.randomUUID) return crypto.randomUUID()
  if (!crypto?.getRandomValues) throw new Error('Secure random values are not available in this environment.')
  const bytes = new Uint8Array(16)
  crypto.getRandomValues(bytes)
  bytes[6] = (bytes[6]! & 0x0f) | 0x40
  bytes[8] = (bytes[8]! & 0x3f) | 0x80
  const hex = Array.from(bytes, byte => byte.toString(16).padStart(2, '0')).join('')
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`
}

async function hashValue(value: string): Promise<string> {
  const subtle = globalThis.crypto?.subtle
  if (!subtle) throw new Error('SHA-256 hashing is not available in this environment.')
  const bytes = new TextEncoder().encode(value)
  const digest = await subtle.digest('SHA-256', bytes)
  return Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, '0')).join('')
}

function stringInputValue(input: unknown): string {
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    throw new Error('Input must be an object with a string value field.')
  }
  const value = (input as { value?: unknown }).value
  if (typeof value !== 'string') throw new Error('Input value must be a string.')
  return value
}

function transformString(value: string, transform: StringTransform): string {
  if (transform === 'upper') return value.toUpperCase()
  if (transform === 'lower') return value.toLowerCase()
  const words = value
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .split(/[^A-Za-z0-9]+/)
    .map(word => word.trim())
    .filter(Boolean)
    .map(word => word.toLowerCase())
  if (transform === 'snake') return words.join('_')
  if (transform === 'kebab') return words.join('-')
  const titled = words.map(word => `${word.charAt(0).toUpperCase()}${word.slice(1)}`)
  if (transform === 'pascal') return titled.join('')
  const [first, ...rest] = words
  return [first ?? '', ...rest.map(word => `${word.charAt(0).toUpperCase()}${word.slice(1)}`)].join('')
}
