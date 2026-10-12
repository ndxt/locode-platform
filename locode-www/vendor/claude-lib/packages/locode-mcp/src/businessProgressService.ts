import {
  businessProgressToBatch,
  listBusinessProgress,
  projectBusinessProgress,
  validateBusinessProgress,
  type BatchProgress,
  type BusinessProgress,
  type BusinessProgressEvidence,
  type BusinessProgressIdentity,
  type BusinessProgressTarget,
} from '@local/claude-code-agent-core/browser';
import { artifactDiffDigest } from './artifactDiff.js';
import type { LocodeArtifactInput, LocodeStageResult } from './types.js';

export interface LocodeBusinessPlanSnapshot {
  identity: BusinessProgressIdentity;
  name: string;
  source: string;
}

type PlanningTarget = Pick<BusinessProgressTarget, 'path' | 'checks' | 'dependencies'>;
export interface LocodeBusinessProgressStageInput {
  planDocId: string;
  expectedGeneration: string;
  expectedNodeRevision: string;
  expectedContentRevision: string;
  expectedDigest: string;
  /** A new phase adds obligations; existing phases and targets remain registered. */
  scope?: { id: string; objective: string; targets: PlanningTarget[] };
  updates?: Array<{
    path: string;
    status?: 'pending' | 'in_progress' | 'blocked';
    addChecks?: BusinessProgressTarget['checks'];
    addDependencies?: string[];
    concern?: string | null;
    blocker?: string | null;
  }>;
  /** Bound once to a registered source; its rows are populated by host readback. */
  requirementsSource?: string;
}

export interface LocodeBusinessProgressServiceOptions {
  applicationId: string;
  listPlans(): Promise<Array<Omit<LocodeBusinessPlanSnapshot, 'source'>>>;
  readPlan(planDocId: string): Promise<LocodeBusinessPlanSnapshot>;
  stageArtifacts(artifacts: LocodeArtifactInput[]): Promise<LocodeStageResult>;
}

export type LocodeBusinessPlanBaseline = Pick<
  LocodeBusinessProgressStageInput,
  | 'planDocId'
  | 'expectedGeneration'
  | 'expectedNodeRevision'
  | 'expectedContentRevision'
  | 'expectedDigest'
>;

const marker = /^```locode-progress\s*\r?\n([\s\S]*?)^```[ \t]*(?:\r?\n|$)/gm;

/** Shared plan storage; the existing artifact stage/commit owns all native writes and recovery. */
export class LocodeBusinessProgressService {
  constructor(private readonly options: LocodeBusinessProgressServiceOptions) {}

  /** Complete host record for ledger integration; public tools use the bounded read view. */
  async readRecord(planDocId: string) {
    const snapshot = await this.snapshot(planDocId);
    return {
      snapshot,
      progress: parseBusinessPlan(snapshot),
      digest: await artifactDiffDigest(snapshot.source),
    };
  }

  /** Explicit native plan/version binding; callers cannot replace the registered ledger. */
  async readBoundRecord(baseline: LocodeBusinessPlanBaseline) {
    const record = await this.readRecord(baseline.planDocId);
    await assertBaseline(record.snapshot, baseline);
    if (!record.progress) throw new Error('The selected business plan has no registered progress.');
    return record;
  }

  async read(
    input: {
      planDocId?: string;
      kind?: 'targets' | 'scopes' | 'requirements';
      offset?: number;
      limit?: number;
      scopeId?: string;
    } = {},
  ) {
    const offset = input.offset ?? 0;
    const limit = input.limit ?? 25;
    assertPage(offset, limit);
    if (!input.planDocId) {
      if (input.scopeId || input.kind)
        throw new Error('Select a plan document before paging its progress.');
      const plans = await this.options.listPlans();
      for (const plan of plans) this.assertPlanIdentity(plan.identity);
      const items = plans.slice(offset, offset + limit);
      return {
        applicationId: this.options.applicationId,
        selectionRequired: plans.length > 1,
        total: plans.length,
        offset,
        limit,
        hasMore: offset + items.length < plans.length,
        nextOffset: offset + items.length < plans.length ? offset + items.length : null,
        plans: items,
      };
    }
    const snapshot = await this.snapshot(input.planDocId);
    const progress = parseBusinessPlan(snapshot);
    return {
      identity: snapshot.identity,
      planName: snapshot.name,
      digest: await artifactDiffDigest(snapshot.source),
      initialized: !!progress,
      // A persisted receipt is a record of its earlier check, never a fresh runtime acceptance.
      observation: 'saved-plan-record' as const,
      freshAcceptanceVerified: false,
      ...(progress
        ? {
            objective: progress.objective,
            activeScopeId: progress.activeScopeId,
            targetTotal: progress.targets.length,
            requirementTotal: progress.requirements?.knownIds.length ?? 0,
            page: listBusinessProgress(progress, {
              kind: input.kind ?? 'targets',
              offset,
              limit,
              ...(input.scopeId ? { scopeId: input.scopeId } : {}),
            }),
          }
        : {}),
    };
  }

