import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { isDeepStrictEqual } from 'node:util';
import type { WorkspaceTextFile } from '../../packages/core/src/index.js';
import type { LocodeGatewayRunResult } from '../../packages/locode-mcp/src/types.js';
import type { summarizeRequestUsage } from './api-concurrency.mjs';

const { validateDocument } = createRequire(import.meta.url)(
  '../../../../packages/schema/validation/index.ts',
) as typeof import('../../../../packages/schema/validation/index.js');

export const firstBatch = JSON.parse(
  await readFile(new URL('./first-batch-cases.json', import.meta.url), 'utf8'),
) as {
  version: number;
  scope: string[];
  engines: string[];
  modes: string[];
  cases: Array<{
    id: string;
    title: string;
    requirements: string[];
    roles: string[];
    prompt: string;
    acceptance: string[];
    negative: string[];
    fixtures: string[];
    nativeTests: string[];
  }>;
};

export function firstBatchPrompt(caseId: string, runPrefix: string) {
  assert.match(runPrefix, /^[A-Za-z0-9_-]{1,48}$/, 'Use an isolated, bounded run prefix.');
  const task = firstBatch.cases.find((item) => item.id === caseId);
  assert.ok(task, `Unknown frozen case: ${caseId}`);
  return task.prompt.replaceAll('{{runPrefix}}', runPrefix);
}

type ProblemPage = {
  file: { id: string; path: string; type: string };
  status: string;
  source: string;
  reportVersion: string;
  issues: unknown[];
  total: number;
  offset: number;
  hasMore: boolean;
  nextOffset?: number;
  complete: boolean;
};

/** A final page alone, working content and an empty incomplete page prove different things. */
export function assessProblemPages(pages: ProblemPage[]) {
  const first = pages[0];
  if (!first) return { status: 'not-run', complete: false, zeroProblems: null };
  let offset = 0;
  let valid =
    Boolean(first.file.id && first.file.path && first.reportVersion) &&
    ['saved', 'working'].includes(first.source);
  for (const [index, page] of pages.entries()) {
    valid &&=
      isDeepStrictEqual(page.file, first.file) &&
      page.reportVersion === first.reportVersion &&
      page.source === first.source &&
      page.status === 'ready' &&
      Number.isSafeInteger(page.total) &&
      page.total >= 0 &&
      page.total === first.total &&
      page.offset === offset &&
      Array.isArray(page.issues);
    if (!valid) break;
    offset += page.issues.length;
    const more = offset < first.total;
    valid &&= offset <= first.total && page.hasMore === more && page.complete === !more;
    if (more)
      valid &&= page.issues.length > 0 && page.nextOffset === offset && index < pages.length - 1;
    else valid &&= index === pages.length - 1 && page.nextOffset === undefined;
  }
  const complete = valid && offset === first.total;
  return {
    status: complete ? 'passed' : 'failed',
    complete,
    source: first.source,
    zeroProblems: complete ? offset === 0 : null,
    businessVerified: false,
  };
}

export type SavedArtifactEvidence = {
  fileId: string;
  kind: 'api' | 'flow' | 'page' | 'mobile';
  generated: unknown;
  /** Raw mcp__locode_artifact__commit result, not an assistant's completion text. */
  commit?: { status?: string; committed: Array<{ fileId: string; fileType: string }> };
  /** Opaque version returned by the actual workspace write that produced generated. */
  generatedVersion?: string;
  /** Raw workspace tool metadata; timestamps and call IDs are copied from actual trace evidence. */
  autosave?: {
    version?: string;
    persistence: NonNullable<WorkspaceTextFile['persistence']>;
    toolUseId: string;
    completedAt: number;
  };
  /** Content from a separate native read after saving, never an echoed workspace copy. */
  readback: {
    fileId: string;
    content: unknown;
    nativeRead?: {
      toolName: 'mcp__locode_file__read';
      toolUseId: string;
      /** Same trace clock as autosave.completedAt, including historical actual save evidence. */
      startedAt: number;
    };
  };
};

