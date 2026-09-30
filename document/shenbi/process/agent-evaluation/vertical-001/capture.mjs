import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { basename } from 'node:path';

const [tracePath, outputPath, ...continuationPaths] = process.argv.slice(2);
const tracePaths = [tracePath, ...continuationPaths];
for (const path of tracePaths) {
  assert.ok(/(?:^|[\\/])trace_[^\\/]+\.jsonl$/.test(path ?? '') && !/detail/i.test(path), 'Explicit metadata Trace path required');
  assert.equal(basename(path), basename(tracePath), 'Date shards must belong to the same Trace');
}
assert.ok(outputPath, 'Output path required');
assert.equal(new Set(tracePaths).size, tracePaths.length, 'Do not repeat a metadata shard');
const rows = (await Promise.all(tracePaths.map(path => readFile(path, 'utf8'))))
  .flatMap(text => text.trim().split(/\r?\n/).map(JSON.parse))
  .sort((a, b) => Date.parse(a.timestamp) - Date.parse(b.timestamp));
const completed = rows.filter(r => r.name === 'model.turn.completed');
const completedRequests = new Set(completed.map(r => r.context?.modelRequestId));
const openTurns = rows.filter(r => r.name === 'model.turn.started' && !completedRequests.has(r.context?.modelRequestId));
const start = rows.find(r => r.name === 'model.proxy.started');
const end = rows.findLast(r => /^agent\.run\.(completed|failed)$/.test(r.name));
const events = names => rows.filter(r => names.includes(r.name));
const safeContext = ({ timestamp, data }) => ({ timestamp, inputTokensEstimate: data?.inputTokensEstimate, sourceBreakdown: data?.sourceBreakdown, breakdown: data?.breakdown, toolResultBreakdown: safeToolResultBreakdown(data?.toolResultBreakdown) });
function safeToolResultBreakdown(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const count = x => Number.isSafeInteger(x) && x >= 0 ? x : null;
  const hash = x => typeof x === 'string' && /^[0-9a-f]{16}$/.test(x) ? x : null;
  const largestResults = Object.fromEntries(Object.entries(value.largestResults ?? {}).slice(0, 12).map(([key, entry], index) => {
    const item = entry && typeof entry === 'object' ? entry : {};
    return [`rank_${index + 1}`, { toolName: typeof item.toolName === 'string' && /^[A-Za-z0-9_.:-]{1,128}$/.test(item.toolName) ? item.toolName : null,
      toolCallIdHash: hash(item.toolCallIdHash), inputHash: hash(item.inputHash), inputChars: count(item.inputChars), inputBytes: count(item.inputBytes),
      inputHashBudgetExceeded: item.inputHashBudgetExceeded === true, projectedChars: count(item.projectedChars), projectedBytes: count(item.projectedBytes), tokensEstimate: count(item.tokensEstimate) }];
  }));
  return Object.fromEntries(['resultCount','projectedChars','projectedBytes','omittedResultCount','omittedTokensEstimate','unattributedTokensEstimate'].map(key => [key,count(value[key])]).concat([['largestResults',largestResults]]));
}
const report = {
  caseId: 'VERTICAL-001', capturedAt: new Date().toISOString(),
  metadataShards: tracePaths.map(path => path.replaceAll('\\', '/').split('/').slice(-2).join('/')),
  fixedTaskPromptSha256: createHash('sha256').update((await readFile(new URL('./prompt.md', import.meta.url), 'utf8')).trim()).digest('hex'),
  runPromptSha256: null,
  traceId: start?.context?.traceId, sessionId: start?.context?.sessionId,
  runId: start?.context?.runId, provider: start?.data?.provider, model: start?.data?.model,
  observedClientBuildId: start?.context?.clientBuildId, toolRegistryFingerprint: start?.context?.toolRegistryFingerprint,
  hostInstanceId: start?.context?.hostInstanceId, startedAt: start?.timestamp, endedAt: end?.timestamp ?? null,
  endEvent: end?.name ?? null, stopReason: end?.data?.stopReason ?? null, completedModelTurns: completed.length,
  completedUsage: Object.fromEntries(['input_tokens', 'output_tokens', 'cache_read_input_tokens'].map(key => [key,
    completed.length && completed.every(r => typeof r.data?.usage?.[key] === 'number')
      ? completed.reduce((n,r) => n + r.data.usage[key], 0) : null,
  ])),
  incompleteTurns: openTurns.map(r => ({ at: r.timestamp, modelRequestId: r.context?.modelRequestId, usage: null })),
  transportFailures: events(['model.request.failed']).map(r => ({ at:r.timestamp, modelRequestId:r.context?.modelRequestId, transportEnd:r.data?.diagnostics?.transportEnd, protocolOutcome:r.data?.diagnostics?.protocolOutcome, sawProtocolTerminal:r.data?.diagnostics?.sawProtocolTerminal })),
  engineUsage: end?.data?.usage ?? null,
  permissions: events(['permission.requested']).map(request => {
    const resolved = rows.find(r => r.name === 'permission.resolved' && r.data?.requestId === request.data?.requestId && r.context?.toolUseId === request.context?.toolUseId);
    return { requestedAt:request.timestamp, resolvedAt:resolved?.timestamp??null, requestId:request.data?.requestId, toolUseId:request.context?.toolUseId, tool:request.data?.toolName, choice:resolved?.data?.behavior??null, waitMs:resolved ? Date.parse(resolved.timestamp)-Date.parse(request.timestamp) : null };
  }),
  tools: events(['tool.execution.completed','tool.execution.failed']).map(r => ({ at:r.timestamp, tool:r.data?.toolName, durationMs:r.durationMs??null, isError:r.data?.isError??null, executed:r.data?.executed??null, parametersEvidence:null })),
  contexts: events(['context.analyzed']).map(safeContext),
  checkpointAt: rows.findLast(r=>r.name==='session.checkpoint.persisted')?.timestamp ?? null,
  quality: null,
  boundaries: ['Completed-model usage only; engine cumulative usage and cache separate, not an invoice.', 'Fixed task prompt hash is the original source requirement, not the current continuation prompt. Current prompt hash is unobserved and stays null.', 'Tool names alone do not establish identical parameters.', 'Missing/incomplete usage and unobserved quality stay null.', 'Permission intervals are raw correlated waits; they can overlap tool durations and must not be added to them.', 'Client build ID and source commit do not prove every loaded module; require behavior evidence.'],
};
await writeFile(outputPath, JSON.stringify(report,null,2)+'\n');
console.log(JSON.stringify({traceId:report.traceId,endEvent:report.endEvent,completedModelTurns:report.completedModelTurns,completedUsage:report.completedUsage,toolCount:report.tools.length,checkpointAt:report.checkpointAt,lastContext:report.contexts.at(-1)},null,2));
