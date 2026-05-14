import type {
  MemoryRuntimeOptions,
  RuntimeMemoryService,
  RuntimeServiceFactories,
  WorkspaceAdapter,
} from '@local/claude-code-agent-runtime/browser'

const DEFAULT_MAX_FILE_CHARS = 40_000

export interface BrowserWorkspaceMemoryOptions {
  includeAgents?: boolean
  includeClaude?: boolean
  includeRules?: boolean
  maxFileChars?: number
}

export interface BrowserWorkspaceInstructionFile {
  path: string
  relativePath: string
  content: string
  truncated: boolean
}

export function createBrowserWorkspaceMemoryServiceFactory(
  options: BrowserWorkspaceMemoryOptions = {},
): NonNullable<RuntimeServiceFactories['createMemoryService']> {
  return input => new BrowserWorkspaceMemoryService({
    workspace: input.workspace,
    cwd: input.currentDirectory,
    options: normalizeOptions(mergeMemoryOptions(options, input.options)),
  })
}

export async function listBrowserWorkspaceInstructionFiles(input: {
  workspace: WorkspaceAdapter
  cwd: string
  options?: BrowserWorkspaceMemoryOptions
}): Promise<BrowserWorkspaceInstructionFile[]> {
  const options = normalizeOptions(input.options)
  const candidates: string[] = []
  if (options.includeAgents) candidates.push('AGENTS.md')
  if (options.includeClaude) {
    candidates.push('CLAUDE.md')
    candidates.push('.claude/CLAUDE.md')
  }
  if (options.includeRules) {
    candidates.push(...await input.workspace.glob('.claude/rules/**/*.md', { cwd: input.cwd }))
  }

  const out: BrowserWorkspaceInstructionFile[] = []
  const seen = new Set<string>()
  for (const relativePath of candidates) {
    if (seen.has(relativePath)) continue
    seen.add(relativePath)
    const fullPath = await input.workspace.resolvePath(relativePath, input.cwd)
    const source = await input.workspace.readTextWithMetadata(fullPath)
    if (!source.exists || !source.content.trim()) continue
    const { content, truncated } = truncateInstructionContent(source.content, options.maxFileChars)
    out.push({
      path: fullPath,
      relativePath,
      content,
      truncated,
    })
  }
  return out
}

class BrowserWorkspaceMemoryService implements RuntimeMemoryService {
  constructor(
    private readonly input: {
      workspace: WorkspaceAdapter
      cwd: string
      options: Required<BrowserWorkspaceMemoryOptions>
    },
  ) {}

  async loadSystemPromptBlock(): Promise<string | undefined> {
    const files = await listBrowserWorkspaceInstructionFiles(this.input)
    if (files.length === 0) return undefined
    return [
      'Codebase and user instructions are shown below. Be sure to adhere to these instructions. IMPORTANT: These instructions OVERRIDE any default behavior and you MUST follow them exactly as written.',
      '',
      ...files.map(formatInstructionFile),
    ].join('\n')
  }
}

function mergeMemoryOptions(
  factoryOptions: BrowserWorkspaceMemoryOptions,
  runtimeOptions: MemoryRuntimeOptions | undefined,
): BrowserWorkspaceMemoryOptions {
  return {
    includeAgents: factoryOptions.includeAgents,
    includeClaude: factoryOptions.includeClaude ?? runtimeOptions?.includeProject,
    includeRules: factoryOptions.includeRules ?? runtimeOptions?.includeRules,
    maxFileChars: factoryOptions.maxFileChars ?? runtimeOptions?.maxFileChars,
  }
}

function normalizeOptions(options: BrowserWorkspaceMemoryOptions | undefined): Required<BrowserWorkspaceMemoryOptions> {
  return {
    includeAgents: options?.includeAgents ?? true,
    includeClaude: options?.includeClaude ?? true,
    includeRules: options?.includeRules ?? true,
    maxFileChars: options?.maxFileChars ?? DEFAULT_MAX_FILE_CHARS,
  }
}

function truncateInstructionContent(content: string, maxFileChars: number): { content: string; truncated: boolean } {
  const normalized = content.replace(/\r\n/g, '\n').trim()
  if (normalized.length <= maxFileChars) return { content: normalized, truncated: false }
  return {
    content: `${normalized.slice(0, maxFileChars)}\n\n[Instruction file truncated due to maxFileChars=${maxFileChars}.]`,
    truncated: true,
  }
}

function formatInstructionFile(file: BrowserWorkspaceInstructionFile): string {
  return [`## Project instructions: ${file.path}`, file.content, ''].join('\n')
}
