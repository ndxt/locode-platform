import { appendFile, mkdir, readFile, writeFile } from 'node:fs/promises'
import path from 'node:path'
import type { RuntimeMessage } from '../protocol/events.js'
import type {
  ListSessionsOptions,
  StorageAdapter,
  StoredSessionSummary,
  TranscriptMetadata,
} from './types.js'

export function createMemoryStorageAdapter(): StorageAdapter {
  const transcripts = new Map<string, RuntimeMessage[]>()
  const sidechains = new Map<string, RuntimeMessage[]>()
  const metadata = new Map<string, Record<string, unknown>>()
  const summaries = new Map<string, StoredSessionSummary>()

  async function writeTranscript(
    sessionId: string,
    messages: RuntimeMessage[],
    value: TranscriptMetadata = {},
  ): Promise<void> {
    const nextMessages = cloneMessages(messages)
    transcripts.set(sessionId, nextMessages)
    summaries.set(sessionId, buildSessionSummary(sessionId, nextMessages, value, summaries.get(sessionId)))
  }

  return {
    writeTranscript,
    async appendTranscript(sessionId, messages) {
      await writeTranscript(sessionId, [...(transcripts.get(sessionId) ?? []), ...messages])
    },
    async readTranscript(sessionId) {
      return cloneMessages(transcripts.get(sessionId) ?? [])
    },
    async listSessions(options = {}) {
      return filterAndSortSessions([...summaries.values()], options)
    },
    async getLatestSession(options = {}) {
      return filterAndSortSessions([...summaries.values()], options)[0]
    },
    async appendSidechainTranscript(agentId, messages) {
      sidechains.set(agentId, [...(sidechains.get(agentId) ?? []), ...cloneMessages(messages)])
    },
    async readSidechainTranscript(agentId) {
      return cloneMessages(sidechains.get(agentId) ?? [])
    },
    async writeAgentMetadata(agentId, value) {
      metadata.set(agentId, { ...value })
    },
    async readAgentMetadata(agentId) {
      const value = metadata.get(agentId)
      return value ? { ...value } : undefined
    },
  }
}

export interface LocalStorageAdapterOptions {
  rootDir: string
  jsonl?: boolean
  snapshotEveryMessages?: number
}

export type LocalStorageAdapter = StorageAdapter &
  Required<Pick<StorageAdapter, 'writeTranscript' | 'listSessions' | 'getLatestSession'>>

interface LocalIndexFile {
  version: 1
  lastSessionId?: string
  sessions: StoredSessionSummary[]
}

interface LocalTranscriptFile {
  version: 1
  sessionId: string
  metadata: StoredSessionSummary
  messages: RuntimeMessage[]
}

export function createLocalStorageAdapter(options: LocalStorageAdapterOptions): LocalStorageAdapter {
  const rootDir = path.resolve(options.rootDir)
  const indexPath = path.join(rootDir, 'index.json')
  const sidechainDir = path.join(rootDir, 'sidechains')
  const metadataDir = path.join(rootDir, 'agent-metadata')
  const jsonlDir = path.join(rootDir, 'jsonl')
  const writeJsonl = options.jsonl !== false
  const snapshotEveryMessages = Math.max(1, options.snapshotEveryMessages ?? 50)

  async function writeTranscript(
    sessionId: string,
    messages: RuntimeMessage[],
    metadata: TranscriptMetadata = {},
  ): Promise<void> {
    const index = await readIndex(indexPath)
    const existing = index.sessions.find(session => session.sessionId === sessionId)
    const existingTranscript = await readTranscriptFile(sessionFilePath(rootDir, sessionId))
    const nextMessages = cloneMessages(messages)
    const summary = buildSessionSummary(sessionId, nextMessages, metadata, existing)
    const sessionFile: LocalTranscriptFile = {
      version: 1,
      sessionId,
      metadata: summary,
      messages: nextMessages,
    }

    await mkdir(rootDir, { recursive: true })
    await writeJsonFile(sessionFilePath(rootDir, sessionId), sessionFile)
    if (writeJsonl) {
      await appendTranscriptJsonl({
        filePath: transcriptLogPath(jsonlDir, sessionId),
        sessionId,
        messages: nextMessages,
        previousMessages: existingTranscript?.messages ?? [],
        metadata: summary,
        snapshotEveryMessages,
      })
    }

    const nextSessions = [
      summary,
      ...index.sessions.filter(session => session.sessionId !== sessionId),
    ].sort(compareSessionsByUpdatedAtDesc)
    await writeJsonFile(indexPath, {
      version: 1,
      lastSessionId: sessionId,
      sessions: nextSessions,
    } satisfies LocalIndexFile)
  }

  return {
    writeTranscript,
    async appendTranscript(sessionId, messages) {
      const existing = await readTranscriptFile(sessionFilePath(rootDir, sessionId))
      await writeTranscript(
        sessionId,
        [...(existing?.messages ?? []), ...messages],
        existing ? transcriptMetadataFromSummary(existing.metadata) : undefined,
      )
    },
    async readTranscript(sessionId) {
      const transcript = await readTranscriptFile(sessionFilePath(rootDir, sessionId))
      return cloneMessages(transcript?.messages ?? [])
    },
    async listSessions(options = {}) {
      const index = await readIndex(indexPath)
      return filterAndSortSessions(index.sessions, options)
    },
    async getLatestSession(options = {}) {
      const index = await readIndex(indexPath)
      return filterAndSortSessions(index.sessions, options)[0]
    },
    async appendSidechainTranscript(agentId, messages) {
      const filePath = path.join(sidechainDir, `${safeFileName(agentId)}.json`)
      const existing = await readMessageFile(filePath)
      await writeJsonFile(filePath, [...existing, ...cloneMessages(messages)])
    },
    async readSidechainTranscript(agentId) {
      return readMessageFile(path.join(sidechainDir, `${safeFileName(agentId)}.json`))
    },
    async writeAgentMetadata(agentId, value) {
      await writeJsonFile(path.join(metadataDir, `${safeFileName(agentId)}.json`), value)
    },
    async readAgentMetadata(agentId) {
      return readObjectFile(path.join(metadataDir, `${safeFileName(agentId)}.json`))
    },
  }
}

