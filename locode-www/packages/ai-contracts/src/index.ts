import type { PageSchema, SchemaNode } from '@shenbi/schema';

export interface ThinkingConfig {
  type: 'enabled' | 'disabled';
}

export type ChatRole = 'system' | 'user' | 'assistant';
export type AgentTraceRole =
  | 'planner'
  | 'page-specialist'
  | 'api-specialist'
  | 'model-specialist'
  | 'cleanup-specialist';
export type AgentTraceSessionStatus =
  | 'running'
  | 'paused'
  | 'completed'
  | 'failed'
  | 'cancelled';
export type AgentTraceBreakpointPolicy = 'none' | 'after_planner_first_turn';
export type AgentTracePromptSectionKind =
  | 'system_base'
  | 'skill_prompt'
  | 'tool_catalog'
  | 'task_brief'
  | 'dependency_artifacts'
  | 'repair_prompt'
  | 'tool_observation'
  | 'conversation_history'
  | 'other';
export type AgentTraceClientEventKind =
  | 'status'
  | 'thought_delta'
  | 'thought_complete'
  | 'tool_call'
  | 'tool_result'
  | 'plan_parsed'
  | 'repair_triggered'
  | 'pause'
  | 'resume'
  | 'file_opened'
  | 'final_status';
export type AgentTraceWarningSeverity = 'info' | 'warn' | 'error';
export type AgentTraceTurnStatus = 'running' | 'completed' | 'failed';
export type AgentTraceDiagnosisLevel = 'good' | 'warn' | 'critical';

export interface ChatMessageInput {
  role: ChatRole;
  content: string;
}

export interface AgentTracePromptSection {
  id: string;
  kind: AgentTracePromptSectionKind;
  title: string;
  source: string;
  content: string;
  charCount: number;
}

export interface ChatTraceMetadata {
  traceSessionId: string;
  clientCallId: string;
  turnId: string;
  role: AgentTraceRole;
  taskId?: string;
  iteration?: number;
  phase?: string;
  skillIds?: string[];
  toolNames?: string[];
  taskSummary?: string;
  promptSections?: AgentTracePromptSection[];
  breakpointPolicy?: AgentTraceBreakpointPolicy;
}

export interface ChatRequest {
  messages: ChatMessageInput[];
  model: string;
  attachments?: RunAttachmentInput[];
  maxTokens?: number;
  thinking?: ThinkingConfig;
  stream?: boolean;
  trace?: ChatTraceMetadata;
}

export interface ChatResponse {
  content: string;
  preparedUserMessage?: string;
  tokensUsed?: {
    input?: number;
      output?: number;
      total?: number;
    };
  durationMs?: number;
  requestId?: string;
  providerReasoning?: string;
  providerReasoningUnavailable?: boolean;
}

export interface ChatStreamChunk {
  delta?: string;
  preparedUserMessage?: string;
  providerReasoningDelta?: string;
  providerReasoning?: string;
  providerReasoningUnavailable?: boolean;
  requestId?: string;
  tokensUsed?: {
    input?: number;
    output?: number;
    total?: number;
  };
  durationMs?: number;
  done?: boolean;
}

export interface AgentTraceTurnDerivedMetrics {
  messageCount: number;
  systemChars: number;
  userChars: number;
  assistantChars: number;
  historyDepth: number;
  attachmentTextChars: number;
  skillChars: number;
  toolCatalogChars: number;
  promptChars: number;
  outputChars: number;
  outputJsonBytes: number;
  repairTriggered: boolean;
}

export interface AgentTraceWarning {
  code: string;
  severity: AgentTraceWarningSeverity;
  message: string;
  turnId?: string;
  taskId?: string;
}

export interface AgentTraceScorecardSummary {
  totalDurationMs: number;
  slowestTurnMs: number;
  turnCount: number;
  repairCount: number;
  toolRetryCount: number;
  maxPromptChars: number;
  maxOutputBytes: number;
  hasContextBloat: boolean;
  hasLargeJsonRisk: boolean;
  templateCandidate: boolean;
}

export interface AgentTraceScorecard {
  summary: AgentTraceScorecardSummary;
  warnings: AgentTraceWarning[];
  highRisk: boolean;
  highlights: string[];
}

export interface AgentTraceDiagnosisSummary {
  level: AgentTraceDiagnosisLevel;
  headline: string;
  reason: string;
  recommendedAction: string;
  primaryTurnId?: string;
  warningCodes: string[];
}

export interface AgentTraceModelTurn {
  id: string;
  traceSessionId: string;
  clientCallId?: string;
  requestId?: string;
  role: AgentTraceRole;
  taskId?: string;
  iteration: number;
  phase?: string;
  model: string;
  startedAt: string;
  finishedAt?: string;
  status: AgentTraceTurnStatus;
  taskSummary?: string;
  skillIds: string[];
  toolNames: string[];
  breakpointPolicy?: AgentTraceBreakpointPolicy;
  messages: ChatMessageInput[];
  promptSections: AgentTracePromptSection[];
  attachments?: Array<Pick<RunAttachmentInput, 'id' | 'kind' | 'name' | 'mimeType' | 'sizeBytes'>>;
  preparedUserMessage?: string;
  responseText?: string;
  providerReasoning?: string;
  providerReasoningUnavailable?: boolean;
  tokensUsed?: {
    input?: number;
    output?: number;
    total?: number;
  };
  durationMs?: number;
  firstTokenLatencyMs?: number;
  error?: string;
  derived: AgentTraceTurnDerivedMetrics;
}

