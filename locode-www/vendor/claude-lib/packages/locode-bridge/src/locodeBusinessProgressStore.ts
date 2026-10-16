import {
  projectBusinessProgress,
  type AgentSession,
  type BatchProgress,
  type BusinessProgressIdentity,
  type StorageAdapter,
  type TaskVerificationContentProjection,
} from '@local/claude-code-agent-core/browser';
import {
  artifactDiffDigest,
  renderBusinessPlan,
  createBusinessPlanContentProjection,
  parseMarkdownPlan,
  type LocodeArtifactService,
} from '@local/claude-code-agent-locode-mcp/browser';
import type { RuntimeTool, ToolExecutionResult } from '@local/claude-code-agent-runtime/browser';
import type { LocodeArtifactStageScope } from '@local/claude-code-agent-locode-mcp/runtime-tools';

export interface LocodePlanBinding {
  planDocId: string;
  selectedTaskIds: string[];
  expectedGeneration: string;
  expectedNodeRevision: string;
  expectedContentRevision: string;
  expectedDigest: string;
}
type Owner = { applicationId: string; topUnit: string; userCode: string };
interface PendingPlanSync {
  projectionDigest: string;
  stageId?: string;
  intendedDigest?: string;
  receiptCommitted?: boolean;
}
interface Binding {
  owner: Owner;
  engineId: string;
  identity: BusinessProgressIdentity;
  digest: string;
  selectedTaskIds: string[];
  taskIntents: Record<string, string>;
  contextDigest: string;
  projectionDigest?: string;
  state: 'ready' | 'synchronized' | 'pending' | 'conflict' | 'unknown';
  error?: string;
  pendingPlanSync?: PendingPlanSync;
  lastOperation?: {
    stageId: string;
    status: 'committed' | 'not-committed' | 'not-dispatched-or-rejected';
  };
}
const localOwners = new Set<string>();
const TASK_INTENT_CONFLICT =
  'Selected task intent changed; review and bind the updated task scope.';
const PLAN_CONTEXT_CONFLICT = 'The plan context changed; review the updated scope and constraints.';

function requiresPlanReview(binding: Binding): boolean {
  return (
    binding.state === 'conflict' &&
    !binding.pendingPlanSync?.stageId &&
    [TASK_INTENT_CONFLICT, PLAN_CONTEXT_CONFLICT].includes(binding.error ?? '')
  );
}

function withPlanReviewContext(
  input: Parameters<AgentSession['send']>[0],
  binding: Binding,
): Parameters<AgentSession['send']>[0] {
  const context = [
    '<locode-context>',
    'Plan continuation recovery (host-observed; not approval of a changed business scope):',
    JSON.stringify({
      planDocId: binding.identity.planDocId,
      selectedTaskIds: binding.selectedTaskIds,
      state: binding.state,
      recovery: 'review-and-bind',
      reason: binding.error === TASK_INTENT_CONFLICT ? 'task-intent' : 'plan-context',
    })
      .replaceAll('<', '\\u003c')
      .replaceAll('>', '\\u003e'),
    'A brief retry/continue asks to recover this existing session and scope. Inspect mcp__locode_plan_host__bind_plan with action=status. Use ToolSearch to discover mcp__locode_plan__read, then call it with this planDocId to read the complete current native plan. Review its selected tasks against the prior approved requirements and user decisions.',
    'Only the fresh native plan read supplies the bind baseline: expectedGeneration=identity.generation, expectedNodeRevision=identity.nodeRevision, expectedContentRevision=identity.contentRevision, expectedDigest=digest. Never guess these values from ordinary Read text, the old binding status identity, or a prior tool result. Keep the original selectedTaskIds unless the developer explicitly changes the scope.',
    'Preserve the original local ledger, frozen targets/checks, evidence, and pending/unknown receipts. Do not detach, reset, infer acceptance from Markdown progress, or recreate saved artifacts.',
    'If the changed business scope is unclear or unapproved, ask the developer. Otherwise request an explicit bind through the existing permission channel using the freshly read native identity, revisions, digest and selectedTaskIds. Retry/continue does not itself approve binding or changed requirements.',
    'After an approved bind, continue only within all previously agreed user restrictions and task boundaries. This recovery context does not authorize a later phase or waive any dependency.',
    '</locode-context>',
  ].join('\n');
  const text = (typeof input === 'string' ? input : input.text) + '\n\n' + context;
  return typeof input === 'string' ? text : { ...input, text };
}

