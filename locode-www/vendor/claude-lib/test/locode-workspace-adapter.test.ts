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

  it('reads markdown files as raw text instead of JSON', async () => {
    const { adapter } = createAdapter({ markdown: true });

    const file = await adapter.readTextWithMetadata('/workspace/README.md');

    expect(file.exists).toBe(true);
    expect(file.content).toBe('# Title\n\nBody');
  });

  it('writes markdown files as raw text', async () => {
    const { adapter, vfs } = createAdapter();

    await adapter.writeTextAtomic('/workspace/README.md', '# Title\n\nBody', {
      createDirs: true,
    });

    expect(vfs.createFile).toHaveBeenCalledWith(
      'app-1',
      null,
      'README',
      'md',
      '# Title\n\nBody',
      undefined,
    );
  });
});

function createAdapter(options?: { markdown?: boolean }) {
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
  const markdownNode = {
    id: 'readme-1',
    name: 'README',
    type: 'file',
    fileType: 'md',
    parentId: null,
    path: '/README.md',
    createdAt: 5,
    updatedAt: 6,
    size: 14,
  };
  const contentById = new Map<string, Record<string, unknown> | string>([
    [visibleNode.id, { id: 'home', type: 'page' }],
    [markdownNode.id, '# Title\n\nBody'],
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
    [markdownNode.id, markdownNode],
    [hiddenNode.id, hiddenNode],
  ]);
  const nodesByPath = new Map([
    [visibleNode.path, visibleNode],
    [markdownNode.path, markdownNode],
    [hiddenNode.path, hiddenNode],
  ]);
  const visibleNodes = options?.markdown ? [visibleNode, markdownNode] : [visibleNode];
  const vfs = {
    initialize: vi.fn(async () => undefined),
    listTree: vi.fn(async () => visibleNodes),
    readFile: vi.fn(async (_projectId: string, fileId: string) => {
      const content = contentById.get(fileId);
      if (!content) throw new Error(`Missing content: ${fileId}`);
      return content;
    }),
    createFile: vi.fn(
      async (
        _projectId: string,
        parentId: string | null,
        name: string,
        fileType: string,
        content: Record<string, unknown> | string,
      ) => {
        const node = {
          id: `${name}-id`,
          name,
          type: 'file',
          fileType,
          parentId,
          path: `/${name}.md`,
          createdAt: 7,
          updatedAt: 8,
          size: typeof content === 'string' ? content.length : JSON.stringify(content).length,
        };
        contentById.set(node.id, content);
        return node;
      },
    ),
    writeFile: vi.fn(
      async (_projectId: string, fileId: string, content: Record<string, unknown> | string) => {
        contentById.set(fileId, content);
      },
    ),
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
