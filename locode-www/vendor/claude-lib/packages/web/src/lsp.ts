import type { LspAdapter, LspDiagnostic, LspSymbol, WorkspaceAdapter } from '@local/claude-code-agent-runtime/browser'
import { extension } from './path.js'

export interface BrowserLspAdapterOptions {
  workspace: WorkspaceAdapter
  workerUrl?: string
}

export function createBrowserLspAdapter(options: BrowserLspAdapterOptions): LspAdapter {
  return {
    async diagnostics(input = {}) {
      if (options.workerUrl && typeof Worker !== 'undefined') {
        return runWorkerJob<LspDiagnostic[]>(options.workerUrl, { type: 'diagnostics', input })
      }
      return inlineDiagnostics(options.workspace, input.filePath)
    },
    async symbols(input = {}) {
      if (options.workerUrl && typeof Worker !== 'undefined') {
        return runWorkerJob<LspSymbol[]>(options.workerUrl, { type: 'symbols', input })
      }
      return inlineSymbols(options.workspace, input.filePath, input.query)
    },
  }
}

async function inlineDiagnostics(
  workspace: WorkspaceAdapter,
  filePath: string | undefined,
): Promise<LspDiagnostic[]> {
  const files = filePath ? [filePath] : await sourceFiles(workspace)
  const diagnostics: LspDiagnostic[] = []
  for (const file of files) {
    if (!isJsTs(file)) continue
    const source = await workspace.readTextWithMetadata(file)
    if (!source.exists) continue
    const issue = findBracketIssue(source.content)
    if (issue) {
      diagnostics.push({
        filePath: file,
        line: issue.line,
        column: issue.column,
        severity: 'warning',
        message: issue.message,
        source: 'browser-lsp',
      })
    }
  }
  return diagnostics
}

async function inlineSymbols(
  workspace: WorkspaceAdapter,
  filePath: string | undefined,
  query: string | undefined,
): Promise<LspSymbol[]> {
  const files = filePath ? [filePath] : await sourceFiles(workspace)
  const symbols: LspSymbol[] = []
  const needle = query?.trim().toLowerCase()
  for (const file of files) {
    if (!isJsTs(file)) continue
    const source = await workspace.readTextWithMetadata(file)
    if (!source.exists) continue
    for (const item of extractSymbols(file, source.content)) {
      if (needle && !item.name.toLowerCase().includes(needle)) continue
      symbols.push(item)
    }
  }
  return symbols
}

async function sourceFiles(workspace: WorkspaceAdapter): Promise<string[]> {
  const patterns = ['**/*.ts', '**/*.tsx', '**/*.js', '**/*.jsx']
  const results = await Promise.all(patterns.map(pattern => workspace.glob(pattern, { cwd: workspace.cwd() })))
  return [...new Set(results.flat().map(path => path.startsWith('/') ? path : `${workspace.cwd()}/${path}`))]
}

function extractSymbols(filePath: string, content: string): LspSymbol[] {
  const symbols: LspSymbol[] = []
  const pattern = /\b(?:export\s+)?(?:async\s+)?(?:function|class|interface|type|const|let|var)\s+([A-Za-z_$][\w$]*)/g
  const lineStarts = buildLineStarts(content)
  for (const match of content.matchAll(pattern)) {
    const position = positionForOffset(lineStarts, match.index ?? 0)
    symbols.push({
      name: match[1],
      kind: match[0].includes('class') ? 'class' : match[0].includes('function') ? 'function' : 'symbol',
      filePath,
      line: position.line,
      column: position.column,
    })
  }
  return symbols
}

function findBracketIssue(content: string): { line: number; column: number; message: string } | undefined {
  const stack: Array<{ char: string; line: number; column: number }> = []
  const pairs: Record<string, string> = { ')': '(', ']': '[', '}': '{' }
  let line = 1
  let column = 0
  for (const char of content) {
    if (char === '\n') {
      line += 1
      column = 0
      continue
    }
    column += 1
    if (char === '(' || char === '[' || char === '{') stack.push({ char, line, column })
    if (char === ')' || char === ']' || char === '}') {
      const open = stack.pop()
      if (!open || open.char !== pairs[char]) return { line, column, message: `Unmatched ${char}` }
    }
  }
  const open = stack.pop()
  return open ? { line: open.line, column: open.column, message: `Unclosed ${open.char}` } : undefined
}

function buildLineStarts(content: string): number[] {
  const starts = [0]
  for (let index = 0; index < content.length; index++) {
    if (content[index] === '\n') starts.push(index + 1)
  }
  return starts
}

function positionForOffset(lineStarts: number[], offset: number): { line: number; column: number } {
  let lineIndex = 0
  for (let index = 0; index < lineStarts.length; index++) {
    if (lineStarts[index] > offset) break
    lineIndex = index
  }
  return { line: lineIndex + 1, column: offset - lineStarts[lineIndex] + 1 }
}

function isJsTs(path: string): boolean {
  return ['.js', '.jsx', '.ts', '.tsx'].includes(extension(path))
}

function runWorkerJob<T>(workerUrl: string, payload: unknown): Promise<T> {
  return new Promise((resolve, reject) => {
    const worker = new Worker(workerUrl, { type: 'module' })
    const id = Math.random().toString(36).slice(2)
    worker.onmessage = event => {
      const message = event.data as { id?: string; result?: T; error?: string }
      if (message.id !== id) return
      worker.terminate()
      if (message.error) reject(new Error(message.error))
      else resolve(message.result as T)
    }
    worker.onerror = event => {
      worker.terminate()
      reject(new Error(event.message))
    }
    worker.postMessage({ id, payload })
  })
}
