import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate';
import { describe, expect, it } from 'vitest';
import {
  exportPageApiProjectZip,
  importPageApiProjectZip,
  parsePageApiProjectZip,
  previewImportPageApiProjectZip,
  PROJECT_EXPORT_MANIFEST_PATH,
  type ProjectExportManifest,
} from './project-zip';
import {
  FILE_TYPE_EXTENSIONS,
  type FileContent,
  type FileType,
  type FSNodeMetadata,
} from './adapters/file-storage';
import type { CreateFileOptions, VirtualFileSystemAdapter } from './adapters/virtual-fs';

function extForType(fileType: FileType): string {
  return FILE_TYPE_EXTENSIONS[fileType] ?? FILE_TYPE_EXTENSIONS.page;
}

function createMemoryVfs(): VirtualFileSystemAdapter {
  const nodes = new Map<string, FSNodeMetadata>();
  const contents = new Map<string, FileContent>();

  function generateId(name: string): string {
    let index = nodes.size + 1;
    let id = `${name}-${index}`;
    while (nodes.has(id)) {
      index += 1;
      id = `${name}-${index}`;
    }
    return id;
  }

  function parentPath(parentId: string | null): string {
    return parentId ? (nodes.get(parentId)?.path ?? '') : '';
  }

  return {
    async initialize() {
      return undefined;
    },
    async listTree() {
      return Array.from(nodes.values()).map((node) => ({ ...node }));
    },
    async createFile(
      _projectId: string,
      parentId: string | null,
      name: string,
      fileType: FileType,
      content: FileContent,
      options?: CreateFileOptions,
    ) {
      const id = options?.id ?? generateId(name);
      if (nodes.has(id)) {
        throw new Error(`File id already exists: ${id}`);
      }
      const now = Date.now();
      const node: FSNodeMetadata = {
        id,
        name,
        type: 'file',
        fileType,
        parentId,
        path: `${parentPath(parentId)}/${name}${extForType(fileType)}`,
        createdAt: now,
        updatedAt: now,
      };
      nodes.set(id, node);
      contents.set(id, content);
      return { ...node };
    },
    async readFile(_projectId: string, fileId: string) {
      const content = contents.get(fileId);
      if (content === undefined) {
        throw new Error(`missing file: ${fileId}`);
      }
      return content;
    },
    async writeFile(_projectId: string, fileId: string, content: FileContent) {
      const node = nodes.get(fileId);
      if (!node) {
        throw new Error(`missing file: ${fileId}`);
      }
      contents.set(fileId, content);
      node.updatedAt = Date.now();
    },
    async deleteFile(_projectId: string, fileId: string) {
      nodes.delete(fileId);
      contents.delete(fileId);
    },
    async createDirectory(_projectId: string, parentId: string | null, name: string) {
      const id = generateId(`dir-${name}`);
      const now = Date.now();
      const node: FSNodeMetadata = {
        id,
        name,
        type: 'directory',
        parentId,
        path: `${parentPath(parentId)}/${name}`,
        createdAt: now,
        updatedAt: now,
      };
      nodes.set(id, node);
      return { ...node };
    },
    async deleteDirectory() {
      return undefined;
    },
    async rename(_projectId: string, nodeId: string, newName: string) {
      const node = nodes.get(nodeId);
      if (!node) {
        throw new Error(`missing node: ${nodeId}`);
      }
      node.name = newName;
      return { ...node };
    },
    async move(_projectId: string, nodeId: string, newParentId: string | null) {
      const node = nodes.get(nodeId);
      if (!node) {
        throw new Error(`missing node: ${nodeId}`);
      }
      node.parentId = newParentId;
      return { ...node };
    },
    async getNode(_projectId: string, nodeId: string) {
      const node = nodes.get(nodeId);
      return node ? { ...node } : undefined;
    },
    async getNodeByPath(_projectId: string, path: string) {
      const node = Array.from(nodes.values()).find((candidate) => candidate.path === path);
      return node ? { ...node } : undefined;
    },
  };
}

