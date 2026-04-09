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

export type AgentConversationRole = 'user' | 'assistant';
export type AgentMessageKind =
  | 'user_text'
  | 'assistant_text'
  | 'status_log'
  | 'turn_summary'
  | 'confirmation_request';
export type AgentStatusLogLevel = 'info' | 'success' | 'error';
export type AgentConfirmationRequestType = 'delete_shadow_docs';
export type AgentConfirmationState = 'pending' | 'confirmed' | 'cancelled';

export interface AgentMessageBase {
  id: string;
  kind: AgentMessageKind;
  timestamp: number;
}

export interface AgentUserTextMessage extends AgentMessageBase {
  kind: 'user_text';
  role: 'user';
  content: string;
}

export interface AgentAssistantTextMessage extends AgentMessageBase {
  kind: 'assistant_text';
  role: 'assistant';
  content: string;
}

export interface AgentStatusLogMessage extends AgentMessageBase {
  kind: 'status_log';
  level: AgentStatusLogLevel;
  content: string;
}

export interface AgentTurnSummaryMessage extends AgentMessageBase {
  kind: 'turn_summary';
  summary: AgentTurnSummary;
}

export interface AgentConfirmationRequestMessage extends AgentMessageBase {
  kind: 'confirmation_request';
  requestType: AgentConfirmationRequestType;
  title: string;
  description: string;
  targets: AgentSummaryFileChange[];
  state: AgentConfirmationState;
  confirmLabel: string;
  cancelLabel: string;
  resultMessage?: string;
}

export type AgentConversationMessage = AgentUserTextMessage | AgentAssistantTextMessage;
export type AgentDisplayMessage =
  | AgentConversationMessage
  | AgentStatusLogMessage
  | AgentTurnSummaryMessage
  | AgentConfirmationRequestMessage;

export function isAgentConversationMessage(
  message: AgentDisplayMessage,
): message is AgentConversationMessage {
  return message.kind === 'user_text' || message.kind === 'assistant_text';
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