export interface AgentTraceClientEvent {
  id: string;
  traceSessionId: string;
  timestamp: string;
  kind: AgentTraceClientEventKind;
  turnId?: string;
  role?: AgentTraceRole;
  taskId?: string;
  summary: string;
  payload?: Record<string, unknown>;
}

export interface AgentTraceSessionSummary {
  id: string;
  status: AgentTraceSessionStatus;
  paused: boolean;
  createdAt: string;
  updatedAt: string;
  model?: string;
  conversationId?: string;
  taskSummary: string;
  roles: AgentTraceRole[];
  breakpointPolicy: AgentTraceBreakpointPolicy;
  turnCount: number;
  repairCount: number;
  warningCount: number;
  highRisk: boolean;
  totalDurationMs: number;
  slowestTurnMs: number;
  maxPromptChars: number;
  maxOutputBytes: number;
  diagnosis: AgentTraceDiagnosisSummary;
}

export interface AgentTraceSessionDetail extends AgentTraceSessionSummary {
  initialPrompt?: string;
  attachments?: Array<Pick<RunAttachmentInput, 'id' | 'kind' | 'name' | 'mimeType' | 'sizeBytes'>>;
  modelTurns: AgentTraceModelTurn[];
  clientEvents: AgentTraceClientEvent[];
  scorecard: AgentTraceScorecard;
}

export interface CreateAgentTraceSessionRequest {
  initialPrompt?: string;
  taskSummary?: string;
  model?: string;
  conversationId?: string;
  breakpointPolicy?: AgentTraceBreakpointPolicy;
  attachments?: Array<Pick<RunAttachmentInput, 'id' | 'kind' | 'name' | 'mimeType' | 'sizeBytes'>>;
}

export interface CreateAgentTraceSessionResponse {
  sessionId: string;
  session: AgentTraceSessionSummary;
}

export interface DeleteAgentTraceSessionResponse {
  sessionId: string;
  deleted: boolean;
}

export interface ClearAgentTraceSessionsResponse {
  deletedSessionIds: string[];
  deletedCount: number;
}

export interface AppendAgentTraceClientEventRequest {
  event: Omit<AgentTraceClientEvent, 'id' | 'traceSessionId' | 'timestamp'> & {
    timestamp?: string;
  };
}

export type ProjectPlanPageAction = 'create' | 'modify' | 'skip';

export interface ProjectPlanPage {
  pageId: string;
  pageName: string;
  action: ProjectPlanPageAction;
  description: string;
  group?: string;
  prompt?: string;
  evidence?: string;
  reason?: string;
}

export interface ProjectPlan {
  projectName: string;
  pages: ProjectPlanPage[];
}

export interface ReActStep {
  stepIndex: number;
  timestamp: string;
  status?: string;
  reasoningSummary?: string;
  action: string;
  actionInput: Record<string, unknown>;
  observation?: string;
  llmDurationMs?: number;
  toolDurationMs?: number;
  tokensInput?: number;
  tokensOutput?: number;
  nestedTraceFile?: string;
  error?: string;
}

export interface LoopSessionState {
  conversationId: string;
  status: 'planning' | 'awaiting_confirmation' | 'executing' | 'done' | 'failed' | 'cancelled';
  approvedPlan?: ProjectPlan;
  createdFileIds: string[];
  completedPageIds: string[];
  failedPageIds: string[];
  currentPageId?: string;
  lastCompletedAction?: string;
  updatedAt: string;
}

export type RunAttachmentKind = 'image' | 'document';

export interface RunAttachmentInput {
  id: string;
  kind: RunAttachmentKind;
  name: string;
  mimeType: string;
  sizeBytes: number;
  dataUrl: string;
}

export type AgentIntent =
  | 'schema.create'
  | 'schema.modify'
  | 'chat';

export type AgentScope = 'single-page' | 'multi-page';

export interface AgentOperationMetrics {
  durationMs?: number;
  inputTokens?: number;
  outputTokens?: number;
  tokensUsed?: number;
}

export type AgentOperation =
  | { op: 'schema.patchProps'; label?: string; nodeId: string; patch: Record<string, unknown>; _metrics?: AgentOperationMetrics }
  | { op: 'schema.patchStyle'; label?: string; nodeId: string; patch: Record<string, unknown>; _metrics?: AgentOperationMetrics }
  | { op: 'schema.patchEvents'; label?: string; nodeId: string; patch: Record<string, unknown>; _metrics?: AgentOperationMetrics }
  | { op: 'schema.patchLogic'; label?: string; nodeId: string; patch: Record<string, unknown>; _metrics?: AgentOperationMetrics }
  | { op: 'schema.patchColumns'; label?: string; nodeId: string; columns: unknown; _metrics?: AgentOperationMetrics }
  | { op: 'schema.insertNode'; label?: string; parentId?: string; container?: 'body' | 'dialogs'; index?: number; node: SchemaNode; _metrics?: AgentOperationMetrics }
  | { op: 'schema.removeNode'; label?: string; nodeId: string; _metrics?: AgentOperationMetrics }
  | { op: 'schema.replace'; label?: string; schema: PageSchema; _metrics?: AgentOperationMetrics };