  /** Public planning updates cannot inject verification, evidence, identities or completed status. */
  async stage(input: LocodeBusinessProgressStageInput) {
    assertPlanningInput(input);
    const snapshot = await this.snapshot(input.planDocId);
    await assertBaseline(snapshot, input);
    const previous = parseBusinessPlan(snapshot);
    if (!previous && !input.scope)
      throw new Error('The first progress update requires an explicit complete phase scope.');
    const batch: BatchProgress = previous
      ? businessProgressToBatch(previous)
      : {
          id: input.scope!.id,
          objective: input.scope!.objective,
          scopes: [],
          items: [],
        };
    if (input.scope) {
      const scope = input.scope;
      const existing = batch.scopes.find((entry) => entry.id === scope.id);
      const proposed = {
        id: scope.id,
        objective: scope.objective,
        targets: scope.targets.map((target) => target.path),
      };
      if (existing && (await artifactDiffDigest(existing)) !== (await artifactDiffDigest(proposed)))
        throw new Error(
          'An existing phase scope cannot be replaced or shortened. Add a new phase.',
        );
      for (const target of scope.targets) {
        const current = batch.items.find((entry) => entry.path === target.path);
        if (current) {
          if (
            (await artifactDiffDigest({
              checks: current.checks,
              dependencies: current.dependencies ?? [],
            })) !==
            (await artifactDiffDigest({
              checks: target.checks,
              dependencies: target.dependencies ?? [],
            }))
          )
            throw new Error(
              'An existing target must retain its acceptance checks and dependencies. Use additive updates.',
            );
        } else batch.items.push({ ...structuredClone(target), status: 'pending' });
      }
      if (!existing) batch.scopes.push(proposed);
      batch.id = scope.id;
      batch.objective = scope.objective;
    }
    for (const update of input.updates ?? []) {
      const item = batch.items.find((entry) => entry.path === update.path);
      if (!item) throw new Error('Progress update target is outside the registered denominator.');
      const before = await artifactDiffDigest({
        checks: item.checks,
        dependencies: item.dependencies ?? [],
      });
      for (const check of update.addChecks ?? []) {
        const digest = await artifactDiffDigest(check);
        if (!(await Promise.all(item.checks.map(artifactDiffDigest))).includes(digest))
          item.checks.push(structuredClone(check));
      }
      if (update.addDependencies)
        item.dependencies = [...new Set([...(item.dependencies ?? []), ...update.addDependencies])];
      if (
        before !==
        (await artifactDiffDigest({ checks: item.checks, dependencies: item.dependencies ?? [] }))
      ) {
        if (item.verification) item.lastSuccessfulVerification = structuredClone(item.verification);
        item.verification = undefined;
        item.reviewed = false;
        if (item.status === 'completed') item.status = 'in_progress';
      }
      if (update.status) item.status = update.status;
      if (update.concern !== undefined) item.concern = update.concern ?? undefined;
      if (update.blocker !== undefined) item.blocker = update.blocker ?? undefined;
    }
    if (input.requirementsSource) {
      if (batch.requirements && batch.requirements.source !== input.requirementsSource)
        throw new Error('The registered requirement source cannot be replaced.');
      if (!batch.items.some((item) => item.path === input.requirementsSource))
        throw new Error('The requirement source must be a registered target.');
      batch.requirements ??= { source: input.requirementsSource, knownIds: [], rows: [] };
    }
    const progress = projectBusinessProgress(batch, {
      identity: snapshot.identity,
      evidence: previous?.targets.flatMap((target) => target.evidence) ?? [],
    });
    return this.stageProjection(snapshot, progress);
  }

