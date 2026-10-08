import { shellText, shellError } from './i18n';
import type {
  FSNodeMetadata,
  VirtualFileSystemAdapter,
  WorkspaceFileSyncState,
  WorkspaceSyncFileIssue,
  WorkspaceSyncSummary,
} from '@shenbi/editor-core';
import { requireRuntimeFileId, resolveFileIdentity } from '@shenbi/editor-core';
import { projectWriteHeaders } from '@shenbi/editor-plugin-api';
import { LocodeApiClient, getLocodeErrorDetails } from './client';
import { resourceReferenceHeaders } from './resource-reference';

export type ResourcePublicationState = 'unpublished' | 'published' | 'modified' | 'unknown';
export interface ResourcePublicationStatus {
  resourceId: string;
  name: string;
  fileType: 'page' | 'mobile' | 'react-page' | 'api';
  status: ResourcePublicationState;
  hasPublishedVersion: boolean;
  draftDigest: string | null;
  publishedDigest: string | null;
  publishTime: string | number | null;
  contentRevision: string | null;
  message?: string | null;
}

export interface PublicationVfs extends VirtualFileSystemAdapter {
  getFileSyncState?(projectId: string, fileId: string): Promise<WorkspaceFileSyncState | undefined>;
  getResourcePublicationFileIds?(projectId: string, fileId: string): Promise<string[]>;
  validateResourcePublication?(projectId: string, fileId: string): Promise<void>;
}

export interface ResourcePublicationTarget {
  resourceId: string;
  name: string;
  fileType: ResourcePublicationStatus['fileType'];
  fileId?: string | undefined;
  status?: ResourcePublicationStatus | undefined;
  relatedFileIds: string[];
  syncStatus?: WorkspaceFileSyncState['status'] | undefined;
  pendingChange?: WorkspaceFileSyncState['pendingChange'] | undefined;
  syncIssue?: WorkspaceSyncFileIssue | undefined;
}

const unsyncedStatuses = ['local-only', 'pending', 'syncing', 'error', 'conflict', 'recovery'];

/** Directory changes never make a synchronized draft newer than its published version. */
export function hasUnsyncedResourceContent(
  target?: Pick<ResourcePublicationTarget, 'syncStatus' | 'pendingChange'>,
): boolean {
  return (
    target?.pendingChange !== 'metadata' && unsyncedStatuses.includes(target?.syncStatus ?? '')
  );
}

const syncPriority: Partial<Record<WorkspaceFileSyncState['status'], number>> = {
  conflict: 6,
  error: 5,
  recovery: 4,
  'local-only': 3,
  pending: 2,
  syncing: 1,
};

export const isPublishableResourceType = (
  value?: string,
): value is ResourcePublicationStatus['fileType'] =>
  value === 'page' || value === 'mobile' || value === 'react-page' || value === 'api';

/** Page and API identifiers can coincide; selection/results must remain type-scoped. */
export const publicationKey = (
  target: Pick<ResourcePublicationTarget, 'resourceId' | 'fileType'>,
) => `${target.fileType === 'api' ? 'api' : 'page'}:${target.resourceId}`;

export class ResourcePublicationApi {
  queryErrors: Partial<Record<'page' | 'api', string>> = {};
  constructor(
    readonly applicationId: string,
    private readonly client = new LocodeApiClient(),
  ) {}