export type PageType = 'dashboard' | 'list' | 'form' | 'detail' | 'statistics' | 'custom';

export type LayoutRow =
  | { blocks: string[] }
  | { columns: Array<{ span: number; blocks: string[] }> };

export interface RunRequest {
  prompt: string;
  attachments?: RunAttachmentInput[];
  intent?: AgentIntent;
  plannerModel?: string;
  blockModel?: string;
  conversationId?: string;
  selectedNodeId?: string;
  thinking?: ThinkingConfig;
  /** 并发生成 block 的最大数量，范围 1-8，默认 3 */
  blockConcurrency?: number;
  context: {
    schemaSummary: string;
    componentSummary: string;
    schemaJson?: PageSchema;
    workspaceFileIds?: string[];
  };
}

export interface ClassifyRouteRequest {
  prompt: string;
  attachments?: RunAttachmentInput[];
  plannerModel?: string;
  thinking?: ThinkingConfig;
  context: {
    schemaSummary: string;
  };
}

export interface ClassifyRouteResponse {
  scope: AgentScope;
  intent: AgentIntent;
  confidence: number;
  /** 提取附件文档内容后的完整 prompt，供 Agent Loop 的 user message 使用 */
  preparedPrompt?: string;
}

export interface RunMetadata {
  sessionId: string;
  conversationId?: string;
  plannerModel?: string;
  blockModel?: string;
  tokensUsed?: number;
  durationMs?: number;
  debugFile?: string;
  memoryDebugFile?: string;
  repairs?: Array<{ message: string; path?: string }>;
}

export interface PagePlan {
  pageTitle: string;
  pageType: PageType;
  layout?: LayoutRow[];
  blocks: Array<{
    id: string;
    description: string;
    components: string[];
    priority: number;
    complexity: 'simple' | 'medium' | 'complex';
  }>;
}

export interface FinalizeRequest {
  conversationId: string;
  sessionId: string;
  success: boolean;
  failedOpIndex?: number;
  error?: string;
  schemaDigest?: string;
}

export interface FinalizeResult {
  memoryDebugFile?: string;
}

export interface ModifyResult {
  explanation: string;
  operations: AgentOperation[];
}

export type AgentEvent =
  | { type: 'run:start'; data: { sessionId: string; conversationId?: string } }
  | { type: 'intent'; data: { intent: AgentIntent; confidence: number; scope?: AgentScope } }
  | { type: 'message:start'; data: { role: 'assistant' } }
  | { type: 'message:delta'; data: { text: string } }
  | { type: 'tool:start'; data: { tool: string; label?: string } }
  | { type: 'tool:result'; data: { tool: string; ok: boolean; summary?: string } }
  | { type: 'plan'; data: PagePlan & { _plannerMetrics?: AgentOperationMetrics } }
  | { type: 'modify:start'; data: { operationCount: number; explanation: string; operations: Array<{ op: string; label?: string; nodeId?: string }> } }
  | { type: 'modify:op:pending'; data: { index: number; label?: string } }
  | { type: 'modify:op'; data: { index: number; operation: AgentOperation; metrics?: AgentOperationMetrics } }
  | { type: 'modify:done'; data: {} }
  | { type: 'schema:skeleton'; data: { schema: PageSchema } }
  | { type: 'schema:block:start'; data: { blockId: string; description: string } }
  | { type: 'schema:block'; data: { blockId: string; node: SchemaNode; tokensUsed?: number; inputTokens?: number; outputTokens?: number; durationMs?: number } }
  | { type: 'schema:done'; data: { schema: PageSchema } }
  | { type: 'done'; data: { metadata: RunMetadata } }
  | { type: 'error'; data: { message: string; code?: string } };

export interface RunResponse {
  success: true;
  data: {
    events: AgentEvent[];
    metadata: RunMetadata;
  };
}

export interface ModelInfo {
  id: string;
  name: string;
  provider: string;
  maxTokens?: number;
  features?: string[];
  costPer1kTokens?: {
    input: number;
    output: number;
  };
}

export interface FeedbackRequest {
  sessionId: string;
  rating: 1 | 2 | 3 | 4 | 5;
  feedback?: string;
}

export interface ErrorResponse {
  success: false;
  error: string;
  code?: string;
}

export function createSchemaDigest(schema: PageSchema | undefined): string | undefined {
  if (!schema) {
    return undefined;
  }
  const text = JSON.stringify(schema);
  let hash = 2166136261;
  for (let index = 0; index < text.length; index += 1) {
    hash ^= text.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return `fnv1a-${(hash >>> 0).toString(16).padStart(8, '0')}`;
}
