import type { FileEdit } from './tools.js';

export type PermissionBehavior = 'allow' | 'deny' | 'ask';

export type PermissionDecision =
  | { behavior: 'allow'; updatedInput?: unknown; userModified?: boolean }
  | { behavior: 'deny'; message?: string }
  | { behavior: 'ask'; message: string; suggestions?: PermissionSuggestion[] }
  | {
      behavior: 'allow_with_modified_content';
      filePath: string;
      oldContent: string;
      newContent: string;
    }
  | {
      behavior: 'allow_with_modified_edits';
      edits: FileEdit[];
    };

export type PermissionSuggestion = {
  label: string;
  decision: PermissionDecision;
};

export interface ToolPermissionRequest {
  requestId: string;
  sessionId: string;
  toolUseId?: string;
  toolName: string;
  input: unknown;
  message: string;
  preview?: unknown;
  forceAsk?: boolean;
  agentId?: string;
  runId?: string;
  displayName?: string;
}
