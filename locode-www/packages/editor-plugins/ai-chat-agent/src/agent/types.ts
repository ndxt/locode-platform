export type AgentDisplayRole = 'user' | 'assistant' | 'system' | 'summary';

export type AgentSummaryDocType = 'page' | 'api' | 'model' | 'unknown';
export type AgentSummaryChangeKind = 'created' | 'modified' | 'deleted';
export type AgentTurnStatus = 'completed' | 'completed_no_writes' | 'cancelled' | 'failed';

export interface AgentSummaryFileChange {
  fileId: string;
  name: string;
  docType: AgentSummaryDocType;
  change: AgentSummaryChangeKind;
}

export interface AgentTurnSummary {
  status: AgentTurnStatus;
  stageLabel: string;
  outcome: string;
  changedFiles: AgentSummaryFileChange[];
  nextSuggestions: string[];
  notice: string;
  debugLogName?: string;
}

export interface AgentDisplayMessage {
  id: string;
  role: AgentDisplayRole;
  content: string;
  timestamp: number;
  turnSummary?: AgentTurnSummary;
}

export interface ParsedToolCall {
  name: string;
  input: Record<string, unknown>;
  raw: string;
}

export type AgentLoopEvent =
  | { type: 'status'; message: string }
  | { type: 'assistant_delta'; delta: string }
  | { type: 'tool_call'; toolName: string; input: Record<string, unknown> }
  | { type: 'tool_result'; toolName: string; ok: boolean; summary: string; output?: unknown }
  | { type: 'error'; message: string }
  | { type: 'done'; content: string };

export interface AgentRunOptions {
  history: AgentDisplayMessage[];
  prompt: string;
  model: string;
  thinkingEnabled: boolean;
  signal?: AbortSignal;
  onEvent?: (event: AgentLoopEvent) => void;
}
