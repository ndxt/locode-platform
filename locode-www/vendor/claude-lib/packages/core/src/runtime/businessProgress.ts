import type { BatchCheck, BatchItem, BatchProgress } from './batchProgress.js';
import type { BatchRequirement } from './batchRequirements.js';
import {
  requirementCoverage,
  requirementSourceReady,
  reconcileRequirementVersions,
} from './batchRequirements.js';
import { reconcileBatchDependencies } from './batchDependencies.js';
import { assertBatchScope } from './batchScope.js';
import { batchChecks } from './batchReferences.js';
import { canonical, validBatchReference } from './batchValues.js';

export interface BusinessProgressIdentity {
  applicationId: string;
  planDocId: string;
  generation: string;
  nodeRevision: string;
  contentRevision: string;
}

export type BusinessProgressLayer = 'saved' | 'structural' | 'criteria' | 'published' | 'runtime';
export type BusinessProgressEvidenceState =
  | 'unverified'
  | 'passed'
  | 'failed'
  | 'unavailable'
  | 'unknown'
  | 'stale';

/** Exact platform identities only; display paths and model/execution metadata are not identities. */
export interface BusinessProgressArtifactIdentity {
  applicationId?: string;
  fileId?: string;
  fileType?: string;
  docId?: string;
  moduleId?: string;
  resourceId?: string;
  tableId?: string;
  draftTableId?: string;
  metadataTableId?: string;
  tableName?: string;
  layer?: string;
  generation?: string;
  nodeRevision?: string;
  contentRevision?: string;
}

type BusinessVerification = Omit<NonNullable<BatchItem['verification']>, 'details' | 'identity'> & {
  identity?: BusinessProgressArtifactIdentity;
};

/** Supplied by a host that has read the publication receipt/test run, never by a completion claim. */
export interface BusinessProgressEvidence {
  target: string;
  layer: 'published' | 'runtime';
  source: 'platform-readback' | 'test-run';
  evidenceId: string;
  fingerprint: string;
  checkedAt: number;
  state: 'passed' | 'failed' | 'unavailable' | 'unknown';
  requirements?: Record<string, string>;
  dependencies?: Record<string, string>;
  /** Restored receipts are recorded history, never a fresh acceptance observation. */
  historical?: true;
}

export interface BusinessProgressTarget {
  path: string;
  /** Work status, never an assertion of publication or runtime acceptance. */
  status: BatchItem['status'];
  checks: BatchCheck[];
  checkRevisions?: Array<{
    at: number;
    reason: string;
    previous: BatchCheck;
    replacement: BatchCheck;
    verification?: BusinessVerification;
  }>;
  dependencies?: string[];
  dependencyWait?: string[];
  concern?: string;
  blocker?: string;
  identity?: BusinessProgressArtifactIdentity;
  verification?: BusinessVerification;
  historicalVerification?: BusinessVerification;
  layers: Record<BusinessProgressLayer, BusinessProgressEvidenceState>;
  evidence: BusinessProgressEvidence[];
}

/** Shared business view. Frozen artifact bodies, session history and executor state stay local. */
export interface BusinessProgress {
  version: 1;
  identity: BusinessProgressIdentity;
  activeScopeId: string;
  objective: string;
  scopes: BatchProgress['scopes'];
  requirements?: {
    source: string;
    knownIds: string[];
    rows: BatchRequirement[];
    sourceFingerprint?: string;
    sourceReady: boolean;
    error?: string;
  };
  targets: BusinessProgressTarget[];
}

export interface BusinessProgressProjectionOptions {
  identity: BusinessProgressIdentity;
  /** Fresh host observations; null explicitly means a failed/unavailable current read. */
  currentFingerprints?: Record<string, string | null>;
  evidence?: BusinessProgressEvidence[];
}

