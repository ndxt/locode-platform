import type { AgentDefinition } from './agents.js';
import type { AgentStreamEvent } from './events.js';

export type SubagentAccess = 'read' | 'write';

export type SubagentRunState =
  | 'queued'
  | 'waiting_rate_limit'
  | 'waiting_writer'
  | 'starting'
  | 'running'
  | 'waiting_permission'
  | 'completed'
  | 'incomplete'
  | 'failed'
  | 'conflicted'
  | 'canceling'
  | 'canceled'
  | 'interrupted';

/** Effective execution settings, not a wall-clock promise or a new scheduling limit. */
export interface SubagentBudget {
  maxTurns: number;
  maxRunMs: number;
  defaults: { maxTurns: number; maxRunMs: number };
  overridden: Array<'maxTurns' | 'maxRunMs'>;
}

export interface SubagentContextPack {
  task: string;
  acceptanceCriteria?: string[];
  contextSummary?: string;
  cwd: string;
  referencedPaths?: string[];
  writeScopes?: string[];
  access: SubagentAccess;
  maxTurns: number;
  traceId: string;
  runId: string;
  rootRunId: string;
  parentRunId?: string;
  sessionId?: string;
  rootSessionId?: string;
}

export interface SubagentResult {
  budget?: SubagentBudget | undefined;
  status: Extract<
    SubagentRunState,
    'completed' | 'incomplete' | 'failed' | 'conflicted' | 'canceled' | 'interrupted'
  >;
  summary: string;
  evidence?: string[];
  filesRead?: string[];
  filesChanged?: string[];
  tests?: string[];
  blockers?: string[];
  nextSteps?: string[];
  usage?: Record<string, number>;
  metrics?: SubagentRunMetrics;
  errors?: string[];
  stopReason?: string | null;
  traceId: string;
  runId: string;
  errorCode?: string;
}

export type SubagentPhase =
  | 'loading_context'
  | 'generating'
  | 'writing'
  | 'submitted'
  | 'validating'
  | 'diffing'
  | 'repairing'
  | 'completed';

export interface SubagentRunMetrics {
  turns: number;
  modelRequests: number;
  modelDurationMs: number;
  resourceReads: number;
  uniqueResourceReads: number;
  duplicateResourceReads: number;
  contextPackResources: number;
  contextLoads: number;
  writeCalls: number;
  editCalls: number;
  submitAttempts: number;
  submitRejected: number;
  submitSucceeded: number;
  schemaIssueCount: number;
  validateCalls: number;
  validateSucceeded: number;
  diffCalls: number;
  diffSucceeded: number;
  firstWriteAfterMs?: number;
  /** Number of permission prompts raised while this run was active. */
  permissionWaitCount?: number;
  /** Wall-clock milliseconds spent with at least one unresolved permission prompt. */
  permissionWaitMs?: number;
  /** Wall-clock milliseconds spent waiting for a conflicting workspace writer. */
  writerWaitMs?: number;
  /** Last workflow milestone confirmed by the executor. */
  lastMilestone?: string;
  phase: SubagentPhase;
}

export interface SubagentAttentionRequired {
  type: 'permission';
  requestId: string;
  toolName: string;
  requestedAt: string;
}

export interface SubagentFileActivity {
  filesRead: string[];
  filesChanged: string[];
}

export function createSubagentFileActivity(): SubagentFileActivity {
  return { filesRead: [], filesChanged: [] };
}

export function recordSubagentFileActivity(
  activity: SubagentFileActivity,
  event: AgentStreamEvent,
): void {
  switch (event.type) {
    case 'file_read':
      appendUniquePath(activity.filesRead, event.filePath);
      break;
    case 'file_edit_applied':
    case 'file_write_applied':
    case 'file_delete_applied':
      appendUniquePath(activity.filesChanged, event.filePath);
      break;
    case 'directory_create_applied':
      appendUniquePath(activity.filesChanged, event.path);
      break;
    case 'file_move_applied':
      appendUniquePath(activity.filesChanged, event.sourcePath);
      appendUniquePath(activity.filesChanged, event.destinationPath);
      break;
  }
}

