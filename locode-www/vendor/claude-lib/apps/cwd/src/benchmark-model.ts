import { readFile, writeFile } from 'node:fs/promises'
import path from 'node:path'
import process from 'node:process'
import { performance } from 'node:perf_hooks'
import { loadExampleProviderConfig } from './providerConfig.js'

type BenchmarkOptions = {
  requests: number
  concurrency: number
  warmup: number
  prompt: string
  system: string
  maxTokens: number
  timeoutMs: number
  json: boolean
  outputFile?: string
}

type ParsedArgs = {
  options: Partial<BenchmarkOptions>
  providerArgs: string[]
  promptFile?: string
  help: boolean
}

type Usage = {
  prompt_tokens?: number
  completion_tokens?: number
  total_tokens?: number
}

type RequestResult = {
  id: number
  ok: boolean
  status?: number
  error?: string
  requestBodyChars: number
  responseChars: number
  reasoningChars: number
  chunks: number
  firstByteMs?: number
  firstTokenMs?: number
  totalMs: number
  outputTokens: number
  outputTokensEstimated: boolean
  usage?: Usage
  stopReason?: string
}

type BatchResult = {
  wallMs: number
  results: RequestResult[]
}

const DEFAULT_PROMPT =
  'Please answer in Chinese. Briefly explain three key metrics for testing large model speed. Write about 200 Chinese characters.'

await main().catch(error => {
  console.error(error instanceof Error ? error.message : String(error))
  process.exitCode = 1
})

async function main(): Promise<void> {
  const parsed = parseArgs(process.argv.slice(2))
  if (parsed.help) {
    printHelp()
    return
  }

  const originalArgv = process.argv
  process.argv = [originalArgv[0] ?? 'node', originalArgv[1] ?? 'benchmark-model.ts', ...parsed.providerArgs]
  const config = await loadExampleProviderConfig()
  process.argv = originalArgv

  const prompt = parsed.promptFile
    ? await readFile(path.resolve(parsed.promptFile), 'utf8')
    : parsed.options.prompt
  const options: BenchmarkOptions = {
    requests: parsed.options.requests ?? 6,
    concurrency: parsed.options.concurrency ?? 2,
    warmup: parsed.options.warmup ?? 1,
    prompt: prompt ?? DEFAULT_PROMPT,
    system: parsed.options.system ?? 'You are a concise benchmark assistant.',
    maxTokens: parsed.options.maxTokens ?? Math.min(config.maxTokens ?? 512, 512),
    timeoutMs: parsed.options.timeoutMs ?? 120_000,
    json: parsed.options.json ?? false,
    outputFile: parsed.options.outputFile,
  }
  validateOptions(options)

  const url = `${config.baseURL.replace(/\/$/, '')}/chat/completions`
  const requestInput = {
    url,
    apiKey: config.apiKey,
    model: config.model,
    maxTokensField: config.maxTokensField ?? 'max_tokens',
    prompt: options.prompt,
    system: options.system,
    maxTokens: options.maxTokens,
    timeoutMs: options.timeoutMs,
  }

  if (!options.json) {
    console.log('Model benchmark')
    console.log(`provider: ${config.provider}`)
    console.log(`model: ${config.model}`)
    console.log(`baseURL: ${config.baseURL}`)
    console.log(`env: ${config.envFile ?? '(not found)'}`)
    console.log(
      `requests=${options.requests} concurrency=${options.concurrency} warmup=${options.warmup} maxTokens=${options.maxTokens}`,
    )
    console.log(`promptChars=${options.prompt.length} timeoutMs=${options.timeoutMs}`)
    console.log('')
  }

  let warmup: BatchResult | undefined
  if (options.warmup > 0) {
    if (!options.json) console.log(`Warmup: ${options.warmup} request(s)`)
    warmup = await runBatch({
      count: options.warmup,
      concurrency: 1,
      startId: 1,
      input: requestInput,
      silent: options.json,
    })
    if (!options.json) console.log('')
  }

  if (!options.json) console.log(`Benchmark: ${options.requests} request(s), concurrency ${options.concurrency}`)
  const benchmark = await runBatch({
    count: options.requests,
    concurrency: options.concurrency,
    startId: 1,
    input: requestInput,
    silent: options.json,
  })

  const report = {
    provider: config.provider,
    model: config.model,
    baseURL: config.baseURL,
    envFile: config.envFile,
    requests: options.requests,
    concurrency: options.concurrency,
    warmup: options.warmup,
    maxTokens: options.maxTokens,
    promptChars: options.prompt.length,
    warmupSummary: warmup ? summarize(warmup) : undefined,
    summary: summarize(benchmark),
    results: benchmark.results,
  }

  if (options.outputFile) {
    await writeFile(path.resolve(options.outputFile), `${JSON.stringify(report, null, 2)}\n`, 'utf8')
  }

  if (options.json) {
    console.log(JSON.stringify(report, null, 2))
    return
  }

  console.log('')
  printSummary('Summary', report.summary)
  if (options.outputFile) console.log(`report: ${path.resolve(options.outputFile)}`)
}

