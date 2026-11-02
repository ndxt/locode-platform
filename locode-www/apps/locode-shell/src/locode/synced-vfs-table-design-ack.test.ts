import { IndexedDBFileSystemAdapter } from '@shenbi/editor-core';
import { IDBFactory, IDBKeyRange, IDBRequest } from 'fake-indexeddb';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { LocodeApiClient, LocodeRequestOptions } from './client';
import { disposeLocodeDraftLinkStore, loadLocodeDraftLink } from './draft-link-store';
import { draftDigest } from './draft-digest';
import { LocodeSyncedVfsAdapter } from './synced-vfs';
import type { WorkspaceSyncCommitCommand } from './workspace-sync-protocol';

beforeEach(() => {
  vi.stubGlobal('IDBRequest', IDBRequest);
  vi.stubGlobal('IDBKeyRange', IDBKeyRange);
  vi.stubGlobal('indexedDB', new IDBFactory());
});
afterEach(() => {
  disposeLocodeDraftLinkStore();
  vi.unstubAllGlobals();
});

describe('table-design normalized commit receipts', () => {
  it.each(['valid', 'missing-revision', 'wrong-file', 'invalid-body'] as const)(
    'handles the saved source receipt without another backend read (%s)',
    async (receipt) => {
      const applicationId = 'design-ack';
      const fileId = 'design';
      const original = {
        type: 'database-er-module-table-design',
        version: 2,
        format: 'unified',
        resources: [{ resourceId: 'db', resourceName: 'Database' }],
        tables: [
          {
            id: 'node',
            resourceId: 'db',
            tableName: 'ITEM',
            sources: {
              draft: {
                id: 'draft',
                draftFingerprint: 'old',
                columns: [{ name: 'ID', type: 'string' }],
              },
            },
          },
        ],
        graph: {
          id: fileId,
          name: 'Design',
          tables: [{ id: 'node', position: { x: 120, y: 80 } }],
          relations: [],
          groups: [],
        },
      };
      const proposed = structuredClone(original);
      proposed.graph.tables[0]!.position.x = 240;
      const canonical = structuredClone(proposed);
      canonical.tables[0]!.sources.draft = {
        id: 'draft',
        draftFingerprint: 'current',
        columns: [{ name: 'ID', type: 'identity' }],
      };
      const remoteNode = {
        id: fileId,
        remoteId: fileId,
        type: 'file',
        docType: 'tableDesign',
        name: 'Design.db.json',
        parentId: null,
        createdAt: 1,
        updatedAt: 1,
        nodeRevision: '1',
        contentRevision: '1',
      };
      const commits: WorkspaceSyncCommitCommand[] = [];
      const request = vi.fn(async (path: string, options?: LocodeRequestOptions) => {
        if (path.endsWith('/snapshot'))
          return {
            generation: '0',
            projectRevision: '0',
            applicationId,
            mode: 'v2',
            revision: '1',
            minRetainedRevision: '1',
            fileTree: { version: 1, applicationId, nodes: [remoteNode], tombstones: [] },
            workspaceSync: {
              protocolVersion: 2,
              mode: 'v2',
              revision: '1',
              minRetainedRevision: '1',
            },
          };
        if (path.endsWith('/contents:batch'))
          return {
            applicationId,
            items: [
              {
                remoteId: fileId,
                docType: 'tableDesign',
                status: 'ok',
                draft: {
                  docId: fileId,
                  applicationId,
                  docType: 'tableDesign',
                  docContent: JSON.stringify(original),
                },
              },
            ],
          };
        if (path.endsWith('/commit')) {
          const command = structuredClone(options?.body) as WorkspaceSyncCommitCommand;
          commits.push(command);
          return {
            generation: '0',
            projectRevision: '0',
            status: 'committed',
            applicationId,
            operationId: command.operationId,
            transactionId: command.transactionId,
            revision: '2',
            nodes: [
              {
                ...command.operations[0]!.node,
                nodeRevision: '2',
                contentRevision: receipt === 'missing-revision' ? undefined : '2',
              },
            ],
            deletedNodeIds: [],
            artifacts: [
              {
                nodeId: fileId,
                remoteId: fileId,
                docType: 'tableDesign',
                moduleId: '',
                draft: {
                  docId: receipt === 'wrong-file' ? 'other-design' : fileId,
                  applicationId,
                  docType: 'tableDesign',
                  docContent: receipt === 'invalid-body' ? 'null' : JSON.stringify(canonical),
                },
              },
            ],
          };
        }
        throw new Error(`Unexpected request: ${path}`);
      });
      const baseVfs = new IndexedDBFileSystemAdapter({ scopeKey: applicationId });
      const adapter = new LocodeSyncedVfsAdapter({
        applicationId,
        scopeKey: applicationId,
        baseVfs,
        client: { request } as unknown as LocodeApiClient,
      });
      try {
        await adapter.initialize(applicationId);
        await adapter.readFile(applicationId, fileId);
        const notifications = vi.fn();
        const stop = adapter.subscribeWorkspace(applicationId, notifications);
        await adapter.writeFile(applicationId, fileId, proposed);
        const readsBeforeCommit = request.mock.calls.filter(
          ([path]) => !path.endsWith('/commit'),
        ).length;
        if (receipt !== 'valid') {
          await expect(adapter.flushPendingChanges(applicationId)).rejects.toThrow();
          expect(await baseVfs.readFile(applicationId, fileId)).toEqual(proposed);
          expect(
            await baseVfs.getWorkspaceMeta(applicationId, `workspace-sync:base:${fileId}`),
          ).toEqual(original);
          expect(await baseVfs.getFileSyncState(applicationId, fileId)).toMatchObject({
            status: 'pending',
            remoteContentRevision: '1',
          });
          expect(await baseVfs.listOutboxRecords(applicationId)).toHaveLength(1);
          expect(commits).toHaveLength(1);
          stop();
          return;
        }
        await adapter.flushPendingChanges(applicationId);
        expect(commits).toHaveLength(1);
        expect(JSON.parse(commits[0]!.operations[0]!.draft!.docContent as string)).toEqual(
          proposed,
        );
        expect(await baseVfs.readFile(applicationId, fileId)).toEqual(canonical);
        expect(
          (await adapter.readFileVersioned(applicationId, fileId)).acknowledgedNormalization,
        ).toEqual({ submittedContent: proposed });
        expect(
          await baseVfs.getWorkspaceMeta(applicationId, `workspace-sync:base:${fileId}`),
        ).toEqual(canonical);
        const digest = draftDigest(
          JSON.stringify({ docType: 'tableDesign', name: remoteNode.name, content: canonical }),
        );
        expect(await baseVfs.getFileSyncState(applicationId, fileId)).toMatchObject({
          status: 'clean',
          remoteContentRevision: '2',
          lastSyncedDigest: digest,
        });
        expect(await loadLocodeDraftLink(applicationId, fileId, applicationId)).toMatchObject({
          lastSyncedDigest: digest,
        });
        expect(notifications).toHaveBeenCalledWith(
          expect.objectContaining({ changedFileIds: [fileId] }),
        );
        expect(request.mock.calls.filter(([path]) => !path.endsWith('/commit'))).toHaveLength(
          readsBeforeCommit,
        );
        await adapter.writeFile(applicationId, fileId, canonical);
        await adapter.flushPendingChanges(applicationId);
        expect(commits).toHaveLength(1);
        expect((await adapter.getSyncDetails(applicationId)).operations).toEqual([]);
        stop();
      } finally {
        adapter.dispose();
      }
    },
  );
});
