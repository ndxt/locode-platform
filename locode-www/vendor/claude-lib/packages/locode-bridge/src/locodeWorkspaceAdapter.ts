import { isMarkdownDocType } from '@shenbi/schema';
import type {
  DirEntry,
  FileStat,
  GrepMatch,
  WorkspaceAdapter,
  WorkspaceTextEncoding,
  WorkspaceTextFile,
} from '@local/claude-code-agent-runtime/browser';
import { isSkillReferenceUri } from '@local/claude-code-agent-runtime/browser';
import type {
  FileContent,
  DocType,
  FSNodeMetadata,
  VirtualFileSystemAdapter,
} from '@shenbi/editor-core';
import { DOC_TYPE_EXTENSIONS, toWorkspaceRelativePath } from '@shenbi/editor-core';
import { resolveAgentApiPath } from './agentApi.js';
import {
  parseLocodePlanCreateInput,
  type LocodePlanDocumentCreator,
} from './locodePlanCreationTools.js';
import { workspaceDirectoryId } from '@local/claude-code-agent-locode-mcp/browser';
import { normalizeGatewayApiId } from '@shenbi/schema';
import type { LocodeArtifactStageScope } from '@local/claude-code-agent-locode-mcp/runtime-tools';

const WORKSPACE_ROOT = '/workspace';
const DEFAULT_MAX_BYTES = 256 * 1024;
const SKILL_RESOURCE_PREFIX = 'skill://';
const SKILL_RESOURCE_SERVER = 'locode-skills';
const LOCODE_DATABASE_SNAPSHOT_PREFIX = '__db_resource__';

// This host stores JSON/Markdown; TSX requires a different storage capability.
const FILE_SUFFIXES = (Object.entries(DOC_TYPE_EXTENSIONS) as Array<[DocType, string]>)
  .filter(([, suffix]) => suffix.endsWith('.json') || suffix === '.md')
  .map(([docType, suffix]) => ({ suffix, docType }));

export interface LocodeWorkspaceAdapterOptions {
  projectId: string;
  vfs: VirtualFileSystemAdapter;
  root?: string;
  onDidChange?: ((change?: LocodeWorkspaceChange) => void | Promise<void>) | undefined;
}

export interface LocodeWorkspaceChange {
  operation: 'create' | 'write' | 'delete' | 'move';
  fileId: string;
  path: string;
  previousPath?: string | undefined;
  docType?: DocType | undefined;
  content?: FileContent | undefined;
}

export type LocodeWorkspaceAdapter = WorkspaceAdapter & {
  /** Convert a known tool path to the actual project-relative file path. */
  toProjectRelativePath(path: string): string;
  setPlanDocumentPath(path: string): void;
  createPlanDocument: LocodePlanDocumentCreator;
  listFiles(): Promise<DirEntry[]>;
  nodeIdForPath(path: string): Promise<string | undefined>;
  fileIdForPath(path: string): Promise<string | undefined>;
  pathForFileId(fileId: string): Promise<string | undefined>;
  /** Resolve a native artifact remoteId, which may differ from its local VFS node id. */
  pathForArtifactId(fileId: string): Promise<string | undefined>;
  refreshAfterRemoteWrite(): Promise<void>;
  reconcileCommittedArtifacts(fileIds: readonly string[]): Promise<string[]>;
  prepareArtifactStage(scope: LocodeArtifactStageScope): Promise<void>;
  resolveArtifactReference(
    path: string,
    source: { version?: string | undefined; content: string },
    requireSynced?: boolean,
  ): Promise<{
    fileId: string;
    docType: DocType;
    expectedNodeRevision?: string;
    expectedContentRevision?: string;
  }>;
  dispose(): void;
};