const identityKeys = [
  'applicationId',
  'fileId',
  'fileType',
  'docId',
  'moduleId',
  'resourceId',
  'tableId',
  'draftTableId',
  'metadataTableId',
  'tableName',
  'layer',
  'generation',
  'nodeRevision',
  'contentRevision',
] as const;
const layers: BusinessProgressLayer[] = ['saved', 'structural', 'criteria', 'published', 'runtime'];
const states = ['unverified', 'passed', 'failed', 'unavailable', 'unknown', 'stale'];

/** Projects a clone and reuses the existing requirement/dependency rules, without a second ledger reducer. */
export function projectBusinessProgress(
  batch: BatchProgress,
  options: BusinessProgressProjectionOptions,
): BusinessProgress {
  assertBatchScope(batch);
  assertIdentity(options.identity);
  const reconciled = structuredClone(batch);
  for (const item of reconciled.items) {
    if (options.currentFingerprints && Object.hasOwn(options.currentFingerprints, item.path)) {
      const current = options.currentFingerprints[item.path];
      if (current !== null) exactText(current);
      if (item.verification?.fingerprint !== current) invalidateObservedVerification(item);
    }
  }
  reconcileRequirementVersions(reconciled);
  if (!requirementSourceReady(reconciled)) {
    const mapped = new Set(
      reconciled.requirements?.rows.flatMap((row) => row.checks.map((check) => check.target)),
    );
    for (const item of reconciled.items)
      if (mapped.has(item.path)) invalidateObservedVerification(item);
  }
  reconcileBatchDependencies(reconciled);
  const evidence = options.evidence ?? reconciled.businessEvidence ?? [];
  for (const entry of evidence) {
    if (!reconciled.items.some((item) => item.path === entry.target))
      reject('evidence is outside the registered scope');
    assertEvidence(entry, entry.target);
  }
  const targets = reconciled.items.map((item): BusinessProgressTarget => {
    const original = batch.items.find((candidate) => candidate.path === item.path)!;
    const verification = projectVerification(item.verification);
    const historicalVerification = projectVerification(
      item.lastSuccessfulVerification ?? (!item.verification ? original.verification : undefined),
    );
    const identity = projectArtifactIdentity(
      item.verification?.identity ??
        original.verification?.identity ??
        item.lastSuccessfulVerification?.identity,
    );
    const observed = evidence
      .filter((entry) => entry.target === item.path)
      .map((entry) => structuredClone(entry));
    const checksPresent = batchChecks(reconciled, item).length > 0;
    const status =
      item.status === 'completed' &&
      (!verification?.fingerprint ||
        !verification.saved ||
        !verification.valid ||
        !verification.checksPassed ||
        verification.readback !== 'matched' ||
        verification.unavailable ||
        !checksPresent ||
        item.concern ||
        item.blocker)
        ? 'in_progress'
        : item.status;
    const target: BusinessProgressTarget = {
      path: item.path,
      status,
      checks: structuredClone(item.checks),
      ...(item.checkRevisions
        ? {
            checkRevisions: item.checkRevisions.map((revision) => ({
              at: revision.at,
              reason: revision.reason,
              previous: structuredClone(revision.previous),
              replacement: structuredClone(revision.replacement),
              ...(revision.verification
                ? { verification: projectVerification(revision.verification) }
                : {}),
            })),
          }
        : {}),
      ...(item.dependencies ? { dependencies: [...item.dependencies] } : {}),
      ...(item.dependencyWait ? { dependencyWait: [...item.dependencyWait] } : {}),
      ...(item.concern ? { concern: item.concern } : {}),
      ...(item.blocker ? { blocker: item.blocker } : {}),
      ...(identity ? { identity } : {}),
      ...(verification ? { verification } : {}),
      ...(historicalVerification ? { historicalVerification } : {}),
      layers: deriveLayers(verification, historicalVerification, observed, checksPresent),
      evidence: observed,
    };
    return target;
  });
  const progress: BusinessProgress = {
    version: 1,
    identity: { ...options.identity },
    activeScopeId: reconciled.id,
    objective: reconciled.objective,
    scopes: structuredClone(reconciled.scopes),
    ...(reconciled.requirements
      ? {
          requirements: {
            source: reconciled.requirements.source,
            knownIds: [...reconciled.requirements.knownIds],
            rows: structuredClone(reconciled.requirements.rows),
            ...(reconciled.requirements.sourceFingerprint
              ? { sourceFingerprint: reconciled.requirements.sourceFingerprint }
              : {}),
            ...(reconciled.requirements.error ? { error: reconciled.requirements.error } : {}),
            sourceReady: requirementSourceReady(reconciled),
          },
        }
      : {}),
    targets,
  };
  return validateBusinessProgress(progress);
}

