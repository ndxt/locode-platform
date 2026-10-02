import { IndexedDBFileSystemAdapter } from '@shenbi/editor-core';
import { IDBFactory, IDBKeyRange, IDBRequest } from 'fake-indexeddb';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { LocodeApiError, type LocodeApiClient, type LocodeRequestOptions } from './client';
import { disposeLocodeDraftLinkStore } from './draft-link-store';
import {
  buildReactPageDraftPageDefinition,
  extractReactPageProjectFromDraft,
} from './react-page-draft';
import { LocodeSyncedVfsAdapter } from './synced-vfs';
import type { WorkspaceSyncCommitCommand } from './workspace-sync-protocol';

const adapters: LocodeSyncedVfsAdapter[] = [];

beforeEach(() => {
  vi.stubGlobal('IDBRequest', IDBRequest);
  vi.stubGlobal('IDBKeyRange', IDBKeyRange);
  vi.stubGlobal('indexedDB', new IDBFactory());
  vi.stubGlobal('navigator', { onLine: false });
});

afterEach(() => {
  adapters.splice(0).forEach((adapter) => adapter.dispose());
  disposeLocodeDraftLinkStore();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('concurrent React module saves', () => {
  it.each([false, true])(
    'acknowledges both source modules sharing an owner (separate adapters: %s)',
    async (separateAdapters) => {
      const projectId = `react-module-save-race-${separateAdapters}`;
      let revision = 1;
      let modules = { './A.tsx': 'export const A = 1', './B.tsx': 'export const B = 1' } as Record<
        string,
        string
      >;
      const source = 'export default () => null';
      const remoteNode = () => ({
        id: 'page',
        remoteId: 'remote-page',
        type: 'file',
        fileType: 'react-page',
        name: '页面',
        parentId: null,
        createdAt: 1,
        updatedAt: 1,
        nodeRevision: String(revision),
        contentRevision: String(revision),
      });
      const draft = () => ({
        pageId: 'remote-page',
        pageName: '页面',
        pageDefinition: buildReactPageDraftPageDefinition(source, {
          entry: '页面.page.tsx',
          modules,
        }),
        dataStructure: {},
      });
      const commits: WorkspaceSyncCommitCommand[] = [];
      const request = vi.fn(async (path: string, options?: LocodeRequestOptions) => {
        if (path.endsWith('/snapshot'))
          return {
            generation: '0',
            projectRevision: '0',
            applicationId: projectId,
            mode: 'v2',
            revision: String(revision),
            minRetainedRevision: '1',
            fileTree: {
              version: 1,
              applicationId: projectId,
              nodes: [remoteNode()],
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
        if (path.startsWith('/page/info/draft/')) return draft();
        if (path.endsWith('/contents:batch'))
          return {
            applicationId: projectId,
            revision: String(revision),
            items: [
              {
                nodeId: 'page',
                remoteId: 'remote-page',
                fileType: 'react-page',
                status: 'ok',
                nodeRevision: String(revision),
                contentRevision: String(revision),
                draft: draft(),
              },
            ],
          };
        if (path.endsWith('/commit')) {
          const command = structuredClone(options?.body) as WorkspaceSyncCommitCommand;
          for (const operation of command.operations) {
            if (operation.expectedContentRevision !== String(revision))
              throw new LocodeApiError('版本冲突', 409);
            const project = extractReactPageProjectFromDraft(operation.draft ?? {});
            if (project) modules = project.modules;
          }
          commits.push(command);
          revision += 1;
          return {
            generation: '0',
            projectRevision: '0',
            status: 'committed',
            applicationId: projectId,
            operationId: command.operationId,
            transactionId: command.transactionId,
            revision: String(revision),
            nodes: [remoteNode()],
          };
        }
        throw new Error(`Unexpected request: ${path}`);
      });
      const base = new IndexedDBFileSystemAdapter({ scopeKey: projectId });
      const createAdapter = async () => {
        const adapter = new LocodeSyncedVfsAdapter({
          applicationId: projectId,
          scopeKey: projectId,
          baseVfs: base,
          client: { request } as unknown as LocodeApiClient,
        });
        adapters.push(adapter);
        await adapter.initialize(projectId);
        await adapter.getSyncSummary(projectId);
        return adapter;
      };
      const first = await createAdapter();
      const second = separateAdapters ? await createAdapter() : first;
      await first.readFile(projectId, 'page');
      const tree = await base.listTree(projectId);
      const a = tree.find((node) => node.fileType === 'react-page-module' && node.name === 'A')!;
      const b = tree.find((node) => node.fileType === 'react-page-module' && node.name === 'B')!;
      expect(a).toBeDefined();
      expect(b).toBeDefined();

      // Let both independent file writes finish before either aggregates its owner.
      const write = base.writeFileAtomic.bind(base);
      let writes = 0;
      let release!: () => void;
      const bothPersisted = new Promise<void>((resolve) => {
        release = resolve;
      });
      vi.spyOn(base, 'writeFileAtomic').mockImplementation(async (...args) => {
        const result = await write(...args);
        if (args[1] === a.id || args[1] === b.id) {
          writes += 1;
          if (writes === 2) release();
          await bothPersisted;
        }
        return result;
      });
      await Promise.all([
        first.writeFile(projectId, a.id, 'export const A = 2'),
        second.writeFile(projectId, b.id, 'export const B = 2'),
      ]);
      const records = await base.listOutboxRecords(projectId);
      expect(new Set(records.flatMap((record) => record.aggregateIds))).toEqual(
        new Set(['page', a.id, b.id]),
      );
      expect(new Set(records.map((record) => record.localRevisions.page)).size).toBe(
        records.length,
      );
      vi.stubGlobal('navigator', { onLine: true });
      await first.flushPendingChanges(projectId);
      expect(commits).toHaveLength(2);
      expect(modules).toEqual({ './A.tsx': 'export const A = 2', './B.tsx': 'export const B = 2' });
      for (const fileId of ['page', a.id, b.id]) {
        expect(await base.getFileSyncState(projectId, fileId)).toMatchObject({ status: 'clean' });
      }
      expect(await base.listOutboxRecords(projectId)).toEqual([]);
    },
  );
});