  private async listKind(
    kind: 'page' | 'api',
    signal?: AbortSignal,
  ): Promise<ResourcePublicationStatus[]> {
    const result = await this.client.request<unknown>(
      `/${kind === 'api' ? 'dde' : 'page'}/info/publication-status`,
      {
        query: { applicationId: this.applicationId },
        signal,
        cache: 'no-store',
      },
    );
    if (
      !Array.isArray(result) ||
      result.some(
        (row) =>
          !row ||
          typeof row[kind === 'api' ? 'optApiId' : 'pageId'] !== 'string' ||
          !row[kind === 'api' ? 'optApiId' : 'pageId'] ||
          (kind === 'page' && !['page', 'mobile', 'react-page'].includes(row.fileType)) ||
          !['unpublished', 'published', 'modified', 'unknown'].includes(row.status),
      )
    ) {
      throw shellError(() =>
        shellText(
          'messages.unableToLoadParameterPublicationStatusCheckTheServerVersionAndRefresh',
          { value1: kind === 'api' ? shellText('messages.api') : shellText('messages.page') },
        ),
      );
    }
    return result.map((row) => ({
      ...row,
      resourceId: kind === 'api' ? row.optApiId : row.pageId,
      name:
        (kind === 'api' ? row.optName : row.pageName) ||
        (kind === 'api' ? row.optApiId : row.pageId),
      fileType: kind === 'api' ? 'api' : row.fileType,
    }));
  }

  async list(
    signal?: AbortSignal,
    fileType?: ResourcePublicationStatus['fileType'],
  ): Promise<ResourcePublicationStatus[]> {
    if (fileType) return this.listKind(fileType === 'api' ? 'api' : 'page', signal);
    const kinds = ['page', 'api'] as const;
    const responses = await Promise.allSettled(kinds.map((kind) => this.listKind(kind, signal)));
    const errors: ResourcePublicationApi['queryErrors'] = {};
    const rows: ResourcePublicationStatus[] = [];
    responses.forEach((response, index) => {
      if (response.status === 'fulfilled') rows.push(...response.value);
      else
        errors[kinds[index]!] =
          response.reason instanceof Error
            ? response.reason.message
            : shellText('messages.publicationStatusQueryFailed');
    });
    this.queryErrors = errors;
    return rows;
  }

  async publish(
    resourceId: string,
    expectedDraftDigest: string,
    expectedGeneration: string,
    signal?: AbortSignal,
    fileType: ResourcePublicationStatus['fileType'] = 'page',
  ): Promise<void> {
    const api = fileType === 'api';
    const result = await this.client.request<{ pageId?: string; optApiId?: string } | null>(
      `/${api ? 'dde' : 'page'}/info/publish/${encodeURIComponent(resourceId)}`,
      {
        method: 'POST',
        headers: {
          ...resourceReferenceHeaders({ applicationId: this.applicationId, kind: 'resource' }),
          ...projectWriteHeaders(expectedGeneration),
        },
        body: { expectedDraftDigest },
        signal,
        timeoutMs: 60_000,
      },
    );
    if ((api ? result?.optApiId : result?.pageId) !== resourceId)
      throw shellError(() =>
        shellText('messages.theServerDidNotConfirmPublicationRefreshTheStatusBeforeRetrying'),
      );
  }
}