function parseArgs(args: string[]): ParsedArgs {
  const parsed: ParsedArgs = { options: {}, providerArgs: [], help: false }
  for (let index = 0; index < args.length; index++) {
    const arg = args[index]
    if (arg === '--help' || arg === '-h') {
      parsed.help = true
      continue
    }
    if (arg === '--requests' || arg === '-n') {
      parsed.options.requests = parsePositiveInteger(requireValue(args, ++index, arg), arg)
      continue
    }
    if (arg.startsWith('--requests=')) {
      parsed.options.requests = parsePositiveInteger(arg.slice('--requests='.length), '--requests')
      continue
    }
    if (arg === '--concurrency' || arg === '-c') {
      parsed.options.concurrency = parsePositiveInteger(requireValue(args, ++index, arg), arg)
      continue
    }
    if (arg.startsWith('--concurrency=')) {
      parsed.options.concurrency = parsePositiveInteger(arg.slice('--concurrency='.length), '--concurrency')
      continue
    }
    if (arg === '--warmup') {
      parsed.options.warmup = parseNonNegativeInteger(requireValue(args, ++index, arg), arg)
      continue
    }
    if (arg.startsWith('--warmup=')) {
      parsed.options.warmup = parseNonNegativeInteger(arg.slice('--warmup='.length), '--warmup')
      continue
    }
    if (arg === '--prompt') {
      parsed.options.prompt = requireValue(args, ++index, arg)
      continue
    }
    if (arg.startsWith('--prompt=')) {
      parsed.options.prompt = arg.slice('--prompt='.length)
      continue
    }
    if (arg === '--prompt-file') {
      parsed.promptFile = requireValue(args, ++index, arg)
      continue
    }
    if (arg.startsWith('--prompt-file=')) {
      parsed.promptFile = arg.slice('--prompt-file='.length)
      continue
    }
    if (arg === '--system') {
      parsed.options.system = requireValue(args, ++index, arg)
      continue
    }
    if (arg.startsWith('--system=')) {
      parsed.options.system = arg.slice('--system='.length)
      continue
    }
    if (arg === '--max-tokens') {
      parsed.options.maxTokens = parsePositiveInteger(requireValue(args, ++index, arg), arg)
      continue
    }
    if (arg.startsWith('--max-tokens=')) {
      parsed.options.maxTokens = parsePositiveInteger(arg.slice('--max-tokens='.length), '--max-tokens')
      continue
    }
    if (arg === '--timeout-ms') {
      parsed.options.timeoutMs = parsePositiveInteger(requireValue(args, ++index, arg), arg)
      continue
    }
    if (arg.startsWith('--timeout-ms=')) {
      parsed.options.timeoutMs = parsePositiveInteger(arg.slice('--timeout-ms='.length), '--timeout-ms')
      continue
    }
    if (arg === '--json') {
      parsed.options.json = true
      continue
    }
    if (arg === '--output') {
      parsed.options.outputFile = requireValue(args, ++index, arg)
      continue
    }
    if (arg.startsWith('--output=')) {
      parsed.options.outputFile = arg.slice('--output='.length)
      continue
    }
    parsed.providerArgs.push(arg)
  }
  return parsed
}

async function runBatch(input: {
  count: number
  concurrency: number
  startId: number
  input: {
    url: string
    apiKey?: string
    model: string
    maxTokensField: 'max_tokens' | 'max_completion_tokens'
    prompt: string
    system: string
    maxTokens: number
    timeoutMs: number
  }
  silent: boolean
}): Promise<BatchResult> {
  const results: RequestResult[] = []
  let next = 0
  let active = 0
  let completed = 0
  const startedAt = performance.now()

  await new Promise<void>(resolve => {
    const launch = () => {
      while (active < input.concurrency && next < input.count) {
        const id = input.startId + next
        next += 1
        active += 1
        void runSingleRequest(id, input.input)
          .then(result => {
            results.push(result)
            completed += 1
            if (!input.silent) printRequestResult(completed, input.count, result)
          })
          .catch(error => {
            const result: RequestResult = {
              id,
              ok: false,
              error: error instanceof Error ? error.message : String(error),
              requestBodyChars: 0,
              responseChars: 0,
              reasoningChars: 0,
              chunks: 0,
              totalMs: 0,
              outputTokens: 0,
              outputTokensEstimated: true,
            }
            results.push(result)
            completed += 1
            if (!input.silent) printRequestResult(completed, input.count, result)
          })
          .finally(() => {
            active -= 1
            if (completed >= input.count) resolve()
            else launch()
          })
      }
    }
    launch()
  })

  results.sort((a, b) => a.id - b.id)
  return { wallMs: performance.now() - startedAt, results }
}

