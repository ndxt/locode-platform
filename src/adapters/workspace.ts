import { createReadStream } from 'node:fs'
import {
  mkdir,
  readdir,
  readFile,
  rename,
  stat as fsStat,
  writeFile,
} from 'node:fs/promises'
import { execFile } from 'node:child_process'
import path from 'node:path'
import process from 'node:process'
import { promisify } from 'node:util'
import { sha256Text } from '../utils/hashing.js'
import type {
  DirEntry,
  FileStat,
  GrepMatch,
  WorkspaceAdapter,
  WorkspaceTextFile,
  WorkspaceTextEncoding,
  WorkspaceTextRange,
} from './types.js'

const DEFAULT_MAX_BYTES = 256 * 1024
const execFileAsync = promisify(execFile)

export interface NodeWorkspaceAdapterOptions {
  useRipgrep?: boolean
  maxSearchResults?: number
}

export function createNodeWorkspaceAdapter(
  cwd: string,
  options: NodeWorkspaceAdapterOptions = {},
): WorkspaceAdapter {
  const root = path.resolve(cwd)
  const useRipgrep = options.useRipgrep !== false

  async function resolvePath(input: string, base = root): Promise<string> {
    const resolved = path.isAbsolute(input) ? path.resolve(input) : path.resolve(base, input)
    return resolved
  }

  async function walkFiles(dir: string, out: string[]): Promise<void> {
    let entries
    try {
      entries = await readdir(dir, { withFileTypes: true })
    } catch {
      return
    }
    for (const entry of entries) {
      if (entry.name === 'node_modules' || entry.name === '.git') continue
      const full = path.join(dir, entry.name)
      if (entry.isDirectory()) await walkFiles(full, out)
      else if (entry.isFile()) out.push(full)
    }
  }

  async function readTextWithMetadata(input: string): Promise<WorkspaceTextFile> {
    const resolved = await resolvePath(input)
    try {
      const bytes = await readFile(resolved)
      const s = await fsStat(resolved)
      const encoding: WorkspaceTextEncoding =
        bytes.length >= 2 && bytes[0] === 0xff && bytes[1] === 0xfe ? 'utf16le' : 'utf8'
      const raw = bytes.toString(encoding)
      const lineEndings = raw.includes('\r\n') ? 'CRLF' : 'LF'
      return {
        exists: true,
        content: raw.replace(/\r\n/g, '\n'),
        encoding,
        lineEndings,
        mtimeMs: s.mtimeMs,
        mode: s.mode,
        contentHash: sha256Text(raw.replace(/\r\n/g, '\n')),
      }
    } catch {
      return {
        exists: false,
        content: '',
        encoding: 'utf8',
        lineEndings: 'LF',
        mtimeMs: 0,
      }
    }
  }

  async function glob(
    pattern: string,
    globOptions?: { cwd?: string; maxResults?: number; signal?: AbortSignal },
  ): Promise<string[]> {
    const base = await resolvePath(globOptions?.cwd ?? root)
    if (useRipgrep) {
      const rgMatches = await tryRipgrepFiles(pattern, base, globOptions?.signal)
      if (rgMatches) return limitItems(rgMatches, globOptions?.maxResults ?? options.maxSearchResults)
    }
    const files: string[] = []
    await walkFiles(base, files)
    const re = globToRegExp(pattern)
    return limitItems(
      files
        .map(file => path.relative(base, file).replace(/\\/g, '/'))
        .filter(file => re.test(file)),
      globOptions?.maxResults ?? options.maxSearchResults,
    )
  }

  return {
    cwd: () => root,
    resolvePath,
    isSamePath(a, b) {
      return isSameWorkspacePath(a, b)
    },
    async stat(input: string): Promise<FileStat> {
      const resolved = await resolvePath(input)
      try {
        const s = await fsStat(resolved)
        return {
          exists: true,
          isFile: s.isFile(),
          isDirectory: s.isDirectory(),
          size: s.size,
          mtimeMs: s.mtimeMs,
          mode: s.mode,
        }
      } catch {
        return {
          exists: false,
          isFile: false,
          isDirectory: false,
          size: 0,
          mtimeMs: 0,
        }
      }
    },
    async readTextRange(input, options): Promise<WorkspaceTextRange> {
      const resolved = await resolvePath(input)
      const offset = Math.max(1, options.offsetLine ?? 1)
      const zeroOffset = offset - 1
      const maxLines = options.limitLines
      const maxBytes = options.maxBytes ?? (maxLines === undefined ? DEFAULT_MAX_BYTES : undefined)
      const s = await fsStat(resolved)
      if (s.isDirectory()) throw new Error(`EISDIR: cannot read directory ${resolved}`)
      if (maxBytes !== undefined && s.size > maxBytes && maxLines === undefined) {
        throw new Error(
          `File content exceeds maximum allowed size. Use offset and limit to read a specific range.`,
        )
      }
      if (s.size < 10 * 1024 * 1024) {
        const content = await readFile(resolved, 'utf8')
        return readTextInMemory(content, s.mtimeMs, zeroOffset, maxLines, maxBytes)
      }
      return readTextRangeStreaming(resolved, s.mtimeMs, zeroOffset, maxLines, maxBytes, options.signal)
    },
    readTextWithMetadata,
    async writeTextAtomic(input, content, options) {
      const resolved = await resolvePath(input)
      const existing = await readTextWithMetadata(resolved)
      if (existing.exists) {
        if (
          options.expectedContentHash &&
          existing.contentHash &&
          options.expectedContentHash !== existing.contentHash
        ) {
          throw new Error('File has changed since it was read.')
        }
        if (
          options.expectedVersion &&
          existing.version &&
          options.expectedVersion !== existing.version
        ) {
          throw new Error('File has changed since it was read.')
        }
        if (
          options.expectedMtimeMs !== undefined &&
          existing.mtimeMs !== undefined &&
          existing.mtimeMs > options.expectedMtimeMs &&
          !options.expectedContentHash
        ) {
          throw new Error('File has changed since it was read.')
        }
      }
      if (options.createDirs) await mkdir(path.dirname(resolved), { recursive: true })
      const lineEndings = options.lineEndings ?? existing.lineEndings ?? 'LF'
      const encoded = lineEndings === 'CRLF' ? content.replace(/\n/g, '\r\n') : content
      const tmp = `${resolved}.tmp-${Date.now()}-${Math.random().toString(16).slice(2)}`
      await writeFile(tmp, encoded, { encoding: options.encoding ?? existing.encoding ?? 'utf8' })
      await rename(tmp, resolved)
      const s = await fsStat(resolved)
      return { mtimeMs: s.mtimeMs, contentHash: sha256Text(content) }
    },
    async listDir(input) {
      const resolved = await resolvePath(input)
      const entries = await readdir(resolved, { withFileTypes: true })
      return entries.map(
        (entry): DirEntry => ({
          name: entry.name,
          path: path.join(resolved, entry.name),
          isFile: entry.isFile(),
          isDirectory: entry.isDirectory(),
        }),
      )
    },
    glob,
    async grep(pattern, options) {
      const base = await resolvePath(options?.cwd ?? root)
      if (useRipgrep) {
        const rgMatches = await tryRipgrepSearch(pattern, base, options)
        if (rgMatches) return limitItems(rgMatches, options?.maxMatches)
      }
      const files = await glob(options?.include ?? '**/*', {
        cwd: base,
        maxResults: options?.maxMatches,
        signal: options?.signal,
      })
      const matches: GrepMatch[] = []
      const re = new RegExp(pattern, 'i')
      for (const rel of files) {
        const full = path.join(base, rel)
        let bytes: Buffer
        try {
          bytes = await readFile(full)
        } catch {
          continue
        }
        if (isLikelyBinary(bytes)) continue
        const text = bytes.toString('utf8')
        text.split(/\r?\n/).forEach((line, index) => {
          if (re.test(line)) matches.push({ path: rel, line: index + 1, text: line })
        })
        if (options?.maxMatches && matches.length >= options.maxMatches) {
          return matches.slice(0, options.maxMatches)
        }
      }
      return limitItems(matches, options?.maxMatches)
    },
  }
}

