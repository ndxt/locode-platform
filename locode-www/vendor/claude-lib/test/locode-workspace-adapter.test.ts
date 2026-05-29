import { describe, expect, it, vi } from 'vitest';
import { createLocodeWorkspaceAdapter } from '../packages/locode-bridge/src/locodeWorkspaceAdapter.js';

describe('locode workspace adapter hidden DB context files', () => {
  it('does not expose hidden DB context files in normal listings', async () => {
    const { adapter, vfs } = createAdapter();

    await expect(adapter.listFiles()).resolves.toEqual([
      expect.objectContaining({
        name: 'home.page.json',
        path: '/workspace/home.page.json',
      }),
    ]);
    expect(vfs.getNodeByPath).not.toHaveBeenCalled();
    expect(vfs.getNode).not.toHaveBeenCalled();
  });

  it('reads an explicit hidden DB context path through the precise VFS path fallback', async () => {
    const { adapter, vfs, hiddenNode } = createAdapter();

    const file = await adapter.readTextWithMetadata(
      '/workspace/__db_resource__svc__context.db.json',
    );

    expect(file.exists).toBe(true);
    expect(file.content).toContain('"type": "database-er-ai-context"');
    expect(vfs.getNodeByPath).toHaveBeenCalledWith('app-1', hiddenNode.path);
  });

  it('reads an extensionless hidden DB context reference as the context file id', async () => {
    const { adapter, hiddenNode } = createAdapter();

    const file = await adapter.readTextWithMetadata('/workspace/__db_resource__svc__context');

    expect(file.exists).toBe(true);
    expect(file.version).toBe(`${hiddenNode.id}:${hiddenNode.updatedAt}`);
  });

  it('stats and maps explicit hidden DB context files without listing them', async () => {
    const { adapter, hiddenNode } = createAdapter();

    await expect(adapter.stat('/workspace/__db_resource__svc__context.db.json')).resolves.toEqual(
      expect.objectContaining({
        exists: true,
        isFile: true,
        isDirectory: false,
      }),
    );
    await expect(
      adapter.fileIdForPath('/workspace/__db_resource__svc__context.db.json'),
    ).resolves.toBe(hiddenNode.id);
    await expect(adapter.pathForFileId(hiddenNode.id)).resolves.toBe(
      '/workspace/__db_resource__svc__context.db.json',
    );
  });

  it('does not fallback for ordinary missing files', async () => {
    const { adapter, vfs } = createAdapter();

    const file = await adapter.readTextWithMetadata('/workspace/missing.db.json');

    expect(file.exists).toBe(false);
    expect(vfs.getNodeByPath).not.toHaveBeenCalled();
    expect(vfs.getNode).not.toHaveBeenCalled();
  });
});

function createAdapter() {
  const visibleNode = {
    id: 'page-1',
    name: 'home',
    type: 'file',
    fileType: 'page',
    parentId: null,
    path: '/home.page.json',
    createdAt: 1,
    updatedAt: 2,
    size: 20,
  };
  const hiddenNode = {
    id: '__db_resource__svc__context',
    name: 'AI测试库',
    type: 'file',
    fileType: 'db',
    parentId: null,
    path: '/__db_resource__svc__context.db.json',
    createdAt: 3,
    updatedAt: 4,
    size: 120,
  };
  const contentById = new Map<string, Record<string, unknown>>([
    [visibleNode.id, { id: 'home', type: 'page' }],
    [
      hiddenNode.id,
      {
        type: 'database-er-ai-context',
        version: 1,
        resourceId: 'svc',
        resourceName: 'AI测试库',
        scannedAt: '2026-05-29T00:00:00.000Z',
        tables: [],
      },
    ],
  ]);
  const nodesById = new Map([
    [visibleNode.id, visibleNode],
    [hiddenNode.id, hiddenNode],
  ]);
  const nodesByPath = new Map([
    [visibleNode.path, visibleNode],
    [hiddenNode.path, hiddenNode],
  ]);
  const vfs = {
    initialize: vi.fn(async () => undefined),
    listTree: vi.fn(async () => [visibleNode]),
    readFile: vi.fn(async (_projectId: string, fileId: string) => {
      const content = contentById.get(fileId);
      if (!content) throw new Error(`Missing content: ${fileId}`);
      return content;
    }),
    getNode: vi.fn(async (_projectId: string, fileId: string) => nodesById.get(fileId)),
    getNodeByPath: vi.fn(async (_projectId: string, path: string) => nodesByPath.get(path)),
  };

  return {
    adapter: createLocodeWorkspaceAdapter({
      projectId: 'app-1',
      vfs: vfs as never,
    }),
    vfs,
    visibleNode,
    hiddenNode,
  };
}
