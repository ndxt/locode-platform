import type { BatchCheck, BatchItem, BatchProgress } from './batchProgress.js';
import { canonical, fingerprint, validBatchReference } from './batchValues.js';
import { markdownRequirementInventory } from './markdownRequirements.js';

export interface BatchRequirement {
  id: string;
  criterion: string;
  checks: Array<BatchCheck & { target: string }>;
  revision: string;
}

export interface BatchRequirements {
  source: string;
  knownIds: string[];
  rows: BatchRequirement[];
  /** Capture replaces or clears these mutable observations without changing ledger key presence. */
  sourceFingerprint?: string | undefined;
  error?: string | undefined;
  /** Machine checks belong to the local execution ledger, never to the Markdown source. */
  allocations?: Array<{ id: string; checks: BatchRequirement['checks'] }>;
  selectedIds?: string[];
}

const object = (value: unknown): value is Record<string, unknown> =>
  !!value && typeof value === 'object' && !Array.isArray(value);
const text = (value: unknown): value is string => typeof value === 'string' && !!value.trim();

/** Source extraction is explicit: no inferred rows from prose or model completion claims. */
async function parseRequirements(
  actual: unknown,
  source: string,
  scope: BatchRequirements,
): Promise<BatchRequirement[]> {
  let document = actual;
  if (typeof actual === 'string') {
    const inventory = markdownRequirementInventory(actual);
    const sourceIds = new Set(inventory.map((row) => row.id));
    if (scope.selectedIds?.some((id) => !sourceIds.has(id)))
      throw new Error('Selected requirement is missing from the current Markdown source.');
    if (scope.allocations?.some((row) => !sourceIds.has(row.id)))
      throw new Error('Requirement allocation is outside the Markdown source.');
    document = {
      requirements: inventory
        .filter((row) => !scope.selectedIds || scope.selectedIds.includes(row.id))
        .map((row) => ({
          ...row,
          checks: scope.allocations?.find((allocation) => allocation.id === row.id)?.checks ?? [],
        })),
    };
  }
  if (
    !object(document) ||
    !Array.isArray(document.requirements) ||
    !document.requirements.length ||
    document.requirements.length > 1000
  )
    throw new Error('The source requires a complete non-empty requirements array (maximum 1000).');
  const ids = new Set<string>();
  const result: BatchRequirement[] = [];
  for (const value of document.requirements) {
    if (
      !object(value) ||
      !text(value.id) ||
      ids.has(value.id) ||
      !text(value.criterion) ||
      !Array.isArray(value.checks) ||
      value.checks.length > 100
    )
      throw new Error('Invalid or duplicate requirement identity, criterion or checks.');
    ids.add(value.id);
    const checks: BatchRequirement['checks'] = [];
    for (const check of value.checks) {
      if (
        !object(check) ||
        !text(check.target) ||
        check.target === source ||
        typeof check.pointer !== 'string' ||
        !/^(\/.*)?$/.test(check.pointer) ||
        (!Object.hasOwn(check, 'equals') &&
          !Object.hasOwn(check, 'contains') &&
          !Object.hasOwn(check, 'equalsFrom')) ||
        (Object.hasOwn(check, 'equalsFrom') &&
          (!validBatchReference(check.equalsFrom) ||
            Object.hasOwn(check, 'equals') ||
            Object.hasOwn(check, 'contains'))) ||
        (Object.hasOwn(check, 'contains') && !text(check.contains)) ||
        Object.keys(check).some(
          (key) => !['target', 'pointer', 'equals', 'contains', 'equalsFrom'].includes(key),
        )
      )
        throw new Error(
          'Invalid requirement check; use a registered target and an exact JSON-pointer predicate.',
        );
      checks.push(check as unknown as BatchRequirement['checks'][number]);
    }
    const row = { id: value.id, criterion: value.criterion, checks };
    result.push({ ...row, revision: await fingerprint(row) });
  }
  return result;
}

export async function captureRequirements(
  batch: BatchProgress,
  source: BatchItem,
  actual: unknown,
) {
  const requirements = batch.requirements;
  if (!requirements || requirements.source !== source.path) return;
  if (
    !source.verification?.saved ||
    !source.verification.valid ||
    !source.verification.checksPassed
  ) {
    requirements.error = 'Requirement source readback or validation did not pass.';
    return;
  }
  try {
    const rows = await parseRequirements(actual, source.path, requirements);
    // A shorter or renamed manifest must not erase observed requirements.
    requirements.knownIds = [...new Set([...requirements.knownIds, ...rows.map((row) => row.id)])];
    requirements.rows = rows;
    requirements.sourceFingerprint = source.verification.fingerprint;
    requirements.error = undefined;
  } catch (error) {
    requirements.error = error instanceof Error ? error.message : String(error);
  }
}