export function createLocodeWorkspaceAdapter({
  projectId,
  vfs,
  root = WORKSPACE_ROOT,
  onDidChange,
}: LocodeWorkspaceAdapterOptions): LocodeWorkspaceAdapter {
  const workspaceRoot = normalizeAbsoluteRoot(root);
  let initializePromise: Promise<void> | undefined;
  let nodeSnapshotPromise: Promise<FSNodeMetadata[]> | undefined;
  let workspaceChangeTimer: ReturnType<typeof setTimeout> | undefined;
  let mutationTail: Promise<void> = Promise.resolve();
  let disposed = false;
  let planDocumentPath: string | undefined;

  async function enqueueWorkspaceMutation<T>(operation: () => Promise<T>): Promise<T> {
    const previous = mutationTail;
    let release!: () => void;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    mutationTail = previous.catch(() => undefined).then(() => gate);
    await previous.catch(() => undefined);
    try {
      return await operation();
    } finally {
      release();
    }
  }

  const invalidateNodeSnapshot = (): void => {
    nodeSnapshotPromise = undefined;
  };

  const scheduleWorkspaceChange = (): void => {
    invalidateNodeSnapshot();
    if (!onDidChange || disposed || workspaceChangeTimer !== undefined) return;
    workspaceChangeTimer = setTimeout(() => {
      workspaceChangeTimer = undefined;
      if (!disposed) void onDidChange();
    }, 0);
  };

  const emitWorkspaceChange = async (change?: LocodeWorkspaceChange): Promise<void> => {
    invalidateNodeSnapshot();
    if (workspaceChangeTimer !== undefined) {
      clearTimeout(workspaceChangeTimer);
      workspaceChangeTimer = undefined;
    }
    await onDidChange?.(change);
  };

  const unsubscribeWorkspace = vfs.subscribeWorkspace?.(projectId, () => {
    scheduleWorkspaceChange();
  });

  async function ensureInitialized(): Promise<void> {
    if (!initializePromise) {
      initializePromise = vfs.initialize(projectId);
    }
    const pending = initializePromise;
    try {
      await pending;
    } catch (error) {
      if (initializePromise === pending) initializePromise = undefined;
      throw error;
    }
  }

  async function listNodes(): Promise<FSNodeMetadata[]> {
    await ensureInitialized();
    if (!nodeSnapshotPromise) {
      nodeSnapshotPromise = (
        vfs.getSnapshot
          ? vfs.getSnapshot(projectId).then((snapshot) => snapshot.nodes)
          : vfs.listTree(projectId)
      ).then((nodes) => nodes.filter((node) => !isLocodeDatabaseSnapshotNode(node)));
    }
    const pending = nodeSnapshotPromise;
    try {
      return await pending;
    } catch (error) {
      if (nodeSnapshotPromise === pending) nodeSnapshotPromise = undefined;
      throw error;
    }
  }

  async function findNodeByWorkspacePath(path: string): Promise<FSNodeMetadata | undefined> {
    const nodePath = toNodePath(
      resolveWorkspacePath(path, workspaceRoot, workspaceRoot),
      workspaceRoot,
    );
    if (nodePath === '') return undefined;
    const visibleNode = (await listNodes()).find(
      (node) => normalizeNodePath(node.path) === nodePath,
    );
    if (visibleNode) return visibleNode;
    return await findHiddenDatabaseSnapshotByPath(nodePath);
  }

  async function findNodeById(fileId: string): Promise<FSNodeMetadata | undefined> {
    const visibleNode = (await listNodes()).find((node) => node.id === fileId);
    if (visibleNode) return visibleNode;
    if (!isLocodeDatabaseSnapshotId(fileId)) return undefined;
    return normalizeHiddenDatabaseSnapshotNode(await vfs.getNode(projectId, fileId));
  }

  async function findHiddenDatabaseSnapshotByPath(
    nodePath: string,
  ): Promise<FSNodeMetadata | undefined> {
    if (!isLocodeDatabaseSnapshotRequestPath(nodePath)) return undefined;

    const pathCandidates = hiddenDatabaseSnapshotPathCandidates(nodePath);
    for (const candidate of pathCandidates) {
      const node = normalizeHiddenDatabaseSnapshotNode(
        await vfs.getNodeByPath(projectId, candidate),
      );
      if (node) return node;
    }

    if (dirnameNodePath(nodePath) !== '') return undefined;
    const fileId = locodeDatabaseSnapshotIdFromPath(nodePath);
    if (!fileId) return undefined;
    return normalizeHiddenDatabaseSnapshotNode(await vfs.getNode(projectId, fileId));
  }

  async function readTextWithMetadata(path: string): Promise<WorkspaceTextFile> {
    if (isSkillResourceUri(path)) return readSkillResourceWithMetadata(path);
    const fullPath = resolveWorkspacePath(path, workspaceRoot, workspaceRoot);
    const node = await findNodeByWorkspacePath(fullPath);
    if (!node || node.type !== 'file') {
      return {
        exists: false,
        content: '',
        encoding: 'utf8' as WorkspaceTextEncoding,
        lineEndings: 'LF' as const,
        mtimeMs: 0,
        contentHash: hashText(''),
        version: 'missing',
      };
    }
    const versioned = vfs.readFileVersioned
      ? await vfs.readFileVersioned(projectId, node.id)
      : undefined;
    const currentNode = versioned?.node ?? node;
    const content = versioned?.content ?? (await vfs.readFile(projectId, node.id));
    const text = stringifyFileContent(content);
    return {
      exists: true,
      content: text,
      encoding: 'utf8' as WorkspaceTextEncoding,
      lineEndings: 'LF' as const,
      mtimeMs: currentNode.updatedAt,
      contentHash: hashText(text),
      version:
        versioned === undefined
          ? versionForNode(currentNode)
          : versionForLocalRevision(currentNode.id, versioned.localRevision),
      persistence: await persistenceFor(currentNode, versioned?.localRevision),
    };
  }

  async function persistenceFor(
    node: FSNodeMetadata,
    localRevision?: number,
  ): Promise<NonNullable<WorkspaceTextFile['persistence']>> {
    const unknown = {
      syncStatus: 'unknown',
      fileId: node.id,
      nativeSaved: false,
      operations: [],
      guidance:
        'Only the workspace copy is known. Read this path once for a fresh synchronization snapshot; no completion is implied. Retain original operation IDs and use native synchronization recovery for an unresolved write. Do not replay it or use an outbox ID as an artifact stageId.',
    };
    try {
      const [state, details] = await Promise.all([
        vfs.getFileSyncState?.(projectId, node.id),
        vfs.getSyncDetails?.(projectId),
      ]);
      const operations = (details?.operations ?? [])
        .filter((operation) => operation.aggregateIds.includes(node.id))
        .map(({ id, state, attempts }) => ({ id, state, attempts }));
      const blocked = details?.summary.blocked;
      const errorCode =
        blocked &&
        (blocked.fileIds?.includes(node.id) ||
          operations.some((operation) => operation.id === blocked.operationId))
          ? blocked.code
          : details?.fileIssues?.find((issue) => issue.fileId === node.id)?.code;
      const nativeSaved = Boolean(
        Array.isArray(details?.operations) &&
        !errorCode &&
        state?.status === 'clean' &&
        state.remoteId &&
        state.remoteNodeRevision &&
        state.remoteContentRevision &&
        localRevision !== undefined &&
        state.localRevision === localRevision &&
        operations.length === 0,
      );
      let guidance = unknown.guidance;
      if (nativeSaved) {
        guidance =
          'Native draft synchronization is acknowledged for this local revision. Independently read saved content with mcp__locode_file__read before claiming delivery or running the draft.';
      } else if (
        state?.status === 'pending' ||
        state?.status === 'syncing' ||
        state?.status === 'local-only'
      ) {
        guidance =
          'The workspace copy exists; native saving is pending. Let the existing synchronization finish, then Read this same path once for current facts. After clean synchronization, independently use mcp__locode_file__read. Do not repeat Write or commit to wait for synchronization.';
      } else if (
        errorCode ||
        state?.status === 'error' ||
        state?.status === 'conflict' ||
        state?.status === 'recovery'
      ) {
        guidance =
          'Native saving is unresolved or failed; the workspace copy remains. Inspect the original operation and error in native synchronization recovery. Only a confirmed rejection permits a corrected new intent; unknown outcomes require original-receipt inspection, never replay or a substitute artifact stageId.';
      }
      return {
        ...unknown,
        syncStatus: state?.status ?? 'unknown',
        ...(state?.remoteId ? { remoteId: state.remoteId } : {}),
        ...(state?.remoteNodeRevision ? { remoteNodeRevision: state.remoteNodeRevision } : {}),
        ...(state?.remoteContentRevision
          ? { remoteContentRevision: state.remoteContentRevision }
          : {}),
        nativeSaved,
        operations,
        ...(errorCode ? { errorCode } : {}),
        guidance,
      };
    } catch {
      // The local write may already have committed; an unavailable status is not a false failure.
      return unknown;
    }
  }

  async function ensureDirectoryPath(
    nodePath: string,
    createDirs: boolean,
  ): Promise<string | null> {
    const normalized = normalizeNodePath(nodePath);
    if (normalized === '') return null;
    const nodes = await listNodes();
    const existing = nodes.find((node) => normalizeNodePath(node.path) === normalized);
    if (existing) {
      if (existing.type !== 'directory') throw new Error(`Path is not a directory: ${nodePath}`);
      return existing.id;
    }
    if (!createDirs) throw new Error(`Directory does not exist: ${nodePath}`);

    const parts = normalized.split('/').filter(Boolean);
    const nodesByPath = new Map(nodes.map((node) => [normalizeNodePath(node.path), node]));
    let parentId: string | null = null;
    let currentPath = '';
    for (const part of parts) {
      currentPath = `${currentPath}/${part}`;
      const current = nodesByPath.get(currentPath);
      if (current) {
        if (current.type !== 'directory')
          throw new Error(`Path is not a directory: ${currentPath}`);
        parentId = current.id;
        continue;
      }
      try {
        const created = await vfs.createDirectory(projectId, parentId, part, {
          id: workspaceDirectoryId(currentPath.split('/').filter(Boolean)),
          expectedPathAbsent: vfs.capabilities?.atomicCreateDirectoryCas === true,
        });
        invalidateNodeSnapshot();
        nodesByPath.set(normalizeNodePath(created.path), created);
        parentId = created.id;
      } catch (error) {
        if (errorCode(error) !== 'AGENT_WRITE_CONFLICT') throw error;
        invalidateNodeSnapshot();
        const raced = await vfs.getNodeByPath(projectId, currentPath);
        if (!raced || raced.type !== 'directory') throw error;
        nodesByPath.set(normalizeNodePath(raced.path), raced);
        parentId = raced.id;
      }
    }
    scheduleWorkspaceChange();
    return parentId;
  }

  async function stagingNodes(scope: LocodeArtifactStageScope): Promise<FSNodeMetadata[]> {
    invalidateNodeSnapshot();
    const nodes = await listNodes();
    const byId = new Map(nodes.map((node) => [node.id, node]));
    const requested = 'paths' in scope ? scope.paths : scope.fileIds;
    if (!requested.length) throw new Error('Select at least one saved artifact before staging.');
    const dependencies = new Map<string, FSNodeMetadata>();
    for (const reference of requested) {
      const nodePath =
        'paths' in scope
          ? toNodePath(resolveWorkspacePath(reference, workspaceRoot, workspaceRoot), workspaceRoot)
          : undefined;
      const matches = nodes.filter((node) =>
        nodePath !== undefined
          ? normalizeNodePath(node.path) === normalizeNodePath(nodePath)
          : node.id === reference || node.remoteId === reference,
      );
      if (matches.length !== 1 || matches[0]!.type !== 'file')
        throw workspaceWriteConflict(
          `Selected artifact identity is missing or ambiguous: ${reference}`,
        );
      let node: FSNodeMetadata | undefined = matches[0]!;
      const selectedFileId = node.id;
      let selectedIsNewLocalMarkdown = false;
      const visited = new Set<string>();
      while (node) {
        if (visited.has(node.id))
          throw workspaceWriteConflict('Selected artifact has cyclic parents.');
        visited.add(node.id);
        const versioned =
          node.type === 'file' ? await vfs.readFileVersioned?.(projectId, node.id) : undefined;
        if (versioned) {
          if (
            versioned.node.id !== node.id ||
            versioned.node.path !== node.path ||
            versioned.node.parentId !== node.parentId
          )
            throw workspaceWriteConflict(
              'Selected artifact identity changed while checking its saved draft.',
            );
          node = versioned.node;
        }
        const state = await vfs.getFileSyncState?.(projectId, node.id);
        if (state)
          node = {
            ...node,
            syncStatus: state.status,
            localRevision: state.localRevision,
            remoteId: state.remoteId,
            remoteNodeRevision: state.remoteNodeRevision,
            remoteContentRevision: state.remoteContentRevision,
          };
        const newLocalMarkdown =
          node.id === selectedFileId &&
          node.type === 'file' &&
          isMarkdownDocType(node.docType) &&
          (node.syncStatus === 'local-only' || node.syncStatus === 'pending') &&
          Boolean(node.remoteId) &&
          node.remoteId === node.id &&
          !node.remoteNodeRevision &&
          !node.remoteContentRevision;
        if (node.id === selectedFileId) selectedIsNewLocalMarkdown = newLocalMarkdown;
        // The artifact commit builds missing manifest directories atomically from the exact
        // selected path. Permit those local-only ancestors only for one explicitly selected
        // new Markdown document; never stage the directory or its sibling outbox records.
        const newLocalMarkdownParent =
          requested.length === 1 &&
          selectedIsNewLocalMarkdown &&
          node.type === 'directory' &&
          (node.syncStatus === 'local-only' || node.syncStatus === 'pending') &&
          !node.remoteId &&
          !node.remoteNodeRevision &&
          !node.remoteContentRevision;
        if (
          !newLocalMarkdown &&
          !newLocalMarkdownParent &&
          (node.syncStatus !== 'clean' ||
            !node.remoteNodeRevision ||
            (node.type === 'file' && (!node.remoteId || !node.remoteContentRevision)))
        )
          throw workspaceWriteConflict(
            `Selected artifact or directory is not synchronized: ${node.path} (syncStatus=${String(node.syncStatus)}, missingRemoteId=${node.type === 'file' && !node.remoteId}, missingNodeRevision=${!node.remoteNodeRevision}, missingContentRevision=${node.type === 'file' && !node.remoteContentRevision}). Wait for existing pending/syncing to finish; for error/conflict/recovery, inspect the original sync error or receipt first. Do not replay. Only new local Markdown has a staging exception.`,
          );
        dependencies.set(node.id, node);
        if (!node.parentId) break;
        const parent = byId.get(node.parentId);
        if (!parent || parent.type !== 'directory')
          throw workspaceWriteConflict(
            `Selected artifact directory is unavailable: ${node.parentId}`,
          );
        node = parent;
      }
    }
    return [...dependencies.values()].sort((left, right) => left.id.localeCompare(right.id));
  }

  function stagingBaseline(node: FSNodeMetadata) {
    return {
      id: node.id,
      path: node.path,
      parentId: node.parentId,
      localRevision: node.localRevision,
      remoteId: node.remoteId,
      remoteNodeRevision: node.remoteNodeRevision,
      remoteContentRevision: node.remoteContentRevision,
    };
  }

  async function writeWorkspaceText(
    path: string,
    content: string,
    options: Parameters<WorkspaceAdapter['writeTextAtomic']>[2],
    forcedPlanId?: string,
  ) {
    if (isSkillResourceUri(path)) throw new Error('Skill resources are read-only.');
    const fullPath = resolveWorkspacePath(path, workspaceRoot, workspaceRoot);
    const nodePath = toNodePath(fullPath, workspaceRoot);
    if (!nodePath) throw new Error('Cannot write the workspace root.');
    const parsedContent = parseLocodeFileContent(content, fullPath);
    const fileInfo = inferLocodeFile(fullPath);
    if (
      fileInfo.docType === 'api' &&
      parsedContent &&
      typeof parsedContent === 'object' &&
      Object.hasOwn(parsedContent, 'id')
    ) {
      const api = parsedContent as Record<string, unknown>;
      api.id = normalizeGatewayApiId(api.id);
    }
    return await enqueueWorkspaceMutation(async () => {
      invalidateNodeSnapshot();
      const existingNode = await findNodeByWorkspacePath(fullPath);
      const exists = existingNode !== undefined;
      if (options.expectedExists !== undefined && options.expectedExists !== exists) {
        throw workspaceWriteConflict('File existence changed since it was read.');
      }
      if (existingNode) {
        if (existingNode.type !== 'file') {
          throw workspaceWriteConflict(`Cannot write a directory: ${fullPath}`);
        }
        const versionedBefore = vfs.readFileVersioned
          ? await vfs.readFileVersioned(projectId, existingNode.id)
          : undefined;
        const currentNode = versionedBefore?.node ?? existingNode;
        const currentContent =
          versionedBefore?.content ?? (await vfs.readFile(projectId, existingNode.id));
        const currentText = stringifyFileContent(currentContent);
        const currentVersion =
          versionedBefore === undefined
            ? versionForNode(currentNode)
            : versionForLocalRevision(currentNode.id, versionedBefore.localRevision);
        if (options.expectedVersion !== undefined && options.expectedVersion !== currentVersion) {
          throw workspaceWriteConflict('File has changed since it was read.');
        }
        if (
          options.expectedContentHash !== undefined &&
          options.expectedContentHash !== hashText(currentText)
        ) {
          throw workspaceWriteConflict('File has changed since it was read.');
        }
        if (
          options.expectedMtimeMs !== undefined &&
          options.expectedMtimeMs !== currentNode.updatedAt
        ) {
          throw workspaceWriteConflict('File has changed since it was read.');
        }
        const guarded =
          options.expectedExists !== undefined ||
          options.expectedVersion !== undefined ||
          options.expectedContentHash !== undefined ||
          options.expectedMtimeMs !== undefined;
        if (guarded && (!vfs.writeFileAtomic || versionedBefore === undefined)) {
          throw workspaceCasUnavailable(fullPath);
        }
        const written = vfs.writeFileAtomic
          ? await vfs.writeFileAtomic(projectId, existingNode.id, parsedContent, {
              expectedLocalRevision: versionedBefore?.localRevision,
            })
          : undefined;
        if (!written) await vfs.writeFile(projectId, existingNode.id, parsedContent);
        const writtenNode = written?.node ?? currentNode;
        const writtenContent = written?.content ?? parsedContent;
        await emitWorkspaceChange({
          operation: 'write',
          fileId: existingNode.id,
          path: toWorkspaceRelativePath(writtenNode.path),
          docType: existingNode.docType,
          content: writtenContent,
        });
        return {
          mtimeMs: writtenNode.updatedAt,
          contentHash: hashText(stringifyFileContent(writtenContent)),
          version:
            written === undefined
              ? versionForNode(writtenNode)
              : versionForLocalRevision(writtenNode.id, written.localRevision),
          persistence: await persistenceFor(writtenNode, written?.localRevision),
        };
      }

      if (options.expectedExists === true) {
        throw workspaceWriteConflict('File existence changed since it was read.');
      }
      const parentNodePath = dirnameNodePath(nodePath);
      const parentId = await ensureDirectoryPath(parentNodePath, options.createDirs === true);
      const requestedFileId =
        forcedPlanId ??
        (parsedContent && typeof parsedContent === 'object' && !Array.isArray(parsedContent)
          ? extractRequestedFileId(parsedContent as Record<string, unknown>)
          : undefined);
      const created = await vfs.createFile(
        projectId,
        parentId,
        fileInfo.name,
        (forcedPlanId || fullPath === planDocumentPath) && isMarkdownDocType(fileInfo.docType)
          ? 'plan'
          : fileInfo.docType,
        parsedContent,
        {
          ...(requestedFileId ? { id: requestedFileId } : {}),
          expectedPathAbsent: options.expectedExists === false,
        },
      );
      const versionedCreated = vfs.readFileVersioned
        ? await vfs.readFileVersioned(projectId, created.id)
        : undefined;
      const persistedNode = versionedCreated?.node ?? created;
      const persistedContent = versionedCreated?.content ?? parsedContent;
      await emitWorkspaceChange({
        operation: 'create',
        fileId: created.id,
        path: toWorkspaceRelativePath(persistedNode.path),
        docType: created.docType,
        content: persistedContent,
      });
      return {
        mtimeMs: persistedNode.updatedAt,
        contentHash: hashText(stringifyFileContent(persistedContent)),
        version:
          versionedCreated === undefined
            ? versionForNode(persistedNode)
            : versionForLocalRevision(persistedNode.id, versionedCreated.localRevision),
        persistence: await persistenceFor(persistedNode, versionedCreated?.localRevision),
      };
    });
  }

  const adapter: LocodeWorkspaceAdapter = {
    toProjectRelativePath(path) {
      return toWorkspaceRelativePath(
        toNodePath(resolveWorkspacePath(path, workspaceRoot, workspaceRoot), workspaceRoot),
      );
    },
    async prepareArtifactStage(scope) {
      if (disposed) throw new Error('The Locode workspace has been closed.');
      await ensureInitialized();
      await enqueueWorkspaceMutation(async () => {
        const selected = await stagingNodes(scope);
        const before = selected.map(stagingBaseline);
        await adapter.refreshAfterRemoteWrite();
        const after = (await stagingNodes(scope)).map(stagingBaseline);
        if (JSON.stringify(before) !== JSON.stringify(after))
          throw workspaceWriteConflict(
            'Selected draft identity or versions changed. Read and compare this target before staging again.',
          );
      });
    },
    async resolveArtifactReference(path, source, requireSynced = false) {
      invalidateNodeSnapshot();
      const located = await findNodeByWorkspacePath(path);
      if (!located?.docType || located.type !== 'file')
        throw new Error(`Workspace artifact does not exist: ${path}`);
      const versioned = await vfs.readFileVersioned?.(projectId, located.id);
      const storedState = await vfs.getFileSyncState?.(projectId, located.id);
      const node = {
        ...(versioned?.node ?? located),
        ...(storedState
          ? {
              syncStatus: storedState.status,
              localRevision: storedState.localRevision,
              remoteId: storedState.remoteId,
              remoteNodeRevision: storedState.remoteNodeRevision,
              remoteContentRevision: storedState.remoteContentRevision,
            }
          : {}),
      };
      const currentVersion = versioned
        ? versionForLocalRevision(node.id, versioned.localRevision)
        : versionForNode(node);
      const content = versioned?.content ?? (await vfs.readFile(projectId, node.id));
      if (
        node.path !== located.path ||
        node.docType !== located.docType ||
        (source.version !== undefined && currentVersion !== source.version) ||
        stringifyFileContent(content) !== source.content
      ) {
        throw workspaceWriteConflict(
          'File changed while preparing the artifact. Read and stage it again.',
        );
      }
      if (
        requireSynced &&
        (node.syncStatus !== 'clean' ||
          !node.remoteId ||
          !node.remoteNodeRevision ||
          !node.remoteContentRevision)
      ) {
        const newLocalMarkdown =
          isMarkdownDocType(node.docType) &&
          (node.syncStatus === 'local-only' || node.syncStatus === 'pending') &&
          node.remoteId === node.id &&
          !node.remoteNodeRevision &&
          !node.remoteContentRevision;
        if (!newLocalMarkdown)
          throw workspaceWriteConflict(
            'File changed or is not synchronized. Wait for draft synchronization and stage it again.',
          );
      }
      // Local-only documents already have a VFS-owned identity. Never substitute a stale body.id.
      return {
        fileId: node.remoteId ?? node.id,
        docType: located.docType,
        ...(requireSynced
          ? {
              expectedNodeRevision: node.remoteNodeRevision!,
              expectedContentRevision: node.remoteContentRevision!,
            }
          : {}),
      };
    },
    async refreshAfterRemoteWrite() {
      if (disposed) throw new Error('The Locode workspace has been closed.');
      await ensureInitialized();
      if (!vfs.requestRemotePull) {
        throw new Error('This workspace host does not support automatic remote synchronization.');
      }
      await vfs.requestRemotePull(projectId, { fresh: true, readOnly: true });
      if (disposed) throw new Error('The Locode workspace was closed during synchronization.');
      // Remote adapters need not emit notifications. Invalidate explicitly before
      // the next Read/Glob, without triggering another host refresh recursively.
      invalidateNodeSnapshot();
    },
    async reconcileCommittedArtifacts(fileIds) {
      if (disposed) throw new Error('The Locode workspace has been closed.');
      if (!fileIds.length) return [];
      if (!vfs.reconcileRemoteCopies)
        throw new Error('This workspace host cannot reconcile committed artifact copies.');
      const changed = await vfs.reconcileRemoteCopies(projectId, fileIds);
      invalidateNodeSnapshot();
      return changed;
    },
    capabilities: {
      atomicWriteCas: Boolean(vfs.readFileVersioned && vfs.writeFileAtomic),
      atomicCreateDirectoryCas: vfs.capabilities?.atomicCreateDirectoryCas === true,
    },
    cwd: () => workspaceRoot,
    async resolvePath(input, cwd = workspaceRoot) {
      if (isSkillResourceUri(input)) return input;
      return resolveWorkspacePath(input, cwd, workspaceRoot);
    },
    isSamePath(a, b) {
      if (isSkillResourceUri(a) || isSkillResourceUri(b)) return a === b;
      return normalizeWorkspacePath(a, workspaceRoot) === normalizeWorkspacePath(b, workspaceRoot);
    },
    async stat(path): Promise<FileStat> {
      if (isSkillResourceUri(path)) {
        const file = await readSkillResourceWithMetadata(path);
        return {
          exists: file.exists,
          isFile: file.exists,
          isDirectory: false,
          size: file.exists ? byteLength(file.content) : 0,
          mtimeMs: file.mtimeMs,
          version: file.version,
        };
      }
      const fullPath = resolveWorkspacePath(path, workspaceRoot, workspaceRoot);
      if (fullPath === workspaceRoot) {
        return { exists: true, isFile: false, isDirectory: true, size: 0 };
      }
      const nodePath = toNodePath(fullPath, workspaceRoot);
      const node = await findNodeByWorkspacePath(fullPath);
      if (node?.type === 'file') {
        const file = await readTextWithMetadata(fullPath);
        return {
          exists: file.exists,
          isFile: file.exists,
          isDirectory: false,
          size: file.exists ? byteLength(file.content) : 0,
          ...(file.mtimeMs !== undefined ? { mtimeMs: file.mtimeMs } : {}),
          ...(file.version !== undefined ? { version: file.version } : {}),
        };
      }
      if (node) {
        return {
          exists: true,
          isFile: false,
          isDirectory: true,
          size: node.size ?? 0,
          mtimeMs: node.updatedAt,
          version: versionForNode(node),
        };
      }
      const nodes = await listNodes();
      const prefix = `${nodePath}/`;
      const hasChildren = nodes.some((item) => normalizeNodePath(item.path).startsWith(prefix));
      return { exists: hasChildren, isFile: false, isDirectory: hasChildren, size: 0 };
    },
    async readTextRange(path, options) {
      const file = await readTextWithMetadata(path);
      if (!file.exists) throw new Error(`ENOENT: file not found ${path}`);
      const lines = file.content.split('\n');
      const startLine = Math.max(1, options.offsetLine ?? 1);
      const startIndex = startLine - 1;
      const endIndex =
        options.limitLines === undefined
          ? lines.length
          : startIndex + Math.max(0, options.limitLines);
      let selected = lines.slice(startIndex, endIndex).join('\n');
      let truncated = false;
      const maxBytes = options.maxBytes ?? DEFAULT_MAX_BYTES;
      if (byteLength(selected) > maxBytes) {
        selected = selected.slice(0, maxBytes);
        truncated = true;
      }
      return {
        content: selected,
        startLine,
        numLines: selected.length ? selected.split('\n').length : 0,
        totalLines: file.content.length ? lines.length : 0,
        totalBytes: byteLength(file.content),
        readBytes: byteLength(selected),
        ...(file.mtimeMs !== undefined ? { mtimeMs: file.mtimeMs } : {}),
        ...(file.contentHash !== undefined ? { contentHash: file.contentHash } : {}),
        ...(file.version !== undefined ? { version: file.version } : {}),
        truncated,
        ...(file.contextSource ? { contextSource: file.contextSource } : {}),
        ...(file.persistence ? { persistence: file.persistence } : {}),
      };
    },
    readTextWithMetadata,
    setPlanDocumentPath(path) {
      planDocumentPath = resolveWorkspacePath(path, workspaceRoot, workspaceRoot);
    },
    writeTextAtomic: writeWorkspaceText,
    async createPlanDocument(input) {
      const value = parseLocodePlanCreateInput(input);
      const documentId = globalThis.crypto.randomUUID().replace(/-/g, '');
      const fullPath = resolveWorkspacePath(value.path, workspaceRoot, workspaceRoot);
      try {
        await writeWorkspaceText(
          fullPath,
          value.source,
          {
            expectedExists: false,
            createDirs: true,
          },
          documentId,
        );
      } catch (error) {
        // createFile may have persisted its node before its Outbox setup failed. Preserve
        // that exact identity instead of inviting another create with a replacement ID.
        invalidateNodeSnapshot();
        const node = await findNodeByWorkspacePath(fullPath);
        if (node?.id !== documentId || node.docType !== 'plan') throw error;
        return {
          documentId,
          path: value.path,
          warning: error instanceof Error ? error.message : String(error),
        };
      }
      return { documentId, path: value.path };
    },
    async listDir(path): Promise<DirEntry[]> {
      const fullPath = resolveWorkspacePath(path, workspaceRoot, workspaceRoot);
      if (fullPath !== workspaceRoot) {
        const info = await adapter.stat(fullPath);
        if (!info.exists || !info.isDirectory)
          throw new Error(`ENOTDIR: not a directory ${fullPath}`);
      }
      const nodePath = fullPath === workspaceRoot ? '' : toNodePath(fullPath, workspaceRoot);
      const nodes = await listNodes();
      const parent = nodePath
        ? nodes.find(
            (node) => normalizeNodePath(node.path) === nodePath && node.type === 'directory',
          )
        : undefined;
      const parentId = nodePath ? parent?.id : null;
      const children = nodes.filter((node) => node.parentId === parentId);
      return children
        .map((node) => ({
          name: displayNameForNode(node),
          path: toWorkspaceRelativePath(node.path),
          isFile: node.type === 'file',
          isDirectory: node.type === 'directory',
        }))
        .sort(compareDirEntries);
    },
    async createDirectory(path, options) {
      if (isSkillResourceUri(path)) throw new Error('Skill resources are read-only.');
      const fullPath = resolveWorkspacePath(path, workspaceRoot, workspaceRoot);
      if (fullPath === workspaceRoot) return;
      await enqueueWorkspaceMutation(async () => {
        invalidateNodeSnapshot();
        await ensureDirectoryPath(toNodePath(fullPath, workspaceRoot), options?.recursive === true);
      });
    },
    async glob(pattern, options) {
      const base = resolveWorkspacePath(
        options?.cwd ?? workspaceRoot,
        workspaceRoot,
        workspaceRoot,
      );
      const re = globToRegExp(pattern);
      const files = await adapter.listFiles();
      return limitItems(
        files
          .map((file) =>
            relativeSearchPath(base, resolveWorkspacePath(file.path, workspaceRoot, workspaceRoot)),
          )
          .filter((file): file is string => file !== undefined)
          .filter((file) => re.test(file))
          .sort((a, b) => a.localeCompare(b)),
        options?.maxResults,
      );
    },
    async grep(pattern, options): Promise<GrepMatch[]> {
      const base = resolveWorkspacePath(
        options?.cwd ?? workspaceRoot,
        workspaceRoot,
        workspaceRoot,
      );
      const include = options?.include ? globToRegExp(options.include) : undefined;
      if (vfs.searchWorkspace) {
        const maxMatches = options?.maxMatches
          ? Math.max(1, options.maxMatches)
          : Number.POSITIVE_INFINITY;
        const matches: GrepMatch[] = [];
        let cursor: string | undefined;
        do {
          const result = await vfs.searchWorkspace(projectId, {
            kind: 'regex',
            query: pattern,
            limit: Number.isFinite(maxMatches)
              ? Math.min(1_000, Math.max(maxMatches * 2, 100))
              : 1_000,
            ...(cursor ? { cursor } : {}),
          });
          for (const match of result.matches) {
            const absolutePath = nodePathToWorkspacePath(match.path, workspaceRoot);
            const relative = relativeSearchPath(base, absolutePath);
            if (relative === undefined) continue;
            if (include && !include.test(relative)) continue;
            matches.push({
              path: relative,
              line: match.line ?? 1,
              text: match.preview ?? '',
            });
            if (matches.length >= maxMatches) return matches;
          }
          cursor = result.nextCursor;
        } while (cursor);
        return matches;
      }
      const re = new RegExp(pattern, 'i');
      const files = await adapter.listFiles();
      const matches: GrepMatch[] = [];
      for (const file of files) {
        const relative = relativeSearchPath(
          base,
          resolveWorkspacePath(file.path, workspaceRoot, workspaceRoot),
        );
        if (relative === undefined) continue;
        if (include && !include.test(relative)) continue;
        const source = await readTextWithMetadata(file.path);
        source.content.split('\n').forEach((line, index) => {
          if (re.test(line)) matches.push({ path: relative, line: index + 1, text: line });
        });
        if (options?.maxMatches && matches.length >= options.maxMatches) {
          return matches.slice(0, options.maxMatches);
        }
      }
      return limitItems(matches, options?.maxMatches);
    },
    async deleteFile(path, options) {
      if (isSkillResourceUri(path)) throw new Error('Skill resources are read-only.');
      const fullPath = resolveWorkspacePath(path, workspaceRoot, workspaceRoot);
      if (fullPath === workspaceRoot) throw new Error('Cannot delete the workspace root.');
      await enqueueWorkspaceMutation(async () => {
        invalidateNodeSnapshot();
        const node = await findNodeByWorkspacePath(fullPath);
        const exists = node !== undefined;
        if (options?.expectedExists !== undefined && options.expectedExists !== exists) {
          throw workspaceWriteConflict('File existence changed since it was read.');
        }
        if (!node) return;
        if (node.type === 'file') {
          const before = await readTextWithMetadata(fullPath);
          if (
            options?.expectedVersion !== undefined &&
            options.expectedVersion !== before.version
          ) {
            throw workspaceWriteConflict('File has changed since it was read.');
          }
          if (
            options?.expectedContentHash !== undefined &&
            options.expectedContentHash !== before.contentHash
          ) {
            throw workspaceWriteConflict('File has changed since it was read.');
          }
          if (
            options?.expectedMtimeMs !== undefined &&
            options.expectedMtimeMs !== before.mtimeMs
          ) {
            throw workspaceWriteConflict('File has changed since it was read.');
          }
          await vfs.deleteFile(projectId, node.id);
        } else {
          await vfs.deleteDirectory(projectId, node.id, options?.recursive === true);
        }
        await emitWorkspaceChange(
          node.type === 'file'
            ? {
                operation: 'delete',
                fileId: node.id,
                path: toWorkspaceRelativePath(node.path),
                docType: node.docType,
              }
            : undefined,
        );
      });
    },
    async movePath(sourceInput, destinationInput, options) {
      if (isSkillResourceUri(sourceInput) || isSkillResourceUri(destinationInput)) {
        throw new Error('Skill resources are read-only.');
      }
      const sourcePath = resolveWorkspacePath(sourceInput, workspaceRoot, workspaceRoot);
      const destinationPath = resolveWorkspacePath(destinationInput, workspaceRoot, workspaceRoot);
      if (sourcePath === workspaceRoot) throw new Error('Cannot move the workspace root.');
      if (sourcePath === destinationPath)
        throw new Error('Source and destination are the same path.');
      if (
        isLocodeDatabaseSnapshotPath(sourcePath) ||
        isLocodeDatabaseSnapshotReference(sourcePath) ||
        isLocodeDatabaseSnapshotPath(destinationPath) ||
        isLocodeDatabaseSnapshotReference(destinationPath)
      ) {
        throw new Error('Hidden DB AI context files cannot be moved or renamed.');
      }

      await enqueueWorkspaceMutation(async () => {
        invalidateNodeSnapshot();
        const sourceNode = await findNodeByWorkspacePath(sourcePath);
        const sourceExists = sourceNode !== undefined;
        if (
          options?.expectedSourceExists !== undefined &&
          options.expectedSourceExists !== sourceExists
        ) {
          throw workspaceWriteConflict('Source existence changed since it was read.');
        }
        if (!sourceNode) throw new Error(`Source path does not exist: ${sourcePath}`);
        if (isLocodeDatabaseSnapshotNode(sourceNode)) {
          throw new Error('Hidden DB AI context files cannot be moved or renamed.');
        }

        const destinationInfo = await adapter.stat(destinationPath);
        if (
          options?.expectedDestinationExists !== undefined &&
          options.expectedDestinationExists !== destinationInfo.exists
        ) {
          throw workspaceWriteConflict('Destination existence changed since it was read.');
        }
        if (destinationInfo.exists) {
          throw new Error(`Destination path already exists: ${destinationPath}`);
        }
        if (sourceNode.type === 'file') {
          const before = await readTextWithMetadata(sourcePath);
          if (
            options?.expectedSourceVersion !== undefined &&
            options.expectedSourceVersion !== before.version
          ) {
            throw workspaceWriteConflict('Source has changed since it was read.');
          }
          if (
            options?.expectedSourceContentHash !== undefined &&
            options.expectedSourceContentHash !== before.contentHash
          ) {
            throw workspaceWriteConflict('Source has changed since it was read.');
          }
          if (
            options?.expectedSourceMtimeMs !== undefined &&
            options.expectedSourceMtimeMs !== before.mtimeMs
          ) {
            throw workspaceWriteConflict('Source has changed since it was read.');
          }
        }
        if (
          sourceNode.type === 'directory' &&
          isSameOrDescendantPath(destinationPath, sourcePath)
        ) {
          throw new Error('Cannot move a directory into itself or one of its descendants.');
        }

        const destinationNodePath = toNodePath(destinationPath, workspaceRoot);
        if (!destinationNodePath)
          throw new Error('Destination path must not be the workspace root.');
        const destinationParentNodePath = dirnameNodePath(destinationNodePath);
        const destinationParentId = await ensureDirectoryPath(destinationParentNodePath, false);
        const targetName =
          sourceNode.type === 'file'
            ? inferCompatibleMoveTarget(sourceNode, destinationPath).name
            : basenamePath(destinationNodePath);
        if (!targetName) throw new Error(`Invalid destination path: ${destinationPath}`);

        const parentChanged = (sourceNode.parentId ?? null) !== destinationParentId;
        const nameChanged = sourceNode.name !== targetName;
        let movedNode = sourceNode;
        if (parentChanged && nameChanged) {
          const sameNameDestination = `${nodePathToWorkspacePath(destinationParentNodePath, workspaceRoot)}/${displayNameForNode(sourceNode)}`;
          if (
            sameNameDestination !== destinationPath &&
            (await adapter.stat(sameNameDestination)).exists
          ) {
            throw new Error(
              `Cannot move and rename in one step because the target directory already contains ${sameNameDestination}. Rename first or choose a destination without that conflict.`,
            );
          }
        }
        if (parentChanged) {
          movedNode = await vfs.move(projectId, movedNode.id, destinationParentId);
        }
        if (nameChanged) {
          movedNode = await vfs.rename(projectId, movedNode.id, targetName);
        }
        await emitWorkspaceChange({
          operation: 'move',
          fileId: movedNode.id,
          previousPath: toWorkspaceRelativePath(sourceNode.path),
          path: toWorkspaceRelativePath(movedNode.path),
          docType: movedNode.type === 'file' ? movedNode.docType : undefined,
        });
      });
    },
    async listFiles() {
      return (await listNodes())
        .filter((node) => node.type === 'file')
        .map((node) => ({
          name: displayNameForNode(node),
          path: toWorkspaceRelativePath(node.path),
          isFile: true,
          isDirectory: false,
        }))
        .sort(compareDirEntries);
    },
    async resolveFileIdentity(path) {
      const node = await findNodeByWorkspacePath(path);
      return node?.type === 'file'
        ? { id: node.id, path: toWorkspaceRelativePath(node.path) }
        : undefined;
    },
    async fileIdForPath(path) {
      const node = await findNodeByWorkspacePath(path);
      return node?.type === 'file' ? node.id : undefined;
    },
    async nodeIdForPath(path) {
      return (await findNodeByWorkspacePath(path))?.id;
    },
    async pathForArtifactId(fileId) {
      invalidateNodeSnapshot();
      for (const node of await listNodes()) {
        if (node.type !== 'file') continue;
        const state = await vfs.getFileSyncState?.(projectId, node.id);
        if ((state?.remoteId ?? node.remoteId ?? node.id) === fileId)
          return toWorkspaceRelativePath(node.path);
      }
      return undefined;
    },
    async pathForFileId(fileId) {
      const node = await findNodeById(fileId);
      return node?.type === 'file' ? toWorkspaceRelativePath(node.path) : undefined;
    },
    dispose() {
      disposed = true;
      if (workspaceChangeTimer !== undefined) {
        clearTimeout(workspaceChangeTimer);
        workspaceChangeTimer = undefined;
      }
      unsubscribeWorkspace?.();
      initializePromise = undefined;
      nodeSnapshotPromise = undefined;
    },
  };

  return adapter;
}

