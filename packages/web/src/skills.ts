import type {
  SkillDefinition,
  SkillToolDefinition,
  WorkspaceAdapter,
} from '@local/claude-code-agent-runtime/browser'
import {
  createSkillDefinitionFromMarkdown,
  createSkillToolDefinitionFromManifest,
  parseSkillMarkdown,
  slashPath,
} from '@local/claude-code-agent-runtime/browser'
import JSZip from 'jszip'
import {
  basename,
  dirname,
  extension,
  trimTrailingSlash,
} from './path.js'

const SKILL_BASE = '.claude/skills'
const SKILL_FILE = 'SKILL.md'
const SAFE_SKILL_NAME = /^[A-Za-z0-9][A-Za-z0-9._-]{0,79}$/
const ALLOWED_TEXT_EXTENSIONS = new Set([
  '.md',
  '.txt',
  '.json',
  '.yaml',
  '.yml',
  '.js',
  '.ts',
  '.mjs',
  '.sh',
  '.py',
  '.xml',
  '.css',
  '.html',
  '.svg',
])

export interface BrowserWorkspaceSkill {
  name: string
  description: string
  whenToUse?: string
  source?: string
  loadedFrom?: string
  userInvocable?: boolean
  hidden?: boolean
  disableModelInvocation?: boolean
  paths?: string[]
  frontmatterErrors: string[]
  skillToolErrors: string[]
  relativePath: string
  skillRoot: string
  skillFilePath: string
  deletePath: string
  deleteIsDirectory: boolean
  kind: 'directory' | 'file'
  definition: SkillDefinition
}

export interface BrowserSkillZipImportResult {
  skill: BrowserWorkspaceSkill
  targetRoot: string
  importedFiles: string[]
  overwritten: boolean
}

export async function listBrowserWorkspaceSkills(input: {
  workspace: WorkspaceAdapter
  cwd: string
}): Promise<BrowserWorkspaceSkill[]> {
  const { workspace, cwd } = input
  const direct = await workspace.glob(`${SKILL_BASE}/*.md`, { cwd })
  const nested = await workspace.glob(`${SKILL_BASE}/*/${SKILL_FILE}`, { cwd })
  const skills: BrowserWorkspaceSkill[] = []
  for (const relativePath of [...direct, ...nested].sort((a, b) => a.localeCompare(b))) {
    const fullPath = await workspace.resolvePath(relativePath, cwd)
    const source = await workspace.readTextWithMetadata(fullPath)
    if (!source.exists) continue
    const isDirectorySkill = slashPath(fullPath).endsWith(`/${SKILL_FILE}`)
    const skillRoot = isDirectorySkill ? dirname(fullPath) : dirname(fullPath)
    const definition = createSkillDefinitionFromMarkdown(source.content, {
      filePath: fullPath,
      relativePath,
      nameHint: skillNameFromRelativePath(relativePath),
      skillRoot,
      loadedFrom: fullPath,
      source: 'project',
    })
    const skillTools = isDirectorySkill
      ? await loadBrowserSkillToolDefinitions({
          workspace,
          skillRoot,
          skillName: definition.name,
        })
      : { tools: [], errors: [] }
    const enrichedDefinition: SkillDefinition = {
      ...definition,
      ...(skillTools.tools.length ? { tools: skillTools.tools } : {}),
      metadata: {
        ...(definition.metadata ?? {}),
        ...(skillTools.errors.length ? { skillToolErrors: skillTools.errors } : {}),
      },
    }
    skills.push({
      name: enrichedDefinition.name,
      description: enrichedDefinition.description,
      whenToUse: enrichedDefinition.whenToUse,
      source: enrichedDefinition.source,
      loadedFrom: enrichedDefinition.loadedFrom,
      userInvocable: enrichedDefinition.userInvocable,
      hidden: enrichedDefinition.hidden,
      disableModelInvocation: enrichedDefinition.disableModelInvocation,
      paths: enrichedDefinition.paths,
      frontmatterErrors: arrayMetadata(enrichedDefinition, 'frontmatterErrors'),
      skillToolErrors: arrayMetadata(enrichedDefinition, 'skillToolErrors'),
      relativePath,
      skillRoot,
      skillFilePath: fullPath,
      deletePath: isDirectorySkill ? skillRoot : fullPath,
      deleteIsDirectory: isDirectorySkill,
      kind: isDirectorySkill ? 'directory' : 'file',
      definition: enrichedDefinition,
    })
  }
  return skills
}