/** Validates persisted input, including the original complete scope and denominator. */
export function validateBusinessProgress(value: unknown): BusinessProgress {
  const progress = object(value);
  allowed(progress, [
    'version',
    'identity',
    'activeScopeId',
    'objective',
    'scopes',
    'requirements',
    'targets',
  ]);
  if (progress.version !== 1) reject('unsupported business progress version');
  assertIdentity(progress.identity);
  exactText(progress.activeScopeId);
  nonEmptyText(progress.objective);
  if (!Array.isArray(progress.targets) || !Array.isArray(progress.scopes))
    reject('complete targets and scopes are required');
  for (const scope of progress.scopes) {
    const record = object(scope);
    allowed(record, ['id', 'objective', 'targets']);
  }
  for (const value of progress.targets) {
    const target = object(value);
    allowed(target, [
      'path',
      'status',
      'checks',
      'checkRevisions',
      'dependencies',
      'dependencyWait',
      'concern',
      'blocker',
      'identity',
      'verification',
      'historicalVerification',
      'layers',
      'evidence',
    ]);
    exactText(target.path);
    if (!Array.isArray(target.checks)) reject('acceptance checks are required');
    for (const check of target.checks) assertCheck(check);
    if (target.checkRevisions !== undefined) {
      if (!Array.isArray(target.checkRevisions))
        reject('predicate correction audit must be a list');
      for (const value of target.checkRevisions) {
        const revision = object(value);
        allowed(revision, ['at', 'reason', 'previous', 'replacement', 'verification']);
        if (
          typeof revision.at !== 'number' ||
          !Number.isSafeInteger(revision.at) ||
          revision.at < 0
        )
          reject('predicate correction requires an observed time');
        nonEmptyText(revision.reason);
        assertCheck(revision.previous);
        assertCheck(revision.replacement);
        if (revision.verification !== undefined) assertVerification(revision.verification);
      }
    }
    if (target.identity !== undefined) assertArtifactIdentity(target.identity);
    if (target.verification !== undefined) assertVerification(target.verification);
    if (target.historicalVerification !== undefined)
      assertVerification(target.historicalVerification);
    for (const key of ['concern', 'blocker'] as const)
      if (target[key] !== undefined) nonEmptyText(target[key]);
    if (!Array.isArray(target.evidence)) reject('evidence list is required');
    for (const entry of target.evidence) assertEvidence(entry, String(target.path));
    const observedLayers = object(target.layers);
    allowed(observedLayers, layers);
    if (layers.some((layer) => !states.includes(String(observedLayers[layer]))))
      reject('unknown evidence layer state');
  }
  if (progress.requirements !== undefined) {
    const requirements = object(progress.requirements);
    allowed(requirements, [
      'source',
      'knownIds',
      'rows',
      'sourceFingerprint',
      'sourceReady',
      'error',
    ]);
    if (typeof requirements.sourceReady !== 'boolean')
      reject('requirement source readiness is required');
    if (requirements.sourceFingerprint !== undefined) exactText(requirements.sourceFingerprint);
    if (requirements.error !== undefined) nonEmptyText(requirements.error);
    if (!Array.isArray(requirements.rows)) reject('requirement rows are required');
    for (const value of requirements.rows) {
      const row = object(value);
      allowed(row, ['id', 'criterion', 'checks', 'revision']);
      nonEmptyText(row.criterion);
      if (!Array.isArray(row.checks)) reject('requirement checks are required');
      for (const check of row.checks) assertCheck(check, true);
    }
  }
  const typed = value as BusinessProgress;
  const batch = toBatch(typed);
  assertBatchScope(batch);
  for (const item of batch.items) {
    const target = typed.targets.find((entry) => entry.path === item.path)!;
    for (const observedIdentity of [
      target.identity,
      target.verification?.identity,
      target.historicalVerification?.identity,
    ]) {
      if (
        observedIdentity?.applicationId !== undefined &&
        observedIdentity.applicationId !== typed.identity.applicationId
      )
        reject('artifact identity belongs to another application');
    }
    if (
      target.identity &&
      target.verification?.identity &&
      canonical(target.identity) !== canonical(target.verification.identity)
    )
      reject('artifact identity differs from its current verification');
    const derived = deriveLayers(
      target.verification,
      target.historicalVerification,
      target.evidence,
      batchChecks(batch, item).length > 0,
    );
    if (canonical(target.layers) !== canonical(derived))
      reject('layer state is not supported by its evidence');
    if (
      item.status === 'completed' &&
      (target.layers.saved !== 'passed' ||
        target.layers.structural !== 'passed' ||
        target.layers.criteria !== 'passed' ||
        item.concern ||
        item.blocker)
    )
      reject('completed work requires current readback and acceptance checks');
    for (const check of batchChecks(batch, item))
      if (check.equalsFrom && !item.dependencies?.includes(check.equalsFrom.target))
        reject('reference checks require registered dependencies');
    const waiting = item.dependencyWait ?? [];
    if (waiting.some((path) => !item.dependencies?.includes(path)))
      reject('dependency wait is outside registered dependencies');
  }
  if (typed.requirements && typed.requirements.sourceReady !== requirementSourceReady(batch))
    reject('requirement source readiness differs from observed evidence');
  const before = canonical(
    batch.items.map((item) => ({
      verification: item.verification,
      dependencyWait: item.dependencyWait,
    })),
  );
  reconcileRequirementVersions(batch);
  reconcileBatchDependencies(batch);
  if (
    before !==
    canonical(
      batch.items.map((item) => ({
        verification: item.verification,
        dependencyWait: item.dependencyWait,
      })),
    )
  )
    reject(
      'verification or dependency wait is bound to an obsolete requirement or dependency version',
    );
  return structuredClone(typed);
}