export interface SubagentRun {
  budget?: SubagentBudget | undefined;
  runId: string;
  rootRunId: string;
  parentRunId?: string;
  traceId: string;
  agentId: string;
  sessionId?: string;
  rootSessionId?: string;
  agentType: string;
  displayName: string;
  description: string;
  access: SubagentAccess;
  writeScopes: string[];
  state: SubagentRunState;
  background: boolean;
  model?: string;
  depth: number;
  createdAt: string;
  startedAt?: string;
  completedAt?: string;
  currentActivity?: string;
  retryAt?: string;
  retryReason?: 'network';
  schedulerRequestId?: string;
  limitingDimension?: string;
  attempt?: number;
  queueWaitMs?: number;
  schedulerPoolId?: string;
  schedulerErrorCode?: string;
  attentionRequired?: SubagentAttentionRequired;
  metrics?: SubagentRunMetrics;
  result?: SubagentResult;
}

export interface SubagentRunSummary extends Partial<SubagentResultPreview> {
  runId: string;
  rootRunId: string;
  agentId: string;
  agentType: string;
  displayName: string;
  state: SubagentRunState;
  background: boolean;
  model?: string;
  currentActivity?: string;
  retryAt?: string;
  retryReason?: 'network';
  schedulerRequestId?: string;
  limitingDimension?: string;
  attentionRequired?: SubagentAttentionRequired;
}

export interface SubagentTaskRequest {
  agentBudget?: Pick<AgentDefinition, 'maxTurns' | 'maxRunMs'> | undefined;
  traceId: string;
  rootRunId: string;
  parentRunId?: string;
  parentAgentId?: string;
  sessionId?: string;
  rootSessionId?: string;
  agentType: string;
  description: string;
  prompt: string;
  cwd: string;
  access?: SubagentAccess;
  writeScopes?: string[];
  acceptanceCriteria?: string[];
  referencedPaths?: string[];
  contextSummary?: string;
  model?: string;
  maxTurns?: number;
  maxRunMs?: number;
  depth?: number;
  background?: boolean;
  parentToolUseId?: string;
}

export interface SubagentRunUpdate {
  run: SubagentRun;
  event?: AgentStreamEvent;
}

export type SubagentRunListener = (update: SubagentRunUpdate) => void;

export interface SubagentExecutorContext {
  run: SubagentRun;
  context: SubagentContextPack;
  signal: AbortSignal;
  emit(event: AgentStreamEvent): void;
  /** Publishes an authoritative live metrics snapshot before executor completion. */
  reportMetrics(metrics: Partial<SubagentRunMetrics>, usage?: Record<string, number>): void;
}

export type SubagentExecutor = (
  context: SubagentExecutorContext,
) => Promise<Omit<SubagentResult, 'traceId' | 'runId'>>;

export interface SubagentHandle {
  run: SubagentRun;
  events: AsyncIterable<AgentStreamEvent>;
  completion: Promise<SubagentResult>;
}

export interface SubagentControl {
  list(rootRunId?: string): SubagentRun[];
  wait(
    runIds?: string[],
    timeoutMs?: number,
    options?: { returnOnAttention?: boolean },
  ): Promise<SubagentRun[]>;
  cancel(runId: string, reason?: string): boolean;
  cancelAll(rootRunId?: string, reason?: string): number;
  subscribe(listener: SubagentRunListener): () => void;
}

export interface SubagentStore {
  upsert(sessionId: string, run: SubagentRun): Promise<void>;
  list(sessionId: string): Promise<SubagentRun[]>;
  markInterrupted(sessionId: string, errorCode?: string): Promise<number>;
  deleteSession(sessionId: string): Promise<void>;
}

export const SUBAGENT_RESULT_DETAIL_FIELDS = [
  'evidence',
  'filesRead',
  'filesChanged',
  'tests',
  'blockers',
  'nextSteps',
  'errors',
] as const;
export type SubagentResultField = 'summary' | (typeof SUBAGENT_RESULT_DETAIL_FIELDS)[number];
export type SubagentResultPreview = Pick<
  SubagentResult,
  | 'runId'
  | 'status'
  | 'summary'
  | 'budget'
  | 'errorCode'
  | 'stopReason'
  | (typeof SUBAGENT_RESULT_DETAIL_FIELDS)[number]
> & {
  summaryTruncated: boolean;
  summaryCodePoints: number;
  detailsTruncated?: boolean;
  omittedFields?: string[];
  resultRead?: string;
  detailsRead?: string;
};

export const SUBAGENT_PARENT_RESULTS_MAX_BYTES = 12 * 1024;
export const SUBAGENT_RESULT_PAGE_DEFAULT = 1024;

