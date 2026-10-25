import { describe, expect, it, vi } from 'vitest';
import { createLocodeWorkspaceAdapter } from '../packages/locode-bridge/src/locodeWorkspaceAdapter.js';
import { workspaceDirectoryId } from '../packages/locode-mcp/src/workspaceDirectoryIdentity.js';
import { buildAtSuggestions } from '../packages/web-ui/src/chat/atSuggestions.js';
import { createScopedWorkspaceAdapter } from '../packages/core/src/runtime/scopedWorkspace.js';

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
  it('returns hashes and change events for the actual normalized created and written bodies', async () => {
    const { vfs } = createAdapter();
    let revision = 1;
    const readFileVersioned = async (project: string, file: string) => ({
      node: await vfs.getNode(project, file),
      content: await vfs.readFile(project, file),
      localRevision: revision,
    });
    const createFile = vfs.createFile.getMockImplementation()!;
    vi.mocked(vfs.createFile).mockImplementation(
      async (project, parent, name, type, content, options) =>
        createFile(
          project,
          parent,
          name,
          type,
          { ...(content as object), normalized: true },
          options,
        ),
    );
    const onDidChange = vi.fn();
    const adapter = createLocodeWorkspaceAdapter({
      projectId: 'app-1',
      onDidChange,
      vfs: {
        ...vfs,
        readFileVersioned,
        writeFileAtomic: async (project: string, file: string, content: object) => {
          await vfs.writeFile(project, file, { ...content, normalized: true });
          revision += 1;
          return readFileVersioned(project, file);
        },
      } as never,
    });
    try {
      const path = '/workspace/Normalized.api.json';
      const created = await adapter.writeTextAtomic(
        path,
        JSON.stringify({ id: 'normalized', value: 1 }),
        {},
      );
      const first = await adapter.readTextWithMetadata(path);
      expect(created.contentHash).toBe(first.contentHash);
      expect(onDidChange.mock.calls.at(-1)?.[0].content).toMatchObject({
        normalized: true,
        value: 1,
      });
      const written = await adapter.writeTextAtomic(
        path,
        JSON.stringify({ id: 'normalized', value: 2 }),
        {
          expectedVersion: first.version,
          expectedContentHash: first.contentHash,
        },
      );
      expect(written.contentHash).toBe((await adapter.readTextWithMetadata(path)).contentHash);
      expect(onDidChange.mock.calls.at(-1)?.[0].content).toMatchObject({
        normalized: true,
        value: 2,
      });
    } finally {
      adapter.dispose();
    }
  });
  it('binds partial text ranges to the existing whole-file snapshot', async () => {
    const { adapter } = createAdapter();
    const path = '/workspace/Snapshot.md';
    await adapter.writeTextAtomic(path, 'one\ntwo\nthree', {});
    const range = await adapter.readTextRange(path, { offsetLine: 2, limitLines: 1 });
    const full = await adapter.readTextWithMetadata(path);
    expect(range.content).toBe('two');
    expect(full.contentHash).toBeTruthy();
    expect(range.contentHash).toBe(full.contentHash);
    expect(range.version).toBe(full.version);
  });

  it('projects original synchronization facts without flushing, leaking errors, or inventing native saves', async () => {
    const { vfs } = createAdapter();
    let syncStatus: 'pending' | 'error' | 'clean' = 'pending';
    let pending = true;
    let issueFileId: string | undefined;
    const flush = vi.fn();
    const adapter = createLocodeWorkspaceAdapter({
      projectId: 'app-1',
      vfs: {
        ...vfs,
        flushPendingChanges: flush,
        readFileVersioned: async (projectId: string, fileId: string) => ({
          node: await vfs.getNode(projectId, fileId),
          content: await vfs.readFile(projectId, fileId),
          localRevision: 3,
        }),
        getFileSyncState: async () => ({
          fileId: 'native-api',
          remoteId: 'native-api',
          status: syncStatus,
          localRevision: 3,
          remoteNodeRevision: '7',
          remoteContentRevision: '8',
          updatedAt: 10,
          lastError: 'Private raw SQL and credentials must remain private.',
        }),
        getSyncDetails: async () => ({
          summary: {
            blocked:
              issueFileId === 'another-file'
                ? { code: 'UNRELATED_FILE_BLOCKED', fileIds: ['another-file'] }
                : { code: 'LOCODE_API_ID_INVALID', operationId: 'original-op' },
          },
          fileIssues: issueFileId
            ? [{ fileId: issueFileId, code: 'WORKSPACE_RELOAD_LINK_UPDATE_FAILED' }]
            : [],
          operations: pending
            ? [
                {
                  id: 'original-op',
                  aggregateIds: ['native-api'],
                  state: syncStatus === 'error' ? 'failed' : 'retry',
                  attempts: 1,
                },
              ]
            : [],
        }),
      } as never,
    });
    const path = '/workspace/Sync.api.json';
    const written = await adapter.writeTextAtomic(path, JSON.stringify({ id: 'native-api' }), {});
    expect(written.persistence).toMatchObject({
      syncStatus: 'pending',
      nativeSaved: false,
      operations: [{ id: 'original-op', state: 'retry', attempts: 1 }],
    });
    const sourceBeforeStatusChange = await adapter.readTextWithMetadata(path);
    syncStatus = 'error';
    const failed = await adapter.readTextRange(path, {});
    expect(failed.persistence).toMatchObject({
      syncStatus: 'error',
      nativeSaved: false,
      errorCode: 'LOCODE_API_ID_INVALID',
      operations: [{ id: 'original-op', state: 'failed', attempts: 1 }],
    });
    expect(JSON.stringify(failed.persistence)).not.toContain('Private raw');
    syncStatus = 'clean';
    pending = false;
    expect((await adapter.readTextWithMetadata(path)).persistence).toMatchObject({
      syncStatus: 'clean',
      nativeSaved: true,
      operations: [],
      remoteContentRevision: '8',
    });
    issueFileId = 'native-api';
    expect((await adapter.readTextWithMetadata(path)).persistence).toMatchObject({
      syncStatus: 'clean',
      nativeSaved: false,
      errorCode: 'WORKSPACE_RELOAD_LINK_UPDATE_FAILED',
    });
    issueFileId = 'another-file';
    expect((await adapter.readTextWithMetadata(path)).persistence).toMatchObject({
      syncStatus: 'clean',
      nativeSaved: true,
    });
    const finalSource = await adapter.readTextWithMetadata(path);
    expect(finalSource.content).toBe(sourceBeforeStatusChange.content);
    expect(JSON.parse(finalSource.content)).toEqual({ id: 'native-api' });
    expect(finalSource.contentHash).toBe(sourceBeforeStatusChange.contentHash);
    expect(flush).not.toHaveBeenCalled();
  });

  it('does not infer a native save from missing synchronization capability', async () => {
    const { adapter } = createAdapter();
    const written = await adapter.writeTextAtomic('/workspace/Sync.api.json', '{"id":"api"}', {});
    expect(written.persistence).toMatchObject({ syncStatus: 'unknown', nativeSaved: false });
  });

  it('does not interpret unavailable operation details as an empty queue', async () => {
    const { vfs } = createAdapter();
    const adapter = createLocodeWorkspaceAdapter({
      projectId: 'app-1',
      vfs: {
        ...vfs,
        readFileVersioned: async (projectId: string, fileId: string) => ({
          node: await vfs.getNode(projectId, fileId),
          content: await vfs.readFile(projectId, fileId),
          localRevision: 3,
        }),
        getFileSyncState: async () => ({
          fileId: 'api',
          remoteId: 'api',
          status: 'clean',
          localRevision: 3,
          remoteNodeRevision: '7',
          remoteContentRevision: '8',
          updatedAt: 10,
        }),
      } as never,
    });
    const written = await adapter.writeTextAtomic('/workspace/Sync.api.json', '{"id":"api"}', {});
    expect(written.persistence).toMatchObject({ syncStatus: 'clean', nativeSaved: false });
  });

  it('rejects an overlong API identity before creating the file or its directories', async () => {
    const { adapter, vfs } = createAdapter();
    await expect(
      adapter.writeTextAtomic(
        '/workspace/new-api-folder/Sync.api.json',
        JSON.stringify({ id: 'R05_mini_g4_1025_full_paged_merge', type: 'api-gateway' }),
        { createDirs: true },
      ),
    ).rejects.toMatchObject({ code: 'LOCODE_API_ID_INVALID' });
    expect(vfs.createFile).not.toHaveBeenCalled();
    expect(vfs.createDirectory).not.toHaveBeenCalled();
  });

  it.each(['short', 'a'.repeat(22), 'a'.repeat(32), '  padded-api  '])(
    'normalizes API identity %j without gating unrelated graph diagnostics',
    async (id) => {
      const { adapter, vfs } = createAdapter();
      const content = { id, type: 'api-gateway', nodes: [], edges: [] };
      await adapter.writeTextAtomic('/workspace/Sync.api.json', JSON.stringify(content), {});
      expect(vfs.createFile).toHaveBeenCalledWith(
        'app-1',
        null,
        'Sync',
        'api',
        { ...content, id: id.trim() },
        {
          id: id.trim(),
          expectedPathAbsent: false,
        },
      );
    },
  );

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
        path: 'home.page.json',
      }),
    ]);
    expect(vfs.getNodeByPath).not.toHaveBeenCalled();
    expect(vfs.getNode).not.toHaveBeenCalled();
  });

  it('reads an explicit hidden DB context path through the precise VFS path fallback', async () => {
    const { adapter, vfs, hiddenNode } = createAdapter();

    const file = await adapter.readTextWithMetadata('__db_resource__svc__context.db.json');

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
      '__db_resource__svc__context.db.json',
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
      expect(await adapter.pathForFileId(storageId)).toBe(`model.${fileType}.json`);
      expect(await adapter.listFiles()).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            path: `model.${fileType}.json`,
            name: `model.${fileType}.json`,
          }),
        ]),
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