export function listBusinessProgress(
  value: unknown,
  query: {
    kind: 'targets' | 'scopes' | 'requirements';
    offset?: number;
    limit?: number;
    scopeId?: string;
  },
) {
  const progress = validateBusinessProgress(value);
  const offset = query.offset ?? 0,
    limit = query.limit ?? 25;
  if (
    !Number.isSafeInteger(offset) ||
    offset < 0 ||
    !Number.isSafeInteger(limit) ||
    limit < 1 ||
    limit > 100
  )
    reject('invalid progress page');
  if (!['targets', 'scopes', 'requirements'].includes(query.kind))
    reject('invalid progress page kind');
  if (query.scopeId && query.kind !== 'targets') reject('scope filter applies only to targets');
  const scope = query.scopeId
    ? progress.scopes.find((entry) => entry.id === query.scopeId)
    : undefined;
  if (query.scopeId && !scope) reject('unknown progress scope');
  const coverage = requirementCoverage(toBatch(progress));
  if (query.kind === 'requirements' && !coverage) reject('no requirement source is bound');
  const records =
    query.kind === 'scopes'
      ? progress.scopes
      : query.kind === 'requirements'
        ? coverage!.items
        : progress.targets.filter((target) => !scope || scope.targets.includes(target.path));
  const items = records.slice(offset, offset + limit);
  const hasMore = offset + items.length < records.length;
  return {
    version: progress.version,
    identity: progress.identity,
    kind: query.kind,
    ...(query.kind === 'requirements'
      ? { coverageKind: 'registered-artifact-checks' as const }
      : {}),
    total: query.kind === 'targets' ? progress.targets.length : records.length,
    matchedTotal: records.length,
    offset,
    limit,
    hasMore,
    nextOffset: hasMore ? offset + items.length : null,
    items,
  };
}