export function subagentResultReadHint(
  runId: string,
  field: SubagentResultField = 'summary',
): string {
  return (
    'AgentWait ' +
    JSON.stringify({
      run_ids: [runId],
      result_offset: 0,
      result_limit: SUBAGENT_RESULT_PAGE_DEFAULT,
      ...(field !== 'summary' ? { result_field: field } : {}),
    })
  );
}

/** Shared mandatory facts; file activity never asserts native persistence or business acceptance. */
export function subagentResultFacts(result: SubagentResult) {
  return {
    runId: result.runId,
    status: result.status,
    ...(result.budget ? { budget: result.budget } : {}),
    ...(result.errorCode !== undefined ? { errorCode: result.errorCode } : {}),
    ...(result.stopReason !== undefined ? { stopReason: result.stopReason } : {}),
  };
}

export function projectSubagentResult(
  result: SubagentResult,
  summaryMaxBytes?: number,
): SubagentResultPreview {
  const summary =
    summaryMaxBytes === undefined
      ? result.summary
      : truncateSubagentText(result.summary, summaryMaxBytes);
  const summaryTruncated = summary !== result.summary;
  return {
    ...subagentResultFacts(result),
    summary,
    summaryTruncated,
    summaryCodePoints: Array.from(result.summary).length,
    ...Object.fromEntries(
      SUBAGENT_RESULT_DETAIL_FIELDS.flatMap((field) =>
        result[field] !== undefined ? [[field, result[field]]] : [],
      ),
    ),
    ...(summaryTruncated ? { resultRead: subagentResultReadHint(result.runId) } : {}),
  };
}

export function formatSubagentResultForTool(
  result: SubagentResult,
  maxBytes = SUBAGENT_PARENT_RESULTS_MAX_BYTES,
) {
  const fitted = fitSubagentJsonArray([projectSubagentResult(result)], maxBytes - 2);
  const value = (JSON.parse(fitted.content) as SubagentResultPreview[])[0];
  const preview = value ?? {
    ...subagentResultFacts(result),
    summaryTruncated: true,
    resultRead: subagentResultReadHint(result.runId),
  };
  return { content: JSON.stringify(preview), ...preview };
}

function appendUniquePath(paths: string[], value: string): void {
  if (!value || paths.includes(value)) return;
  paths.push(value);
}

export function formatSubagentResultsForParent(results: SubagentResult[]): string {
  const prefix = `Background sub-agents completed (${results.length} total). Synthesize these bounded previews. Read the original report with AgentWait using its run_ids and result_offset (Unicode code points); do not start another agent to recover it.\n`;
  const snapshots = results.map((result) => projectSubagentResult(result));
  const fitted = fitSubagentJsonArray(
    snapshots,
    SUBAGENT_PARENT_RESULTS_MAX_BYTES - utf8Bytes(prefix) - 128,
  );
  return `${prefix}${fitted.omittedCount ? `Omitted previews: ${fitted.omittedCount}; narrow AgentWait to known run_ids.\n` : ''}${fitted.content}`;
}

export function summarizeSubagentRuns(runs: SubagentRun[]): SubagentRunSummary[] {
  return runs.map((run) => {
    const errorCode = run.result?.errorCode ?? run.schedulerErrorCode;
    return {
      runId: truncateSubagentText(run.runId, 256),
      rootRunId: truncateSubagentText(run.rootRunId, 256),
      agentId: truncateSubagentText(run.agentId, 256),
      agentType: truncateSubagentText(run.agentType, 64),
      displayName: truncateSubagentText(run.displayName, 64),
      state: run.state,
      background: run.background,
      ...(run.model ? { model: truncateSubagentText(run.model, 128) } : {}),
      ...(run.currentActivity
        ? { currentActivity: truncateSubagentText(run.currentActivity, 256) }
        : {}),
      ...(run.retryAt !== undefined ? { retryAt: run.retryAt } : {}),
      ...(run.retryReason !== undefined ? { retryReason: run.retryReason } : {}),
      ...(run.schedulerRequestId !== undefined
        ? { schedulerRequestId: run.schedulerRequestId }
        : {}),
      ...(run.limitingDimension
        ? { limitingDimension: truncateSubagentText(run.limitingDimension, 128) }
        : {}),
      ...(run.attentionRequired
        ? {
            attentionRequired: {
              ...run.attentionRequired,
              requestId: truncateSubagentText(run.attentionRequired.requestId, 256),
              toolName: truncateSubagentText(run.attentionRequired.toolName, 128),
            },
          }
        : {}),
      ...(errorCode !== undefined ? { errorCode } : {}),
      ...(run.budget ? { budget: run.budget } : {}),
      ...(run.result ? projectSubagentResult(run.result, 512) : {}),
    };
  });
}