export function requirementSourceReady(batch: BatchProgress): boolean {
  const scope = batch.requirements;
  if (!scope) return true;
  const source = batch.items.find((item) => item.path === scope.source);
  return (
    !scope.error &&
    scope.knownIds.length > 0 &&
    !!scope.sourceFingerprint &&
    source?.status === 'completed' &&
    !source.concern &&
    !source.blocker &&
    source.verification?.fingerprint === scope.sourceFingerprint &&
    !!source.verification.saved &&
    source.verification.valid &&
    source.verification.checksPassed &&
    !source.verification.unavailable
  );
}

export function requirementBindings(batch: BatchProgress, path: string): Record<string, string> {
  return Object.fromEntries(
    (batch.requirements?.rows ?? [])
      .filter((row) => row.checks.some((check) => check.target === path))
      .map((row) => [row.id, row.revision]),
  );
}

export function requirementChecks(batch: BatchProgress, path: string): BatchCheck[] {
  return (batch.requirements?.rows ?? []).flatMap((row) =>
    row.checks
      .filter((check) => check.target === path)
      .map(({ target: _target, ...check }) => check),
  );
}

export function reconcileRequirementVersions(batch: BatchProgress): void {
  if (!batch.requirements || batch.requirements.error) return;
  for (const item of batch.items) {
    if (!item.verification || item.path === batch.requirements.source) continue;
    const current = requirementBindings(batch, item.path);
    if (canonical(current) === canonical(item.verification.requirements ?? {})) continue;
    if (item.status === 'completed')
      item.lastSuccessfulVerification = structuredClone(item.verification);
    item.verification = undefined;
    item.reviewed = false;
    if (item.status !== 'blocked' && item.status !== 'pending') item.status = 'in_progress';
    batch.settled = false;
  }
}

export function requirementCoverage(batch: BatchProgress) {
  const scope = batch.requirements;
  if (!scope) return undefined;
  const ready = requirementSourceReady(batch);
  const byId = new Map(scope.rows.map((row) => [row.id, row]));
  const items = scope.knownIds.map((id) => {
    const row = byId.get(id);
    const targets = [...new Set(row?.checks.map((check) => check.target) ?? [])];
    const covered =
      ready &&
      !!row &&
      row.checks.length > 0 &&
      targets.every((path) => {
        const item = batch.items.find((candidate) => candidate.path === path);
        return (
          item?.status === 'completed' &&
          !item.concern &&
          !item.blocker &&
          item.verification?.requirements?.[id] === row.revision
        );
      });
    return {
      id,
      criterion: row?.criterion,
      revision: row?.revision,
      status: covered ? 'covered' : 'unresolved',
      reason: !row
        ? 'Missing from the current source; retained in denominator.'
        : !ready
          ? 'Source is not freshly verified.'
          : !row.checks.length
            ? 'No allocated acceptance checks.'
            : !covered
              ? 'Target missing or not verified against this requirement revision.'
              : undefined,
      targets,
      checkCount: row?.checks.length ?? 0,
    };
  });
  return {
    source: scope.source,
    sourceFingerprint: scope.sourceFingerprint,
    sourceReady: ready,
    total: scope.knownIds.length || null,
    covered: items.filter((item) => item.status === 'covered').length,
    unresolved: items.filter((item) => item.status !== 'covered').length,
    error: scope.error,
    items,
  };
}

export function assertRequirements(batch: BatchProgress): void {
  const scope = batch.requirements;
  if (!scope) return;
  if (
    !text(scope.source) ||
    !batch.items.some((item) => item.path === scope.source) ||
    !Array.isArray(scope.knownIds) ||
    !scope.knownIds.every(text) ||
    new Set(scope.knownIds).size !== scope.knownIds.length ||
    !Array.isArray(scope.rows)
  )
    throw new Error('Invalid requirement source or preserved denominator.');
  const source = batch.items.find((item) => item.path === scope.source)!;
  if (source.dependencies?.length)
    throw new Error('Requirement source cannot depend on generated targets.');
  const ids = new Set<string>();
  for (const row of scope.rows) {
    if (
      !text(row.id) ||
      ids.has(row.id) ||
      !scope.knownIds.includes(row.id) ||
      !text(row.revision) ||
      !Array.isArray(row.checks)
    )
      throw new Error('Invalid requirement checkpoint rows.');
    ids.add(row.id);
  }
}
