import { shellText, shellError } from './i18n';
import type { ReconciliationAction } from '@shenbi/editor-core';
import type { FileContent, FileType, FSNodeMetadata } from '@shenbi/editor-core';
import { DEFAULT_LOCALE, i18n } from '@shenbi/i18n';
import { LocodeApiClient } from './client';

export type WorkspaceSyncMode = 'v2';

export interface WorkspaceProjectVersion {
  /** ApplicationInfo counters; distinct from workspace revision/baseRevision. */
  generation: string;
  projectRevision: string;
}

export function isProjectCounter(value: unknown): value is string {
  return (
    typeof value === 'string' &&
    value.length <= 19 &&
    /^(0|[1-9][0-9]*)$/.test(value) &&
    BigInt(value) <= 9223372036854775807n
  );
}

export function requireProjectVersion(value: WorkspaceProjectVersion): void {
  if (!isProjectCounter(value.generation) || !isProjectCounter(value.projectRevision)) {
    throw Object.assign(
      shellError(() =>
        shellText('messages.theWorkspaceProjectGenerationIsInvalidRefreshAndCheckTheServerState'),
      ),
      {
        code: 'PROJECT_GENERATION_REQUIRED',
      },
    );
  }
}

export interface WorkspaceSyncManifestNode extends Record<string, unknown> {
  id: string;
  type: 'file' | 'directory';
  name: string;
  parentId: string | null;
  fileType?: FileType | undefined;
  apiTaskType?: string | undefined;
  remoteId?: string | undefined;
  nodeRevision?: string | undefined;
  contentRevision?: string | undefined;
}

export interface WorkspaceSyncManifest extends Record<string, unknown> {
  version: number;
  applicationId: string;
  updatedAt: string;
  nodes: WorkspaceSyncManifestNode[];
  tombstones: Array<Record<string, unknown>>;
}

export interface WorkspaceSyncSnapshotResponse extends WorkspaceProjectVersion {
  applicationId: string;
  mode: WorkspaceSyncMode;
  revision: string;
  minRetainedRevision: string;
  fileTree: WorkspaceSyncManifest;
  workspaceSync: {
    protocolVersion: number;
    mode: WorkspaceSyncMode;
    revision: string;
    minRetainedRevision: string;
    changes?: WorkspaceSyncChange[] | undefined;
  };
}

export interface WorkspaceSyncChange {
  revision: string;
  operationId: string;
  transactionId?: string | undefined;
  clientId?: string | undefined;
  timestamp?: string | undefined;
  touchedNodeIds: string[];
  /** Final metadata for nodes touched by this revision. */
  nodes?: WorkspaceSyncManifestNode[] | undefined;
  /** Complete subtree ids removed by this revision. */
  deletedNodeIds?: string[] | undefined;
  tombstones?: Array<Record<string, unknown>> | undefined;
  /** Full replacement operations cannot be represented safely as a bounded delta. */
  requiresSnapshot?: boolean | undefined;
  operations: Array<{
    kind: string;
    nodeId: string;
    remoteId?: string | undefined;
    fileType?: FileType | undefined;
  }>;
}

export interface WorkspaceSyncOperation {
  kind: 'upsert' | 'metadata' | 'delete' | 'restore' | 'replaceManifest';
  nodeId: string;
  remoteId?: string | undefined;
  fileType?: FileType | undefined;
  expectedNodeRevision?: string | undefined;
  expectedContentRevision?: string | undefined;
  node?: Record<string, unknown> | undefined;
  tombstone?: Record<string, unknown> | undefined;
  draft?: Record<string, unknown> | undefined;
  manifest?: Record<string, unknown> | undefined;
  publish?: boolean | undefined;
}

export interface WorkspaceSyncCommitCommand {
  operationId: string;
  transactionId: string;
  clientId: string;
  baseRevision: string;
  expectedGeneration: string;
  operations: WorkspaceSyncOperation[];
}

export interface WorkspaceSyncCommitResponse extends WorkspaceProjectVersion {
  status: 'committed' | 'conflict';
  applicationId: string;
  operationId: string;
  transactionId: string;
  revision: string;
  fileTree?: WorkspaceSyncManifest | undefined;
  nodes?: WorkspaceSyncManifestNode[] | undefined;
  deletedNodeIds?: string[] | undefined;
  idempotentReplay?: boolean | undefined;
  code?: string | undefined;
  message?: string | undefined;
  currentRevision?: string | undefined;
  resetRequired?: boolean | undefined;
  conflicts?: Array<Record<string, unknown>> | undefined;
  artifacts?: Array<{ nodeId: string; remoteId: string; fileType: FileType; moduleId?: string }>;
}

