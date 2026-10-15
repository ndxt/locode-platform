import type { BatchCheck, BatchItem, BatchProgress } from './batchProgress.js';
import { assertBatchScope } from './batchScope.js';
import { reconcileBatchDependencies } from './batchDependencies.js';
import { canonical, fingerprint, sameBatchCheck, valueAtPointer } from './batchValues.js';

export interface DatabasePlanningAllocationInput {
  workspaceTarget: string;
  resourceId: string;
  draftTableId: string;
  metadataTableId: string;
  tableName: string;
  reason: string;
}

export interface BatchResourceRead {
  actual: unknown;
  identity?: Record<string, string>;
}

export interface DatabasePlanningAllocationAudit {
  at: number;
  reason: string;
  beforeFingerprint: string;
  afterFingerprint: string;
  afterFingerprintScope: 'resolved-ledger-before-this-audit-entry';
  planningItems: BatchItem[];
  /** Existing real targets retain frozen intent and historical evidence; a fresh read is mandatory. */
  nativeItemsBefore: BatchItem[];
  scopesBefore: BatchProgress['scopes'];
  coverage: Array<{ planningTarget: string; nativeTargets: string[] }>;
  identity: Omit<DatabasePlanningAllocationInput, 'workspaceTarget' | 'reason'>;
  nativeReads: Array<{
    target: string;
    tableName: string;
    identity: Record<string, string>;
    physicalIdentity?: Record<string, unknown>;
  }>;
  changedDependents: Array<{ before: BatchItem; after: BatchItem }>;
  requirementsFingerprint: string | null;
  ledgerTargetsBefore: number;
  ledgerTargetsAfter: number;
  completionAssigned: false;
}

const layers = ['draft', 'metadata', 'physical'] as const;
const target = (layer: (typeof layers)[number], resourceId: string, tableId: string) =>
  `locode-db://${layer}/${encodeURIComponent(resourceId)}/${encodeURIComponent(tableId)}`;
const record = (value: unknown): value is Record<string, unknown> =>
  !!value && typeof value === 'object' && !Array.isArray(value);

function assertPlanning(item: BatchItem): void {
  if (
    (item.status !== 'pending' && !(item.status === 'blocked' && item.verification?.unavailable)) ||
    item.reviewed === true ||
    item.expected !== undefined ||
    item.lastSuccessfulVerification ||
    item.intentNormalizations?.length ||
    item.concern ||
    item.concernResolutions?.length ||
    item.verification?.saved ||
    item.verification?.fingerprint ||
    item.verification?.identity ||
    item.verification?.readback === 'matched' ||
    (item.blocker && !item.verification?.unavailable)
  )
    throw new Error(
      'Database allocation requires pure planning targets without saved intent, native evidence or external decisions.',
    );
}

function references(check: BatchCheck, path: string): boolean {
  return check.equalsFrom?.target === path;
}

function assertUnsharedPlanningTargets(
  batch: BatchProgress,
  workspaceTarget: string,
  pending: string[],
): void {
  const aggregates = new Set(
    batch.items
      .filter((item) => item.path.endsWith('.db.json') && !item.path.includes('://'))
      .map((item) => item.path),
  );
  // Scopes are cumulative obligations, not overriding layers of ownership.
  // A narrower phase cannot disambiguate a shared pending identity in another scope.
  for (const scope of batch.scopes) {
    if (!scope.targets.some((path) => pending.includes(path))) continue;
    if (scope.targets.some((path) => aggregates.has(path) && path !== workspaceTarget))
      throw new Error(
        'Database pending targets have ambiguous aggregate ownership across .db.json plans; preserve all targets and inspect the original per-table scope before allocation.',
      );
  }
}