  /** Trusted host integration only: bind genuine batch/readback receipts before staging a projection. */
  async stageFromBatch(
    baseline: Pick<
      LocodeBusinessProgressStageInput,
      | 'planDocId'
      | 'expectedGeneration'
      | 'expectedNodeRevision'
      | 'expectedContentRevision'
      | 'expectedDigest'
    >,
    batch: BatchProgress,
    evidence?: BusinessProgressEvidence[],
    signal?: AbortSignal,
  ) {
    signal?.throwIfAborted();
    const snapshot = await this.snapshot(baseline.planDocId);
    await assertBaseline(snapshot, baseline);
    const progress = projectBusinessProgress(batch, {
      identity: snapshot.identity,
      ...(evidence ? { evidence } : {}),
    });
    const previous = parseBusinessPlan(snapshot);
    if (previous) await assertRetainedScope(previous, progress);
    signal?.throwIfAborted();
    return this.stageProjection(snapshot, progress);
  }

  private async stageProjection(snapshot: LocodeBusinessPlanSnapshot, progress: BusinessProgress) {
    if (
      progress.targets.some(
        (target) =>
          target.identity?.fileId === snapshot.identity.planDocId ||
          target.identity?.docId === snapshot.identity.planDocId ||
          target.path.split(/[\\/]/).at(-1) === snapshot.identity.planDocId + '.md',
      )
    )
      throw new Error(
        'The shared progress document cannot serve as its own implementation or requirement evidence.',
      );
    const stage = await this.options.stageArtifacts([
      {
        fileType: 'md',
        fileId: snapshot.identity.planDocId,
        docType: 'plan',
        name: snapshot.name,
        expectedNodeRevision: snapshot.identity.nodeRevision,
        expectedContentRevision: snapshot.identity.contentRevision,
        source: renderBusinessPlan(snapshot.source, progress),
      },
    ]);
    return {
      ...stage,
      planDocId: snapshot.identity.planDocId,
      identity: snapshot.identity,
      targetTotal: progress.targets.length,
      requirementTotal: progress.requirements?.knownIds.length ?? 0,
      persisted: false,
      nextAction: 'Review the artifact stage and commit its existing stageId.',
    };
  }

  private async snapshot(planDocId: string) {
    exact(planDocId);
    const snapshot = await this.options.readPlan(planDocId);
    this.assertPlanIdentity(snapshot.identity);
    if (snapshot.identity.planDocId !== planDocId)
      throw new Error('Plan document identity does not match.');
    return snapshot;
  }

  private assertPlanIdentity(identity: BusinessProgressIdentity) {
    if (identity.applicationId !== this.options.applicationId)
      throw new Error('Plan belongs to another application.');
    exact(identity.planDocId);
    for (const version of [identity.generation, identity.nodeRevision, identity.contentRevision])
      if (!/^(0|[1-9]\d*)$/.test(version))
        throw new Error('Plan requires canonical native version baselines.');
  }
}

export function parseBusinessPlan(
  snapshot: LocodeBusinessPlanSnapshot,
): BusinessProgress | undefined {
  const blocks = [...snapshot.source.matchAll(marker)];
  if (!blocks.length) return undefined;
  if (blocks.length !== 1) throw new Error('Plan must contain exactly one locode-progress block.');
  const progress = validateBusinessProgress(JSON.parse(blocks[0]![1]!));
  if (
    progress.identity.applicationId !== snapshot.identity.applicationId ||
    progress.identity.planDocId !== snapshot.identity.planDocId ||
    progress.identity.generation !== snapshot.identity.generation
  )
    throw new Error('Stored progress is bound to a different application, document or generation.');
  if (
    BigInt(progress.identity.nodeRevision) > BigInt(snapshot.identity.nodeRevision) ||
    BigInt(progress.identity.contentRevision) > BigInt(snapshot.identity.contentRevision)
  )
    throw new Error('Stored progress contains future document versions.');
  // JSON stores its read baseline; the response binds it to the independently read native versions.
  progress.identity = { ...snapshot.identity };
  return progress;
}