export function assessSavedArtifact(evidence: SavedArtifactEvidence) {
  const issues = validateDocument({ kind: evidence.kind, content: evidence.readback.content });
  const persistedShape = !issues.some((issue) => issue.level === 'error');
  const committed =
    evidence.commit?.status === 'completed' &&
    evidence.commit.committed.some(
      (item) => item.fileId === evidence.fileId && item.fileType === evidence.kind,
    );
  const { autosave } = evidence;
  const { nativeRead } = evidence.readback;
  // The host nativeSaved fact already checks clean sync, matching localRevision and native receipts.
  // Version equality binds that fact to this generated body; the independent read must start later.
  const autosaved = Boolean(
    autosave?.persistence.nativeSaved === true &&
    autosave.persistence.remoteId === evidence.fileId &&
    evidence.generatedVersion &&
    autosave.version === evidence.generatedVersion &&
    autosave.toolUseId &&
    nativeRead?.toolName === 'mcp__locode_file__read' &&
    nativeRead.toolUseId &&
    nativeRead.toolUseId !== autosave.toolUseId &&
    Number.isFinite(autosave.completedAt) &&
    Number.isFinite(nativeRead.startedAt) &&
    nativeRead.startedAt > autosave.completedAt,
  );
  const saved = committed || autosaved;
  const readbackMatches =
    evidence.readback.fileId === evidence.fileId &&
    isDeepStrictEqual(evidence.generated, evidence.readback.content);
  return {
    status: persistedShape && saved && readbackMatches ? 'passed' : 'failed',
    persistedShape,
    saved,
    readbackMatches,
    issues,
    businessVerified: false,
  };
}

/** Expected values come from the frozen business input; never evaluate generated script text. */
export function assessNativeRun(
  actual: LocodeGatewayRunResult,
  expected: { fileId: string; data: unknown; outcome: 'success' | 'failure' },
) {
  const success =
    actual.executionAttempted === true &&
    actual.status !== null &&
    actual.status >= 200 &&
    actual.status < 300 &&
    (actual.businessCode === undefined || actual.businessCode === 0) &&
    actual.error === undefined &&
    actual.failureKind === undefined;
  const explicitBusinessFailure =
    actual.executionAttempted === true &&
    actual.status !== null &&
    ((actual.businessCode !== undefined && actual.businessCode !== 0) ||
      actual.failureKind === 'business');
  const matches =
    actual.fileId === expected.fileId &&
    isDeepStrictEqual(actual.data, expected.data) &&
    (expected.outcome === 'success' ? success : explicitBusinessFailure);
  return { status: matches ? 'passed' : 'failed', success, explicitBusinessFailure };
}

/** Do not interpret default REMOTE DdeMysqlIntegrationTestBase settings as a local test. */
export function assertIsolatedLocalMysql(url: string, user: string, password: string) {
  const parsed = /^jdbc:mysql:\/\/([^/:?]+):(\d+)\/([^?]+)(?:\?.*)?$/.exec(url);
  assert.ok(parsed, 'An explicit MySQL JDBC URL with host, port and schema is required.');
  assert.ok(['127.0.0.1', 'localhost'].includes(parsed[1]), 'Only loopback is permitted.');
  assert.ok(Number(parsed[2]) >= 1 && Number(parsed[2]) <= 65535, 'Invalid local MySQL port.');
  assert.match(parsed[3], /^shenbi_r05_[A-Za-z0-9_]+$/, 'Use a fresh dedicated R05 schema.');
  assert.ok(user.trim() && password, 'Explicit local credentials are required.');
  return { host: parsed[1], port: Number(parsed[2]), schema: parsed[3] };
}