async function readSkillResourceWithMetadata(uri: string) {
  const response = await fetch(resolveAgentApiPath('/api/agent/mcp/resource'), {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ uri, server: SKILL_RESOURCE_SERVER }),
  });
  if (response.status === 400 || response.status === 404) {
    return emptyTextFile();
  }
  if (!response.ok) {
    throw new Error(
      `Failed to read skill resource ${uri}: ${response.status} ${response.statusText}`,
    );
  }
  const payload = (await response.json()) as { resource?: unknown; error?: string };
  const content =
    typeof payload.resource === 'string'
      ? payload.resource
      : payload.resource === undefined
        ? ''
        : JSON.stringify(payload.resource, null, 2);
  if (!content && payload.error) return emptyTextFile();
  return {
    exists: true,
    content,
    encoding: 'utf8' as WorkspaceTextEncoding,
    lineEndings: 'LF' as const,
    mtimeMs: 0,
    contentHash: hashText(content),
    version: `skill:${hashText(content)}`,
    ...(typeof payload.resource === 'string' && isSkillReferenceUri(uri)
      ? { contextSource: 'skill_reference' as const }
      : {}),
  };
}

function emptyTextFile() {
  return {
    exists: false,
    content: '',
    encoding: 'utf8' as WorkspaceTextEncoding,
    lineEndings: 'LF' as const,
    mtimeMs: 0,
    contentHash: hashText(''),
    version: 'missing',
  };
}