async function loadBrowserSkillToolDefinitions(input: {
  workspace: WorkspaceAdapter
  skillRoot: string
  skillName: string
}): Promise<{ tools: SkillToolDefinition[]; errors: string[] }> {
  const { workspace, skillRoot, skillName } = input
  const tools: SkillToolDefinition[] = []
  const errors: string[] = []
  const files = await workspace.glob('tools/*.tool.json', { cwd: skillRoot })
  for (const file of files.sort((a, b) => a.localeCompare(b))) {
    const fullPath = await workspace.resolvePath(file, skillRoot)
    const source = await workspace.readTextWithMetadata(fullPath)
    if (!source.exists) continue
    try {
      tools.push(createSkillToolDefinitionFromManifest(source.content, {
        skillName,
        source: fullPath,
      }))
    } catch (error) {
      errors.push(`${fullPath}: ${error instanceof Error ? error.message : String(error)}`)
    }
  }
  return { tools, errors }
}

export async function importBrowserSkillZip(input: {
  workspace: WorkspaceAdapter
  cwd: string
  file: Blob & { name?: string }
  overwrite?: boolean
}): Promise<BrowserSkillZipImportResult> {
  const { workspace, cwd, file, overwrite = false } = input
  if (!workspace.deleteFile) {
    throw new Error('This workspace does not support deleting existing Skill files.')
  }
  const zip = await JSZip.loadAsync(await file.arrayBuffer())
  const entries = collectSkillZipEntries(zip)
  const skillRootInZip = resolveSingleSkillRoot(entries.map(entry => entry.path))
  const skillFileEntry = entries.find(entry => entry.path === joinZipPath(skillRootInZip, SKILL_FILE))
  if (!skillFileEntry) throw new Error('Skill zip is missing SKILL.md.')

  const skillFileContent = await skillFileEntry.entry.async('string')
  const fallbackName = skillRootInZip || basename(file.name ?? 'skill.zip', '.zip')
  const skillName = resolveImportedSkillName(skillFileContent, fallbackName)
  const targetRoot = `${SKILL_BASE}/${skillName}`
  const targetRootFullPath = await workspace.resolvePath(targetRoot, cwd)
  const targetFileFullPath = await workspace.resolvePath(`${SKILL_BASE}/${skillName}.md`, cwd)
  const existingRoot = await workspace.stat(targetRootFullPath)
  const existingFile = await workspace.stat(targetFileFullPath)
  const overwritten = existingRoot.exists || existingFile.exists
  if (overwritten && !overwrite) {
    throw new Error(`Skill already exists: ${existingRoot.exists ? targetRootFullPath : targetFileFullPath}`)
  }
  if (existingRoot.exists) {
    await workspace.deleteFile(targetRootFullPath, { recursive: existingRoot.isDirectory })
  }
  if (existingFile.exists) {
    await workspace.deleteFile(targetFileFullPath, { recursive: existingFile.isDirectory })
  }

  const importedFiles: string[] = []
  for (const { path, entry } of entries) {
    const relativePath = stripZipRoot(path, skillRootInZip)
    const targetPath = `${targetRoot}/${relativePath}`
    const content = path === skillFileEntry.path ? skillFileContent : await entry.async('string')
    await workspace.writeTextAtomic(targetPath, content, { createDirs: true })
    importedFiles.push(await workspace.resolvePath(targetPath, cwd))
  }

  const skills = await listBrowserWorkspaceSkills({ workspace, cwd })
  const imported = skills.find(skill => skill.skillRoot === targetRootFullPath)
  if (!imported) throw new Error(`Imported Skill was not found at ${targetRootFullPath}.`)
  return {
    skill: imported,
    targetRoot: targetRootFullPath,
    importedFiles,
    overwritten,
  }
}