export function isSameWorkspacePath(
  a: string,
  b: string,
  platform: NodeJS.Platform = process.platform,
): boolean {
  const left = path.resolve(a)
  const right = path.resolve(b)
  return platform === 'win32'
    ? left.toLowerCase() === right.toLowerCase()
    : left === right
}

async function tryRipgrepFiles(
  pattern: string,
  cwd: string,
  signal?: AbortSignal,
): Promise<string[] | undefined> {
  try {
    const { stdout } = await execFileAsync('rg', ['--files', '-g', pattern], {
      cwd,
      signal,
      windowsHide: true,
      maxBuffer: 10 * 1024 * 1024,
    })
    return stdout.split(/\r?\n/).filter(Boolean).map(line => line.replace(/\\/g, '/'))
  } catch (error) {
    if (isCommandNotFound(error)) return undefined
    return undefined
  }
}

async function tryRipgrepSearch(
  pattern: string,
  cwd: string,
  options?: { include?: string; maxMatches?: number; signal?: AbortSignal },
): Promise<GrepMatch[] | undefined> {
  const args = ['--line-number', '--ignore-case', '--no-heading', '--color', 'never']
  if (options?.include) args.push('-g', options.include)
  args.push(pattern)
  try {
    const { stdout } = await execFileAsync('rg', args, {
      cwd,
      signal: options?.signal,
      windowsHide: true,
      maxBuffer: 10 * 1024 * 1024,
    })
    return parseRipgrepLines(stdout, options?.maxMatches)
  } catch (error: any) {
    if (error?.code === 1 && typeof error.stdout === 'string') {
      return parseRipgrepLines(error.stdout, options?.maxMatches)
    }
    if (isCommandNotFound(error)) return undefined
    return undefined
  }
}

