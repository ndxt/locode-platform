import type { LoadedSkill, SkillDefinition } from '../protocol/skills.js'
import type { McpAdapter, SkillProvider, WorkspaceAdapter } from '../adapters/types.js'

export function createRuntimeSkillProvider(input: {
  skills?: SkillProvider
  mcp?: McpAdapter
}): SkillProvider | undefined {
  if (!input.skills && !input.mcp?.listSkills && !input.mcp?.loadSkill) return undefined
  return {
    async listSkills(context) {
      return dedupeByName([
        ...await listProviderSkills(input.skills, context),
        ...await listMcpSkills(input.mcp, context),
      ])
    },
    async loadSkill(name, context) {
      return (
        await input.skills?.loadSkill(name, context) ??
        await input.mcp?.loadSkill?.(name, context)
      )
    },
    async activateForPaths(paths, context) {
      await input.skills?.activateForPaths?.(paths, context)
    },
    clearCache() {
      input.skills?.clearCache?.()
    },
  }
}

export async function listRuntimeSkills(input: {
  skills?: SkillProvider
  mcp?: McpAdapter
  cwd: string
  workspace: WorkspaceAdapter
}): Promise<SkillDefinition[]> {
  const provider = createRuntimeSkillProvider(input)
  return provider ? provider.listSkills({ cwd: input.cwd, workspace: input.workspace }) : []
}

async function listProviderSkills(
  provider: SkillProvider | undefined,
  context: { cwd: string; workspace: WorkspaceAdapter },
): Promise<SkillDefinition[]> {
  return provider ? provider.listSkills(context) : []
}

async function listMcpSkills(
  mcp: McpAdapter | undefined,
  context: { cwd: string; workspace: WorkspaceAdapter },
): Promise<SkillDefinition[]> {
  if (!mcp?.listSkills) return []
  try {
    return await mcp.listSkills(context)
  } catch {
    return []
  }
}

function dedupeByName<T extends LoadedSkill | SkillDefinition>(items: T[]): T[] {
  const seen = new Set<string>()
  const out: T[] = []
  for (const item of items) {
    if (seen.has(item.name)) continue
    seen.add(item.name)
    out.push(item)
  }
  return out
}
