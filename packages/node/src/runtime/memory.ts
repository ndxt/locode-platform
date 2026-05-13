import { readFile, readdir, stat } from 'node:fs/promises'
import { homedir } from 'node:os'
import { dirname, extname, isAbsolute, join, parse, relative, resolve } from 'node:path'
import type { WorkspaceAdapter } from '@local/claude-code-agent-core/adapters/types'
import type { MemoryRuntimeOptions } from '@local/claude-code-agent-core/runtime/types'

const DEFAULT_MAX_FILE_CHARS = 40_000
const DEFAULT_MAX_INCLUDE_DEPTH = 5

const TEXT_EXTENSIONS = new Set([
  '.css',
  '.csv',
  '.html',
  '.htm',
  '.js',
  '.json',
  '.jsx',
  '.md',
  '.mjs',
  '.py',
  '.rb',
  '.rs',
  '.scss',
  '.text',
  '.toml',
  '.ts',
  '.tsx',
  '.txt',
  '.xml',
  '.yaml',
  '.yml',
])

export interface LoadedMemoryFile {
  path: string
  type: 'User' | 'Project' | 'Local'
  content: string
  parent?: string
  paths?: string[]
}

type ParsedMemoryFile = {
  content: string
  includes: string[]
  paths?: string[]
}

export class RuntimeMemoryLoader {
  private readonly cache = new Map<string, { mtimeMs: number; size: number; value: ParsedMemoryFile | null }>()
  private readonly options: Required<MemoryRuntimeOptions>

  constructor(
    private readonly input: {
      cwd: string
      workspace: WorkspaceAdapter
      options?: MemoryRuntimeOptions
    },
  ) {
    this.options = {
      enabled: input.options?.enabled ?? false,
      includeUser: input.options?.includeUser ?? true,
      includeProject: input.options?.includeProject ?? true,
      includeLocal: input.options?.includeLocal ?? true,
      includeRules: input.options?.includeRules ?? true,
      includeExternalIncludes: input.options?.includeExternalIncludes ?? false,
      maxFileChars: input.options?.maxFileChars ?? DEFAULT_MAX_FILE_CHARS,
      maxIncludeDepth: input.options?.maxIncludeDepth ?? DEFAULT_MAX_INCLUDE_DEPTH,
    }
  }

  async loadSystemPromptBlock(): Promise<string | undefined> {
    if (!this.options.enabled) return undefined
    const files = await this.loadFiles()
    if (files.length === 0) return undefined
    return [
      'Codebase and user instructions are shown below. Be sure to adhere to these instructions. IMPORTANT: These instructions OVERRIDE any default behavior and you MUST follow them exactly as written.',
      '',
      ...files.map(file => formatMemoryFile(file)),
    ].join('\n')
  }

  async loadFiles(): Promise<LoadedMemoryFile[]> {
    if (!this.options.enabled) return []
    const processed = new Set<string>()
    const out: LoadedMemoryFile[] = []

    if (this.options.includeUser) {
      out.push(...await this.processMemoryFile(join(homedir(), '.claude', 'CLAUDE.md'), 'User', processed))
      if (this.options.includeRules) {
        out.push(...await this.processRulesDir(join(homedir(), '.claude', 'rules'), 'User', processed))
      }
    }

    const dirs = directoriesFromRootToCwd(this.input.cwd)
    if (this.options.includeProject) {
      for (const dir of dirs) {
        out.push(...await this.processMemoryFile(join(dir, 'CLAUDE.md'), 'Project', processed))
        out.push(...await this.processMemoryFile(join(dir, '.claude', 'CLAUDE.md'), 'Project', processed))
        if (this.options.includeRules) {
          out.push(...await this.processRulesDir(join(dir, '.claude', 'rules'), 'Project', processed))
        }
      }
    }

    if (this.options.includeLocal) {
      for (const dir of dirs) {
        out.push(...await this.processMemoryFile(join(dir, 'CLAUDE.local.md'), 'Local', processed))
      }
    }

    return out.filter(file => this.pathsMatch(file.paths))
  }

