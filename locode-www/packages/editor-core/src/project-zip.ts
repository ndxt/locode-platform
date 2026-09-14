import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate';
import { FILE_TYPE_EXTENSIONS, type FileType, type FSNodeMetadata } from './adapters/file-storage';
import type { VirtualFileSystemAdapter } from './adapters/virtual-fs';

export const PROJECT_EXPORT_MANIFEST_PATH = '.locode-project-export.json';

const PROJECT_EXPORT_VERSION = 1;
const EXPORT_FILE_TYPES = new Set<FileType>([
  'page',
  'mobile',
  'api',
  'md',
  'ontology',
  'react-page',
  'react-page-module',
]);
const IMPORT_EXTENSIONS: Array<[string, FileType]> = [
  [FILE_TYPE_EXTENSIONS.mobile, 'mobile'],
  [FILE_TYPE_EXTENSIONS.page, 'page'],
  [FILE_TYPE_EXTENSIONS['react-page'], 'react-page'],
  [FILE_TYPE_EXTENSIONS['react-page-module'], 'react-page-module'],
  [FILE_TYPE_EXTENSIONS.api, 'api'],
  [FILE_TYPE_EXTENSIONS.md, 'md'],
  [FILE_TYPE_EXTENSIONS.ontology, 'ontology'],
];

export interface ProjectExportManifestFile {
  id: string;
  path: string;
  fileType: FileType;
}

export interface ProjectExportManifest {
  version: number;
  scope: 'page-api' | 'page-api-md';
  exportedAt: string;
  files: ProjectExportManifestFile[];
}

export interface ProjectZipEntry {
  path: string;
  fileType: FileType;
  name: string;
  directoryParts: string[];
  content: Record<string, unknown> | string;
  manifestId?: string | undefined;
}

export interface ProjectZipSkippedEntry {
  path: string;
  reason: 'directory' | 'manifest' | 'unsupported-extension';
}

export interface ProjectZipImportConflict {
  path: string;
  fileId: string;
  fileType?: FileType | undefined;
}

export interface ProjectZipImportBlockingConflict {
  path: string;
  reason: 'path-is-directory' | 'path-file-type-mismatch' | 'id-used-by-other-path';
  fileId?: string | undefined;
  existingPath?: string | undefined;
}

export interface ProjectZipImportPreview {
  entries: ProjectZipEntry[];
  conflicts: ProjectZipImportConflict[];
  blockingConflicts: ProjectZipImportBlockingConflict[];
  skipped: ProjectZipSkippedEntry[];
}

export interface ProjectZipImportResult {
  created: FSNodeMetadata[];
  updated: FSNodeMetadata[];
  skipped: ProjectZipSkippedEntry[];
  conflicts: ProjectZipImportConflict[];
  blockingConflicts: ProjectZipImportBlockingConflict[];
}

export type ProjectZipVfs = Pick<
  VirtualFileSystemAdapter,
  | 'listTree'
  | 'readFile'
  | 'writeFile'
  | 'createFile'
  | 'createDirectory'
  | 'getNode'
  | 'getNodeByPath'
>;

function normalizeZipPath(rawPath: string): string {
  const normalized = rawPath.replace(/\\/g, '/').replace(/^\/+/, '');
  if (!normalized || /^[a-zA-Z]:\//.test(normalized)) {
    throw new Error(`非法压缩包路径: ${rawPath}`);
  }
  const segments = normalized.split('/');
  if (segments.some((segment) => !segment || segment === '.' || segment === '..')) {
    throw new Error(`非法压缩包路径: ${rawPath}`);
  }
  return segments.join('/');
}

function toVfsPath(zipPath: string): string {
  return `/${zipPath}`;
}

function detectImportFileType(path: string): { fileType: FileType; extension: string } | undefined {
  const found = IMPORT_EXTENSIONS.find(([extension]) => path.endsWith(extension));
  return found ? { extension: found[0], fileType: found[1] } : undefined;
}

function safeJsonParse(path: string, bytes: Uint8Array): Record<string, unknown> {
  let parsed: unknown;
  try {
    parsed = JSON.parse(strFromU8(bytes));
  } catch {
    throw new Error(`文件不是有效 JSON: ${path}`);
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error(`文件 JSON 必须是对象: ${path}`);
  }
  return parsed as Record<string, unknown>;
}