function invalidateObservedVerification(item: BatchItem) {
  if (item.verification) item.lastSuccessfulVerification = structuredClone(item.verification);
  item.verification = undefined;
  item.reviewed = false;
  if (item.status === 'completed') item.status = 'in_progress';
}

function projectArtifactIdentity(
  value: Record<string, string> | undefined,
): BusinessProgressArtifactIdentity | undefined {
  if (!value) return undefined;
  const result = Object.fromEntries(
    identityKeys.filter((key) => value[key] !== undefined).map((key) => [key, value[key]]),
  );
  return Object.keys(result).length ? result : undefined;
}

function projectVerification(value: NonNullable<BatchItem['verification']>): BusinessVerification;
function projectVerification(value: BatchItem['verification']): BusinessVerification | undefined;
function projectVerification(value: BatchItem['verification']): BusinessVerification | undefined {
  if (!value) return undefined;
  return {
    saved: value.saved,
    valid: value.valid,
    checksPassed: value.checksPassed,
    readback: value.readback,
    checkedAt: value.checkedAt,
    ...(value.unavailable !== undefined ? { unavailable: value.unavailable } : {}),
    ...(value.fingerprint ? { fingerprint: value.fingerprint } : {}),
    ...(projectArtifactIdentity(value.identity)
      ? { identity: projectArtifactIdentity(value.identity)! }
      : {}),
    ...(value.dependencies ? { dependencies: { ...value.dependencies } } : {}),
    ...(value.requirements ? { requirements: { ...value.requirements } } : {}),
  };
}

function deriveLayers(
  verification: BusinessVerification | undefined,
  historical: BusinessVerification | undefined,
  evidence: BusinessProgressEvidence[],
  checksPresent: boolean,
): BusinessProgressTarget['layers'] {
  const baseline: BusinessProgressEvidenceState =
    historical && !verification ? 'stale' : 'unverified';
  const result: BusinessProgressTarget['layers'] = {
    saved: baseline,
    structural: baseline,
    criteria: baseline,
    published: 'unverified',
    runtime: 'unverified',
  };
  if (verification?.unavailable) result.saved = result.structural = result.criteria = 'unavailable';
  else if (verification?.fingerprint) {
    result.saved =
      verification.readback === 'unknown'
        ? 'unknown'
        : verification.saved && verification.readback === 'matched'
          ? 'passed'
          : 'failed';
    result.structural = verification.valid ? 'passed' : 'failed';
    result.criteria = checksPresent
      ? verification.checksPassed
        ? 'passed'
        : 'failed'
      : 'unverified';
  }
  for (const layer of ['published', 'runtime'] as const) {
    const entries = evidence.filter((entry) => entry.layer === layer);
    if (entries.length > 1)
      reject('duplicate layer evidence; the host must select its current observation');
    const entry = entries[0];
    if (!entry) continue;
    result[layer] =
      !entry.historical &&
      verification?.fingerprint === entry.fingerprint &&
      canonical(verification.requirements ?? {}) === canonical(entry.requirements ?? {}) &&
      canonical(verification.dependencies ?? {}) === canonical(entry.dependencies ?? {})
        ? entry.state
        : 'stale';
  }
  return result;
}

/** Validates public input and returns the same minimal ledger clone used by projection validation. */
export function businessProgressToBatch(value: unknown): BatchProgress {
  return toBatch(validateBusinessProgress(value));
}