function assertCompatibleChecks(checks: BatchCheck[], expected: unknown): void {
  for (const check of checks) {
    if (expected !== undefined && !check.equalsFrom) {
      const intended = valueAtPointer(expected, check.pointer);
      if (
        intended !== undefined &&
        (('equals' in check && canonical(intended) !== canonical(check.equals)) ||
          (check.contains !== undefined &&
            (typeof intended !== 'string' || !intended.includes(check.contains))))
      )
        throw new Error('Database planning checks conflict with the already frozen native intent.');
    }
    for (const other of checks) {
      if (check === other || sameBatchCheck(check, other)) continue;
      if (check.pointer === other.pointer && (check.equalsFrom || other.equalsFrom))
        throw new Error('Database planning checks have an unresolved reference conflict.');
      if (!('equals' in check)) continue;
      const relative =
        other.pointer === check.pointer
          ? ''
          : other.pointer.startsWith(`${check.pointer}/`)
            ? other.pointer.slice(check.pointer.length)
            : null;
      if (relative === null || other.equalsFrom) continue;
      const intended = valueAtPointer(check.equals, relative);
      if (
        ('equals' in other && canonical(intended) !== canonical(other.equals)) ||
        (other.contains !== undefined &&
          (typeof intended !== 'string' || !intended.includes(other.contains)))
      )
        throw new Error('Database planning checks contain conflicting obligations.');
    }
  }
}

function assertNativeItemIdentity(
  item: BatchItem,
  layer: string,
  input: DatabasePlanningAllocationInput,
  tableName?: string,
): void {
  const identity = {
    resourceId: input.resourceId,
    tableId: layer === 'draft' ? input.draftTableId : input.metadataTableId,
    layer,
  };
  for (const evidence of [item.verification, item.lastSuccessfulVerification])
    if (
      evidence?.identity &&
      Object.entries(identity).some(([key, value]) => evidence.identity![key] !== value)
    )
      throw new Error('An existing native target has a conflicting stored database identity.');
  if (item.expected !== undefined) {
    if (!record(item.expected))
      throw new Error('An existing native database intent has an unknown shape.');
    for (const [key, value] of Object.entries({
      ...identity,
      ...(tableName === undefined ? {} : { tableName }),
    }))
      if (Object.hasOwn(item.expected, key) && item.expected[key] !== value)
        throw new Error('An existing native target has conflicting frozen identity or table name.');
  }
  for (const check of item.checks)
    for (const [key, value] of Object.entries({
      ...identity,
      ...(tableName === undefined ? {} : { tableName }),
    }))
      if (check.pointer === `/${key}` && 'equals' in check && check.equals !== value)
        throw new Error('An existing native target has conflicting identity obligations.');
}