export async function loadResourcePublicationTargets(
  vfs: PublicationVfs,
  projectId: string,
  statuses: ResourcePublicationStatus[],
): Promise<ResourcePublicationTarget[]> {
  const [tree, details] = await Promise.all([
    vfs.listTree(projectId),
    vfs.getSyncDetails?.(projectId).catch(() => undefined),
  ]);
  const issueById = new Map(details?.fileIssues?.map((issue) => [issue.fileId, issue]));
  const nodeById = new Map(tree.map((node) => [node.id, node]));
  const syncById = new Map<string, Promise<WorkspaceFileSyncState | undefined>>();
  const readSync = (fileId: string) => {
    let sync = syncById.get(fileId);
    if (!sync) {
      sync = Promise.resolve(vfs.getFileSyncState?.(projectId, fileId));
      syncById.set(fileId, sync);
    }
    return sync;
  };
  const nodes = tree.filter(
    (node): node is FSNodeMetadata & { fileType: ResourcePublicationStatus['fileType'] } =>
      node.type === 'file' && isPublishableResourceType(node.fileType),
  );
  const targets = new Map(
    statuses.map((status) => [
      publicationKey(status),
      {
        resourceId: status.resourceId,
        name: status.name,
        fileType: status.fileType,
        status,
        relatedFileIds: [],
      } as ResourcePublicationTarget,
    ]),
  );
  await Promise.all(
    nodes.map(async (node) => {
      const sync = await readSync(node.id);
      // A local node ID is only a panel key until saveAndSync resolves the remote identity.
      const resourceId = node.remoteId ?? sync?.remoteId ?? node.id;
      const key = publicationKey({ resourceId, fileType: node.fileType });
      const remote = targets.get(key);
      const relatedFileIds = [
        ...new Set([
          ...((await vfs.getResourcePublicationFileIds?.(projectId, node.id)) ?? []),
          node.id,
        ]),
      ];
      const relatedSync = await Promise.all(
        relatedFileIds.map(async (fileId) => {
          const state = await readSync(fileId);
          return {
            syncStatus: state?.status ?? nodeById.get(fileId)?.syncStatus,
            pendingChange: state?.pendingChange,
          };
        }),
      );
      // A source module can have unsynced content while its React entry is clean or reordered.
      const pendingSync = relatedSync
        .filter((state) => unsyncedStatuses.includes(state.syncStatus ?? ''))
        .sort(
          (a, b) =>
            Number(hasUnsyncedResourceContent(b)) - Number(hasUnsyncedResourceContent(a)) ||
            (syncPriority[b.syncStatus!] ?? 0) - (syncPriority[a.syncStatus!] ?? 0),
        )[0];
      targets.set(key, {
        ...remote,
        resourceId,
        name: remote?.name ?? node.name,
        fileType: node.fileType,
        fileId: node.id,
        // Only the backend can confirm that a formal version does not exist.
        status: remote?.status,
        relatedFileIds,
        syncStatus: pendingSync?.syncStatus ?? sync?.status ?? node.syncStatus,
        pendingChange: pendingSync?.pendingChange,
        syncIssue:
          issueById.get(node.id) ??
          relatedFileIds.map((id) => issueById.get(id)).find((issue) => issue !== undefined),
      });
    }),
  );
  return [...targets.values()].sort((a, b) => a.name.localeCompare(b.name));
}

export function needsResourcePublication(
  target: ResourcePublicationTarget,
  dirtyIds: ReadonlySet<string>,
): boolean {
  return (
    target.status?.status === 'unpublished' ||
    target.status?.status === 'modified' ||
    target.relatedFileIds.some((id) => dirtyIds.has(id)) ||
    hasUnsyncedResourceContent(target)
  );
}

export type PublicationPhase =
  | 'queued'
  | 'saving'
  | 'syncing'
  | 'publishing'
  | 'success'
  | 'skipped'
  | 'failed';
export interface ResourcePublicationResult {
  resourceId: string;
  fileType: ResourcePublicationStatus['fileType'];
  phase: PublicationPhase;
  message?: string | undefined;
  /** The actual blocked file can be an earlier API, rather than the selected page. */
  recoveryFileId?: string | undefined;
}

export class ResourcePublicationSyncError extends Error {
  constructor(
    message: string | (() => string),
    readonly recoveryFileId?: string,
    readonly blockedOperationId?: string,
    readonly blockedCode?: string,
  ) {
    super(typeof message === 'function' ? message() : message);
    if (typeof message === 'function')
      Object.defineProperty(this, 'message', { configurable: true, get: message });
    this.name = 'ResourcePublicationSyncError';
  }
}
export interface ResourcePublicationHost {
  vfs: PublicationVfs;
  projectId: string;
  api: ResourcePublicationApi;
  getDirtyFileIds(): ReadonlySet<string>;
  getFileRevision?(fileId: string): string | number | undefined;
  saveFile(fileId: string): Promise<void>;
  signal?: AbortSignal | undefined;
}

/** Resource publication and single-file Git commits share acknowledged draft synchronization. */
export type ResourceDraftPublicationHost = Omit<ResourcePublicationHost, 'api'>;
export type ResourceDraftPublicationTarget = Omit<ResourcePublicationTarget, 'fileType'> & {
  fileType: ResourcePublicationTarget['fileType'] | 'flow' | 'md' | 'db' | 'ontology' | 'document';
};

