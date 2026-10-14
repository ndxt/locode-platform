import { describe, expect, it, vi } from 'vitest';
import { createLocodeWorkspaceAdapter } from '../packages/locode-bridge/src/locodeWorkspaceAdapter.js';
import { workspaceDirectoryId } from '../packages/locode-mcp/src/workspaceDirectoryIdentity.js';

it('uses the same directory identity as MCP and refreshes without reconciling unrelated copies', async () => {
  const { vfs } = createAdapter();
  const order: string[] = [];
  const adapter = createLocodeWorkspaceAdapter({
    projectId: 'app-1',
    vfs: {
      ...vfs,
      reconcileRemoteCopies: vi.fn(async () => {
        order.push('confirm');
        return [];
      }),
      requestRemotePull: vi.fn(async (_projectId, options) => {
        expect(options).toEqual({ fresh: true, readOnly: true });
        order.push('pull');
      }),
    } as never,
  });
  await adapter.writeTextAtomic('/workspace/new-folder/item.md', 'body', { createDirs: true });
  expect(vfs.createDirectory).toHaveBeenCalledWith(
    'app-1',
    null,
    'new-folder',
    expect.objectContaining({ id: workspaceDirectoryId(['new-folder']) }),
  );
  await adapter.refreshAfterRemoteWrite();
  expect(order).toEqual(['pull']);
  expect(workspaceDirectoryId(['a', 'b'])).not.toBe(workspaceDirectoryId(['ab']));
});