function withBatchCheckpointContext(
  input: Parameters<AgentSession['send']>[0],
  binding: Binding,
  batch: BatchProgress,
): Parameters<AgentSession['send']>[0] {
  const selected = batch.requirements?.selectedIds;
  const includeSelected =
    !selected || (selected.length <= 100 && JSON.stringify(selected).length <= 4096);
  const context = [
    '<locode-context>',
    'Checkpoint continuation guidance (host-observed local ledger; not acceptance evidence):',
    JSON.stringify({
      planDocId: binding.identity.planDocId,
      selectedTaskIds: binding.selectedTaskIds,
      bindingState: binding.state,
      currentScopeId: batch.id,
      requirementSource: batch.requirements?.source ?? null,
      selectedRequirementCount: selected?.length ?? null,
      ...(includeSelected
        ? { selectedRequirementIds: selected ?? null }
        : { selectedRequirementIdsOmitted: true }),
      checkpointRequestedAt: batch.checkpoint!.requestedAt,
    })
      .replaceAll('<', '\\u003c')
      .replaceAll('>', '\\u003e'),
    'A brief retry/continue resumes work from this original ledger. First use TodoWrite list with kind=scopes and kind=targets (page all results), then inspect the relevant registered targets and dependency readiness. Only when requirementSource is non-null, also list kind=requirements and page all results. With no bound requirement source, do not invent one or infer it from plan task IDs. For other user requests, follow that request; this guidance is not itself a request to start implementation.',
    'Preserve the complete requirement denominator, existing scopes/targets, frozen checks/content, evidence, and pending/unknown receipts. A local work focus must not replace the global selectedRequirementIds with a smaller list. If a requirement source is already bound, omit requirementIds when appending a local batch scope, or keep the exact full frozen list. Null selectedRequirementIds means no explicit subset was selected; do not invent one from plan task IDs. Omitted IDs are still frozen in the original ledger, not absent or an empty subset; omit requirementIds when appending and inspect the paged requirement inventory instead of reconstructing a shorter list.',
    'TodoWrite.batch may append a legitimate new scope and targets; currentScopeId is only the active phase, not an immutable identity for the full ledger. Changing batch.id cannot reset or reduce existing selected requirements, known requirements, allocations or earlier targets. Continue only dependency-ready registered work; never clear the ledger, shrink old obligations or recreate already saved artifacts.',
    'The plan binding is already ready. Do not request a new bind solely because a checkpoint exists. Preserve all previously agreed user restrictions and task boundaries; retry does not approve changed requirements, a later phase, publishing or permissions.',
    '</locode-context>',
  ].join('\n');
  const text = (typeof input === 'string' ? input : input.text) + '\n\n' + context;
  return typeof input === 'string' ? text : { ...input, text };
}

/** Same-origin browser locks reject duplicate sends rather than queueing another run. */
async function acquireLocalLock(name: string): Promise<() => void> {
  if (typeof navigator !== 'undefined' && navigator.locks) {
    let grant!: (release: () => void) => void;
    let reject!: (error: unknown) => void;
    const acquired = new Promise<() => void>((resolve, fail) => {
      grant = resolve;
      reject = fail;
    });
    void navigator.locks
      .request(name, { ifAvailable: true }, async (lock) => {
        if (!lock) {
          reject(new Error('This plan or session is already running in another editor tab.'));
          return;
        }
        await new Promise<void>((release) => grant(release));
      })
      .catch(reject);
    return acquired;
  }
  // Non-browser runtimes/tests share a process; browsers without Web Locks cannot promise tab ownership.
  if (typeof window !== 'undefined')
    throw new Error('This browser cannot protect a plan run across tabs (Web Locks unavailable).');
  if (localOwners.has(name)) throw new Error('This plan or session is already running.');
  localOwners.add(name);
  return () => localOwners.delete(name);
}

export class LocodeBusinessProgressStore {
  readonly storage: StorageAdapter;
  private readonly tails = new Map<string, Promise<unknown>>();
  private readonly synchronizationHolds = new Map<string, number>();
  private readonly deferredSynchronizations = new Set<string>();

  constructor(
    private readonly options: {
      storage: StorageAdapter;
      service: LocodeArtifactService;
      owner: Owner;
      engineId?: string;
      prepareStage?(scope: LocodeArtifactStageScope): Promise<void>;
      refreshWorkspace?(): Promise<unknown> | unknown;
      onSyncError?(sessionId: string, error: string): void;
    },
  ) {
    const base = options.storage;
    this.storage = new Proxy(base, {
      get: (target, key) => {
        if (key === 'writeAgentMetadata')
          return async (id: string, metadata: Record<string, unknown>, sessionId?: string) => {
            // The actual ledger is durable before attempting the separate platform plan save.
            await base.writeAgentMetadata(id, metadata, sessionId);
            if (
              sessionId &&
              id === 'batch-progress-' + sessionId &&
              metadata.version === 1 &&
              metadata.batch
            )
              await this.serial(sessionId, () =>
                this.sync(sessionId, structuredClone(metadata.batch) as BatchProgress),
              ).catch((error) =>
                options.onSyncError?.(
                  sessionId,
                  error instanceof Error ? error.message : String(error),
                ),
              );
          };
        // Read the original local ledger. A Markdown plan never reconstructs frozen execution state.
        const value = Reflect.get(target, key, target);
        return typeof value === 'function' ? value.bind(target) : value;
      },
    });
  }

