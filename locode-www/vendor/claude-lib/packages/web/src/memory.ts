import type {
  MemoryRuntimeOptions,
  RuntimeMemoryService,
  RuntimeServiceFactories,
  WorkspaceAdapter,
} from '@local/claude-code-agent-runtime/browser'

const DEFAULT_MAX_FILE_CHARS = 40_000

const WEB_RUNTIME_PLATFORM_INSTRUCTIONS = [
  '## Web runtime platform constraints',
  '- The browser workspace is a virtual IndexedDB workspace mounted at `/workspace`; it is not a local filesystem path visible to `bash`, `node`, or other host process commands.',
  '- Skill bundled scripts and workspace scripts are not executable in browser-only Web mode. Treat `scripts/` files as reference material unless an explicit browser-safe tool is available.',
  '- Do not call Agent/subagent to run `bash`, `node`, shell commands, or Skill scripts against `/workspace`.',
  '- When a Skill asks for script execution and no executable browser-safe tool exists, report that script execution is unavailable in Web mode and follow the Skill fallback or manual validation path.',
].join('\n')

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
  if (options.includeAgents) {
    candidates.push('.claude/AGENTS.md')
    candidates.push('AGENTS.md')
  }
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
    const sections = [
      'Web runtime platform constraints are shown below. These constraints describe host capabilities and take precedence over workspace instructions.',
      '',
      WEB_RUNTIME_PLATFORM_INSTRUCTIONS,
    ]
    if (files.length === 0) return sections.join('\n')
    return [
      ...sections,
      '',
      'Codebase and user instructions are shown below. Be sure to adhere to these instructions unless they conflict with the Web runtime platform constraints above. IMPORTANT: These instructions OVERRIDE default behavior but do not grant unavailable host capabilities.',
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
