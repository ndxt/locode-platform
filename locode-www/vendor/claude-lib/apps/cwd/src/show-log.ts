import { readdir, readFile, stat } from 'node:fs/promises'
import path from 'node:path'
import process from 'node:process'

type LogRecord = {
  ts?: string
  type?: string
  turnId?: string
  data?: any
}

type Args = {
  file?: string
  dir: string
  tail: number
  all: boolean
  latest: boolean
  raw: boolean
  text: boolean
  types?: Set<string>
}

await main()

async function main(): Promise<void> {
  const args = parseArgs(process.argv.slice(2))
  if (args.file === '__help__') {
    printHelp()
    return
  }

  const file = args.file
    ? path.resolve(args.file)
    : await findLogFile(path.resolve(args.dir), args.latest)

  if (!file) {
    console.log(`No JSONL logs found in ${path.resolve(args.dir)}.`)
    return
  }

  const content = await readFile(file, 'utf8')
  const lines = content.split(/\r?\n/).filter(Boolean)
  if (args.raw) {
    console.log(`log: ${file}`)
    const selected = args.all ? lines : lines.slice(-args.tail)
    for (const line of selected) console.log(line)
    return
  }

  const records = lines.map(parseRecord)
  const summary = summarize(records)
  console.log(`log: ${file}`)
  console.log(`lines: ${lines.length}`)
  console.log(
    [
      `turns=${summary.turns}`,
      `runtimeEvents=${summary.runtimeEvents}`,
      `modelRequests=${summary.modelRequests}`,
      `modelInputs=${summary.modelInputs}`,
      `modelOutputs=${summary.modelOutputs}`,
      `modelChunks=${summary.modelChunks}`,
      `contentChunks=${summary.contentChunks}`,
      `toolCallChunks=${summary.toolCallChunks}`,
      `assistantChars=${summary.assistantChars}`,
      `thinkingChars=${summary.thinkingChars}`,
    ].join(' '),
  )
  if (!summary.runEnded) console.log('status: log has no run_end record; the run may still be active or was interrupted.')
  if (!summary.lastResult) console.log('status: no final result event found.')
  if (summary.finishReasons.size > 0) {
    console.log(`finishReasons: ${formatMap(summary.finishReasons)}`)
  }
  if (summary.eventTypes.size > 0) {
    console.log(`eventTypes: ${formatMap(summary.eventTypes)}`)
  }
  if (summary.lastResult) {
    console.log(
      `lastResult: stopReason=${summary.lastResult.stopReason ?? 'unknown'} isError=${summary.lastResult.isError} textChars=${summary.lastResult.textChars}`,
    )
  }
  console.log('')

  const displayLines = records
    .map(record => formatRecord(record, args))
    .filter((line): line is string => Boolean(line))
  const selected = args.all ? displayLines : displayLines.slice(-args.tail)
  for (const line of selected) console.log(line)

  if (args.text) {
    const text = collectAssistantText(records)
    console.log('')
    console.log('assistant_text:')
    console.log(text || '(empty)')
  }
}

function parseArgs(argv: string[]): Args {
  const args: Args = {
    dir: path.join(process.cwd(), 'logs'),
    tail: 120,
    all: false,
    latest: false,
    raw: false,
    text: false,
  }
  for (let index = 0; index < argv.length; index++) {
    const arg = argv[index]
    if (arg === '--help' || arg === '-h') return { ...args, file: '__help__' }
    if (arg === '--file' || arg === '-f') {
      args.file = requireValue(argv, ++index, arg)
      continue
    }
    if (arg.startsWith('--file=')) {
      args.file = arg.slice('--file='.length)
      continue
    }
    if (arg === '--dir') {
      args.dir = requireValue(argv, ++index, arg)
      continue
    }
    if (arg.startsWith('--dir=')) {
      args.dir = arg.slice('--dir='.length)
      continue
    }
    if (arg === '--tail' || arg === '-n') {
      args.tail = parsePositiveInt(requireValue(argv, ++index, arg), arg)
      continue
    }
    if (arg.startsWith('--tail=')) {
      args.tail = parsePositiveInt(arg.slice('--tail='.length), '--tail')
      continue
    }
    if (arg === '--all') {
      args.all = true
      continue
    }
    if (arg === '--latest') {
      args.latest = true
      continue
    }
    if (arg === '--raw') {
      args.raw = true
      continue
    }
    if (arg === '--text') {
      args.text = true
      continue
    }
    if (arg === '--type') {
      args.types = parseTypes(requireValue(argv, ++index, arg))
      continue
    }
    if (arg.startsWith('--type=')) {
      args.types = parseTypes(arg.slice('--type='.length))
      continue
    }
    throw new Error(`Unknown argument: ${arg}`)
  }
  return args
}