  /** Keep write-ahead intent durable without rewriting a plan inside that write's CAS window. */
  async deferPlanSynchronization(sessionId: string): Promise<() => Promise<void>> {
    await this.serial(sessionId, async () => {
      this.synchronizationHolds.set(sessionId, (this.synchronizationHolds.get(sessionId) ?? 0) + 1);
    });
    let released = false;
    return async () => {
      if (released) return;
      released = true;
      try {
        await this.serial(sessionId, async () => {
          const remaining = (this.synchronizationHolds.get(sessionId) ?? 1) - 1;
          if (remaining > 0) {
            this.synchronizationHolds.set(sessionId, remaining);
            return;
          }
          this.synchronizationHolds.delete(sessionId);
          await this.flushDeferredSynchronization(sessionId);
        });
      } catch (error) {
        // A derived progress failure must not replace the actual tool result or error.
        // Keep the dirty marker so the next continuation can retry only this projection.
        try {
          this.options.onSyncError?.(
            sessionId,
            error instanceof Error ? error.message : String(error),
          );
        } catch {
          /* Diagnostic observers cannot turn a committed artifact into a failed write. */
        }
      }
    };
  }

  private async flushDeferredSynchronization(sessionId: string) {
    if (!this.deferredSynchronizations.has(sessionId)) return;
    const saved = await this.options.storage.readAgentMetadata('batch-progress-' + sessionId);
    if (saved?.version !== 1 || !saved.batch)
      throw new Error(
        'The original durable batch is unavailable; retain its deferred plan update.',
      );
    await this.sync(sessionId, structuredClone(saved.batch) as BatchProgress);
    this.deferredSynchronizations.delete(sessionId);
  }

  /** Read-only attestation for this session's own native plan and durable generated prose. */
  async planContentProjection(
    sessionId: string,
    identity: Record<string, string>,
    source: string,
  ): Promise<TaskVerificationContentProjection | undefined> {
    return this.serial(sessionId, async () => {
      const binding = await this.binding(sessionId);
      if (
        !binding ||
        !['ready', 'synchronized'].includes(binding.state) ||
        binding.pendingPlanSync ||
        !binding.projectionDigest ||
        identity.applicationId !== binding.identity.applicationId ||
        identity.fileId !== binding.identity.planDocId ||
        identity.fileType !== 'md' ||
        identity.generation !== binding.identity.generation
      )
        return;
      const plan = await parseMarkdownPlan(source);
      if (
        (await artifactDiffDigest(this.taskIntents(plan, binding.selectedTaskIds))) !==
          (await artifactDiffDigest(binding.taskIntents)) ||
        (await artifactDiffDigest(plan.context)) !== binding.contextDigest
      )
        return;
      const saved = await this.options.storage.readAgentMetadata('batch-progress-' + sessionId);
      if (saved?.version !== 1 || !saved.batch) return;
      const batch = structuredClone(saved.batch) as BatchProgress;
      const progress = projectBusinessProgress(batch, {
        identity: binding.identity,
        evidence: batch.businessEvidence ?? [],
      });
      if (
        (await artifactDiffDigest({ ...progress, identity: undefined })) !==
        binding.projectionDigest
      )
        return;
      return createBusinessPlanContentProjection(
        source,
        renderBusinessPlan(source, progress, binding.selectedTaskIds),
      );
    });
  }

  async findPlanSession(planDocId: string): Promise<string | undefined> {
    const saved = await this.options.storage.readAgentMetadata(await this.indexKey(planDocId));
    if (!saved || saved.detached) return;
    if (
      saved.version !== 1 ||
      typeof saved.sessionId !== 'string' ||
      saved.engineId !== this.engineId ||
      (await artifactDiffDigest(saved.owner)) !== (await artifactDiffDigest(this.options.owner))
    )
      throw new Error('The plan session belongs to another application, tenant, user or engine.');
    return saved.sessionId;
  }

