import {
  artifactDiffDigest,
  type LocodeArtifactInput,
  type LocodeArtifactService,
  type LocodeStageRecord,
  type StageRepository,
} from '@local/claude-code-agent-locode-mcp/browser';
import type {
  BusinessProgressIdentity,
  BusinessProgressTarget,
} from '@local/claude-code-agent-core/browser';
import type { PluginBackendService, PluginPersistenceService } from '@shenbi/editor-plugin-api';
import type { LocodeWorkspaceAdapter } from './locodeWorkspaceAdapter.js';

export const LOCODE_PROGRESS_WORKBENCH_COMMAND_ID = 'locode.businessProgress.open';
export const LOCODE_PROGRESS_WORKBENCH_VIEW_ID = 'locode.businessProgress';
const JOURNAL_NAMESPACE = 'locode-business-progress-workbench';
type Service = Pick<
  LocodeArtifactService,
  | 'readBusinessProgress'
  | 'readBusinessProgressRecord'
  | 'reviewBusinessProgress'
  | 'verifyBusinessProgress'
  | 'diffArtifacts'
  | 'commitStage'
  | 'readArtifactStageDispatchState'
>;
type Review = Awaited<ReturnType<Service['reviewBusinessProgress']>>;
type Verification = Awaited<ReturnType<Service['verifyBusinessProgress']>>;
type Baseline = Parameters<Service['reviewBusinessProgress']>[0];
export interface ProgressWorkbenchOwner {
  applicationId: string;
  topUnit: string;
  userCode: string;
}
export interface ProgressWorkbenchPlan {
  identity: BusinessProgressIdentity;
  digest: string;
  name: string;
  objective?: string;
  targets: BusinessProgressTarget[];
  requirements: unknown[];
  scopes: unknown[];
  targetTotal: number;
  requirementTotal: number;
}
interface Pending {
  owner: ProgressWorkbenchOwner;
  stageId: string;
  baseline: Baseline;
  stageDigest: string;
  authDigest: string;
  sourceDigest: string;
  dispatched: boolean;
  outcome?: 'committed' | 'not-committed';
}
export interface ProgressWorkbenchState {
  owner?: ProgressWorkbenchOwner;
  busy?: string;
  error?: string;
  plans: Array<{ name: string; identity: BusinessProgressIdentity }>;
  plan?: ProgressWorkbenchPlan;
  selectedPaths: string[];
  review?: Review;
  verification?: Verification;
  stage?: { stageId: string; source: string; beforeSource: string; diff: unknown };
  disposition?: 'staged' | 'unknown' | 'committed' | 'not-committed';
  receipt?: unknown;
  committedReadback?: BusinessProgressIdentity;
}
interface Options {
  owner: ProgressWorkbenchOwner;
  getOwner(): ProgressWorkbenchOwner | undefined;
  service: Service;
  stages: StageRepository;
  workspace: Pick<LocodeWorkspaceAdapter, 'prepareArtifactStage' | 'reconcileCommittedArtifacts'>;
  persistence?: PluginPersistenceService;
  backend: PluginBackendService;
  /** Host tab buffers may be dirty before their changes reach the VFS. */
  assertPlanBufferClean(planDocId: string): void | Promise<void>;
}

function object(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}
function assert(ok: unknown, message: string): asserts ok {
  if (!ok) throw new Error(message);
}
function canonical(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(canonical);
  if (object(value))
    return Object.fromEntries(
      Object.keys(value)
        .sort()
        .map((key) => [key, canonical(value[key])]),
    );
  return value;
}
function same(a: unknown, b: unknown): boolean {
  return JSON.stringify(canonical(a)) === JSON.stringify(canonical(b));
}
function counter(v: unknown): v is string {
  return typeof v === 'string' && /^(0|[1-9]\d*)$/.test(v);
}
function digest(v: unknown): v is string {
  return typeof v === 'string' && /^[a-f0-9]{64}$/.test(v);
}
function baseline(plan: ProgressWorkbenchPlan, paths: string[]): Baseline {
  return {
    planDocId: plan.identity.planDocId,
    expectedGeneration: plan.identity.generation,
    expectedNodeRevision: plan.identity.nodeRevision,
    expectedContentRevision: plan.identity.contentRevision,
    expectedDigest: plan.digest,
    targetPaths: [...paths],
  };
}

