import type {
  AgentEngineId,
  PermissionDecision,
  RuntimeAttachment,
} from '@local/claude-code-agent-runtime/browser';
import type { PointerEvent as ReactPointerEvent } from 'react';
import type { AtMentionMatch, AtSuggestion } from './chat/atSuggestions.js';
import type { CommandMatch, CommandSuggestion } from './chat/commands/commandTypes.js';
import type { ModelSelection } from './chat/modelOptions.js';
import type { AgentTraceCaptureLevel } from './chat/chatPanelTypes.js';
import type { AgentSubagentRole } from './chat/chatPanelTypes.js';

export interface SubscriptionStore<TSnapshot> {
  getSnapshot(): TSnapshot;
  subscribe(listener: () => void): () => void;
}

export type ActivityPane = 'files' | 'skills' | 'instructions';
export type ChatModeOption = 'assistant' | 'design';
export type ThinkingEffortOption = 'low' | 'medium' | 'high';

export interface FileOpenOptions {
  pinned?: boolean;
  reload?: boolean;
  activate?: boolean;
  revealInFileTree?: boolean;
}

export type WebUiEvent =
  | { type: 'activity.select'; activity: ActivityPane }
  | { type: 'chat.clearSessionHistory' }
  | { type: 'chat.session.new' }
  | { type: 'chat.session.select'; sessionId: string }
  | { type: 'chat.session.rename'; sessionId: string; title: string }
  | { type: 'chat.session.delete'; sessionId: string }
  | { type: 'chat.mode.select'; mode: ChatModeOption }
  | { type: 'chat.engine.select'; engineId: AgentEngineId }
  | { type: 'chat.model.select'; selection: ModelSelection }
  | { type: 'chat.subagents.toggle'; enabled: boolean }
  | { type: 'chat.subagents.roleModel'; role: AgentSubagentRole; model?: string }
  | { type: 'chat.subagent.open'; runId: string }
  | { type: 'chat.subagent.close' }
  | { type: 'chat.subagent.cancel'; runId: string }
  | { type: 'chat.subagent.cancelAll' }
  | { type: 'chat.thinking.toggle'; enabled: boolean }
  | { type: 'chat.thinkingEffort.select'; effort: ThinkingEffortOption }
  | { type: 'chat.prompt.change'; value: string }
  | { type: 'chat.atQuery.change'; match: AtMentionMatch | undefined }
  | { type: 'chat.atSuggestion.select'; suggestion: AtSuggestion; match: AtMentionMatch }
  | { type: 'chat.commandQuery.change'; match: CommandMatch | undefined }
  | { type: 'chat.commandSuggestion.select'; suggestion: CommandSuggestion; match: CommandMatch }
  | { type: 'chat.command.complete' }
  | { type: 'chat.attachFiles'; files: FileList | File[] | null; source?: 'uploaded' | 'pasted' }
  | { type: 'chat.attachment.clear'; index: number }
  | { type: 'chat.send' }
  | { type: 'chat.retryLastError' }
  | { type: 'chat.stop' }
  | { type: 'chat.debug.open' }
  | { type: 'chat.debug.visibility'; open: boolean }
  | { type: 'chat.debug.level'; level: AgentTraceCaptureLevel }
  | { type: 'chat.debug.consoleMirror'; enabled: boolean }
  | { type: 'chat.debug.trace.select'; traceId: string; runId?: string }
  | { type: 'chat.debug.export'; traceId?: string }
  | { type: 'chat.debug.clear'; traceId?: string }
  | {
      type: 'permission.resolve';
      requestId: string;
      decision: PermissionDecision;
      options?: { allowAll?: boolean };
    }
  | { type: 'file.open'; path: string; options?: FileOpenOptions }
  | { type: 'file.delete'; path: string }
  | { type: 'workspace.filter.change'; value: string }
  | { type: 'workspace.file.create' }
  | { type: 'workspace.files.import' }
  | { type: 'workspace.folder.import' }
  | { type: 'workspace.clear' }
  | { type: 'skills.filter.change'; value: string }
  | { type: 'skills.refresh' }
  | { type: 'skills.importZip' }
  | { type: 'skills.delete'; path: string; isDirectory: boolean; name: string }
  | { type: 'skills.open'; path: string }
  | { type: 'instructions.refresh' }
  | { type: 'instructions.change'; value: string }
  | { type: 'instructions.save' }
  | { type: 'instructions.open' }
  | { type: 'editor.save' }
  | { type: 'editor.text.change'; value: string }
  | { type: 'editor.status.change'; status: unknown }
  | { type: 'editor.tab.activate'; path: string }
  | { type: 'editor.tab.close'; path: string }
  | { type: 'editor.tabs.closeOther'; path: string }
  | { type: 'editor.tabs.closeAll' }
  | { type: 'editor.tab.pin'; path: string }
  | { type: 'editor.tab.contextMenu'; path: string; x: number; y: number }
  | { type: 'editor.tabsOverflow.toggle' }
  | { type: 'editor.tabsOverflow.close' }
  | {
      type: 'layout.resize.start';
      pane: 'sidebar' | 'chat';
      event: ReactPointerEvent<HTMLDivElement>;
    };

export interface WebUiEventBus {
  publish(event: WebUiEvent): void;
  subscribe(listener: (event: WebUiEvent) => void): () => void;
}

export function createWebUiEventBus(): WebUiEventBus {
  const listeners = new Set<(event: WebUiEvent) => void>();
  return {
    publish(event) {
      for (const listener of listeners) listener(event);
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
}

export type { RuntimeAttachment };