function buildSessionSummary(
  sessionId: string,
  messages: RuntimeMessage[],
  metadata: TranscriptMetadata,
  existing?: StoredSessionSummary,
): StoredSessionSummary {
  const now = new Date().toISOString()
  const userPrompts = messages
    .filter(message => message.role === 'user' && message.metadata?.runtime !== 'max_output_tokens_recovery')
    .map(message => trimPrompt(message.content))
    .filter(Boolean)

  const mergedMetadata: TranscriptMetadata = {
    ...(existing?.metadata ?? {}),
    ...metadata,
  }
  const summary: StoredSessionSummary = {
    sessionId,
    cwd: stringValue(metadata.cwd) ?? existing?.cwd,
    createdAt: existing?.createdAt ?? now,
    updatedAt: now,
    firstPrompt: existing?.firstPrompt ?? userPrompts[0],
    lastPrompt: userPrompts[userPrompts.length - 1] ?? existing?.lastPrompt,
    messageCount: messages.length,
    model: stringValue(metadata.model) ?? existing?.model,
    provider: stringValue(metadata.provider) ?? existing?.provider,
    metadata: mergedMetadata,
  }
  return summary
}

function transcriptMetadataFromSummary(summary: StoredSessionSummary): TranscriptMetadata {
  return {
    ...(summary.metadata ?? {}),
    cwd: summary.cwd,
    model: summary.model,
    provider: summary.provider,
  }
}

function cloneMessages(messages: RuntimeMessage[]): RuntimeMessage[] {
  return messages.map(message => ({
    ...message,
    contentBlocks: message.contentBlocks?.map(block => ({ ...block })),
    toolCalls: message.toolCalls?.map(call => ({ ...call })),
    metadata: message.metadata ? { ...message.metadata } : undefined,
  }))
}

function trimPrompt(content: string): string {
  const normalized = content.replace(/\s+/g, ' ').trim()
  return normalized.length > 120 ? `${normalized.slice(0, 117)}...` : normalized
}

function filterAndSortSessions(
  sessions: StoredSessionSummary[],
  options: ListSessionsOptions,
): StoredSessionSummary[] {
  const cwdKey = options.cwd ? normalizePathKey(options.cwd) : undefined
  return sessions
    .filter(session => !cwdKey || (session.cwd && normalizePathKey(session.cwd) === cwdKey))
    .sort(compareSessionsByUpdatedAtDesc)
    .map(session => ({
      ...session,
      metadata: session.metadata ? { ...session.metadata } : undefined,
    }))
}

function compareSessionsByUpdatedAtDesc(a: StoredSessionSummary, b: StoredSessionSummary): number {
  return Date.parse(b.updatedAt) - Date.parse(a.updatedAt)
}

function normalizePathKey(value: string): string {
  return path.resolve(value).toLowerCase()
}

function stringValue(value: unknown): string | undefined {
  return typeof value === 'string' && value.length > 0 ? value : undefined
}

