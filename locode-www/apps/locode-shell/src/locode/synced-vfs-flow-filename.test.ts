import { createEditor, IndexedDBFileSystemAdapter } from '@shenbi/editor-core';
import {
  flowDocumentToBackendFormat,
  type FlowDocumentSchema,
} from '@shenbi/editor-plugin-workflow';
import { IDBFactory, IDBKeyRange, IDBRequest } from 'fake-indexeddb';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { LocodeApiClient, LocodeRequestOptions } from './client';
import { disposeLocodeDraftLinkStore } from './draft-link-store';
import { LocodeSyncedVfsAdapter } from './synced-vfs';
import type {
  WorkspaceSyncCommitCommand,
  WorkspaceSyncManifestNode,
} from './workspace-sync-protocol';

beforeEach(() => {
  vi.stubGlobal('IDBRequest', IDBRequest);
  vi.stubGlobal('IDBKeyRange', IDBKeyRange);
  vi.stubGlobal('indexedDB', new IDBFactory());
});
afterEach(() => {
  disposeLocodeDraftLinkStore();
  vi.unstubAllGlobals();
});

it('creates the default flow with one native identity and the observed module, retaining existing owner checks', async () => {
  const projectId = 'flow-create-project';
  const nodes: WorkspaceSyncManifestNode[] = [];
  const commits: WorkspaceSyncCommitCommand[] = [];
  let revision = 1;
  const request = vi.fn(async (path: string, options?: LocodeRequestOptions) => {
    if (path === `/app/module/list/${projectId}`)
      return [
        { applicationId: 'other', moduleId: 'foreign', moduleType: 'C' },
        { applicationId: projectId, moduleId: 'observed-business-owner', moduleType: 'C' },
      ];
    if (path.endsWith('/snapshot'))
      return {
        generation: '0',
        projectRevision: '0',
        mode: 'v2',
        revision: String(revision),
        minRetainedRevision: '1',
        fileTree: { version: 1, applicationId: projectId, updatedAt: '', nodes, tombstones: [] },
        workspaceSync: {
          protocolVersion: 2,
          mode: 'v2',
          revision: String(revision),
          minRetainedRevision: '1',
        },
      };
    if (path.endsWith('/changes'))
      return {
        generation: '0',
        projectRevision: '0',
        mode: 'v2',
        revision: String(revision),
        changes: [],
        resetRequired: false,
      };
    if (path.endsWith('/commit')) {
      const command = structuredClone(options?.body) as WorkspaceSyncCommitCommand;
      commits.push(command);
      revision++;
      for (const operation of command.operations) {
        if (operation.node)
          nodes.push({
            ...(operation.node as WorkspaceSyncManifestNode),
            nodeRevision: String(revision),
            contentRevision: String(revision),
          });
      }
      return {
        generation: '0',
        projectRevision: '0',
        applicationId: projectId,
        status: 'committed',
        operationId: command.operationId,
        transactionId: command.transactionId,
        revision: String(revision),
        nodes,
        deletedNodeIds: [],
      };
    }
    throw new Error('Unexpected mocked request: ' + path);
  });
  const adapter = new LocodeSyncedVfsAdapter({
    applicationId: projectId,
    baseVfs: new IndexedDBFileSystemAdapter({ scopeKey: projectId }),
    client: { request } as unknown as LocodeApiClient,
    scopeKey: projectId,
  });
  const editor = createEditor({ vfs: adapter, projectId });
  try {
    await adapter.initialize(projectId);
    const node = (await editor.commands.execute('fs.createFile', {
      name: 'First flow',
      fileType: 'flow',
      parentId: null,
    })) as { id: string };
    const created = (await adapter.readFile(projectId, node.id)) as unknown as FlowDocumentSchema;
    expect(created.id).toBe(node.id);
    expect(created.attrs).toMatchObject({
      flowCode: node.id,
      moduleId: 'observed-business-owner',
    });
    await adapter.flushPendingChanges(projectId);
    const operation = commits
      .flatMap((command) => command.operations)
      .find((op) => op.nodeId === node.id)!;
    expect(operation.remoteId).toBe(node.id);
    expect(operation.draft).toMatchObject({
      flowCode: node.id,
      moduleId: 'observed-business-owner',
    });
    expect(operation.publish).toBe(false);
    await expect(
      adapter.writeFile(projectId, node.id, {
        ...created,
        id: 'another-resource',
        attrs: { ...created.attrs, flowCode: 'another-resource' },
      }),
    ).rejects.toThrow(/FLOW_INTENT_CONFLICT \/id/);
  } finally {
    editor.destroy();
    adapter.dispose();
  }
});

