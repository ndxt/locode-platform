import type {
  FSNodeMetadata,
  VirtualFileSystemAdapter,
  WorkspaceFileSyncState,
} from '@shenbi/editor-core';
import { requireRuntimeFileId, resolveFileIdentity } from '@shenbi/editor-core';
import { LocodeApiClient } from './client';
import { resourceReferenceHeaders } from './resource-reference';

export type PagePublicationState = 'unpublished' | 'published' | 'modified' | 'unknown';
export interface PagePublicationStatus {
  pageId: string;
  pageName: string;
  fileType: 'page' | 'mobile' | 'react-page';
  status: PagePublicationState;
  hasPublishedVersion: boolean;
  draftDigest: string | null;
  publishedDigest: string | null;
  publishTime: string | number | null;
  contentRevision: string | null;
  message?: string | null;
}

export interface PublicationVfs extends VirtualFileSystemAdapter {
  getFileSyncState?(projectId: string, fileId: string): Promise<WorkspaceFileSyncState | undefined>;
  getPagePublicationFileIds?(projectId: string, fileId: string): Promise<string[]>;
  validatePagePublication?(projectId: string, fileId: string): Promise<void>;
}

export interface PagePublicationTarget {
  pageId: string;
  pageName: string;
  fileType: PagePublicationStatus['fileType'];
  fileId?: string | undefined;
  status?: PagePublicationStatus | undefined;
  relatedFileIds: string[];
  syncStatus?: WorkspaceFileSyncState['status'] | undefined;
}

export const isPublishablePageType = (value?: string): value is PagePublicationStatus['fileType'] =>
  value === 'page' || value === 'mobile' || value === 'react-page';

export class PagePublicationApi {
  constructor(
    readonly applicationId: string,
    private readonly client = new LocodeApiClient(),
  ) {}

  async list(signal?: AbortSignal): Promise<PagePublicationStatus[]> {
    const result = await this.client.request<unknown>('/page/info/publication-status', {
      query: { applicationId: this.applicationId },
      signal,
      cache: 'no-store',
    });
    if (
      !Array.isArray(result) ||
      result.some(
        (row) =>
          !row ||
          typeof row.pageId !== 'string' ||
          !['unpublished', 'published', 'modified', 'unknown'].includes(row.status),
      )
    ) {
      throw new Error('无法读取页面发布状态，请检查后台版本并刷新');
    }
    return result as PagePublicationStatus[];
  }

  async publish(pageId: string, expectedDraftDigest: string, signal?: AbortSignal): Promise<void> {
    const result = await this.client.request<{ pageId?: string } | null>(
      `/page/info/publish/${encodeURIComponent(pageId)}`,
      {
        method: 'POST',
        headers: resourceReferenceHeaders({ applicationId: this.applicationId, kind: 'resource' }),
        body: { expectedDraftDigest },
        signal,
        timeoutMs: 60_000,
      },
    );
    if (result?.pageId !== pageId) throw new Error('后台未确认页面发布结果，请刷新状态后重试');
  }
}

export async function loadPagePublicationTargets(
  vfs: PublicationVfs,
  projectId: string,
  statuses: PagePublicationStatus[],
): Promise<PagePublicationTarget[]> {
  const nodes = (await vfs.listTree(projectId)).filter(
    (node): node is FSNodeMetadata & { fileType: PagePublicationStatus['fileType'] } =>
      node.type === 'file' && isPublishablePageType(node.fileType),
  );
  const targets = new Map(
    statuses.map((status) => [
      status.pageId,
      {
        pageId: status.pageId,
        pageName: status.pageName,
        fileType: status.fileType,
        status,
        relatedFileIds: [],
      } as PagePublicationTarget,
    ]),
  );
  await Promise.all(
    nodes.map(async (node) => {
      const sync = await vfs.getFileSyncState?.(projectId, node.id);
      // A local node ID is only a panel key until saveAndSync resolves the remote identity.
      const pageId = node.remoteId ?? sync?.remoteId ?? node.id;
      const remote = targets.get(pageId);
      const localOnly =
        ['local-only', 'pending', 'syncing'].includes(sync?.status ?? node.syncStatus ?? '') &&
        !sync?.remoteContentRevision;
      targets.set(pageId, {
        ...remote,
        pageId,
        pageName: remote?.pageName ?? node.name,
        fileType: node.fileType,
        fileId: node.id,
        status:
          remote?.status ??
          (localOnly
            ? {
                pageId,
                pageName: node.name,
                fileType: node.fileType,
                status: 'unpublished',
                hasPublishedVersion: false,
                draftDigest: null,
                publishedDigest: null,
                publishTime: null,
                contentRevision: null,
              }
            : undefined),
        relatedFileIds: (await vfs.getPagePublicationFileIds?.(projectId, node.id)) ?? [node.id],
        syncStatus: sync?.status ?? node.syncStatus,
      });
    }),
  );
  return [...targets.values()].sort((a, b) => a.pageName.localeCompare(b.pageName));
}

