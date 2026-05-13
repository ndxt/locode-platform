import { execFile } from 'node:child_process'
import { readdir, readFile } from 'node:fs/promises'
import path from 'node:path'
import { promisify } from 'node:util'
import type { GrepMatch, WorkspaceAdapter } from './types.js'

const execFileAsync = promisify(execFile)

type ResolvePath = (input: string, base?: string) => Promise<string>

export function createWorkspaceSearch(input: {
  root: string
  useRipgrep: boolean
  maxSearchResults?: number
  resolvePath: ResolvePath
}): Pick<WorkspaceAdapter, 'glob' | 'grep'> {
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

  async function glob(
    pattern: string,
    globOptions?: { cwd?: string; maxResults?: number; signal?: AbortSignal },
  ): Promise<string[]> {
    const base = await input.resolvePath(globOptions?.cwd ?? input.root)
    if (input.useRipgrep) {
      const rgMatches = await tryRipgrepFiles(pattern, base, globOptions?.signal)
      if (rgMatches) return limitItems(rgMatches, globOptions?.maxResults ?? input.maxSearchResults)
    }
    const files: string[] = []
    await walkFiles(base, files)
    const re = globToRegExp(pattern)
    return limitItems(
      files
        .map(file => path.relative(base, file).replace(/\\/g, '/'))
        .filter(file => re.test(file)),
      globOptions?.maxResults ?? input.maxSearchResults,
    )
  }

  return {
    glob,
    async grep(pattern, options) {
      const base = await input.resolvePath(options?.cwd ?? input.root)
      if (input.useRipgrep) {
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
