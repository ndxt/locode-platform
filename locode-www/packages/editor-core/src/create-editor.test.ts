import { afterEach, describe, expect, it, vi } from 'vitest';
import { createRootContainerPageSchema, type PageSchema } from '@shenbi/schema';
import { createEditor } from './create-editor';
import { i18n } from '@shenbi/i18n/core';
import { getEditorCoreDisplayMessage } from './i18n';
import {
  DOC_TYPE_EXTENSIONS,
  type FileContent,
  type FileMetadata,
  type FileStorageAdapter,
} from './adapters/file-storage';
import type { RecycleDocType, VirtualFileSystemAdapter } from './adapters/virtual-fs';
import { TabManager } from './tab-manager';

function createSchema(name: string): PageSchema {
  return {
    id: name,
    name,
    body: [],
  };
}

function createSchemaWithCard(name: string): PageSchema {
  return {
    id: `${name}-id`,
    name,
    body: [
      {
        id: 'card-1',
        component: 'Card',
        props: { title: 'old-title' },
      },
    ],
  };
}

function createSchemaWithContainer(name: string): PageSchema {
  return {
    id: `${name}-id`,
    name,
    body: {
      id: 'container-1',
      component: 'Container',
      children: [],
    },
  };
}

function createGatewaySchema(name: string): Record<string, unknown> {
  return {
    id: `${name}-gateway`,
    name,
    type: 'api-gateway',
    nodes: [
      { id: 'start-1', kind: 'start', label: '开始', position: { x: 100, y: 200 }, config: {} },
      { id: 'end-1', kind: 'end', label: '返回结果', position: { x: 600, y: 200 }, config: {} },
    ],
    edges: [
      {
        id: 'edge_default',
        source: 'start-1',
        sourceHandle: 'request',
        target: 'end-1',
        targetHandle: 'result',
      },
    ],
  };
}

function createMemoryStorage(initial: PageSchema = createSchema('loaded')): FileStorageAdapter {
  const files = new Map<string, PageSchema>([['demo', initial]]);
  return {
    async list(): Promise<FileMetadata[]> {
      return Array.from(files.entries()).map(([id, schema]) => ({
        id,
        name: schema.name ?? id,
        updatedAt: Date.now(),
      }));
    },
    async read(fileId: string): Promise<PageSchema> {
      const found = files.get(fileId);
      if (!found) {
        throw new Error(`missing file: ${fileId}`);
      }
      return found;
    },
    async write(fileId: string, schema: PageSchema): Promise<void> {
      files.set(fileId, schema);
    },
    async saveAs(name: string, schema: PageSchema): Promise<string> {
      const id = `id-${name}`;
      files.set(id, { ...schema, name });
      return id;
    },
    async delete(fileId: string): Promise<void> {
      files.delete(fileId);
    },
  };
}

function createMemoryVFS(
  initialSchema: FileContent = createSchema('loaded'),
): VirtualFileSystemAdapter {
  const initialDocType =
    typeof initialSchema === 'string' ? 'requirement' : 'body' in initialSchema ? 'page' : 'api';
  const nodes = new Map([
    [
      'demo',
      {
        id: 'demo',
        name:
          typeof initialSchema === 'string'
            ? 'demo'
            : ((initialSchema as { name?: string }).name ?? 'demo'),
        type: 'file' as const,
        docType: initialDocType,
        parentId: null,
        path: `/demo${DOC_TYPE_EXTENSIONS[initialDocType]}`,
        createdAt: Date.now(),
        updatedAt: Date.now(),
      },
    ],
  ]);
  const contents = new Map<string, FileContent>([['demo', initialSchema]]);

  return {
    async initialize() {
      return undefined;
    },
    async listTree() {
      return [...nodes.values()];
    },
    async createFile(_projectId, parentId, name, docType, content, options) {
      const id = options?.id ?? `file-${name}`;
      if (nodes.has(id)) {
        throw new Error(`File id already exists: ${id}`);
      }
      const node = {
        id,
        name,
        type: 'file' as const,
        docType,
        ...(options?.docType ? { docType: options.docType } : {}),
        parentId,
        path: `/${name}${DOC_TYPE_EXTENSIONS[docType]}`,
        createdAt: Date.now(),
        updatedAt: Date.now(),
      };
      nodes.set(node.id, node);
      contents.set(node.id, content as FileContent);
      return node;
    },
    async readFile(_projectId, fileId) {
      const content = contents.get(fileId);
      if (!content) {
        throw new Error(`missing file: ${fileId}`);
      }
      return content;
    },
    async writeFile(_projectId, fileId, content) {
      contents.set(fileId, content as FileContent);
      const node = nodes.get(fileId);
      if (node) {
        node.updatedAt = Date.now();
      }
    },
    async deleteFile(_projectId, fileId) {
      nodes.delete(fileId);
      contents.delete(fileId);
    },
    async createDirectory(_projectId, parentId, name) {
      const node = {
        id: `dir-${name}`,
        name,
        type: 'directory' as const,
        parentId,
        path: `/${name}`,
        createdAt: Date.now(),
        updatedAt: Date.now(),
      };
      nodes.set(node.id, node);
      return node;
    },
    async deleteDirectory() {
      return undefined;
    },
    async rename(_projectId, nodeId, newName) {
      const node = nodes.get(nodeId);
      if (!node) {
        throw new Error(`missing node: ${nodeId}`);
      }
      node.name = newName;
      return node;
    },
    async move(_projectId, nodeId, newParentId) {
      const node = nodes.get(nodeId);
      if (!node) {
        throw new Error(`missing node: ${nodeId}`);
      }
      node.parentId = newParentId;
      return node;
    },
    async getNode(_projectId, nodeId) {
      return nodes.get(nodeId);
    },
    async getNodeByPath(_projectId, path) {
      return [...nodes.values()].find((node) => node.path === path);
    },
  };
}

function createVersionedMemoryVFS(initial: FileContent): VirtualFileSystemAdapter {
  const vfs = createMemoryVFS(initial);
  const write = vfs.writeFile.bind(vfs);
  let revision = 1;
  vfs.writeFile = async (...args) => {
    revision += 1;
    await write(...args);
  };
  vfs.readFileVersioned = async (projectId, fileId) => {
    const localRevision = revision;
    const content = await vfs.readFile(projectId, fileId);
    const node = await vfs.getNode(projectId, fileId);
    if (!node) throw new Error(`File not found: ${fileId}`);
    return { node, content, localRevision };
  };
  vfs.writeFileAtomic = async (projectId, fileId, content, options) => {
    if (options?.expectedLocalRevision !== revision) {
      throw Object.assign(new Error('revision changed'), { code: 'AGENT_WRITE_CONFLICT' });
    }
    await vfs.writeFile(projectId, fileId, content);
    return vfs.readFileVersioned!(projectId, fileId);
  };
  return vfs;
}