export function renderBusinessPlan(source: string, value: BusinessProgress): string {
  const progress = validateBusinessProgress(value);
  const block = '```locode-progress\n' + JSON.stringify(progress, null, 2) + '\n```\n';
  const existing = [...source.matchAll(marker)];
  if (existing.length > 1) throw new Error('Plan contains multiple progress blocks.');
  const document = existing.length
    ? source.replace(marker, block)
    : source.trimEnd() + '\n\n' + block;
  const summary = [
    '<!-- locode-progress-summary -->',
    '### 开发进度（已保存的验收记录）',
    '',
    `当前阶段：${markdown(progress.objective)}。完整目标：${progress.targets.length}；已登记需求：${progress.requirements?.knownIds.length ?? 0}。`,
    '',
    '| 目标 | 工作状态 | 保存 | 结构 | 验收条款 | 发布 | 运行 |',
    '| --- | --- | --- | --- | --- | --- | --- |',
    ...progress.targets.map(
      (target) =>
        '| ' +
        [markdown(target.path), target.status, ...Object.values(target.layers)].join(' | ') +
        ' |',
    ),
    '',
    '记录对应各自 checkedAt 与指纹；阅读计划不等于重新执行验收。',
    '<!-- /locode-progress-summary -->',
  ].join('\n');
  const summaryPattern =
    /<!-- locode-progress-summary -->[\s\S]*?<!-- \/locode-progress-summary -->/g;
  if ([...document.matchAll(summaryPattern)].length > 1)
    throw new Error('Plan contains multiple generated summaries.');
  return (
    (summaryPattern.test(document)
      ? document.replace(summaryPattern, summary)
      : document.trimEnd() + '\n\n' + summary) + '\n'
  );
}

async function assertBaseline(
  snapshot: LocodeBusinessPlanSnapshot,
  input: Pick<
    LocodeBusinessProgressStageInput,
    'expectedGeneration' | 'expectedNodeRevision' | 'expectedContentRevision' | 'expectedDigest'
  >,
) {
  if (
    snapshot.identity.generation !== input.expectedGeneration ||
    snapshot.identity.nodeRevision !== input.expectedNodeRevision ||
    snapshot.identity.contentRevision !== input.expectedContentRevision ||
    (await artifactDiffDigest(snapshot.source)) !== input.expectedDigest
  )
    throw new Error(
      'Plan changed after the read. Reload its exact identity and versions before staging.',
    );
}

async function assertRetainedScope(previous: BusinessProgress, next: BusinessProgress) {
  for (const scope of previous.scopes) {
    const current = next.scopes.find((entry) => entry.id === scope.id);
    if (!current || (await artifactDiffDigest(current)) !== (await artifactDiffDigest(scope)))
      throw new Error('Host projection must retain all existing phase scopes.');
  }
  if (previous.targets.some((target) => !next.targets.some((entry) => entry.path === target.path)))
    throw new Error('Host projection must retain the complete target denominator.');
  for (const target of previous.targets) {
    const current = next.targets.find((entry) => entry.path === target.path)!;
    const checks = await Promise.all(current.checks.map(artifactDiffDigest));
    const revisions = await Promise.all((current.checkRevisions ?? []).map(artifactDiffDigest));
    if (
      (await Promise.all((target.checkRevisions ?? []).map(artifactDiffDigest))).some(
        (revision) => !revisions.includes(revision),
      )
    )
      throw new Error('Host projection must retain existing predicate correction audit.');
    for (const check of target.checks) {
      let digest = await artifactDiffDigest(check);
      if (checks.includes(digest)) continue;
      const seen = new Set<string>();
      for (const revision of current.checkRevisions ?? []) {
        if ((await artifactDiffDigest(revision.previous)) === digest && !seen.has(digest)) {
          seen.add(digest);
          digest = await artifactDiffDigest(revision.replacement);
          if (checks.includes(digest)) break;
        }
      }
      if (!checks.includes(digest))
        throw new Error(
          'Host projection must retain registered acceptance checks or their explicit predicate correction audit.',
        );
    }
    if (target.dependencies?.some((path) => !current.dependencies?.includes(path)))
      throw new Error('Host projection must retain registered acceptance checks and dependencies.');
  }
  if (
    previous.requirements &&
    (previous.requirements.source !== next.requirements?.source ||
      previous.requirements.knownIds.some((id) => !next.requirements?.knownIds.includes(id)))
  )
    throw new Error('Host projection must retain all registered requirements.');
  if (
    previous.requirements &&
    next.requirements &&
    (await artifactDiffDigest(previous.requirements.rows)) !==
      (await artifactDiffDigest(next.requirements.rows)) &&
    (previous.requirements.sourceFingerprint === next.requirements.sourceFingerprint ||
      !next.requirements.sourceReady)
  )
    throw new Error(
      'Requirement rows can change only after fresh verification of their changed source.',
    );
}