function isSkillResourceUri(path: string): boolean {
  return path.startsWith(SKILL_RESOURCE_PREFIX);
}

export function isLocodeDatabaseSnapshotId(value: string | undefined): boolean {
  return Boolean(value?.startsWith(LOCODE_DATABASE_SNAPSHOT_PREFIX));
}

export function isLocodeDatabaseSnapshotPath(value: string | undefined): boolean {
  if (!value) return false;
  const fileName = basenamePath(value);
  return isLocodeDatabaseSnapshotId(fileName) && fileName.endsWith('.db.json');
}

export function isLocodeDatabaseSnapshotReference(value: string | undefined): boolean {
  if (!value) return false;
  const fileName = basenamePath(value);
  return isLocodeDatabaseSnapshotId(fileName.replace(/\.db\.json$/i, ''));
}

function isLocodeDatabaseSnapshotRequestPath(path: string): boolean {
  return isLocodeDatabaseSnapshotReference(path);
}

function isLocodeDatabaseSnapshotNode(node: FSNodeMetadata): boolean {
  if (node.type !== 'file') return false;
  const hasSnapshotIdentity =
    isLocodeDatabaseSnapshotId(node.id) ||
    isLocodeDatabaseSnapshotReference(node.name) ||
    isLocodeDatabaseSnapshotPath(node.path);
  if (!hasSnapshotIdentity) return false;
  return node.docType === 'tableDesign' || isLocodeDatabaseSnapshotPath(node.path);
}