async function runSingleRequest(
  id: number,
  input: {
    url: string
    apiKey?: string
    model: string
    maxTokensField: 'max_tokens' | 'max_completion_tokens'
    prompt: string
    system: string
    maxTokens: number
    timeoutMs: number
  },
): Promise<RequestResult> {
  const startedAt = performance.now()
  const controller = new AbortController()
  const timeout = setTimeout(() => controller.abort(), input.timeoutMs)
  const body = {
    model: input.model,
    stream: true,
    stream_options: { include_usage: true },
    messages: [
      { role: 'system', content: input.system },
      { role: 'user', content: input.prompt },
    ],
    [input.maxTokensField]: input.maxTokens,
  }
  const requestBodyChars = JSON.stringify(body).length
  let firstByteMs: number | undefined
  let firstTokenMs: number | undefined
  let responseChars = 0
  let reasoningChars = 0
  let chunks = 0
  let usage: Usage | undefined
  let stopReason: string | undefined

  try {
    const response = await fetch(input.url, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        ...(input.apiKey ? { authorization: `Bearer ${input.apiKey}` } : {}),
      },
      body: JSON.stringify(body),
      signal: controller.signal,
    })
    firstByteMs = performance.now() - startedAt

    if (!response.ok || !response.body) {
      const errorBody = await response.text().catch(() => '')
      return {
        id,
        ok: false,
        status: response.status,
        error: `${response.status} ${trim(errorBody, 500)}`,
        requestBodyChars,
        responseChars,
        reasoningChars,
        chunks,
        firstByteMs,
        totalMs: performance.now() - startedAt,
        outputTokens: 0,
        outputTokensEstimated: false,
      }
    }

    for await (const payload of parseSse(response.body)) {
      if (payload === '[DONE]') break
      let json: any
      try {
        json = JSON.parse(payload)
      } catch {
        continue
      }

      chunks += 1
      const choice = json.choices?.[0]
      const delta = choice?.delta ?? {}
      const content = typeof delta.content === 'string' ? delta.content : ''
      const reasoning = firstString(delta.reasoning_content, delta.reasoning, delta.thinking)
      if (content || reasoning) firstTokenMs ??= performance.now() - startedAt
      responseChars += content.length
      reasoningChars += reasoning.length
      if (json.usage) usage = normalizeUsage(json.usage)
      if (choice?.finish_reason) stopReason = choice.finish_reason
    }

    const outputTokens = usage?.completion_tokens ?? estimateTokens(responseChars + reasoningChars)
    return {
      id,
      ok: true,
      status: response.status,
      requestBodyChars,
      responseChars,
      reasoningChars,
      chunks,
      firstByteMs,
      firstTokenMs,
      totalMs: performance.now() - startedAt,
      outputTokens,
      outputTokensEstimated: usage?.completion_tokens === undefined,
      usage,
      stopReason,
    }
  } catch (error) {
    const aborted = error instanceof Error && error.name === 'AbortError'
    return {
      id,
      ok: false,
      error: aborted ? `timeout after ${input.timeoutMs}ms` : error instanceof Error ? error.message : String(error),
      requestBodyChars,
      responseChars,
      reasoningChars,
      chunks,
      firstByteMs,
      firstTokenMs,
      totalMs: performance.now() - startedAt,
      outputTokens: usage?.completion_tokens ?? estimateTokens(responseChars + reasoningChars),
      outputTokensEstimated: usage?.completion_tokens === undefined,
      usage,
      stopReason,
    }
  } finally {
    clearTimeout(timeout)
  }
}

