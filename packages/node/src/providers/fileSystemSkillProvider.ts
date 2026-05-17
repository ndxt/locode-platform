import os from 'node:os'
import path from 'node:path'
import type {
  SkillDefinition,
  SkillProvider,
  SkillToolDefinition,
  WorkspaceAdapter,
} from '@local/claude-code-agent-core'
import {
  createLoadedSkillFromMarkdown,
  createSkillDefinitionFromMarkdown,
  createSkillToolDefinitionFromManifest,
  slashPath,
} from '@local/claude-code-agent-core'

export interface FileSystemSkillProviderOptions {
  includeUser?: boolean
  includeProjectParents?: boolean
  includeLegacyCommands?: boolean
  includeCompatFlatFiles?: boolean
  additionalSkillDirs?: string[]
  managedSkillDirs?: string[]
  bundledSkillDirs?: string[]
  pluginSkillDirs?: string[]
  configDir?: string
}

type SkillSourceRoot = {
  dir: string
  source: string
  kind: 'skills' | 'legacy-commands'
}

export function createFileSystemSkillProvider(
  options: FileSystemSkillProviderOptions = {},
): SkillProvider {
  const dynamicSkillDirs = new Set<string>()
  const activatedPathSkills = new Set<string>()

  async function listSkillDefinitions(
    context: { cwd: string; workspace: WorkspaceAdapter },
    includeInactive = false,
  ): Promise<SkillDefinition[]> {
    const roots = skillSourceRoots(context.cwd, options, dynamicSkillDirs)
    const skills: SkillDefinition[] = []
    for (const root of roots) {
      const loaded = await scanSkillRoot(root, context, options)
      for (const skill of loaded) {
        if (
          !includeInactive &&
          skill.paths?.length &&
          !activatedPathSkills.has(skill.name)
        ) {
          continue
        }
        skills.push(skill)
      }
    }
    return dedupeByName(skills)
  }

  return {
    async listSkills(context) {
      return listSkillDefinitions(context)
    },
    async loadSkill(name, context) {
      const skills = await listSkillDefinitions(context, true)
      const normalizedName = normalizeSkillName(name)
      const definition = skills.find(skill => skill.name === normalizedName)
      const sourcePath = definition?.metadata?.path
      if (!definition || typeof sourcePath !== 'string') return undefined
      const source = await context.workspace.readTextWithMetadata(sourcePath)
      if (!source.exists) return undefined
      const loaded = createLoadedSkillFromMarkdown(source.content, {
        filePath: sourcePath,
        relativePath: stringMetadata(definition, 'relativePath'),
        nameHint: definition.name,
        skillRoot: definition.skillRoot,
        loadedFrom: definition.loadedFrom,
        source: definition.source,
        tools: definition.tools,
        args: context.args,
        sessionId: context.sessionId,
      })
      return loaded
    },
    async activateForPaths(paths, context) {
      await discoverNestedSkillDirs(paths, context, dynamicSkillDirs)
      const allSkills = await listSkillDefinitions(context, true)
      for (const skill of allSkills) {
        if (!skill.paths?.length) continue
        if (paths.some(filePath => skill.paths!.some(pattern => matchesSkillPath(pattern, filePath, skill)))) {
          activatedPathSkills.add(skill.name)
        }
      }
    },
    clearCache() {
      dynamicSkillDirs.clear()
      activatedPathSkills.clear()
    },
  }
}

