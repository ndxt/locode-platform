import { readFile } from 'node:fs/promises'
import { relative, resolve } from 'node:path'
import type {
  McpResource,
  SkillProvider,
  WorkspaceAdapter,
} from '@local/claude-code-agent-runtime/node'

type WebSkillDefinition = Awaited<ReturnType<SkillProvider['listSkills']>>[number]

export interface SkillResourceSuggestion {
  uri: string
  reason: string
}

export interface SkillResourceReadResult {
  status: 200 | 400 | 404
  uri?: string
  resource?: string
  error?: string
  suggestions?: SkillResourceSuggestion[]
}

export interface WebSkillRegistryOptions {
  provider: SkillProvider
  workspace: WorkspaceAdapter
  instructionFiles: string[]
  locodeWwwRoot: string
  server: string
  skillResourcePrefix?: string
}

interface SkillResourceIndex {
  skills: IndexedSkill[]
  resources: McpResource[]
  byUri: Map<string, IndexedResource>
}

interface IndexedSkill {
  name: string
  description?: string
  skillRoot: string
  skillFileUri: string
  referenceIndexUri: string
  referenceFiles: IndexedResource[]
}

interface IndexedResource {
  uri: string
  name: string
  filePath?: string
  skillName?: string
  relativePath?: string
  mimeType: string
  description: string
  virtualContent?: string
}

const DEFAULT_SKILL_RESOURCE_PREFIX = 'skill://'
const CATALOG_RESOURCE_URI = `${DEFAULT_SKILL_RESOURCE_PREFIX}_catalog.md`
const INSTRUCTIONS_RESOURCE_URI = `${DEFAULT_SKILL_RESOURCE_PREFIX}_instructions/AGENTS.md`

export function createWebSkillRegistry(options: WebSkillRegistryOptions): WebSkillRegistry {
  return new WebSkillRegistry(options)
}

export class WebSkillRegistry {
  private readonly provider: SkillProvider
  private readonly workspace: WorkspaceAdapter
  private readonly instructionFiles: string[]
  private readonly locodeWwwRoot: string
  private readonly server: string
  private readonly prefix: string

  constructor(options: WebSkillRegistryOptions) {
    this.provider = options.provider
    this.workspace = options.workspace
    this.instructionFiles = options.instructionFiles
    this.locodeWwwRoot = options.locodeWwwRoot
    this.server = options.server
    this.prefix = options.skillResourcePrefix ?? DEFAULT_SKILL_RESOURCE_PREFIX
  }

  async listResources(): Promise<McpResource[]> {
    const index = await this.buildIndex()
    return index.resources
  }

  async readResource(uri: string | undefined): Promise<SkillResourceReadResult> {
    if (!uri?.trim()) {
      return { status: 400, uri, error: 'Invalid skill resource URI.' }
    }
    const normalizedUri = normalizeUri(uri)
    const index = await this.buildIndex()
    const resource = index.byUri.get(normalizedUri)
    if (resource) return this.readIndexedResource(resource)

    const parsed = this.parseSkillUri(normalizedUri)
    if (!parsed.valid) {
      return { status: 400, uri, error: parsed.error ?? 'Invalid skill resource URI.' }
    }

    const directoryIndex = this.resolveDirectoryIndex(parsed.skillName, parsed.relativePath, index)
    if (directoryIndex) return this.readIndexedResource(directoryIndex)

    return {
      status: 404,
      uri,
      error: 'Skill resource not found.',
      suggestions: this.suggestResources(normalizedUri, parsed, index),
    }
  }

  private async readIndexedResource(resource: IndexedResource): Promise<SkillResourceReadResult> {
    if (resource.virtualContent !== undefined) {
      return { status: 200, uri: resource.uri, resource: resource.virtualContent }
    }
    if (!resource.filePath) {
      return { status: 404, uri: resource.uri, error: 'Skill resource not found.' }
    }
    const source = await this.workspace.readTextWithMetadata(resource.filePath)
    if (!source.exists) {
      return { status: 404, uri: resource.uri, error: 'Skill resource not found.' }
    }
    return { status: 200, uri: resource.uri, resource: source.content }
  }