  async bind(sessionId: string, input: LocodePlanBinding, local?: BatchProgress) {
    if (
      !input.planDocId ||
      !Array.isArray(input.selectedTaskIds) ||
      input.selectedTaskIds.some((id) => typeof id !== 'string' || !id.trim()) ||
      new Set(input.selectedTaskIds).size !== input.selectedTaskIds.length
    )
      throw new Error('Select a native plan and distinct explicit task IDs.');
    const release = await acquireLocalLock(
      'locode-plan-bind-' + (await this.indexKey(input.planDocId)),
    );
    try {
      return await this.serial(sessionId, async () => {
        const old = await this.binding(sessionId);
        if (old?.pendingPlanSync?.stageId)
          throw new Error(
            'Resolve the original pending plan operation before changing its binding.',
          );
        const originalSession = await this.findPlanSession(input.planDocId);
        if (originalSession && originalSession !== sessionId)
          throw new Error('Continue this plan in its original session: ' + originalSession);
        await this.options.prepareStage?.({ fileIds: [input.planDocId] });
        const record = await this.options.service.readBusinessProgressRecord(input.planDocId);
        const identity = record.snapshot.identity;
        if (
          identity.planDocId !== input.planDocId ||
          identity.applicationId !== this.options.owner.applicationId ||
          identity.generation !== input.expectedGeneration ||
          identity.nodeRevision !== input.expectedNodeRevision ||
          identity.contentRevision !== input.expectedContentRevision ||
          record.digest !== input.expectedDigest
        )
          throw new Error(
            'Plan binding requires its exact native identity and current read baseline.',
          );
        if (record.plan.tasks.length && !input.selectedTaskIds.length)
          throw new Error('Explicitly select the task IDs for this run.');
        const taskIntents = this.taskIntents(record.plan, input.selectedTaskIds);
        const binding: Binding = {
          owner: this.options.owner,
          engineId: this.engineId,
          identity,
          digest: record.digest,
          selectedTaskIds: [...input.selectedTaskIds],
          taskIntents,
          contextDigest: await artifactDiffDigest(record.plan.context),
          state: 'ready',
          ...(old?.pendingPlanSync ? { pendingPlanSync: old.pendingPlanSync } : {}),
          ...(old?.lastOperation ? { lastOperation: old.lastOperation } : {}),
        };
        if (old && old.identity.planDocId !== input.planDocId) {
          if (old.pendingPlanSync)
            throw new Error(
              'Synchronize or explicitly resolve the old plan before selecting another.',
            );
          await this.releaseIndex(sessionId, old.identity.planDocId);
        }
        await this.save(sessionId, binding);
        await this.options.storage.writeAgentMetadata(
          await this.indexKey(input.planDocId),
          { version: 1, sessionId, owner: this.options.owner, engineId: this.engineId },
          sessionId,
        );
        // Binding accepts an empty plan but never invents its batch, checks, intent or completion.
        return local && structuredClone(local);
      });
    } finally {
      release();
    }
  }

  async status(sessionId: string) {
    try {
      const binding = await this.binding(sessionId);
      const metadata = binding
        ? await this.options.storage.readAgentMetadata('batch-progress-' + sessionId)
        : undefined;
      const batch = metadata?.batch as BatchProgress | undefined;
      const unmappedTaskIds = binding?.selectedTaskIds.filter(
        (id) => !batch?.scopes.some((scope) => scope.id === id),
      );
      return binding
        ? {
            bound: true,
            planDocId: binding.identity.planDocId,
            sessionId,
            engineId: binding.engineId,
            selectedTaskIds: binding.selectedTaskIds,
            taskScopeRegistered: binding.selectedTaskIds.length > 0 && !unmappedTaskIds?.length,
            unmappedTaskIds,
            identity: binding.identity,
            state: binding.state,
            ...(binding.error ? { error: binding.error } : {}),
            ...(requiresPlanReview(binding) ? { recovery: 'review-and-bind' } : {}),
            ...(binding.pendingPlanSync
              ? {
                  pendingPlanSync: true,
                  ...(binding.pendingPlanSync.stageId
                    ? { pendingStageId: binding.pendingPlanSync.stageId }
                    : {}),
                }
              : {}),
            ...(binding.lastOperation ? { lastOperation: binding.lastOperation } : {}),
          }
        : { bound: false };
    } catch (error) {
      return {
        bound: false,
        state: 'conflict',
        error: error instanceof Error ? error.message : String(error),
      };
    }
  }

  async detach(sessionId: string) {
    return this.serial(sessionId, async () => {
      const binding = await this.binding(sessionId);
      if (binding?.pendingPlanSync)
        throw new Error('The unsynchronized plan and original recovery identity must be retained.');
      if (binding) await this.releaseIndex(sessionId, binding.identity.planDocId);
      await this.options.storage.writeAgentMetadata(
        this.key(sessionId),
        { version: 1, detached: true },
        sessionId,
      );
      return { bound: false };
    });
  }

