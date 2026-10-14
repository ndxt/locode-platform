import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';

// Read-only trace collector. Business identity is supplied by config, never built into the engine.
const configPath = process.argv[2];
if (!configPath) throw new Error('Usage: node collect.mjs <config.json>');
const readJson = (file, fallback) =>
  fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, '')) : fallback;
const config = readJson(configPath);
if (!config?.sessionId || !config.traceRoot || !config.outputRoot)
  throw new Error('Invalid config');
const out = path.resolve(config.outputRoot);
fs.mkdirSync(out, { recursive: true });
const sha = (value) => crypto.createHash('sha256').update(value).digest('hex');
const atomic = (file, value) => {
  const tmp = `${file}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(value, null, 2) + '\n');
  fs.renameSync(tmp, file);
};
const walk = (dir) =>
  fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const file = path.join(dir, entry.name);
    return entry.isDirectory() ? walk(file) : [file];
  });
const journalPath = path.join(out, 'events.jsonl');
const existing = fs.existsSync(journalPath)
  ? fs.readFileSync(journalPath, 'utf8').trim().split('\n').filter(Boolean).map(JSON.parse)
  : [];
const seen = new Set(existing.map((event) => event.eventId));
const cursorPath = path.join(out, 'cursors.json');
const cursors = readJson(cursorPath, {});
const collectedAt = new Date().toISOString();
const added = [];
const issues = [];
const numeric = (object) =>
  Object.fromEntries(
    Object.entries(object ?? {}).filter(([, v]) => typeof v === 'number' && Number.isFinite(v)),
  );
const scalarKeys = [
  'toolName',
  'isError',
  'model',
  'provider',
  'turn',
  'stopReason',
  'messageCount',
  'toolCount',
  'toolCallCount',
  'requestId',
  'behavior',
  'status',
  'attempt',
  'queueWaitMs',
  'additionalTurns',
  'completedTurns',
  'unlimited',
  'firstEventLatencyMs',
  'firstTokenLatencyMs',
  'transportEnd',
  'protocolOutcome',
  'bytesReceived',
  'subagentsEnabled',
  'delegateToolAvailable',
  'inputTokensEstimate',
  'maxInputTokens',
];
const wanted =
  /^(agent\.(run|turn|turn_limit)\.|model\.(turn\.|proxy\.(started|completed|aborted)$|scheduler\.(admitted|queued)$|upstream\.attempt\.(started|completed)$)|tool\.execution\.|permission\.|context\.(analyzed|compaction\.completed)$|session\.checkpoint\.persisted$|locode\.run\.started$|request_(aborted|failed)$)/;

for (const file of walk(config.traceRoot)
  .filter((f) => /trace_[^/\\]+\.jsonl$/.test(f) && !f.endsWith('.detail.jsonl'))
  .sort()) {
  const rel = path.relative(config.traceRoot, file).replaceAll('\\', '/');
  const size = fs.statSync(file).size;
  const previous = cursors[rel] ?? { offset: 0 };
  const offset = size >= previous.offset ? previous.offset : 0;
  if (size === offset) continue;
  if (offset < previous.offset) issues.push({ source: rel, type: 'trace_truncated_rescan' });
  const fd = fs.openSync(file, 'r');
  const buffer = Buffer.alloc(size - offset);
  let bytesRead;
  try {
    bytesRead = fs.readSync(fd, buffer, 0, buffer.length, offset);
  } finally {
    fs.closeSync(fd);
  }
  const end = buffer.subarray(0, bytesRead).lastIndexOf(10) + 1;
  if (!end) continue; // Leave an incomplete trailing record for the next cycle.
  let consumed = 0;
  for (const line of buffer.subarray(0, end).toString('utf8').split('\n').slice(0, -1)) {
    const atOffset = offset + consumed;
    consumed += Buffer.byteLength(line + '\n');
    if (!line.trim()) continue;
    let raw;
    try {
      raw = JSON.parse(line);
    } catch {
      issues.push({ source: rel, offset: atOffset, type: 'invalid_json_record' });
      continue;
    }
    if (raw.context?.sessionId !== config.sessionId || !wanted.test(raw.name)) continue;
    const eventId = sha(`${rel}:${atOffset}:${sha(line)}`);
    if (seen.has(eventId)) continue;
    const data = {};
    for (const key of scalarKeys) {
      const v = raw.data?.[key];
      if (['number', 'boolean', 'string'].includes(typeof v)) data[key] = v;
    }
    if (raw.data?.usage) data.usage = numeric(raw.data.usage);
    if (raw.name === 'context.compaction.completed') data.compaction = numeric(raw.data?.metadata);
    const event = {
      schemaVersion: 1,
      eventId,
      collectedAt,
      at: raw.timestamp,
      name: raw.name,
      source: {
        file: rel,
        offset: atOffset,
        sequence: raw.sourceSequence ?? null,
        logger: raw.source,
      },
      traceId: raw.context.traceId,
      runId: raw.context.runId ?? null,
      sessionId: config.sessionId,
      modelRequestId: raw.context.modelRequestId ?? null,
      toolUseId: raw.context.toolUseId ?? null,
      clientBuildId: raw.context.clientBuildId ?? null,
      toolRegistryFingerprint: raw.context.toolRegistryFingerprint ?? null,
      data,
    };
    seen.add(eventId);
    added.push(event);
  }
  cursors[rel] = { offset: offset + end, capturedAt: collectedAt };
}
// Journal first: if interrupted before cursor save, event IDs make the next scan idempotent.
if (added.length) fs.appendFileSync(journalPath, added.map(JSON.stringify).join('\n') + '\n');
atomic(cursorPath, cursors);
const all = [...existing, ...added].sort((a, b) => a.at.localeCompare(b.at));
const latest = (events, name) => events.filter((e) => e.name === name).at(-1);
const ms = (a, b) => Math.max(0, Date.parse(b) - Date.parse(a));
const distribution = (values) => {
  const n = values.filter(Number.isFinite).sort((a, b) => a - b);
  return {
    count: n.length,
    medianMs: n.length ? n[Math.ceil(n.length / 2) - 1] : null,
    p95Ms: n.length ? n[Math.ceil(n.length * 0.95) - 1] : null,
  };
};
const annotations = readJson(path.join(out, 'annotations.json'), {
  interruptions: [],
  findings: [],
});
const runs = [...new Set(all.map((e) => e.traceId))].map((traceId) => {
  const events = all.filter((e) => e.traceId === traceId);
  const started = events.find((e) => e.name === 'agent.run.started');
  const ended = events.filter((e) => /^agent\.run\.(failed|completed)$/.test(e.name)).at(-1);
  const tools = {};
  const starts = new Map();
  for (const e of events.filter((e) => e.name.startsWith('tool.execution.'))) {
    const t = (tools[e.data.toolName] ??= { starts: 0, succeeded: 0, failed: 0, durationsMs: [] });
    if (e.name.endsWith('.started')) {
      t.starts++;
      if (e.toolUseId) starts.set(e.toolUseId, e.at);
    } else {
      if (e.data.isError === true || e.name.endsWith('.failed')) t.failed++;
      else t.succeeded++;
      if (e.toolUseId && starts.has(e.toolUseId))
        t.durationsMs.push(ms(starts.get(e.toolUseId), e.at));
    }
  }
  for (const t of Object.values(tools)) {
    t.duration = distribution(t.durationsMs);
    delete t.durationsMs;
  }
  const permissions = new Map();
  const permissionLatencies = [];
  for (const e of events.filter((e) => e.name.startsWith('permission.'))) {
    if (e.name === 'permission.requested') permissions.set(e.data.requestId, e.at);
    if (e.name === 'permission.resolved' && permissions.has(e.data.requestId)) {
      permissionLatencies.push(ms(permissions.get(e.data.requestId), e.at));
      permissions.delete(e.data.requestId);
    }
  }
  const modelCalls = events.filter((e) => e.name === 'model.turn.completed');
  const usage = {};
  for (const e of modelCalls)
    for (const [key, value] of Object.entries(e.data.usage ?? {}))
      usage[key] = (usage[key] ?? 0) + value;
  const compactions = events
    .filter((e) => e.name === 'context.compaction.completed')
    .map((e) => ({
      eventId: e.eventId,
      at: e.at,
      ...e.data.compaction,
      toolExecutionObservedAfter: events.some(
        (after) => after.at > e.at && after.name === 'tool.execution.started',
      ),
      retainedReferenceIntegrityVerified: null,
    }));
  const interruption = annotations.interruptions.find((entry) => entry.traceId === traceId) ?? null;
  return {
    traceId,
    runId: events.find((e) => e.runId)?.runId ?? null,
    model: started?.data.model ?? events.find((e) => e.data.model)?.data.model ?? null,
    observedFrom: events[0].at,
    observedThrough: events.at(-1).at,
    runStartedAt: started?.at ?? null,
    terminalAt: ended?.at ?? null,
    runWallMs: started && ended ? ms(started.at, ended.at) : null,
    terminalReason: ended?.data.stopReason ?? null,
    interruption,
    turnsStarted: events.filter((e) => e.name === 'agent.turn.started').length,
    highestTurn: Math.max(
      0,
      ...events.filter((e) => e.name === 'agent.turn.started').map((e) => e.data.turn ?? 0),
    ),
    tools,
    modelCallsWithUsage: modelCalls.filter((e) => e.data.usage).length,
    observedModelUsage: Object.keys(usage).length ? usage : null,
    latestEngineCumulativeUsage:
      events
        .filter((e) => /^agent\.(run|turn)\.(failed|completed)$/.test(e.name) && e.data.usage)
        .at(-1)?.data.usage ?? null,
    firstTokenLatency: distribution(
      events
        .filter((e) => e.name === 'model.proxy.completed')
        .map((e) => e.data.firstTokenLatencyMs),
    ),
    permissionResolutionLatency: distribution(permissionLatencies),
    unresolvedPermissionRequests: permissions.size,
    compactions,
    lastCheckpointAt: latest(events, 'session.checkpoint.persisted')?.at ?? null,
    toolArgumentIdentityAvailable: false,
    actualProductiveTimeMs: null,
    cost: null,
  };
});
const summary = {
  schemaVersion: 1,
  collectedAt,
  sessionId: config.sessionId,
  newEvents: added.length,
  totalEvents: all.length,
  traces: runs.length,
  issues,
  runs,
  caveats: [
    'Counts cover retained metadata events, not guaranteed full history.',
    'Tool success is transport/tool outcome, not validation or semantic acceptance.',
    'Usage sums only model.turn.completed; engine cumulative usage is separate, never added again. Failed calls and compaction-model usage may be missing; no billing total inferred.',
    'Tool wall duration can include approvals; permission latency can include automatic grants. Neither equals human labor or productive time.',
    'Missing data is null. Repeated tool names do not prove identical-input retries.',
    'Manual interruptions require explicit annotations; client_abort alone does not establish cause.',
  ],
};
atomic(path.join(out, 'summary.json'), summary);

// Fingerprints describe current source on disk, not proof it was loaded by an earlier run.
let sourceVersion = null;
if (config.repoRoot && config.versionRoots?.length) {
  const git = (args) =>
    execFileSync('git', ['-C', config.repoRoot, ...args], {
      encoding: 'utf8',
      maxBuffer: 16 * 1024 * 1024,
    });
  const files = [
    ...new Set(
      git([
        'ls-files',
        '-z',
        '--cached',
        '--others',
        '--exclude-standard',
        '--',
        ...config.versionRoots,
      ])
        .split('\0')
        .filter(Boolean),
    ),
  ].sort();
  const entries = files.map((file) => ({
    file,
    sha256: fs.existsSync(path.join(config.repoRoot, file))
      ? sha(fs.readFileSync(path.join(config.repoRoot, file)))
      : null,
  }));
  sourceVersion = {
    head: git(['rev-parse', 'HEAD']).trim(),
    sourceFingerprint: sha(JSON.stringify(entries)),
    fileCount: entries.length,
    observedAt: collectedAt,
    runtimeLoadedAt: null,
  };
  const versionFile = path.join(out, `source-${sourceVersion.sourceFingerprint}.json`);
  if (!fs.existsSync(versionFile)) atomic(versionFile, { ...sourceVersion, files: entries });
}
const monitor = config.monitorState ? readJson(config.monitorState, null) : null;
const snapshot = {
  schemaVersion: 1,
  collectedAt,
  sessionId: config.sessionId,
  sourceVersion,
  collectorSha256: sha(fs.readFileSync(new URL(import.meta.url))),
  eventsAdded: added.length,
  statusEvidenceObservedAt: monitor?.agent?.lastCheckedAt ?? null,
  progressEvidence: monitor?.agent?.apiProgress ?? null,
  planEvidence: monitor?.agent?.planCheckpoint ?? null,
  runtimeConfigEvidence: monitor?.agent?.runtimeConfigEvidence ?? null,
  currentTraceIdReported: monitor?.agent?.traceId ?? null,
  issues,
};
fs.appendFileSync(path.join(out, 'snapshots.jsonl'), JSON.stringify(snapshot) + '\n');
console.log(
  JSON.stringify({
    collectedAt,
    newEvents: added.length,
    totalEvents: all.length,
    traces: runs.length,
    issues: issues.length,
    outputRoot: out,
  }),
);
