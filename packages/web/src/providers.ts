import type {
  AgentDefinition,
  AgentDefinitionProvider,
  SkillDefinition,
  SkillProvider,
} from '@local/claude-code-agent-runtime/browser'
import {
  createLoadedSkillFromMarkdown,
  createSkillDefinitionFromMarkdown,
  slashPath,
} from '@local/claude-code-agent-runtime/browser'
import {
  booleanField,
  parseFrontmatter,
  stringArrayField,
  stringField,
} from './frontmatter.js'
import { basename, dirname } from './path.js'

export function createBrowserAgentProvider(): AgentDefinitionProvider {
  return {
    async listAgents({ cwd, workspace }) {
      const files = await workspace.glob('.claude/agents/*.md', { cwd })
      const agents: AgentDefinition[] = []
      for (const file of files) {
        const fullPath = await workspace.resolvePath(file, cwd)
        const source = await workspace.readTextWithMetadata(fullPath)
        if (!source.exists) continue
        const parsed = parseFrontmatter(source.content)
        const name = stringField(parsed.data.name, basename(file, '.md'))
        agents.push({
          name,
          description: stringField(parsed.data.description, firstSentence(parsed.body) || name),
          prompt: parsed.body.trim(),
          tools: stringArrayField(parsed.data.tools),
          disallowedTools: stringArrayField(parsed.data.disallowedTools),
          model: stringField(parsed.data.model, 'inherit'),
          source: 'project',
          metadata: { path: fullPath },
        })
      }
      return dedupeByName(agents)
    },
  }
}

export function createBrowserSkillProvider(): SkillProvider {
  const activatedPathSkills = new Set<string>()
  return {
    async listSkills(context) {
      return listSkillFiles(context, activatedPathSkills)
    },
    async loadSkill(name, context) {
      const skills = await listSkillFiles(context, activatedPathSkills, true)
      const definition = skills.find(skill => skill.name === normalizeSkillName(name))
      const sourcePath = definition?.metadata?.path
      if (!definition || typeof sourcePath !== 'string') return undefined
      const source = await context.workspace.readTextWithMetadata(sourcePath)
      if (!source.exists) return undefined
      return createLoadedSkillFromMarkdown(source.content, {
        filePath: sourcePath,
        relativePath: stringMetadata(definition, 'relativePath'),
        nameHint: definition.name,
        skillRoot: definition.skillRoot,
        loadedFrom: definition.loadedFrom,
        source: definition.source,
        args: context.args,
        sessionId: context.sessionId,
      })
    },
    async activateForPaths(paths, context) {
      const allSkills = await listSkillFiles(context, activatedPathSkills, true)
      for (const skill of allSkills) {
        if (!skill.paths?.length) continue
        if (paths.some(filePath => skill.paths!.some(pattern => matchesSkillPath(pattern, filePath, skill)))) {
          activatedPathSkills.add(skill.name)
        }
      }
    },
    clearCache() {
      activatedPathSkills.clear()
    },
  }
}

async function listSkillFiles({
  cwd,
  workspace,
}: Parameters<SkillProvider['listSkills']>[0],
activatedPathSkills: Set<string>,
includeInactive = false,
): Promise<SkillDefinition[]> {
  const direct = await workspace.glob('.claude/skills/*.md', { cwd })
  const nested = await workspace.glob('.claude/skills/*/SKILL.md', { cwd })
  const skills: SkillDefinition[] = []
  for (const file of [...direct, ...nested]) {
    const fullPath = await workspace.resolvePath(file, cwd)
    const source = await workspace.readTextWithMetadata(fullPath)
    if (!source.exists) continue
    const skillRoot = slashPath(fullPath).endsWith('/SKILL.md') ? dirname(fullPath) : dirname(fullPath)
    const definition = createSkillDefinitionFromMarkdown(source.content, {
      filePath: fullPath,
      relativePath: file,
      nameHint: skillNameFromPath(file),
      skillRoot,
      loadedFrom: fullPath,
      source: 'project',
    })
    if (!includeInactive && definition.paths?.length && !activatedPathSkills.has(definition.name)) {
      continue
    }
    skills.push(definition)
  }
  return dedupeByName(skills)
}

function skillNameFromPath(file: string): string {
  const normalized = file.replace(/\\/g, '/')
  if (normalized.endsWith('/SKILL.md')) return basename(dirname(normalized))
  return basename(normalized, '.md')
}

function firstSentence(text: string): string {
  return text.trim().split(/\n{2,}|\.\s/)[0]?.trim() ?? ''
}

function dedupeByName<T extends { name: string }>(items: T[]): T[] {
  const seen = new Set<string>()
  const out: T[] = []
  for (const item of items) {
    if (seen.has(item.name)) continue
    seen.add(item.name)
    out.push(item)
  }
  return out
}

function normalizeSkillName(name: string): string {
  return name.trim().replace(/^\//, '')
}

function matchesSkillPath(pattern: string, filePath: string, skill: SkillDefinition): boolean {
  const normalized = slashPath(filePath)
  const root = skill.skillRoot ? slashPath(skill.skillRoot) : ''
  const relativeToSkill = root && normalized.startsWith(`${root}/`)
    ? normalized.slice(root.length + 1)
    : normalized
  return globLike(pattern).test(relativeToSkill) || globLike(pattern).test(normalized)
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

function stringMetadata(skill: SkillDefinition, key: string): string | undefined {
  const value = skill.metadata?.[key]
  return typeof value === 'string' ? value : undefined
}
