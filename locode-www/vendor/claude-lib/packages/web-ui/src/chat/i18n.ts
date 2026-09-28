import type { WebCommandDefinition } from './commands/commandTypes.js';

export type AgentChatTranslator = (key: string, options?: Record<string, unknown>) => string;

const TOOL_DISPLAY_KEYS: Record<string, string> = {
  AgentTurnLimit: 'turnLimit.title',
  Read: 'tools.displayName.Read',
  Write: 'tools.displayName.Write',
  Edit: 'tools.displayName.Edit',
  MultiEdit: 'tools.displayName.MultiEdit',
  Delete: 'tools.displayName.Delete',
  Move: 'tools.displayName.Move',
  CreateDirectory: 'tools.displayName.CreateDirectory',
  Glob: 'tools.displayName.Glob',
  Grep: 'tools.displayName.Grep',
  LS: 'tools.displayName.LS',
  TodoWrite: 'tools.displayName.TodoWrite',
  WebSearch: 'tools.displayName.WebSearch',
  ReadMcpResource: 'tools.displayName.ReadMcpResource',
  ReadAttachment: 'tools.displayName.ReadAttachment',
  Skill: 'tools.displayName.Skill',
};

const STATUS_KEYS: Record<string, string> = {
  running: 'status.running',
  preview: 'status.preview',
  waiting_permission: 'status.waitingPermission',
  error: 'status.error',
  failed: 'status.failed',
  deny: 'status.deny',
  pending: 'status.pending',
  ask: 'status.ask',
  completed: 'status.completed',
  succeeded: 'status.succeeded',
  deferred: 'status.deferred',
  incomplete: 'status.incomplete',
  allow: 'status.allow',
  allow_similar: 'status.allowSimilar',
  allow_all: 'status.allowAll',
  neutral: 'status.neutral',
  ok: 'status.ok',
  warning: 'status.warning',
  compact: 'status.compact',
  blocked: 'status.blocked',
  unknown: 'status.unknown',
};

export function displayToolName(toolName: string, t: AgentChatTranslator): string {
  const key = TOOL_DISPLAY_KEYS[toolName];
  if (toolName.startsWith('skill_')) return t('tools.displayName.GeneratedSkillTool');
  return key ? t(key) : toolName;
}

export function statusText(status: string, t: AgentChatTranslator): string {
  const key = STATUS_KEYS[status];
  return key ? t(key) : status.replaceAll('_', ' ');
}

export function commandTitle(definition: WebCommandDefinition, t: AgentChatTranslator): string {
  return t(commandKey(definition, 'title'), { defaultValue: definition.title });
}

export function commandDescription(
  definition: WebCommandDefinition,
  t: AgentChatTranslator,
): string {
  return t(commandKey(definition, 'description'), { defaultValue: definition.description });
}

export function commandArgumentHint(
  definition: WebCommandDefinition,
  t: AgentChatTranslator,
): string | undefined {
  if (!definition.argumentHint) return undefined;
  return t(commandKey(definition, 'argumentHint'), { defaultValue: definition.argumentHint });
}

export function commandDisabledReason(
  reason: string | undefined,
  t: AgentChatTranslator,
): string | undefined {
  if (reason === 'Unavailable while the agent is running') {
    return t('commands.unavailableWhileRunning');
  }
  return reason;
}

function commandKey(
  definition: WebCommandDefinition,
  field: 'title' | 'description' | 'argumentHint',
): string {
  return `commands.items.${definition.name}.${field}`;
}