export interface WorkspaceSyncContentRequest {
  remoteId: string;
  fileType: FileType;
  contentRevision?: string | undefined;
}

export interface WorkspaceSyncContentResult {
  remoteId: string;
  fileType: FileType;
  status: 'ok' | 'not_found' | 'version_changed';
  nodeId?: string;
  nodeRevision?: string;
  contentRevision?: string;
  draft?: Record<string, unknown> | undefined;
}

export interface WorkspaceSyncContentsResponse {
  applicationId: string;
  revision?: string;
  items: WorkspaceSyncContentResult[];
}

export interface WorkspaceReconciliationItem {
  identity: string;
  fileType: FileType;
  remoteId: string;
  name: string;
  proposedName: string;
  parentId: string | null;
  nodeId?: string | undefined;
  action?: ReconciliationAction | undefined;
  reasonCode?: string | undefined;
  recycled?: boolean | undefined;
  status: 'missing' | 'registered' | 'blocked';
  reason?: string | undefined;
  fingerprint: string;
}

export interface WorkspaceReconciliationPreview extends WorkspaceProjectVersion {
  scope?: 'consistency' | undefined;
  applicationId: string;
  applicationName?: string | undefined;
  tenantId?: string | undefined;
  revision: string;
  parentId: string | null;
  directories: Array<{ id: string; name: string; path: string }>;
  items: WorkspaceReconciliationItem[];
}

export interface WorkspaceReconciliationCommand {
  scope?: 'consistency' | undefined;
  operationId: string;
  clientId: string;
  baseRevision: string;
  expectedGeneration: string;
  parentId: string | null;
  items: Array<{ identity: string; fingerprint: string }>;
}

export interface WorkspaceReconciliationResult extends WorkspaceProjectVersion {
  applicationId: string;
  operationId: string;
  revision: string;
  idempotentReplay?: boolean | undefined;
  items: Array<{
    identity: string;
    fileType: FileType;
    remoteId: string;
    nodeId: string;
    action?: ReconciliationAction | undefined;
    status: 'recovered' | 'existing';
  }>;
}

export function fsNodeToWorkspaceManifestNode(
  node: FSNodeMetadata,
  remote: {
    remoteId?: string | undefined;
    nodeRevision?: string | undefined;
    contentRevision?: string | undefined;
  } = {},
): WorkspaceSyncManifestNode {
  return {
    id: node.id,
    type: node.type,
    name: node.name,
    parentId: node.parentId,
    ...(node.fileType ? { fileType: node.fileType } : {}),
    ...(node.docType ? { docType: node.docType } : {}),
    ...(node.fileType === 'api' && node.apiTaskType ? { apiTaskType: node.apiTaskType } : {}),
    ...(node.sortOrder !== undefined ? { sortOrder: node.sortOrder } : {}),
    createdAt: node.createdAt,
    updatedAt: node.updatedAt,
    ...(remote.remoteId ? { remoteId: remote.remoteId } : {}),
    ...(remote.nodeRevision ? { nodeRevision: remote.nodeRevision } : {}),
    ...(remote.contentRevision ? { contentRevision: remote.contentRevision } : {}),
  };
}

export function cloneFileContent(content: FileContent | undefined): FileContent | undefined {
  if (content === undefined) return undefined;
  return typeof structuredClone === 'function'
    ? structuredClone(content)
    : (JSON.parse(JSON.stringify(content)) as FileContent);
}

export class LocodeWorkspaceSyncClient {
  constructor(
    private readonly applicationId: string,
    private readonly client: LocodeApiClient,
  ) {}

  getOperationReceipt(
    operationId: string,
  ): Promise<{ status: 'committed' | 'unknown'; result?: WorkspaceSyncCommitResponse }> {
    return this.client.request(
      `/app/workspace/${encodeURIComponent(this.applicationId)}/operations/${encodeURIComponent(operationId)}`,
      { cache: 'no-store', timeoutMs: 20_000 },
    );
  }

  getReconciliationReceipt(operationId: string): Promise<{
    status: 'committed' | 'unknown';
    result?: WorkspaceReconciliationResult;
  }> {
    return this.client.request(
      `/app/workspace/${encodeURIComponent(this.applicationId)}/operations/${encodeURIComponent(operationId)}`,
      { cache: 'no-store', timeoutMs: 20_000 },
    );
  }