function readManifest(files: Record<string, Uint8Array>): ProjectExportManifest | undefined {
  const manifestBytes = files[PROJECT_EXPORT_MANIFEST_PATH];
  if (!manifestBytes) {
    return undefined;
  }
  const manifest = safeJsonParse(PROJECT_EXPORT_MANIFEST_PATH, manifestBytes);
  const rawFiles = Array.isArray(manifest.files) ? manifest.files : [];
  return {
    version: typeof manifest.version === 'number' ? manifest.version : 0,
    scope: manifest.scope === 'page-api' ? 'page-api' : 'page-api-md',
    exportedAt: typeof manifest.exportedAt === 'string' ? manifest.exportedAt : '',
    files: rawFiles
      .map((file): ProjectExportManifestFile | undefined => {
        if (!file || typeof file !== 'object' || Array.isArray(file)) {
          return undefined;
        }
        const record = file as Record<string, unknown>;
        if (
          typeof record.id !== 'string' ||
          typeof record.path !== 'string' ||
          (record.fileType !== 'page' &&
            record.fileType !== 'mobile' &&
            record.fileType !== 'api' &&
            record.fileType !== 'md' &&
            record.fileType !== 'ontology' &&
            record.fileType !== 'react-page' &&
            record.fileType !== 'react-page-module')
        ) {
          return undefined;
        }
        return {
          id: record.id,
          path: record.path,
          fileType: record.fileType,
        };
      })
      .filter((file): file is ProjectExportManifestFile => Boolean(file)),
  };
}

function readZipEntryContent(
  path: string,
  fileType: FileType,
  bytes: Uint8Array,
): Record<string, unknown> | string {
  if (fileType === 'md' || fileType === 'react-page' || fileType === 'react-page-module') {
    return strFromU8(bytes);
  }
  return safeJsonParse(path, bytes);
}

function writeZipEntryContent(fileType: FileType, content: unknown): Uint8Array {
  if (fileType === 'md' || fileType === 'react-page' || fileType === 'react-page-module') {
    return strToU8(typeof content === 'string' ? content : '');
  }
  return strToU8(JSON.stringify(content, null, 2));
}

export function parsePageApiProjectZip(bytes: Uint8Array): {
  entries: ProjectZipEntry[];
  skipped: ProjectZipSkippedEntry[];
  manifest?: ProjectExportManifest | undefined;
} {
  let unzipped: Record<string, Uint8Array>;
  try {
    unzipped = unzipSync(bytes);
  } catch {
    throw new Error('压缩包解析失败');
  }

  const manifest = readManifest(unzipped);
  const manifestByPath = new Map<string, ProjectExportManifestFile>();
  for (const file of manifest?.files ?? []) {
    manifestByPath.set(normalizeZipPath(file.path), file);
  }

  const entries: ProjectZipEntry[] = [];
  const skipped: ProjectZipSkippedEntry[] = [];
  const sortedPaths = Object.keys(unzipped).sort((left, right) => left.localeCompare(right));
  for (const rawPath of sortedPaths) {
    const isDirectoryEntry = rawPath.endsWith('/');
    const normalizedPath = normalizeZipPath(isDirectoryEntry ? rawPath.slice(0, -1) : rawPath);
    if (normalizedPath === PROJECT_EXPORT_MANIFEST_PATH) {
      skipped.push({ path: normalizedPath, reason: 'manifest' });
      continue;
    }
    if (isDirectoryEntry) {
      skipped.push({ path: normalizedPath, reason: 'directory' });
      continue;
    }

    const detected = detectImportFileType(normalizedPath);
    if (!detected) {
      skipped.push({ path: normalizedPath, reason: 'unsupported-extension' });
      continue;
    }

    const content = readZipEntryContent(normalizedPath, detected.fileType, unzipped[rawPath]!);
    const basePath = normalizedPath.slice(0, -detected.extension.length);
    const parts = basePath.split('/');
    const name = parts.pop();
    if (!name) {
      throw new Error(`非法压缩包路径: ${rawPath}`);
    }
    const manifestFile = manifestByPath.get(normalizedPath);
    entries.push({
      path: normalizedPath,
      fileType: detected.fileType,
      name,
      directoryParts: parts,
      content,
      ...(manifestFile?.id ? { manifestId: manifestFile.id } : {}),
    });
  }

  if (entries.length === 0) {
    throw new Error('压缩包中没有可导入的页面、React 页面、接口或文档文件');
  }
  return { entries, skipped, ...(manifest ? { manifest } : {}) };
}

export async function exportPageApiProjectZip(
  vfs: Pick<VirtualFileSystemAdapter, 'listTree' | 'readFile'>,
  projectId: string,
  options?: { now?: Date | undefined },
): Promise<Uint8Array> {
  const nodes = await vfs.listTree(projectId);
  const files = nodes
    .filter(
      (node) =>
        node.type === 'file' && node.fileType !== undefined && EXPORT_FILE_TYPES.has(node.fileType),
    )
    .sort((left, right) => left.path.localeCompare(right.path));

  const zipEntries: Record<string, Uint8Array> = {};
  const manifestFiles: ProjectExportManifestFile[] = [];
  for (const node of files) {
    const path = normalizeZipPath(node.path);
    const content = await vfs.readFile(projectId, node.id);
    zipEntries[path] = writeZipEntryContent(node.fileType!, content);
    manifestFiles.push({
      id: node.id,
      path,
      fileType: node.fileType!,
    });
  }

  const manifest: ProjectExportManifest = {
    version: PROJECT_EXPORT_VERSION,
    scope: 'page-api-md',
    exportedAt: (options?.now ?? new Date()).toISOString(),
    files: manifestFiles,
  };
  zipEntries[PROJECT_EXPORT_MANIFEST_PATH] = strToU8(JSON.stringify(manifest, null, 2));
  return zipSync(zipEntries);
}