describe('locode project-relative file references', () => {
  it('rejects absolute dot-segment scope escapes and accepts native report paths without aliases', async () => {
    const { adapter: setup, vfs } = createAdapter();
    const revisions = new Map<string, number>();
    const readFileVersioned = async (project: string, file: string) => ({
      node: await vfs.getNode(project, file),
      content: await vfs.readFile(project, file),
      localRevision: revisions.get(file) ?? 1,
    });
    const adapter = createLocodeWorkspaceAdapter({
      projectId: 'app-1',
      vfs: {
        ...vfs,
        readFileVersioned,
        async writeFileAtomic(
          project: string,
          file: string,
          content: Record<string, unknown> | string,
          options: { expectedLocalRevision: number },
        ) {
          expect(options.expectedLocalRevision).toBe(revisions.get(file) ?? 1);
          await vfs.writeFile(project, file, content);
          revisions.set(file, options.expectedLocalRevision + 1);
          return readFileVersioned(project, file);
        },
      } as never,
    });
    try {
      await setup.writeTextAtomic('实现区/合法.api.json', JSON.stringify({ id: 'legal-api' }), {
        createDirs: true,
      });
      const scoped = await createScopedWorkspaceAdapter(adapter, adapter.cwd(), 'write', [
        '实现区',
      ]);
      for (const path of [
        '/workspace/实现区/../域外.api.json',
        '/实现区/../域外.api.json',
        '实现区/../域外.api.json',
      ]) {
        await expect(
          scoped.writeTextAtomic(path, JSON.stringify({ id: 'outside-api' }), {}),
        ).rejects.toMatchObject({ code: 'AGENT_WRITE_SCOPE_VIOLATION' });
        expect((await adapter.readTextWithMetadata('/域外.api.json')).exists).toBe(false);
      }
      const initial = await adapter.readTextWithMetadata('实现区/合法.api.json');
      for (const path of [
        '实现区/合法.api.json',
        '/实现区/合法.api.json',
        '/workspace/实现区/合法.api.json',
      ]) {
        const before = await scoped.readTextWithMetadata(path);
        expect(before.content).toBe(initial.content);
        await scoped.writeTextAtomic(path, initial.content, {
          expectedVersion: before.version,
          expectedContentHash: before.contentHash,
        });
      }
    } finally {
      adapter.dispose();
      setup.dispose();
    }
  });
  it('keeps scoped writes isolated when reading relative directory entries in a real workspace directory', async () => {
    const { adapter: setup, vfs } = createAdapter();
    await setup.writeTextAtomic('workspace/组内/计划.md', 'first', { createDirs: true });
    await setup.writeTextAtomic('workspace/组外/外部计划.md', 'outside', { createDirs: true });
    const revisions = new Map<string, number>();
    const readFileVersioned = vi.fn(async (projectId: string, fileId: string) => ({
      node: await vfs.getNode(projectId, fileId),
      content: await vfs.readFile(projectId, fileId),
      localRevision: revisions.get(fileId) ?? 1,
    }));
    const writeFileAtomic = vi.fn(
      async (
        projectId: string,
        fileId: string,
        content: string,
        options: { expectedLocalRevision: number },
      ) => {
        const revision = revisions.get(fileId) ?? 1;
        expect(options.expectedLocalRevision).toBe(revision);
        await vfs.writeFile(projectId, fileId, content);
        revisions.set(fileId, revision + 1);
        return await readFileVersioned(projectId, fileId);
      },
    );
    const adapter = createLocodeWorkspaceAdapter({
      projectId: 'app-1',
      vfs: { ...vfs, readFileVersioned, writeFileAtomic } as never,
    });
    try {
      const scoped = await createScopedWorkspaceAdapter(adapter, adapter.cwd(), 'write', [
        'workspace/组内',
      ]);
      const [entry] = await scoped.listDir('workspace/组内');
      expect(entry.path).toBe('workspace/组内/计划.md');
      const before = await scoped.readTextWithMetadata(entry.path);
      expect(before).toMatchObject({ exists: true, content: 'first' });
      await scoped.writeTextAtomic(entry.path, 'updated', { expectedVersion: before.version });
      expect(await scoped.readTextWithMetadata(entry.path)).toMatchObject({ content: 'updated' });

      const outside = 'workspace/组外/外部计划.md';
      const violation = { code: 'AGENT_WRITE_SCOPE_VIOLATION' };
      await expect(scoped.writeTextAtomic(outside, 'blocked', {})).rejects.toMatchObject(violation);
      await expect(scoped.deleteFile!(outside)).rejects.toMatchObject(violation);
      await expect(scoped.movePath!(entry.path, outside)).rejects.toMatchObject(violation);
      await expect(scoped.movePath!(outside, 'workspace/组内/移入.md')).rejects.toMatchObject(
        violation,
      );
      // The real business directory is the second workspace segment in the internal tool address.
      await expect(
        scoped.writeTextAtomic('/workspace/组内/计划.md', 'blocked', {}),
      ).rejects.toMatchObject(violation);

      const readOnly = await createScopedWorkspaceAdapter(adapter, adapter.cwd(), 'read', [
        'workspace/组内',
      ]);
      expect(await readOnly.readTextWithMetadata(entry.path)).toMatchObject({ content: 'updated' });
      await expect(readOnly.writeTextAtomic(entry.path, 'blocked', {})).rejects.toMatchObject(
        violation,
      );
      await expect(readOnly.deleteFile!(entry.path)).rejects.toMatchObject(violation);
      await expect(
        readOnly.movePath!(entry.path, 'workspace/组内/重命名.md'),
      ).rejects.toMatchObject(violation);
      expect(writeFileAtomic).toHaveBeenCalledOnce();
      expect(vfs.move).not.toHaveBeenCalled();
      expect(vfs.rename).not.toHaveBeenCalled();
      expect(vfs.deleteFile).not.toHaveBeenCalled();
      expect(await adapter.readTextWithMetadata(outside)).toMatchObject({ content: 'outside' });
    } finally {
      adapter.dispose();
      setup.dispose();
    }
  });

  it('reports actual relative paths for file changes without leaking the internal tool root', async () => {
    const { vfs } = createAdapter();
    const onDidChange = vi.fn();
    const adapter = createLocodeWorkspaceAdapter({
      projectId: 'app-1',
      vfs: vfs as never,
      onDidChange,
    });
    await adapter.writeTextAtomic('workspace/新文件.md', 'first', { createDirs: true });
    expect(onDidChange).toHaveBeenLastCalledWith(
      expect.objectContaining({ operation: 'create', path: 'workspace/新文件.md' }),
    );
    await adapter.writeTextAtomic('workspace/新文件.md', 'second', {});
    expect(onDidChange).toHaveBeenLastCalledWith(
      expect.objectContaining({ operation: 'write', path: 'workspace/新文件.md' }),
    );
    await adapter.movePath!('workspace/新文件.md', 'workspace/已更名.md');
    expect(onDidChange).toHaveBeenLastCalledWith(
      expect.objectContaining({
        operation: 'move',
        previousPath: 'workspace/新文件.md',
        path: 'workspace/已更名.md',
      }),
    );
    await adapter.deleteFile!('workspace/已更名.md');
    expect(onDidChange).toHaveBeenLastCalledWith(
      expect.objectContaining({ operation: 'delete', path: 'workspace/已更名.md' }),
    );
    adapter.dispose();
  });

  it('uses the same actual path for listings, identity lookup, mentions and stored attachment fields', async () => {
    const { adapter } = createAdapter();
    await adapter.writeTextAtomic('每日打卡/打卡录入.api.json', '{}', { createDirs: true });
    const path = '每日打卡/打卡录入.api.json';
    const fileId = await adapter.fileIdForPath(path);
    expect(fileId).toBeDefined();
    expect(await adapter.pathForFileId(fileId!)).toBe(path);
    const files = await adapter.listFiles();
    expect(files).toContainEqual(expect.objectContaining({ path }));
    expect(await adapter.listDir('每日打卡')).toEqual([
      expect.objectContaining({ path, name: '打卡录入.api.json' }),
    ]);
    const suggestion = buildAtSuggestions({ files, attachments: [], query: '打卡录入' })[0];
    expect(suggestion).toMatchObject({
      label: path,
      path,
      attachment: { uri: path, metadata: { source: 'workspace', path } },
    });
    expect(await adapter.readTextWithMetadata(suggestion.attachment.uri!)).toMatchObject({
      exists: true,
    });
  });

  it('preserves a real workspace directory throughout discovery and file operations', async () => {
    const { adapter, vfs } = createAdapter();
    const path = 'workspace/真实目录/计划.md';
    await adapter.writeTextAtomic(path, 'needle', { createDirs: true });
    expect(await adapter.listFiles()).toContainEqual(expect.objectContaining({ path }));
    expect(await adapter.pathForFileId('计划-id')).toBe(path);
    expect(await adapter.glob('**/*.md', { cwd: 'workspace' })).toEqual(['真实目录/计划.md']);
    expect(await adapter.grep('needle', { cwd: 'workspace' })).toEqual([
      { path: '真实目录/计划.md', line: 1, text: 'needle' },
    ]);
    expect(await adapter.readTextWithMetadata(path)).toMatchObject({
      exists: true,
      content: 'needle',
    });
    await adapter.movePath!(path, 'workspace/真实目录/重命名.md');
    expect(await adapter.pathForFileId('计划-id')).toBe('workspace/真实目录/重命名.md');
    await adapter.deleteFile!('workspace/真实目录/重命名.md');
    expect(vfs.deleteFile).toHaveBeenCalledWith('app-1', '计划-id');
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