export type QualityEvidence = {
  caseId: string;
  engine: 'max' | 'mini';
  mode: 'parent' | 'three-role';
  runId: string;
  freeze: { source: string; skills: string; model: string; initialState: string; budget: string };
  /** Null means absent evidence, never a successful execution. */
  layers: Record<'structure' | 'mechanism' | 'native' | 'model', 'passed' | 'failed' | null>;
  business: Array<{
    id: string;
    status: 'passed' | 'failed' | 'not-run' | 'unknown';
    evidence: string[];
  }>;
  elapsedMs: number;
  requests: number;
  /** Actual provider field totals including both parent and children, no synthetic zeroes. */
  usage: Pick<
    ReturnType<typeof summarizeRequestUsage>,
    'complete' | 'sentRequests' | 'completeUsageRequests' | 'observedFieldSums'
  > | null;
};

/** This quality gate reads recorded evidence decisions; domain reviewers still verify provenance. */
export function assessQuality(evidence: QualityEvidence) {
  const task = firstBatch.cases.find((item) => item.id === evidence.caseId);
  assert.ok(task, 'A failed frozen case cannot be removed from the task set.');
  const missing = task.acceptance.filter((id) => {
    const matches = evidence.business.filter((item) => item.id === id);
    return (
      matches.length !== 1 ||
      matches[0].status !== 'passed' ||
      !matches[0].evidence.some((path) => typeof path === 'string' && path.trim())
    );
  });
  const layers = Object.fromEntries(
    (['structure', 'mechanism', 'native', 'model'] as const).map((layer) => [
      layer,
      evidence.layers[layer] ?? null,
    ]),
  );
  return {
    caseId: task.id,
    layers,
    missing,
    passed: Object.values(layers).every((status) => status === 'passed') && missing.length === 0,
  };
}

export function compareSameQuality(a: QualityEvidence, b: QualityEvidence) {
  const comparable =
    a.caseId === b.caseId &&
    a.engine === b.engine &&
    a.mode !== b.mode &&
    isDeepStrictEqual(a.freeze, b.freeze) &&
    Object.values(a.freeze).every((value) => typeof value === 'string' && value.length > 0) &&
    a.runId !== b.runId;
  const sameQuality = assessQuality(a).passed && assessQuality(b).passed;
  const eligible = comparable && sameQuality;
  const usageComparable =
    eligible &&
    a.usage !== null &&
    b.usage !== null &&
    a.usage.complete &&
    b.usage.complete &&
    a.usage.sentRequests === a.requests &&
    b.usage.sentRequests === b.requests &&
    a.usage.completeUsageRequests === a.requests &&
    b.usage.completeUsageRequests === b.requests &&
    Object.keys(a.usage.observedFieldSums).length > 0 &&
    isDeepStrictEqual(
      Object.keys(a.usage.observedFieldSums).sort(),
      Object.keys(b.usage.observedFieldSums).sort(),
    );
  return {
    eligible,
    reason: !comparable ? 'Frozen inputs differ.' : !sameQuality ? 'Quality is incomplete.' : null,
    elapsedDeltaMs: eligible ? b.elapsedMs - a.elapsedMs : null,
    requestsDelta: eligible ? b.requests - a.requests : null,
    usageDelta: usageComparable
      ? Object.fromEntries(
          Object.keys(a.usage!.observedFieldSums).map((key) => [
            key,
            b.usage!.observedFieldSums[key] - a.usage!.observedFieldSums[key],
          ]),
        )
      : null,
    monetaryCostDelta: null,
    statisticalClaim: null,
  };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [command, arg, prefix] = process.argv.slice(2);
  if (command === 'prompt') console.log(firstBatchPrompt(arg, prefix));
  else if (command === 'mysql-config')
    console.log(
      JSON.stringify(
        assertIsolatedLocalMysql(
          process.env.DDE_TEST_MYSQL_URL ?? '',
          process.env.DDE_TEST_MYSQL_USER ?? '',
          process.env.DDE_TEST_MYSQL_PASSWORD ?? '',
        ),
      ),
    );
  else if (command === 'assess') {
    const evidence = JSON.parse(await readFile(resolve(arg), 'utf8'));
    console.log(JSON.stringify(assessQuality(evidence), null, 2));
  } else
    throw new Error(
      'Usage: first-batch.mts prompt FB01 <prefix> | assess <evidence.json> | mysql-config',
    );
}
