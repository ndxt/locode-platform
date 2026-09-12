import type { FileContent, FileType, FSNodeMetadata } from '@shenbi/editor-core';
import { LocodeApiClient } from './client';

export type WorkspaceSyncMode = 'v1' | 'v2';

export interface WorkspaceSyncManifestNode extends Record<string, unknown> {
  id: string;
  type: 'file' | 'directory';
  name: string;
  parentId: string | null;
  fileType?: FileType | undefined;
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

export interface WorkspaceSyncSnapshotResponse {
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
    unclassified?: boolean | undefined;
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
  unclassified?: boolean | undefined;
}

export interface WorkspaceSyncCommitCommand {
  operationId: string;
  transactionId: string;
  clientId: string;
  baseRevision: string;
  operations: WorkspaceSyncOperation[];
}

export interface WorkspaceSyncCommitResponse {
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
}

export interface WorkspaceSyncContentRequest {
  remoteId: string;
  fileType: FileType;
  contentRevision?: string | undefined;
}

export interface WorkspaceSyncContentResult {
  remoteId: string;
  fileType: FileType;
  status: 'ok' | 'not_found';
  draft?: Record<string, unknown> | undefined;
}

export interface WorkspaceSyncContentsResponse {
  applicationId: string;
  items: WorkspaceSyncContentResult[];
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

  getSnapshot(signal?: AbortSignal): Promise<WorkspaceSyncSnapshotResponse> {
    return this.client.request(
      `/app/workspace/${encodeURIComponent(this.applicationId)}/snapshot`,
      {
        signal,
        timeoutMs: 20_000,
        cache: 'no-store',
      },
    );
  }

  getChanges(
    sinceRevision: string,
    signal?: AbortSignal,
  ): Promise<{
    applicationId: string;
    mode?: WorkspaceSyncMode | undefined;
    revision: string;
    minRetainedRevision: string;
    resetRequired: boolean;
    changes: WorkspaceSyncChange[];
  }> {
    return this.client.request(`/app/workspace/${encodeURIComponent(this.applicationId)}/changes`, {
      query: { sinceRevision },
      signal,
      timeoutMs: 20_000,
      cache: 'no-store',
    });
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
    return this.client.request(`/app/workspace/${encodeURIComponent(this.applicationId)}/commit`, {
      method: 'POST',
      body: command,
      signal,
      timeoutMs: 60_000,
    });
  }

  setMode(mode: WorkspaceSyncMode): Promise<WorkspaceSyncSnapshotResponse> {
    return this.client.request(`/app/workspace/${encodeURIComponent(this.applicationId)}/mode`, {
      method: 'POST',
      body: { mode },
      timeoutMs: 30_000,
    });
  }
}
