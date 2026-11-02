import type { AgentSubagentRole } from '@local/claude-code-agent-web-ui';

/** Retain user choices as data; only the three projected roles enter execution. */
export function retainSubagentRoleModels(value: unknown): Record<string, string> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return {};
  return Object.fromEntries(
    Object.entries(value).filter(
      (entry): entry is [string, string] => typeof entry[1] === 'string',
    ),
  );
}

export function projectSubagentRoleModels(
  value: unknown,
): Partial<Record<AgentSubagentRole, string>> {
  const stored = retainSubagentRoleModels(value);
  const result: Partial<Record<AgentSubagentRole, string>> = {};
  const assign = (role: AgentSubagentRole, previous?: string) => {
    const model = Object.hasOwn(stored, role) ? stored[role] : previous;
    if (typeof model === 'string' && model.trim()) result[role] = model.trim();
  };
  assign('analyze', stored.explore);
  assign('implement', stored.writer);
  // Distinct old choices are preserved below, never silently picked for verification.
  assign(
    'verify',
    !stored.review || !stored.test || stored.review === stored.test
      ? stored.review || stored.test
      : undefined,
  );
  return result;
}

export function previousSubagentRoleModels(value: unknown): Record<string, string> {
  return Object.fromEntries(
    Object.entries(retainSubagentRoleModels(value)).filter(
      ([role, model]) =>
        !['analyze', 'implement', 'verify'].includes(role) && Boolean(model.trim()),
    ),
  );
}