function assertActive(host: ResourceDraftPublicationHost) {
  host.signal?.throwIfAborted();
}

async function resourceSyncFailure(
  host: ResourceDraftPublicationHost,
  target: ResourceDraftPublicationTarget,
  fallback: () => string,
  summary?: WorkspaceSyncSummary,
): Promise<ResourcePublicationSyncError> {
  assertActive(host);
  const details = await host.vfs.getSyncDetails?.(host.projectId).catch(() => undefined);
  assertActive(host);
  const blocker = details?.summary.blocked ?? summary?.blocked;
  const issue =
    details?.fileIssues?.find((item) => item.fileId === target.fileId) ??
    details?.fileIssues?.find((item) => target.relatedFileIds.includes(item.fileId));
  const fileId = issue?.fileId ?? blocker?.fileIds?.[0] ?? target.fileId;
  const originalMessage = () =>
    issue?.message ||
    blocker?.message ||
    details?.summary.lastError ||
    summary?.lastError ||
    fallback();
  let message = originalMessage;
  if ((issue || blocker) && fileId && fileId !== target.fileId) {
    const node = await host.vfs.getNode(host.projectId, fileId).catch(() => undefined);
    assertActive(host);
    const kindKey =
      node?.fileType === 'api'
        ? 'api'
        : isPublishableResourceType(node?.fileType)
          ? 'page'
          : 'file';
    const relationKey = target.relatedFileIds.includes(fileId) ? 'related' : 'preceding';
    message = () =>
      shellText(
        'messages.parameterIsNotPublishedParameterParameterParameterIsBlockingDraftSynchronizationParameter',
        {
          value1: target.name,
          value2: shellText('messages.' + relationKey),
          value3: shellText('messages.' + kindKey),
          value4: node?.displayName || node?.name || fileId,
          value5: originalMessage(),
        },
      );
  }
  return new ResourcePublicationSyncError(
    message,
    fileId,
    issue ? undefined : blocker?.operationId,
    issue?.code ?? blocker?.code,
  );
}