async function findLogFile(dir: string, latest: boolean): Promise<string | undefined> {
  let entries: Array<{ file: string; mtimeMs: number; size: number }>
  try {
    const dirEntries = await readdir(dir, { withFileTypes: true })
    entries = await Promise.all(
      dirEntries
        .filter(entry => entry.isFile() && entry.name.endsWith('.jsonl'))
        .map(async entry => {
          const file = path.join(dir, entry.name)
          const info = await stat(file)
          return { file, mtimeMs: info.mtimeMs, size: info.size }
        }),
    )
  } catch {
    return undefined
  }

  entries.sort((a, b) => b.mtimeMs - a.mtimeMs)
  if (latest) return entries[0]?.file

  for (const entry of entries) {
    if (entry.size === 0) continue
    const content = await readFile(entry.file, 'utf8')
    if (content.includes('"type":"turn_start"')) return entry.file
  }
  return entries.find(entry => entry.size > 0)?.file ?? entries[0]?.file
}

function parseRecord(line: string): LogRecord {
  try {
    return JSON.parse(line) as LogRecord
  } catch {
    return { type: 'parse_error', data: { line } }
  }
}

function summarize(records: LogRecord[]): {
  turns: number
  runtimeEvents: number
  modelRequests: number
  modelInputs: number
  modelOutputs: number
  modelChunks: number
  contentChunks: number
  toolCallChunks: number
  assistantChars: number
  thinkingChars: number
  runEnded: boolean
  finishReasons: Map<string, number>
  eventTypes: Map<string, number>
  lastResult?: { stopReason?: string; isError?: boolean; textChars: number }
} {
  const outputFinishReasons = new Map<string, number>()
  const chunkFinishReasons = new Map<string, number>()
  const eventTypes = new Map<string, number>()
  let turns = 0
  let runtimeEvents = 0
  let modelRequests = 0
  let modelInputs = 0
  let modelOutputs = 0
  let modelChunks = 0
  let contentChunks = 0
  let toolCallChunks = 0
  let assistantChars = 0
  let thinkingChars = 0
  let runEnded = false
  let lastResult: { stopReason?: string; isError?: boolean; textChars: number } | undefined

  for (const record of records) {
    if (record.type === 'run_end') runEnded = true
    if (record.type === 'turn_start') turns += 1
    if (record.type === 'model_request') modelRequests += 1
    if (record.type === 'model_input') modelInputs += 1
    if (record.type === 'model_output') {
      modelOutputs += 1
      const reason = record.data?.payload?.stopReason
      if (typeof reason === 'string' && reason.length > 0) increment(outputFinishReasons, reason)
    }
    if (record.type === 'model_chunk') {
      modelChunks += 1
      if (record.data?.payload?.hasContent) contentChunks += 1
      if (Number(record.data?.payload?.toolCallCount ?? 0) > 0) toolCallChunks += 1
      const reason = record.data?.payload?.finishReason
      if (typeof reason === 'string' && reason.length > 0) increment(chunkFinishReasons, reason)
    }
    if (record.type === 'event') {
      runtimeEvents += 1
      const event = record.data?.event
      if (event?.type) increment(eventTypes, event.type)
      if (event?.type === 'assistant_text_delta') assistantChars += String(event.text ?? '').length
      if (event?.type === 'thinking_delta') thinkingChars += String(event.text ?? '').length
      if (event?.type === 'result') {
        lastResult = {
          stopReason: event.stopReason,
          isError: event.isError,
          textChars: String(event.text ?? '').length,
        }
      }
    }
  }

  return {
    turns,
    runtimeEvents,
    modelRequests,
    modelInputs,
    modelOutputs,
    modelChunks,
    contentChunks,
    toolCallChunks,
    assistantChars,
    thinkingChars,
    runEnded,
    finishReasons: outputFinishReasons.size > 0 ? outputFinishReasons : chunkFinishReasons,
    eventTypes,
    lastResult,
  }
}

