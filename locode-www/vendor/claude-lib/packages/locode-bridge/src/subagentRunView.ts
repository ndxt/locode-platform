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
    latestActivity: hasLegacyEmptySummary ? undefined : record.latestActivity,
    retryAt: record.retryAt,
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
    resourceCacheHits: record.resourceCacheHits,
    writeCalls: record.writeCalls,
    editCalls: record.editCalls,
    validateCalls: record.validateCalls,
    diffCalls: record.diffCalls,
    firstWriteAfterMs: record.firstWriteAfterMs,
    createdAt: record.createdAt,
    startedAt: record.startedAt,
    completedAt: record.completedAt,
    updatedAt: record.updatedAt,
  };
}