/** Saving to IndexedDB alone is insufficient: the target must be acknowledged by the backend. */
export async function saveAndSyncResourceDraft(
  host: ResourceDraftPublicationHost,
  target: ResourceDraftPublicationTarget,
  report: (phase: PublicationPhase) => void = () => {},
) {
  assertActive(host);
  let resourceId = target.resourceId;
  let saved = false;
  let syncedState: WorkspaceFileSyncState | undefined;
  if (target.fileId) {
    const related = isPublishableResourceType(target.fileType)
      ? ((await host.vfs.getResourcePublicationFileIds?.(host.projectId, target.fileId)) ??
        target.relatedFileIds)
      : target.relatedFileIds;
    const startingRevisions = new Map(related.map((id) => [id, host.getFileRevision?.(id)]));
    const assertUnchanged = () => {
      if (
        host.getFileRevision &&
        related.some((id) => startingRevisions.get(id) !== host.getFileRevision!(id))
      ) {
        throw shellError(() =>
          shellText('messages.changesMadeAfterPublicationStartedWereKeptCheckThemAndPublishAgain'),
        );
      }
    };
    report('saving');
    for (const fileId of related) {
      assertActive(host);
      if (host.getDirtyFileIds().has(fileId)) {
        await host.saveFile(fileId);
        saved = true;
        assertUnchanged();
      }
    }
    // Recollect all saved modules once, after saving the last dirty module.
    if (saved && target.fileType === 'react-page') {
      const content = await host.vfs.readFile(host.projectId, target.fileId);
      await host.vfs.writeFile(host.projectId, target.fileId, content);
    }
    assertActive(host);
    report('syncing');
    if (!host.vfs.flushPendingChanges || !host.vfs.getFileSyncState) {
      throw shellError(() =>
        shellText('messages.theWorkspaceCannotVerifyTheServerDraftSynchronizationStatus'),
      );
    }
    let summary: WorkspaceSyncSummary;
    try {
      summary = await host.vfs.flushPendingChanges(host.projectId);
    } catch (error) {
      const incomplete = error as { code?: string; summary?: WorkspaceSyncSummary } | null;
      const remaining = incomplete?.summary;
      // An unrelated orphan draft must not prevent an already acknowledged resource
      // from publishing. Never bypass bootstrap, transport or active queue failures.
      const onlyRecoveryIssues =
        incomplete?.code === 'WORKSPACE_SYNC_INCOMPLETE' &&
        remaining &&
        remaining.blocked?.code !== 'WORKSPACE_BOOTSTRAP_FAILED' &&
        (remaining.recoveryRequired ?? 0) > 0 &&
        remaining.pending === 0 &&
        remaining.syncing === 0 &&
        remaining.failed === 0 &&
        remaining.conflicts === 0;
      const confirmed = onlyRecoveryIssues
        ? await Promise.all(
            [...new Set([...related, target.fileId])].map(async (id) => {
              const state = await host.vfs.getFileSyncState!(host.projectId, id);
              return (
                state &&
                ['clean', 'metadata-only'].includes(state.status) &&
                Boolean(state.remoteId && state.remoteContentRevision)
              );
            }),
          )
        : [];
      if (!onlyRecoveryIssues || !confirmed.every(Boolean)) {
        throw await resourceSyncFailure(
          host,
          target,
          () =>
            error instanceof Error
              ? error.message
              : shellText('messages.draftSynchronizationFailed'),
          remaining,
        );
      }
      summary = remaining;
    }
    assertActive(host);
    assertUnchanged();
    const currentState = await host.vfs.getFileSyncState(host.projectId, target.fileId);
    syncedState = currentState ? { ...currentState } : undefined;
    if (!syncedState || !['clean', 'metadata-only'].includes(syncedState.status)) {
      throw await resourceSyncFailure(
        host,
        target,
        () =>
          syncedState?.lastError ||
          shellText(
            'messages.theDraftIsNotSynchronizedResolveSynchronizationConflictsOrFailuresBeforeRetrying',
          ),
        summary,
      );
    }
    resourceId = requireRuntimeFileId(
      await resolveFileIdentity(host.vfs, host.projectId, {
        kind: 'node',
        id: target.fileId,
        fileType: target.fileType,
        requireRemote: true,
      }),
    );
  }
  assertActive(host);
  return { resourceId, saved, syncedState };
}

export async function prepareResourcePublication(
  host: ResourcePublicationHost,
  target: ResourcePublicationTarget,
  report: (phase: PublicationPhase) => void = () => {},
): Promise<ResourcePublicationStatus> {
  const { resourceId, saved, syncedState } = await saveAndSyncResourceDraft(host, target, report);
  if (target.fileId) await host.vfs.validateResourcePublication?.(host.projectId, target.fileId);
  assertActive(host);
  const status = (await host.api.list(host.signal, target.fileType)).find(
    (row) => publicationKey(row) === publicationKey({ ...target, resourceId }),
  );
  if (!status?.draftDigest || status.status === 'unknown') {
    throw shellError(
      () =>
        status?.message ||
        shellText('messages.theDraftDoesNotExistOrItsPublicationStatusIsUnknownRefresh'),
    );
  }
  if (syncedState) {
    if (!status.contentRevision || status.contentRevision !== syncedState.remoteContentRevision) {
      throw shellError(() =>
        shellText('messages.theRemoteDraftChangedSynchronizeAndCheckItBeforePublishingAgain'),
      );
    }
    const latest = await host.vfs.getFileSyncState!(host.projectId, target.fileId!);
    if (
      !latest ||
      latest.localRevision !== syncedState.localRevision ||
      latest.remoteContentRevision !== syncedState.remoteContentRevision ||
      !['clean', 'metadata-only'].includes(latest.status)
    ) {
      throw shellError(() =>
        shellText('messages.newChangesAreBeingSavedWaitForSynchronizationBeforePublishingAgain'),
      );
    }
  }
  if (
    !saved &&
    target.status?.draftDigest &&
    target.status.draftDigest !== status.draftDigest &&
    !(
      hasUnsyncedResourceContent(target) &&
      ['local-only', 'pending', 'syncing'].includes(target.syncStatus ?? '')
    )
  ) {
    throw shellError(() => shellText('messages.theDraftChangedRefreshAndPublishAgain'));
  }
  assertActive(host);
  return status;
}