function normalizeHiddenDatabaseSnapshotNode(
  node: FSNodeMetadata | undefined,
): FSNodeMetadata | undefined {
  return node && isLocodeDatabaseSnapshotNode(node) ? node : undefined;
}

function hiddenDatabaseSnapshotPathCandidates(path: string): string[] {
  const normalized = normalizeNodePath(path);
  const candidates = [normalized];
  if (!normalized.endsWith('.db.json')) {
    candidates.push(`${normalized}.db.json`);
  }
  return candidates;
}

function locodeDatabaseSnapshotIdFromPath(path: string): string | undefined {
  const fileName = basenamePath(path);
  const fileId = fileName.replace(/\.db\.json$/i, '');
  return isLocodeDatabaseSnapshotId(fileId) ? fileId : undefined;
}

function basenamePath(path: string): string {
  const normalized = slashPath(path).replace(/\/+$/g, '');
  const index = normalized.lastIndexOf('/');
  return index >= 0 ? normalized.slice(index + 1) : normalized;
}

function stringifyFileContent(content: FileContent): string {
  if (typeof content === 'string') {
    return content;
  }
  return `${JSON.stringify(content, null, 2)}\n`;
}

function isMarkdownPath(path: string): boolean {
  return path.toLowerCase().endsWith('.md');
}