/** Public native services only: no AgentSession/private container, model request or client proof. */
export class BusinessProgressWorkbenchController {
  private value: ProgressWorkbenchState = { plans: [], selectedPaths: [] };
  private readonly listeners = new Set<() => void>();
  private readonly abort = new AbortController();
  private pending?: Pending;
  private readonly key: string;
  constructor(private readonly options: Options) {
    assert(
      Object.values(options.owner).every((v) => typeof v === 'string' && v.trim() === v && !!v),
      'An authenticated application, tenant and user are required.',
    );
    this.key = JSON.stringify(options.owner);
    this.value.owner = options.owner;
  }
  getSnapshot = () => this.value;
  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };
  dispose() {
    this.abort.abort();
    this.listeners.clear();
  }
  private active() {
    this.abort.signal.throwIfAborted();
    assert(
      same(this.options.owner, this.options.getOwner()),
      'The application or signed-in user changed. Reopen this workbench.',
    );
    assert(
      this.options.backend.applicationId === this.options.owner.applicationId &&
        this.options.backend.topUnit === this.options.owner.topUnit &&
        this.options.backend.userCode === this.options.owner.userCode,
      'Backend owner scope changed.',
    );
  }
  private set(patch: Partial<ProgressWorkbenchState>) {
    this.active();
    this.value = { ...this.value, ...patch };
    this.listeners.forEach((listener) => listener());
  }
  private async action(label: string, work: () => Promise<void>) {
    this.active();
    assert(!this.value.busy, 'Another plan operation is in progress.');
    this.set({ busy: label, error: undefined });
    try {
      await work();
      this.active();
    } catch (error) {
      if (!this.abort.signal.aborted && same(this.options.owner, this.options.getOwner()))
        this.set({ error: error instanceof Error ? error.message : String(error) });
      throw error;
    } finally {
      if (!this.abort.signal.aborted && same(this.options.owner, this.options.getOwner()))
        this.set({ busy: undefined });
    }
  }
  private async persist(pending: Pending) {
    this.active();
    assert(
      this.options.persistence,
      'Durable workbench storage is unavailable. No commit is allowed.',
    );
    await this.options.persistence.setJSON(JOURNAL_NAMESPACE, this.key, pending);
    this.active();
    this.pending = pending;
  }
  private requireNoStage() {
    assert(
      !this.pending,
      'Review or resolve the retained original stage before starting another operation.',
    );
  }
  private async clean(planDocId: string) {
    this.active();
    await this.options.assertPlanBufferClean(planDocId);
    await this.options.workspace.prepareArtifactStage({ fileIds: [planDocId] });
    this.active();
    await this.options.assertPlanBufferClean(planDocId);
    this.active();
  }

  async initialize() {
    return this.action('load', async () => {
      const saved = await this.options.persistence?.getJSON<Pending>(JOURNAL_NAMESPACE, this.key);
      this.active();
      if (saved) {
        assert(
          same(saved.owner, this.options.owner) &&
            typeof saved.stageId === 'string' &&
            object(saved.baseline) &&
            digest(saved.stageDigest) &&
            digest(saved.authDigest) &&
            digest(saved.sourceDigest) &&
            typeof saved.dispatched === 'boolean',
          'Retained plan operation is invalid.',
        );
        this.pending = saved;
        this.set({ disposition: saved.outcome ?? (saved.dispatched ? 'unknown' : 'staged') });
        const stage = await this.originalStage(saved, false);
        this.set({
          stage: {
            stageId: saved.stageId,
            source: stage.input.source!,
            beforeSource: '',
            diff: undefined,
          },
        });
      }
      const plans: ProgressWorkbenchState['plans'] = [];
      let offset = 0,
        total: number | undefined,
        generation: string | undefined;
      do {
        const page = await this.options.service.readBusinessProgress({ offset, limit: 100 });
        this.active();
        assert(
          'plans' in page &&
            page.applicationId === this.options.owner.applicationId &&
            Number.isSafeInteger(page.total) &&
            page.total >= 0 &&
            page.offset === offset,
          'Native plan catalog is unavailable.',
        );
        if (total !== undefined)
          assert(total === page.total, 'Plan catalog changed during paging.');
        total = page.total;
        for (const plan of page.plans) {
          assert(
            plan.identity.applicationId === this.options.owner.applicationId &&
              counter(plan.identity.generation),
            'Plan owner is invalid.',
          );
          if (generation)
            assert(
              generation === plan.identity.generation,
              'Application generation changed during paging.',
            );
          generation = plan.identity.generation;
          plans.push(plan);
        }
        if (!page.hasMore) break;
        assert(
          typeof page.nextOffset === 'number' && page.nextOffset > offset,
          'Plan paging did not advance.',
        );
        offset = page.nextOffset;
      } while (true);
      assert(
        plans.length === total &&
          new Set(plans.map((p) => p.identity.planDocId)).size === plans.length,
        'Plan catalog is incomplete or ambiguous.',
      );
      this.set({ plans });
    });
  }
  async selectPlan(planDocId: string) {
    return this.action('load', async () => {
      this.requireNoStage();
      this.set({
        plan: undefined,
        selectedPaths: [],
        review: undefined,
        verification: undefined,
        stage: undefined,
      });
      assert(
        this.value.plans.some((p) => p.identity.planDocId === planDocId),
        'Explicitly select a native plan from this application.',
      );
      await this.clean(planDocId);
      const first = await this.options.service.readBusinessProgress({
        planDocId,
        kind: 'targets',
        offset: 0,
        limit: 100,
      });
      this.active();
      assert(
        'identity' in first && first.initialized && first.page,
        'The selected plan has no registered progress.',
      );
      const identity = first.identity,
        planDigest = first.digest;
      assert(
        identity.applicationId === this.options.owner.applicationId &&
          identity.planDocId === planDocId,
        'Native plan identity changed.',
      );
      const readKind = async (kind: 'targets' | 'requirements' | 'scopes'): Promise<unknown[]> => {
        const rows: unknown[] = [];
        let offset = 0,
          expectedTotal: number | undefined;
        do {
          const current =
            kind === 'targets' && offset === 0
              ? first
              : await this.options.service.readBusinessProgress({
                  planDocId,
                  kind,
                  offset,
                  limit: 100,
                });
          this.active();
          assert(
            'identity' in current &&
              same(current.identity, identity) &&
              current.digest === planDigest &&
              current.page,
            'The plan changed while paging. Reload and review its new baseline.',
          );
          const page = current.page;
          assert(
            page.kind === kind &&
              page.offset === offset &&
              (expectedTotal === undefined || expectedTotal === page.matchedTotal),
            'Progress paging changed.',
          );
          expectedTotal = page.matchedTotal;
          rows.push(...page.items);
          if (!page.hasMore) break;
          assert(
            typeof page.nextOffset === 'number' && page.nextOffset > offset,
            'Progress paging did not advance.',
          );
          offset = page.nextOffset;
        } while (true);
        assert(rows.length === expectedTotal, 'The full progress denominator was not loaded.');
        return rows;
      };
      const targets = (await readKind('targets')) as BusinessProgressTarget[];
      const requirements = first.requirementTotal ? await readKind('requirements') : [];
      const scopes = await readKind('scopes');
      await this.clean(planDocId);
      const end = await this.options.service.readBusinessProgress({
        planDocId,
        offset: 0,
        limit: 1,
      });
      this.active();
      assert(
        'identity' in end &&
          same(end.identity, identity) &&
          end.digest === planDigest &&
          targets.length === first.targetTotal &&
          requirements.length === first.requirementTotal,
        'Plan versions or the complete denominator changed.',
      );
      this.set({
        plan: {
          identity,
          digest: planDigest,
          name: first.planName,
          objective: first.objective,
          targets,
          requirements,
          scopes,
          targetTotal: first.targetTotal!,
          requirementTotal: first.requirementTotal!,
        },
      });
    });
  }
  selectTargets(paths: string[]) {
    this.active();
    this.requireNoStage();
    assert(!this.value.busy && this.value.plan, 'Load a plan before selecting targets.');
    assert(
      paths.length <= 3 &&
        new Set(paths).size === paths.length &&
        paths.every((path) => this.value.plan!.targets.some((target) => target.path === path)),
      'Select one to three registered targets.',
    );
    this.set({ selectedPaths: [...paths], review: undefined, verification: undefined });
  }
  async review() {
    return this.action('review', async () => {
      this.requireNoStage();
      const plan = this.value.plan;
      assert(
        plan && this.value.selectedPaths.length >= 1,
        'Select one to three registered targets.',
      );
      this.set({ review: undefined, verification: undefined });
      await this.clean(plan.identity.planDocId);
      const review = await this.options.service.reviewBusinessProgress(
        baseline(plan, this.value.selectedPaths),
        this.abort.signal,
      );
      this.active();
      this.set({ review });
    });
  }
  async verify() {
    return this.action('verify', async () => {
      this.requireNoStage();
      const plan = this.value.plan,
        review = this.value.review;
      assert(plan && review, 'Review the current native closure before static verification.');
      assert(this.options.persistence, 'Durable workbench storage is unavailable.');
      await this.clean(plan.identity.planDocId);
      const input = {
        ...baseline(plan, this.value.selectedPaths),
        reviewedTargets: structuredClone(review.reviewedTargets),
      };
      const verification = await this.options.service.verifyBusinessProgress(
        input,
        this.abort.signal,
      );
      this.active();
      assert(
        verification.ok &&
          verification.stageId &&
          verification.artifacts.length === 1 &&
          verification.artifacts[0]?.fileId === plan.identity.planDocId &&
          verification.artifacts[0]?.fileType === 'md' &&
          verification.artifacts[0]?.operation === 'update',
        'Static verification did not produce exactly one original plan stage.',
      );
      const record = await this.options.stages.get(verification.stageId);
      this.active();
      const { input: stagedInput } = this.validatePlanStage(record, input);
      await this.options.service.readArtifactStageDispatchState(verification.stageId);
      this.active();
      const pending: Pending = {
        owner: this.options.owner,
        stageId: verification.stageId,
        baseline: input,
        stageDigest: await artifactDiffDigest({
          payload: record!.payload,
          preparedRequest: record!.preparedRequest,
        }),
        authDigest: await artifactDiffDigest(record!.authContextHash),
        sourceDigest: await artifactDiffDigest(stagedInput.source),
        dispatched: false,
      };
      // Expose the original identity before journal IO. A storage error never creates a second stage.
      this.pending = pending;
      this.set({
        verification,
        disposition: 'staged',
        stage: {
          stageId: pending.stageId,
          source: stagedInput.source!,
          beforeSource: '',
          diff: undefined,
        },
      });
      await this.persist(pending);
      await this.previewOriginal(pending);
    });
  }
  private async previewOriginal(pending: Pending) {
    const { input } = await this.originalStage(pending, true);
    await this.clean(pending.baseline.planDocId);
    const old = await this.options.service.readBusinessProgressRecord(pending.baseline.planDocId);
    this.active();
    this.assertBaseline(old.snapshot.identity, old.digest, pending.baseline);
    const diff = await this.options.service.diffArtifacts({
      artifacts: [input],
      offset: 0,
      limit: 100,
    });
    this.active();
    assert(
      diff.length === 1 && diff[0]?.baseReadback !== 'unavailable',
      'Original stage diff is unavailable.',
    );
    this.set({
      stage: {
        stageId: pending.stageId,
        source: input.source!,
        beforeSource: old.snapshot.source,
        diff,
      },
    });
  }
  /** Resume the retained stage's preview; never create a replacement stage. */
  async previewRetainedStage() {
    return this.action('review', async () => {
      assert(
        this.pending && !this.pending.dispatched,
        'Only an unsubmitted original stage may be previewed.',
      );
      await this.persist(this.pending);
      await this.previewOriginal(this.pending);
    });
  }
  /** Abandon this UI intent only. The original auditable stage is retained until normal expiry. */
  async discardUnsubmittedStage() {
    return this.action('load', async () => {
      const pending = this.pending;
      assert(
        pending && !pending.dispatched,
        'A dispatched operation cannot be discarded. Read its original receipt.',
      );
      await this.originalStage(pending, false);
      assert(
        (await this.options.service.readArtifactStageDispatchState(pending.stageId)) ===
          'not-dispatched-or-rejected',
        'The original stage may have been dispatched. Read its original receipt.',
      );
      this.active();
      assert(this.options.persistence, 'Durable storage is unavailable.');
      await this.options.persistence.remove(JOURNAL_NAMESPACE, this.key);
      this.active();
      this.pending = undefined;
      this.set({
        plan: undefined,
        selectedPaths: [],
        review: undefined,
        verification: undefined,
        stage: undefined,
        disposition: undefined,
        receipt: undefined,
        committedReadback: undefined,
      });
    });
  }
  private assertBaseline(identity: BusinessProgressIdentity, bodyDigest: string, value: Baseline) {
    assert(
      identity.applicationId === this.options.owner.applicationId &&
        identity.planDocId === value.planDocId &&
        identity.generation === value.expectedGeneration &&
        identity.nodeRevision === value.expectedNodeRevision &&
        identity.contentRevision === value.expectedContentRevision &&
        bodyDigest === value.expectedDigest,
      'Plan baseline changed. Do not commit the stale stage.',
    );
  }
  private validatePlanStage(record: LocodeStageRecord | undefined, value: Baseline) {
    assert(
      record &&
        record.kind === 'artifact' &&
        record.applicationId === this.options.owner.applicationId &&
        Array.isArray(record.payload) &&
        record.payload.length === 1 &&
        object(record.preparedRequest),
      'Original plan stage is unavailable.',
    );
    const artifact = record.payload[0] as unknown;
    assert(object(artifact) && object(artifact.input), 'Original plan stage payload is invalid.');
    const input = artifact.input;
    const request = record.preparedRequest;
    assert(
      artifact.fileId === value.planDocId &&
        artifact.operation === 'update' &&
        input.fileId === value.planDocId &&
        input.fileType === 'md' &&
        input.docType === 'plan' &&
        typeof input.source === 'string' &&
        input.expectedNodeRevision === value.expectedNodeRevision &&
        input.expectedContentRevision === value.expectedContentRevision &&
        request.operationId === record.id &&
        request.transactionId === record.id &&
        request.clientId === 'locode-mcp' &&
        request.expectedGeneration === value.expectedGeneration &&
        counter(request.baseRevision) &&
        Array.isArray(request.operations) &&
        request.operations.length === 1,
      'Stage must retain the exact original plan identity and CAS.',
    );
    const op = request.operations[0];
    assert(
      object(op) &&
        op.kind === 'upsert' &&
        op.fileType === 'md' &&
        op.remoteId === value.planDocId &&
        op.publish === false &&
        op.expectedNodeRevision === value.expectedNodeRevision &&
        op.expectedContentRevision === value.expectedContentRevision &&
        object(op.node) &&
        op.node.type === 'file' &&
        op.node.fileType === 'md' &&
        op.node.docType === 'plan' &&
        op.node.remoteId === value.planDocId &&
        op.node.id === op.nodeId &&
        object(op.draft) &&
        op.draft.applicationId === this.options.owner.applicationId &&
        op.draft.docId === value.planDocId &&
        op.draft.docType === 'plan' &&
        op.draft.docName === artifact.name &&
        op.node.name === artifact.name &&
        op.draft.moduleId === artifact.moduleId &&
        op.draft.docContent === input.source,
      'Original prepared request is not a single unpublished plan update.',
    );
    return { input: input as unknown as LocodeArtifactInput, request };
  }
  private async originalStage(pending: Pending, requirePending: boolean) {
    this.active();
    const disposition = await this.options.service.readArtifactStageDispatchState(pending.stageId);
    this.active();
    const record = await this.options.stages.get(pending.stageId);
    this.active();
    const result = this.validatePlanStage(record, pending.baseline);
    assert(
      record!.id === pending.stageId &&
        (await artifactDiffDigest({
          payload: record!.payload,
          preparedRequest: record!.preparedRequest,
        })) === pending.stageDigest &&
        (await artifactDiffDigest(record!.authContextHash)) === pending.authDigest &&
        (await artifactDiffDigest(result.input.source)) === pending.sourceDigest,
      'The original stage or authentication binding changed.',
    );
    if (!pending.dispatched && disposition !== 'not-dispatched-or-rejected') {
      // Another authorized caller may already have used this same public stage. Retain its
      // original identity and promote this UI intent to receipt-only; never dispatch it again.
      const observed = { ...pending, dispatched: true };
      this.pending = observed;
      this.set({ disposition: 'unknown' });
      await this.persist(observed);
    }
    if (requirePending)
      assert(
        disposition === 'not-dispatched-or-rejected' &&
          record!.state === 'pending' &&
          record!.workspaceCommitPending !== true &&
          record!.workspaceResolutionPending !== true &&
          record!.result === undefined &&
          Date.parse(record!.expiresAt) > Date.now(),
        'The original stage is expired or already dispatched. Only its original receipt may be read.',
      );
    return result;
  }
  async commit() {
    return this.action('commit', async () => {
      const pending = this.pending;
      assert(
        pending && !pending.dispatched,
        'Original commit is unavailable or was already dispatched. Read its receipt only.',
      );
      assert(
        this.value.stage?.diff && !this.value.error,
        'Review the complete original stage preview before committing.',
      );
      const original = await this.originalStage(pending, true);
      await this.clean(pending.baseline.planDocId);
      const read = await this.options.service.readBusinessProgressRecord(
        pending.baseline.planDocId,
      );
      this.active();
      this.assertBaseline(read.snapshot.identity, read.digest, pending.baseline);
      await this.clean(pending.baseline.planDocId);
      await this.originalStage(pending, true);
      // Persist before the sole native dispatch. Any ambiguous storage/transport failure stops retries.
      const attempted = { ...pending, dispatched: true };
      this.pending = attempted;
      this.set({ disposition: 'unknown' });
      await this.persist(attempted);
      this.active();
      const result = await this.options.service.commitStage(pending.stageId);
      this.active();
      assert(
        result.stageId === pending.stageId &&
          result.status === 'completed' &&
          result.replayed !== true &&
          counter(result.revision) &&
          result.committed.length === 1 &&
          result.committed[0]?.fileId === pending.baseline.planDocId &&
          result.committed[0]?.fileType === 'md' &&
          result.committed[0]?.operation === 'update' &&
          result.committed[0]?.published === false,
        'Original commit acknowledgement is incomplete. Read the original receipt only.',
      );
      this.assertCommittedReceipt(
        result.committed[0]!.result,
        original.request,
        pending,
        result.revision,
      );
      this.set({ receipt: result, disposition: 'committed' });
      await this.confirm(result.revision, attempted);
    });
  }
  async readOriginalReceipt() {
    return this.action('receipt', async () => {
      const pending = this.pending;
      assert(pending?.dispatched, 'Only an already-dispatched original operation can be queried.');
      const stage = await this.originalStage(pending, false);
      const operationId = stage.request.operationId as string;
      const receipt = await this.options.backend.request<unknown>(
        `/app/workspace/${encodeURIComponent(this.options.owner.applicationId)}/operations/${encodeURIComponent(operationId)}`,
        { method: 'GET' },
      );
      this.active();
      assert(
        object(receipt) &&
          receipt.applicationId === this.options.owner.applicationId &&
          receipt.operationId === operationId &&
          receipt.generation === pending.baseline.expectedGeneration &&
          counter(receipt.currentRevision),
        'Original receipt identity is unavailable or mismatched.',
      );
      this.set({ receipt });
      if (receipt.status !== 'committed') {
        // A raw not-committed status alone is insufficient without the native fenced proof.
        this.set({ disposition: 'unknown' });
        return;
      }
      const result = receipt.result;
      assert(
        object(result) && counter(result.revision),
        'Original committed receipt is incomplete.',
      );
      this.assertCommittedReceipt(result, stage.request, pending, result.revision);
      this.set({ disposition: 'committed' });
      await this.confirm(result.revision, pending);
    });
  }
  private assertCommittedReceipt(
    raw: unknown,
    request: Record<string, unknown>,
    pending: Pending,
    revision: string,
  ) {
    assert(
      object(raw) &&
        raw.status === 'committed' &&
        raw.applicationId === this.options.owner.applicationId &&
        raw.operationId === request.operationId &&
        raw.transactionId === request.transactionId &&
        raw.generation === pending.baseline.expectedGeneration &&
        raw.revision === revision &&
        Array.isArray(raw.nodes) &&
        raw.nodes.length === 1 &&
        Array.isArray(raw.deletedNodeIds) &&
        raw.deletedNodeIds.length === 0,
      'The original committed receipt does not describe exactly this plan update.',
    );
    const op = (request.operations as Record<string, unknown>[])[0]!;
    const node = raw.nodes[0];
    assert(
      object(node) &&
        node.id === op.nodeId &&
        node.type === 'file' &&
        node.fileType === 'md' &&
        node.docType === 'plan' &&
        node.remoteId === pending.baseline.planDocId &&
        node.nodeRevision === revision &&
        node.contentRevision === revision,
      'The original receipt plan identity or revisions changed.',
    );
    if (raw.artifacts !== undefined)
      assert(
        Array.isArray(raw.artifacts) &&
          raw.artifacts.length === 1 &&
          object(raw.artifacts[0]) &&
          raw.artifacts[0].nodeId === op.nodeId &&
          raw.artifacts[0].remoteId === pending.baseline.planDocId &&
          raw.artifacts[0].fileType === 'md' &&
          raw.artifacts[0].moduleId === (op.draft as Record<string, unknown>).moduleId,
        'The receipt artifact belongs to a different plan or module.',
      );
  }
  private async confirm(revision: string, pending: Pending) {
    await this.persist({ ...pending, outcome: 'committed' });
    const read = await this.options.service.readBusinessProgressRecord(pending.baseline.planDocId);
    this.active();
    assert(
      read.snapshot.identity.applicationId === this.options.owner.applicationId &&
        read.snapshot.identity.planDocId === pending.baseline.planDocId &&
        read.snapshot.identity.generation === pending.baseline.expectedGeneration &&
        read.snapshot.identity.nodeRevision === revision &&
        read.snapshot.identity.contentRevision === revision &&
        read.digest === pending.sourceDigest,
      'The original receipt confirms a commit, but the current plan differs or its full readback is unavailable. Do not replay.',
    );
    await this.options.assertPlanBufferClean(pending.baseline.planDocId);
    this.active();
    await this.options.workspace.reconcileCommittedArtifacts([pending.baseline.planDocId]);
    this.active();
    this.set({ committedReadback: read.snapshot.identity });
  }
  async finish() {
    return this.action('load', async () => {
      assert(
        this.pending?.outcome === 'committed' && this.value.committedReadback,
        'Complete the original native readback before starting a new review.',
      );
      assert(this.options.persistence, 'Durable storage is unavailable.');
      await this.options.persistence.remove(JOURNAL_NAMESPACE, this.key);
      this.active();
      this.pending = undefined;
      this.set({
        plan: undefined,
        selectedPaths: [],
        review: undefined,
        verification: undefined,
        stage: undefined,
        disposition: undefined,
        receipt: undefined,
        committedReadback: undefined,
      });
    });
  }
}
