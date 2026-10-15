import type { AgentStreamEvent } from '@local/claude-code-agent-runtime/browser';
import type { PatchEvent } from './types.js';

interface PatchHunk {
  oldStart: number;
  oldLines: number;
  newStart: number;
  newLines: number;
  lines: string[];
}

export function eventLabel(event: AgentStreamEvent): string {
  switch (event.type) {
    case 'user_input_status':
      return `user input: ${event.status}`;
    case 'session_init':
      return `session: ${event.tools.length} tools`;
    case 'context_usage':
      return `context: ${event.status} ~${event.inputTokensEstimate}`;
    case 'scheduler_status':
      return event.limitingDimension
        ? `scheduler ${event.phase}: ${event.limitingDimension}`
        : `scheduler: ${event.phase}`;
    case 'assistant_text_delta':
      return 'assistant delta';
    case 'assistant_message':
      return 'assistant message';
    case 'thinking_delta':
      return 'thinking';
    case 'tool_use_start':
      return `tool: ${event.toolName}`;
    case 'tool_result':
      return `${event.isError ? 'tool error' : 'tool result'}: ${event.toolName ?? event.toolUseId}`;
    case 'file_read':
      return `read: ${event.filePath}`;
    case 'file_write_stream':
      return `write stream: ${event.filePath}`;
    case 'file_edit_preview':
      return `edit preview: ${event.filePath}`;
    case 'file_edit_applied':
      return `edit applied: ${event.filePath}`;
    case 'file_write_applied':
      return `write ${event.mode}: ${event.filePath}`;
    case 'file_delete_applied':
      return `delete ${event.isDirectory ? 'directory' : 'file'}: ${event.filePath}`;
    case 'file_move_applied':
      return `move ${event.sourceIsDirectory ? 'directory' : 'file'}: ${event.sourcePath} -> ${event.destinationPath}`;
    case 'directory_create_applied':
      return `create directory: ${event.path}`;
    case 'permission_request':
      return `permission: ${event.toolName}`;
    case 'permission_resolved':
      return `permission resolved: ${event.decision.behavior}`;
    case 'skill_start':
      return `skill: ${event.skill}`;
    case 'skill_result':
      return `skill result: ${event.skill}`;
    case 'subagent_start':
      return `subagent: ${event.agentType}`;
    case 'subagent_event':
      return `subagent event: ${event.agentId}`;
    case 'subagent_result':
      return `subagent result: ${event.agentId}`;
    case 'compact_boundary':
      return 'compact';
    case 'runtime_error':
      return `error: ${event.message}`;
    case 'result':
      return event.isError ? 'result error' : 'result';
    case 'tool_progress':
    case 'tool_preview':
    case 'task_update':
      return event.type;
    default:
      return assertNever(event);
  }
}

export function formatEvent(event: AgentStreamEvent): string {
  if (isPatchEvent(event)) return formatPatch(event.structuredPatch);
  return formatUnknown(event);
}

export function formatPatch(patch: PatchHunk[]): string {
  return patch
    .flatMap((hunk) => [
      `@@ -${hunk.oldStart},${hunk.oldLines} +${hunk.newStart},${hunk.newLines} @@`,
      ...hunk.lines,
    ])
    .join('\n');
}

export function formatUnknown(value: unknown): string {
  if (typeof value === 'string') return value;
  if (value === undefined) return '';
  if (value instanceof Error) return value.message || value.name;
  try {
    const formatted = JSON.stringify(value, null, 2);
    if (formatted === '{}') {
      const fallback = String(value);
      if (fallback && fallback !== '[object Object]') return fallback;
    }
    return formatted ?? String(value);
  } catch {
    return String(value);
  }
}

export function formatPreview(preview: unknown): string {
  if (Array.isArray(preview) && preview.every(isPatchHunk)) return formatPatch(preview);
  if (
    preview &&
    typeof preview === 'object' &&
    'plan' in preview &&
    typeof (preview as { plan?: unknown }).plan === 'string'
  ) {
    return (preview as { plan: string }).plan;
  }
  return formatUnknown(preview);
}

function isPatchEvent(event: AgentStreamEvent): event is PatchEvent {
  return (
    event.type === 'file_edit_preview' ||
    event.type === 'file_edit_applied' ||
    event.type === 'file_write_applied'
  );
}

function isPatchHunk(value: unknown): value is PatchHunk {
  return Boolean(
    value &&
    typeof value === 'object' &&
    Array.isArray((value as PatchHunk).lines) &&
    typeof (value as PatchHunk).oldStart === 'number',
  );
}

function assertNever(value: never): never {
  throw new Error(`Unhandled event: ${JSON.stringify(value)}`);
}