function formatRecord(record: LogRecord, args: Args): string | undefined {
  if (args.types && record.type && !args.types.has(record.type)) return undefined
  switch (record.type) {
    case 'run_start':
      return `[${record.ts}] run provider=${record.data?.provider} model=${record.data?.model} cwd=${record.data?.cwd}`
    case 'run_end':
      return `[${record.ts}] run_end`
    case 'turn_start':
      return `[${record.ts}]${formatTurn(record)} user ${trim(String(record.data?.input ?? ''), 240)}`
    case 'turn_end':
      return `[${record.ts}]${formatTurn(record)} turn_end elapsed=${formatDurationMs(record.data?.durationMs)} messages=${Array.isArray(record.data?.messages) ? record.data.messages.length : 0}`
    case 'turn_error':
      return `[${record.ts}]${formatTurn(record)} turn_error elapsed=${formatDurationMs(record.data?.durationMs)} ${trim(JSON.stringify(record.data?.error ?? record.data), 240)}`
    case 'model_request':
      return formatModelRequest(record)
    case 'model_input':
      return formatModelInput(record)
    case 'model_output':
      return formatModelOutput(record)
    case 'model_chunk':
      return formatModelChunk(record)
    case 'event':
      return formatRuntimeEvent(record)
    default:
      return `[${record.ts ?? '?'}] ${record.type ?? 'unknown'} ${trim(JSON.stringify(record.data ?? {}), 240)}`
  }
}

function formatModelRequest(record: LogRecord): string {
  const payload = record.data?.payload ?? {}
  return `[${record.ts}]${formatTurn(record)} model_request requestId=${payload.requestId ?? ''} model=${payload.model} messages=${payload.messageCount} tools=${payload.toolCount} toolChoice=${payload.toolChoice} maxTokens=${payload.maxTokens ?? ''}`
}

function formatModelInput(record: LogRecord): string {
  const payload = record.data?.payload ?? {}
  const body = payload.body ?? {}
  const messages = Array.isArray(body.messages) ? body.messages : []
  const tools = Array.isArray(body.tools) ? body.tools : []
  const chars = JSON.stringify(body).length
  return `[${record.ts}]${formatTurn(record)} model_input requestId=${payload.requestId ?? ''} model=${body.model ?? ''} messages=${messages.length} tools=${tools.length} bodyChars=${chars}`
}

function formatModelOutput(record: LogRecord): string {
  const payload = record.data?.payload ?? {}
  const toolCalls = Array.isArray(payload.toolCalls) ? payload.toolCalls : []
  const names = toolCalls.map((call: any) => call?.name).filter(Boolean)
  const error = payload.error ? ` error=${trim(JSON.stringify(payload.error), 180)}` : ''
  return `[${record.ts}]${formatTurn(record)} model_output requestId=${payload.requestId ?? ''} stopReason=${payload.stopReason ?? ''} usage=${formatUsage(payload.usage)} textChars=${payload.textLength ?? 0} reasoningChars=${payload.reasoningLength ?? 0} toolCalls=${toolCalls.length} toolNames=${JSON.stringify(names)} chunks=${payload.chunks ?? 0}${error}`
}

function formatModelChunk(record: LogRecord): string | undefined {
  const payload = record.data?.payload ?? {}
  const toolCallNames = Array.isArray(payload.toolCallNames) ? payload.toolCallNames : []
  const interesting =
    payload.finishReason ||
    payload.hasReasoning ||
    payload.hasMessageToolCalls ||
    payload.hasLegacyFunctionCall ||
    toolCallNames.length > 0
  if (!interesting) return undefined
  return `[${record.ts}]${formatTurn(record)} model_chunk finish=${payload.finishReason ?? ''} contentLength=${payload.contentLength ?? 0} toolCallCount=${payload.toolCallCount ?? 0} toolCallNames=${JSON.stringify(toolCallNames)}`
}