  private async buildIndex(): Promise<SkillResourceIndex> {
    const skills = await this.provider.listSkills({
      cwd: this.workspace.cwd(),
      workspace: this.workspace,
    })
    const indexedSkills = await this.indexSkills(skills)
    const virtualResources = await this.buildVirtualResources(indexedSkills)
    const realResources = indexedSkills.flatMap((skill) => skill.referenceFiles)
    const indexedResources = [...virtualResources, ...realResources]
    const resources = indexedResources.map((resource) => ({
      uri: resource.uri,
      name: resource.name,
      description: resource.description,
      mimeType: resource.mimeType,
      server: this.server,
    }))
    return {
      skills: indexedSkills,
      resources,
      byUri: new Map(indexedResources.map((resource) => [resource.uri, resource])),
    }
  }

  private async indexSkills(skills: WebSkillDefinition[]): Promise<IndexedSkill[]> {
    const indexed: IndexedSkill[] = []
    for (const skill of skills.sort((a, b) => a.name.localeCompare(b.name))) {
      if (!skill.skillRoot) continue
      const referenceFiles = await this.indexSkillReferences(skill)
      indexed.push({
        name: skill.name,
        description: skill.description,
        skillRoot: skill.skillRoot,
        skillFileUri: this.skillResourceUri(skill.name, 'SKILL.md'),
        referenceIndexUri: this.skillResourceUri(skill.name, 'references/_index.md'),
        referenceFiles,
      })
    }
    return indexed
  }

  private async indexSkillReferences(skill: WebSkillDefinition): Promise<IndexedResource[]> {
    if (!skill.skillRoot) return []
    const groups = await Promise.all([
      this.workspace.glob('references/**/*', { cwd: skill.skillRoot }),
      this.workspace.glob('assets/**/*.md', { cwd: skill.skillRoot }),
    ])
    const files = [...new Set(groups.flat())]
    const resources: IndexedResource[] = []
    for (const file of files.sort((a, b) => a.localeCompare(b))) {
      const relativeFile = normalizeSkillResourcePath(file)
      if (
        !relativeFile ||
        (!relativeFile.startsWith('references/') && !/^assets\/.+\.md$/.test(relativeFile))
      )
        continue
      const filePath = resolve(skill.skillRoot, relativeFile)
      const stat = await this.workspace.stat(filePath)
      if (!stat.exists || !stat.isFile) continue
      resources.push({
        uri: this.skillResourceUri(skill.name, relativeFile),
        name: `${skill.name}/${relativeFile}`,
        filePath,
        skillName: skill.name,
        relativePath: relativeFile,
        mimeType: mimeTypeForSkillResource(relativeFile),
        description: `Skill ${skill.name} ${relativeFile.startsWith('assets/') ? 'Markdown asset' : 'reference'}: ${relativeFile}`,
      })
    }
    return resources
  }

  private async buildVirtualResources(skills: IndexedSkill[]): Promise<IndexedResource[]> {
    const resources: IndexedResource[] = [
      {
        uri: this.catalogUri(),
        name: 'Web Skill catalog',
        mimeType: 'text/markdown',
        description: 'Catalog of Web-managed Locode skills and their reference URIs.',
        virtualContent: this.buildCatalog(skills),
      },
      {
        uri: this.instructionsUri(),
        name: 'Default Web Skill instructions',
        mimeType: 'text/markdown',
        description: 'Default instructions injected by the Web agent sidecar.',
        virtualContent: await this.buildInstructionsResource(),
      },
    ]
    for (const skill of skills) {
      resources.push({
        uri: skill.skillFileUri,
        name: `${skill.name}/SKILL.md`,
        filePath: resolve(skill.skillRoot, 'SKILL.md'),
        skillName: skill.name,
        relativePath: 'SKILL.md',
        mimeType: 'text/markdown',
        description: `Skill ${skill.name} entrypoint markdown.`,
      })
      resources.push({
        uri: skill.referenceIndexUri,
        name: `${skill.name}/references/_index.md`,
        skillName: skill.name,
        relativePath: 'references/_index.md',
        mimeType: 'text/markdown',
        description: `Generated reference index for skill ${skill.name}.`,
        virtualContent: this.buildSkillReferenceIndex(skill),
      })
    }
    return resources
  }

  private buildCatalog(skills: IndexedSkill[]): string {
    return [
      '# Web Skill Catalog',
      '',
      'These skills are managed by the Web agent sidecar and exposed as virtual MCP resources.',
      'Do not guess reference file names. Invoke `Skill <name>` or read the generated index first, then read the exact URI listed there.',
      '',
      `- Default instructions: \`${this.instructionsUri()}\``,
      '',
      ...skills.flatMap((skill) => [
        `## ${skill.name}`,
        '',
        skill.description ? `${skill.description}` : '',
        '',
        `- Invoke: \`Skill ${skill.name}\``,
        `- Skill file: \`${skill.skillFileUri}\``,
        `- Reference index: \`${skill.referenceIndexUri}\``,
        ...this.keyReferenceLines(skill),
        '',
      ]),
    ]
      .filter((line) => line !== undefined)
      .join('\n')
  }