it('flow autosave and explicit filename rename preserve the business title and same native ID', async () => {
  const projectId = 'flow-filename-project';
  const id = 'flow-native';
  const author: FlowDocumentSchema = {
    id,
    name: 'Business title',
    type: 'workflow-flow' as const,
    attrs: { flowName: 'Business title', flowCode: id, moduleId: 'business-module' },
    nodes: [
      { id: 'start', type: 'start', x: 0, y: 0, properties: {} },
      {
        id: 'task',
        type: 'commonly',
        x: 100,
        y: 0,
        properties: { nodeName: 'Task', nodeCode: 'task', nodeType: 'C', optCode: 'NO' },
      },
      { id: 'end', type: 'end', x: 200, y: 0, properties: {} },
    ],
    edges: [
      { id: 'to-task', startNodeId: 'start', endNodeId: 'task', properties: {} },
      { id: 'to-end', startNodeId: 'task', endNodeId: 'end', properties: {} },
    ],
  };
  let node: WorkspaceSyncManifestNode = {
    id,
    remoteId: id,
    type: 'file',
    fileType: 'flow',
    name: 'Stable filename',
    parentId: null,
    createdAt: 1,
    updatedAt: 1,
    nodeRevision: '1',
    contentRevision: '1',
  };
  let revision = 1;
  const commits: WorkspaceSyncCommitCommand[] = [];
  const request = vi.fn(async (path: string, options?: LocodeRequestOptions) => {
    if (path.endsWith('/snapshot'))
      return {
        generation: '0',
        projectRevision: '0',
        mode: 'v2',
        revision: String(revision),
        minRetainedRevision: '1',
        fileTree: {
          version: 1,
          applicationId: projectId,
          updatedAt: '',
          nodes: [node],
          tombstones: [],
        },
        workspaceSync: {
          protocolVersion: 2,
          mode: 'v2',
          revision: String(revision),
          minRetainedRevision: '1',
        },
      };
    if (path.endsWith('/changes'))
      return {
        generation: '0',
        projectRevision: '0',
        mode: 'v2',
        revision: String(revision),
        changes: [],
        resetRequired: false,
      };
    if (path.endsWith('/contents:batch'))
      return {
        applicationId: projectId,
        items: [
          {
            remoteId: id,
            fileType: 'flow',
            status: 'ok',
            nodeRevision: '1',
            contentRevision: '1',
            draft: {
              flowCode: id,
              flowName: 'Business title',
              moduleId: 'business-module',
              flowVersion: 0,
              flowJsonDesc: flowDocumentToBackendFormat(author),
            },
          },
        ],
      };
    if (path.endsWith('/commit')) {
      const command = structuredClone(options?.body) as WorkspaceSyncCommitCommand;
      commits.push(command);
      revision++;
      const operation = command.operations.find((op) => op.nodeId === id)!;
      node = {
        ...node,
        ...operation.node,
        nodeRevision: String(revision),
        contentRevision: String(revision),
      };
      return {
        generation: '0',
        projectRevision: '0',
        applicationId: projectId,
        status: 'committed',
        operationId: command.operationId,
        transactionId: command.transactionId,
        revision: String(revision),
        nodes: [node],
        deletedNodeIds: [],
      };
    }
    throw new Error('Unexpected mocked request: ' + path);
  });
  const baseVfs = new IndexedDBFileSystemAdapter({ scopeKey: projectId });
  const adapter = new LocodeSyncedVfsAdapter({
    applicationId: projectId,
    baseVfs,
    client: { request } as unknown as LocodeApiClient,
    scopeKey: projectId,
  });
  try {
    await adapter.initialize(projectId);
    const before = structuredClone(await adapter.readFile(projectId, id));
    expect(before).toMatchObject({ name: 'Business title', attrs: { flowName: 'Business title' } });
    await adapter.writeFile(projectId, id, before);
    await adapter.flushPendingChanges(projectId);
    expect((await adapter.getNode(projectId, id))?.name).toBe('Stable filename');
    await adapter.rename(projectId, id, 'Renamed filename');
    await adapter.flushPendingChanges(projectId);
    expect(await adapter.readFile(projectId, id)).toEqual(before);
    expect(await adapter.getNode(projectId, id)).toMatchObject({
      id,
      name: 'Renamed filename',
      path: '/Renamed filename.flow.json',
    });
    const operations = commits
      .flatMap((command) => command.operations)
      .filter((op) => op.nodeId === id);
    expect(operations.length).toBeGreaterThan(0);
    for (const operation of operations.filter((op) => op.kind === 'upsert')) {
      expect(operation.remoteId).toBe(id);
      expect(operation.draft).toMatchObject({
        flowCode: id,
        flowName: 'Business title',
        moduleId: 'business-module',
      });
      expect(operation.publish).toBe(false);
    }
    expect(operations.at(-1)?.node?.name).toBe('Renamed filename');
  } finally {
    adapter.dispose();
  }
});