function parseRipgrepLines(stdout: string, maxMatches?: number): GrepMatch[] {
  const matches: GrepMatch[] = []
  for (const line of stdout.split(/\r?\n/)) {
    if (!line) continue
    const first = line.indexOf(':')
    const second = first === -1 ? -1 : line.indexOf(':', first + 1)
    if (first === -1 || second === -1) continue
    const lineNumber = Number(line.slice(first + 1, second))
    if (!Number.isFinite(lineNumber)) continue
    matches.push({
      path: line.slice(0, first).replace(/\\/g, '/'),
      line: lineNumber,
      text: line.slice(second + 1),
    })
    if (maxMatches && matches.length >= maxMatches) break
  }
  return matches
}

function limitItems<T>(items: T[], max?: number): T[] {
  return max && max > 0 && items.length > max ? items.slice(0, max) : items
}

function isLikelyBinary(bytes: Buffer): boolean {
  return bytes.subarray(0, Math.min(bytes.length, 8000)).includes(0)
}

function isCommandNotFound(error: unknown): boolean {
  return Boolean(error && typeof error === 'object' && (error as { code?: unknown }).code === 'ENOENT')
}

function readTextInMemory(
  raw: string,
  mtimeMs: number,
  offset: number,
  maxLines?: number,
  maxBytes?: number,
): WorkspaceTextRange {
  const text = raw.charCodeAt(0) === 0xfeff ? raw.slice(1) : raw
  const lines = text.replace(/\r\n/g, '\n').split('\n')
  const selected = lines.slice(offset, maxLines === undefined ? undefined : offset + maxLines)
  const content = selected.join('\n')
  if (maxBytes !== undefined && Buffer.byteLength(content, 'utf8') > maxBytes) {
    throw new Error('Selected file content exceeds maximum allowed size.')
  }
  return {
    content,
    startLine: offset + 1,
    numLines: selected.length,
    totalLines: lines.length,
    totalBytes: Buffer.byteLength(text, 'utf8'),
    readBytes: Buffer.byteLength(content, 'utf8'),
    mtimeMs,
  }
}

async function readTextRangeStreaming(
  filePath: string,
  mtimeMs: number,
  offset: number,
  maxLines?: number,
  maxBytes?: number,
  signal?: AbortSignal,
): Promise<WorkspaceTextRange> {
  const stream = createReadStream(filePath, { encoding: 'utf8' })
  const selected: string[] = []
  let buffer = ''
  let lineIndex = 0
  let totalBytes = 0
  let readBytes = 0
  let truncated = false
  const endLine = maxLines === undefined ? Infinity : offset + maxLines

  return await new Promise((resolve, reject) => {
    signal?.addEventListener('abort', () => {
      stream.destroy()
      reject(new Error('Read aborted'))
    })
    stream.on('data', chunk => {
      const text = String(chunk)
      totalBytes += Buffer.byteLength(text, 'utf8')
      buffer += text
      let idx: number
      while ((idx = buffer.indexOf('\n')) !== -1) {
        const rawLine = buffer.slice(0, idx).replace(/\r$/, '')
        buffer = buffer.slice(idx + 1)
        if (lineIndex >= offset && lineIndex < endLine) {
          const nextBytes = readBytes + Buffer.byteLength(rawLine, 'utf8') + (selected.length ? 1 : 0)
          if (maxBytes !== undefined && nextBytes > maxBytes) {
            truncated = true
            stream.destroy()
            break
          }
          readBytes = nextBytes
          selected.push(rawLine)
        }
        lineIndex++
      }
    })
    stream.on('error', reject)
    stream.on('close', () => {
      if (buffer && !truncated) {
        if (lineIndex >= offset && lineIndex < endLine) selected.push(buffer.replace(/\r$/, ''))
        lineIndex++
      }
      resolve({
        content: selected.join('\n'),
        startLine: offset + 1,
        numLines: selected.length,
        totalLines: lineIndex,
        totalBytes,
        readBytes,
        mtimeMs,
        truncated,
      })
    })
  })
}

function globToRegExp(pattern: string): RegExp {
  const normalized = pattern.replace(/\\/g, '/').replace(/^\.\//, '')
  let source = ''
  for (let index = 0; index < normalized.length; index++) {
    const char = normalized[index]
    const next = normalized[index + 1]
    if (char === '*' && next === '*') {
      if (normalized[index + 2] === '/') {
        source += '(?:[^/]+/)*'
        index += 2
      } else {
        source += '.*'
        index++
      }
      continue
    }
    if (char === '*') {
      source += '[^/]*'
      continue
    }
    if (char === '?') {
      source += '[^/]'
      continue
    }
    source += char.replace(/[.+^${}()|[\]\\]/g, '\\$&')
  }
  return new RegExp(`^${source}$`)
}