async function* parseSse(body: ReadableStream<Uint8Array>): AsyncIterable<string> {
  const decoder = new TextDecoder()
  const reader = body.getReader()
  let buffer = ''
  while (true) {
    const { value, done } = await reader.read()
    if (done) break
    buffer += decoder.decode(value, { stream: true })
    let index: number
    while ((index = buffer.indexOf('\n\n')) !== -1) {
      const frame = buffer.slice(0, index)
      buffer = buffer.slice(index + 2)
      const data = frame
        .split(/\r?\n/)
        .filter(line => line.startsWith('data:'))
        .map(line => line.slice(5).trim())
        .join('\n')
      if (data) yield data
    }
  }
}

function summarize(batch: BatchResult) {
  const ok = batch.results.filter(result => result.ok)
  const failed = batch.results.filter(result => !result.ok)
  const totalOutputTokens = sum(ok.map(result => result.outputTokens))
  const totalUsage = {
    prompt_tokens: sum(ok.map(result => result.usage?.prompt_tokens ?? 0)),
    completion_tokens: sum(ok.map(result => result.usage?.completion_tokens ?? 0)),
    total_tokens: sum(ok.map(result => result.usage?.total_tokens ?? 0)),
  }
  return {
    wallMs: round(batch.wallMs),
    success: ok.length,
    failed: failed.length,
    aggregateOutputTokensPerSecond: round(totalOutputTokens / (batch.wallMs / 1000)),
    totalOutputTokens,
    totalResponseChars: sum(ok.map(result => result.responseChars)),
    totalReasoningChars: sum(ok.map(result => result.reasoningChars)),
    usage: totalUsage.total_tokens > 0 ? totalUsage : undefined,
    latencyMs: describe(ok.map(result => result.totalMs)),
    firstByteMs: describe(ok.map(result => result.firstByteMs).filter(isNumber)),
    firstTokenMs: describe(ok.map(result => result.firstTokenMs).filter(isNumber)),
    perRequestOutputTokensPerSecond: describe(
      ok.map(result => result.outputTokens / (result.totalMs / 1000)).filter(isFiniteNumber),
    ),
    errors: failed.map(result => ({ id: result.id, status: result.status, error: result.error })),
  }
}

function printRequestResult(completed: number, total: number, result: RequestResult): void {
  const prefix = `[${completed}/${total}] #${result.id}`
  if (!result.ok) {
    console.log(`${prefix} error total=${formatMs(result.totalMs)} ${result.error ?? 'unknown error'}`)
    return
  }
  const tokenSuffix = result.outputTokensEstimated ? ' est' : ''
  console.log(
    [
      `${prefix} ok`,
      `firstByte=${formatMs(result.firstByteMs)}`,
      `firstToken=${formatMs(result.firstTokenMs)}`,
      `total=${formatMs(result.totalMs)}`,
      `chars=${result.responseChars}`,
      result.reasoningChars ? `reasoningChars=${result.reasoningChars}` : undefined,
      `outTokens=${result.outputTokens}${tokenSuffix}`,
      `tok/s=${formatNumber(result.outputTokens / (result.totalMs / 1000))}`,
      `chunks=${result.chunks}`,
      result.stopReason ? `stop=${result.stopReason}` : undefined,
    ].filter(Boolean).join(' '),
  )
}

function printSummary(label: string, summary: ReturnType<typeof summarize>): void {
  console.log(label)
  console.log(`success=${summary.success} failed=${summary.failed} wall=${formatMs(summary.wallMs)}`)
  console.log(`aggregate output tok/s=${formatNumber(summary.aggregateOutputTokensPerSecond)}`)
  console.log(
    `outputTokens=${summary.totalOutputTokens} responseChars=${summary.totalResponseChars} reasoningChars=${summary.totalReasoningChars}`,
  )
  if (summary.usage) {
    console.log(
      `usage prompt=${summary.usage.prompt_tokens} completion=${summary.usage.completion_tokens} total=${summary.usage.total_tokens}`,
    )
  }
  console.log(`latency total: ${formatStats(summary.latencyMs)}`)
  console.log(`first byte:    ${formatStats(summary.firstByteMs)}`)
  console.log(`first token:   ${formatStats(summary.firstTokenMs)}`)
  console.log(`per request tok/s: ${formatStats(summary.perRequestOutputTokensPerSecond)}`)
  if (summary.errors.length > 0) {
    console.log('errors:')
    for (const error of summary.errors) {
      console.log(`  #${error.id} ${error.status ?? ''} ${error.error ?? 'unknown error'}`.trimEnd())
    }
  }
}