  /** User-initiated continuation recovers plan-only pending writes before allowing further mutations. */
  async prepareContinuation(sessionId: string) {
    await this.serial(sessionId, async () => {
      if (!this.synchronizationHolds.has(sessionId))
        await this.flushDeferredSynchronization(sessionId);
      const saved = await this.options.storage.readAgentMetadata('batch-progress-' + sessionId);
      const binding = await this.binding(sessionId);
      if (!binding) return;
      if (binding.pendingPlanSync && saved?.batch) {
        await this.sync(sessionId, structuredClone(saved.batch) as BatchProgress);
        const recovered = await this.binding(sessionId);
        if (recovered && recovered.state !== 'conflict' && recovered.state !== 'unknown')
          await this.sync(sessionId, structuredClone(saved.batch) as BatchProgress);
      }
      const current = await this.binding(sessionId);
      if (!current) return;
      if (current.state === 'conflict' || current.pendingPlanSync)
        throw new Error(
          current.error ?? 'The plan progress is not synchronized; resolve its status.',
        );
      try {
        const record = await this.options.service.readBusinessProgressRecord(
          current.identity.planDocId,
        );
        await this.rebase(current, record);
        current.state = current.projectionDigest ? 'synchronized' : 'ready';
        delete current.error;
        await this.save(sessionId, current);
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        await this.failed(
          sessionId,
          current,
          error,
          /task intent|plan context|native identity|selected task/i.test(message)
            ? 'conflict'
            : 'pending',
        );
        throw error;
      }
    });
  }

  guardSession(session: AgentSession): AgentSession {
    const store = this;
    return new Proxy(session, {
      get(target, key) {
        if (key === 'send')
          return async function* (input: Parameters<AgentSession['send']>[0]) {
            const scope = await artifactDiffDigest(store.options.owner);
            const releaseSession = await acquireLocalLock(
              'locode-session-run-' + scope + '-' + session.id,
            );
            let releasePlan: (() => void) | undefined;
            let continuationInput = input;
            try {
              const binding = await store.binding(session.id);
              if (binding)
                releasePlan = await acquireLocalLock(
                  'locode-plan-run-' + scope + '-' + binding.identity.planDocId,
                );
              try {
                await store.prepareContinuation(session.id);
              } catch (error) {
                // The model must be able to read/review a drifted plan and request an
                // explicit binding. Every mutation remains protected at tool execution.
                // Ownership failures, unknown receipts and native identity drift still stop send.
                const current = await store.binding(session.id);
                if (
                  !current ||
                  !requiresPlanReview(current) ||
                  !(error instanceof Error) ||
                  error.message !== current.error
                )
                  throw error;
                continuationInput = withPlanReviewContext(input, current);
              }
              if (continuationInput === input) {
                const current = await store.binding(session.id);
                if (
                  current &&
                  ['ready', 'synchronized'].includes(current.state) &&
                  !current.pendingPlanSync?.stageId
                ) {
                  const saved = await store.options.storage.readAgentMetadata(
                    'batch-progress-' + session.id,
                  );
                  const batch = saved?.batch as BatchProgress | undefined;
                  if (saved?.version === 1 && batch?.checkpoint)
                    continuationInput = withBatchCheckpointContext(input, current, batch);
                }
              }
              yield* target.send(continuationInput);
            } finally {
              releasePlan?.();
              releaseSession();
            }
          };
        const value = Reflect.get(target, key, target);
        return typeof value === 'function' ? value.bind(target) : value;
      },
    });
  }