function toBatch(progress: BusinessProgress): BatchProgress {
  return {
    id: progress.activeScopeId,
    objective: progress.objective,
    scopes: structuredClone(progress.scopes),
    businessEvidence: progress.targets.flatMap((target) =>
      target.evidence.map((entry) => ({ ...structuredClone(entry), historical: true as const })),
    ),
    ...(progress.requirements
      ? {
          requirements: {
            source: progress.requirements.source,
            knownIds: [...progress.requirements.knownIds],
            rows: structuredClone(progress.requirements.rows),
            ...(progress.requirements.sourceFingerprint
              ? { sourceFingerprint: progress.requirements.sourceFingerprint }
              : {}),
            ...(progress.requirements.error ? { error: progress.requirements.error } : {}),
          },
        }
      : {}),
    items: progress.targets.map((target) => ({
      path: target.path,
      status: target.status,
      checks: structuredClone(target.checks),
      ...(target.checkRevisions
        ? {
            checkRevisions: target.checkRevisions.map((revision) => ({
              at: revision.at,
              reason: revision.reason,
              previous: structuredClone(revision.previous),
              replacement: structuredClone(revision.replacement),
              ...(revision.verification
                ? {
                    verification: restoreBusinessVerification(revision.verification),
                  }
                : {}),
            })),
          }
        : {}),
      ...(target.dependencies ? { dependencies: [...target.dependencies] } : {}),
      ...(target.dependencyWait ? { dependencyWait: [...target.dependencyWait] } : {}),
      ...(target.concern ? { concern: target.concern } : {}),
      ...(target.blocker ? { blocker: target.blocker } : {}),
      ...(target.verification
        ? {
            verification: restoreBusinessVerification(target.verification),
          }
        : {}),
      ...(target.historicalVerification
        ? {
            lastSuccessfulVerification: restoreBusinessVerification(target.historicalVerification),
          }
        : {}),
    })),
  };
}

function restoreBusinessVerification(
  value: BusinessVerification,
): NonNullable<BatchItem['verification']> {
  const { identity, ...verification } = structuredClone(value);
  return {
    ...verification,
    ...(identity ? { identity: identity as Record<string, string> } : {}),
    details: [],
  };
}

function assertIdentity(value: unknown): asserts value is BusinessProgressIdentity {
  const identity = object(value);
  allowed(identity, [
    'applicationId',
    'planDocId',
    'generation',
    'nodeRevision',
    'contentRevision',
  ]);
  exactText(identity.applicationId);
  exactText(identity.planDocId);
  for (const key of ['generation', 'nodeRevision', 'contentRevision']) decimal(identity[key]);
}

function assertArtifactIdentity(value: unknown) {
  const identity = object(value);
  allowed(identity, identityKeys);
  if (!Object.keys(identity).length) reject('empty artifact identity');
  for (const [key, field] of Object.entries(identity))
    ['generation', 'nodeRevision', 'contentRevision'].includes(key)
      ? decimal(field)
      : exactText(field);
}

function assertVerification(value: unknown) {
  const verification = object(value);
  allowed(verification, [
    'saved',
    'valid',
    'checksPassed',
    'readback',
    'unavailable',
    'fingerprint',
    'identity',
    'dependencies',
    'requirements',
    'checkedAt',
  ]);
  for (const key of ['saved', 'valid', 'checksPassed'])
    if (typeof verification[key] !== 'boolean') reject('invalid verification flag');
  if (!['matched', 'mismatch', 'unknown'].includes(String(verification.readback)))
    reject('invalid readback state');
  if (verification.unavailable !== undefined && typeof verification.unavailable !== 'boolean')
    reject('invalid unavailable state');
  if (verification.fingerprint !== undefined) exactText(verification.fingerprint);
  timestamp(verification.checkedAt);
  if (verification.identity !== undefined) assertArtifactIdentity(verification.identity);
  for (const key of ['dependencies', 'requirements'])
    if (verification[key] !== undefined) assertVersions(verification[key]);
}

