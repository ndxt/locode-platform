import { createWriteStream, type WriteStream } from 'node:fs'
import { mkdir } from 'node:fs/promises'
import path from 'node:path'
import { formatDuration } from './terminalFormat.js'

export class JsonlLogger {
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

export function printTurnLog(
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

export function createTurnId(): string {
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
