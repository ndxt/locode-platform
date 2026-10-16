import type { StorageAdapter } from '@local/claude-code-agent-core/browser';
import { artifactDiffDigest } from '@local/claude-code-agent-locode-mcp/browser';
import {
  autoHydrateLocodeDatabaseContext,
  discoverLocodeDatabaseTargets,
  type LocodeDatabaseAutoHydrateBridge,
  type LocodeDatabaseTargetSelection,
  type LocodeDatabaseTargetSource,
} from './locodeDatabaseAutoHydrate.js';

export interface LocodeDatabaseTargetInput {
  resourceId?: string;
  docId?: string;
  source: { kind: 'session' } | { kind: 'plan'; planDocId: string };
  replaceExisting?: boolean;
}

type Owner = { applicationId: string; topUnit: string; userCode: string };
type PlanSource = { planDocId: string; digest: string; intentDigest: string };
type SavedSource = LocodeDatabaseTargetSource & { planIntentDigest?: string };
interface SavedSelection extends LocodeDatabaseTargetSelection {
  version: 1;
  sessionId: string;
  owner: Owner;
  engineId: string;
  resourceSource?: SavedSource;
  documentSource?: SavedSource;
  selectedAt: string;
}

export class LocodeDatabaseTargetStore {
  constructor(
    private readonly options: {
      storage: Pick<StorageAdapter, 'readAgentMetadata' | 'writeAgentMetadata'>;
      owner: Owner;
      engineId: string;
      bridge: LocodeDatabaseAutoHydrateBridge;
      assertSession(sessionId: string): Promise<void>;
      readPlanSource(sessionId: string, planDocId: string): Promise<PlanSource>;
    },
  ) {}

  async read(sessionId: string) {
    await this.options.assertSession(sessionId);
    return await discoverLocodeDatabaseTargets(this.bridge(sessionId));
  }

  async hydrate(sessionId: string) {
    await this.options.assertSession(sessionId);
    return await autoHydrateLocodeDatabaseContext(this.bridge(sessionId));
  }

  /** Prepare a review from current catalogs and persisted choices; this never writes. */
  async prepare(sessionId: string, input: LocodeDatabaseTargetInput) {
    input = structuredClone(input);
    await this.options.assertSession(sessionId);
    const saved = await this.saved(sessionId);
    const current = await this.read(sessionId);
    const source =
      input.source.kind === 'plan'
        ? await this.options.readPlanSource(sessionId, input.source.planDocId)
        : undefined;
    for (const [key, candidates, state] of [
      ['resourceId', current.resources.map((item) => item.serviceId), current.resource],
      ['docId', current.documents.map((item) => item.docId), current.document],
    ] as const) {
      const id = input[key];
      if (!id) continue;
      if (!candidates.includes(id))
        throw new Error('Selected target is not in the current application catalog: ' + key);
      if (
        (state.status === 'invalid' || (saved?.[key] && saved[key] !== id)) &&
        !input.replaceExisting
      )
        throw new Error(
          'The prior explicit choice conflicts. Clarify the target and confirm replaceExisting: true.',
        );
    }
    const sourceValue: SavedSource = source
      ? {
          kind: 'plan',
          planDocId: source.planDocId,
          planDigest: source.digest,
          planIntentDigest: source.intentDigest,
        }
      : { kind: 'session' };
    const next = {
      ...(saved ?? {}),
      version: 1 as const,
      sessionId,
      owner: this.options.owner,
      engineId: this.options.engineId,
      ...(input.resourceId ? { resourceId: input.resourceId, resourceSource: sourceValue } : {}),
      ...(input.docId ? { docId: input.docId, documentSource: sourceValue } : {}),
    };
    return {
      input,
      current,
      next,
      baseline: await artifactDiffDigest({
        input,
        saved: saved ?? null,
        current: {
          ...current,
          resources: [...current.resources].sort((a, b) => a.serviceId.localeCompare(b.serviceId)),
          documents: [...current.documents].sort((a, b) => a.docId.localeCompare(b.docId)),
        },
        source: source ?? null,
      }),
      review: {
        applicationId: this.options.owner.applicationId,
        source: sourceValue,
        resource: current.resources.find(
          (item) => item.serviceId === (input.resourceId ?? current.resource.id),
        ),
        document: current.documents.find(
          (item) => item.docId === (input.docId ?? current.document.id),
        ),
        resourceSource: input.resourceId ? sourceValue : current.resource.source,
        documentSource: input.docId ? sourceValue : current.document.source,
        previous: { resourceId: saved?.resourceId, docId: saved?.docId },
        replacesExisting: input.replaceExisting === true,
        authorization:
          'Target selection only; this does not authorize table, document, DDL or business writes.',
      },
    };
  }