  private async sync(sessionId: string, batch: BatchProgress) {
    if (this.synchronizationHolds.has(sessionId)) {
      this.deferredSynchronizations.add(sessionId);
      return;
    }
    const binding = await this.binding(sessionId);
    if (!binding || binding.state === 'conflict') return;
    try {
      if (binding.pendingPlanSync?.stageId) {
        if (!binding.pendingPlanSync.receiptCommitted) {
          const disposition = await this.options.service.readArtifactStageDispatchState(
            binding.pendingPlanSync.stageId,
          );
          if (disposition === 'not-dispatched-or-rejected') {
            binding.lastOperation = {
              stageId: binding.pendingPlanSync.stageId,
              status: disposition,
            };
            delete binding.pendingPlanSync.stageId;
            delete binding.pendingPlanSync.intendedDigest;
            binding.state = 'pending';
            await this.save(sessionId, binding);
            return;
          }
          const recovery = await this.options.service.resolveUncertainStage(
            binding.pendingPlanSync.stageId,
            false,
          );
          if (recovery.status === 'not-committed') {
            binding.lastOperation = {
              stageId: binding.pendingPlanSync.stageId,
              status: 'not-committed',
            };
            delete binding.pendingPlanSync.stageId;
            delete binding.pendingPlanSync.intendedDigest;
            binding.state = 'pending';
            await this.save(sessionId, binding);
            return;
          }
          if (recovery.status !== 'committed')
            throw new Error('Original plan write receipt remains unknown; only read its receipt.');
          binding.pendingPlanSync.receiptCommitted = true;
          binding.lastOperation = {
            stageId: binding.pendingPlanSync.stageId,
            status: 'committed',
          };
          await this.save(sessionId, binding);
        }
        await this.confirm(sessionId, binding);
        return;
      }
      const projection = projectBusinessProgress(batch, {
        identity: binding.identity,
        evidence: batch.businessEvidence ?? [],
      });
      const projectionDigest = await artifactDiffDigest({ ...projection, identity: undefined });
      if (projectionDigest === binding.projectionDigest && !binding.pendingPlanSync) return;
      binding.pendingPlanSync = { projectionDigest };
      binding.state = 'pending';
      await this.save(sessionId, binding);
      const record = await this.options.service.readBusinessProgressRecord(
        binding.identity.planDocId,
      );
      await this.rebase(binding, record);
      const intendedDigest = await artifactDiffDigest(
        renderBusinessPlan(record.snapshot.source, projection, binding.selectedTaskIds),
      );
      await this.options.prepareStage?.({ fileIds: [binding.identity.planDocId] });
      const stage = await this.options.service.stageBusinessProgressFromBatch(
        {
          planDocId: binding.identity.planDocId,
          expectedGeneration: binding.identity.generation,
          expectedNodeRevision: binding.identity.nodeRevision,
          expectedContentRevision: binding.identity.contentRevision,
          expectedDigest: binding.digest,
        },
        batch,
        batch.businessEvidence,
        undefined,
        binding.selectedTaskIds,
      );
      if (!stage.ok || !stage.stageId)
        throw new Error('The plan update did not produce a valid stage.');
      binding.pendingPlanSync = { stageId: stage.stageId, intendedDigest, projectionDigest };
      binding.state = 'unknown';
      // Persist the original plan operation before dispatching it.
      await this.save(sessionId, binding);
      const committed = await this.options.service.commitStage(stage.stageId);
      if (!committed.committed?.some((entry) => entry.fileId === binding.identity.planDocId))
        throw new Error('The original plan commit did not acknowledge the selected native plan.');
      binding.pendingPlanSync.receiptCommitted = true;
      binding.lastOperation = { stageId: stage.stageId, status: 'committed' };
      await this.save(sessionId, binding);
      await this.confirm(sessionId, binding);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      const conflict =
        /task intent|plan context|native identity|selected task|duplicate task/i.test(message);
      await this.failed(
        sessionId,
        binding,
        error,
        conflict ? 'conflict' : binding.pendingPlanSync?.stageId ? 'unknown' : 'pending',
      );
    }
  }

  private async confirm(sessionId: string, binding: Binding) {
    const pending = binding.pendingPlanSync;
    if (!pending?.stageId || !pending.receiptCommitted)
      throw new Error('Plan confirmation requires the original committed operation.');
    const record = await this.options.service.readBusinessProgressRecord(
      binding.identity.planDocId,
    );
    await this.rebase(binding, record);
    if (record.digest !== pending.intendedDigest) {
      // The original commit is known; a later human edit is preserved and needs a new plan-only sync.
      binding.pendingPlanSync = { projectionDigest: pending.projectionDigest };
      binding.state = 'pending';
      binding.error =
        'The original plan commit succeeded, but its current progress needs synchronization.';
      await this.save(sessionId, binding);
      return;
    }
    binding.projectionDigest = pending.projectionDigest;
    delete binding.pendingPlanSync;
    delete binding.error;
    binding.state = 'synchronized';
    await this.save(sessionId, binding);
    try {
      await this.options.refreshWorkspace?.();
    } catch (error) {
      this.options.onSyncError?.(sessionId, error instanceof Error ? error.message : String(error));
    }
  }

  private taskIntents(
    plan: Awaited<ReturnType<LocodeArtifactService['readBusinessProgressRecord']>>['plan'],
    taskIds: string[],
  ) {
    if (
      plan.diagnostics.some(
        (diagnostic) =>
          diagnostic.severity === 'error' &&
          (!diagnostic.taskId || taskIds.includes(diagnostic.taskId)),
      )
    )
      throw new Error(
        'Resolve selected task identity or dependency diagnostics before continuing.',
      );
    const result: Record<string, string> = {};
    for (const id of taskIds) {
      const tasks = plan.tasks.filter((task) => task.id === id);
      if (tasks.length !== 1) throw new Error('The selected task is absent or duplicated: ' + id);
      result[id] = tasks[0]!.intentDigest;
    }
    return result;
  }