  private async processRulesDir(
    dir: string,
    type: LoadedMemoryFile['type'],
    processed: Set<string>,
  ): Promise<LoadedMemoryFile[]> {
    let entries
    try {
      entries = await readdir(dir, { withFileTypes: true })
    } catch {
      return []
    }
    const out: LoadedMemoryFile[] = []
    for (const entry of entries.sort((a, b) => a.name.localeCompare(b.name))) {
      const fullPath = join(dir, entry.name)
      if (entry.isDirectory()) {
        out.push(...await this.processRulesDir(fullPath, type, processed))
      } else if (entry.isFile() && extname(entry.name).toLowerCase() === '.md') {
        out.push(...await this.processMemoryFile(fullPath, type, processed))
      }
    }
    return out
  }

  private async processMemoryFile(
    filePath: string,
    type: LoadedMemoryFile['type'],
    processed: Set<string>,
    depth = 0,
    parent?: string,
  ): Promise<LoadedMemoryFile[]> {
    const normalized = resolve(filePath).toLowerCase()
    if (processed.has(normalized) || depth >= this.options.maxIncludeDepth) return []
    if (!isAllowedTextFile(filePath)) return []
    processed.add(normalized)

    const parsed = await this.readParsed(filePath)
    if (!parsed || !parsed.content.trim()) return []

    const out: LoadedMemoryFile[] = [{
      path: filePath,
      type,
      content: parsed.content,
      parent,
      paths: parsed.paths,
    }]

    for (const includePath of parsed.includes) {
      const external = !isInside(this.input.cwd, includePath)
      if (external && !this.options.includeExternalIncludes) continue
      out.push(...await this.processMemoryFile(includePath, type, processed, depth + 1, filePath))
    }
    return out
  }

  private async readParsed(filePath: string): Promise<ParsedMemoryFile | null> {
    let info
    try {
      info = await stat(filePath)
      if (!info.isFile()) return null
    } catch {
      return null
    }

    const cached = this.cache.get(filePath)
    if (cached && cached.mtimeMs === info.mtimeMs && cached.size === info.size) {
      return cached.value
    }

    const raw = await readFile(filePath, 'utf8')
    const parsed = parseMemoryContent(raw, filePath, this.options.maxFileChars)
    this.cache.set(filePath, { mtimeMs: info.mtimeMs, size: info.size, value: parsed })
    return parsed
  }

  private pathsMatch(paths: string[] | undefined): boolean {
    if (!paths || paths.length === 0) return true
    const relCwd = normalizePath(relative(this.input.workspace.cwd(), this.input.cwd)) || '.'
    return paths.some(pattern => globMatch(pattern, relCwd))
  }
}

function parseMemoryContent(raw: string, filePath: string, maxChars: number): ParsedMemoryFile {
  const withoutComments = stripHtmlComments(raw)
  const { content, frontmatter } = parseFrontmatter(withoutComments)
  const truncated = content.length > maxChars
    ? `${content.slice(0, maxChars)}\n\n[Memory file truncated due to maxFileChars=${maxChars}.]`
    : content
  return {
    content: truncated,
    includes: extractIncludes(content, dirname(filePath)),
    paths: parseFrontmatterPaths(frontmatter),
  }
}

function parseFrontmatter(content: string): { content: string; frontmatter?: string } {
  const normalized = content.replace(/\r\n/g, '\n')
  if (!normalized.startsWith('---\n')) return { content }
  const end = normalized.indexOf('\n---', 4)
  if (end === -1) return { content }
  return {
    frontmatter: normalized.slice(4, end).trim(),
    content: normalized.slice(end + 4).replace(/^\r?\n/, ''),
  }
}