/** In-memory, sequential queue. A failure never prevents the remaining resources from publishing. */
export async function publishResourceBatch(
  host: ResourcePublicationHost,
  targets: readonly ResourcePublicationTarget[],
  onResult: (result: ResourcePublicationResult) => void,
): Promise<ResourcePublicationResult[]> {
  if (!targets.length || host.signal?.aborted) return [];
  const expectedGeneration = host.vfs.captureProjectGeneration?.(host.projectId);
  projectWriteHeaders(expectedGeneration); // Freeze before saving, flushing, or awaiting any publication task.
  const results: ResourcePublicationResult[] = [];
  const dirtyAtStart = new Set(host.getDirtyFileIds());
  const trackedIds = new Set([
    ...dirtyAtStart,
    ...targets.flatMap((target) => [
      ...target.relatedFileIds,
      ...(target.fileId ? [target.fileId] : []),
    ]),
  ]);
  const revisions = new Map([...trackedIds].map((id) => [id, host.getFileRevision?.(id)]));
  const frozenHost: ResourcePublicationHost = {
    ...host,
    getDirtyFileIds: () => dirtyAtStart,
    saveFile: async (fileId) => {
      if (host.getFileRevision && revisions.get(fileId) !== host.getFileRevision(fileId)) {
        throw shellError(() =>
          shellText('messages.changesMadeAfterPublicationStartedWereKeptCheckThemAndPublishAgain'),
        );
      }
      await host.saveFile(fileId);
    },
  };
  for (const target of [...targets]) {
    if (host.signal?.aborted) break;
    const report = (
      phase: PublicationPhase,
      message?: string | (() => string),
      recoveryFileId?: string,
    ) => {
      const result: ResourcePublicationResult = {
        resourceId: target.resourceId,
        fileType: target.fileType,
        phase,
        get message() {
          return typeof message === 'function' ? message() : message;
        },
        ...(recoveryFileId ? { recoveryFileId } : {}),
      };
      onResult(result);
      return result;
    };
    try {
      const status = await prepareResourcePublication(frozenHost, target, (phase) => report(phase));
      if (
        host.getFileRevision &&
        [...target.relatedFileIds, ...(target.fileId ? [target.fileId] : [])].some(
          (id) => revisions.get(id) !== host.getFileRevision!(id),
        )
      ) {
        throw shellError(() =>
          shellText('messages.changesMadeAfterPublicationStartedWereKeptCheckThemAndPublishAgain'),
        );
      }
      if (status.status === 'published') {
        results.push(report('skipped', () => shellText('messages.alreadyUpToDate')));
        continue;
      }
      report('publishing');
      try {
        await host.api.publish(
          status.resourceId,
          status.draftDigest!,
          expectedGeneration!,
          host.signal,
          target.fileType,
        );
      } catch (error) {
        assertActive(host);
        if (String(getLocodeErrorDetails(error)?.code ?? '').startsWith('PROJECT_')) throw error;
        // A lost response may follow a committed publication. Reconcile before offering a retry.
        const observed = await host.api.list(host.signal, target.fileType).catch(() => []);
        if (
          !observed.some(
            (row) =>
              publicationKey(row) === publicationKey(status) &&
              row.hasPublishedVersion &&
              row.publishedDigest === status.draftDigest,
          )
        )
          throw error;
      }
      results.push(report('success', () => shellText('messages.published')));
    } catch (error) {
      if (host.signal?.aborted) break;
      results.push(
        report(
          'failed',
          () => (error instanceof Error ? error.message : shellText('messages.publicationFailed')),
          error instanceof ResourcePublicationSyncError ? error.recoveryFileId : undefined,
        ),
      );
    }
  }
  return results;
}