  private buildSkillReferenceIndex(skill: IndexedSkill): string {
    const files = skill.referenceFiles
    return [
      `# ${skill.name} Reference Index`,
      '',
      'Read only the smallest reference files or Markdown assets needed for the current task.',
      'Use the exact `skill://` URI shown here; do not invent alternate schema or reference names.',
      '',
      `- Skill file: \`${skill.skillFileUri}\``,
      '',
      '## References',
      '',
      ...(files.length
        ? files.map((file) => `- \`${file.uri}\` - ${file.relativePath}`)
        : ['No reference files found.']),
      '',
    ].join('\n')
  }

  private async buildInstructionsResource(): Promise<string> {
    const blocks: string[] = []
    for (const file of this.instructionFiles) {
      let content = ''
      try {
        content = await readFile(file, 'utf8')
      } catch {
        continue
      }
      const normalized = content.replace(/\r\n/g, '\n').trim()
      if (!normalized) continue
      blocks.push(
        [`## ${toPosixPath(relative(this.locodeWwwRoot, file)) || file}`, '', normalized].join(
          '\n',
        ),
      )
    }
    return [
      '# Default Web Skill Instructions',
      '',
      'These instructions are injected by the Web agent sidecar. Project workspace instructions still take precedence.',
      '',
      ...blocks,
      '',
    ].join('\n')
  }

  private keyReferenceLines(skill: IndexedSkill): string[] {
    const preferredNames = new Set([
      'references/db-document-schema.md',
      'references/api-gateway-schema.md',
      'references/api-patterns.md',
      'references/page-schema.md',
      'references/menu-contract.md',
      'references/flow-schema.md',
      'references/flow-document-schema.md',
      'references/nodes/index.md',
      'references/components/index.md',
      'references/checklist.md',
      'references/validation-rules.md',
    ])
    const keyFiles = skill.referenceFiles
      .filter((file) => file.relativePath && preferredNames.has(file.relativePath))
      .slice(0, 8)
    if (!keyFiles.length) return []
    return ['- Key references:', ...keyFiles.map((file) => `  - \`${file.uri}\``)]
  }

  private resolveDirectoryIndex(
    skillName: string,
    relativePath: string,
    index: SkillResourceIndex,
  ): IndexedResource | undefined {
    const normalized = relativePath.replace(/\/+$/, '')
    if (!normalized || normalized === 'references') {
      return index.byUri.get(this.skillResourceUri(skillName, 'references/_index.md'))
    }
    return undefined
  }

  private suggestResources(
    uri: string,
    parsed: ParsedSkillUri,
    index: SkillResourceIndex,
  ): SkillResourceSuggestion[] {
    const suggestions: SkillResourceSuggestion[] = []
    const alias = this.aliasSuggestion(parsed.skillName, parsed.relativePath)
    if (alias) suggestions.push(alias)

    const candidates = index.resources
      .filter((resource) => shouldSuggestForSkill(resource.uri, parsed.skillName))
      .map((resource) => ({
        resource,
        score: suggestionScore(uri, resource.uri),
      }))
      .filter((item) => item.score > 0)
      .sort((a, b) => b.score - a.score || a.resource.uri.localeCompare(b.resource.uri))
      .slice(0, 5)
      .map((item) => ({
        uri: item.resource.uri,
        reason: `Closest available Web skill resource for ${parsed.relativePath}.`,
      }))

    for (const candidate of candidates) {
      if (!suggestions.some((item) => item.uri === candidate.uri)) suggestions.push(candidate)
    }
    if (suggestions.length === 0) {
      suggestions.push({
        uri: this.catalogUri(),
        reason: 'Read the Web Skill catalog to discover valid skill resource URIs.',
      })
    }
    return suggestions.slice(0, 5)
  }

  private aliasSuggestion(
    skillName: string,
    relativePath: string,
  ): SkillResourceSuggestion | undefined {
    const fileName = relativePath.split('/').pop()
    if (!fileName) return undefined
    if (fileName === 'AGENTS.md') {
      return {
        uri: this.instructionsUri(),
        reason:
          'Default Web instructions are exposed as a sidecar instruction resource, not under a skill reference folder.',
      }
    }
    const aliases: Record<string, string> = {
      'api-document-schema.md': 'references/api-gateway-schema.md',
      'menu-schema.md': 'references/menu-contract.md',
      'project-structure.md': 'references/file-relationships.md',
      'workspace-schema.md': 'references/minimal-dsl.md',
    }
    const target = aliases[fileName]
    if (!target) return undefined
    return {
      uri: this.skillResourceUri(skillName, target),
      reason: `Use the actual ${skillName} reference file name.`,
    }
  }

