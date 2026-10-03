import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import { readFile, readdir, realpath, rename, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const tokenFields = [
  'input_tokens',
  'output_tokens',
  'cache_read_input_tokens',
  'cache_creation_input_tokens',
  'cache_write_input_tokens',
  'prompt_tokens',
  'completion_tokens',
  'total_tokens',
  'inputTokens',
  'outputTokens',
  'inputCacheTokens',
];
const finiteCount = (value) => Number.isFinite(value) && value >= 0;
const numericUsage = (value) =>
  Object.fromEntries(tokenFields.filter((key) => finiteCount(value?.[key])).map((key) => [key, value[key]]));
const sha256 = (value) => createHash('sha256').update(value).digest('hex');
const samePath = (left, right) => path.relative(left, right) === '';
const retainedEvent = (name) =>
  /^(?:model\.turn\.(?:started|completed|failed)|model\.proxy\.(?:started|completed|aborted)|agent\.(?:run|turn)\.(?:started|completed|failed)|tool\.(?:execution|input|loop)\.[a-z_.]+|permission\.(?:requested|resolved)|context\.compaction\.completed|session\.checkpoint\.persisted)$/.test(name);

// Projection precedes deduplication. No arguments, response bodies, errors or detailed payloads leave
// the source file. Request identities, not copied snapshots or line positions, drive the counters.
function projectEvent(raw) {
  if (!retainedEvent(raw?.name)) return null;
  const data = {};
  for (const key of ['toolName', 'executed', 'isError', 'reason', 'errorCode', 'behavior', 'requestId', 'toolCallCount']) {
    if (['string', 'boolean', 'number'].includes(typeof raw.data?.[key])) data[key] = raw.data[key];
  }
  if (raw.data?.usage) data.usage = numericUsage(raw.data.usage);
  return {
    name: raw.name,
    at: raw.timestamp,
    source: raw.source ?? null,
    sourceSequence: raw.sourceSequence ?? null,
    traceId: raw.context?.traceId ?? null,
    sessionId: raw.context?.sessionId ?? null,
    modelRequestId: raw.context?.modelRequestId ?? null,
    toolUseId: raw.context?.toolUseId ?? null,
    turnId: raw.context?.turnId ?? null,
    data,
  };
}

function groupIdentified(events, idField) {
  const identified = new Map();
  const unidentified = [];
  for (const event of events) {
    if (!event[idField]) { unidentified.push(event); continue; }
    const key = `${event.traceId}:${event[idField]}`;
    if (!identified.has(key)) identified.set(key, []);
    identified.get(key).push(event);
  }
  return { identified, unidentified };
}

function usageCoverage(completions, conflicts) {
  const fields = tokenFields.filter((field) =>
    ['input_tokens', 'output_tokens', 'cache_read_input_tokens', 'cache_creation_input_tokens'].includes(field) ||
    completions.some((event) => Object.hasOwn(event.data.usage ?? {}, field)),
  );
  return fields.map((field) => {
    const observed = completions.filter((event) => finiteCount(event.data.usage?.[field]));
    const missing = completions.length - observed.length;
    const subtotal = observed.reduce((sum, event) => sum + event.data.usage[field], 0);
    return {
      field,
      observedSubtotal: subtotal,
      coveredCompletedEvents: observed.length,
      missingCompletedEvents: missing,
      providerFieldUnavailable: null,
      completeTotal: completions.length && !missing && !conflicts ? subtotal : null,
    };
  });
}

export function summarizeMetadataEvents(rawEvents, binding) {
  const traceIds = new Set(binding.traceIds);
  const projected = [];
  const fingerprints = new Set();
  let duplicateEvents = 0;
  for (const raw of rawEvents) {
    assert.ok(traceIds.has(raw.context?.traceId), 'Metadata has an unregistered native traceId');
    assert.equal(raw.context?.sessionId, binding.sessionId, 'Metadata sessionId differs from the run');
    const event = projectEvent(raw);
    if (!event) continue;
    const fingerprint = sha256(JSON.stringify(event));
    if (fingerprints.has(fingerprint)) { duplicateEvents++; continue; }
    fingerprints.add(fingerprint);
    projected.push(event);
  }
  projected.sort((left, right) => String(left.at).localeCompare(String(right.at)));
  const modelEvents = projected.filter((event) => event.name.startsWith('model.turn.'));
  const { identified: requests, unidentified: modelWithoutId } = groupIdentified(modelEvents, 'modelRequestId');
  const model = { started: 0, completed: 0, failed: 0, open: 0, conflictingTerminal: 0,
    terminalWithoutStarted: 0, repeatedStateEvents: 0, completionUsageConflicts: 0 };
  const completions = [];
  for (const events of requests.values()) {
    const started = events.some((event) => event.name === 'model.turn.started');
    const complete = events.filter((event) => event.name === 'model.turn.completed');
    const failed = events.some((event) => event.name === 'model.turn.failed');
    const terminal = complete.length > 0 || failed;
    model.started += Number(started);
    model.completed += Number(complete.length > 0 && !failed);
    model.failed += Number(failed && !complete.length);
    model.conflictingTerminal += Number(failed && complete.length > 0);
    model.open += Number(started && !terminal);
    model.terminalWithoutStarted += Number(!started && terminal);
    model.repeatedStateEvents += events.length - new Set(events.map((event) => event.name)).size;
    if (complete.length) {
      completions.push(complete.at(-1));
      model.completionUsageConflicts += Number(new Set(complete.map((event) => JSON.stringify(event.data.usage ?? null))).size > 1);
    }
  }
  // An unidentified completion has observed usage, but cannot be correlated to a started request.
  completions.push(...modelWithoutId.filter((event) => event.name === 'model.turn.completed'));
  const coverage = usageCoverage(completions, model.completionUsageConflicts + model.conflictingTerminal);
  const missingModelIdentity = Object.fromEntries(['started', 'completed', 'failed'].map((state) =>
    [state, modelWithoutId.filter((event) => event.name === `model.turn.${state}`).length],
  ));
  const { identified: tools, unidentified: toolWithoutId } = groupIdentified(
    projected.filter((event) => event.name.startsWith('tool.execution.')), 'toolUseId',
  );
  const tool = { executionAttempts: 0, terminalExecutedTrue: 0, terminalExecutedFalse: 0,
    rejectedOrDeferred: 0, deferred: 0, unavailable: 0, succeeded: 0, failed: 0, open: 0,
    terminalExecutionUnknown: 0, terminalWithoutAttempt: 0, repeatedStateEvents: 0 };
  for (const events of tools.values()) {
    const started = events.some((event) => event.name === 'tool.execution.started');
    const terminals = events.filter((event) => /\.(?:completed|failed|deferred|aborted)$/.test(event.name));
    const terminal = terminals.at(-1);
    tool.executionAttempts += Number(started);
    tool.open += Number(started && !terminal);
    tool.terminalWithoutAttempt += Number(!started && Boolean(terminal));
    tool.repeatedStateEvents += events.length - new Set(events.map((event) => event.name)).size;
    if (!terminal) continue;
    tool.terminalExecutedTrue += Number(terminal.data.executed === true);
    tool.terminalExecutedFalse += Number(terminal.data.executed === false);
    tool.terminalExecutionUnknown += Number(typeof terminal.data.executed !== 'boolean');
    tool.rejectedOrDeferred += Number(terminal.data.executed === false || terminal.name.endsWith('.deferred'));
    tool.deferred += Number(terminal.name.endsWith('.deferred') ||
      ['TOOL_RETRY_BACKOFF', 'TOOL_READ_BACKOFF', 'BATCH_CHECKPOINT_REACHED'].includes(terminal.data.errorCode));
    tool.unavailable += Number(terminal.data.reason === 'unavailable');
    tool.succeeded += Number(terminal.name.endsWith('.completed'));
    tool.failed += Number(terminal.name.endsWith('.failed'));
  }
  const { identified: turns, unidentified: turnsWithoutId } = groupIdentified(
    projected.filter((event) => event.name.startsWith('agent.turn.')), 'turnId',
  );
  let observedRequestedToolCalls = 0;
  let coveredRequestTurns = 0;
  let missingRequestTurns = 0;
  let requestTurnsWithoutStarted = 0;
  for (const events of turns.values()) {
    requestTurnsWithoutStarted += Number(!events.some((event) => event.name === 'agent.turn.started'));
    const reported = events.filter((event) =>
      event.name === 'agent.turn.completed' && Number.isSafeInteger(event.data.toolCallCount) && event.data.toolCallCount >= 0,
    ).at(-1);
    if (reported) { observedRequestedToolCalls += reported.data.toolCallCount; coveredRequestTurns++; }
    else missingRequestTurns++;
  }
  const zeroTraces = binding.traceIds.length === 0;
  const requestedToolCalls = zeroTraces ? 0 :
    turns.size && !missingRequestTurns && !requestTurnsWithoutStarted && !turnsWithoutId.length ? observedRequestedToolCalls : null;
  const denied = new Set(projected.filter((event) =>
    event.name === 'permission.resolved' && event.data.behavior === 'deny' && event.toolUseId,
  ).map((event) => `${event.traceId}:${event.toolUseId}`));
  const engineUsage = [...new Set(projected.map((event) => event.traceId))].map((traceId) => {
    const last = projected.filter((event) => event.traceId === traceId &&
      /^agent\.(?:run|turn)\.(?:failed|completed)$/.test(event.name) && event.data.usage).at(-1);
    return { traceId, eventName: last?.name ?? null, observedAt: last?.at ?? null, usage: last?.data.usage ?? null };
  });
  return {
    startedModelRequests: model.started,
    completedModelRequests: model.completed,
    failedModelRequests: model.failed,
    unterminatedModelRequests: model.open,
    modelRequestStartEventName: 'model.turn.started',
    modelRequestIdentity: 'traceId + modelRequestId',
    modelRequests: { ...model, missingIdentityEvents: missingModelIdentity,
      completedEventsWithoutUsage: completions.filter((event) => !Object.keys(event.data.usage ?? {}).length).length },
    usageFieldCoverage: coverage,
    observedCompletedUsage: Object.fromEntries(coverage.map((field) => [field.field, field.observedSubtotal])),
    completeCompletedUsage: Object.fromEntries(coverage.map((field) => [field.field, field.completeTotal])),
    failedAndOpenUsage: null,
    engineReportedCumulativeUsage: engineUsage,
    requestedToolCalls,
    tools: { ...tool, requestCountsFrom: 'agent.turn.completed.data.toolCallCount',
      observedRequestedToolCalls, coveredRequestTurns, missingRequestTurns,
      requestTurnsWithoutStarted,
      requestEventsWithoutTurnId: turnsWithoutId.length, executionEventsWithoutToolUseId: toolWithoutId.length,
      permissionDenied: denied.size, backendRoundTrips: null },
    modelProxyRequests: groupIdentified(projected.filter((event) => event.name === 'model.proxy.started'), 'modelRequestId').identified.size,
    compactionCompletions: projected.filter((event) => event.name === 'context.compaction.completed').length,
    targetedParameterRecoveryRequestedEvents: projected.filter((event) => event.name === 'tool.input.recovery_requested').length,
    reworkCount: null,
    duplicateMetadataEvents: duplicateEvents,
    retainedMetadataEvents: projected.length,
    observedFrom: projected[0]?.at ?? null,
    observedThrough: projected.at(-1)?.at ?? null,
    requestCountsAreObservedMetadata: true,
    wallTimeMs: null,
    boundaries: [
      'Only registered native traces and their matching session contribute. Metadata retention does not prove full history.',
      'Model counts deduplicate traceId + modelRequestId; failed requests are terminal and are not open. Missing IDs and starts remain explicit.',
      'Only model.turn.completed supplies usage. Each raw field has its own coverage; missing fields, failed/open requests and compaction usage are never estimated.',
      'Engine cumulative usage and proxy request counts are separate and must not be added to completed-model usage or request counts.',
      'Tool execution.started marks an execution attempt before availability, permission and backoff checks. terminal executed=true means entering the tool layer, not a confirmed backend round trip.',
      'Requested tools use completed-turn reports when present. Missing turn reports, schema rejections and checkpoint-skipped calls prevent a complete count.',
      'Permission, model, tool and maintenance intervals can overlap; no synthetic wall-time total or full-task savings claim is calculated.',
      'Rework and human/Codex interventions require independent annotations; repeated tool names do not establish retries or work.',
    ],
  };
}

export async function validateManifest(manifestPath) {
  const absolute = await realpath(manifestPath);
  assert.equal(path.basename(absolute), 'run-manifest.json', 'Use the actual run manifest');
  const manifest = JSON.parse((await readFile(absolute, 'utf8')).replace(/^\uFEFF/, ''));
  assert.equal(manifest.kind, 'local_acceptance_manifest', 'A template is not a run');
  assert.match(manifest.runId ?? '', /^[A-Za-z0-9][A-Za-z0-9_-]{0,127}$/, 'Invalid runId');
  const repositoryRoot = await realpath(fileURLToPath(new URL('../../../../', import.meta.url)));
  assert.ok(path.isAbsolute(manifest.referencePolicy?.actualRepositoryRoot ?? ''), 'Repository root must be absolute');
  assert.ok(path.isAbsolute(manifest.referencePolicy?.actualRunDirectory ?? ''), 'Run directory must be absolute');
  const registeredRepo = await realpath(manifest.referencePolicy.actualRepositoryRoot);
  const runDirectory = await realpath(manifest.referencePolicy.actualRunDirectory);
  assert.ok(samePath(repositoryRoot, registeredRepo), 'Manifest refers to another repository');
  assert.ok(samePath(runDirectory, path.dirname(absolute)), 'Manifest run directory differs from its location');
  assert.ok(samePath(runDirectory, path.join(repositoryRoot, 'document/shenbi/process/check-1003/runs', manifest.runId)),
    'runId must match its directory under check-1003/runs');
  assert.ok(Array.isArray(manifest.model?.traceIds), 'traceIds must be explicit');
  const traceIds = manifest.model.traceIds;
  assert.equal(new Set(traceIds).size, traceIds.length, 'Duplicate registered traceIds');
  for (const traceId of traceIds) assert.match(traceId, /^trace_[A-Za-z0-9_-]+$/, 'Invalid native traceId');
  const sessionId = manifest.model.agentSessionId;
  if (traceIds.length) assert.match(sessionId ?? '', /^session_[A-Za-z0-9_-]+$/, 'Registered traces need a native sessionId');
  const root = manifest.evidenceStorage?.persistentEvidenceRoot;
  assert.ok(!traceIds.length || path.isAbsolute(root ?? ''), 'Registered traces need an absolute persistentEvidenceRoot');
  if (root) {
    assert.ok(path.isAbsolute(root), 'persistentEvidenceRoot must be absolute');
    assert.ok(!root.split(/[\\/]/).some((segment) => ['target', 'node_modules', '.git'].includes(segment.toLowerCase())),
      'Evidence cannot be under a build-clean, dependency or Git directory');
  }
  return { manifest, manifestPath: absolute, runDirectory,
    binding: { sessionId, traceIds, persistentEvidenceRoot: root ?? null } };
}

async function readRegisteredMetadata(binding) {
  const paths = new Map(binding.traceIds.map((traceId) => [`${traceId}.jsonl`, []]));
  const events = [];
  const sources = [];
  const issues = [];
  if (binding.traceIds.length) {
    const evidenceRoot = await realpath(binding.persistentEvidenceRoot);
    async function walk(directory) {
      for (const entry of await readdir(directory, { withFileTypes: true })) {
        if (entry.isSymbolicLink()) continue;
        const entryPath = path.join(directory, entry.name);
        if (entry.isDirectory()) await walk(entryPath);
        else if (entry.isFile() && paths.has(entry.name)) paths.get(entry.name).push(entryPath);
      }
    }
    await walk(evidenceRoot);
    for (const [filename, shardPaths] of paths) {
      for (const sourcePath of shardPaths.sort()) {
        const text = await readFile(sourcePath, 'utf8');
        const lines = text.split('\n');
        if (lines.at(-1)?.trim()) { lines.pop(); issues.push({ type: 'incomplete_trailing_record', metadataRef: sourcePath }); }
        let rows = 0;
        for (const line of lines) {
          if (!line.trim()) continue;
          const event = JSON.parse(line);
          assert.equal(event.context?.traceId, filename.slice(0, -6), 'Native event traceId differs from filename');
          assert.equal(event.context?.sessionId, binding.sessionId, 'Native event sessionId differs from manifest');
          events.push(event); rows++;
        }
        sources.push({ metadataRef: sourcePath, sha256: sha256(text), rows });
        if (!rows) issues.push({ type: 'empty_trace_metadata', metadataRef: sourcePath });
      }
    }
  }
  return { events, sources, issues,
    missingTraceIds: [...paths].filter(([, shardPaths]) => !shardPaths.length).map(([filename]) => filename.slice(0, -6)) };
}

export async function summarizeRunCost(manifestPath) {
  const validated = await validateManifest(manifestPath);
  const { events, sources, issues, missingTraceIds } = await readRegisteredMetadata(validated.binding);
  const summary = {
    schemaVersion: 1,
    kind: 'local_acceptance_cost_summary',
    runId: validated.manifest.runId,
    caseId: validated.manifest.caseId,
    collectedAt: new Date().toISOString(),
    sessionId: validated.binding.sessionId ?? null,
    traceIds: validated.binding.traceIds,
    persistentEvidenceRoot: validated.binding.persistentEvidenceRoot,
    manifestSha256: sha256(await readFile(validated.manifestPath)),
    sources,
    missingTraceIds,
    issues,
    ...summarizeMetadataEvents(events, validated.binding),
  };
  if (missingTraceIds.length || issues.length) {
    // Preserve observed subtotals without turning absent or partially written shards into zero use.
    summary.completeCompletedUsage = Object.fromEntries(Object.keys(summary.completeCompletedUsage).map((field) => [field, null]));
    summary.usageFieldCoverage.forEach((field) => { field.completeTotal = null; });
    summary.requestedToolCalls = null;
    for (const field of ['startedModelRequests', 'completedModelRequests', 'failedModelRequests', 'unterminatedModelRequests']) {
      summary[`observed${field[0].toUpperCase()}${field.slice(1)}`] = summary[field];
      summary[field] = null;
    }
  }
  const outputPath = path.join(validated.runDirectory, 'cost-summary.json');
  const tempPath = `${outputPath}.${randomUUID()}.tmp`;
  await writeFile(tempPath, `${JSON.stringify(summary, null, 2)}\n`, { flag: 'wx' });
  await rename(tempPath, outputPath);
  return { outputPath, summary };
}

if (process.argv[1] && samePath(path.resolve(process.argv[1]), fileURLToPath(import.meta.url))) {
  assert.equal(process.argv.length, 3, 'Usage: node summarize-cost.mjs <run-manifest.json>');
  const { outputPath, summary } = await summarizeRunCost(process.argv[2]);
  console.log(JSON.stringify({ runId: summary.runId, outputPath, traceCount: summary.traceIds.length,
    startedModelRequests: summary.startedModelRequests, completedModelRequests: summary.completedModelRequests,
    failedModelRequests: summary.failedModelRequests, unterminatedModelRequests: summary.unterminatedModelRequests,
    missingTraceCount: summary.missingTraceIds.length }));
}