function parseLocodeFileContent(content: string, path: string): FileContent {
  if (isMarkdownPath(path)) {
    return content;
  }
  try {
    const parsed = JSON.parse(content) as unknown;
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      return parsed as Record<string, unknown>;
    }
  } catch (error) {
    throw new Error(
      `Locode workspace files must be valid JSON (${path}): ${error instanceof Error ? error.message : String(error)}`,
      { cause: error },
    );
  }
  throw new Error(`Locode workspace files must be JSON objects: ${path}`);
}

function extractRequestedFileId(content: Record<string, unknown>): string | undefined {
  return typeof content.id === 'string' && content.id.trim() ? content.id.trim() : undefined;
}

function inferLocodeFile(path: string): { name: string; docType: DocType } {
  const normalized = slashPath(path);
  const fileName = normalized.slice(normalized.lastIndexOf('/') + 1);
  for (const item of FILE_SUFFIXES) {
    if (fileName.endsWith(item.suffix)) {
      return {
        name: fileName.slice(0, -item.suffix.length),
        docType: item.docType,
      };
    }
  }
  throw new Error(
    `Unsupported Locode file path. Expected one of ${FILE_SUFFIXES.map((item) => item.suffix).join(', ')}: ${path}`,
  );
}

function inferCompatibleMoveTarget(
  sourceNode: FSNodeMetadata,
  destinationPath: string,
): { name: string; docType: DocType } {
  if (sourceNode.type !== 'file') {
    throw new Error('Only file nodes have Locode file type suffixes.');
  }
  const target = inferLocodeFile(destinationPath);
  if (isMarkdownDocType(target.docType) && isMarkdownDocType(sourceNode.docType)) {
    return { ...target, docType: sourceNode.docType };
  }
  if (target.docType !== sourceNode.docType) {
    throw new Error(
      `Cannot move or rename ${displayNameForNode(sourceNode)} to ${destinationPath}: Locode file type changes are not supported.`,
    );
  }
  return target;
}