  private parseSkillUri(uri: string): ParsedSkillUri {
    if (!uri.startsWith(this.prefix)) {
      return { valid: false, skillName: '', relativePath: '', error: 'Invalid skill resource URI.' }
    }
    const rest = uri.slice(this.prefix.length)
    const slashIndex = rest.indexOf('/')
    if (slashIndex <= 0) {
      return { valid: false, skillName: '', relativePath: '', error: 'Invalid skill resource URI.' }
    }
    const skillName = safeDecodeURIComponent(rest.slice(0, slashIndex))?.trim()
    const decodedPath = safeDecodeURIComponent(rest.slice(slashIndex + 1))
    const relativePath = decodedPath ? normalizeSkillResourcePath(decodedPath) : undefined
    if (!skillName || !relativePath) {
      return {
        valid: false,
        skillName: skillName ?? '',
        relativePath: '',
        error: 'Invalid skill resource URI.',
      }
    }
    return { valid: true, skillName, relativePath }
  }

  private skillResourceUri(skillName: string, relativePath: string): string {
    const normalized = normalizeSkillResourcePath(relativePath) ?? ''
    return normalized
      ? `${this.skillResourceBaseUri(skillName)}/${normalized}`
      : `${this.skillResourceBaseUri(skillName)}/`
  }

  private skillResourceBaseUri(skillName: string): string {
    return `${this.prefix}${encodeURIComponent(skillName)}`
  }

  private catalogUri(): string {
    return this.prefix === DEFAULT_SKILL_RESOURCE_PREFIX
      ? CATALOG_RESOURCE_URI
      : `${this.prefix}_catalog.md`
  }

  private instructionsUri(): string {
    return this.prefix === DEFAULT_SKILL_RESOURCE_PREFIX
      ? INSTRUCTIONS_RESOURCE_URI
      : `${this.prefix}_instructions/AGENTS.md`
  }
}

type ParsedSkillUri =
  | { valid: true; skillName: string; relativePath: string }
  | { valid: false; skillName: string; relativePath: string; error?: string }

function normalizeUri(uri: string): string {
  return uri.trim().replace(/\\/g, '/').replace(/\/+$/, '')
}

function safeDecodeURIComponent(value: string): string | undefined {
  try {
    return decodeURIComponent(value)
  } catch {
    return undefined
  }
}

function normalizeSkillResourcePath(input: string): string | undefined {
  const normalized = toPosixPath(input).replace(/^\/+/, '').replace(/\/+$/, '')
  if (!normalized || normalized.includes('\0') || /^[A-Za-z]:/.test(normalized)) return undefined
  const parts = normalized.split('/')
  if (parts.some((part) => !part || part === '.' || part === '..')) return undefined
  return parts.join('/')
}

function mimeTypeForSkillResource(path: string): string {
  const normalized = path.toLowerCase()
  if (normalized.endsWith('.md')) return 'text/markdown'
  if (normalized.endsWith('.json')) return 'application/json'
  if (normalized.endsWith('.txt')) return 'text/plain'
  return 'text/plain'
}

function shouldSuggestForSkill(uri: string, skillName: string): boolean {
  return (
    uri === CATALOG_RESOURCE_URI ||
    uri.startsWith(`${DEFAULT_SKILL_RESOURCE_PREFIX}${encodeURIComponent(skillName)}/`)
  )
}

function suggestionScore(leftUri: string, rightUri: string): number {
  const left = tokenSet(leftUri)
  const right = tokenSet(rightUri)
  let score = 0
  for (const token of left) {
    if (right.has(token)) score += token.length > 2 ? 2 : 1
  }
  const leftFile = leftUri.split('/').pop() ?? leftUri
  const rightFile = rightUri.split('/').pop() ?? rightUri
  if (leftFile === rightFile) score += 8
  if (leftFile.replace(/document-/, '') === rightFile) score += 5
  return score
}

function tokenSet(value: string): Set<string> {
  return new Set(
    value
      .toLowerCase()
      .replace(/^skill:\/\//, '')
      .split(/[^a-z0-9]+/)
      .filter(Boolean),
  )
}

function toPosixPath(value: string): string {
  return value.replace(/\\/g, '/')
}