function collectSkillZipEntries(zip: JSZip): Array<{ path: string; entry: JSZip.JSZipObject }> {
  const entries: Array<{ path: string; entry: JSZip.JSZipObject }> = []
  for (const entry of Object.values(zip.files)) {
    if (entry.dir) continue
    const unsafeName = (entry as { unsafeOriginalName?: unknown }).unsafeOriginalName
    const path = normalizeZipPath(typeof unsafeName === 'string' ? unsafeName : entry.name)
    if (!path) continue
    const ext = extension(path)
    if (!ALLOWED_TEXT_EXTENSIONS.has(ext)) {
      throw new Error(`Unsupported Skill zip file type: ${path}`)
    }
    entries.push({ path, entry })
  }
  if (entries.length === 0) throw new Error('Skill zip contains no importable files.')
  return entries.sort((a, b) => a.path.localeCompare(b.path))
}

function normalizeZipPath(input: string): string | undefined {
  const path = input.replace(/\\/g, '/').replace(/^\/+/, '')
  if (!path || path.endsWith('/')) return undefined
  if (path.startsWith('__MACOSX/') || basename(path) === '.DS_Store') return undefined
  const parts = path.split('/')
  if (/^[A-Za-z]:$/.test(parts[0] ?? '')) {
    throw new Error(`Unsafe Skill zip path: ${input}`)
  }
  if (parts.some(part => !part || part === '.' || part === '..')) {
    throw new Error(`Unsafe Skill zip path: ${input}`)
  }
  return parts.join('/')
}

function resolveSingleSkillRoot(paths: string[]): string {
  const skillFiles = paths.filter(path => basename(path) === SKILL_FILE)
  if (skillFiles.length === 0) throw new Error('Skill zip is missing SKILL.md.')
  if (skillFiles.length > 1) throw new Error('Skill zip must contain exactly one Skill.')
  const skillFile = skillFiles[0]!
  if (skillFile === SKILL_FILE) return ''
  const parts = skillFile.split('/')
  if (parts.length !== 2) throw new Error('Skill zip must contain SKILL.md at the root or one top-level directory.')
  const topLevel = parts[0]!
  const topLevels = new Set(paths.map(path => path.split('/')[0]).filter(Boolean))
  if (topLevels.size !== 1 || !topLevels.has(topLevel)) {
    throw new Error('Skill zip must contain one top-level Skill directory.')
  }
  return topLevel
}

function resolveImportedSkillName(skillFileContent: string, fallbackName: string): string {
  const parsed = parseSkillMarkdown(skillFileContent)
  const frontmatterName = typeof parsed.data.name === 'string' && parsed.data.name.trim()
    ? parsed.data.name.trim()
    : undefined
  const name = frontmatterName ?? basename(fallbackName, '.zip')
  if (!SAFE_SKILL_NAME.test(name) || name === '.' || name === '..') {
    throw new Error(`Unsafe Skill name: ${name}`)
  }
  return name
}

function stripZipRoot(path: string, root: string): string {
  if (!root) return path
  const prefix = `${trimTrailingSlash(root)}/`
  if (!path.startsWith(prefix)) throw new Error(`Skill zip path is outside the Skill root: ${path}`)
  return path.slice(prefix.length)
}

function joinZipPath(root: string, file: string): string {
  return root ? `${trimTrailingSlash(root)}/${file}` : file
}

function skillNameFromRelativePath(file: string): string {
  const normalized = file.replace(/\\/g, '/')
  if (normalized.endsWith(`/${SKILL_FILE}`)) return basename(dirname(normalized))
  return basename(normalized, '.md')
}

function arrayMetadata(skill: SkillDefinition, key: string): string[] {
  const value = skill.metadata?.[key]
  return Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string') : []
}
