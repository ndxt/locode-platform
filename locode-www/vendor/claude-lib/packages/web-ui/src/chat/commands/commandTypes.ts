import type { ContextUsageDetails, RuntimeEventRecord, TimelineItem } from '../types.js';

export type CommandCategory =
  | 'recent'
  | 'session'
  | 'context'
  | 'model'
  | 'workspace'
  | 'runtime'
  | 'modal'
  | 'custom';

export type CommandSource = 'builtin' | 'runtime' | 'web' | 'workspace' | 'custom';
export type CommandKind = 'local' | 'runtime' | 'modal' | 'workspace' | 'prompt' | 'custom';
export type CommandAvailability = 'web' | 'future';
export type CommandRunPolicy = 'anytime' | 'idle';
export type CommandContextPolicy = 'hidden' | 'transcript' | 'runtime' | 'model';

export interface WebCommandDefinition {
  name: string;
  aliases: string[];
  title: string;
  description: string;
  argumentHint?: string;
  category: CommandCategory;
  source: CommandSource;
  kind: CommandKind;
  availability: CommandAvailability;
  runPolicy: CommandRunPolicy;
  contextPolicy: CommandContextPolicy;
  dangerous?: boolean;
}

export interface CommandMatch {
  query: string;
  start: number;
  end: number;
}

export interface CommandSuggestion {
  id: string;
  command: string;
  definition: WebCommandDefinition;
  matchedAlias?: string;
  disabled: boolean;
  disabledReason?: string;
}

export type ParsedWebCommand =
  | { type: 'message' }
  | { type: 'unknown'; command: string; args: string }
  | { type: 'known'; definition: WebCommandDefinition; command: string; args: string };

export interface LatestContextUsage extends ContextUsageDetails {
  status: Extract<RuntimeEventRecord['event'], { type: 'context_usage' }>['status'];
  messageCount: number;
  inputTokensEstimate: number;
  maxInputTokens?: number;
  warnAt?: number;
  compactAt?: number;
  blockAt?: number;
  mode: Extract<RuntimeEventRecord['event'], { type: 'context_usage' }>['mode'];
}

export interface CommandRuntimeSnapshot {
  running: boolean;
  hostReady: boolean;
  hostStatus: 'loading' | 'ready' | 'error';
  sessionId?: string;
  provider: string;
  model: string;
  attachmentCount: number;
  workspaceFileCount: number;
  selectedFile?: string;
  editorDirty: boolean;
  latestContextUsage?: LatestContextUsage;
  timelineItems: TimelineItem[];
  rawEvents: RuntimeEventRecord[];
}

export type CommandRunResult =
  | { type: 'handled' }
  | { type: 'runtime'; input: string }
  | { type: 'prompt'; input: string };
