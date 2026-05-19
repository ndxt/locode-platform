export type AgentChatTranslator = (key: string, options?: Record<string, unknown>) => string;

const TOOL_DISPLAY_KEYS: Record<string, string> = {
  Read: 'tools.displayName.Read',
  Write: 'tools.displayName.Write',
  Edit: 'tools.displayName.Edit',
  MultiEdit: 'tools.displayName.MultiEdit',
  Delete: 'tools.displayName.Delete',
  CreateDirectory: 'tools.displayName.CreateDirectory',
  Glob: 'tools.displayName.Glob',
  Grep: 'tools.displayName.Grep',
  LS: 'tools.displayName.LS',
  TodoWrite: 'tools.displayName.TodoWrite',
  WebSearch: 'tools.displayName.WebSearch',
  ReadMcpResource: 'tools.displayName.ReadMcpResource',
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
  allow: 'status.allow',
  neutral: 'status.neutral',
  ok: 'status.ok',
  unknown: 'status.unknown',
};

export function displayToolName(toolName: string, t: AgentChatTranslator): string {
  const key = TOOL_DISPLAY_KEYS[toolName];
  return key ? t(key) : toolName;
}

export function statusText(status: string, t: AgentChatTranslator): string {
  const key = STATUS_KEYS[status];
  return key ? t(key) : status.replaceAll('_', ' ');
}