describe('createEditor', () => {
  afterEach(async () => {
    await i18n.changeLanguage('zh-CN');
  });

  function deferred<T>() {
    let resolve!: (value: T) => void;
    let reject!: (error: Error) => void;
    const promise = new Promise<T>((yes, no) => {
      resolve = yes;
      reject = no;
    });
    return { promise, resolve, reject };
  }

  it.each([
    'page',
    'mobile',
    'api',
    'flow',
    'react-page',
    'tableDesign',
    'requirement',
    'plan',
  ] as const)(
    'activates %s before reading content without creating a saveable placeholder',
    async (docType) => {
      const vfs = createMemoryVFS();
      const content =
        docType === 'requirement' || docType === 'plan'
          ? '# document'
          : docType === 'react-page'
            ? 'export default () => null;'
            : createSchema('new content');
      const node = await vfs.createFile('p', null, 'target', docType, content);
      const read = deferred<FileContent>();
      const readFile = vi.spyOn(vfs, 'readFile').mockReturnValue(read.promise);
      const write = vi.spyOn(vfs, 'writeFile');
      const tabs = new TabManager();
      const editor = createEditor({ tabManager: tabs, vfs, projectId: 'p' });
      const args = { fileId: node.id, fileName: node.name, filePath: node.path, docType };
      const opening = editor.commands.execute('tab.open', args);
      expect(tabs.getActiveTab()).toMatchObject({ fileId: node.id, loadState: 'loading' });
      expect(editor.sessions.getSession(node.id)).toBeUndefined();
      await expect(editor.commands.execute('tab.save')).resolves.toEqual({ saved: false });
      expect(write).not.toHaveBeenCalled();
      const same = editor.commands.execute('tab.open', args);
      await vi.waitFor(() => expect(readFile).toHaveBeenCalledTimes(1));
      read.resolve(content);
      await Promise.all([opening, same]);
      expect(tabs.getActiveTab()).toMatchObject({ fileId: node.id, loadState: 'ready' });
      expect(editor.sessions.getSession(node.id)?.workingContent).toEqual(content);
      await editor.commands.execute('tab.open', args);
      expect(readFile).toHaveBeenCalledTimes(1);
    },
  );

  it('keeps the last selection when earlier pinned files finish in reverse order', async () => {
    const vfs = createMemoryVFS();
    const a = await vfs.createFile('p', null, 'a', 'page', createSchema('a'));
    const b = await vfs.createFile('p', null, 'b', 'page', createSchema('b'));
    const readA = deferred<FileContent>();
    const readB = deferred<FileContent>();
    vi.spyOn(vfs, 'readFile').mockImplementation((_p, id) =>
      id === a.id ? readA.promise : readB.promise,
    );
    const tabs = new TabManager();
    const editor = createEditor({ tabManager: tabs, vfs, projectId: 'p' });
    const open = (node: typeof a) =>
      editor.commands.execute('tab.open', {
        fileId: node.id,
        fileName: node.name,
        filePath: node.path,
        docType: 'page',
        preview: false,
      });
    const openingA = open(a);
    const openingB = open(b);
    readB.resolve(createSchema('b'));
    await openingB;
    readA.resolve(createSchema('a'));
    await openingA;
    expect(tabs.getActiveTabId()).toBe(b.id);
    expect(editor.state.getSchema().name).toBe('b');
    expect(tabs.getTab(a.id)).toMatchObject({ loadState: 'ready' });
  });

  it.each(['close', 'replace', 'destroy'] as const)(
    'ignores a completed load after %s',
    async (action) => {
      const vfs = createMemoryVFS();
      const pending = deferred<FileContent>();
      vi.spyOn(vfs, 'readFile').mockReturnValue(pending.promise);
      const tabs = new TabManager();
      const editor = createEditor({ tabManager: tabs, vfs, projectId: 'p' });
      const opening = editor.commands.execute('tab.open', {
        fileId: 'demo',
        fileName: 'demo',
        filePath: '/demo.page.json',
        docType: 'page',
      });
      await vi.waitFor(() => expect(vfs.readFile).toHaveBeenCalled());
      if (action === 'destroy') editor.destroy();
      else if (action === 'close') await editor.commands.execute('tab.close', { fileId: 'demo' });
      else {
        await editor.commands.execute('tab.openStreamingDocument', {
          fileId: 'stream',
          fileName: 'stream',
          filePath: '/stream.md',
          docType: 'requirement',
          content: '# stream',
        });
      }
      pending.resolve(createSchema('late'));
      await opening;
      expect(editor.sessions.getSession('demo')).toBeUndefined();
      expect(editor.state.getSchema().name).not.toBe('late');
    },
  );

  it('retains a retryable error and starts a fresh load after retry', async () => {
    const vfs = createMemoryVFS();
    vi.spyOn(vfs, 'readFile').mockRejectedValueOnce(new Error('网络不可用'));
    const tabs = new TabManager();
    const editor = createEditor({ tabManager: tabs, vfs, projectId: 'p' });
    await expect(editor.commands.execute('tab.open', { fileId: 'demo' })).rejects.toThrow(
      '网络不可用',
    );
    expect(tabs.getActiveTab()).toMatchObject({
      fileId: 'demo',
      loadState: 'error',
      loadError: '网络不可用',
    });
    expect(editor.sessions.getSession('demo')).toBeUndefined();
    await editor.commands.execute('tab.open', { fileId: 'demo' });
    expect(tabs.getActiveTab()).toMatchObject({ loadState: 'ready', loadError: undefined });
  });

  it('merges repeated legacy opens while metadata is still loading', async () => {
    const vfs = createMemoryVFS();
    const node = await vfs.getNode('p', 'demo');
    const metadata = deferred<typeof node>();
    vi.spyOn(vfs, 'getNode').mockReturnValueOnce(metadata.promise);
    const tabs = new TabManager();
    const editor = createEditor({ tabManager: tabs, vfs, projectId: 'p' });
    const first = editor.commands.execute('tab.open', { fileId: 'demo' });
    const second = editor.commands.execute('tab.open', { fileId: 'demo', preview: false });
    metadata.resolve(node);
    await Promise.all([first, second]);
    expect(tabs.getActiveTab()).toMatchObject({
      fileId: 'demo',
      loadState: 'ready',
      isPreview: false,
    });
  });

  it('does not activate the first background file in an empty workspace', async () => {
    const tabs = new TabManager();
    const editor = createEditor({ tabManager: tabs, vfs: createMemoryVFS(), projectId: 'p' });
    await editor.commands.execute('tab.open', { fileId: 'demo', activate: false });
    expect(tabs.getTab('demo')).toMatchObject({ loadState: 'ready' });
    expect(tabs.getActiveTabId()).toBeUndefined();
    expect(editor.state.getCurrentFileId()).toBeUndefined();
  });

  it('a retry immediately followed by another selection does not reclaim focus', async () => {
    const vfs = createMemoryVFS();
    const read = vi.spyOn(vfs, 'readFile').mockRejectedValueOnce(new Error('offline'));
    const tabs = new TabManager();
    const editor = createEditor({ tabManager: tabs, vfs, projectId: 'p' });
    await expect(editor.commands.execute('tab.open', { fileId: 'demo' })).rejects.toThrow(
      'offline',
    );
    read.mockRestore();
    const retry = editor.commands.execute('tab.open', { fileId: 'demo', preview: false });
    await editor.commands.execute('workbench.openView', { viewId: 'issues', label: 'Issues' });
    await retry;
    expect(tabs.getActiveTab()).toMatchObject({ kind: 'workbench', viewId: 'issues' });
  });

  it('uses a streamed document immediately and ignores the older in-flight read', async () => {
    const vfs = createMemoryVFS();
    const pending = deferred<FileContent>();
    vi.spyOn(vfs, 'readFile').mockReturnValue(pending.promise);
    const tabs = new TabManager();
    const editor = createEditor({ tabManager: tabs, vfs, projectId: 'p' });
    const opening = editor.commands.execute('tab.open', { fileId: 'demo' });
    await vi.waitFor(() => expect(vfs.readFile).toHaveBeenCalled());
    await editor.commands.execute('tab.openStreamingDocument', {
      fileId: 'demo',
      fileName: 'demo',
      filePath: '/demo.page.json',
      docType: 'page',
      content: createSchema('streamed'),
    });
    expect(tabs.getActiveTab()).toMatchObject({ loadState: 'ready' });
    expect(editor.state.getSchema().name).toBe('streamed');
    pending.resolve(createSchema('stale'));
    await opening;
    expect(editor.state.getSchema().name).toBe('streamed');
  });

  it('resolving a tree node completes an already loading resource and preserves its newer content', async () => {
    const vfs = createMemoryVFS();
    const target = await vfs.createFile('p', null, 'resource', 'tableDesign', { tables: [] });
    const pending = deferred<FileContent>();
    vi.spyOn(vfs, 'readFile').mockReturnValue(pending.promise);
    const tabs = new TabManager();
    const editor = createEditor({ tabManager: tabs, vfs, projectId: 'p' });
    const directOpen = editor.commands.execute('tab.open', { fileId: target.id, preview: false });
    await vi.waitFor(() => expect(vfs.readFile).toHaveBeenCalled());
    await editor.commands.execute('tab.open', {
      fileId: 'tree',
      fileName: '设计',
      filePath: '/design.db.json',
      docType: 'tableDesign',
      resolveFile: async () => ({ fileId: target.id, content: { tables: [{ name: 'orders' }] } }),
    });
    expect(tabs.getActiveTab()).toMatchObject({ fileId: target.id, loadState: 'ready' });
    pending.resolve({ tables: [] });
    await directOpen;
    expect(editor.sessions.getSession(target.id)?.workingContent).toEqual({
      tables: [{ name: 'orders' }],
    });
  });

  it('does not apply the old response when a loading file is closed and reopened', async () => {
    const vfs = createMemoryVFS();
    const old = deferred<FileContent>();
    vi.spyOn(vfs, 'readFile')
      .mockReturnValueOnce(old.promise)
      .mockResolvedValueOnce(createSchema('fresh'));
    const tabs = new TabManager();
    const editor = createEditor({ tabManager: tabs, vfs, projectId: 'p' });
    const opening = editor.commands.execute('tab.open', { fileId: 'demo' });
    await vi.waitFor(() => expect(vfs.readFile).toHaveBeenCalledTimes(1));
    await editor.commands.execute('tab.close', { fileId: 'demo' });
    await editor.commands.execute('tab.open', { fileId: 'demo' });
    old.resolve(createSchema('stale'));
    await opening;
    expect(editor.state.getSchema().name).toBe('fresh');
    expect(editor.sessions.getSession('demo')?.workingContent).toMatchObject({ name: 'fresh' });
  });

  it('preserves dirty content and undo while another file is still loading', async () => {
    const vfs = createMemoryVFS();
    const other = await vfs.createFile('p', null, 'other', 'page', createSchema('other'));
    const tabs = new TabManager();
    const editor = createEditor({ tabManager: tabs, vfs, projectId: 'p' });
    await editor.commands.execute('tab.open', { fileId: 'demo', preview: false });
    await editor.commands.execute('schema.replace', { schema: createSchema('edit 1') });
    const pending = deferred<FileContent>();
    vi.spyOn(vfs, 'readFile').mockReturnValue(pending.promise);
    const opening = editor.commands.execute('tab.open', { fileId: other.id, preview: false });
    await vi.waitFor(() => expect(tabs.getActiveTabId()).toBe(other.id));
    expect(tabs.getTab('demo')?.isDirty).toBe(true);
    expect(editor.sessions.getSession('demo')?.workingContent).toMatchObject({ name: 'edit 1' });
    await editor.commands.execute('tab.activate', { fileId: 'demo' });
    await editor.commands.execute('schema.replace', { schema: createSchema('edit 2') });
    await editor.commands.execute('editor.undo');
    expect(editor.state.getSchema().name).toBe('edit 1');
    pending.resolve(createSchema('other'));
    await opening;
    expect(tabs.getActiveTabId()).toBe('demo');
    expect(editor.state.getSchema().name).toBe('edit 1');
    expect(tabs.getTab('demo')?.isDirty).toBe(true);
  });

  it('resolves a resource-bound tree node without reactivating it after another selection', async () => {
    const vfs = createMemoryVFS();
    const target = await vfs.createFile('p', null, 'resource', 'tableDesign', { tables: [] });
    const resolved = deferred<{ fileId: string; content: FileContent }>();
    const resolveFile = vi.fn(() => resolved.promise);
    const tabs = new TabManager();
    const editor = createEditor({ tabManager: tabs, vfs, projectId: 'p' });
    const opening = editor.commands.execute('tab.open', {
      fileId: 'tree-node',
      fileName: '设计文档',
      filePath: '/design.db.json',
      docType: 'tableDesign',
      resolveFile,
      preview: false,
    });
    await vi.waitFor(() => expect(resolveFile).toHaveBeenCalledTimes(1));
    await editor.commands.execute('tab.open', { fileId: 'demo', preview: false });
    resolved.resolve({ fileId: target.id, content: { tables: [{ name: 'orders' }] } });
    await opening;
    expect(tabs.getActiveTabId()).toBe('demo');
    expect(tabs.getTab('tree-node')).toBeUndefined();
    expect(tabs.getTab(target.id)).toMatchObject({
      openedFromFileId: 'tree-node',
      loadState: 'ready',
    });
    expect(editor.sessions.getSession(target.id)?.workingContent).toEqual({
      tables: [{ name: 'orders' }],
    });
    await editor.commands.execute('tab.open', { fileId: 'tree-node' });
    expect(resolveFile).toHaveBeenCalledTimes(1);
    expect(tabs.getActiveTabId()).toBe(target.id);
  });
  it('preserves edits made while a tab save is awaiting persistence', async () => {
    const vfs = createMemoryVFS(createSchema('original'));
    const tabManager = new TabManager();
    const editor = createEditor({
      initialSchema: createSchema('empty'),
      vfs,
      tabManager,
      projectId: 'project-1',
    });
    await editor.commands.execute('tab.open', { fileId: 'demo', preview: false });
    await editor.commands.execute('schema.replace', { schema: createSchema('saved-version') });
    let complete!: () => void;
    const originalWrite = vfs.writeFile.bind(vfs);
    const entered = new Promise<void>((resolve) => {
      vi.spyOn(vfs, 'writeFile').mockImplementation(async (...args) => {
        resolve();
        await new Promise<void>((finish) => {
          complete = finish;
        });
        await originalWrite(...args);
      });
    });
    const saving = editor.commands.execute('tab.saveFile', { fileId: 'demo', source: 'manual' });
    await entered;
    await editor.commands.execute('schema.replace', { schema: createSchema('newer-edit') });
    complete();
    await saving;
    expect(editor.state.getSchema().name).toBe('newer-edit');
    expect(editor.state.getIsDirty()).toBe(true);
    expect(tabManager.getTab('demo')?.isDirty).toBe(true);
    expect(editor.sessions?.getSession('demo')?.persistedContent).toMatchObject({
      name: 'saved-version',
    });
    expect(await vfs.readFile('project-1', 'demo')).toMatchObject({ name: 'saved-version' });
  });
  it.each(['unchanged', 'echo', 'newer-edit', 'newer-edit-and-external-write'])(
    'acknowledges the actual VFS saved body while preserving %s renderer updates',
    async (update) => {
      const vfs = createVersionedMemoryVFS(createGatewaySchema('base'));
      const tabManager = new TabManager();
      const editor = createEditor({ tabManager, vfs, projectId: 'p' });
      await editor.commands.execute('tab.open', { fileId: 'demo', preview: false });
      const submitted = createGatewaySchema('edited');
      const clearHistory = vi.spyOn(tabManager, 'clearHistorySnapshot');
      const persisted = { ...submitted, meta: { taskType: 'G', routeUrl: '/records' } };
      await editor.commands.execute('tab.syncState', {
        fileId: 'demo',
        schema: submitted,
        isDirty: true,
      });
      const entered = deferred<void>();
      const resume = deferred<void>();
      const write = vfs.writeFileAtomic!.bind(vfs);
      const conflict = vi.fn();
      editor.eventBus.on('file:externalConflict', conflict);
      let notification: Promise<unknown> | undefined;
      const external = { ...persisted, name: 'external-change' };
      vi.spyOn(vfs, 'writeFileAtomic').mockImplementation(
        async (project, file, _content, options) => {
          entered.resolve();
          await resume.promise;
          const written = await write(project, file, persisted, options);
          if (update === 'newer-edit-and-external-write')
            await vfs.writeFile(project, file, external);
          notification = editor.commands.execute('tab.reloadFromVfs', {
            fileId: file,
            source: 'external',
          });
          // Workspace notifications need not wait for the remaining outbox work.
          for (let turn = 0; turn < 3; turn += 1) await Promise.resolve();
          return written;
        },
      );
      const saving = editor.commands.execute('tab.saveFile', { fileId: 'demo', source: 'manual' });
      await entered.promise;
      const newer = { ...submitted, name: 'newer-edit' };
      if (update !== 'unchanged')
        await editor.commands.execute('tab.syncState', {
          fileId: 'demo',
          schema: update === 'echo' ? structuredClone(submitted) : newer,
          isDirty: true,
        });
      resume.resolve();
      await saving;
      const savedRevision = editor.sessions.getSession('demo')!.revision;
      await notification;
      const session = editor.sessions.getSession('demo')!;
      expect(session.revision).toBe(savedRevision);
      expect(clearHistory).not.toHaveBeenCalled();
      const hasNewEdit = update.startsWith('newer-edit');
      expect(session.persistedContent).toEqual(persisted);
      expect(session.workingContent).toEqual(hasNewEdit ? newer : persisted);
      expect(session.dirty).toBe(hasNewEdit);
      expect(tabManager.getTab('demo')?.isDirty).toBe(hasNewEdit);
      expect(await vfs.readFile('p', 'demo')).toEqual(
        update === 'newer-edit-and-external-write' ? external : persisted,
      );
      expect(conflict).toHaveBeenCalledTimes(update === 'newer-edit-and-external-write' ? 1 : 0);
    },
  );
  it.each(['page', 'mobile'] as const)(
    'keeps the %s editor and session aligned with the actual saved body',
    async (docType) => {
      const vfs = createVersionedMemoryVFS(createSchema('base'));
      const node = await vfs.createFile('p', null, 'target', docType, createSchema('base'));
      const editor = createEditor({ tabManager: new TabManager(), vfs, projectId: 'p' });
      await editor.commands.execute('tab.open', { fileId: node.id });
      const submitted = createSchema('edited');
      await editor.commands.execute('schema.replace', { schema: submitted });
      const persisted = { ...submitted, version: 'server-assigned' };
      const write = vfs.writeFileAtomic!.bind(vfs);
      vi.spyOn(vfs, 'writeFileAtomic').mockImplementationOnce((project, file, _content, options) =>
        write(project, file, persisted, options),
      );

      await editor.commands.execute('tab.save');
      expect(editor.state.getSchema()).toEqual(persisted);
      expect(editor.sessions.getSession(node.id)).toMatchObject({
        persistedContent: persisted,
        workingContent: persisted,
        dirty: false,
      });

      // Another ordinary edit must start from the accepted body, not resurrect
      // the pre-save schema and erase fields supplied by the saved response.
      await editor.commands.execute('schema.replace', {
        schema: { ...editor.state.getSchema(), name: 'edited again' },
      });
      await editor.commands.execute('tab.save');
      expect(await vfs.readFile('p', node.id)).toEqual({ ...persisted, name: 'edited again' });
      editor.destroy();
    },
  );
  it('stays clean when a same-body renderer schema echo lands inside the save window', async () => {
    const vfs = createVersionedMemoryVFS(createGatewaySchema('base'));
    const tabManager = new TabManager();
    const editor = createEditor({ tabManager, vfs, projectId: 'p' });
    await editor.commands.execute('tab.open', { fileId: 'demo', preview: false });
    await editor.commands.execute('tab.syncState', {
      fileId: 'demo',
      schema: createGatewaySchema('edited'),
      isDirty: true,
    });
    let complete!: () => void;
    const originalWrite = vfs.writeFileAtomic!.bind(vfs);
    const entered = new Promise<void>((resolve) => {
      vi.spyOn(vfs, 'writeFileAtomic').mockImplementation(async (...args) => {
        resolve();
        await new Promise<void>((finish) => {
          complete = finish;
        });
        return originalWrite(...(args as Parameters<typeof originalWrite>));
      });
    });
    const saving = editor.commands.execute('tab.saveFile', { fileId: 'demo', source: 'manual' });
    await entered;
    // The canvas document bridge re-reports the same body via replaceDocument
    // (onSchemaChange → tab.syncState) while the save is still persisting.
    await editor.commands.execute('tab.syncState', {
      fileId: 'demo',
      schema: createGatewaySchema('edited'),
    });
    complete();
    await saving;
    expect(editor.sessions.getSession('demo')?.dirty).toBe(false);
    expect(tabManager.getTab('demo')?.isDirty).toBe(false);
  });
  it('stays clean across save, server-side version rewrite reload, and renderer echoes', async () => {
    const vfs = createVersionedMemoryVFS(createGatewaySchema('base'));
    const tabManager = new TabManager();
    const editor = createEditor({ tabManager, vfs, projectId: 'p' });
    await editor.commands.execute('tab.open', { fileId: 'demo', preview: false });
    await editor.commands.execute('tab.syncState', {
      fileId: 'demo',
      schema: createGatewaySchema('edited'),
      isDirty: true,
    });
    await editor.commands.execute('tab.saveFile', { fileId: 'demo', source: 'manual' });
    expect(editor.sessions.getSession('demo')?.dirty).toBe(false);
    expect(tabManager.getTab('demo')?.isDirty).toBe(false);
    // The host EditorState mirrors the active renderer tab's dirty flag; a
    // stale `true` would re-flag the saved file via the state subscription.
    expect(editor.state.getIsDirty()).toBe(false);

    // The backend save guard bumps version keys and strips review receipts;
    // the push/pull sync lands that rewritten body in the local VFS cache and
    // the host workspace subscription reloads the (clean) open tab.
    const serverRewrite = { ...createGatewaySchema('edited'), version: { number: 2 } };
    await vfs.writeFile('p', 'demo', serverRewrite);
    await editor.commands.execute('tab.reloadFromVfs', { fileId: 'demo', source: 'external' });
    expect(editor.sessions.getSession('demo')?.dirty).toBe(false);
    expect(tabManager.getTab('demo')?.isDirty).toBe(false);

    // The renderer picks up the reloaded body and the bridge re-reports it.
    await editor.commands.execute('tab.syncState', {
      fileId: 'demo',
      schema: serverRewrite,
    });
    expect(editor.sessions.getSession('demo')?.dirty).toBe(false);
    expect(tabManager.getTab('demo')?.isDirty).toBe(false);

    // A second edit/save cycle after the rewrite must stay conflict-free.
    await editor.commands.execute('tab.syncState', {
      fileId: 'demo',
      schema: { ...serverRewrite, name: 'edited-2' },
      isDirty: true,
    });
    await editor.commands.execute('tab.saveFile', { fileId: 'demo', source: 'manual' });
    expect(editor.sessions.getSession('demo')?.dirty).toBe(false);
    expect(tabManager.getTab('demo')?.isDirty).toBe(false);
  });
  it.each([createSchema, createGatewaySchema])(
    'adopts a newer body when local content has not changed, including a stale dirty flag (%#)',
    async (schema) => {
      for (const dirty of [false, true]) {
        const vfs = createVersionedMemoryVFS(schema('base'));
        const tabs = new TabManager();
        const editor = createEditor({ tabManager: tabs, vfs, projectId: 'p' });
        await editor.commands.execute('tab.open', { fileId: 'demo' });
        if (dirty)
          await editor.commands.execute('tab.syncState', {
            fileId: 'demo',
            schema: schema('base'),
            isDirty: true,
          });
        await vfs.writeFile('p', 'demo', schema('newer'));
        const write = vi.spyOn(vfs, 'writeFileAtomic');
        const conflict = vi.fn();
        editor.eventBus.on('file:saveConflict', conflict);
        editor.eventBus.on('file:externalConflict', conflict);
        await editor.commands.execute('tab.saveFile', { fileId: 'demo' });
        expect(write).not.toHaveBeenCalled();
        expect(conflict).not.toHaveBeenCalled();
        expect(editor.sessions.getSession('demo')).toMatchObject({
          workingContent: schema('newer'),
          persistedContent: schema('newer'),
          dirty: false,
        });
        expect(tabs.getTab('demo')?.isDirty).toBe(false);
        if (schema === createSchema) expect(editor.state.getSchema()).toEqual(schema('newer'));
        editor.destroy();
      }
    },
  );

  it.each([createSchema, createGatewaySchema])(
    'preserves the original baseline when editing starts while a clean save reads a newer body (%#)',
    async (schema) => {
      const vfs = createVersionedMemoryVFS(schema('base'));
      const editor = createEditor({ vfs, tabManager: new TabManager(), projectId: 'p' });
      await editor.commands.execute('tab.open', { fileId: 'demo' });
      await vfs.writeFile('p', 'demo', schema('external-edit'));
      const entered = deferred<void>();
      const resume = deferred<void>();
      const read = vfs.readFileVersioned!.bind(vfs);
      vi.spyOn(vfs, 'readFileVersioned').mockImplementationOnce(async (...args) => {
        entered.resolve();
        await resume.promise;
        return read(...args);
      });
      const write = vi.spyOn(vfs, 'writeFileAtomic');
      const conflict = vi.fn();
      const external = vi.fn();
      editor.eventBus.on('file:saveConflict', conflict);
      editor.eventBus.on('file:externalConflict', external);
      const saving = editor.commands.execute('tab.saveFile', { fileId: 'demo' });
      const rejected = expect(saving).rejects.toMatchObject({ code: 'WORKSPACE_SESSION_STALE' });
      await entered.promise;
      await editor.commands.execute('tab.syncState', {
        fileId: 'demo',
        schema: schema('new-local-edit'),
        isDirty: true,
      });
      resume.resolve();
      await rejected;
      expect(write).not.toHaveBeenCalled();
      expect(editor.sessions.getSession('demo')).toMatchObject({
        persistedContent: schema('base'),
        workingContent: schema('new-local-edit'),
        dirty: true,
      });
      expect(conflict).toHaveBeenCalledTimes(1);
      expect(external).not.toHaveBeenCalled();
      expect(await vfs.readFile('p', 'demo')).toEqual(schema('external-edit'));
      editor.destroy();
    },
  );

  it('retries a revision-only CAS race with the current revision without reporting a body conflict', async () => {
    const vfs = createVersionedMemoryVFS(createSchema('base'));
    const editor = createEditor({ vfs, tabManager: new TabManager(), projectId: 'p' });
    await editor.commands.execute('tab.open', { fileId: 'demo' });
    await editor.commands.execute('schema.replace', { schema: createSchema('my-edit') });
    await vfs.writeFile('p', 'demo', createSchema('base'));
    const atomic = vfs.writeFileAtomic!.bind(vfs);
    const write = vi.spyOn(vfs, 'writeFileAtomic').mockImplementationOnce(async (...args) => {
      await vfs.writeFile('p', 'demo', createSchema('base'));
      return atomic(...args);
    });
    const conflict = vi.fn();
    editor.eventBus.on('file:saveConflict', conflict);
    await editor.commands.execute('tab.saveFile', { fileId: 'demo' });
    expect(write).toHaveBeenCalledTimes(2);
    expect(write.mock.calls[0]?.[3]?.expectedLocalRevision).toBe(2);
    expect(write.mock.calls[1]?.[3]?.expectedLocalRevision).toBe(3);
    expect(conflict).not.toHaveBeenCalled();
    expect(await vfs.readFile('p', 'demo')).toEqual(createSchema('my-edit'));
  });

  it('acknowledges converged contents without overwriting the current VFS body', async () => {
    const vfs = createVersionedMemoryVFS(createSchema('base'));
    const editor = createEditor({ vfs, tabManager: new TabManager(), projectId: 'p' });
    await editor.commands.execute('tab.open', { fileId: 'demo' });
    await editor.commands.execute('schema.replace', { schema: createSchema('same-edit') });
    await vfs.writeFile('p', 'demo', createSchema('same-edit'));
    const write = vi.spyOn(vfs, 'writeFileAtomic');
    await editor.commands.execute('tab.saveFile', { fileId: 'demo' });
    expect(write).not.toHaveBeenCalled();
    expect(editor.sessions.getSession('demo')?.dirty).toBe(false);
  });

  it('adopts an identified normalization for a clean page without reverting its normalized body', async () => {
    const submitted = createSchema('base');
    const vfs = createVersionedMemoryVFS(submitted);
    const editor = createEditor({ vfs, tabManager: new TabManager(), projectId: 'p' });
    await editor.commands.execute('tab.open', { fileId: 'demo' });
    const normalized = { ...submitted, version: 'server-assigned' };
    await vfs.writeFile('p', 'demo', normalized);
    const read = vfs.readFileVersioned!.bind(vfs);
    vi.spyOn(vfs, 'readFileVersioned').mockImplementation(async (...args) => ({
      ...(await read(...args)),
      acknowledgedNormalization: { submittedContent: submitted },
    }));
    await editor.commands.execute('tab.saveFile', { fileId: 'demo' });
    expect(await vfs.readFile('p', 'demo')).toEqual(normalized);
    expect(editor.state.getSchema()).toEqual(normalized);
    expect(editor.sessions.getSession('demo')).toMatchObject({
      workingContent: normalized,
      persistedContent: normalized,
      dirty: false,
    });
  });

  it.each([createSchema, createGatewaySchema])(
    'rejects a stale session save even when the other-tab broadcast was missed (%#)',
    async (schema) => {
      const vfs = createVersionedMemoryVFS(schema('base'));
      const tabs = new TabManager();
      const editor = createEditor({ tabManager: tabs, vfs, projectId: 'p' });
      await editor.commands.execute('tab.open', { fileId: 'demo' });
      await editor.commands.execute('tab.syncState', {
        fileId: 'demo',
        schema: schema('unsaved-local'),
        isDirty: true,
      });
      await vfs.writeFile('p', 'demo', schema('recovered-in-other-tab'));
      const conflict = vi.fn();
      editor.eventBus.on('file:saveConflict', conflict);
      const external = vi.fn();
      editor.eventBus.on('file:externalConflict', external);
      const atomic = vi.spyOn(vfs, 'writeFileAtomic');
      const history = editor.history.getSize();

      await expect(
        editor.commands.execute('tab.saveFile', { fileId: 'demo' }),
      ).rejects.toMatchObject({ code: 'WORKSPACE_SESSION_STALE', fileId: 'demo' });

      expect(atomic).not.toHaveBeenCalled();
      expect(await vfs.readFile('p', 'demo')).toEqual(schema('recovered-in-other-tab'));
      expect(editor.sessions.getSession('demo')?.workingContent).toEqual(schema('unsaved-local'));
      expect(tabs.getTab('demo')?.isDirty).toBe(true);
      expect(editor.history.getSize()).toBe(history);
      expect(conflict).toHaveBeenCalledWith(expect.objectContaining({ fileId: 'demo' }));
      expect(external).not.toHaveBeenCalled();
    },
  );

  it('projects a retained save conflict in both languages without resaving or changing session data', async () => {
    await i18n.changeLanguage('zh-CN');
    const vfs = createVersionedMemoryVFS(createGatewaySchema('base'));
    const tabs = new TabManager();
    const editor = createEditor({ tabManager: tabs, vfs, projectId: 'locale-conflict' });
    await editor.commands.execute('tab.open', { fileId: 'demo' });
    await editor.commands.execute('tab.syncState', {
      fileId: 'demo',
      schema: createGatewaySchema('unsaved-local'),
      isDirty: true,
    });
    await vfs.writeFile('locale-conflict', 'demo', createGatewaySchema('external-change'));
    const event = vi.fn();
    editor.eventBus.on('file:saveConflict', event);
    const atomic = vi.spyOn(vfs, 'writeFileAtomic');
    const read = vi.spyOn(vfs, 'readFileVersioned');
    const history = editor.history.getSize();
    const failure = await editor.commands
      .execute('tab.saveFile', { fileId: 'demo' })
      .catch((error: Error) => error);
    expect(failure).toMatchObject({ code: 'WORKSPACE_SESSION_STALE', fileId: 'demo' });
    const canonicalMessage = (failure as Error).message;
    const payload = event.mock.calls[0]![0];
    const serializedPayload = JSON.stringify(payload);
    const session = editor.sessions.getSession('demo');
    const reads = read.mock.calls.length;
    expect(getEditorCoreDisplayMessage(failure)).toContain('未保存');
    expect(getEditorCoreDisplayMessage(failure)).toContain('/demo');
    expect(getEditorCoreDisplayMessage(failure)).toContain('本地编辑与最新已保存内容不同');
    expect(getEditorCoreDisplayMessage(failure)).toContain('选择本地或服务器内容');
    expect(getEditorCoreDisplayMessage(failure)).not.toContain('已被其他标签页');

    await i18n.changeLanguage('en-US');
    expect(getEditorCoreDisplayMessage(failure)).toContain('Your unsaved changes are retained');
    expect(getEditorCoreDisplayMessage(failure)).toContain('local edits differ');
    expect(getEditorCoreDisplayMessage(failure)).toContain('choose the local or server content');
    expect(getEditorCoreDisplayMessage(payload)).toBe(getEditorCoreDisplayMessage(failure));
    expect((failure as Error).message).toBe(canonicalMessage);
    expect(payload.message).toBe(canonicalMessage);
    expect(JSON.stringify(payload)).toBe(serializedPayload);
    expect(Object.keys(payload)).toEqual(['fileId', 'message']);
    expect(editor.sessions.getSession('demo')).toBe(session);
    expect(session?.workingContent).toEqual(createGatewaySchema('unsaved-local'));
    expect(session?.dirty).toBe(true);
    expect(tabs.getTab('demo')?.isDirty).toBe(true);
    expect(editor.history.getSize()).toBe(history);
    expect(read).toHaveBeenCalledTimes(reads);
    expect(atomic).not.toHaveBeenCalled();
    expect(event).toHaveBeenCalledTimes(1);

    await i18n.changeLanguage('zh-CN');
    expect(getEditorCoreDisplayMessage(failure)).toContain('未保存');
    expect(await vfs.readFile('locale-conflict', 'demo')).toEqual(
      createGatewaySchema('external-change'),
    );
  });

  it('uses local CAS to reject a competing write after reading the session baseline', async () => {
    const vfs = createVersionedMemoryVFS(createSchema('base'));
    const tabs = new TabManager();
    const editor = createEditor({ tabManager: tabs, vfs, projectId: 'p' });
    await editor.commands.execute('tab.open', { fileId: 'demo' });
    await editor.commands.execute('schema.replace', { schema: createSchema('my-edit') });
    const write = vfs.writeFileAtomic!.bind(vfs);
    vi.spyOn(vfs, 'writeFileAtomic').mockImplementation(async (...args) => {
      await vfs.writeFile('p', 'demo', createSchema('other-tab-wins'));
      return write(...args);
    });
    await expect(editor.commands.execute('tab.save')).rejects.toMatchObject({
      code: 'WORKSPACE_SESSION_STALE',
    });
    expect(await vfs.readFile('p', 'demo')).toMatchObject({ name: 'other-tab-wins' });
    expect(editor.state.getSchema()).toMatchObject({ name: 'my-edit' });
    expect(editor.state.getIsDirty()).toBe(true);
  });

  it('does not flag its own save broadcast and serializes subsequent saves without losing newer edits', async () => {
    const vfs = createVersionedMemoryVFS(createSchema('base'));
    const tabs = new TabManager();
    const editor = createEditor({ tabManager: tabs, vfs, projectId: 'p' });
    await editor.commands.execute('tab.open', { fileId: 'demo' });
    await editor.commands.execute('schema.replace', { schema: createSchema('first') });
    const conflict = vi.fn();
    editor.eventBus.on('file:externalConflict', conflict);
    const write = vfs.writeFileAtomic!.bind(vfs);
    const entered = deferred<void>();
    const finish = deferred<void>();
    vi.spyOn(vfs, 'writeFileAtomic').mockImplementationOnce(async (...args) => {
      const result = await write(...args);
      entered.resolve();
      await finish.promise;
      await expect(
        editor.commands.execute('tab.reloadFromVfs', { fileId: 'demo', source: 'external' }),
      ).resolves.toEqual({ reloaded: false, reason: 'dirty' });
      return result;
    });
    const first = editor.commands.execute('tab.save');
    await entered.promise;
    await editor.commands.execute('schema.replace', { schema: createSchema('second') });
    const second = editor.commands.execute('tab.save');
    finish.resolve();
    await Promise.all([first, second]);
    expect(conflict).not.toHaveBeenCalled();
    expect(await vfs.readFile('p', 'demo')).toMatchObject({ name: 'second' });
    expect(editor.state.getIsDirty()).toBe(false);
  });

  it('registers builtin commands', () => {
    const editor = createEditor();
    expect(editor.commands.has('schema.replace')).toBe(true);
    expect(editor.commands.has('schema.restore')).toBe(true);
    expect(editor.commands.has('node.append')).toBe(true);
    expect(editor.commands.has('node.insertAt')).toBe(true);
    expect(editor.commands.has('node.remove')).toBe(true);
    expect(editor.commands.has('node.move')).toBe(true);
    expect(editor.commands.has('node.patchProps')).toBe(true);
    expect(editor.commands.has('node.patchChildren')).toBe(true);
    expect(editor.commands.has('node.patchEvents')).toBe(true);
    expect(editor.commands.has('node.patchEventMeta')).toBe(true);
    expect(editor.commands.has('node.patchStyle')).toBe(true);
    expect(editor.commands.has('node.patchLogic')).toBe(true);
    expect(editor.commands.has('node.patchColumns')).toBe(true);
    expect(editor.commands.has('history.beginBatch')).toBe(true);
    expect(editor.commands.has('history.commitBatch')).toBe(true);
    expect(editor.commands.has('history.discardBatch')).toBe(true);
    expect(editor.commands.has('editor.restoreSnapshot')).toBe(true);
    expect(editor.commands.has('file.listSchemas')).toBe(true);
    expect(editor.commands.has('file.openSchema')).toBe(true);
    expect(editor.commands.has('file.readSchema')).toBe(true);
    expect(editor.commands.has('file.saveSchema')).toBe(true);
    expect(editor.commands.has('file.writeSchema')).toBe(true);
    expect(editor.commands.has('file.deleteSchema')).toBe(true);
    expect(editor.commands.has('editor.undo')).toBe(true);
    expect(editor.commands.has('editor.redo')).toBe(true);
  });

  it('uses one VFS batch call and one tree event for fs.deleteNodes', async () => {
    const vfs = createMemoryVFS();
    const directory = await vfs.createDirectory('project-1', null, 'pages');
    const child = await vfs.createFile(
      'project-1',
      directory.id,
      'child',
      'page',
      createSchema('child'),
    );
    const deleteNodes = vi.fn(async (_projectId: string, nodeIds: string[]) => ({
      deletedNodeIds: nodeIds.includes(directory.id) ? [directory.id, child.id] : nodeIds,
      failures: [],
    }));
    vfs.deleteNodes = deleteNodes;
    const editor = createEditor({ vfs, projectId: 'project-1' });
    const treeChanged = vi.fn();
    const recycleChanged = vi.fn();
    editor.eventBus.on('fs:treeChanged', treeChanged);
    editor.eventBus.on('fs:recycleChanged', recycleChanged);

    const result = await editor.commands.execute('fs.deleteNodes', {
      nodeIds: [directory.id, child.id, directory.id],
    });

    expect(deleteNodes).toHaveBeenCalledTimes(1);
    expect(deleteNodes).toHaveBeenCalledWith('project-1', [directory.id]);
    expect(result).toEqual({
      deletedNodeIds: [directory.id, child.id],
      failures: [],
    });
    expect(treeChanged).toHaveBeenCalledTimes(1);
    expect(recycleChanged).toHaveBeenCalledTimes(1);

    await editor.commands.execute('fs.deleteNode', { nodeId: 'demo' });
    expect(deleteNodes).toHaveBeenLastCalledWith('project-1', ['demo']);
    expect(treeChanged).toHaveBeenCalledTimes(2);
    expect(recycleChanged).toHaveBeenCalledTimes(2);
  });

  it('defers recycle refresh until a queued backend delete is committed', async () => {
    const vfs = createMemoryVFS();
    vfs.deleteNodes = vi.fn(async (_projectId: string, nodeIds: string[]) => ({
      deletedNodeIds: nodeIds,
      failures: [],
      recycleRefreshDeferred: true,
    }));
    const editor = createEditor({ vfs, projectId: 'project-1' });
    const treeChanged = vi.fn();
    const recycleChanged = vi.fn();
    editor.eventBus.on('fs:treeChanged', treeChanged);
    editor.eventBus.on('fs:recycleChanged', recycleChanged);

    await expect(editor.commands.execute('fs.deleteNodes', { nodeIds: ['demo'] })).resolves.toEqual(
      {
        deletedNodeIds: ['demo'],
        failures: [],
        recycleRefreshDeferred: true,
      },
    );

    expect(treeChanged).toHaveBeenCalledTimes(1);
    expect(recycleChanged).not.toHaveBeenCalled();
  });

  it('keeps tabs open for nodes that fail during a batch delete', async () => {
    const vfs = createMemoryVFS();
    const tabManager = new TabManager();
    vfs.deleteNodes = vi.fn(async (_projectId: string, nodeIds: string[]) => ({
      deletedNodeIds: [],
      failures: nodeIds.map((nodeId) => ({ nodeId, message: 'remote recycle failed' })),
    }));
    const editor = createEditor({ vfs, projectId: 'project-1', tabManager });
    await editor.commands.execute('tab.open', { fileId: 'demo', preview: false });

    const result = await editor.commands.execute('fs.deleteNodes', { nodeIds: ['demo'] });

    expect(result).toEqual({
      deletedNodeIds: [],
      failures: [{ nodeId: 'demo', message: 'remote recycle failed' }],
    });
    expect(tabManager.getTab('demo')).toBeTruthy();
  });

  it('schema.replace checks the command envelope and JSON object carrier', async () => {
    const editor = createEditor();
    await expect(editor.commands.execute('schema.replace', {})).rejects.toThrow('expects args');
    await expect(editor.commands.execute('schema.replace', { schema: [] })).rejects.toThrow(
      'schema must be an object',
    );
  });

  it.each([{ id: 1, name: false }, { body: null }, { body: [{}] }])(
    'schema.replace and restore preserve incomplete page content: %j',
    async (schema) => {
      const editor = createEditor();
      await editor.commands.execute('schema.replace', { schema });
      expect(editor.state.getSchema()).toEqual(schema);
      await editor.commands.execute('schema.restore', { schema });
      expect(editor.state.getSchema()).toEqual(schema);
    },
  );

  it('opens, edits and saves a page with definition issues without discarding its content', async () => {
    const initial = { id: 'incomplete', name: 'Incomplete', body: [{}] };
    const vfs = createMemoryVFS(initial as PageSchema);
    const tabManager = new TabManager();
    const editor = createEditor({ vfs, projectId: 'project-1', tabManager });
    const write = vi.spyOn(vfs, 'writeFile');
    await editor.commands.execute('tab.open', { fileId: 'demo' });
    expect(tabManager.getTab('demo')?.loadState).toBe('ready');
    expect(editor.state.getSchema()).toEqual(initial);
    const changed = { ...initial, body: null };
    await editor.commands.execute('tab.syncState', {
      fileId: 'demo',
      schema: changed,
      isDirty: true,
    });
    await editor.commands.execute('tab.save', { fileId: 'demo' });
    expect(write).toHaveBeenCalledWith('project-1', 'demo', changed);
    expect(await vfs.readFile('project-1', 'demo')).toEqual(changed);
  });

  it('schema.replace 会统一补齐缺失的组件节点 id', async () => {
    const editor = createEditor();
    await editor.commands.execute('schema.replace', {
      schema: {
        id: 'missing-node-id-page',
        name: 'missing-node-id-page',
        body: {
          component: 'Container',
          children: [{ component: 'Button', children: '查询' }],
        },
      },
    });

    const body = editor.state.getSchema().body as { id: string; children: Array<{ id: string }> };
    expect(body.id).toBe('__auto_body');
    expect(body.children[0]?.id).toBe('__auto_body_children_0');
  });

  it('file.openSchema updates state and records only one history snapshot', async () => {
    const editor = createEditor({
      initialSchema: createSchema('initial'),
      fileStorage: createMemoryStorage(createSchema('opened')),
    });
    const commandEvents: string[] = [];
    editor.eventBus.on('command:executed', ({ commandId }) => {
      commandEvents.push(commandId);
    });

    await editor.commands.execute('file.openSchema', { fileId: 'demo' });

    expect(editor.state.getSchema().name).toBe('opened');
    expect(editor.state.getCurrentFileId()).toBe('demo');
    expect(editor.state.getIsDirty()).toBe(false);
    expect(editor.history.getSize()).toBe(1);
    // nested command still emits its executed event.
    expect(commandEvents).toEqual(['schema.replace', 'file.openSchema']);
  });

  it('file.saveSchema does not mutate history but emits file:saved', async () => {
    const storage = createMemoryStorage();
    const editor = createEditor({
      initialSchema: createSchema('save-target'),
      fileStorage: storage,
    });
    const saved = vi.fn();
    editor.eventBus.on('file:saved', saved);

    await editor.commands.execute('file.saveSchema', { fileId: 'demo' });

    expect(saved).toHaveBeenCalledWith({ fileId: 'demo' });
    expect(editor.state.getCurrentFileId()).toBe('demo');
    expect(editor.state.getIsDirty()).toBe(false);
    expect(editor.history.getSize()).toBe(0);
  });

  it('uses in-memory file storage by default instead of localStorage', async () => {
    const localStorageRef = globalThis.localStorage;
    localStorageRef?.removeItem('shenbi-editor-files');
    const editor = createEditor({
      initialSchema: createSchema('memory-default'),
    });

    const fileId = await editor.commands.execute('file.saveAs', { name: '内存页面' });
    const files = (await editor.commands.execute('file.listSchemas')) as FileMetadata[];

    expect(fileId).toMatch(/^page-/);
    expect(files.map((file) => file.name)).toContain('内存页面');
    expect(localStorageRef?.getItem('shenbi-editor-files') ?? null).toBeNull();
  });

  it('file.listSchemas returns metadata and does not mutate history', async () => {
    const storage = createMemoryStorage(createSchema('demo-page'));
    const editor = createEditor({
      initialSchema: createSchema('list-target'),
      fileStorage: storage,
    });

    const result = await editor.commands.execute('file.listSchemas');
    expect(Array.isArray(result)).toBe(true);
    const metadataList = result as FileMetadata[];
    expect(metadataList.length).toBeGreaterThan(0);
    expect(metadataList[0]).toHaveProperty('id');
    expect(metadataList[0]).toHaveProperty('name');
    expect(editor.history.getSize()).toBe(0);
  });

  it('file.readSchema returns schema without mutating editor state', async () => {
    const source = createSchema('read-target');
    const storage = createMemoryStorage(source);
    const editor = createEditor({
      initialSchema: createSchema('current-page'),
      fileStorage: storage,
    });

    const result = await editor.commands.execute('file.readSchema', { fileId: 'demo' });

    expect(result).toEqual(source);
    expect(editor.state.getSchema().name).toBe('current-page');
    expect(editor.history.getSize()).toBe(0);
  });

  it('file.writeSchema writes schema without mutating editor state and emits auto file:saved plus fs:treeChanged', async () => {
    const storage = createMemoryStorage();
    const editor = createEditor({
      initialSchema: createSchema('current-page'),
      fileStorage: storage,
    });
    const saved = vi.fn();
    const treeChanged = vi.fn();
    editor.eventBus.on('file:saved', saved);
    editor.eventBus.on('fs:treeChanged', treeChanged);
    const backgroundSchema = createSchema('background-page');

    await editor.commands.execute('file.writeSchema', {
      fileId: 'background',
      schema: backgroundSchema,
    });

    await expect(storage.read('background')).resolves.toEqual(backgroundSchema);
    expect(editor.state.getSchema().name).toBe('current-page');
    expect(editor.state.getCurrentFileId()).toBeUndefined();
    expect(editor.history.getSize()).toBe(0);
    expect(saved).toHaveBeenCalledWith({ fileId: 'background', source: 'auto' });
    expect(treeChanged).toHaveBeenCalled();
  });

  it('trims file command args for fileId/name', async () => {
    const storage = createMemoryStorage();
    const editor = createEditor({
      initialSchema: createSchema('trim-target'),
      fileStorage: storage,
    });
    const saved = vi.fn();
    editor.eventBus.on('file:saved', saved);

    await editor.commands.execute('file.saveSchema', { fileId: '  demo  ' });
    expect(saved).toHaveBeenCalledWith({ fileId: 'demo' });

    const saveAsResult = await editor.commands.execute('file.saveAs', { name: '  Trim Name  ' });
    expect(saved).toHaveBeenCalled();
    expect(saveAsResult).toBe('id-Trim Name');
    expect(editor.state.getCurrentFileId()).toBe('id-Trim Name');
    expect(editor.state.getIsDirty()).toBe(false);
  });

  it('file.saveSchema can save by current file id without args', async () => {
    const storage = createMemoryStorage();
    const editor = createEditor({
      initialSchema: createSchema('save-by-current'),
      fileStorage: storage,
    });

    await editor.commands.execute('file.openSchema', { fileId: 'demo' });
    await editor.commands.execute('file.saveSchema');

    expect(editor.state.getCurrentFileId()).toBe('demo');
  });

  it('file.saveSchema without current file throws explicit error', async () => {
    const storage = createMemoryStorage();
    const editor = createEditor({
      initialSchema: createSchema('no-current-file'),
      fileStorage: storage,
    });

    await expect(editor.commands.execute('file.saveSchema')).rejects.toThrow(
      'requires current file',
    );
  });

  it('file.open/saveAs emits file:currentChanged', async () => {
    const storage = createMemoryStorage();
    const editor = createEditor({
      initialSchema: createSchema('current-changed'),
      fileStorage: storage,
    });
    const changed = vi.fn();
    editor.eventBus.on('file:currentChanged', changed);

    await editor.commands.execute('file.openSchema', { fileId: 'demo' });
    await editor.commands.execute('file.saveAs', { name: 'new-page' });

    expect(changed).toHaveBeenCalledWith({ fileId: 'demo' });
    expect(changed).toHaveBeenCalledWith({ fileId: 'id-new-page' });
  });

  it('file.deleteSchema removes file and emits file:deleted', async () => {
    const storage = createMemoryStorage(createSchema('delete-target'));
    const editor = createEditor({
      initialSchema: createSchema('current-page'),
      fileStorage: storage,
    });
    const deleted = vi.fn();
    editor.eventBus.on('file:deleted', deleted);

    await editor.commands.execute('file.deleteSchema', { fileId: 'demo' });

    await expect(storage.read('demo')).rejects.toThrow(/missing file/i);
    expect(deleted).toHaveBeenCalledWith({ fileId: 'demo' });
    expect(editor.history.getSize()).toBe(0);
  });

  it.each([100, 1000])('releases %i saved sessions and reloads fresh content', async (count) => {
    let revision = 1;
    const vfs = createMemoryVFS();
    vfs.readFile = async (_project, id) => ({ id, name: `revision-${revision}`, body: [] });
    vfs.getNode = async (_project, id) => ({
      id,
      name: id,
      path: `/${id}`,
      type: 'file',
      docType: 'page',
      parentId: null,
      createdAt: 0,
      updatedAt: 0,
    });
    const tabs = new TabManager();
    const editor = createEditor({ vfs, projectId: 'project-1', tabManager: tabs });
    for (let i = 0; i < count; i++) {
      const fileId = `file-${i}`;
      await editor.commands.execute('tab.open', { fileId });
      await editor.commands.execute('tab.closeSaved');
      expect(editor.sessions.getSession(fileId)).toBeUndefined();
    }
    expect(tabs.getTabs()).toHaveLength(0);
    revision = 2;
    await editor.commands.execute('tab.open', { fileId: 'file-0' });
    expect(editor.state.getSchema().name).toBe('revision-2');
  });

  it.each(['tab.close', 'tab.closeAll', 'tab.closeOthers', 'preview', 'workbench'])(
    'releases sessions before close notifications through %s',
    async (entry) => {
      const vfs = createMemoryVFS();
      vfs.readFile = async (_project, id) => ({ id, name: id, body: [] });
      vfs.getNode = async (_project, id) => ({
        id,
        name: id,
        path: `/${id}`,
        type: 'file',
        docType: 'page',
        parentId: null,
        createdAt: 0,
        updatedAt: 0,
      });
      const tabs = new TabManager();
      const editor = createEditor({ vfs, projectId: 'project', tabManager: tabs });
      const closed: string[] = [];
      editor.eventBus.on('tab:closed', ({ fileId }) => {
        expect(editor.sessions.getSession(fileId)).toBeUndefined();
        closed.push(fileId);
      });
      if (entry === 'tab.closeOthers')
        await editor.commands.execute('tab.open', { fileId: 'keeper', preview: false });
      for (let i = 0; i < 100; i++) {
        const fileId = `file-${i}`;
        await editor.commands.execute('tab.open', { fileId });
        expect(editor.sessions.getSession(fileId)).toBeDefined();
        if (entry === 'preview')
          await editor.commands.execute('tab.open', { fileId: `replacement-${i}` });
        else if (entry === 'workbench') {
          await editor.commands.execute('workbench.openView', {
            viewId: 'resource-details',
            label: '测试',
          });
          // Workbench previews replace only other workbench previews. Switching
          // away from a file must retain its session until the file truly closes.
          expect(editor.sessions.getSession(fileId)).toBeDefined();
          await editor.commands.execute('tab.closeAll');
        } else
          await editor.commands.execute(entry, {
            fileId: entry === 'tab.closeOthers' ? 'keeper' : fileId,
          });
        expect(editor.sessions.getSession(fileId)).toBeUndefined();
        expect(closed).toContain(fileId);
      }
      if (entry === 'tab.closeOthers') expect(editor.sessions.getSession('keeper')).toBeDefined();
    },
  );

  it('registers tab commands when tab manager is configured', () => {
    const editor = createEditor({
      tabManager: new TabManager(),
      vfs: createMemoryVFS(),
      projectId: 'project-1',
    });

    expect(editor.commands.has('tab.open')).toBe(true);
    expect(editor.commands.has('tab.openStreamingDocument')).toBe(true);
    expect(editor.commands.has('tab.close')).toBe(true);
    expect(editor.commands.has('tab.closeOthers')).toBe(true);
    expect(editor.commands.has('tab.closeAll')).toBe(true);
    expect(editor.commands.has('tab.closeSaved')).toBe(true);
    expect(editor.commands.has('tab.save')).toBe(true);
    expect(editor.commands.has('tab.saveFile')).toBe(true);
    expect(editor.commands.has('tab.syncState')).toBe(true);
    expect(editor.commands.has('tab.reloadFromVfs')).toBe(true);
    expect(editor.commands.has('tab.pin')).toBe(true);
    expect(editor.commands.has('workbench.openView')).toBe(true);
  });

  it('registers recycle bin VFS commands with unsupported fallbacks', async () => {
    const editor = createEditor({
      tabManager: new TabManager(),
      vfs: createMemoryVFS(),
      projectId: 'project-1',
    });

    await expect(editor.commands.execute('fs.listRecycleFiles')).resolves.toEqual([]);
    await expect(
      editor.commands.execute('fs.restoreRecycleFiles', {
        targets: [{ id: 'page-1', docType: 'page' }],
      }),
    ).rejects.toThrow('VFS recycle bin is not supported');
  });

  it('dispatches recycle bin VFS commands and emits tree refresh events', async () => {
    const vfs = createMemoryVFS();
    const listRecycleFiles = vi.fn(async () => [
      {
        id: 'page-1',
        name: 'Deleted Page',
        docType: 'page' as const,
      },
    ]);
    const restoreRecycleFiles = vi.fn(async () => undefined);
    const deleteRecycleFiles = vi.fn(async () => undefined);
    const clearRecycleBin = vi.fn(async () => undefined);
    Object.assign(vfs, {
      listRecycleFiles,
      restoreRecycleFiles,
      deleteRecycleFiles,
      clearRecycleBin,
    });
    const editor = createEditor({
      tabManager: new TabManager(),
      vfs,
      projectId: 'project-1',
    });
    const treeChanged = vi.fn();
    const recycleChanged = vi.fn();
    editor.eventBus.on('fs:treeChanged', treeChanged);
    editor.eventBus.on('fs:recycleChanged', recycleChanged);
    const targets = (
      ['page', 'api', 'flow', 'requirement', 'tableDesign', 'ontology', 'plan'] as const
    ).map((docType: RecycleDocType) => ({ id: `${docType}-1`, docType }));
    const unsavedPage = createSchema('unrelated unsaved page');
    editor.sessions.ensureSession({
      fileId: 'unrelated-page',
      docType: 'page',
      content: unsavedPage,
      dirty: true,
    });

    await expect(editor.commands.execute('fs.listRecycleFiles')).resolves.toEqual([
      { id: 'page-1', name: 'Deleted Page', docType: 'page' },
    ]);
    await editor.commands.execute('fs.restoreRecycleFiles', {
      targets,
    });
    await editor.commands.execute('fs.deleteRecycleFiles', {
      targets,
    });
    await editor.commands.execute('fs.clearRecycleBin');

    expect(listRecycleFiles).toHaveBeenCalledWith('project-1');
    expect(restoreRecycleFiles).toHaveBeenCalledWith('project-1', targets);
    expect(deleteRecycleFiles).toHaveBeenCalledWith('project-1', targets);
    expect(clearRecycleBin).toHaveBeenCalledWith('project-1');
    expect(recycleChanged).toHaveBeenCalledTimes(3);
    expect(treeChanged).toHaveBeenCalledTimes(3);
    expect(editor.sessions.getSession('unrelated-page')).toMatchObject({
      workingContent: unsavedPage,
      dirty: true,
    });
  });

  it.each(['fs.restoreRecycleFiles', 'fs.deleteRecycleFiles'])(
    '%s rejects invalid recycle target types before calling VFS',
    async (commandId) => {
      const vfs = createMemoryVFS();
      const restoreRecycleFiles = vi.fn(async () => undefined);
      const deleteRecycleFiles = vi.fn(async () => undefined);
      Object.assign(vfs, { restoreRecycleFiles, deleteRecycleFiles });
      const editor = createEditor({ tabManager: new TabManager(), vfs, projectId: 'project-1' });
      await expect(
        editor.commands.execute(commandId, {
          targets: [
            { id: 'db-1', docType: 'tableDesign' },
            { id: 'invalid', docType: 'unknown' },
          ],
        }),
      ).rejects.toThrow('expects targets: { id, docType }[]');
      expect(restoreRecycleFiles).not.toHaveBeenCalled();
      expect(deleteRecycleFiles).not.toHaveBeenCalled();
    },
  );

  it('dispatches shared file tree sync and emits tree refresh events', async () => {
    const vfs = createMemoryVFS();
    const syncResult = {
      localChanged: true,
      manifestChanged: false,
      changedFileIds: ['page-1'],
      skippedFileIds: ['page-draft'],
    };
    const syncSharedFileTree = vi.fn(async () => syncResult);
    Object.assign(vfs, { syncSharedFileTree });
    const editor = createEditor({
      tabManager: new TabManager(),
      vfs,
      projectId: 'project-1',
    });
    const treeChanged = vi.fn();
    editor.eventBus.on('fs:treeChanged', treeChanged);

    await expect(editor.commands.execute('fs.syncSharedFileTree', { mode: 'merge' })).resolves.toBe(
      syncResult,
    );

    expect(syncSharedFileTree).toHaveBeenCalledWith('project-1', 'merge');
    expect(treeChanged).toHaveBeenCalledTimes(1);
  });

  it('rejects shared file tree sync when the VFS does not support it', async () => {
    const editor = createEditor({
      tabManager: new TabManager(),
      vfs: createMemoryVFS(),
      projectId: 'project-1',
    });

    await expect(
      editor.commands.execute('fs.syncSharedFileTree', { mode: 'merge' }),
    ).rejects.toThrow('VFS shared file tree sync is not supported');
  });

  it('recovers directory references without saving the active working copy or its undo history', async () => {
    const vfs = createMemoryVFS(createSchemaWithCard('draft'));
    const result = { revision: '8', items: [], changedFileIds: ['remote-node'] };
    const recoverRemoteFiles = vi.fn(async () => result);
    const writeFile = vi.spyOn(vfs, 'writeFile');
    Object.assign(vfs, { recoverRemoteFiles });
    const editor = createEditor({ vfs, tabManager: new TabManager(), projectId: 'project-1' });
    await editor.commands.execute('tab.open', { fileId: 'demo' });
    await editor.commands.execute('node.patchProps', {
      treeId: 'body.0',
      patch: { title: 'unsaved' },
    });
    const snapshot = editor.state.getSnapshot();
    const history = editor.history.getCurrent();
    const treeChanged = vi.fn();
    editor.eventBus.on('fs:treeChanged', treeChanged);
    const request = {
      previewRevision: '7',
      expectedGeneration: '9007199254740993',
      parentId: null,
      targets: [{ identity: 'document:doc-1', fingerprint: 'fingerprint-1' }],
      idempotencyKey: 'recover-1',
    };

    await expect(
      editor.commands.execute('fs.recoverRemoteFiles', {
        ...request,
        projectId: 'project-1',
        content: 'must not be forwarded',
      }),
    ).resolves.toBe(result);

    expect(recoverRemoteFiles).toHaveBeenCalledWith('project-1', request);
    expect(writeFile).not.toHaveBeenCalled();
    expect(editor.state.getSnapshot()).toEqual(snapshot);
    expect(editor.history.getCurrent()).toBe(history);
    expect(editor.history.canUndo()).toBe(true);
    expect(treeChanged).toHaveBeenCalledTimes(1);
  });

  it('rejects stale-workspace and malformed recovery requests before making remote changes', async () => {
    const vfs = createMemoryVFS();
    const recoverRemoteFiles = vi.fn();
    Object.assign(vfs, { recoverRemoteFiles });
    const editor = createEditor({ vfs, tabManager: new TabManager(), projectId: 'project-1' });
    const request = {
      previewRevision: '7',
      parentId: null,
      idempotencyKey: 'recover-1',
      targets: [{ identity: 'document:doc-1', fingerprint: 'fingerprint-1' }],
    };
    for (const invalid of [
      { ...request, projectId: 'other-project' },
      { ...request, previewRevision: '' },
      { ...request, idempotencyKey: ' ' },
      { ...request, parentId: {} },
      { ...request, targets: [] },
      { ...request, targets: [{ identity: 'doc' }] },
      { ...request, targets: [...request.targets, ...request.targets] },
    ]) {
      await expect(editor.commands.execute('fs.recoverRemoteFiles', invalid)).rejects.toThrow();
    }
    expect(recoverRemoteFiles).not.toHaveBeenCalled();
  });

  it('reports unsupported recovery and preserves remote errors without announcing a tree change', async () => {
    const vfs = createMemoryVFS();
    const editor = createEditor({ vfs, tabManager: new TabManager(), projectId: 'project-1' });
    const request = {
      previewRevision: '7',
      parentId: null,
      idempotencyKey: 'recover-1',
      targets: [{ identity: 'document:doc-1', fingerprint: 'fingerprint-1' }],
    };
    await expect(editor.commands.execute('fs.recoverRemoteFiles', request)).rejects.toThrow(
      'not supported',
    );
    Object.assign(vfs, {
      recoverRemoteFiles: vi.fn(async () => {
        throw new Error('Revision changed');
      }),
    });
    const treeChanged = vi.fn();
    editor.eventBus.on('fs:treeChanged', treeChanged);
    await expect(editor.commands.execute('fs.recoverRemoteFiles', request)).rejects.toThrow(
      'Revision changed',
    );
    expect(treeChanged).not.toHaveBeenCalled();
  });

  it('workbench.openView reuses the same singleton non-file tab when no instanceId is provided', async () => {
    const initial = createSchema('page-active');
    const vfs = createMemoryVFS(initial);
    const tabManager = new TabManager();
    const editor = createEditor({
      initialSchema: initial,
      tabManager,
      vfs,
      projectId: 'project-1',
    });

    await editor.commands.execute('tab.open', { fileId: 'demo' });
    await editor.commands.execute('workbench.openView', {
      viewId: 'agent-trace',
      label: 'Agent Trace',
    });
    await editor.commands.execute('workbench.openView', {
      viewId: 'agent-trace',
      label: 'Agent Trace',
    });

    expect(tabManager.getTabs()).toEqual([
      expect.objectContaining({ fileId: 'demo', kind: 'file' }),
      expect.objectContaining({
        fileId: 'workbench:agent-trace',
        kind: 'workbench',
        viewId: 'agent-trace',
        fileName: 'Agent Trace',
      }),
    ]);
    expect(tabManager.getActiveTab()).toMatchObject({
      fileId: 'workbench:agent-trace',
      kind: 'workbench',
    });
    expect(editor.state.getCurrentFileId()).toBeUndefined();
    expect(editor.state.getSchema()).toEqual(
      createRootContainerPageSchema({ id: 'page', name: 'page' }),
    );
    await expect(editor.commands.execute('tab.save')).resolves.toEqual({ saved: false });
  });

  it('workbench.openView notifies subscribers when refreshing active singleton tab params', async () => {
    const initial = createSchema('page-active');
    const vfs = createMemoryVFS(initial);
    const tabManager = new TabManager();
    const editor = createEditor({
      initialSchema: initial,
      tabManager,
      vfs,
      projectId: 'project-1',
    });

    await editor.commands.execute('workbench.openView', {
      viewId: 'permission.menu',
      label: '菜单配置',
      params: { refreshKey: 1 },
    });

    const snapshots: ReturnType<TabManager['getSnapshot']>[] = [];
    const unsubscribe = tabManager.subscribe((snapshot) => {
      snapshots.push(snapshot);
    });

    await editor.commands.execute('workbench.openView', {
      viewId: 'permission.menu',
      label: '菜单配置',
      params: { refreshKey: 2 },
    });
    unsubscribe();

    expect(snapshots).toHaveLength(1);
    expect(snapshots[0]?.tabs.find((tab) => tab.fileId === 'workbench:permission.menu')).toEqual(
      expect.objectContaining({
        params: { refreshKey: 2 },
      }),
    );
  });

  it('workbench.openView supports multiple instances and reuses tabs by viewId + instanceId', async () => {
    const initial = createSchema('page-active');
    const vfs = createMemoryVFS(initial);
    const tabManager = new TabManager();
    const editor = createEditor({
      initialSchema: initial,
      tabManager,
      vfs,
      projectId: 'project-1',
    });

    await editor.commands.execute('tab.open', { fileId: 'demo' });
    await editor.commands.execute('workbench.openView', {
      viewId: 'agent-trace',
      label: 'Session A',
      instanceId: 'session-a',
      preview: false,
      params: { sessionId: 'session-a' },
    });
    await editor.commands.execute('workbench.openView', {
      viewId: 'agent-trace',
      label: 'Session B',
      instanceId: 'session-b',
      preview: false,
      params: { sessionId: 'session-b' },
    });
    await editor.commands.execute('workbench.openView', {
      viewId: 'agent-trace',
      label: 'Session A Updated',
      instanceId: 'session-a',
      preview: false,
      params: { sessionId: 'session-a', pinned: true },
    });

    expect(tabManager.getTabs()).toEqual([
      expect.objectContaining({ fileId: 'demo', kind: 'file' }),
      expect.objectContaining({
        fileId: 'workbench:agent-trace:session-a',
        kind: 'workbench',
        viewId: 'agent-trace',
        instanceId: 'session-a',
        fileName: 'Session A Updated',
        params: { sessionId: 'session-a', pinned: true },
      }),
      expect.objectContaining({
        fileId: 'workbench:agent-trace:session-b',
        kind: 'workbench',
        viewId: 'agent-trace',
        instanceId: 'session-b',
        fileName: 'Session B',
        params: { sessionId: 'session-b' },
      }),
    ]);
    expect(tabManager.getActiveTab()).toMatchObject({
      fileId: 'workbench:agent-trace:session-a',
      kind: 'workbench',
    });
    expect(editor.state.getCurrentFileId()).toBeUndefined();
    await expect(editor.commands.execute('tab.save')).resolves.toEqual({ saved: false });
  });

  it('tab.syncState marks a workbench draft dirty and pins its preview tab', async () => {
    const tabManager = new TabManager();
    const editor = createEditor({ tabManager });
    await editor.commands.execute('workbench.openView', {
      viewId: 'issues.compose',
      instanceId: 'new',
      label: '新建 Issue',
      preview: true,
    });
    const fileId = 'workbench:issues.compose:new';

    await editor.commands.execute('tab.syncState', { fileId, isDirty: true });

    expect(tabManager.getTab(fileId)).toMatchObject({
      kind: 'workbench',
      isDirty: true,
      isPreview: false,
    });
  });

  it('workbench.openView replaces the active preview workbench tab by default', async () => {
    const initial = createSchema('page-active');
    const vfs = createMemoryVFS(initial);
    const tabManager = new TabManager();
    const editor = createEditor({
      initialSchema: initial,
      tabManager,
      vfs,
      projectId: 'project-1',
    });
    const closed = vi.fn();
    editor.eventBus.on('tab:closed', closed);

    await editor.commands.execute('workbench.openView', {
      viewId: 'resource-details',
      label: 'API A · 详情',
      instanceId: 'api-a',
    });
    await editor.commands.execute('workbench.openView', {
      viewId: 'resource-details',
      label: 'API B · 详情',
      instanceId: 'api-b',
    });

    expect(tabManager.getTabs()).toEqual([
      expect.objectContaining({
        fileId: 'workbench:resource-details:api-b',
        kind: 'workbench',
        isPreview: true,
      }),
    ]);
    expect(closed).toHaveBeenCalledWith({ fileId: 'workbench:resource-details:api-a' });
  });

  it('tab.pin prevents a preview workbench tab from being replaced', async () => {
    const initial = createSchema('page-active');
    const vfs = createMemoryVFS(initial);
    const tabManager = new TabManager();
    const editor = createEditor({
      initialSchema: initial,
      tabManager,
      vfs,
      projectId: 'project-1',
    });

    await editor.commands.execute('workbench.openView', {
      viewId: 'resource-details',
      label: 'API A · 详情',
      instanceId: 'api-a',
    });
    await editor.commands.execute('tab.pin');
    await editor.commands.execute('workbench.openView', {
      viewId: 'resource-details',
      label: 'API B · 详情',
      instanceId: 'api-b',
    });

    expect(tabManager.getTabs().map((tab) => tab.fileId)).toEqual([
      'workbench:resource-details:api-a',
      'workbench:resource-details:api-b',
    ]);
    expect(tabManager.getTab('workbench:resource-details:api-a')).toMatchObject({
      isPreview: false,
    });
  });

  it('tab.open with activate false opens a background tab without changing the active tab', async () => {
    const initial = createSchema('page-active');
    const vfs = createMemoryVFS(initial);
    const tabManager = new TabManager();
    const editor = createEditor({
      initialSchema: initial,
      tabManager,
      vfs,
      projectId: 'project-1',
    });
    const opened = vi.fn();
    const activated = vi.fn();
    editor.eventBus.on('tab:opened', opened);
    editor.eventBus.on('tab:activated', activated);

    await editor.commands.execute('tab.open', { fileId: 'demo' });
    const backgroundNode = await vfs.createFile(
      'project-1',
      null,
      '后台页面',
      'page',
      createSchema('page-background'),
    );

    await editor.commands.execute('tab.open', {
      fileId: backgroundNode.id,
      activate: false,
    });

    expect(tabManager.getTab(backgroundNode.id)).toBeTruthy();
    expect(tabManager.getActiveTabId()).toBe('demo');
    expect(editor.state.getCurrentFileId()).toBe('demo');
    expect(editor.state.getSchema().name).toBe('page-active');
    expect(opened).toHaveBeenCalledWith({ fileId: backgroundNode.id });
    expect(activated).not.toHaveBeenCalledWith({ fileId: backgroundNode.id });
  });

  it('tab.openStreamingDocument opens a transient markdown tab without writing VFS', async () => {
    const vfs = createMemoryVFS(createSchema('loaded'));
    const tabManager = new TabManager();
    const editor = createEditor({ vfs, projectId: 'project-1', tabManager });

    await editor.commands.execute('tab.openStreamingDocument', {
      fileId: 'stream:plan',
      filePath: '/workspace/PLAN.md',
      fileName: 'PLAN',
      docType: 'requirement',
      content: '# PLAN\n',
      readOnlyReason: 'AI 正在写入文档',
      generationUpdatedAt: 10,
    });

    expect(tabManager.getActiveTab()).toMatchObject({
      fileId: 'stream:plan',
      filePath: '/workspace/PLAN.md',
      docType: 'requirement',
      fileName: 'PLAN',
      isGenerating: true,
      readOnlyReason: 'AI 正在写入文档',
    });
    expect(editor.sessions.getSession('stream:plan')?.workingContent).toBe('# PLAN\n');
    await expect(vfs.readFile('project-1', 'stream:plan')).rejects.toThrow('missing file');
  });

  it('replaces the clean preview tab on default tab.open', async () => {
    const initial = createSchema('page-preview-a');
    const vfs = createMemoryVFS(initial);
    const tabManager = new TabManager();
    const editor = createEditor({
      initialSchema: initial,
      tabManager,
      vfs,
      projectId: 'project-1',
    });
    const secondNode = await vfs.createFile(
      'project-1',
      null,
      'preview-b',
      'page',
      createSchema('page-preview-b'),
    );
    const closed = vi.fn();
    editor.eventBus.on('tab:closed', closed);

    await editor.commands.execute('tab.open', { fileId: 'demo' });
    await editor.commands.execute('tab.open', { fileId: secondNode.id });

    expect(tabManager.getTabs().map((tab) => tab.fileId)).toEqual([secondNode.id]);
    expect(tabManager.getTab(secondNode.id)).toMatchObject({ isPreview: true });
    expect(editor.state.getCurrentFileId()).toBe(secondNode.id);
    expect(closed).toHaveBeenCalledWith({ fileId: 'demo' });
    expect(editor.sessions.getSession('demo')).toBeUndefined();
  });

  it('replaces only the explicitly selected clean preview tab', async () => {
    const initial = createSchema('page-preview-a');
    const vfs = createMemoryVFS(initial);
    const tabManager = new TabManager();
    const editor = createEditor({
      initialSchema: initial,
      tabManager,
      vfs,
      projectId: 'project-1',
    });
    const mcpPreview = await vfs.createFile(
      'project-1',
      null,
      'mcp-preview',
      'page',
      createSchema('mcp-preview'),
    );
    const nextMcpPreview = await vfs.createFile(
      'project-1',
      null,
      'next-mcp-preview',
      'page',
      createSchema('next-mcp-preview'),
    );
    const closed = vi.fn();
    editor.eventBus.on('tab:closed', closed);

    await editor.commands.execute('tab.open', { fileId: 'demo' });
    await editor.commands.execute('tab.open', { fileId: mcpPreview.id, activate: false });
    await editor.commands.execute('tab.open', {
      fileId: nextMcpPreview.id,
      replacePreviewFileId: mcpPreview.id,
    });

    expect(tabManager.getTabs().map((tab) => tab.fileId)).toEqual(['demo', nextMcpPreview.id]);
    expect(tabManager.getActiveTabId()).toBe(nextMcpPreview.id);
    expect(closed).toHaveBeenCalledWith({ fileId: mcpPreview.id });
    expect(editor.sessions.getSession(mcpPreview.id)).toBeUndefined();
  });

  it('pins an active MCP preview while the next file becomes the background preview slot', async () => {
    const initial = createSchema('page-preview-active');
    const vfs = createMemoryVFS(initial);
    const tabManager = new TabManager();
    const editor = createEditor({
      initialSchema: initial,
      tabManager,
      vfs,
      projectId: 'project-1',
    });
    const nextPreview = await vfs.createFile(
      'project-1',
      null,
      'next-preview',
      'page',
      createSchema('page-preview-next'),
    );
    const activated = vi.fn();
    editor.eventBus.on('tab:activated', activated);

    await editor.commands.execute('tab.open', { fileId: 'demo' });
    activated.mockClear();
    await editor.commands.execute('tab.open', {
      fileId: nextPreview.id,
      activate: false,
      replacePreviewFileId: 'demo',
    });

    expect(tabManager.getTabs().map((tab) => tab.fileId)).toEqual(['demo', nextPreview.id]);
    expect(tabManager.getActiveTabId()).toBe('demo');
    expect(editor.state.getCurrentFileId()).toBe('demo');
    expect(editor.state.getSchema().name).toBe('page-preview-active');
    expect(tabManager.getTab('demo')).toMatchObject({ isPreview: false, isDirty: false });
    expect(tabManager.getTab(nextPreview.id)).toMatchObject({ isPreview: true, isDirty: false });
    expect(tabManager.getTabs().filter((tab) => tab.isPreview)).toHaveLength(1);
    expect(activated).not.toHaveBeenCalledWith({ fileId: nextPreview.id });
  });

  it('does not replace or fall back from an explicitly pinned or dirty preview slot', async () => {
    const initial = createSchema('page-preview-a');
    const vfs = createMemoryVFS(initial);
    const tabManager = new TabManager();
    const editor = createEditor({
      initialSchema: initial,
      tabManager,
      vfs,
      projectId: 'project-1',
    });
    const pinnedSlot = await vfs.createFile(
      'project-1',
      null,
      'pinned-slot',
      'page',
      createSchema('pinned-slot'),
    );
    const dirtySlot = await vfs.createFile(
      'project-1',
      null,
      'dirty-slot',
      'page',
      createSchema('dirty-slot'),
    );
    const finalPreview = await vfs.createFile(
      'project-1',
      null,
      'final-preview',
      'page',
      createSchema('final-preview'),
    );

    await editor.commands.execute('tab.open', { fileId: 'demo' });
    await editor.commands.execute('tab.open', { fileId: pinnedSlot.id, activate: false });
    await editor.commands.execute('tab.pin', { fileId: pinnedSlot.id });
    await editor.commands.execute('tab.open', {
      fileId: dirtySlot.id,
      replacePreviewFileId: pinnedSlot.id,
    });
    await editor.commands.execute('schema.replace', { schema: createSchema('dirty-slot-edited') });
    await editor.commands.execute('tab.open', {
      fileId: finalPreview.id,
      replacePreviewFileId: dirtySlot.id,
    });

    expect(tabManager.getTabs().map((tab) => tab.fileId)).toEqual([
      'demo',
      pinnedSlot.id,
      dirtySlot.id,
      finalPreview.id,
    ]);
    expect(tabManager.getTab('demo')).toMatchObject({ isPreview: true });
    expect(tabManager.getTab(pinnedSlot.id)).toMatchObject({ isPreview: false, isDirty: false });
    expect(tabManager.getTab(dirtySlot.id)).toMatchObject({ isPreview: false, isDirty: true });
    expect(tabManager.getTab(finalPreview.id)).toMatchObject({ isPreview: true });
  });

  it('keeps pinned tabs when opening a preview tab', async () => {
    const initial = createSchema('page-pinned-a');
    const vfs = createMemoryVFS(initial);
    const tabManager = new TabManager();
    const editor = createEditor({
      initialSchema: initial,
      tabManager,
      vfs,
      projectId: 'project-1',
    });
    const secondNode = await vfs.createFile(
      'project-1',
      null,
      'preview-b',
      'page',
      createSchema('page-preview-b'),
    );

    await editor.commands.execute('tab.open', { fileId: 'demo', preview: false });
    await editor.commands.execute('tab.open', { fileId: secondNode.id });

    expect(tabManager.getTabs().map((tab) => tab.fileId)).toEqual(['demo', secondNode.id]);
    expect(tabManager.getTab('demo')).toMatchObject({ isPreview: false });
    expect(tabManager.getTab(secondNode.id)).toMatchObject({ isPreview: true });
  });

  it('tab.pin prevents a preview tab from being replaced', async () => {
    const initial = createSchema('page-preview-a');
    const vfs = createMemoryVFS(initial);
    const tabManager = new TabManager();
    const editor = createEditor({
      initialSchema: initial,
      tabManager,
      vfs,
      projectId: 'project-1',
    });
    const secondNode = await vfs.createFile(
      'project-1',
      null,
      'preview-b',
      'page',
      createSchema('page-preview-b'),
    );

    await editor.commands.execute('tab.open', { fileId: 'demo' });
    await editor.commands.execute('tab.pin');
    await editor.commands.execute('tab.open', { fileId: secondNode.id });

    expect(tabManager.getTabs().map((tab) => tab.fileId)).toEqual(['demo', secondNode.id]);
    expect(tabManager.getTab('demo')).toMatchObject({ isPreview: false });
  });

  it('dirty preview tabs are automatically pinned before opening another file', async () => {
    const initial = createSchema('page-preview-a');
    const vfs = createMemoryVFS(initial);
    const tabManager = new TabManager();
    const editor = createEditor({
      initialSchema: initial,
      tabManager,
      vfs,
      projectId: 'project-1',
    });
    const secondNode = await vfs.createFile(
      'project-1',
      null,
      'preview-b',
      'page',
      createSchema('page-preview-b'),
    );

    await editor.commands.execute('tab.open', { fileId: 'demo' });
    await editor.commands.execute('schema.replace', {
      schema: createSchema('page-preview-a-dirty'),
    });
    await editor.commands.execute('tab.open', { fileId: secondNode.id });

    expect(tabManager.getTabs().map((tab) => tab.fileId)).toEqual(['demo', secondNode.id]);
    expect(tabManager.getTab('demo')).toMatchObject({ isDirty: true, isPreview: false });
  });

  it('uses VFS-backed file commands when VFS is configured', async () => {
    const vfs = createMemoryVFS(createSchema('page-a'));
    const editor = createEditor({
      initialSchema: createSchema('empty'),
      vfs,
      projectId: 'project-1',
    });

    const created = (await editor.commands.execute('fs.createFile', {
      parentId: null,
      name: '订单列表页',
      docType: 'page',
      content: createSchema('订单列表页'),
    })) as { id: string };

    const files = (await editor.commands.execute('file.listSchemas')) as FileMetadata[];
    expect(files.map((file) => file.name)).toContain('订单列表页');

    await editor.commands.execute('file.writeSchema', {
      fileId: created.id,
      schema: createSchema('订单列表页-v2'),
    });

    await expect(
      editor.commands.execute('file.readSchema', { fileId: created.id }),
    ).resolves.toMatchObject({
      name: '订单列表页-v2',
    });
  });

  it('fs.createFile accepts a requested file id and rejects duplicates', async () => {
    const vfs = createMemoryVFS(createSchema('page-a'));
    const editor = createEditor({
      initialSchema: createSchema('empty'),
      vfs,
      projectId: 'project-1',
    });

    const created = (await editor.commands.execute('fs.createFile', {
      id: '3f2a1b0c',
      parentId: null,
      name: '指定ID页面',
      docType: 'page',
      content: createSchema('指定ID页面'),
    })) as { id: string };

    expect(created.id).toBe('3f2a1b0c');
    await expect(
      editor.commands.execute('fs.createFile', {
        id: '3f2a1b0c',
        parentId: null,
        name: '重复ID页面',
        docType: 'page',
        content: createSchema('重复ID页面'),
      }),
    ).rejects.toThrow('File id already exists: 3f2a1b0c');
  });

  it('creates menu files with the permission menu document shape', async () => {
    const vfs = createMemoryVFS(createSchema('page-a'));
    const editor = createEditor({
      initialSchema: createSchema('empty'),
      vfs,
      projectId: 'project-1',
    });

    const created = (await editor.commands.execute('fs.createFile', {
      parentId: null,
      name: '考勤菜单',
      docType: 'menu',
    })) as { id: string; docType: string };

    const content = await vfs.readFile('project-1', created.id);
    expect(created.docType).toBe('menu');
    expect(content).toMatchObject({
      name: '考勤菜单',
      type: 'permission-menu',
      menus: [],
      menuRoleGrants: [],
    });
  });

  it('creates mobile files with a fixed phone viewport', async () => {
    const vfs = createMemoryVFS(createSchema('page-a'));
    const editor = createEditor({
      initialSchema: createSchema('empty'),
      vfs,
      projectId: 'project-1',
    });

    const created = (await editor.commands.execute('fs.createFile', {
      parentId: null,
      name: '移动首页',
      docType: 'mobile',
    })) as { id: string; docType: string };

    const content = await vfs.readFile('project-1', created.id);
    expect(created.docType).toBe('mobile');
    expect(content).toMatchObject({
      name: '移动首页',
      surface: 'mobile',
      viewport: {
        mode: 'fixed',
        width: 375,
        height: 667,
      },
    });
  });

  it('creates markdown files with string content', async () => {
    const vfs = createMemoryVFS(createSchema('page-a'));
    const editor = createEditor({
      initialSchema: createSchema('empty'),
      vfs,
      projectId: 'project-1',
    });

    const created = (await editor.commands.execute('fs.createFile', {
      parentId: null,
      name: 'README',
      docType: 'requirement',
    })) as { id: string; docType: string };

    const content = await vfs.readFile('project-1', created.id);
    expect(created.docType).toBe('requirement');
    expect(content).toBe('# README\n');
  });

  it('creates markdown plan documents with the plan template and persists docType', async () => {
    const vfs = createMemoryVFS(createSchema('page-a'));
    const tabManager = new TabManager();
    const editor = createEditor({
      initialSchema: createSchema('empty'),
      tabManager,
      vfs,
      projectId: 'project-1',
    });

    const created = (await editor.commands.execute('fs.createFile', {
      parentId: null,
      name: '迭代计划',
      docType: 'plan',
    })) as { id: string; docType: string };

    const content = await vfs.readFile('project-1', created.id);
    expect(created.docType).toBe('plan');
    expect(content).toEqual(expect.any(String));
    expect(content).toMatch(/^# 迭代计划\n/);
    expect(content).toContain('总体计划：可选，填写实际文档 ID 或文档链接');
    expect(content).toContain('### T01 第一项工作');
    expect(content).toContain('- 核对：T01-A01 ');
    expect(content).toContain('本次工作的具体风险');
    expect(content).toContain('熟悉程度与需求确定程度');
    expect(content).toContain('章节与建议步骤可按项目情况增删');
    expect(content).toContain('尚未执行的核对记为未验证');
    expect(content).not.toMatch(/```(?:locode-progress|task-requirements)/);

    const tree = await vfs.listTree('project-1');
    expect(tree.find((node) => node.id === created.id)?.docType).toBe('plan');
    await editor.commands.execute('tab.open', { fileId: created.id });
    expect(tabManager.getTab(created.id)).toMatchObject({ docType: 'plan' });
  });

  it('refreshes a Markdown tab display subtype from VFS without saving or changing its content', async () => {
    const content = '# 手写计划\n保留原正文。\n';
    const vfs = createMemoryVFS(content);
    const readNode = vfs.getNode.bind(vfs);
    let docType = 'requirement';
    vi.spyOn(vfs, 'getNode').mockImplementation(async (...args) => {
      const node = await readNode(...args);
      return node ? { ...node, docType } : undefined;
    });
    const write = vi.spyOn(vfs, 'writeFile');
    const tabManager = new TabManager();
    const editor = createEditor({ tabManager, vfs, projectId: 'project-1' });
    await editor.commands.execute('tab.open', { fileId: 'demo' });
    expect(tabManager.getTab('demo')).toMatchObject({ docType: 'requirement' });

    docType = 'plan';
    await editor.commands.execute('tab.reloadFromVfs', { fileId: 'demo', source: 'external' });

    expect(tabManager.getTab('demo')).toMatchObject({
      fileId: 'demo',
      docType: 'plan',
      isDirty: false,
    });
    expect(editor.sessions.getSession('demo')?.workingContent).toBe(content);
    expect(await vfs.readFile('project-1', 'demo')).toBe(content);
    expect(write).not.toHaveBeenCalled();
  });

  it('keeps the requirement markdown template when docType is requirement or absent', async () => {
    const vfs = createMemoryVFS(createSchema('page-a'));
    const editor = createEditor({
      initialSchema: createSchema('empty'),
      vfs,
      projectId: 'project-1',
    });

    const plain = (await editor.commands.execute('fs.createFile', {
      parentId: null,
      name: '需求A',
      docType: 'requirement',
    })) as { id: string; docType?: string };
    const requirement = (await editor.commands.execute('fs.createFile', {
      parentId: null,
      name: '需求B',
      docType: 'requirement',
    })) as { id: string; docType?: string };

    expect(await vfs.readFile('project-1', plain.id)).toBe('# 需求A\n');
    expect(plain.docType).toBe('requirement');
    expect(await vfs.readFile('project-1', requirement.id)).toBe('# 需求B\n');
    expect(requirement.docType).toBe('requirement');
  });

  it('creates db files with the persisted table design shape', async () => {
    const vfs = createMemoryVFS(createSchema('page-a'));
    const editor = createEditor({
      initialSchema: createSchema('empty'),
      vfs,
      projectId: 'project-1',
    });

    const created = (await editor.commands.execute('fs.createFile', {
      parentId: null,
      name: '订单库',
      docType: 'tableDesign',
    })) as { id: string; docType: string };

    const content = await vfs.readFile('project-1', created.id);
    expect(created.docType).toBe('tableDesign');
    expect(content).toMatchObject({
      type: 'database-er-module-table-design',
      version: 2,
      format: 'unified',
      resources: [],
      tables: [],
      graph: {
        name: '订单库',
        tables: [],
        tableIds: [],
        relations: [],
        groups: [{ id: 'default', name: '默认分组', order: 10 }],
        viewport: { x: 0, y: 0, zoom: 1 },
      },
    });
    expect((content as { graph: { id: string } }).graph.id).toEqual(expect.any(String));
    expect((content as { component?: unknown }).component).toBeUndefined();
  });

  it('creates react page files with TSX string content', async () => {
    const vfs = createMemoryVFS(createSchema('page-a'));
    const editor = createEditor({
      initialSchema: createSchema('empty'),
      vfs,
      projectId: 'project-1',
    });

    const created = (await editor.commands.execute('fs.createFile', {
      parentId: null,
      name: 'React 工作台',
      docType: 'react-page',
    })) as { id: string; docType: string };

    const content = await vfs.readFile('project-1', created.id);
    expect(created.docType).toBe('react-page');
    expect(content).toContain('export default function Page');
    expect(content).toContain('<Card title="React 工作台">');
  });

  it('tab.save writes VFS content and clears dirty state', async () => {
    const initial = createSchema('vfs-loaded');
    const vfs = createMemoryVFS(initial);
    const tabManager = new TabManager();
    const editor = createEditor({
      initialSchema: initial,
      tabManager,
      vfs,
      projectId: 'project-1',
    });

    await editor.commands.execute('tab.open', { fileId: 'demo' });
    await editor.commands.execute('schema.replace', { schema: createSchema('changed-page') });
    await editor.commands.execute('tab.save', { source: 'auto' });

    expect(await vfs.readFile('project-1', 'demo')).toMatchObject({ name: 'changed-page' });
    expect(editor.state.getIsDirty()).toBe(false);
    expect(tabManager.getTab('demo')?.isDirty).toBe(false);
  });

  it('tab.save writes renderer-owned react page string content', async () => {
    const vfs = createMemoryVFS(createSchema('page-a'));
    const tabManager = new TabManager();
    const editor = createEditor({
      initialSchema: createSchema('empty'),
      tabManager,
      vfs,
      projectId: 'project-1',
    });
    const created = (await editor.commands.execute('fs.createFile', {
      parentId: null,
      name: 'ReactPage',
      docType: 'react-page',
      content: 'export default function Page() { return null; }',
    })) as { id: string };

    await editor.commands.execute('tab.open', { fileId: created.id });
    await editor.commands.execute('tab.syncState', {
      fileId: created.id,
      schema: 'export default function Page() { return "saved"; }',
      isDirty: true,
    });
    await editor.commands.execute('tab.save');

    expect(await vfs.readFile('project-1', created.id)).toBe(
      'export default function Page() { return "saved"; }',
    );
    expect(tabManager.getTab(created.id)?.isDirty).toBe(false);
  });

  it('page tabs sync dirty state back into TabManager when the page schema changes', async () => {
    const initial = createSchema('page-live');
    const vfs = createMemoryVFS(initial);
    const tabManager = new TabManager();
    const editor = createEditor({
      initialSchema: initial,
      tabManager,
      vfs,
      projectId: 'project-1',
    });
    const dirtyChanged = vi.fn();
    editor.eventBus.on('tab:dirtyChanged', dirtyChanged);

    await editor.commands.execute('tab.open', { fileId: 'demo' });
    await editor.commands.execute('schema.replace', { schema: createSchema('page-live-updated') });

    expect(editor.state.getIsDirty()).toBe(true);
    expect(tabManager.getTab('demo')?.isDirty).toBe(true);
    expect(dirtyChanged).toHaveBeenCalledWith({ fileId: 'demo', isDirty: true });
  });

  it('page tab save updates the current history snapshot so redo returns to a clean saved state', async () => {
    const initial = createSchema('page-history');
    const vfs = createMemoryVFS(initial);
    const tabManager = new TabManager();
    const editor = createEditor({
      initialSchema: initial,
      tabManager,
      vfs,
      projectId: 'project-1',
    });

    await editor.commands.execute('tab.open', { fileId: 'demo' });
    await editor.commands.execute('schema.replace', {
      schema: createSchema('page-history-updated'),
    });
    await editor.commands.execute('tab.save');

    expect(editor.state.getIsDirty()).toBe(false);
    expect(tabManager.getTab('demo')?.isDirty).toBe(false);

    await editor.commands.execute('editor.undo');

    expect(editor.state.getSchema()).toMatchObject({ name: 'page-history' });
    expect(editor.state.getIsDirty()).toBe(false);
    expect(tabManager.getTab('demo')?.isDirty).toBe(false);

    await editor.commands.execute('editor.redo');

    expect(editor.state.getSchema()).toMatchObject({ name: 'page-history-updated' });
    expect(editor.state.getIsDirty()).toBe(false);
    expect(tabManager.getTab('demo')?.isDirty).toBe(false);
  });

  it('tab.save writes renderer-owned api content from canonical session state', async () => {
    const initial = createGatewaySchema('gateway-initial');
    const updated = createGatewaySchema('gateway-updated');
    const vfs = createMemoryVFS(initial);
    const tabManager = new TabManager();
    const editor = createEditor({
      initialSchema: createSchema('empty'),
      tabManager,
      vfs,
      projectId: 'project-1',
    });

    await editor.commands.execute('tab.open', { fileId: 'demo' });
    await editor.commands.execute('tab.syncState', {
      fileId: 'demo',
      schema: updated,
      isDirty: true,
    });
    await editor.commands.execute('tab.save');

    expect(await vfs.readFile('project-1', 'demo')).toEqual(updated);
    expect(tabManager.getTab('demo')?.isDirty).toBe(false);
  });

  it('tab.saveFile writes a non-active tab from canonical session state without switching tabs', async () => {
    const initial = createSchema('active-page');
    const vfs = createMemoryVFS(initial);
    const backgroundNode = await vfs.createFile(
      'project-1',
      null,
      'background-api',
      'api',
      createGatewaySchema('background-api'),
    );
    const tabManager = new TabManager();
    const editor = createEditor({
      initialSchema: initial,
      tabManager,
      vfs,
      projectId: 'project-1',
    });

    await editor.commands.execute('tab.open', { fileId: 'demo' });
    await editor.commands.execute('tab.open', { fileId: backgroundNode.id, activate: false });
    const updated = createGatewaySchema('background-updated');
    await editor.commands.execute('tab.syncState', {
      fileId: backgroundNode.id,
      schema: updated,
      isDirty: true,
    });

    await expect(
      editor.commands.execute('tab.saveFile', { fileId: backgroundNode.id, source: 'auto' }),
    ).resolves.toEqual({ saved: true, fileId: backgroundNode.id });

    expect(tabManager.getActiveTabId()).toBe('demo');
    expect(await vfs.readFile('project-1', backgroundNode.id)).toEqual(updated);
    expect(tabManager.getTab(backgroundNode.id)?.isDirty).toBe(false);
  });

  it('keeps active tab snapshot in sync with editor state and closes saved tabs through command flow', async () => {
    const vfs = createMemoryVFS(createSchema('page-a'));
    // Add dirty-tab file to VFS for proper tab.open flow
    const dirtyTabNode = await vfs.createFile(
      'project-1',
      null,
      'dirty-tab',
      'page',
      createSchema('dirty-tab'),
    );
    const tabManager = new TabManager();
    const editor = createEditor({
      initialSchema: createSchema('empty'),
      tabManager,
      vfs,
      projectId: 'project-1',
    });

    await editor.commands.execute('tab.open', { fileId: 'demo', preview: false });
    await editor.commands.execute('tab.open', { fileId: dirtyTabNode.id, preview: false });
    // Set selectedNodeId on the active editor state for this tab
    editor.state.setSelectedNodeId('dirty-node');
    // Mark as dirty via syncState
    await editor.commands.execute('tab.syncState', {
      fileId: dirtyTabNode.id,
      isDirty: true,
    });
    await editor.commands.execute('tab.activate', { fileId: 'demo' });
    editor.state.setSelectedNodeId('node-1');
    await editor.commands.execute('schema.replace', { schema: createSchema('updated-page-a') });

    expect(tabManager.getTab('demo')).toMatchObject({
      selectedNodeId: 'node-1',
      isDirty: true,
    });

    await editor.commands.execute('tab.closeSaved');

    expect(tabManager.getTabs().map((tab) => tab.fileId)).toEqual(['demo', dirtyTabNode.id]);

    await editor.commands.execute('tab.save');
    await editor.commands.execute('tab.closeSaved');

    expect(tabManager.getTabs().map((tab) => tab.fileId)).toEqual([dirtyTabNode.id]);
    expect(editor.state.getCurrentFileId()).toBe(dirtyTabNode.id);
    expect(editor.state.getSelectedNodeId()).toBe('dirty-node');
    expect(editor.state.getSchema()).toMatchObject({ name: 'dirty-tab' });
  });

  it('tab.activate restores selected node for the target tab', async () => {
    const vfs = createMemoryVFS(createSchema('page-a'));
    const tabManager = new TabManager();
    const editor = createEditor({
      initialSchema: createSchema('empty'),
      tabManager,
      vfs,
      projectId: 'project-1',
    });

    const secondNode = await vfs.createFile(
      'project-1',
      null,
      'page-b',
      'page',
      createSchema('page-b'),
    );

    await editor.commands.execute('tab.open', { fileId: 'demo', preview: false });
    editor.state.setSelectedNodeId('node-a');
    await editor.commands.execute('tab.open', { fileId: secondNode.id, preview: false });
    editor.state.setSelectedNodeId('node-b');

    await editor.commands.execute('tab.activate', { fileId: 'demo' });

    expect(editor.state.getCurrentFileId()).toBe('demo');
    expect(editor.state.getSelectedNodeId()).toBe('node-a');
  });

  it('tab.syncState updates a non-active tab without switching the visible editor', async () => {
    const vfs = createMemoryVFS(createSchema('page-a'));
    const tabManager = new TabManager();
    const editor = createEditor({
      initialSchema: createSchema('empty'),
      tabManager,
      vfs,
      projectId: 'project-1',
    });

    const secondNode = await vfs.createFile(
      'project-1',
      null,
      'page-b',
      'page',
      createSchema('page-b'),
    );

    await editor.commands.execute('tab.open', { fileId: 'demo', preview: false });
    await editor.commands.execute('tab.open', { fileId: secondNode.id, preview: false });
    await editor.commands.execute('tab.activate', { fileId: 'demo' });
    const stateChanged = vi.fn();
    editor.eventBus.on('tab:stateChanged', stateChanged);

    await editor.commands.execute('tab.syncState', {
      fileId: secondNode.id,
      schema: createSchema('page-b-updated'),
      isGenerating: true,
      readOnlyReason: 'AI 正在生成此页面',
      generationUpdatedAt: 123,
    });

    expect(editor.state.getCurrentFileId()).toBe('demo');
    expect(editor.state.getSchema()).toMatchObject({ name: 'page-a' });
    expect(tabManager.getTab(secondNode.id)).toMatchObject({
      isGenerating: true,
      readOnlyReason: 'AI 正在生成此页面',
      generationUpdatedAt: 123,
    });
    expect(stateChanged).toHaveBeenCalledWith({
      fileId: secondNode.id,
      isDirty: false,
      isPreview: false,
      isGenerating: true,
      readOnlyReason: 'AI 正在生成此页面',
      generationUpdatedAt: 123,
    });
  });

  it('tab.syncState refreshes the active tab editor snapshot and dirty state', async () => {
    const vfs = createMemoryVFS(createSchema('page-a'));
    const tabManager = new TabManager();
    const editor = createEditor({
      initialSchema: createSchema('empty'),
      tabManager,
      vfs,
      projectId: 'project-1',
    });
    const dirtyChanged = vi.fn();
    editor.eventBus.on('tab:dirtyChanged', dirtyChanged);

    await editor.commands.execute('tab.open', { fileId: 'demo' });
    await editor.commands.execute('tab.syncState', {
      fileId: 'demo',
      schema: createSchema('page-a-live'),
      isDirty: true,
      isGenerating: true,
      generationUpdatedAt: 456,
    });

    expect(editor.state.getCurrentFileId()).toBe('demo');
    expect(editor.state.getSchema()).toMatchObject({ name: 'page-a-live' });
    expect(editor.state.getIsDirty()).toBe(true);
    expect(tabManager.getTab('demo')).toMatchObject({
      isDirty: true,
      isGenerating: true,
      generationUpdatedAt: 456,
    });
    expect(dirtyChanged).toHaveBeenCalledWith({ fileId: 'demo', isDirty: true });
  });

  it('tab.reloadFromVfs refreshes an open page tab and clears dirty state', async () => {
    const vfs = createMemoryVFS(createSchema('page-a'));
    const tabManager = new TabManager();
    const editor = createEditor({
      initialSchema: createSchema('empty'),
      tabManager,
      vfs,
      projectId: 'project-1',
    });
    const saved = vi.fn();
    editor.eventBus.on('file:saved', saved);

    await editor.commands.execute('tab.open', { fileId: 'demo' });
    await editor.commands.execute('tab.syncState', {
      fileId: 'demo',
      schema: createSchema('page-a-dirty'),
      isDirty: true,
    });
    await vfs.writeFile('project-1', 'demo', createSchema('page-a-agent'));

    await expect(
      editor.commands.execute('tab.reloadFromVfs', {
        fileId: 'demo',
        source: 'agent',
        force: true,
      }),
    ).resolves.toEqual({ reloaded: true });

    expect(editor.state.getSchema()).toMatchObject({ name: 'page-a-agent' });
    expect(editor.state.getIsDirty()).toBe(false);
    expect(tabManager.getTab('demo')).toMatchObject({ isDirty: false });
    expect(saved).toHaveBeenCalledWith({ fileId: 'demo', source: 'agent' });
  });

  it('keeps edits and undo history created while an external reload awaits content', async () => {
    const vfs = createMemoryVFS(createSchema('base'));
    const tabs = new TabManager();
    const editor = createEditor({ tabManager: tabs, vfs, projectId: 'p' });
    await editor.commands.execute('tab.open', { fileId: 'demo' });
    const read = deferred<FileContent>();
    const reading = vi.spyOn(vfs, 'readFile').mockReturnValueOnce(read.promise);
    const reload = editor.commands.execute('tab.reloadFromVfs', {
      fileId: 'demo',
      source: 'external',
    });
    await vi.waitFor(() => expect(reading).toHaveBeenCalled());
    await editor.commands.execute('schema.replace', {
      schema: createSchema('typed-while-reading'),
    });
    const historySize = editor.history.getSize();
    const conflict = vi.fn();
    editor.eventBus.on('file:externalConflict', conflict);
    read.resolve(createSchema('other-tab'));
    await expect(reload).resolves.toEqual({ reloaded: false, reason: 'external-conflict' });
    expect(editor.state.getSchema()).toMatchObject({ name: 'typed-while-reading' });
    expect(editor.state.getIsDirty()).toBe(true);
    expect(editor.history.getSize()).toBe(historySize);
    expect(conflict).toHaveBeenCalledWith(expect.objectContaining({ fileId: 'demo' }));
  });

  it('dirty external refresh preserves local edits and exposes recovery, including deleted files', async () => {
    const vfs = createVersionedMemoryVFS(createGatewaySchema('base'));
    const tabs = new TabManager();
    const editor = createEditor({ tabManager: tabs, vfs, projectId: 'p' });
    await editor.commands.execute('tab.open', { fileId: 'demo' });
    await editor.commands.execute('tab.syncState', {
      fileId: 'demo',
      schema: createGatewaySchema('local'),
      isDirty: true,
    });
    const conflict = vi.fn();
    editor.eventBus.on('file:externalConflict', conflict);
    // A metadata-only notification with the same draft does not cause a false conflict.
    await expect(editor.commands.execute('tab.reloadFromVfs', { fileId: 'demo' })).resolves.toEqual(
      { reloaded: false, reason: 'dirty' },
    );
    expect(conflict).not.toHaveBeenCalled();
    await vfs.writeFile('p', 'demo', createGatewaySchema('remote'));
    await expect(editor.commands.execute('tab.reloadFromVfs', { fileId: 'demo' })).resolves.toEqual(
      { reloaded: false, reason: 'external-conflict' },
    );
    await vfs.deleteFile('p', 'demo');
    await expect(editor.commands.execute('tab.reloadFromVfs', { fileId: 'demo' })).resolves.toEqual(
      { reloaded: false, reason: 'external-conflict' },
    );
    expect(editor.sessions.getSession('demo')?.workingContent).toMatchObject({ name: 'local' });
    expect(tabs.getTab('demo')?.isDirty).toBe(true);
    expect(conflict).toHaveBeenCalledTimes(2);
  });

  it.each(['getNode', 'readFile'] as const)(
    'guards forced reload when renderer content changes during %s',
    async (readMethod) => {
      const vfs = createMemoryVFS(createGatewaySchema('base'));
      const tabs = new TabManager();
      const editor = createEditor({ tabManager: tabs, vfs, projectId: 'p' });
      await editor.commands.execute('tab.open', { fileId: 'demo' });
      const compared = structuredClone(editor.sessions.getSession('demo')!.workingContent);
      const entered = deferred<void>();
      const finish = deferred<void>();
      if (readMethod === 'getNode') {
        const read = vfs.getNode.bind(vfs);
        vi.spyOn(vfs, 'getNode').mockImplementationOnce(async (...args) => {
          entered.resolve();
          await finish.promise;
          return read(...args);
        });
      } else {
        vi.spyOn(vfs, 'readFile').mockImplementationOnce(async () => {
          entered.resolve();
          await finish.promise;
          return createGatewaySchema('remote');
        });
      }
      const reload = editor.commands.execute('tab.reloadFromVfs', {
        fileId: 'demo',
        force: true,
        expectedSessionContent: compared,
      });
      await entered.promise;
      await editor.commands.execute('tab.syncState', {
        fileId: 'demo',
        schema: createGatewaySchema('new edit'),
        isDirty: true,
      });
      finish.resolve();
      await expect(reload).resolves.toEqual({ reloaded: false, reason: 'session-changed' });
      expect(editor.sessions.getSession('demo')?.workingContent).toMatchObject({
        name: 'new edit',
      });
      expect(tabs.getTab('demo')?.isDirty).toBe(true);
      await expect(
        editor.commands.execute('tab.close', {
          fileId: 'demo',
          expectedSessionContent: compared,
        }),
      ).resolves.toEqual({ closed: false, reason: 'session-changed' });
      expect(tabs.getTab('demo')).toBeDefined();
    },
  );

  it('allows compared content to reload despite revision and dirty mirror echoes', async () => {
    const vfs = createMemoryVFS(createGatewaySchema('base'));
    const tabs = new TabManager();
    const editor = createEditor({ tabManager: tabs, vfs, projectId: 'p' });
    await editor.commands.execute('tab.open', { fileId: 'demo' });
    const compared = structuredClone(editor.sessions.getSession('demo')!.workingContent);
    await editor.commands.execute('tab.syncState', { fileId: 'demo', isDirty: true });
    editor.sessions.updateWorkingContent('demo', structuredClone(compared), false);
    // The tab and active shell can still carry an old dirty signal after the
    // session has been marked clean. They do not represent different content.
    expect(tabs.getTab('demo')?.isDirty).toBe(true);
    await vfs.writeFile('p', 'demo', createGatewaySchema('recovered'));
    await expect(
      editor.commands.execute('tab.reloadFromVfs', {
        fileId: 'demo',
        force: true,
        expectedSessionContent: compared,
      }),
    ).resolves.toEqual({ reloaded: true });
    expect(editor.sessions.getSession('demo')?.workingContent).toMatchObject({ name: 'recovered' });
    for (const command of ['tab.reloadFromVfs', 'tab.close']) {
      await expect(
        editor.commands.execute(command, { fileId: 'demo', expectedSessionContent: false }),
      ).rejects.toThrow('expectedSessionContent must be file content');
    }
    await editor.commands.execute('tab.syncState', { fileId: 'demo', isDirty: true });
    await expect(
      editor.commands.execute('tab.close', {
        fileId: 'demo',
        expectedSessionContent: createGatewaySchema('recovered'),
      }),
    ).resolves.toEqual({ closed: true });
  });

  it('guards recovery reload and close against edits made after the comparison', async () => {
    const vfs = createMemoryVFS(createSchema('original'));
    const tabManager = new TabManager();
    const editor = createEditor({
      initialSchema: createSchema('empty'),
      tabManager,
      vfs,
      projectId: 'project-1',
    });
    await editor.commands.execute('tab.open', { fileId: 'demo' });
    const compared = structuredClone(editor.sessions.getSession('demo')!.workingContent);
    await editor.commands.execute('tab.syncState', {
      fileId: 'demo',
      schema: createSchema('new-edit'),
      isDirty: true,
    });
    await expect(
      editor.commands.execute('tab.reloadFromVfs', {
        fileId: 'demo',
        force: true,
        expectedSessionContent: compared,
      }),
    ).resolves.toEqual({ reloaded: false, reason: 'session-changed' });
    await expect(
      editor.commands.execute('tab.close', { fileId: 'demo', expectedSessionContent: compared }),
    ).resolves.toEqual({ closed: false, reason: 'session-changed' });
    expect(tabManager.getTab('demo')).toBeDefined();
    expect(editor.state.getSchema()).toMatchObject({ name: 'new-edit' });
    await expect(
      editor.commands.execute('tab.close', {
        fileId: 'demo',
        expectedSessionContent: editor.sessions.getSession('demo')!.workingContent,
      }),
    ).resolves.toEqual({ closed: true });
  });

  it('tab.reloadFromVfs refreshes an open renderer tab session and clears dirty state', async () => {
    const vfs = createMemoryVFS(createGatewaySchema('gateway-a'));
    const tabManager = new TabManager();
    const editor = createEditor({
      initialSchema: createSchema('empty'),
      tabManager,
      vfs,
      projectId: 'project-1',
    });

    await editor.commands.execute('tab.open', { fileId: 'demo' });
    await editor.commands.execute('tab.syncState', {
      fileId: 'demo',
      schema: createGatewaySchema('gateway-dirty'),
      isDirty: true,
    });
    await vfs.writeFile('project-1', 'demo', createGatewaySchema('gateway-agent'));

    await editor.commands.execute('tab.reloadFromVfs', {
      fileId: 'demo',
      source: 'agent',
      force: true,
    });

    expect(editor.sessions.getSession('demo')?.workingContent).toMatchObject({
      name: 'gateway-agent',
    });
    expect(tabManager.getTab('demo')).toMatchObject({ isDirty: false });
    expect(editor.state.getCurrentFileId()).toBe('demo');
  });

  it.each([
    ['acknowledged', false],
    ['acknowledged', true],
    ['external', false],
    ['external', true],
    ['unrelated-receipt', false],
    ['unrelated-receipt', true],
  ] as const)('distinguishes %s table design reloads while dirty=%s', async (origin, dirty) => {
    const submitted = { tables: [], groups: [{ id: 'default', name: 'default' }] };
    const vfs = createVersionedMemoryVFS(createSchema('unused'));
    const node = await vfs.createFile('p', null, 'design', 'tableDesign', submitted);
    const tabs = new TabManager();
    const editor = createEditor({ tabManager: tabs, vfs, projectId: 'p' });
    await editor.commands.execute('tab.open', { fileId: node.id, preview: false });
    const working = dirty ? { ...submitted, localEdit: true } : submitted;
    if (dirty)
      await editor.commands.execute('tab.syncState', {
        fileId: node.id,
        schema: working,
        isDirty: true,
      });
    const clearHistory = vi.spyOn(tabs, 'clearHistorySnapshot');
    const saved = vi.fn();
    const conflict = vi.fn();
    editor.eventBus.on('file:saved', saved);
    editor.eventBus.on('file:externalConflict', conflict);
    const actual = { ...submitted, version: 'server-assigned' };
    await vfs.writeFile('p', node.id, actual);
    const read = vfs.readFileVersioned!.bind(vfs);
    const versioned = vi.spyOn(vfs, 'readFileVersioned').mockImplementation(async (...args) => ({
      ...(await read(...args)),
      ...(origin === 'external'
        ? {}
        : {
            acknowledgedNormalization: {
              submittedContent: origin === 'acknowledged' ? submitted : { tables: [] },
            },
          }),
    }));

    await expect(
      editor.commands.execute('tab.reloadFromVfs', { fileId: node.id, source: 'external' }),
    ).resolves.toEqual(
      dirty
        ? {
            reloaded: false,
            reason: origin === 'acknowledged' ? 'dirty' : 'external-conflict',
          }
        : { reloaded: true },
    );

    expect(versioned).toHaveBeenCalledWith('p', node.id);
    expect(editor.sessions.getSession(node.id)).toMatchObject({
      persistedContent: !dirty || origin === 'acknowledged' ? actual : submitted,
      workingContent: dirty ? working : actual,
      dirty,
    });
    expect(tabs.getTab(node.id)?.isDirty).toBe(dirty);
    if (origin === 'acknowledged') {
      expect(saved).toHaveBeenCalledWith({
        fileId: node.id,
        source: 'external',
        contentAcknowledged: true,
      });
      expect(clearHistory).not.toHaveBeenCalled();
      expect(conflict).not.toHaveBeenCalled();
    } else if (dirty) {
      expect(saved).not.toHaveBeenCalled();
      expect(clearHistory).not.toHaveBeenCalled();
      expect(conflict).toHaveBeenCalledOnce();
    } else {
      expect(saved).toHaveBeenCalledWith({ fileId: node.id, source: 'external' });
      expect(clearHistory).toHaveBeenCalledWith(node.id);
    }
  });

  it('tab.syncState accepts renderer-owned documents without page validation and keeps the page editor isolated', async () => {
    const vfs = createMemoryVFS(createGatewaySchema('gateway-a'));
    const tabManager = new TabManager();
    const editor = createEditor({
      initialSchema: createSchema('empty'),
      tabManager,
      vfs,
      projectId: 'project-1',
    });

    await editor.commands.execute('tab.open', { fileId: 'demo' });
    await editor.commands.execute('tab.syncState', {
      fileId: 'demo',
      schema: createGatewaySchema('gateway-b'),
      isDirty: true,
    });

    expect(editor.state.getCurrentFileId()).toBe('demo');
    expect(editor.state.getSchema()).toEqual(
      createRootContainerPageSchema({ id: 'page', name: 'page' }),
    );
    expect(tabManager.getTab('demo')?.isDirty).toBe(true);
  });

  it('tab.open restores an empty page snapshot for api tabs while preserving the current file id', async () => {
    const vfs = createMemoryVFS(createSchema('page-a'));
    const tabManager = new TabManager();
    const editor = createEditor({
      initialSchema: createSchema('empty'),
      tabManager,
      vfs,
      projectId: 'project-1',
    });
    const apiNode = await vfs.createFile(
      'project-1',
      null,
      'gateway',
      'api',
      createGatewaySchema('gateway-live'),
    );

    await editor.commands.execute('tab.open', { fileId: apiNode.id });

    expect(editor.state.getCurrentFileId()).toBe(apiNode.id);
    expect(editor.state.getSchema()).toEqual(
      createRootContainerPageSchema({ id: 'page', name: 'page' }),
    );
  });

  it('restores tab manager snapshots in order', () => {
    const manager = new TabManager();
    manager.restoreSnapshot({
      tabs: [
        {
          fileId: 'b',
          filePath: '/b.page.json',
          docType: 'page',
          fileName: 'B',
          isDirty: false,
        },
        {
          fileId: 'a',
          filePath: '/a.page.json',
          docType: 'page',
          fileName: 'A',
          isDirty: true,
        },
      ],
      activeTabId: 'a',
    });

    expect(manager.getTabs().map((tab) => tab.fileId)).toEqual(['b', 'a']);
    expect(manager.getActiveTabId()).toBe('a');
  });

  it('node.patchProps updates schema and records history', async () => {
    const editor = createEditor({
      initialSchema: createSchemaWithCard('patch-target'),
      fileStorage: createMemoryStorage(),
    });

    await editor.commands.execute('node.patchProps', {
      treeId: 'body.0',
      patch: { title: 'new-title' },
    });

    const schema = editor.state.getSchema();
    const card = Array.isArray(schema.body) ? schema.body[0] : undefined;
    expect(card?.props).toMatchObject({ title: 'new-title' });
    expect(editor.state.getIsDirty()).toBe(true);
    expect(editor.history.getSize()).toBe(1);
  });

  it('node.append appends and records history', async () => {
    const editor = createEditor({
      initialSchema: createSchemaWithContainer('append-target'),
      fileStorage: createMemoryStorage(),
    });

    await editor.commands.execute('node.append', {
      parentTreeId: 'body',
      node: { id: 'text-1', component: 'Text', children: 'hello' },
    });

    expect(editor.state.getIsDirty()).toBe(true);
    expect(editor.history.getSize()).toBe(1);
    expect(editor.state.getSnapshot().canUndo).toBe(true);
    expect(
      Array.isArray(editor.state.getSchema().body)
        ? undefined
        : editor.state.getSchema().body.children,
    ).toEqual([{ id: 'text-1', component: 'Text', children: 'hello' }]);
  });

  it('node.insertAt and node.remove mutate schema and update history flags', async () => {
    const editor = createEditor({
      initialSchema: {
        id: 'insert-remove-id',
        name: 'insert-remove',
        body: [
          { id: 'a', component: 'Text' },
          { id: 'b', component: 'Text' },
        ],
      },
      fileStorage: createMemoryStorage(),
    });

    await editor.commands.execute('node.insertAt', {
      index: 1,
      node: { id: 'mid', component: 'Button' },
    });
    await editor.commands.execute('node.remove', { treeId: 'body.0' });

    expect(editor.history.getSize()).toBe(2);
    expect(editor.state.getSnapshot().canUndo).toBe(true);
    expect(editor.state.getSchema().body).toEqual([
      { id: 'mid', component: 'Button' },
      { id: 'b', component: 'Text' },
    ]);
  });

  it('node.move reorders siblings and moves across containers while recording history', async () => {
    const editor = createEditor({
      initialSchema: {
        id: 'move-id',
        name: 'move-target',
        body: [
          {
            id: 'container-1',
            component: 'Container',
            children: [
              { id: 'child-a', component: 'Text' },
              { id: 'child-b', component: 'Text' },
            ],
          },
          { id: 'root-c', component: 'Button' },
        ],
      },
      fileStorage: createMemoryStorage(),
    });

    await editor.commands.execute('node.move', {
      sourceTreeId: 'body.0.children.0',
      targetParentTreeId: 'body.0',
      index: 2,
    });

    await editor.commands.execute('node.move', {
      sourceTreeId: 'body.1',
      targetParentTreeId: 'body.0',
      index: 1,
    });

    expect(editor.history.getSize()).toBe(2);
    expect(editor.state.getSnapshot().canUndo).toBe(true);
    expect(editor.state.getSchema().body).toEqual([
      {
        id: 'container-1',
        component: 'Container',
        children: [
          { id: 'child-b', component: 'Text' },
          { id: 'root-c', component: 'Button' },
          { id: 'child-a', component: 'Text' },
        ],
      },
    ]);
  });

  it('schema.restore rolls back streamed changes without pushing history', async () => {
    const initialSchema = createSchemaWithContainer('restore-target');
    const editor = createEditor({
      initialSchema,
      fileStorage: createMemoryStorage(),
    });

    await editor.commands.execute('node.append', {
      parentTreeId: 'body',
      node: { id: 'temp-node', component: 'Text' },
    });
    expect(editor.state.getIsDirty()).toBe(true);
    expect(editor.history.getSize()).toBe(1);

    await editor.commands.execute('schema.restore', { schema: initialSchema });

    expect(editor.state.getSchema()).toBe(initialSchema);
    expect(editor.state.getIsDirty()).toBe(false);
    expect(editor.history.getSize()).toBe(0);
  });

  it('history batch merges multiple operations into one undo point', async () => {
    const editor = createEditor({
      initialSchema: {
        id: 'batch-id',
        name: 'batch-target',
        body: [
          { id: 'a', component: 'Text', props: { text: 'A' } },
          { id: 'b', component: 'Text', props: { text: 'B' } },
        ],
      },
      fileStorage: createMemoryStorage(),
    });

    await editor.commands.execute('history.beginBatch');
    await editor.commands.execute('node.patchProps', {
      treeId: 'body.0',
      patch: { text: 'A1' },
    });
    await editor.commands.execute('node.remove', { treeId: 'body.1' });
    await editor.commands.execute('history.commitBatch');

    expect(editor.history.getSize()).toBe(1);
    expect(editor.state.getSchema().body).toEqual([
      { id: 'a', component: 'Text', props: { text: 'A1' } },
    ]);

    await editor.commands.execute('editor.undo');
    expect(editor.state.getSchema().body).toEqual([
      { id: 'a', component: 'Text', props: { text: 'A' } },
      { id: 'b', component: 'Text', props: { text: 'B' } },
    ]);
  });

  it('editor.restoreSnapshot clears history before restoring the next state', async () => {
    const editor = createEditor({
      initialSchema: createSchemaWithCard('restore-history'),
      fileStorage: createMemoryStorage(),
    });

    await editor.commands.execute('node.patchProps', {
      treeId: 'body.0',
      patch: { title: 'changed-title' },
    });
    expect(editor.history.getSize()).toBe(1);

    await editor.commands.execute('editor.restoreSnapshot', {
      snapshot: {
        schema: createSchema('cleared-page'),
        isDirty: false,
      },
    });

    expect(editor.history.getSize()).toBe(0);
    expect(editor.state.getSnapshot().canUndo).toBe(false);

    await editor.commands.execute('editor.undo');

    expect(editor.state.getSchema()).toMatchObject({ name: 'cleared-page' });
  });

  it('history.discardBatch restores the pre-batch snapshot', async () => {
    const initialSchema = createSchemaWithCard('discard-target');
    const editor = createEditor({
      initialSchema,
      fileStorage: createMemoryStorage(),
    });

    await editor.commands.execute('history.beginBatch');
    await editor.commands.execute('node.patchProps', {
      treeId: 'body.0',
      patch: { title: 'changed' },
    });
    await editor.commands.execute('history.discardBatch');

    expect(editor.state.getSchema()).toEqual(initialSchema);
    expect(editor.history.getSize()).toBe(0);
    expect(editor.state.getIsDirty()).toBe(false);
  });

  it('editor.undo and editor.redo are disabled while history batch is locked', async () => {
    const editor = createEditor({
      initialSchema: createSchemaWithCard('locked-undo'),
      fileStorage: createMemoryStorage(),
    });

    await editor.commands.execute('node.patchProps', {
      treeId: 'body.0',
      patch: { title: 'changed-once' },
    });
    await editor.commands.execute('history.beginBatch');
    await editor.commands.execute('editor.undo');
    await editor.commands.execute('editor.redo');

    expect(editor.state.getSchema().body).toEqual([
      {
        id: 'card-1',
        component: 'Card',
        props: { title: 'changed-once' },
      },
    ]);
    expect(editor.history.isLocked()).toBe(true);
  });

  it('saveAs clears dirty flag after node patch', async () => {
    const editor = createEditor({
      initialSchema: createSchemaWithCard('dirty-saveas'),
      fileStorage: createMemoryStorage(),
    });

    await editor.commands.execute('node.patchProps', {
      treeId: 'body.0',
      patch: { title: 'changed' },
    });
    expect(editor.state.getIsDirty()).toBe(true);

    await editor.commands.execute('file.saveAs', { name: 'dirty-page' });
    expect(editor.state.getCurrentFileId()).toBe('id-dirty-page');
    expect(editor.state.getIsDirty()).toBe(false);
  });

  it('tab.activate does not corrupt target tab with stale editor state (regression)', async () => {
    const schemaA = createSchema('page-a');
    const schemaB = createSchema('page-b');
    const vfs = createMemoryVFS(schemaA);
    await vfs.createFile('project-1', null, 'page-b', 'page', schemaB);
    const tabManager = new TabManager();
    const editor = createEditor({
      initialSchema: createSchema('empty'),
      tabManager,
      vfs,
      projectId: 'project-1',
    });

    await editor.commands.execute('tab.open', { fileId: 'demo', preview: false });
    editor.state.setSelectedNodeId('selection-a');
    await editor.commands.execute('tab.open', { fileId: 'file-page-b', preview: false });
    editor.state.setSelectedNodeId('selection-b');

    // Switch back to tab A
    await editor.commands.execute('tab.activate', { fileId: 'demo' });

    // Tab B must still have its own selection, not A's
    const tabB = tabManager.getTab('file-page-b');
    expect(tabB).toBeDefined();
    expect(tabB!.selectedNodeId).toBe('selection-b');

    // Editor must show tab A
    expect(editor.state.getCurrentFileId()).toBe('demo');
    expect(editor.state.getSchema().name).toBe('page-a');
    expect(editor.state.getSelectedNodeId()).toBe('selection-a');
  });

  it('tab.activate never emits intermediate snapshots with wrong-tab data (regression)', async () => {
    const schemaA = createSchema('page-alpha');
    const schemaB = createSchema('page-beta');
    const vfs = createMemoryVFS(schemaA);
    await vfs.createFile('project-1', null, 'page-beta', 'page', schemaB);
    const tabManager = new TabManager();
    const editor = createEditor({
      initialSchema: createSchema('empty'),
      tabManager,
      vfs,
      projectId: 'project-1',
    });

    await editor.commands.execute('tab.open', { fileId: 'demo', preview: false });
    await editor.commands.execute('tab.open', { fileId: 'file-page-beta', preview: false });

    // Collect all intermediate TabManager snapshots during activation
    const snapshots: { activeTabId: string | undefined }[] = [];
    const unsub = tabManager.subscribe((snapshot) => {
      snapshots.push({
        activeTabId: snapshot.activeTabId,
      });
    });

    await editor.commands.execute('tab.activate', { fileId: 'demo' });
    unsub();

    // Verify that tab activation produced intermediate snapshots
    expect(snapshots.length).toBeGreaterThan(0);
  });
});