function formatRuntimeEvent(record: LogRecord): string | undefined {
  const event = record.data?.event ?? {}
  const indent = String(record.data?.indent ?? '')
  switch (event.type) {
    case 'session_init':
      return `[${record.ts}] ${indent}session tools=${Array.isArray(event.tools) ? event.tools.join(',') : ''}`
    case 'context_usage':
      return `[${record.ts}] ${indent}context_usage status=${event.status} mode=${event.mode} tokens~=${event.inputTokensEstimate ?? 0} bodyChars=${event.bodyChars ?? 0} messages=${event.messageCount ?? 0} toolChars=${event.toolResultChars ?? 0}`
    case 'assistant_text_delta':
      return undefined
    case 'thinking_delta':
      return `[${record.ts}] ${indent}thinking +${String(event.text ?? '').length} chars`
    case 'tool_use_start':
      return `[${record.ts}] ${indent}tool ${event.toolName} ${trim(JSON.stringify(event.input ?? {}), 240)}`
    case 'tool_result':
      return `[${record.ts}] ${indent}${event.isError ? 'tool_error' : 'tool_result'} ${event.toolName ?? ''} ${trim(JSON.stringify(event.result ?? ''), 240)}`
    case 'permission_request':
      return `[${record.ts}] ${indent}permission_request ${event.toolName} ${trim(String(event.message ?? ''), 240)}`
    case 'permission_resolved':
      return `[${record.ts}] ${indent}permission_resolved ${event.decision?.behavior}`
    case 'file_read':
      return `[${record.ts}] ${indent}file_read ${event.filePath}:${event.startLine} lines=${event.numLines}/${event.totalLines}`
    case 'file_edit_preview':
      return `[${record.ts}] ${indent}file_edit_preview ${event.filePath}`
    case 'file_edit_applied':
      return `[${record.ts}] ${indent}file_edit_applied ${event.filePath}`
    case 'file_write_applied':
      return `[${record.ts}] ${indent}file_write_applied ${event.mode} ${event.filePath}`
    case 'file_delete_applied':
      return `[${record.ts}] ${indent}file_delete_applied ${event.isDirectory ? 'directory' : 'file'} ${event.filePath}`
    case 'directory_create_applied':
      return `[${record.ts}] ${indent}directory_create_applied ${event.path}`
    case 'subagent_start':
      return `[${record.ts}] ${indent}subagent_start ${event.agentType} ${event.description ?? ''}`
    case 'subagent_result':
      return `[${record.ts}] ${indent}subagent_result isError=${event.isError} ${trim(String(event.result ?? ''), 240)}`
    case 'runtime_error':
      return `[${record.ts}] ${indent}runtime_error ${trim(String(event.message ?? ''), 240)}`
    case 'result':
      return `[${record.ts}] ${indent}result stopReason=${event.stopReason ?? 'unknown'} usage=${formatUsage(event.usage)} isError=${event.isError} textChars=${String(event.text ?? '').length}`
    default:
      return `[${record.ts}] ${indent}${event.type ?? 'event'} ${trim(JSON.stringify(event), 240)}`
  }
}

function collectAssistantText(records: LogRecord[]): string {
  return records
    .filter(record => record.type === 'event')
    .map(record => record.data?.event)
    .filter(event => event?.type === 'assistant_text_delta')
    .map(event => String(event.text ?? ''))
    .join('')
}

function increment(map: Map<string, number>, key: string): void {
  map.set(key, (map.get(key) ?? 0) + 1)
}

function formatMap(map: Map<string, number>): string {
  return [...map.entries()]
    .sort((a, b) => b[1] - a[1])
    .map(([key, value]) => `${key}=${value}`)
    .join(', ')
}

function formatUsage(usage: unknown): string {
  if (!usage || typeof usage !== 'object') return 'n/a'
  return trim(JSON.stringify(usage), 180)
}

function trim(value: string, maxLength: number): string {
  const normalized = value.replace(/\s+/g, ' ').trim()
  return normalized.length > maxLength ? `${normalized.slice(0, maxLength - 3)}...` : normalized
}

function formatDurationMs(value: unknown): string {
  const ms = typeof value === 'number' && Number.isFinite(value) ? value : undefined
  if (ms === undefined) return 'unknown'
  const seconds = Math.max(0, Math.floor(ms / 1000))
  if (seconds < 60) return `${seconds}s`
  const minutes = Math.floor(seconds / 60)
  const remainder = seconds % 60
  return `${minutes}m${remainder.toString().padStart(2, '0')}s`
}

function formatTurn(record: LogRecord): string {
  const turnId = record.turnId ?? record.data?.turnId
  return typeof turnId === 'string' && turnId.length > 0 ? ` turn=${turnId}` : ''
}

function parseTypes(value: string): Set<string> {
  return new Set(value.split(',').map(item => item.trim()).filter(Boolean))
}

function requireValue(args: string[], index: number, flag: string): string {
  const value = args[index]
  if (!value || value.startsWith('--')) throw new Error(`Missing value for ${flag}`)
  return value
}

function parsePositiveInt(value: string, flag: string): number {
  const parsed = Number(value)
  if (!Number.isInteger(parsed) || parsed <= 0) throw new Error(`${flag} must be a positive integer.`)
  return parsed
}

function printHelp(): void {
  console.log(`Usage: pnpm run logs -- [options]

Options:
  -f, --file <path>     Show a specific JSONL log file.
  --dir <path>          Logs directory. Defaults to ./logs.
  --latest              Show the newest JSONL file, even if it has no turns.
  -n, --tail <count>    Number of formatted lines to show. Defaults to 120.
  --all                 Show all formatted lines.
  --raw                 Print raw JSONL lines instead of a readable summary.
  --text                Also print aggregated assistant text.
  --type <a,b>          Only show top-level JSONL record types, for example event,model_chunk.
  -h, --help            Show this help.
`)
}