export function needsPagePublication(
  target: PagePublicationTarget,
  dirtyIds: ReadonlySet<string>,
): boolean {
  return (
    target.status?.status === 'unpublished' ||
    target.status?.status === 'modified' ||
    target.relatedFileIds.some((id) => dirtyIds.has(id)) ||
    ['local-only', 'pending', 'syncing', 'error', 'conflict'].includes(target.syncStatus ?? '')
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
export interface PagePublicationResult {
  pageId: string;
  phase: PublicationPhase;
  message?: string | undefined;
}
export interface PagePublicationHost {
  vfs: PublicationVfs;
  projectId: string;
  api: PagePublicationApi;
  getDirtyFileIds(): ReadonlySet<string>;
  getFileRevision?(fileId: string): string | number | undefined;
  saveFile(fileId: string): Promise<void>;
  signal?: AbortSignal | undefined;
}

function assertActive(host: PagePublicationHost) {
  host.signal?.throwIfAborted();
}

/** Saving to IndexedDB alone is insufficient: the target must be acknowledged by the backend. */
export async function saveAndSyncPageDraft(
  host: PagePublicationHost,
  target: PagePublicationTarget,
  report: (phase: PublicationPhase) => void = () => {},
) {
  assertActive(host);
  let pageId = target.pageId;
  let saved = false;
  let syncedState: WorkspaceFileSyncState | undefined;
  if (target.fileId) {
    const related =
      (await host.vfs.getPagePublicationFileIds?.(host.projectId, target.fileId)) ??
      target.relatedFileIds;
    report('saving');
    for (const fileId of related) {
      assertActive(host);
      if (host.getDirtyFileIds().has(fileId)) {
        await host.saveFile(fileId);
        saved = true;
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
      throw new Error('当前工作区无法确认后台草稿同步状态');
    }
    await host.vfs.flushPendingChanges(host.projectId);
    syncedState = await host.vfs.getFileSyncState(host.projectId, target.fileId);
    if (!syncedState || !['clean', 'metadata-only'].includes(syncedState.status)) {
      throw new Error(syncedState?.lastError || '页面草稿尚未同步成功，请处理同步冲突或失败后重试');
    }
    pageId = requireRuntimeFileId(
      await resolveFileIdentity(host.vfs, host.projectId, {
        kind: 'node',
        id: target.fileId,
        fileType: target.fileType,
        requireRemote: true,
      }),
    );
  }
  assertActive(host);
  return { pageId, saved, syncedState };
}

export async function preparePagePublication(
  host: PagePublicationHost,
  target: PagePublicationTarget,
  report: (phase: PublicationPhase) => void = () => {},
): Promise<PagePublicationStatus> {
  const { pageId, saved, syncedState } = await saveAndSyncPageDraft(host, target, report);
  if (target.fileId) await host.vfs.validatePagePublication?.(host.projectId, target.fileId);
  assertActive(host);
  const status = (await host.api.list(host.signal)).find((row) => row.pageId === pageId);
  if (!status?.draftDigest || status.status === 'unknown') {
    throw new Error(status?.message || '页面草稿不存在或发布状态未知，请刷新');
  }
  if (syncedState) {
    if (!status.contentRevision || status.contentRevision !== syncedState.remoteContentRevision) {
      throw new Error('远端页面草稿已变化，请同步并检查后重新发布');
    }
    const latest = await host.vfs.getFileSyncState!(host.projectId, target.fileId!);
    if (
      !latest ||
      latest.localRevision !== syncedState.localRevision ||
      latest.remoteContentRevision !== syncedState.remoteContentRevision ||
      !['clean', 'metadata-only'].includes(latest.status)
    ) {
      throw new Error('页面正在保存新的修改，请同步完成后重新发布');
    }
  }
  if (
    !saved &&
    target.status?.draftDigest &&
    target.status.draftDigest !== status.draftDigest &&
    !['local-only', 'pending', 'syncing'].includes(target.syncStatus ?? '')
  ) {
    throw new Error('页面草稿已变化，请刷新并重新发布');
  }
  assertActive(host);
  return status;
}

/** In-memory, sequential queue. A failed page never prevents the remaining pages from publishing. */
export async function publishPageBatch(
  host: PagePublicationHost,
  targets: readonly PagePublicationTarget[],
  onResult: (result: PagePublicationResult) => void,
): Promise<PagePublicationResult[]> {
  const results: PagePublicationResult[] = [];
  const dirtyAtStart = new Set(host.getDirtyFileIds());
  const revisions = new Map([...dirtyAtStart].map((id) => [id, host.getFileRevision?.(id)]));
  const frozenHost: PagePublicationHost = {
    ...host,
    getDirtyFileIds: () => dirtyAtStart,
    saveFile: async (fileId) => {
      if (host.getFileRevision && revisions.get(fileId) !== host.getFileRevision(fileId)) {
        throw new Error('本次发布开始后页面又有修改，已保留，请检查后重新发布');
      }
      await host.saveFile(fileId);
    },
  };
  for (const target of [...targets]) {
    if (host.signal?.aborted) break;
    const report = (phase: PublicationPhase, message?: string) => {
      const result = { pageId: target.pageId, phase, message };
      onResult(result);
      return result;
    };
    try {
      const status = await preparePagePublication(frozenHost, target, (phase) => report(phase));
      if (status.status === 'published') {
        results.push(report('skipped', '已是最新版本'));
        continue;
      }
      report('publishing');
      try {
        await host.api.publish(status.pageId, status.draftDigest!, host.signal);
      } catch (error) {
        assertActive(host);
        // A lost response may follow a committed publication. Reconcile before offering a retry.
        const observed = await host.api.list(host.signal).catch(() => []);
        if (
          !observed.some(
            (row) =>
              row.pageId === status.pageId &&
              row.hasPublishedVersion &&
              row.publishedDigest === status.draftDigest,
          )
        )
          throw error;
      }
      results.push(report('success', '已发布'));
    } catch (error) {
      if (host.signal?.aborted) break;
      results.push(report('failed', error instanceof Error ? error.message : '发布失败'));
    }
  }
  return results;
}