function assertPlanningInput(input: LocodeBusinessProgressStageInput) {
  const object = (value: unknown): value is Record<string, unknown> =>
    !!value && typeof value === 'object' && !Array.isArray(value);
  const keys = (value: unknown, allowed: string[]) => {
    if (!object(value) || Object.keys(value).some((key) => !allowed.includes(key)))
      throw new Error('Unknown planning field or attempted evidence injection.');
  };
  keys(input, [
    'planDocId',
    'expectedGeneration',
    'expectedNodeRevision',
    'expectedContentRevision',
    'expectedDigest',
    'scope',
    'updates',
    'requirementsSource',
  ]);
  for (const key of [
    'planDocId',
    'expectedGeneration',
    'expectedNodeRevision',
    'expectedContentRevision',
    'expectedDigest',
  ] as const)
    exact(input[key]);
  if (
    !input.scope &&
    !(Array.isArray(input.updates) && input.updates.length) &&
    !input.requirementsSource
  )
    throw new Error('At least one planning change is required.');
  if (input.scope) {
    keys(input.scope, ['id', 'objective', 'targets']);
    exact(input.scope.id);
    exact(input.scope.objective);
    if (
      !Array.isArray(input.scope.targets) ||
      !input.scope.targets.length ||
      input.scope.targets.length > 1000
    )
      throw new Error('A phase needs 1–1000 targets.');
    for (const target of input.scope.targets) {
      keys(target, ['path', 'checks', 'dependencies']);
      exact(target.path);
      if (!Array.isArray(target.checks)) throw new Error('Acceptance checks must be explicit.');
    }
  }
  if (input.updates !== undefined && (!Array.isArray(input.updates) || input.updates.length > 1000))
    throw new Error('Invalid planning update count.');
  const updated = new Set<string>();
  for (const update of input.updates ?? []) {
    keys(update, ['path', 'status', 'addChecks', 'addDependencies', 'concern', 'blocker']);
    exact(update.path);
    if (updated.has(update.path)) throw new Error('Duplicate target updates are not allowed.');
    updated.add(update.path);
    if (
      update.status !== undefined &&
      !['pending', 'in_progress', 'blocked'].includes(update.status)
    )
      throw new Error('Public planning cannot claim completion.');
    for (const key of ['concern', 'blocker'] as const)
      if (update[key] !== undefined && update[key] !== null) exact(update[key]);
    if (update.addChecks !== undefined && !Array.isArray(update.addChecks))
      throw new Error('Invalid additive checks.');
    if (update.addDependencies !== undefined && !Array.isArray(update.addDependencies))
      throw new Error('Invalid additive dependencies.');
  }
  if (input.requirementsSource !== undefined) exact(input.requirementsSource);
}

function assertPage(offset: number, limit: number) {
  if (
    !Number.isSafeInteger(offset) ||
    offset < 0 ||
    !Number.isSafeInteger(limit) ||
    limit < 1 ||
    limit > 100
  )
    throw new Error('Invalid plan page; limit must be between 1 and 100.');
}
function exact(value: unknown): asserts value is string {
  if (typeof value !== 'string' || !value.trim() || value !== value.trim())
    throw new Error('A canonical non-empty planning value is required.');
}
function markdown(value: string) {
  return value.replaceAll('|', '\\|').replace(/[\r\n]/g, ' ');
}