function assertEvidence(value: unknown, target: string) {
  const evidence = object(value);
  allowed(evidence, [
    'target',
    'layer',
    'source',
    'evidenceId',
    'fingerprint',
    'checkedAt',
    'state',
    'requirements',
    'dependencies',
    'historical',
  ]);
  if (evidence.target !== target) reject('evidence target differs from its owner');
  if (
    !['published', 'runtime'].includes(String(evidence.layer)) ||
    evidence.source !== (evidence.layer === 'runtime' ? 'test-run' : 'platform-readback')
  )
    reject('evidence source does not prove its layer');
  exactText(evidence.evidenceId);
  exactText(evidence.fingerprint);
  timestamp(evidence.checkedAt);
  if (!['passed', 'failed', 'unavailable', 'unknown'].includes(String(evidence.state)))
    reject('invalid observed evidence result');
  if (evidence.historical !== undefined && evidence.historical !== true)
    reject('invalid historical observation marker');
  for (const key of ['requirements', 'dependencies'])
    if (evidence[key] !== undefined) assertVersions(evidence[key]);
}

function assertCheck(value: unknown, requirement = false) {
  const check = object(value);
  allowed(check, [
    'pointer',
    'equals',
    'contains',
    'equalsFrom',
    ...(requirement ? ['target'] : []),
  ]);
  if (typeof check.pointer !== 'string' || !/^(\/.*)?$/.test(check.pointer))
    reject('invalid acceptance pointer');
  if (requirement) exactText(check.target);
  if (Object.hasOwn(check, 'equalsFrom')) {
    if (
      !validBatchReference(check.equalsFrom) ||
      Object.hasOwn(check, 'equals') ||
      Object.hasOwn(check, 'contains')
    )
      reject('invalid reference check');
  } else if (!Object.hasOwn(check, 'equals') && !Object.hasOwn(check, 'contains'))
    reject('missing acceptance predicate');
  if (Object.hasOwn(check, 'contains')) nonEmptyText(check.contains);
  if (Object.hasOwn(check, 'equals')) assertJsonPredicate(check.equals);
}

function assertJsonPredicate(value: unknown, depth = 0): void {
  if (depth > 20) reject('acceptance predicate exceeds the supported depth');
  if (
    value === null ||
    typeof value === 'string' ||
    typeof value === 'boolean' ||
    (typeof value === 'number' && Number.isFinite(value))
  )
    return;
  if (Array.isArray(value)) {
    for (const entry of value) assertJsonPredicate(entry, depth + 1);
    return;
  }
  const record = object(value);
  for (const [key, entry] of Object.entries(record)) {
    if (
      /^(authorization|accessToken|refreshToken|password|secret|credentials?|messages|sessionHistory)$/i.test(
        key,
      )
    )
      reject('private data cannot be an exported acceptance value');
    assertJsonPredicate(entry, depth + 1);
  }
}

function assertVersions(value: unknown) {
  for (const [key, revision] of Object.entries(object(value))) {
    exactText(key);
    exactText(revision);
  }
}
function exactText(value: unknown): asserts value is string {
  if (typeof value !== 'string' || !value.trim() || value.trim() !== value)
    reject('a nonempty exact business identity/text is required');
}
function nonEmptyText(value: unknown): asserts value is string {
  if (typeof value !== 'string' || !value.trim()) reject('nonempty business text is required');
}
function decimal(value: unknown) {
  if (
    typeof value !== 'string' ||
    !/^(0|[1-9][0-9]*)$/.test(value) ||
    BigInt(value) > 9223372036854775807n
  )
    reject('a canonical BIGINT decimal version string is required');
}
function timestamp(value: unknown) {
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < 0)
    reject('invalid evidence timestamp');
}
function object(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value))
    reject('a business progress object is required');
  return value as Record<string, unknown>;
}
function allowed(value: Record<string, unknown>, keys: readonly string[]) {
  if (Object.keys(value).some((key) => !keys.includes(key)))
    reject('unknown/private fields are not part of business progress');
}
function reject(message: string): never {
  throw new Error(`Invalid business progress: ${message}.`);
}