describe('locode workspace adapter glob semantics', () => {
  it('marks only the explicitly designated new Markdown plan with docType plan', async () => {
    const { adapter, vfs } = createAdapter();
    adapter.setPlanDocumentPath('/workspace/modules/plan.md');
    await adapter.writeTextAtomic('/workspace/modules/plan.md', '# Module plan', {
      createDirs: true,
    });
    expect(vfs.createFile).toHaveBeenLastCalledWith(
      'app-1',
      expect.any(String),
      'plan',
      'md',
      '# Module plan',
      expect.objectContaining({ docType: 'plan' }),
    );
    await adapter.writeTextAtomic('/workspace/notes.md', '# Notes', {});
    expect(vfs.createFile.mock.calls.at(-1)?.[5]).not.toHaveProperty('docType');
  });
  for (const remoteSearch of [false, true]) {
    it(`keeps Grep inside the exact file or directory (remote search: ${remoteSearch})`, async () => {
      const { adapter: local, vfs } = createAdapter({ globFixtures: true });
      const searchWorkspace = vi.fn(async () => ({
        matches: [
          { path: '/root-api.api.json', line: 3, preview: 'needle' },
          { path: '/folder-other/outside.api.json', line: 3, preview: 'needle' },
          { path: '/folder/nested.api.json', line: 3, preview: 'needle' },
        ],
      }));
      const adapter = remoteSearch
        ? createLocodeWorkspaceAdapter({
            projectId: 'app-1',
            vfs: { ...vfs, searchWorkspace } as never,
          })
        : local;
      await local.writeTextAtomic(
        '/workspace/folder-other/outside.api.json',
        '{"marker":"needle"}',
        { createDirs: true },
      );

      const inFolder = await adapter.grep('needle', { cwd: '/workspace/folder', maxMatches: 1 });
      expect(inFolder.map((match) => match.path)).toEqual(['nested.api.json']);
      const inFile = await adapter.grep('needle', {
        cwd: '/workspace/folder/nested.api.json',
        include: '*.api.json',
      });
      expect(inFile.map((match) => match.path)).toEqual(['nested.api.json']);
      expect(await adapter.grep('needle', { cwd: '/workspace/missing' })).toEqual([]);
    });
  }

  it('pages past out-of-scope server matches without spending the requested match limit', async () => {
    const { vfs } = createAdapter({ globFixtures: true });
    const searchWorkspace = vi
      .fn()
      .mockResolvedValueOnce({
        matches: [{ path: '/root-api.api.json', line: 1, preview: 'needle' }],
        nextCursor: 'next',
      })
      .mockResolvedValueOnce({
        matches: [{ path: '/folder/nested.api.json', line: 2, preview: 'needle' }],
      });
    const adapter = createLocodeWorkspaceAdapter({
      projectId: 'app-1',
      vfs: { ...vfs, searchWorkspace } as never,
    });
    expect(await adapter.grep('needle', { cwd: '/workspace/folder', maxMatches: 1 })).toEqual([
      { path: 'nested.api.json', line: 2, text: 'needle' },
    ]);
    expect(searchWorkspace).toHaveBeenCalledTimes(2);
    expect(searchWorkspace.mock.calls[1]?.[1]).toMatchObject({ cursor: 'next' });
  });

  it('does not widen scoped Glob to root, sibling prefixes or missing directories', async () => {
    const { adapter } = createAdapter({ globFixtures: true });
    await adapter.writeTextAtomic(
      '/workspace/folder-other/outside.api.json',
      '{"marker":"needle"}',
      { createDirs: true },
    );
    expect(await adapter.glob('**/*', { cwd: '/workspace/folder' })).toEqual([
      'nested.api.json',
      'nested.page.json',
    ]);
    expect(await adapter.glob('**/*', { cwd: '/workspace/missing' })).toEqual([]);
  });

  it('matches both root and nested files with a leading globstar', async () => {
    const { adapter } = createAdapter({ globFixtures: true });

    await expect(adapter.glob('**/*', { cwd: adapter.cwd() })).resolves.toEqual([
      'folder/nested.api.json',
      'folder/nested.page.json',
      'home.page.json',
      'root-api.api.json',
    ]);
    await expect(adapter.glob('**/*.page.json', { cwd: adapter.cwd() })).resolves.toEqual([
      'folder/nested.page.json',
      'home.page.json',
    ]);
    await expect(adapter.glob('**/*.api.json', { cwd: adapter.cwd() })).resolves.toEqual([
      'folder/nested.api.json',
      'root-api.api.json',
    ]);
    await expect(adapter.glob('*', { cwd: adapter.cwd() })).resolves.toEqual([
      'home.page.json',
      'root-api.api.json',
    ]);
  });

  it('includes root and nested files when Grep uses a leading globstar filter', async () => {
    const { adapter } = createAdapter({ globFixtures: true });

    const matches = await adapter.grep('needle', {
      cwd: adapter.cwd(),
      include: '**/*.api.json',
    });

    expect(matches).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ path: 'root-api.api.json' }),
        expect.objectContaining({ path: 'folder/nested.api.json' }),
      ]),
    );
    expect(matches).toHaveLength(2);
  });
});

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

    expect(vfs.createFile).toHaveBeenCalledWith('app-1', null, 'README', 'md', '# Title\n\nBody', {
      expectedPathAbsent: false,
    });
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
      { id: 'profile', expectedPathAbsent: false },
    );
  });

  it('round-trips canonical JSON text without changing its content hash', async () => {
    const { adapter, vfs, visibleNode } = createAdapter();
    const source = `${JSON.stringify({ id: 'home', type: 'page', body: {} }, null, 2)}\n`;

    const written = await adapter.writeTextAtomic('/workspace/home.page.json', source, {
      createDirs: true,
    });
    const readBack = await adapter.readTextWithMetadata('/workspace/home.page.json');

    expect(vfs.writeFile).toHaveBeenCalledWith('app-1', visibleNode.id, {
      id: 'home',
      type: 'page',
      body: {},
    });
    expect(readBack.content).toBe(source);
    expect(readBack.contentHash).toBe(written.contentHash);
  });

  it.each(['ontology', 'document'] as const)(
    'creates, reads and renames %s JSON with its storage identity',
    async (fileType) => {
      const { adapter, vfs } = createAdapter();
      const path = `/workspace/model.${fileType}.json`;
      const content =
        fileType === 'ontology'
          ? {
              $schema: 'locode.business-ontology/v1',
              ontologyId: 'example',
              displayName: 'Example',
              scope: { topUnit: 'unit', applicationId: 'app-1' },
              version: { number: 1, state: 'draft', baseVersion: 0 },
              objects: [],
            }
          : { id: 'allocated-document-id', description: 'Document' };
      const storageId = fileType === 'ontology' ? 'model-id' : 'allocated-document-id';
      await adapter.writeTextAtomic(path, JSON.stringify(content), { createDirs: true });
      expect(vfs.createFile).toHaveBeenCalledWith('app-1', null, 'model', fileType, content, {
        ...(fileType === 'document' ? { id: storageId } : {}),
        expectedPathAbsent: false,
      });
      expect(JSON.parse((await adapter.readTextWithMetadata(path)).content)).toEqual(content);
      expect(await adapter.fileIdForPath(path)).toBe(storageId);
      expect(await adapter.pathForFileId(storageId)).toBe(path);
      expect(await adapter.listFiles()).toEqual(
        expect.arrayContaining([expect.objectContaining({ path, name: `model.${fileType}.json` })]),
      );
      await adapter.movePath!(path, `/workspace/renamed.${fileType}.json`);
      expect(await adapter.fileIdForPath(`/workspace/renamed.${fileType}.json`)).toBe(storageId);
      await expect(
        adapter.movePath!(`/workspace/renamed.${fileType}.json`, '/workspace/model.md'),
      ).rejects.toThrow(/file type changes/);
    },
  );

  it('rejects malformed ontology JSON before creating a file', async () => {
    const { adapter, vfs } = createAdapter();
    await expect(
      adapter.writeTextAtomic('/workspace/model.ontology.json', '{broken', {}),
    ).rejects.toThrow(/valid JSON/);
    expect(vfs.createFile).not.toHaveBeenCalled();
  });

  it.each(['.page.tsx', '.tsx'])(
    'keeps unsupported source files %s outside this JSON VFS',
    async (suffix) => {
      const { adapter, vfs } = createAdapter();
      await expect(adapter.writeTextAtomic(`/workspace/model${suffix}`, '{}', {})).rejects.toThrow(
        /Unsupported Locode file path/,
      );
      expect(vfs.createFile).not.toHaveBeenCalled();
    },
  );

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

