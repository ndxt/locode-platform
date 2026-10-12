import {
  businessProgressToBatch,
  projectBusinessProgress,
  type BatchProgress,
  type BusinessProgressIdentity,
  type BusinessProgressEvidence,
  type StorageAdapter,
} from '@local/claude-code-agent-core/browser';
import {
  artifactDiffDigest,
  renderBusinessPlan,
  type LocodeArtifactService,
} from '@local/claude-code-agent-locode-mcp/browser';
import type { RuntimeTool } from '@local/claude-code-agent-runtime/browser';
import type { LocodeArtifactStageScope } from '@local/claude-code-agent-locode-mcp/runtime-tools';

export interface LocodeProgressPlanBinding {
  planDocId: string;
  expectedGeneration: string;
  expectedNodeRevision: string;
  expectedContentRevision: string;
  expectedDigest: string;
}
interface Binding {
  owner: { applicationId: string; topUnit: string; userCode: string };
  identity: BusinessProgressIdentity;
  digest: string;
  projectionDigest?: string;
  state: 'ready' | 'synchronized' | 'conflict' | 'unknown';
  error?: string;
  pending?: { stageId: string; intendedDigest: string; projectionDigest: string };
  lastOperation?: {
    stageId: string;
    status: 'committed' | 'not-committed' | 'not-dispatched-or-rejected';
  };
}

/** Decorates the existing session checkpoint storage; there is still only one batch ledger. */
export class LocodeBusinessProgressStore {
  readonly storage: StorageAdapter;
  private readonly tails = new Map<string, Promise<unknown>>();