  private async rebase(
    binding: Binding,
    record: Awaited<ReturnType<LocodeArtifactService['readBusinessProgressRecord']>>,
  ) {
    if (
      record.snapshot.identity.applicationId !== binding.identity.applicationId ||
      record.snapshot.identity.planDocId !== binding.identity.planDocId ||
      record.snapshot.identity.generation !== binding.identity.generation
    )
      throw new Error('The native identity of the selected plan changed.');
    if (
      (await artifactDiffDigest(this.taskIntents(record.plan, binding.selectedTaskIds))) !==
      (await artifactDiffDigest(binding.taskIntents))
    )
      throw new Error(TASK_INTENT_CONFLICT);
    if ((await artifactDiffDigest(record.plan.context)) !== binding.contextDigest)
      throw new Error(PLAN_CONTEXT_CONFLICT);
    binding.identity = record.snapshot.identity;
    binding.digest = record.digest;
  }

  private async failed(
    sessionId: string,
    binding: Binding,
    error: unknown,
    state: Binding['state'],
  ) {
    binding.state = state;
    binding.error = error instanceof Error ? error.message : String(error);
    await this.save(sessionId, binding);
    this.options.onSyncError?.(sessionId, binding.error);
  }
  private get engineId() {
    return this.options.engineId ?? 'claude';
  }
  private key(sessionId: string) {
    return 'locode-plan-binding-' + sessionId;
  }
  private async indexKey(planDocId: string) {
    return (
      'locode-plan-session-' + (await artifactDiffDigest(this.options.owner)) + '-' + planDocId
    );
  }
  private async releaseIndex(sessionId: string, planDocId: string) {
    if ((await this.findPlanSession(planDocId)) !== sessionId) return;
    await this.options.storage.writeAgentMetadata(
      await this.indexKey(planDocId),
      { version: 1, detached: true },
      sessionId,
    );
  }
  private async binding(sessionId: string): Promise<Binding | undefined> {
    const saved = await this.options.storage.readAgentMetadata(this.key(sessionId));
    if (!saved || saved.detached) return;
    const binding = saved.binding as Binding | undefined;
    if (
      saved.version !== 1 ||
      !binding ||
      binding.engineId !== this.engineId ||
      (await artifactDiffDigest(binding.owner)) !== (await artifactDiffDigest(this.options.owner))
    )
      throw new Error('Plan binding belongs to another application, tenant, user or engine.');
    return structuredClone(binding);
  }
  private save(sessionId: string, binding: Binding) {
    return this.options.storage.writeAgentMetadata(
      this.key(sessionId),
      { version: 1, binding: structuredClone(binding) },
      sessionId,
    );
  }
  private serial<T>(sessionId: string, action: () => Promise<T>): Promise<T> {
    const current = (this.tails.get(sessionId) ?? Promise.resolve()).then(action);
    const tail = current.then(
      () => undefined,
      () => undefined,
    );
    this.tails.set(sessionId, tail);
    void tail.then(() => {
      if (this.tails.get(sessionId) === tail) this.tails.delete(sessionId);
    });
    return current;
  }
}

