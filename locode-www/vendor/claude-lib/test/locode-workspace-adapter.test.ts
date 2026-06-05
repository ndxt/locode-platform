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

  it('writes mobile files with the mobile file type', async () => {
    const { adapter, vfs } = createAdapter();

    await adapter.writeTextAtomic(
      '/workspace/profile.mobile.json',
      JSON.stringify({ id: 'profile', name: 'Profile', surface: 'mobile' }),
      {
        createDirs: true,
      },
    );

    expect(vfs.createFile).toHaveBeenCalledWith(
      'app-1',
      null,
      'profile',
      'mobile',
      expect.objectContaining({ surface: 'mobile' }),
      { id: 'profile' },
    );
  });

  it('renames files through the VFS rename operation', async () => {
    const { adapter, vfs, visibleNode } = createAdapter();

    await adapter.movePath!('/workspace/home.page.json', '/workspace/dashboard.page.json');

    expect(vfs.rename).toHaveBeenCalledWith('app-1', visibleNode.id, 'dashboard');
    expect(vfs.move).not.toHaveBeenCalled();
  });

  it('moves files through the VFS move operation', async () => {
    const { adapter, vfs, visibleNode, folderNode } = createAdapter();

    await adapter.movePath!('/workspace/home.page.json', '/workspace/folder/home.page.json');

    expect(vfs.move).toHaveBeenCalledWith('app-1', visibleNode.id, folderNode.id);
    expect(vfs.rename).not.toHaveBeenCalled();
  });

  it('rejects Locode file type changes during rename', async () => {
    const { adapter, vfs } = createAdapter();

    await expect(
      adapter.movePath!('/workspace/home.page.json', '/workspace/home.api.json'),
    ).rejects.toThrow(/file type changes/);
    expect(vfs.rename).not.toHaveBeenCalled();
    expect(vfs.move).not.toHaveBeenCalled();
  });

  it('rejects moving hidden DB context snapshots', async () => {
    const { adapter, vfs } = createAdapter();

    await expect(
      adapter.movePath!(
        '/workspace/__db_resource__svc__context.db.json',
        '/workspace/context.db.json',
      ),
    ).rejects.toThrow(/Hidden DB AI context/);
    expect(vfs.rename).not.toHaveBeenCalled();
    expect(vfs.move).not.toHaveBeenCalled();
  });
});

type TestNode = {
  id: string;
  name: string;
  type: 'file' | 'directory';
  fileType?: string;
  parentId: string | null;
  path: string;
  createdAt: number;
  updatedAt: number;
  size: number;
};

function createAdapter(options?: { markdown?: boolean }) {
  const visibleNode: TestNode = {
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
  const hiddenNode: TestNode = {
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
  const folderNode: TestNode = {
    id: 'folder-1',
    name: 'folder',
    type: 'directory',
    parentId: null,
    path: '/folder',
    createdAt: 5,
    updatedAt: 6,
    size: 0,
  };
  const markdownNode: TestNode = {
    id: 'readme-1',
    name: 'README',
    type: 'file',
    fileType: 'md',
    parentId: null,
    path: '/README.md',
    createdAt: 7,
    updatedAt: 8,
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
    [folderNode.id, folderNode],
    [markdownNode.id, markdownNode],
    [hiddenNode.id, hiddenNode],
  ]);
  const nodesByPath = new Map([
    [visibleNode.path, visibleNode],
    [folderNode.path, folderNode],
    [markdownNode.path, markdownNode],
    [hiddenNode.path, hiddenNode],
  ]);
  const visibleNodes: TestNode[] = options?.markdown
    ? [visibleNode, folderNode, markdownNode]
    : [visibleNode, folderNode];
  const updateNode = (node: TestNode) => {
    const previous = nodesById.get(node.id);
    if (previous) nodesByPath.delete(previous.path);
    nodesById.set(node.id, node);
    nodesByPath.set(node.path, node);
    const index = visibleNodes.findIndex((item) => item.id === node.id);
    if (index >= 0) visibleNodes[index] = node;
  };
  const fileDisplayName = (node: { name: string; fileType?: string }) => {
    if (node.fileType === 'page') return `${node.name}.page.json`;
    if (node.fileType === 'db') return `${node.name}.db.json`;
    return `${node.name}.${node.fileType}`;
  };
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
    deleteFile: vi.fn(async () => undefined),
    deleteDirectory: vi.fn(async () => undefined),
    createDirectory: vi.fn(async (_projectId: string, parentId: string | null, name: string) => {
      const parent = parentId ? nodesById.get(parentId) : undefined;
      const node = {
        id: `${name}-directory-id`,
        name,
        type: 'directory',
        parentId,
        path: `${parent?.path ?? ''}/${name}`,
        createdAt: 9,
        updatedAt: 10,
        size: 0,
      };
      updateNode(node);
      return node;
    }),
    rename: vi.fn(async (_projectId: string, nodeId: string, newName: string) => {
      const node = nodesById.get(nodeId);
      if (!node) throw new Error(`Missing node: ${nodeId}`);
      const parent = node.parentId ? nodesById.get(node.parentId) : undefined;
      const renamed =
        node.type === 'directory'
          ? { ...node, name: newName, path: `${parent?.path ?? ''}/${newName}`, updatedAt: 11 }
          : {
              ...node,
              name: newName,
              path: `${parent?.path ?? ''}/${fileDisplayName({ ...node, name: newName })}`,
              updatedAt: 11,
            };
      updateNode(renamed);
      return renamed;
    }),
    move: vi.fn(async (_projectId: string, nodeId: string, parentId: string | null) => {
      const node = nodesById.get(nodeId);
      if (!node) throw new Error(`Missing node: ${nodeId}`);
      const parent = parentId ? nodesById.get(parentId) : undefined;
      const moved = {
        ...node,
        parentId,
        path: `${parent?.path ?? ''}/${node.type === 'directory' ? node.name : fileDisplayName(node)}`,
        updatedAt: 12,
      };
      updateNode(moved);
      return moved;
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
    folderNode,
    hiddenNode,
  };
}