  async inspectReconciliation(
    parentId: string | null,
    signal?: AbortSignal,
    scope?: 'consistency',
  ): Promise<WorkspaceReconciliationPreview> {
    const preview = await this.client.request<WorkspaceReconciliationPreview>(
      `/app/workspace/${encodeURIComponent(this.applicationId)}/reconciliation`,
      {
        query: { ...(parentId === null ? {} : { parentId }), ...(scope ? { scope } : {}) },
        signal,
        timeoutMs: 60_000,
        cache: 'no-store',
        headers: { 'Accept-Language': i18n.resolvedLanguage ?? i18n.language ?? DEFAULT_LOCALE },
      },
    );
    if (preview.applicationId !== this.applicationId)
      throw shellError(() =>
        shellText('messages.theServerReturnedAnotherApplicationSCheckResultTheOperationWasStopped'),
      );
    requireProjectVersion(preview);
    if (scope && preview.scope !== scope)
      throw shellError(() =>
        shellText('messages.theServerDoesNotSupportBidirectionalConsistencyChecksUpgradeItFirst'),
      );
    // FastJSON omits null properties. Keep the domain contract explicit so a
    // root-directory preview can be passed to the strict recovery command.
    return {
      ...preview,
      parentId: preview.parentId ?? parentId,
      items: preview.items.map((item) => ({ ...item, parentId: item.parentId ?? null })),
    };
  }

  reconcile(
    command: WorkspaceReconciliationCommand,
    signal?: AbortSignal,
  ): Promise<WorkspaceReconciliationResult> {
    if (!isProjectCounter(command.expectedGeneration))
      throw Object.assign(
        shellError(() =>
          shellText('messages.theDirectoryRepairRequestHasNoProjectGenerationAndWasNotSent'),
        ),
        {
          code: 'PROJECT_GENERATION_REQUIRED',
        },
      );
    return this.client.request(
      `/app/workspace/${encodeURIComponent(this.applicationId)}/reconciliation`,
      {
        method: 'POST',
        body: command,
        signal,
        timeoutMs: 60_000,
        headers: { 'Accept-Language': i18n.resolvedLanguage ?? i18n.language ?? DEFAULT_LOCALE },
      },
    );
  }

  async getSnapshot(signal?: AbortSignal): Promise<WorkspaceSyncSnapshotResponse> {
    const snapshot = await this.client.request<WorkspaceSyncSnapshotResponse>(
      `/app/workspace/${encodeURIComponent(this.applicationId)}/snapshot`,
      {
        signal,
        timeoutMs: 20_000,
        cache: 'no-store',
      },
    );
    requireProjectVersion(snapshot);
    return snapshot;
  }

  async getChanges(
    sinceRevision: string,
    signal?: AbortSignal,
  ): Promise<{
    applicationId: string;
    mode?: WorkspaceSyncMode | undefined;
    revision: string;
    minRetainedRevision: string;
    resetRequired: boolean;
    changes: WorkspaceSyncChange[];
    generation: string;
    projectRevision: string;
  }> {
    const changes = await this.client.request<
      {
        applicationId: string;
        mode?: WorkspaceSyncMode;
        revision: string;
        minRetainedRevision: string;
        resetRequired: boolean;
        changes: WorkspaceSyncChange[];
      } & WorkspaceProjectVersion
    >(`/app/workspace/${encodeURIComponent(this.applicationId)}/changes`, {
      query: { sinceRevision },
      signal,
      timeoutMs: 20_000,
      cache: 'no-store',
    });
    requireProjectVersion(changes);
    return changes;
  }

  getContents(
    items: WorkspaceSyncContentRequest[],
    signal?: AbortSignal,
  ): Promise<WorkspaceSyncContentsResponse> {
    return this.client.request(
      `/app/workspace/${encodeURIComponent(this.applicationId)}/contents:batch`,
      {
        method: 'POST',
        body: items,
        signal,
        timeoutMs: 60_000,
      },
    );
  }

  commit(
    command: WorkspaceSyncCommitCommand,
    signal?: AbortSignal,
  ): Promise<WorkspaceSyncCommitResponse> {
    if (!isProjectCounter(command.expectedGeneration))
      throw Object.assign(
        shellError(() =>
          shellText('messages.theSaveRequestHasNoProjectGenerationLocalContentWasKeptAnd'),
        ),
        {
          code: 'PROJECT_GENERATION_REQUIRED',
        },
      );
    return this.client.request(`/app/workspace/${encodeURIComponent(this.applicationId)}/commit`, {
      method: 'POST',
      body: command,
      signal,
      timeoutMs: 60_000,
    });
  }
}