/** Resolve one erroneous DB plan representation; never rename arbitrary targets or infer acceptance. */
export async function allocateDatabasePlanningTargets(
  original: BatchProgress,
  input: DatabasePlanningAllocationInput,
  readResource: (path: string) => Promise<BatchResourceRead>,
  signal: AbortSignal,
): Promise<{ batch: BatchProgress; beforeFingerprint: string }> {
  assertBatchScope(original);
  if (
    !input.workspaceTarget.endsWith('.db.json') ||
    input.workspaceTarget.includes('://') ||
    !input.reason.trim() ||
    !input.tableName.trim() ||
    [input.resourceId, input.draftTableId, input.metadataTableId].some(
      (id) => !id.trim() || id.trim() !== id || id.toLowerCase() === 'pending',
    )
  )
    throw new Error(
      'Database allocation requires an exact .db.json planning target and real database identities.',
    );
  const beforeCanonical = canonical(original);
  const batch = structuredClone(original);
  const beforeFingerprint = await fingerprint(original);
  const pending = layers.map((layer) => target(layer, input.resourceId, 'pending'));
  const planningPaths = [input.workspaceTarget, ...pending];
  if (new Set(planningPaths).size !== 4)
    throw new Error('Exactly four distinct database planning targets are required.');
  const planning = planningPaths.map((path) => {
    const item = batch.items.find((item) => item.path === path);
    if (!item) throw new Error(`Database planning target is not registered: ${path}`);
    assertPlanning(item);
    return item;
  });
  assertUnsharedPlanningTargets(batch, input.workspaceTarget, pending);
  const actual = layers.map((layer) =>
    target(layer, input.resourceId, layer === 'draft' ? input.draftTableId : input.metadataTableId),
  );
  const nativeItems = actual.map((path) => batch.items.find((item) => item.path === path));
  nativeItems.forEach((item, index) => {
    if (item)
      assertNativeItemIdentity(
        item,
        layers[index]!,
        input,
        index === 0 ? input.tableName : undefined,
      );
  });
  // The unsupported workspace item is the aggregate T02 obligation, not a fourth artifact.
  // Only predicates with the same draft readback shape can move to its draft representation.
  if (
    planning[0]!.checks.some(
      (check) => !/^\/(?:columns|tableProperties)(?:\/|$)/.test(check.pointer),
    )
  )
    throw new Error(
      'Workspace database checks have no lossless draft-layer mapping; inspect and correct them with audited reviseChecks first.',
    );
  const affected = new Set(planningPaths);
  for (const item of batch.items)
    for (const check of item.checks)
      if (references(check, input.workspaceTarget))
        throw new Error(
          'An aggregate database equalsFrom reference is layer-ambiguous; allocate an exact authoritative layer first.',
        );
  if (
    (batch.requirements?.source && affected.has(batch.requirements.source)) ||
    batch.requirements?.rows.some((row) =>
      row.checks.some(
        (check) =>
          affected.has(check.target) || (check.equalsFrom && affected.has(check.equalsFrom.target)),
      ),
    )
  )
    throw new Error(
      'Authoritative requirement checks still reference planning identities; update the real source allocation and verify it before resolving the plan.',
    );
  const readIdentity = async (layer: (typeof layers)[number]) => {
    const index = layers.indexOf(layer);
    signal.throwIfAborted();
    const result = await readResource(actual[index]!);
    signal.throwIfAborted();
    const expected = {
      resourceId: input.resourceId,
      tableId: layer === 'draft' ? input.draftTableId : input.metadataTableId,
      layer,
    };
    const observed = result.actual;
    if (
      !record(observed) ||
      observed.target !== actual[index] ||
      typeof observed.tableName !== 'string' ||
      !observed.tableName.trim() ||
      Object.entries(expected).some(
        ([key, value]) => observed[key] !== value || result.identity?.[key] !== value,
      )
    )
      throw new Error(
        'Host readback did not confirm the same database resource, draft/metadata identities and table name.',
      );
    return {
      target: actual[index]!,
      tableName: observed.tableName,
      identity: expected,
      ...(layer === 'physical' && record(observed.physicalIdentity)
        ? { physicalIdentity: observed.physicalIdentity }
        : {}),
    };
  };
  const readIdentities = async () => {
    const draft = await readIdentity('draft');
    const metadata = await readIdentity('metadata');
    if (draft.tableName !== input.tableName)
      throw new Error('Host readback did not confirm the requested draft table name.');
    const reads = [draft, metadata];
    if (metadata.tableName !== draft.tableName) {
      const physical = await readIdentity('physical');
      const evidence = physical.physicalIdentity;
      const rule = evidence?.unquotedIdentifierCase;
      const folded =
        rule === 'lower'
          ? draft.tableName.toLowerCase()
          : rule === 'upper'
            ? draft.tableName.toUpperCase()
            : null;
      if (
        folded === null ||
        folded === draft.tableName ||
        metadata.tableName !== folded ||
        physical.tableName !== metadata.tableName ||
        evidence?.requestedTableName !== metadata.tableName ||
        evidence?.tableName !== metadata.tableName ||
        evidence?.identityResolution !== 'exact'
      )
        throw new Error('Database-declared identifier folding did not confirm the table identity.');
      reads.push(physical);
    }
    return reads;
  };
  // Confirm stable identities twice. Structure is used only by subsequent normal verification;
  // none of this readback becomes expected content or a completed status.
  const nativeReads = await readIdentities();
  const rereads = await readIdentities();
  if (canonical(nativeReads) !== canonical(rereads))
    throw new Error('Database identities changed during planning allocation.');
  nativeItems.forEach((item, index) => {
    if (item)
      assertNativeItemIdentity(
        item,
        layers[index]!,
        input,
        nativeReads[index === 0 ? 0 : 1]!.tableName,
      );
  });
  if (canonical(original) !== beforeCanonical)
    throw new Error('Database ledger changed during host readback; inspect it again.');
  const replacement = new Map<string, string[]>([
    [input.workspaceTarget, actual],
    ...pending.map((path, i) => [path, [actual[i]!]] as [string, string[]]),
  ]);
  const replacePaths = (paths: string[]) => [
    ...new Set(paths.flatMap((path) => replacement.get(path) ?? [path])),
  ];
  const replaceCheck = (check: BatchCheck): BatchCheck => {
    if (!check.equalsFrom) return structuredClone(check);
    const targets = replacement.get(check.equalsFrom.target);
    return targets
      ? { ...structuredClone(check), equalsFrom: { ...check.equalsFrom, target: targets[0]! } }
      : structuredClone(check);
  };
  const migrated = layers.map((_, index): BatchItem => {
    const existing = nativeItems[index];
    const sources = [
      ...(existing ? [existing] : []),
      ...(index === 0 ? [planning[0]!, planning[1]!] : [planning[index + 1]!]),
    ];
    const checks: BatchCheck[] = [];
    for (const item of sources)
      for (const check of item.checks) {
        const mapped = replaceCheck(check);
        if (!checks.some((existing) => sameBatchCheck(existing, mapped))) checks.push(mapped);
      }
    assertCompatibleChecks(checks, existing?.expected);
    return {
      ...(existing ? structuredClone(existing) : {}),
      path: actual[index]!,
      status:
        existing?.status === 'blocked' && !existing.verification?.unavailable
          ? 'blocked'
          : 'pending',
      reviewed: false,
      verification: undefined,
      verificationRetry: undefined,
      dependencyWait: undefined,
      blocker:
        existing?.status === 'blocked' && !existing.verification?.unavailable
          ? existing.blocker
          : undefined,
      ...(existing?.status === 'completed' && existing.verification
        ? { lastSuccessfulVerification: structuredClone(existing.verification) }
        : {}),
      checks,
      dependencies: replacePaths(sources.flatMap((item) => item.dependencies ?? [])).filter(
        (path) => path !== actual[index],
      ),
      ...(sources.some((item) => item.checkRevisions?.length)
        ? { checkRevisions: sources.flatMap((item) => item.checkRevisions ?? []) }
        : {}),
    };
  });
  batch.items = batch.items
    .filter((item) => !affected.has(item.path) && !actual.includes(item.path))
    .map((item) => {
      const previous = structuredClone(item);
      if (item.dependencies) item.dependencies = replacePaths(item.dependencies);
      item.checks = item.checks.map(replaceCheck);
      if (canonical(previous) !== canonical(item)) {
        if (item.status === 'completed' && item.verification)
          item.lastSuccessfulVerification = structuredClone(item.verification);
        item.verification = undefined;
        item.reviewed = false;
        if (item.status !== 'blocked' && item.status !== 'pending') item.status = 'in_progress';
      }
      return item;
    });
  batch.items.push(...migrated);
  batch.scopes = batch.scopes.map((scope) => ({ ...scope, targets: replacePaths(scope.targets) }));
  batch.settled = false;
  reconcileBatchDependencies(batch);
  assertBatchScope(batch);
  const changedDependents = original.items
    .filter((item) => !affected.has(item.path) && !actual.includes(item.path))
    .flatMap((before) => {
      const after = batch.items.find((item) => item.path === before.path)!;
      return canonical(before) === canonical(after)
        ? []
        : [{ before: structuredClone(before), after: structuredClone(after) }];
    });
  const afterFingerprint = await fingerprint(batch);
  batch.databaseAllocations ??= [];
  batch.databaseAllocations.push({
    at: Date.now(),
    reason: input.reason.trim(),
    beforeFingerprint,
    afterFingerprint,
    afterFingerprintScope: 'resolved-ledger-before-this-audit-entry',
    planningItems: structuredClone(planning),
    nativeItemsBefore: nativeItems
      .filter((item): item is BatchItem => !!item)
      .map((item) => structuredClone(item)),
    scopesBefore: structuredClone(original.scopes),
    coverage: planningPaths.map((path) => ({
      planningTarget: path,
      nativeTargets: replacement.get(path)!,
    })),
    identity: {
      resourceId: input.resourceId,
      draftTableId: input.draftTableId,
      metadataTableId: input.metadataTableId,
      tableName: input.tableName,
    },
    nativeReads,
    changedDependents,
    requirementsFingerprint: batch.requirements ? await fingerprint(batch.requirements) : null,
    ledgerTargetsBefore: original.items.length,
    ledgerTargetsAfter: batch.items.length,
    completionAssigned: false,
  });
  return { batch, beforeFingerprint };
}