function describe(values: number[]) {
  const sorted = [...values].sort((a, b) => a - b)
  return {
    count: sorted.length,
    min: round(sorted[0]),
    p50: round(percentile(sorted, 0.5)),
    p90: round(percentile(sorted, 0.9)),
    p95: round(percentile(sorted, 0.95)),
    max: round(sorted[sorted.length - 1]),
    avg: round(sorted.length ? sum(sorted) / sorted.length : undefined),
  }
}

function percentile(sorted: number[], percentileValue: number): number | undefined {
  if (sorted.length === 0) return undefined
  const index = (sorted.length - 1) * percentileValue
  const lower = Math.floor(index)
  const upper = Math.ceil(index)
  if (lower === upper) return sorted[lower]
  return sorted[lower] + (sorted[upper] - sorted[lower]) * (index - lower)
}

function formatStats(stats: ReturnType<typeof describe>): string {
  if (stats.count === 0) return 'n/a'
  return `avg=${formatNumber(stats.avg)} p50=${formatNumber(stats.p50)} p90=${formatNumber(stats.p90)} p95=${formatNumber(stats.p95)} min=${formatNumber(stats.min)} max=${formatNumber(stats.max)}`
}

function validateOptions(options: BenchmarkOptions): void {
  if (options.concurrency > options.requests) {
    throw new Error('--concurrency cannot be greater than --requests.')
  }
}

function printHelp(): void {
  console.log(`Usage: pnpm run bench:model -- [benchmark options] [provider options]

Benchmark options:
  -n, --requests <n>       Total benchmark requests. Default: 6.
  -c, --concurrency <n>    Concurrent requests. Default: 2.
  --warmup <n>             Warmup requests, excluded from summary. Default: 1.
  --prompt <text>          User prompt for every request.
  --prompt-file <path>     Read user prompt from a file.
  --system <text>          System prompt. Default is a short benchmark instruction.
  --max-tokens <n>         Output token limit. Default: min(env max tokens, 512).
  --timeout-ms <n>         Per-request timeout. Default: 120000.
  --json                   Print the full report as JSON.
  --output <path>          Write the full report as JSON.
  -h, --help               Show this help.

Provider options are passed through to examples/providerConfig.ts:
  --env-file <path>        Env file to load. Defaults to .env.local.
  --provider <name>        Provider key.
  -m, --model <name>       Model id.
  --selection-file <path>  Local provider/model selection file.
  --no-save-selection      Do not persist provider/model selection.

Examples:
  pnpm run bench:model -- -n 10 -c 2
  pnpm run bench:model -- --provider qwen -m qwen3.6-plus -n 20 -c 5 --output logs/bench-qwen.json
`)
}

function requireValue(args: string[], index: number, flag: string): string {
  const value = args[index]
  if (!value || value.startsWith('--')) throw new Error(`Missing value for ${flag}`)
  return value
}

function parsePositiveInteger(value: string, label: string): number {
  const parsed = Number(value)
  if (!Number.isInteger(parsed) || parsed <= 0) throw new Error(`${label} must be a positive integer.`)
  return parsed
}

function parseNonNegativeInteger(value: string, label: string): number {
  const parsed = Number(value)
  if (!Number.isInteger(parsed) || parsed < 0) throw new Error(`${label} must be a non-negative integer.`)
  return parsed
}

function normalizeUsage(value: any): Usage {
  return {
    prompt_tokens: numberValue(value.prompt_tokens),
    completion_tokens: numberValue(value.completion_tokens),
    total_tokens: numberValue(value.total_tokens),
  }
}

function numberValue(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isFinite(value) ? value : undefined
}

function firstString(...values: unknown[]): string {
  for (const value of values) {
    if (typeof value === 'string') return value
  }
  return ''
}

function estimateTokens(chars: number): number {
  return Math.max(0, Math.ceil(chars / 3))
}

function sum(values: number[]): number {
  return values.reduce((total, value) => total + value, 0)
}

function round(value: number | undefined): number | undefined {
  return value === undefined || !Number.isFinite(value) ? undefined : Math.round(value * 100) / 100
}

function isNumber(value: number | undefined): value is number {
  return typeof value === 'number' && Number.isFinite(value)
}

function isFiniteNumber(value: number): boolean {
  return Number.isFinite(value)
}

function formatNumber(value: number | undefined): string {
  return value === undefined || !Number.isFinite(value) ? 'n/a' : value.toFixed(2)
}

function formatMs(value: number | undefined): string {
  return value === undefined || !Number.isFinite(value) ? 'n/a' : `${Math.round(value)}ms`
}

function trim(value: string, maxLength: number): string {
  return value.length <= maxLength ? value : `${value.slice(0, maxLength)}...`
}