function skillSourceRoots(
  cwd: string,
  options: FileSystemSkillProviderOptions,
  dynamicSkillDirs: Set<string>,
): SkillSourceRoot[] {
  const roots: SkillSourceRoot[] = []
  for (const dir of options.managedSkillDirs ?? parsePathList(process.env.CLAUDE_MANAGED_SKILLS_DIR)) {
    roots.push({ dir: path.resolve(dir), source: 'managed', kind: 'skills' })
  }
  if (options.includeUser !== false) {
    roots.push({
      dir: path.join(options.configDir ?? process.env.CLAUDE_CONFIG_DIR ?? path.join(os.homedir(), '.claude'), 'skills'),
      source: 'user',
      kind: 'skills',
    })
  }
  const projectDirs = options.includeProjectParents === false
    ? [path.join(path.resolve(cwd), '.claude', 'skills')]
    : projectSkillDirs(cwd)
  for (const dir of projectDirs) roots.push({ dir, source: 'project', kind: 'skills' })
  for (const dir of options.additionalSkillDirs ?? parsePathList(process.env.CLAUDE_SKILL_DIRS)) {
    roots.push({ dir: path.resolve(dir), source: 'add-dir', kind: 'skills' })
  }
  for (const dir of options.bundledSkillDirs ?? []) {
    roots.push({ dir: path.resolve(dir), source: 'bundled', kind: 'skills' })
  }
  for (const dir of options.pluginSkillDirs ?? []) {
    roots.push({ dir: path.resolve(dir), source: 'plugin', kind: 'skills' })
  }
  for (const dir of dynamicSkillDirs) {
    roots.push({ dir, source: 'project-nested', kind: 'skills' })
  }
  if (options.includeLegacyCommands) {
    for (const dir of projectCommandDirs(cwd, options.includeProjectParents !== false)) {
      roots.push({ dir, source: 'legacy-command', kind: 'legacy-commands' })
    }
  }
  return roots
}

async function scanSkillRoot(
  root: SkillSourceRoot,
  context: { cwd: string; workspace: WorkspaceAdapter },
  options: FileSystemSkillProviderOptions,
): Promise<SkillDefinition[]> {
  const stat = await safeStat(context.workspace, root.dir)
  if (!stat?.isDirectory) return []
  if (root.kind === 'legacy-commands') {
    return scanFlatMarkdown(root, '**/*.md', context)
  }
  const skills: SkillDefinition[] = []
  const entries = await context.workspace.listDir(root.dir)
  for (const entry of entries) {
    if (!entry.isDirectory) continue
    const skillPath = path.join(entry.path, 'SKILL.md')
    const source = await context.workspace.readTextWithMetadata(skillPath)
    if (!source.exists) continue
    const definition = createSkillDefinition(source.content, {
      filePath: skillPath,
      root,
      context,
      nameHint: entry.name,
      skillRoot: entry.path,
    })
    const skillTools = await loadFileSystemSkillToolDefinitions({
      workspace: context.workspace,
      skillRoot: entry.path,
      skillName: definition.name,
    })
    skills.push({
      ...definition,
      ...(skillTools.tools.length ? { tools: skillTools.tools } : {}),
      metadata: {
        ...(definition.metadata ?? {}),
        ...(skillTools.errors.length ? { skillToolErrors: skillTools.errors } : {}),
      },
    })
  }
  if (options.includeCompatFlatFiles !== false) {
    skills.push(...await scanFlatMarkdown(root, '*.md', context))
  }
  return skills
}