function displayNameForNode(node: FSNodeMetadata): string {
  if (node.type === 'directory') return node.name;
  const suffix = FILE_SUFFIXES.find((item) => item.docType === node.docType)?.suffix ?? '';
  return suffix ? `${node.name}${suffix}` : node.name;
}

function versionForNode(node: FSNodeMetadata): string {
  return `${node.id}:${node.updatedAt}`;
}

function versionForLocalRevision(fileId: string, localRevision: number): string {
  return `${fileId}:revision:${localRevision}`;
}

function workspaceWriteConflict(message: string): Error & { code: string } {
  return Object.assign(new Error(message), { code: 'AGENT_WRITE_CONFLICT' });
}

function workspaceCasUnavailable(path: string): Error & { code: string } {
  return Object.assign(new Error(`Workspace cannot atomically guard writes to ${path}.`), {
    code: 'AGENT_WORKSPACE_CAS_UNAVAILABLE',
  });
}

function errorCode(error: unknown): string | undefined {
  if (!error || typeof error !== 'object') return undefined;
  const code = (error as { code?: unknown }).code;
  return typeof code === 'string' ? code : undefined;
}

function normalizeAbsoluteRoot(root: string): string {
  const normalized = slashPath(root || WORKSPACE_ROOT).replace(/\/+$/g, '');
  return normalized.startsWith('/') ? normalized || WORKSPACE_ROOT : `/${normalized}`;
}