export async function previewImportPageApiProjectZip(
  vfs: Pick<VirtualFileSystemAdapter, 'getNode' | 'getNodeByPath'>,
  projectId: string,
  bytes: Uint8Array,
): Promise<ProjectZipImportPreview> {
  const parsed = parsePageApiProjectZip(bytes);
  const conflicts: ProjectZipImportConflict[] = [];
  const blockingConflicts: ProjectZipImportBlockingConflict[] = [];

  for (const entry of parsed.entries) {
    const path = toVfsPath(entry.path);
    const existingByPath = await vfs.getNodeByPath(projectId, path);
    if (existingByPath) {
      if (existingByPath.type === 'directory') {
        blockingConflicts.push({
          path: entry.path,
          reason: 'path-is-directory',
          fileId: existingByPath.id,
          existingPath: existingByPath.path,
        });
      } else if (existingByPath.fileType !== entry.fileType) {
        blockingConflicts.push({
          path: entry.path,
          reason: 'path-file-type-mismatch',
          fileId: existingByPath.id,
          existingPath: existingByPath.path,
        });
      } else {
        conflicts.push({
          path: entry.path,
          fileId: existingByPath.id,
          ...(existingByPath.fileType ? { fileType: existingByPath.fileType } : {}),
        });
      }
    }

    if (entry.manifestId) {
      const existingById = await vfs.getNode(projectId, entry.manifestId);
      if (existingById && normalizeZipPath(existingById.path) !== entry.path) {
        blockingConflicts.push({
          path: entry.path,
          reason: 'id-used-by-other-path',
          fileId: existingById.id,
          existingPath: existingById.path,
        });
      }
    }
  }

  return {
    entries: parsed.entries,
    skipped: parsed.skipped,
    conflicts,
    blockingConflicts,
  };
}

async function ensureDirectoryPath(
  vfs: Pick<VirtualFileSystemAdapter, 'createDirectory' | 'getNodeByPath'>,
  projectId: string,
  directoryParts: string[],
): Promise<string | null> {
  let parentId: string | null = null;
  for (let index = 0; index < directoryParts.length; index += 1) {
    const dirPath = toVfsPath(directoryParts.slice(0, index + 1).join('/'));
    const existing = await vfs.getNodeByPath(projectId, dirPath);
    if (existing) {
      if (existing.type !== 'directory') {
        throw new Error(`导入路径被文件占用: ${dirPath}`);
      }
      parentId = existing.id;
      continue;
    }
    const created = await vfs.createDirectory(projectId, parentId, directoryParts[index]!);
    parentId = created.id;
  }
  return parentId;
}

function assertNoBlockingConflicts(blockingConflicts: ProjectZipImportBlockingConflict[]): void {
  if (blockingConflicts.length === 0) {
    return;
  }
  const first = blockingConflicts[0]!;
  if (first.reason === 'id-used-by-other-path') {
    throw new Error(`导入文件 ID 已被其他路径占用: ${first.fileId} (${first.existingPath})`);
  }
  if (first.reason === 'path-file-type-mismatch') {
    throw new Error(`导入路径已存在不同类型文件: ${first.path}`);
  }
  throw new Error(`导入路径已存在同名目录: ${first.path}`);
}

export async function importPageApiProjectZip(
  vfs: ProjectZipVfs,
  projectId: string,
  bytes: Uint8Array,
  options?: { overwriteExisting?: boolean | undefined },
): Promise<ProjectZipImportResult> {
  const preview = await previewImportPageApiProjectZip(vfs, projectId, bytes);
  assertNoBlockingConflicts(preview.blockingConflicts);
  if (preview.conflicts.length > 0 && options?.overwriteExisting !== true) {
    throw new Error(`导入存在 ${preview.conflicts.length} 个同路径文件冲突`);
  }

  const created: FSNodeMetadata[] = [];
  const updated: FSNodeMetadata[] = [];
  for (const entry of preview.entries) {
    const path = toVfsPath(entry.path);
    const existingByPath = await vfs.getNodeByPath(projectId, path);
    if (existingByPath?.type === 'file') {
      await vfs.writeFile(projectId, existingByPath.id, entry.content);
      updated.push(existingByPath);
      continue;
    }

    const parentId = await ensureDirectoryPath(vfs, projectId, entry.directoryParts);
    const node = await vfs.createFile(
      projectId,
      parentId,
      entry.name,
      entry.fileType,
      entry.content,
      entry.manifestId ? { id: entry.manifestId } : undefined,
    );
    created.push(node);
  }

  return {
    created,
    updated,
    skipped: preview.skipped,
    conflicts: preview.conflicts,
    blockingConflicts: preview.blockingConflicts,
  };
}