describe('locode workspace adapter directory CAS', () => {
  it('declares directory CAS only when the VFS supports it and creates shared parents once', async () => {
    const { adapter, vfs } = createAdapter({ directoryCas: true });

    expect(adapter.capabilities?.atomicCreateDirectoryCas).toBe(true);
    await Promise.all([
      adapter.createDirectory!('/workspace/会议管理', { recursive: true }),
      adapter.createDirectory!('/workspace/会议管理', { recursive: true }),
    ]);

    expect(vfs.createDirectory).toHaveBeenCalledTimes(1);
    expect(vfs.createDirectory).toHaveBeenCalledWith('app-1', null, '会议管理', {
      id: expect.stringMatching(/^dir_[0-9a-f]{8}$/),
      expectedPathAbsent: true,
    });
  });

  it('does not advertise directory CAS for legacy VFS adapters', () => {
    const { adapter } = createAdapter();
    expect(adapter.capabilities?.atomicCreateDirectoryCas).toBe(false);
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

function createAdapter(options?: {
  markdown?: boolean;
  globFixtures?: boolean;
  directoryCas?: boolean;
}) {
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
  const rootApiNode: TestNode = {
    id: 'api-root',
    name: 'root-api',
    type: 'file',
    fileType: 'api',
    parentId: null,
    path: '/root-api.api.json',
    createdAt: 9,
    updatedAt: 10,
    size: 32,
  };
  const nestedPageNode: TestNode = {
    id: 'page-nested',
    name: 'nested',
    type: 'file',
    fileType: 'page',
    parentId: folderNode.id,
    path: '/folder/nested.page.json',
    createdAt: 11,
    updatedAt: 12,
    size: 32,
  };
  const nestedApiNode: TestNode = {
    id: 'api-nested',
    name: 'nested',
    type: 'file',
    fileType: 'api',
    parentId: folderNode.id,
    path: '/folder/nested.api.json',
    createdAt: 13,
    updatedAt: 14,
    size: 32,
  };
  const contentById = new Map<string, Record<string, unknown> | string>([
    [visibleNode.id, { id: 'home', type: 'page' }],
    [markdownNode.id, '# Title\n\nBody'],
    [rootApiNode.id, { id: 'root-api', marker: 'needle' }],
    [nestedPageNode.id, { id: 'nested-page', type: 'page' }],
    [nestedApiNode.id, { id: 'nested-api', marker: 'needle' }],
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
    [rootApiNode.id, rootApiNode],
    [nestedPageNode.id, nestedPageNode],
    [nestedApiNode.id, nestedApiNode],
    [hiddenNode.id, hiddenNode],
  ]);
  const nodesByPath = new Map([
    [visibleNode.path, visibleNode],
    [folderNode.path, folderNode],
    [markdownNode.path, markdownNode],
    [rootApiNode.path, rootApiNode],
    [nestedPageNode.path, nestedPageNode],
    [nestedApiNode.path, nestedApiNode],
    [hiddenNode.path, hiddenNode],
  ]);
  const visibleNodes: TestNode[] = [
    visibleNode,
    folderNode,
    ...(options?.markdown ? [markdownNode] : []),
    ...(options?.globFixtures ? [rootApiNode, nestedPageNode, nestedApiNode] : []),
  ];
  const updateNode = (node: TestNode) => {
    const previous = nodesById.get(node.id);
    if (previous) nodesByPath.delete(previous.path);
    nodesById.set(node.id, node);
    nodesByPath.set(node.path, node);
    const index = visibleNodes.findIndex((item) => item.id === node.id);
    if (index >= 0) visibleNodes[index] = node;
    else visibleNodes.push(node);
  };
  const fileDisplayName = (node: { name: string; fileType?: string }) => {
    return `${node.name}${node.fileType === 'md' ? '.md' : `.${node.fileType}.json`}`;
  };
  const vfs = {
    capabilities: options?.directoryCas ? { atomicCreateDirectoryCas: true } : undefined,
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
        createOptions?: { id?: string },
      ) => {
        const parent = parentId ? nodesById.get(parentId) : undefined;
        const node: TestNode = {
          id: createOptions?.id ?? `${name}-id`,
          name,
          type: 'file',
          fileType,
          parentId,
          path: `${parent?.path ?? ''}/${fileDisplayName({ name, fileType })}`,
          createdAt: 7,
          updatedAt: 8,
          size: typeof content === 'string' ? content.length : JSON.stringify(content).length,
        };
        contentById.set(node.id, content);
        updateNode(node);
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
