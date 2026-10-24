import path from 'node:path';
import type { AgentDefinition, AgentDefinitionProvider } from '@local/claude-code-agent-core';
import { createBuiltInAgentDefinitions } from '@local/claude-code-agent-core';
import { parseFrontmatter, stringArrayField, stringField } from './frontmatter.js';

export function createFileSystemAgentProvider(): AgentDefinitionProvider {
  return {
    async listAgents({ cwd, workspace }) {
      const files = await workspace.glob('.claude/agents/*.md', { cwd });
      const agents: AgentDefinition[] = [];
      for (const file of files) {
        const fullPath = await workspace.resolvePath(file, cwd);
        const source = await workspace.readTextWithMetadata(fullPath);
        if (!source.exists) continue;
        const parsed = parseFrontmatter(source.content);
        const name = stringField(parsed.data.name, path.basename(file, '.md'));
        const access = subagentAccessField(parsed.data.access);
        agents.push({
          name,
          description: stringField(parsed.data.description, firstSentence(parsed.body) || name),
          prompt: parsed.body.trim(),
          tools: stringArrayField(parsed.data.tools),
          disallowedTools: stringArrayField(parsed.data.disallowedTools),
          model: stringField(parsed.data.model, 'inherit'),
          access,
          defaultWriteScopes: stringArrayField(
            parsed.data.defaultWriteScopes ?? parsed.data.default_write_scopes,
          ),
          source: 'project',
          metadata: { path: fullPath },
        });
      }
      return dedupeByName([...agents, ...createBuiltInAgentDefinitions()]);
    },
  };
}

function subagentAccessField(value: unknown): 'read' | 'write' | undefined {
  return value === 'read' || value === 'write' ? value : undefined;
}

function firstSentence(text: string): string {
  return (
    text
      .trim()
      .split(/\n{2,}|\.\s/)[0]
      ?.trim() ?? ''
  );
}

function dedupeByName(items: AgentDefinition[]): AgentDefinition[] {
  const seen = new Set<string>();
  const out: AgentDefinition[] = [];
  for (const item of items) {
    if (seen.has(item.name)) continue;
    seen.add(item.name);
    out.push(item);
  }
  return out;
}