describe('project zip import/export', () => {
  it('exports page, react page, mobile, api and md files while preserving nested paths', async () => {
    const vfs = createMemoryVfs();
    const pagesDir = await vfs.createDirectory('project-1', null, 'pages');
    const reactPagesDir = await vfs.createDirectory('project-1', null, 'react-pages');
    const mobileDir = await vfs.createDirectory('project-1', null, 'mobile');
    const docsDir = await vfs.createDirectory('project-1', null, 'docs');
    const page = await vfs.createFile(
      'project-1',
      pagesDir.id,
      'home',
      'page',
      { id: 'home', name: 'home', body: [] },
      { id: 'page-home' },
    );
    const reactPage = await vfs.createFile(
      'project-1',
      reactPagesDir.id,
      'dashboard',
      'react-page',
      'export default function Page() { return null; }',
      { id: 'react-page-dashboard' },
    );
    const mobile = await vfs.createFile(
      'project-1',
      mobileDir.id,
      'profile',
      'mobile',
      { id: 'profile', name: 'profile', body: [], viewport: { width: 375 } },
      { id: 'mobile-profile' },
    );
    const api = await vfs.createFile(
      'project-1',
      null,
      'goods',
      'api',
      { id: 'goods-api', type: 'api-gateway', nodes: [], edges: [] },
      { id: 'api-goods' },
    );
    const doc = await vfs.createFile(
      'project-1',
      docsDir.id,
      'PLAN',
      'md',
      '# PLAN\n\n库存工程说明',
      { id: 'doc-plan' },
    );
    await vfs.createFile('project-1', null, 'flow', 'flow', { id: 'flow' });

    const zipBytes = await exportPageApiProjectZip(vfs, 'project-1', {
      now: new Date('2026-06-02T00:00:00.000Z'),
    });
    const files = unzipSync(zipBytes);

    expect(Object.keys(files).sort()).toEqual([
      PROJECT_EXPORT_MANIFEST_PATH,
      'docs/PLAN.md',
      'goods.api.json',
      'mobile/profile.mobile.json',
      'pages/home.page.json',
      'react-pages/dashboard.page.tsx',
    ]);
    expect(JSON.parse(strFromU8(files['pages/home.page.json']!))).toMatchObject({ name: 'home' });
    expect(JSON.parse(strFromU8(files['mobile/profile.mobile.json']!))).toMatchObject({
      name: 'profile',
    });
    expect(strFromU8(files['docs/PLAN.md']!)).toBe('# PLAN\n\n库存工程说明');
    expect(strFromU8(files['react-pages/dashboard.page.tsx']!)).toBe(
      'export default function Page() { return null; }',
    );
    const manifest = JSON.parse(
      strFromU8(files[PROJECT_EXPORT_MANIFEST_PATH]!),
    ) as ProjectExportManifest;
    expect(manifest.files).toEqual([
      { id: doc.id, path: 'docs/PLAN.md', fileType: 'md' },
      { id: api.id, path: 'goods.api.json', fileType: 'api' },
      { id: mobile.id, path: 'mobile/profile.mobile.json', fileType: 'mobile' },
      { id: page.id, path: 'pages/home.page.json', fileType: 'page' },
      { id: reactPage.id, path: 'react-pages/dashboard.page.tsx', fileType: 'react-page' },
    ]);
  });

  it('imports nested page, react page, mobile, api and md files and preserves manifest ids for new files', async () => {
    const sourceVfs = createMemoryVfs();
    const pagesDir = await sourceVfs.createDirectory('project-1', null, 'pages');
    const reactPagesDir = await sourceVfs.createDirectory('project-1', null, 'react-pages');
    const mobileDir = await sourceVfs.createDirectory('project-1', null, 'mobile');
    const docsDir = await sourceVfs.createDirectory('project-1', null, 'docs');
    await sourceVfs.createFile(
      'project-1',
      pagesDir.id,
      'home',
      'page',
      { id: 'home', name: 'home', body: [] },
      { id: 'page-home' },
    );
    await sourceVfs.createFile(
      'project-1',
      reactPagesDir.id,
      'dashboard',
      'react-page',
      'export default function Page() { return null; }',
      { id: 'react-page-dashboard' },
    );
    await sourceVfs.createFile(
      'project-1',
      mobileDir.id,
      'profile',
      'mobile',
      { id: 'profile', name: 'profile', body: [], viewport: { width: 375 } },
      { id: 'mobile-profile' },
    );
    await sourceVfs.createFile(
      'project-1',
      null,
      'goods',
      'api',
      { id: 'goods-api', type: 'api-gateway', nodes: [], edges: [] },
      { id: 'api-goods' },
    );
    await sourceVfs.createFile('project-1', docsDir.id, 'PLAN', 'md', '# PLAN', {
      id: 'doc-plan',
    });
    const zipBytes = await exportPageApiProjectZip(sourceVfs, 'project-1');
    const targetVfs = createMemoryVfs();

    const result = await importPageApiProjectZip(targetVfs, 'project-2', zipBytes, {
      overwriteExisting: true,
    });

    expect(result.created.map((node) => node.id).sort()).toEqual([
      'api-goods',
      'doc-plan',
      'mobile-profile',
      'page-home',
      'react-page-dashboard',
    ]);
    expect(await targetVfs.getNodeByPath('project-2', '/pages/home.page.json')).toMatchObject({
      id: 'page-home',
      fileType: 'page',
    });
    expect(await targetVfs.getNodeByPath('project-2', '/mobile/profile.mobile.json')).toMatchObject(
      {
        id: 'mobile-profile',
        fileType: 'mobile',
      },
    );
    expect(
      await targetVfs.getNodeByPath('project-2', '/react-pages/dashboard.page.tsx'),
    ).toMatchObject({
      id: 'react-page-dashboard',
      fileType: 'react-page',
    });
    expect(await targetVfs.readFile('project-2', 'api-goods')).toMatchObject({ id: 'goods-api' });
    expect(await targetVfs.readFile('project-2', 'doc-plan')).toBe('# PLAN');
    expect(await targetVfs.readFile('project-2', 'react-page-dashboard')).toBe(
      'export default function Page() { return null; }',
    );
  });

  it('overwrites same-path files without changing existing ids', async () => {
    const sourceVfs = createMemoryVfs();
    await sourceVfs.createFile(
      'project-1',
      null,
      'home',
      'page',
      { id: 'home-new', name: 'home-new', body: [] },
      { id: 'source-page' },
    );
    const zipBytes = await exportPageApiProjectZip(sourceVfs, 'project-1');
    const targetVfs = createMemoryVfs();
    await targetVfs.createFile(
      'project-2',
      null,
      'home',
      'page',
      { id: 'home-old', name: 'home-old', body: [] },
      { id: 'target-page' },
    );

    const result = await importPageApiProjectZip(targetVfs, 'project-2', zipBytes, {
      overwriteExisting: true,
    });

    expect(result.created).toHaveLength(0);
    expect(result.updated).toHaveLength(1);
    expect(await targetVfs.getNodeByPath('project-2', '/home.page.json')).toMatchObject({
      id: 'target-page',
    });
    expect(await targetVfs.readFile('project-2', 'target-page')).toMatchObject({
      name: 'home-new',
    });
  });

  it('rejects invalid zip paths and invalid json content', () => {
    const badPathZip = zipSync({ '../bad.page.json': strToU8('{}') });
    expect(() => parsePageApiProjectZip(badPathZip)).toThrow('非法压缩包路径');

    const badJsonZip = zipSync({ 'bad.page.json': strToU8('not-json') });
    expect(() => parsePageApiProjectZip(badJsonZip)).toThrow('文件不是有效 JSON');
  });

  it('reports id conflicts when a manifest id is already used by another path', async () => {
    const sourceVfs = createMemoryVfs();
    await sourceVfs.createFile(
      'project-1',
      null,
      'home',
      'page',
      { id: 'home', name: 'home', body: [] },
      { id: 'page-home' },
    );
    const zipBytes = await exportPageApiProjectZip(sourceVfs, 'project-1');
    const targetVfs = createMemoryVfs();
    await targetVfs.createFile(
      'project-2',
      null,
      'other',
      'page',
      { id: 'other', name: 'other', body: [] },
      { id: 'page-home' },
    );

    const preview = await previewImportPageApiProjectZip(targetVfs, 'project-2', zipBytes);
    expect(preview.blockingConflicts).toEqual([
      {
        path: 'home.page.json',
        reason: 'id-used-by-other-path',
        fileId: 'page-home',
        existingPath: '/other.page.json',
      },
    ]);
    await expect(
      importPageApiProjectZip(targetVfs, 'project-2', zipBytes, { overwriteExisting: true }),
    ).rejects.toThrow('导入文件 ID 已被其他路径占用');
  });
});