async function loadFileSystemSkillToolDefinitions(input: {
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

async function scanFlatMarkdown(
  root: SkillSourceRoot,
  pattern: string,
  context: { cwd: string; workspace: WorkspaceAdapter },
): Promise<SkillDefinition[]> {
  const files = await context.workspace.glob(pattern, { cwd: root.dir })
  const skills: SkillDefinition[] = []
  for (const file of files) {
    const fullPath = await context.workspace.resolvePath(file, root.dir)
    if (slashPath(fullPath).endsWith('/SKILL.md')) continue
    const source = await context.workspace.readTextWithMetadata(fullPath)
    if (!source.exists) continue
    skills.push(createSkillDefinition(source.content, {
      filePath: fullPath,
      root,
      context,
      nameHint: path.basename(fullPath, '.md'),
      skillRoot: path.dirname(fullPath),
    }))
  }
  return skills
}

function createSkillDefinition(
  content: string,
  input: {
    filePath: string
    root: SkillSourceRoot
    context: { cwd: string }
    nameHint: string
    skillRoot: string
  },
): SkillDefinition {
  const relativePath = safeRelative(input.context.cwd, input.filePath)
  const definition = createSkillDefinitionFromMarkdown(content, {
    filePath: input.filePath,
    relativePath,
    nameHint: input.nameHint,
    skillRoot: input.skillRoot,
    loadedFrom: input.filePath,
    source: input.root.source,
  })
  return {
    ...definition,
    metadata: {
      ...(definition.metadata ?? {}),
      sourceRoot: input.root.dir,
      sourceKind: input.root.kind,
    },
  }
}

async function discoverNestedSkillDirs(
  paths: string[],
  context: { cwd: string; workspace: WorkspaceAdapter },
  dynamicSkillDirs: Set<string>,
): Promise<void> {
  const cwd = path.resolve(context.cwd)
  for (const filePath of paths) {
    let current = path.dirname(path.resolve(filePath))
    while (isInsideOrSame(cwd, current)) {
      const candidate = path.join(current, '.claude', 'skills')
      const stat = await safeStat(context.workspace, candidate)
      if (stat?.isDirectory) dynamicSkillDirs.add(candidate)
      const parent = path.dirname(current)
      if (parent === current) break
      current = parent
    }
  }
}

function projectSkillDirs(cwd: string): string[] {
  return parentDirs(cwd).map(dir => path.join(dir, '.claude', 'skills'))
}

function projectCommandDirs(cwd: string, includeParents: boolean): string[] {
  const dirs = includeParents ? parentDirs(cwd) : [path.resolve(cwd)]
  return dirs.map(dir => path.join(dir, '.claude', 'commands'))
}

function parentDirs(cwd: string): string[] {
  const dirs: string[] = []
  let current = path.resolve(cwd)
  while (true) {
    dirs.push(current)
    const parent = path.dirname(current)
    if (parent === current) break
    current = parent
  }
  return dirs
}

async function safeStat(workspace: WorkspaceAdapter, filePath: string) {
  try {
    return await workspace.stat(filePath)
  } catch {
    return undefined
  }
}

function matchesSkillPath(pattern: string, filePath: string, skill: SkillDefinition): boolean {
  const normalizedFile = slashPath(path.resolve(filePath))
  const skillRoot = skill.skillRoot ? slashPath(path.resolve(skill.skillRoot)) : ''
  const relativeToSkill = skillRoot && normalizedFile.startsWith(`${skillRoot}/`)
    ? normalizedFile.slice(skillRoot.length + 1)
    : normalizedFile
  const relativeMetadata = stringMetadata(skill, 'relativePath') ?? ''
  return globLike(pattern).test(relativeToSkill) ||
    globLike(pattern).test(normalizedFile) ||
    (relativeMetadata ? globLike(pattern).test(relativeMetadata) : false)
}

function globLike(pattern: string): RegExp {
  const normalized = slashPath(pattern).replace(/^\.\//, '')
  let source = ''
  for (let index = 0; index < normalized.length; index += 1) {
    const char = normalized[index]
    const next = normalized[index + 1]
    if (char === '*' && next === '*') {
      source += '.*'
      index += 1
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
  return new RegExp(`(?:^|/)${source}$`)
}

function normalizeSkillName(name: string): string {
  return name.trim().replace(/^\//, '')
}

function dedupeByName(items: SkillDefinition[]): SkillDefinition[] {
  const seen = new Set<string>()
  const out: SkillDefinition[] = []
  for (const item of items) {
    if (seen.has(item.name)) continue
    seen.add(item.name)
    out.push(item)
  }
  return out
}

function parsePathList(value: string | undefined): string[] {
  return value?.split(path.delimiter).map(item => item.trim()).filter(Boolean) ?? []
}

function safeRelative(from: string, to: string): string {
  const relative = path.relative(path.resolve(from), path.resolve(to))
  return relative && !relative.startsWith('..') && !path.isAbsolute(relative)
    ? slashPath(relative)
    : slashPath(to)
}

function isInsideOrSame(root: string, candidate: string): boolean {
  const relative = path.relative(path.resolve(root), path.resolve(candidate))
  return relative === '' || (!relative.startsWith('..') && !path.isAbsolute(relative))
}

function stringMetadata(skill: SkillDefinition, key: string): string | undefined {
  const value = skill.metadata?.[key]
  return typeof value === 'string' ? value : undefined
}