function parseFrontmatterPaths(frontmatter: string | undefined): string[] | undefined {
  if (!frontmatter) return undefined
  const lines = frontmatter.split(/\r?\n/)
  const out: string[] = []
  for (let index = 0; index < lines.length; index++) {
    const line = lines[index]?.trim()
    if (!line) continue
    const inline = line.match(/^paths:\s*\[(.*)]\s*$/)
    if (inline) {
      out.push(...inline[1].split(',').map(cleanYamlValue).filter(Boolean))
      continue
    }
    const single = line.match(/^paths:\s*(.+)$/)
    if (single && !single[1].startsWith('[')) {
      out.push(cleanYamlValue(single[1]))
      continue
    }
    if (line === 'paths:') {
      for (let child = index + 1; child < lines.length; child++) {
        const childLine = lines[child]
        if (!childLine?.startsWith(' ') && !childLine?.startsWith('-')) break
        const match = childLine.trim().match(/^-\s*(.+)$/)
        if (match) out.push(cleanYamlValue(match[1]))
        index = child
      }
    }
  }
  return out.filter(Boolean)
}

function cleanYamlValue(value: string): string {
  return value.trim().replace(/^['"]|['"]$/g, '')
}

function extractIncludes(content: string, baseDir: string): string[] {
  const out = new Set<string>()
  let inFence = false
  for (const line of content.split(/\r?\n/)) {
    if (/^\s*```/.test(line)) {
      inFence = !inFence
      continue
    }
    if (inFence) continue
    const regex = /(?:^|\s)@((?:[^\s\\]|\\ )+)/g
    let match
    while ((match = regex.exec(line)) !== null) {
      let includePath = match[1].replace(/\\ /g, ' ')
      const hash = includePath.indexOf('#')
      if (hash !== -1) includePath = includePath.slice(0, hash)
      if (!includePath || includePath.startsWith('@')) continue
      if (includePath.startsWith('~/')) {
        out.add(resolve(homedir(), includePath.slice(2)))
      } else if (isAbsolute(includePath)) {
        out.add(resolve(includePath))
      } else if (/^[A-Za-z0-9._/-]/.test(includePath)) {
        out.add(resolve(baseDir, includePath))
      }
    }
  }
  return [...out].filter(isAllowedTextFile)
}

function stripHtmlComments(value: string): string {
  return value.replace(/<!--[\s\S]*?-->/g, '')
}

function directoriesFromRootToCwd(cwd: string): string[] {
  const out: string[] = []
  let current = resolve(cwd)
  while (true) {
    out.push(current)
    const parent = dirname(current)
    if (parent === current || current === parse(current).root) break
    current = parent
  }
  return out.reverse()
}

function formatMemoryFile(file: LoadedMemoryFile): string {
  const parent = file.parent ? ` included from ${file.parent}` : ''
  return [`## ${file.type} memory: ${file.path}${parent}`, file.content.trim(), ''].join('\n')
}

function isAllowedTextFile(filePath: string): boolean {
  const ext = extname(filePath).toLowerCase()
  return !ext || TEXT_EXTENSIONS.has(ext)
}

function isInside(root: string, target: string): boolean {
  const rel = relative(resolve(root), resolve(target))
  return rel === '' || Boolean(rel && !rel.startsWith('..') && !isAbsolute(rel))
}

function globMatch(pattern: string, value: string): boolean {
  const normalizedPattern = normalizePath(pattern)
  const normalizedValue = normalizePath(value)
  const regex = new RegExp(`^${escapeRegex(normalizedPattern)
    .replace(/\*\*/g, '.*')
    .replace(/\*/g, '[^/]*')}$`)
  return regex.test(normalizedValue)
}

function normalizePath(value: string): string {
  return value.replaceAll('\\', '/').replace(/^\.\//, '')
}

function escapeRegex(value: string): string {
  return value.replace(/[.+^${}()|[\]\\]/g, '\\$&')
}