  constructor(
    private readonly options: {
      storage: StorageAdapter;
      service: LocodeArtifactService;
      owner: Binding['owner'];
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
            await base.writeAgentMetadata(id, metadata, sessionId);
            if (
              sessionId &&
              id === `batch-progress-${sessionId}` &&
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
        if (key === 'readAgentMetadata')
          return async (id: string) => {
            const saved = await base.readAgentMetadata(id);
            if (!id.startsWith('batch-progress-')) return saved;
            if (saved && saved.version !== 1) return saved;
            const sessionId = id.slice('batch-progress-'.length);
            return this.serial(sessionId, async () => {
              const binding = await this.binding(sessionId);
              if (!binding || binding.pending) return saved;
              try {
                const record = await options.service.readBusinessProgressRecord(
                  binding.identity.planDocId,
                );
                this.assertBaseline(binding, record.snapshot.identity, record.digest);
                if (!record.progress) return saved;
                const remote = businessProgressToBatch(record.progress);
                const merged = await mergeBusinessBatches(
                  saved?.batch as BatchProgress | undefined,
                  remote,
                );
                return { version: 1, batch: merged };
              } catch (error) {
                await this.failed(sessionId, binding, error, 'conflict');
                return saved;
              }
            });
          };
        const value = Reflect.get(target, key, target);
        return typeof value === 'function' ? value.bind(target) : value;
      },
    });
  }

  async bind(sessionId: string, input: LocodeProgressPlanBinding, local?: BatchProgress) {
    return this.serial(sessionId, async () => {
      const old = await this.binding(sessionId);
      if (old?.pending)
        throw new Error('Resolve the pending plan operation before changing its binding.');
      await this.options.prepareStage?.({ fileIds: [input.planDocId] });
      const record = await this.options.service.readBusinessProgressRecord(input.planDocId);
      const identity = record.snapshot.identity;
      if (
        identity.applicationId !== this.options.owner.applicationId ||
        identity.generation !== input.expectedGeneration ||
        identity.nodeRevision !== input.expectedNodeRevision ||
        identity.contentRevision !== input.expectedContentRevision ||
        record.digest !== input.expectedDigest
      )
        throw new Error(
          'Plan binding requires the exact application, generation and document read baseline.',
        );
      const remote = record.progress ? businessProgressToBatch(record.progress) : undefined;
      const batch = remote
        ? await mergeBusinessBatches(local, remote)
        : local && structuredClone(local);
      if (!batch)
        throw new Error('Initialize a complete batch scope before binding an empty plan.');
      if (
        batch.items.some(
          (item) =>
            item.path.endsWith('/' + input.planDocId + '.md') ||
            item.path === input.planDocId + '.md',
        )
      )
        throw new Error('The shared progress document cannot verify itself as a batch target.');
      await this.save(sessionId, {
        owner: this.options.owner,
        identity,
        digest: record.digest,
        state: 'ready',
        ...(old?.lastOperation ? { lastOperation: old.lastOperation } : {}),
      });
      return batch;
    });
  }

  async status(sessionId: string) {
    let binding: Binding | undefined;
    try {
      binding = await this.binding(sessionId);
    } catch (error) {
      return {
        bound: false,
        state: 'conflict',
        error: error instanceof Error ? error.message : String(error),
        automaticRetryAllowed: false,
      };
    }
    return binding
      ? {
          bound: true,
          planDocId: binding.identity.planDocId,
          identity: binding.identity,
          state: binding.state,
          ...(binding.error ? { error: binding.error } : {}),
          ...(binding.pending ? { pendingStageId: binding.pending.stageId } : {}),
          ...(binding.lastOperation ? { lastOperation: binding.lastOperation } : {}),
          automaticRetryAllowed: false,
        }
      : { bound: false };
  }

  async detach(sessionId: string) {
    return this.serial(sessionId, async () => {
      if ((await this.binding(sessionId))?.pending)
        throw new Error(
          'An uncertain plan operation must retain its binding and recovery identity.',
        );
      await this.options.storage.writeAgentMetadata(
        this.key(sessionId),
        { version: 1, detached: true },
        sessionId,
      );
      return { bound: false };
    });
  }

  private async sync(sessionId: string, batch: BatchProgress) {
    const binding = await this.binding(sessionId);
    if (!binding || binding.state === 'conflict') return;
    try {
      if (binding.pending) {
        const disposition = await this.options.service.readArtifactStageDispatchState(
          binding.pending.stageId,
        );
        if (disposition === 'not-dispatched-or-rejected') {
          binding.lastOperation = { stageId: binding.pending.stageId, status: disposition };
          delete binding.pending;
          await this.failed(
            sessionId,
            binding,
            new Error(
              'Plan stage was not dispatched or was explicitly rejected; read and bind a reviewed new baseline.',
            ),
            'conflict',
          );
          return;
        }
        // This API is receipt-only unless explicitly passed confirmResolve=true.
        const recovery = await this.options.service.resolveUncertainStage(
          binding.pending.stageId,
          false,
        );
        if (recovery.status === 'not-committed') {
          binding.lastOperation = { stageId: binding.pending.stageId, status: 'not-committed' };
          delete binding.pending;
          await this.failed(
            sessionId,
            binding,
            new Error(
              'Native receipt proves the original plan operation was not committed; review and explicitly bind a new baseline.',
            ),
            'conflict',
          );
          return;
        }
        if (recovery.status !== 'committed') {
          await this.failed(
            sessionId,
            binding,
            new Error('Plan write receipt is unresolved; review the retained stage.'),
            'unknown',
          );
          return;
        }
        await this.confirm(sessionId, binding);
        return;
      }
      const record = await this.options.service.readBusinessProgressRecord(
        binding.identity.planDocId,
      );
      this.assertBaseline(binding, record.snapshot.identity, record.digest);
      const evidence = mergeProgressEvidence(
        record.progress?.targets.flatMap((target) =>
          target.evidence.map((entry) => ({ ...entry, historical: true as const })),
        ) ?? [],
        batch.businessEvidence ?? [],
      );
      const projection = projectBusinessProgress(batch, {
        identity: record.snapshot.identity,
        evidence,
      });
      const projectionDigest = await artifactDiffDigest({ ...projection, identity: undefined });
      if (projectionDigest === binding.projectionDigest) return;
      const intendedDigest = await artifactDiffDigest(
        renderBusinessPlan(record.snapshot.source, projection),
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
        evidence,
      );
      if (!stage.ok || !stage.stageId)
        throw new Error('Shared progress did not produce a valid native artifact stage.');
      binding.pending = { stageId: stage.stageId, intendedDigest, projectionDigest };
      binding.state = 'unknown';
      await this.save(sessionId, binding);
      await this.options.service.commitStage(stage.stageId);
      await this.confirm(sessionId, binding);
    } catch (error) {
      await this.failed(sessionId, binding, error, binding.pending ? 'unknown' : 'conflict');
    }
  }

  private async confirm(sessionId: string, binding: Binding) {
    const pending = binding.pending;
    if (!pending) throw new Error('Plan confirmation requires a retained pending operation.');
    // The native commit/receipt is proven independently of the current document body.
    // Retain that fact even when a later read is unavailable or finds another edit.
    binding.lastOperation = { stageId: pending.stageId, status: 'committed' };
    delete binding.pending;
    binding.state = 'conflict';
    await this.save(sessionId, binding);
    const record = await this.options.service.readBusinessProgressRecord(
      binding.identity.planDocId,
    );
    if (
      record.snapshot.identity.generation !== binding.identity.generation ||
      record.snapshot.identity.applicationId !== binding.identity.applicationId ||
      record.digest !== pending.intendedDigest
    ) {
      await this.failed(
        sessionId,
        binding,
        new Error(
          'The native receipt confirms the original plan commit, but the current plan differs; read and explicitly bind a reviewed new baseline.',
        ),
        'conflict',
      );
      return;
    }
    binding.identity = record.snapshot.identity;
    binding.digest = record.digest;
    binding.projectionDigest = pending.projectionDigest;
    delete binding.error;
    binding.state = 'synchronized';
    await this.save(sessionId, binding);
    try {
      await this.options.refreshWorkspace?.();
    } catch (error) {
      this.options.onSyncError?.(sessionId, error instanceof Error ? error.message : String(error));
    }
  }

  private assertBaseline(binding: Binding, identity: BusinessProgressIdentity, digest: string) {
    if (
      Object.keys(binding.identity).some(
        (key) =>
          identity[key as keyof BusinessProgressIdentity] !==
          binding.identity[key as keyof BusinessProgressIdentity],
      ) ||
      digest !== binding.digest
    )
      throw new Error(
        'Shared plan changed; read and explicitly bind its new baseline before resuming automatic updates.',
      );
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
  private key(sessionId: string) {
    return `locode-business-plan-${sessionId}`;
  }
  private async binding(sessionId: string): Promise<Binding | undefined> {
    const saved = await this.options.storage.readAgentMetadata(this.key(sessionId));
    if (!saved || saved.detached) return undefined;
    const binding = saved.binding as Binding | undefined;
    if (
      saved.version !== 1 ||
      !binding ||
      (await artifactDiffDigest(binding.owner)) !== (await artifactDiffDigest(this.options.owner))
    )
      throw new Error('Plan binding belongs to another application, tenant or user.');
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

export const LOCODE_PROGRESS_HOST_BIND_TOOL_NAME = 'mcp__locode_progress_host__bind_plan';
export function createLocodeProgressHostTools(store?: LocodeBusinessProgressStore): RuntimeTool[] {
  if (!store) return [];
  const version = { type: 'string', pattern: '^(0|[1-9][0-9]*)$' };
  return [
    {
      name: LOCODE_PROGRESS_HOST_BIND_TOOL_NAME,
      description:
        'Select a previously read plan document for this editor session ledger. bind requires all exact native baselines and authorizes automatic progress updates through the existing artifact stage/commit. Imported records restore complete obligations and historical receipts, never fresh acceptance. status reads synchronization errors/pending stage; detach stops updates while retaining the ledger. Client session orchestration is host-only; external MCP uses canonical progress read/stage/commit.',
      inputSchema: {
        type: 'object',
        properties: {
          action: { type: 'string', enum: ['bind', 'status', 'detach'] },
          planDocId: { type: 'string', minLength: 1 },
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
          return {
            isError: true,
            content: 'Only the parent session can bind its shared development plan.',
          };
        const value = input as LocodeProgressPlanBinding & { action: 'bind' | 'status' | 'detach' };
        const sessionId = context.services.sessionId;
        try {
          if (value.action === 'bind') {
            const decision = yield* context.services.permissionChannel.request({
              requestId: `${context.toolUseId}-plan-binding`,
              toolUseId: context.toolUseId,
              toolName: LOCODE_PROGRESS_HOST_BIND_TOOL_NAME,
              input,
              message: 'Bind the selected plan and enable automatic development progress updates?',
            });
            if (decision.behavior === 'deny')
              return { isError: true, content: decision.message ?? 'Plan binding declined.' };
            const batch = await store.bind(
              sessionId,
              value,
              context.services.appState.get().batchProgress,
            );
            context.services.appState.set((state) => ({ ...state, batchProgress: batch }));
          } else if (value.action === 'detach') await store.detach(sessionId);
          const data = await store.status(sessionId);
          return { content: JSON.stringify(data), data };
        } catch (error) {
          return { isError: true, content: error instanceof Error ? error.message : String(error) };
        }
      },
    },
  ];
}

/** Report sync disposition in the originating root tool result without relabeling its business outcome. */
export function withLocodeProgressCheckpoint(
  tool: RuntimeTool,
  store: LocodeBusinessProgressStore,
): RuntimeTool {
  return {
    ...tool,
    async *execute(input, context) {
      const result = yield* tool.execute(input, context);
      if (
        context.agentId ||
        result.isError ||
        (tool.name !== 'TodoWrite' &&
          tool.name !== LOCODE_PROGRESS_HOST_BIND_TOOL_NAME &&
          tool.taskEffect !== 'save')
      )
        return result;
      const batch = context.services.appState.get().batchProgress;
      if (!batch) return result;
      await store.storage.writeAgentMetadata(
        `batch-progress-${context.services.sessionId}`,
        { version: 1, batch: structuredClone(batch) },
        context.services.sessionId,
      );
      const synchronization = await store.status(context.services.sessionId);
      if (!synchronization.bound) return result;
      return {
        ...result,
        data: {
          ...(result.data && typeof result.data === 'object' ? result.data : {}),
          businessProgressSynchronization: synchronization,
        },
        content:
          result.content + '\nShared plan synchronization: ' + JSON.stringify(synchronization),
      };
    },
  };
}

/** Imported records supply obligations and history, never fresh verification or frozen write intent. */
export async function mergeBusinessBatches(
  local: BatchProgress | undefined,
  remote: BatchProgress,
): Promise<BatchProgress> {
  const merged = structuredClone(local ?? remote);
  const evidence = mergeProgressEvidence(
    (remote.businessEvidence ?? []).map((entry) => ({ ...entry, historical: true as const })),
    local?.businessEvidence ?? [],
  );
  if (evidence.length) merged.businessEvidence = evidence;
  if (!local)
    for (const item of merged.items) {
      if (item.verification) item.lastSuccessfulVerification = item.verification;
      delete item.verification;
      item.reviewed = false;
      if (item.status === 'completed') item.status = 'in_progress';
    }
  if (!local) {
    merged.settled = false;
    return merged;
  }
  for (const scope of remote.scopes) {
    const existing = merged.scopes.find((entry) => entry.id === scope.id);
    if (existing && (await artifactDiffDigest(existing)) !== (await artifactDiffDigest(scope)))
      throw new Error('Local and shared phase scopes conflict; neither denominator was discarded.');
    if (!existing) merged.scopes.push(structuredClone(scope));
  }
  for (const incoming of remote.items) {
    const existing = merged.items.find((item) => item.path === incoming.path);
    if (!existing) {
      const item = structuredClone(incoming);
      if (item.verification) item.lastSuccessfulVerification = item.verification;
      delete item.verification;
      if (item.status === 'completed') item.status = 'in_progress';
      merged.items.push(item);
      continue;
    }
    const oldChecks = await Promise.all(existing.checks.map(artifactDiffDigest));
    const additions = [];
    for (const check of incoming.checks) {
      if (oldChecks.includes(await artifactDiffDigest(check))) continue;
      if (await correctedBy(check, existing.checkRevisions, existing.checks)) continue;
      additions.push(check);
    }
    existing.checks = await removeCorrectedChecks(
      existing.checks,
      incoming.checkRevisions,
      incoming.checks,
    );
    const auditDigests = await Promise.all((existing.checkRevisions ?? []).map(artifactDiffDigest));
    for (const revision of incoming.checkRevisions ?? [])
      if (!auditDigests.includes(await artifactDiffDigest(revision))) {
        existing.checkRevisions ??= [];
        existing.checkRevisions.push(structuredClone(revision));
      }
    const dependencies = [
      ...new Set([...(existing.dependencies ?? []), ...(incoming.dependencies ?? [])]),
    ];
    if (
      additions.length ||
      existing.checks.length !== oldChecks.length ||
      dependencies.length !== (existing.dependencies?.length ?? 0)
    ) {
      existing.checks.push(...structuredClone(additions));
      existing.dependencies = dependencies;
      if (existing.verification) existing.lastSuccessfulVerification = existing.verification;
      delete existing.verification;
      existing.reviewed = false;
      if (existing.status === 'completed') existing.status = 'in_progress';
    }
  }
  if (remote.requirements) {
    if (
      merged.requirements &&
      (await artifactDiffDigest(merged.requirements)) !==
        (await artifactDiffDigest(remote.requirements))
    )
      throw new Error(
        'Requirement versions differ between local and shared records; review the source before merging.',
      );
    merged.requirements ??= structuredClone(remote.requirements);
  }
  merged.settled = false;
  return merged;
}

/** A current host observation supersedes an imported receipt for the same target/layer. */
function mergeProgressEvidence(
  recorded: BusinessProgressEvidence[],
  current: BusinessProgressEvidence[],
): BusinessProgressEvidence[] {
  const entries = new Map<string, BusinessProgressEvidence>();
  for (const entry of [...recorded, ...current])
    entries.set(JSON.stringify([entry.target, entry.layer]), structuredClone(entry));
  return [...entries.values()];
}

async function correctedBy(
  check: BatchProgress['items'][number]['checks'][number],
  revisions: BatchProgress['items'][number]['checkRevisions'],
  current: BatchProgress['items'][number]['checks'],
) {
  let digest = await artifactDiffDigest(check);
  const seen = new Set<string>();
  for (const revision of revisions ?? []) {
    if ((await artifactDiffDigest(revision.previous)) !== digest || seen.has(digest)) continue;
    seen.add(digest);
    digest = await artifactDiffDigest(revision.replacement);
  }
  return seen.size > 0 && (await Promise.all(current.map(artifactDiffDigest))).includes(digest);
}
async function removeCorrectedChecks(
  checks: BatchProgress['items'][number]['checks'],
  revisions: BatchProgress['items'][number]['checkRevisions'],
  current: BatchProgress['items'][number]['checks'],
) {
  const retained = [];
  for (const check of checks)
    if (!(await correctedBy(check, revisions, current))) retained.push(check);
  return retained;
}