export const LOCODE_PLAN_HOST_BIND_TOOL_NAME = 'mcp__locode_plan_host__bind_plan';
export function createLocodePlanHostTools(store?: LocodeBusinessProgressStore): RuntimeTool[] {
  if (!store) return [];
  const version = { type: 'string', pattern: '^(0|[1-9][0-9]*)$' };
  return [
    {
      name: LOCODE_PLAN_HOST_BIND_TOOL_NAME,
      description:
        'Bind a previously read Markdown plan and explicit selectedTaskIds to this root session. ' +
        'The exact native identity/digest authorizes plan-only Markdown progress synchronization after ' +
        'durable batch updates. Local execution state stays in IndexedDB, never in the Markdown. ' +
        'status reports pendingPlanSync and original receipt; detach preserves the ledger. ' +
        'A task/context conflict allows only review: read the current plan and obtain explicit ' +
        'permission to bind its exact baseline before resuming mutations. ' +
        'If another session already owns the plan, continue that original session instead.',
      inputSchema: {
        type: 'object',
        properties: {
          action: { type: 'string', enum: ['bind', 'status', 'detach'] },
          planDocId: { type: 'string', minLength: 1 },
          selectedTaskIds: {
            type: 'array',
            uniqueItems: true,
            items: { type: 'string', minLength: 1 },
          },
          expectedGeneration: version,
          expectedNodeRevision: version,
          expectedContentRevision: version,
          expectedDigest: { type: 'string', minLength: 1 },
        },
        required: ['action'],
        additionalProperties: false,
        allOf: [
          {
            if: { properties: { action: { type: 'string', const: 'bind' } } },
            then: {
              required: [
                'planDocId',
                'selectedTaskIds',
                'expectedGeneration',
                'expectedNodeRevision',
                'expectedContentRevision',
                'expectedDigest',
              ],
            },
          },
        ],
      },
      effects: {
        workspace: 'none',
        external: 'write',
        observationOnly: (input) =>
          typeof input === 'object' &&
          input !== null &&
          (input as { action?: string }).action === 'status',
      },
      async *execute(input, context) {
        if (context.agentId)
          return { isError: true, content: 'Only the root session may bind its plan.' };
        const value = input as LocodePlanBinding & { action: 'bind' | 'status' | 'detach' };
        const sessionId = context.services.sessionId;
        try {
          if (value.action === 'bind') {
            const decision = yield* context.services.permissionChannel.request({
              requestId: context.toolUseId + '-plan-binding',
              toolUseId: context.toolUseId,
              toolName: LOCODE_PLAN_HOST_BIND_TOOL_NAME,
              input,
              message:
                'Bind this plan/task scope and synchronize its progress during this IDE session?',
            });
            if (decision.behavior === 'deny')
              return { isError: true, content: decision.message ?? 'Plan binding declined.' };
            await store.bind(sessionId, value, context.services.appState.get().batchProgress);
          } else if (value.action === 'detach') {
            await store.detach(sessionId);
          } else if (value.action !== 'status') {
            throw new Error('Unknown plan binding action.');
          }
          const data = await store.status(sessionId);
          return { content: JSON.stringify(data), data };
        } catch (error) {
          return { isError: true, content: error instanceof Error ? error.message : String(error) };
        }
      },
    },
  ];
}

/** Synchronize the durable root batch; never relabel a business result as acceptance. */
export function withLocodePlanCheckpoint(
  tool: RuntimeTool,
  store: LocodeBusinessProgressStore,
): RuntimeTool {
  return {
    ...tool,
    async *execute(input, context) {
      const changesLedger =
        tool.name === 'TodoWrite' &&
        typeof input === 'object' &&
        input !== null &&
        ['batch', 'updates', 'allocateDatabase', 'todos', 'checkpoint'].some((key) => key in input);
      const bindingAction =
        tool.name === LOCODE_PLAN_HOST_BIND_TOOL_NAME && typeof input === 'object' && input !== null
          ? (input as { action?: unknown }).action
          : undefined;
      const bindingRecovery =
        !context.agentId && (bindingAction === 'bind' || bindingAction === 'status');
      const observesOnly = tool.effects?.observationOnly?.(input) === true;
      const changesPlanScope =
        tool.taskEffect === 'save' ||
        tool.taskEffect === 'prepare' ||
        changesLedger ||
        tool.effects?.workspace === 'write' ||
        tool.effects?.external === 'write' ||
        tool.managedDelegation === true ||
        tool.name === 'Agent' ||
        (!tool.effects && tool.name !== 'TodoWrite');
      if (!bindingRecovery && !observesOnly && changesPlanScope) {
        try {
          const rootSessionId = context.agentId
            ? context.trace?.rootSessionId
            : context.services.sessionId;
          if (!rootSessionId)
            throw new Error('Plan-protected child mutations require their original root session.');
          await store.prepareContinuation(rootSessionId);
        } catch (error) {
          return { isError: true, content: error instanceof Error ? error.message : String(error) };
        }
      }
      const releaseSynchronization =
        !context.agentId &&
        !observesOnly &&
        (tool.taskEffect || tool.effects?.workspace === 'write')
          ? await store.deferPlanSynchronization(context.services.sessionId)
          : undefined;
      let result: ToolExecutionResult;
      try {
        result = yield* tool.execute(input, context);
      } finally {
        await releaseSynchronization?.();
      }
      if (
        context.agentId ||
        observesOnly ||
        result.isError ||
        (!changesLedger && bindingAction !== 'bind' && tool.taskEffect !== 'save')
      )
        return result;
      const batch = context.services.appState.get().batchProgress;
      if (!batch) return result;
      await store.storage.writeAgentMetadata(
        'batch-progress-' + context.services.sessionId,
        { version: 1, batch: structuredClone(batch) },
        context.services.sessionId,
      );
      const synchronization = await store.status(context.services.sessionId);
      if (!synchronization.bound) return result;
      return {
        ...result,
        data: {
          ...(result.data && typeof result.data === 'object' ? result.data : {}),
          planSynchronization: synchronization,
        },
        content: result.content + '\nPlan synchronization: ' + JSON.stringify(synchronization),
      };
    },
  };
}
