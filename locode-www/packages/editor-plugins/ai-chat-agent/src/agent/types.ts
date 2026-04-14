import type {
  AgentTraceBreakpointPolicy,
  AgentTracePromptSection,
  RunAttachmentInput,
} from '@shenbi/ai-contracts';
import type { ChatAttachmentRef } from '@shenbi/editor-plugin-ai-chat';

export type AgentSummaryDocType = 'page' | 'api' | 'model' | 'unknown';
export type AgentSummaryChangeKind = 'created' | 'modified' | 'deleted';
export type AgentTurnStatus = 'completed' | 'completed_no_writes' | 'cancelled' | 'failed';
export type AgentWorkerRole =
  | 'page-specialist'
  | 'api-specialist'
  | 'model-specialist'
  | 'cleanup-specialist';
export type AgentRuntimeRole = 'planner' | AgentWorkerRole;
export type AgentTaskAction = 'create' | 'modify' | 'delete';

export interface AgentSummaryFileChange {
  fileId: string;
  name: string;
  docType: AgentSummaryDocType;
  change: AgentSummaryChangeKind;
  detail?: string;
}

export interface AgentPlanTarget {
  name: string;
  docType: AgentSummaryDocType;
  change: AgentSummaryChangeKind;
  fileId?: string;
  purpose?: string;
  owner?: AgentWorkerRole;
  acceptanceCriteria?: string[];
}

export interface AgentExecutionTask {
  id: string;
  owner: AgentWorkerRole;
  action: AgentTaskAction;
  docType: Extract<AgentSummaryDocType, 'page' | 'api' | 'model'>;
  fileName: string;
  targetDatabaseFileId?: string;
  targetDatabaseName?: string;
  purpose?: string;
  acceptanceCriteria: string[];
  dependsOn?: string[];
  contextHints?: string[];
}

export interface AgentTaskArtifact {
  taskId: string;
  fileId: string;
  name: string;
  path?: string;
  docType: Extract<AgentSummaryDocType, 'page' | 'api' | 'model'>;
  purpose?: string;
}

export interface AgentExecutionPlan {
  summary: string;
  tasks: AgentExecutionTask[];
  nextSuggestions?: string[];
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
  | 'thought_trace'
  | 'turn_activity'
  | 'status_log'
  | 'turn_summary'
  | 'confirmation_request';
export type AgentStatusLogLevel = 'info' | 'success' | 'error';
export type AgentConfirmationRequestType =
  | 'execution_plan'
  | 'delete_shadow_docs'
  | 'database_selection';
export type AgentConfirmationState = 'pending' | 'confirmed' | 'cancelled';
export type AgentThoughtTracePhase = 'streaming' | 'completed';
export type AgentTurnActivityStatus = 'running' | 'waiting' | 'completed' | 'failed' | 'cancelled';
export type AgentTurnActivityEntryStatus = 'running' | 'completed' | 'failed';
export type AgentTurnActivityEntryKind = 'status' | 'tool';

export interface AgentMessageBase {
  id: string;
  kind: AgentMessageKind;
  timestamp: number;
}

export interface AgentUserTextMessage extends AgentMessageBase {
  kind: 'user_text';
  role: 'user';
  content: string;
  attachments?: ChatAttachmentRef[];
  requestContent?: string;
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

export interface AgentThoughtTraceMessage extends AgentMessageBase {
  kind: 'thought_trace';
  agentRole: AgentRuntimeRole;
  taskId?: string;
  title: string;
  phase: AgentThoughtTracePhase;
  content: string;
  summary: string;
  collapsed: boolean;
}

export interface AgentTurnActivityEntry {
  id: string;
  kind: AgentTurnActivityEntryKind;
  label: string;
  detail: string;
  status: AgentTurnActivityEntryStatus;
}

export interface AgentTurnActivityMessage extends AgentMessageBase {
  kind: 'turn_activity';
  agentRole: AgentRuntimeRole;
  taskId?: string;
  title: string;
  status: AgentTurnActivityStatus;
  summary: string;
  entries: AgentTurnActivityEntry[];
  collapsed: boolean;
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
  targets: AgentPlanTarget[];
  tasks?: AgentExecutionTask[];
  selectedTargetFileId?: string;
  state: AgentConfirmationState;
  confirmLabel: string;
  cancelLabel: string;
  note?: string;
  resultMessage?: string;
}

export interface AgentDatabaseSelectionCandidate {
  fileId: string;
  name: string;
  path?: string;
}

export type AgentDatabaseSelectionResult =
  | { outcome: 'confirmed'; fileId: string; name: string }
  | { outcome: 'cancelled' };

export type AgentConversationMessage = AgentUserTextMessage | AgentAssistantTextMessage;
export type AgentDisplayMessage =
  | AgentConversationMessage
  | AgentThoughtTraceMessage
  | AgentTurnActivityMessage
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

export interface ParsedExecutionPlan {
  plan: AgentExecutionPlan;
  raw: string;
}

export type AgentLoopEvent =
  | { type: 'status'; agentRole: AgentRuntimeRole; taskId?: string; message: string }
  | { type: 'thought_delta'; agentRole: AgentRuntimeRole; taskId?: string; delta: string }
  | { type: 'thought_complete'; agentRole: AgentRuntimeRole; taskId?: string; summary?: string }
  | { type: 'assistant_reset' }
  | { type: 'assistant_delta'; delta: string }
  | { type: 'tool_call'; agentRole: AgentRuntimeRole; taskId?: string; turnId?: string; toolName: string; input: Record<string, unknown> }
  | { type: 'tool_result'; agentRole: AgentRuntimeRole; taskId?: string; turnId?: string; toolName: string; ok: boolean; summary: string; output?: unknown }
  | { type: 'plan_parsed'; agentRole: 'planner'; turnId?: string; plan: AgentExecutionPlan }
  | { type: 'repair_triggered'; agentRole: AgentRuntimeRole; taskId?: string; reason: string; repairPrompt: string; turnId?: string }
  | { type: 'prepared_user_message'; content: string }
  | { type: 'error'; message: string; agentRole?: AgentRuntimeRole; taskId?: string }
  | { type: 'done'; content: string };

export interface AgentRunOptions {
  history: AgentDisplayMessage[];
  prompt: string;
  attachments?: RunAttachmentInput[];
  model: string;
  thinkingEnabled: boolean;
  signal?: AbortSignal;
  requestExecutionConfirmation?: (plan: AgentExecutionPlan) => Promise<'confirmed' | 'cancelled'>;
  requestDatabaseSelection?: (
    candidates: AgentDatabaseSelectionCandidate[],
    tasks: AgentExecutionTask[],
  ) => Promise<AgentDatabaseSelectionResult>;
  traceSessionId?: string;
  breakpointPolicy?: AgentTraceBreakpointPolicy;
  waitForPlannerResume?: (checkpoint: {
    responseText: string;
    preparedUserMessage?: string;
    thoughtText: string;
  }) => Promise<void>;
  onEvent?: (event: AgentLoopEvent) => void;
}

export interface AgentTurnTraceDraft {
  role: AgentRuntimeRole;
  taskId?: string;
  iteration: number;
  phase: string;
  taskSummary: string;
  promptSections: AgentTracePromptSection[];
  toolNames: string[];
  skillIds: string[];
  breakpointPolicy?: AgentTraceBreakpointPolicy;
}