  async confirm(
    sessionId: string,
    prepared: Awaited<ReturnType<LocodeDatabaseTargetStore['prepare']>>,
    signal?: AbortSignal,
  ) {
    return await this.exclusive(
      sessionId,
      async () => {
        // The permission card may have stayed open while another choice, plan or catalog changed.
        const latest = await this.prepare(sessionId, prepared.input);
        if (latest.baseline !== prepared.baseline)
          throw new Error(
            'Database target selection changed during confirmation. Read and review again.',
          );
        signal?.throwIfAborted();
        const value: SavedSelection = { ...latest.next, selectedAt: new Date().toISOString() };
        await this.options.storage.writeAgentMetadata(
          await this.key(sessionId),
          { ...value },
          sessionId,
        );
        const confirmed = await this.saved(sessionId);
        if ((await artifactDiffDigest(confirmed)) !== (await artifactDiffDigest(value)))
          throw new Error(
            'Database target selection persistence was not confirmed. Read before retrying.',
          );
        return await this.read(sessionId);
      },
      signal,
    );
  }

  private bridge(sessionId: string): LocodeDatabaseAutoHydrateBridge {
    return {
      ...this.options.bridge,
      getSelectedDatabaseTarget: async () => {
        await this.options.assertSession(sessionId);
        const saved = await this.saved(sessionId);
        if (!saved) return undefined;
        const selected: LocodeDatabaseTargetSelection = { ...saved };
        for (const [source, key] of [
          [saved.resourceSource, 'resourceConflict'],
          [saved.documentSource, 'documentConflict'],
        ] as const) {
          if (source?.kind !== 'plan') continue;
          try {
            const current = await this.options.readPlanSource(sessionId, source.planDocId);
            if (current.intentDigest !== source.planIntentDigest)
              selected[key] =
                'The plan intent that supplied this choice changed. Review its targets.';
          } catch {
            selected[key] = 'The selected plan is no longer a ready binding in this session.';
          }
        }
        return selected;
      },
    };
  }

  private async saved(sessionId: string): Promise<SavedSelection | undefined> {
    const value = await this.options.storage.readAgentMetadata(await this.key(sessionId));
    if (!value) return undefined;
    if (
      value.version !== 1 ||
      value.sessionId !== sessionId ||
      value.engineId !== this.options.engineId ||
      (await artifactDiffDigest(value.owner)) !== (await artifactDiffDigest(this.options.owner))
    )
      throw new Error(
        'Persisted database selection owner, application, session or engine does not match.',
      );
    for (const [id, source] of [
      [value.resourceId, value.resourceSource],
      [value.docId, value.documentSource],
    ]) {
      if (id === undefined && source === undefined) continue;
      if (
        typeof id !== 'string' ||
        !id.trim() ||
        id !== id.trim() ||
        !source ||
        typeof source !== 'object' ||
        !('kind' in source) ||
        !['session', 'plan'].includes(String(source.kind))
      )
        throw new Error(
          'Persisted explicit database selection is invalid; review instead of choosing a fallback.',
        );
      if (
        source.kind === 'plan' &&
        (!('planDocId' in source) ||
          typeof source.planDocId !== 'string' ||
          !('planDigest' in source) ||
          typeof source.planDigest !== 'string' ||
          !('planIntentDigest' in source) ||
          typeof source.planIntentDigest !== 'string')
      )
        throw new Error('Persisted plan target provenance is invalid.');
    }
    return value as unknown as SavedSelection;
  }

  private async key(sessionId: string) {
    return (
      'locode-database-targets-' +
      (await artifactDiffDigest({
        owner: this.options.owner,
        engineId: this.options.engineId,
        sessionId,
      }))
    );
  }

  private async exclusive<T>(
    sessionId: string,
    operation: () => Promise<T>,
    signal?: AbortSignal,
  ): Promise<T> {
    const key = await this.key(sessionId);
    if (typeof navigator !== 'undefined') {
      if (!navigator.locks)
        throw new Error('Database target selection requires browser Web Locks.');
      return await navigator.locks.request(key, { signal }, operation);
    }
    const previous = localWrites.get(key) ?? Promise.resolve();
    const result = previous
      .catch(() => undefined)
      .then(() => {
        signal?.throwIfAborted();
        return operation();
      });
    localWrites.set(key, result);
    try {
      return await result;
    } finally {
      if (localWrites.get(key) === result) localWrites.delete(key);
    }
  }
}

const localWrites = new Map<string, Promise<unknown>>();