function normalizeWorkspacePath(path: string, root: string): string {
  return resolveWorkspacePath(path, root, root);
}

function resolveWorkspacePath(input: string, cwd: string, root: string): string {
  const normalizedInput = slashPath(input || '.');
  if (normalizedInput === root || normalizedInput.startsWith(`${root}/`)) {
    return trimTrailingSlash(normalizeSegments(normalizedInput));
  }
  if (normalizedInput.startsWith('/')) {
    return trimTrailingSlash(normalizeSegments(`${root}${normalizedInput}`));
  }
  const base = cwd === root || cwd.startsWith(`${root}/`) ? cwd : root;
  return trimTrailingSlash(normalizeSegments(`${base}/${normalizedInput}`));
}

function nodePathToWorkspacePath(path: string, root: string): string {
  const nodePath = normalizeNodePath(path);
  return nodePath ? `${root}${nodePath}` : root;
}

function toNodePath(path: string, root: string): string {
  const normalized = trimTrailingSlash(slashPath(path));
  if (normalized === root) return '';
  if (!normalized.startsWith(`${root}/`)) {
    throw new Error(`Path is outside Locode workspace: ${path}`);
  }
  return normalizeNodePath(normalized.slice(root.length));
}

function normalizeNodePath(path: string): string {
  const normalized = normalizeSegments(slashPath(path)).replace(/\/+$/g, '');
  if (!normalized || normalized === '/') return '';
  return normalized.startsWith('/') ? normalized : `/${normalized}`;
}

function dirnameNodePath(path: string): string {
  const normalized = normalizeNodePath(path);
  const index = normalized.lastIndexOf('/');
  return index <= 0 ? '' : normalized.slice(0, index);
}

function relativeSearchPath(base: string, path: string): string | undefined {
  const normalizedBase = trimTrailingSlash(base);
  const normalizedPath = trimTrailingSlash(path);
  // An exact file scope still needs a nonempty result path and include matching.
  if (normalizedPath === normalizedBase)
    return normalizedPath.slice(normalizedPath.lastIndexOf('/') + 1);
  if (normalizedPath.startsWith(`${normalizedBase}/`))
    return normalizedPath.slice(normalizedBase.length + 1);
  return undefined;
}

function isSameOrDescendantPath(path: string, base: string): boolean {
  const normalizedPath = trimTrailingSlash(slashPath(path));
  const normalizedBase = trimTrailingSlash(slashPath(base));
  return normalizedPath === normalizedBase || normalizedPath.startsWith(`${normalizedBase}/`);
}

function trimTrailingSlash(path: string): string {
  if (path === '/') return path;
  return path.replace(/\/+$/g, '');
}

function normalizeSegments(path: string): string {
  const absolute = path.startsWith('/');
  const segments: string[] = [];
  for (const segment of path.split('/')) {
    if (!segment || segment === '.') continue;
    if (segment === '..') {
      segments.pop();
      continue;
    }
    segments.push(segment);
  }
  return `${absolute ? '/' : ''}${segments.join('/')}`;
}

function slashPath(path: string): string {
  return path.replace(/\\/g, '/').replace(/\/+/g, '/');
}

function globToRegExp(pattern: string): RegExp {
  const normalized = slashPath(pattern).replace(/^\.\//, '');
  let source = '';
  for (let index = 0; index < normalized.length; index += 1) {
    const char = normalized.charAt(index);
    const next = normalized[index + 1];
    if (char === '*' && next === '*') {
      if (normalized[index + 2] === '/') {
        source += '(?:[^/]+/)*';
        index += 2;
      } else {
        source += '.*';
        index += 1;
      }
      continue;
    }
    if (char === '*') {
      source += '[^/]*';
      continue;
    }
    if (char === '?') {
      source += '[^/]';
      continue;
    }
    source += char.replace(/[.+^${}()|[\]\\]/g, '\\$&');
  }
  return new RegExp(`^${source}$`);
}

function limitItems<T>(items: T[], max: number | undefined): T[] {
  return max === undefined ? items : items.slice(0, max);
}

function compareDirEntries(left: DirEntry, right: DirEntry): number {
  if (left.isDirectory !== right.isDirectory) return left.isDirectory ? -1 : 1;
  return left.name.localeCompare(right.name);
}

function byteLength(value: string): number {
  return new TextEncoder().encode(value).byteLength;
}

function hashText(value: string): string {
  let hash = 2166136261;
  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return `fnv1a:${(hash >>> 0).toString(16)}:${value.length}`;
}