function sessionFilePath(rootDir: string, sessionId: string): string {
  return path.join(rootDir, `${safeFileName(sessionId)}.json`)
}

function transcriptLogPath(rootDir: string, sessionId: string): string {
  return path.join(rootDir, `${safeFileName(sessionId)}.jsonl`)
}

function safeFileName(value: string): string {
  return value.replace(/[^A-Za-z0-9_.-]/g, '_')
}

async function readIndex(filePath: string): Promise<LocalIndexFile> {
  const value = await readJsonFile(filePath)
  if (!value || typeof value !== 'object') return { version: 1, sessions: [] }
  const sessions = Array.isArray((value as { sessions?: unknown }).sessions)
    ? (value as { sessions: unknown[] }).sessions.filter(isStoredSessionSummary)
    : []
  const lastSessionId = stringValue((value as { lastSessionId?: unknown }).lastSessionId)
  return lastSessionId
    ? { version: 1, lastSessionId, sessions }
    : { version: 1, sessions }
}

async function readTranscriptFile(filePath: string): Promise<LocalTranscriptFile | undefined> {
  const value = await readJsonFile(filePath)
  if (!value || typeof value !== 'object') return undefined
  const record = value as Record<string, unknown>
  if (typeof record.sessionId !== 'string' || !Array.isArray(record.messages)) return undefined
  return {
    version: 1,
    sessionId: record.sessionId,
    metadata: isStoredSessionSummary(record.metadata)
      ? record.metadata
      : buildSessionSummary(record.sessionId, [], {}),
    messages: record.messages.filter(isRuntimeMessage),
  }
}

async function readMessageFile(filePath: string): Promise<RuntimeMessage[]> {
  const value = await readJsonFile(filePath)
  return Array.isArray(value) ? cloneMessages(value.filter(isRuntimeMessage)) : []
}

async function readObjectFile(filePath: string): Promise<Record<string, unknown> | undefined> {
  const value = await readJsonFile(filePath)
  return value && typeof value === 'object' && !Array.isArray(value)
    ? { ...(value as Record<string, unknown>) }
    : undefined
}

async function readJsonFile(filePath: string): Promise<unknown> {
  let content: string
  try {
    content = await readFile(filePath, 'utf8')
  } catch {
    return undefined
  }
  return JSON.parse(content) as unknown
}

async function writeJsonFile(filePath: string, value: unknown): Promise<void> {
  await mkdir(path.dirname(filePath), { recursive: true })
  await writeFile(filePath, `${JSON.stringify(value, null, 2)}\n`, 'utf8')
}

async function appendTranscriptJsonl(input: {
  filePath: string
  sessionId: string
  messages: RuntimeMessage[]
  previousMessages: RuntimeMessage[]
  metadata: StoredSessionSummary
  snapshotEveryMessages: number
}): Promise<void> {
  const records: unknown[] = []
  const previous = input.previousMessages
  const shouldSnapshot =
    previous.length === 0 ||
    input.messages.length < previous.length ||
    !isPrefixByMessageId(previous, input.messages) ||
    input.messages.length % input.snapshotEveryMessages === 0
  if (shouldSnapshot) {
    records.push({
      type: 'snapshot',
      sessionId: input.sessionId,
      ts: new Date().toISOString(),
      metadata: input.metadata,
      messages: input.messages,
    })
  } else if (input.messages.length > previous.length) {
    for (const message of input.messages.slice(previous.length)) {
      records.push({
        type: 'message',
        sessionId: input.sessionId,
        ts: new Date().toISOString(),
        message,
      })
    }
  }
  if (records.length === 0) return
  await mkdir(path.dirname(input.filePath), { recursive: true })
  await appendFile(
    input.filePath,
    records.map(record => JSON.stringify(record)).join('\n') + '\n',
    'utf8',
  )
}

function isPrefixByMessageId(previous: RuntimeMessage[], next: RuntimeMessage[]): boolean {
  return previous.every((message, index) => next[index]?.id === message.id)
}

function isRuntimeMessage(value: unknown): value is RuntimeMessage {
  if (!value || typeof value !== 'object') return false
  const message = value as Record<string, unknown>
  return (
    typeof message.id === 'string' &&
    typeof message.role === 'string' &&
    typeof message.content === 'string'
  )
}

function isStoredSessionSummary(value: unknown): value is StoredSessionSummary {
  if (!value || typeof value !== 'object') return false
  const summary = value as Record<string, unknown>
  return (
    typeof summary.sessionId === 'string' &&
    typeof summary.createdAt === 'string' &&
    typeof summary.updatedAt === 'string' &&
    typeof summary.messageCount === 'number'
  )
}
