import type {
  AgentDefinition,
  AgentDefinitionProvider,
  LoadedSkill,
  SkillDefinition,
  SkillProvider,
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
  return {
    async listSkills(context) {
      return listSkillFiles(context)
    },
    async loadSkill(name, context) {
      const skills = await listSkillFiles(context)
      const definition = skills.find(skill => skill.name === name)
      const sourcePath = definition?.metadata?.path
      if (!definition || typeof sourcePath !== 'string') return undefined
      const source = await context.workspace.readTextWithMetadata(sourcePath)
      if (!source.exists) return undefined
      const parsed = parseFrontmatter(source.content)
      return {
        ...definition,
        content: parsed.body.trim(),
      } satisfies LoadedSkill
    },
  }
}

async function listSkillFiles({
  cwd,
  workspace,
}: Parameters<SkillProvider['listSkills']>[0]): Promise<SkillDefinition[]> {
  const direct = await workspace.glob('.claude/skills/*.md', { cwd })
  const nested = await workspace.glob('.claude/skills/*/SKILL.md', { cwd })
  const skills: SkillDefinition[] = []
  for (const file of [...direct, ...nested]) {
    const fullPath = await workspace.resolvePath(file, cwd)
    const source = await workspace.readTextWithMetadata(fullPath)
    if (!source.exists) continue
    const parsed = parseFrontmatter(source.content)
    const name = stringField(parsed.data.name, skillNameFromPath(file))
    skills.push({
      name,
      description: stringField(parsed.data.description, firstSentence(parsed.body) || name),
      allowedTools: stringArrayField(parsed.data.allowedTools),
      argumentHint: stringField(parsed.data.argumentHint),
      whenToUse: stringField(parsed.data.whenToUse),
      model: stringField(parsed.data.model),
      context: parseSkillContext(parsed.data.context),
      agent: stringField(parsed.data.agent),
      hidden: booleanField(parsed.data.hidden),
      userInvocable: booleanField(parsed.data.userInvocable) ?? true,
      source: 'project',
      metadata: { path: fullPath },
    })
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

function parseSkillContext(value: unknown): SkillDefinition['context'] {
  return value === 'fork' ? 'fork' : 'inline'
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