export function formatSubagentRunsForTool(
  runs: SubagentRun[],
  maxBytes = SUBAGENT_PARENT_RESULTS_MAX_BYTES,
): {
  content: string;
  runs: SubagentRunSummary[];
  omittedCount: number;
  total: number;
  truncated: boolean;
} {
  const fitted = fitSubagentJsonArray(summarizeSubagentRuns(runs), maxBytes - 128);
  // Keep data and model-visible content identical; if an extreme identifier set
  // required dropping a tail item, derive data from the fitted JSON as well.
  const summaries = JSON.parse(fitted.content) as SubagentRunSummary[];
  const data = {
    runs: summaries,
    total: runs.length,
    omittedCount: fitted.omittedCount,
    truncated:
      fitted.omittedCount > 0 ||
      summaries.some((run) => run.summaryTruncated === true || run.detailsTruncated === true),
  };
  return { content: JSON.stringify(data), ...data };
}

function fitSubagentJsonArray<
  T extends {
    summary?: string;
    currentActivity?: string;
    summaryTruncated?: boolean;
    detailsTruncated?: boolean;
    resultRead?: string;
    detailsRead?: string;
    omittedFields?: string[];
  },
>(values: T[], maxBytes: number): { content: string; omittedCount: number } {
  let snapshots = values.map((value) => ({ ...value }));
  let serialized = JSON.stringify(snapshots);
  if (utf8Bytes(serialized) <= maxBytes) return { content: serialized, omittedCount: 0 };

  // Optional evidence arrays are useful only while there is room. Strip those
  // before shortening the result summary itself.
  snapshots = snapshots.map((value) => {
    const compact = { ...value } as T & Record<string, unknown>;
    const omitted = SUBAGENT_RESULT_DETAIL_FIELDS.filter((key) => compact[key] !== undefined);
    if (omitted.length) {
      compact.detailsTruncated = true;
      compact.omittedFields = omitted;
      if (typeof compact.runId === 'string')
        compact.detailsRead = subagentResultReadHint(compact.runId, omitted[0]);
    }
    for (const key of omitted) delete compact[key];
    return compact;
  });
  serialized = JSON.stringify(snapshots);
  while (utf8Bytes(serialized) > maxBytes) {
    let selected: (T & Record<string, unknown>) | undefined;
    let selectedField: 'summary' | 'currentActivity' | undefined;
    let selectedBytes = 0;
    for (const snapshot of snapshots as Array<T & Record<string, unknown>>) {
      for (const field of ['summary', 'currentActivity'] as const) {
        const value = snapshot[field];
        const bytes = typeof value === 'string' ? utf8Bytes(value) : 0;
        if (bytes > selectedBytes) {
          selected = snapshot;
          selectedField = field;
          selectedBytes = bytes;
        }
      }
    }
    if (selected && selectedField && selectedBytes > 0) {
      const over = utf8Bytes(serialized) - maxBytes;
      selected[selectedField] = truncateSubagentText(
        String(selected[selectedField]),
        Math.max(0, selectedBytes - over - 32),
      );
      if (selectedField === 'summary') {
        selected.summaryTruncated = true;
        if (typeof selected.runId === 'string')
          selected.resultRead = subagentResultReadHint(selected.runId);
      }
    } else if (snapshots.length > 0) {
      snapshots = snapshots.slice(0, -1);
    } else {
      return { content: '[]', omittedCount: values.length };
    }
    serialized = JSON.stringify(snapshots);
  }
  return { content: serialized, omittedCount: values.length - snapshots.length };
}

function truncateSubagentText(value: string, maxBytes: number): string {
  if (utf8Bytes(value) <= maxBytes) return value;
  let low = 0;
  let high = value.length;
  while (low < high) {
    const middle = Math.ceil((low + high) / 2);
    if (utf8Bytes(value.slice(0, middle)) <= maxBytes) low = middle;
    else high = middle - 1;
  }
  // A preview must not split an astral character into an unmatched surrogate.
  if (
    low > 0 &&
    /[\uD800-\uDBFF]/.test(value[low - 1]!) &&
    /[\uDC00-\uDFFF]/.test(value[low] ?? '')
  )
    low--;
  return value.slice(0, low);
}

function utf8Bytes(value: string): number {
  return new TextEncoder().encode(value).byteLength;
}
