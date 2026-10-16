import type { WebSubagentRunRecord } from '@local/claude-code-agent-web';
import type { AgentSubagentRunView } from '@local/claude-code-agent-web-ui';

const LEGACY_EMPTY_SUMMARY = 'Sub-agent completed without a summary.';

export function subagentRunView(record: WebSubagentRunRecord): AgentSubagentRunView {
  const hasLegacyEmptySummary = record.summary === LEGACY_EMPTY_SUMMARY;
  return {
    runId: record.runId,
    rootRunId: record.rootRunId,
    traceId: record.traceId,
    agentId: record.agentId,
    displayName: record.displayName,
    colorIndex: record.colorIndex,
    role: record.role,
    description: record.description,
    access: record.access,
    writeScopes: record.writeScopes,
    state: hasLegacyEmptySummary ? 'incomplete' : record.state,
    background: record.background,
    model: record.model,
    clientBuildId: record.clientBuildId,
    hostInstanceId: record.hostInstanceId,
    pageWorkflowProtocolVersion: record.pageWorkflowProtocolVersion,
    toolRegistryFingerprint: record.toolRegistryFingerprint,
    historicalRuntime: record.historicalRuntime,
    terminalSource: record.terminalSource,
    activeMs: record.activeMs,
    permissionWaitMs: record.permissionWaitMs,
    writerWaitMs: record.writerWaitMs,
    lastMilestone: record.lastMilestone,
    latestActivity: hasLegacyEmptySummary ? undefined : record.latestActivity,
    retryAt: record.retryAt,
    retryReason: record.retryReason,
    schedulerRequestId: record.schedulerRequestId,
    limitingDimension: record.limitingDimension,
    attempt: record.attempt,
    queueWaitMs: record.queueWaitMs,
    summary: hasLegacyEmptySummary ? undefined : record.summary,
    errorCode: hasLegacyEmptySummary ? 'AGENT_EMPTY_SUMMARY' : record.errorCode,
    inputTokens: record.inputTokens,
    inputCacheTokens: record.inputCacheTokens,
    outputTokens: record.outputTokens,
    phase: record.phase,
    turns: record.turns,
    modelRequests: record.modelRequests,
    modelDurationMs: record.modelDurationMs,
    resourceReads: record.resourceReads,
    uniqueResourceReads: record.uniqueResourceReads,
    duplicateResourceReads: record.duplicateResourceReads,
    contextPackResources: record.contextPackResources,
    contextLoads: record.contextLoads,
    writeCalls: record.writeCalls,
    editCalls: record.editCalls,
    submitAttempts: record.submitAttempts,
    submitRejected: record.submitRejected,
    submitSucceeded: record.submitSucceeded,
    schemaIssueCount: record.schemaIssueCount,
    validateCalls: record.validateCalls,
    validateSucceeded: record.validateSucceeded,
    diffCalls: record.diffCalls,
    diffSucceeded: record.diffSucceeded,
    firstWriteAfterMs: record.firstWriteAfterMs,
    createdAt: record.createdAt,
    startedAt: record.startedAt,
    completedAt: record.completedAt,
    updatedAt: record.updatedAt,
  };
}

/** Merge a delayed initial list without dropping updates received after its read. */
export function mergeSubagentRunViews(
  current: AgentSubagentRunView[],
  incoming: AgentSubagentRunView[],
): AgentSubagentRunView[] {
  return incoming.reduceRight((merged, next) => upsertSubagentRunView(merged, next), current);
}

/** Keep a late persistence promise from reopening the same finished child run. */
export function upsertSubagentRunView(
  current: AgentSubagentRunView[],
  next: AgentSubagentRunView,
): AgentSubagentRunView[] {
  const index = current.findIndex((run) => run.runId === next.runId);
  if (index === -1) return [next, ...current];
  const previous = current[index]!;
  if (isTerminalSubagentRunView(previous.state) && !isTerminalSubagentRunView(next.state)) {
    return current;
  }
  // A terminal result outranks an in-flight active write even when its promise
  // resolves later or a wall-clock timestamp has moved backwards.
  if (
    previous.updatedAt > next.updatedAt &&
    !(isTerminalSubagentRunView(next.state) && !isTerminalSubagentRunView(previous.state))
  ) {
    return current;
  }
  const updated = current.slice();
  updated[index] = next;
  return updated;
}

function isTerminalSubagentRunView(state: AgentSubagentRunView['state']): boolean {
  return (
    state === 'completed' ||
    state === 'incomplete' ||
    state === 'failed' ||
    state === 'conflicted' ||
    state === 'canceled' ||
    state === 'interrupted'
  );
}
