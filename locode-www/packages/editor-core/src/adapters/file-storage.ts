import { createEditorCoreDisplayError } from '../i18n';
import type { PageSchema } from '@shenbi/schema';
import type { WorkspaceFileSyncStatus } from '../workspace-sync';

// ---------------------------------------------------------------------------
// File type definitions (extensible)
// ---------------------------------------------------------------------------

export type PageSchemaFileType = 'page' | 'mobile';

export type FileType =
  | PageSchemaFileType
  | 'api'
  | 'flow'
  | 'db'
  | 'dict'
  | 'menu'
  | 'md'
  | 'ontology'
  | 'document'
  | 'react-page'
  | 'react-page-module';

export const FILE_TYPE_EXTENSIONS: Record<FileType, string> = {
  page: '.page.json',
  mobile: '.mobile.json',
  api: '.api.json',
  flow: '.flow.json',
  db: '.db.json',
  dict: '.dict.json',
  menu: '.menu.json',
  md: '.md',
  ontology: '.ontology.json',
  document: '.document.json',
  'react-page': '.page.tsx',
  'react-page-module': '.tsx',
};

/** Sub-type for markdown documents (fileType 'md'). */
export type DocumentDocType = 'requirement' | 'plan';

export function isPageSchemaFileType(
  fileType: FileType | string | undefined,
): fileType is PageSchemaFileType {
  return fileType === 'page' || fileType === 'mobile';
}

// ---------------------------------------------------------------------------
// Virtual file system node metadata
// ---------------------------------------------------------------------------

export interface FSNodeMetadata {
  /** Native backend ownership, projected by the workspace snapshot; never inferred from folders. */
  remoteModuleId?: string | undefined;
  /** Backend artifact identity; id remains the workspace node identity. */
  remoteId?: string | undefined;
  /** Presentation label, independent of filename/path. */
  displayName?: string | undefined;
  id: string;
  name: string;
  type: 'file' | 'directory';
  fileType?: FileType | undefined;
  docType?: string | undefined;
  parentId: string | null;
  path: string;
  createdAt: number;
  updatedAt: number;
  size?: number | undefined;
  sortOrder?: number | undefined;
  /** Gateway trigger code: G/P/U/D (HTTP), T (timer), M (message), S (submodule). */
  apiTaskType?: string | undefined;
  hasSwaggerDoc?: boolean | undefined;
  syncStatus?: WorkspaceFileSyncStatus | undefined;
  localRevision?: number | undefined;
  remoteNodeRevision?: string | undefined;
  remoteContentRevision?: string | undefined;
  contentCached?: boolean | undefined;
}

export type FileContent = PageSchema | Record<string, unknown> | string;

export interface FSTreeNode {
  remoteModuleId?: string | undefined;
  remoteId?: string | undefined;
  id: string;
  name: string;
  type: 'file' | 'directory';
  fileType?: FileType | undefined;
  docType?: string | undefined;
  path: string;
  updatedAt?: number | undefined;
  /** Gateway trigger code: G/P/U/D (HTTP), T (timer), M (message), S (submodule). */
  apiTaskType?: string | undefined;
  hasSwaggerDoc?: boolean | undefined;
  syncStatus?: WorkspaceFileSyncStatus | undefined;
  localRevision?: number | undefined;
  remoteNodeRevision?: string | undefined;
  remoteContentRevision?: string | undefined;
  contentCached?: boolean | undefined;
  children?: FSTreeNode[] | undefined;
}

// ---------------------------------------------------------------------------
// Legacy flat file metadata (kept for backward compatibility)
// ---------------------------------------------------------------------------

export interface FileMetadata {
  id: string;
  name: string;
  updatedAt: number;
  size?: number;
}

export interface FileStorageAdapter {
  list(): Promise<FileMetadata[]>;
  read(fileId: string): Promise<PageSchema>;
  write(fileId: string, schema: PageSchema): Promise<void>;
  saveAs?(name: string, schema: PageSchema): Promise<string>;
  delete?(fileId: string): Promise<void>;
}

interface StoredFileRecord {
  metadata: FileMetadata;
  schema: PageSchema;
}

function cloneSchema<T>(value: T): T {
  if (typeof structuredClone === 'function') {
    return structuredClone(value);
  }
  return JSON.parse(JSON.stringify(value)) as T;
}

function createFileId(name: string): string {
  const normalized = name
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9\-_.]+/g, '-')
    .replace(/^-+|-+$/g, '');
  const base = normalized.length > 0 ? normalized : 'page';
  return `${base}-${Date.now()}`;
}

export class MemoryFileStorageAdapter implements FileStorageAdapter {
  private readonly files = new Map<string, StoredFileRecord>();

  async list(): Promise<FileMetadata[]> {
    return Array.from(this.files.values()).map((record) => record.metadata);
  }

  async read(fileId: string): Promise<PageSchema> {
    const record = this.files.get(fileId);
    if (!record) {
      throw createEditorCoreDisplayError(`File not found: ${fileId}`, 'fs.fileNotFound', {
        fileId: fileId,
      });
    }
    return cloneSchema(record.schema);
  }

  async write(fileId: string, schema: PageSchema): Promise<void> {
    const nextSchema = cloneSchema(schema);
    const now = Date.now();
    const size = JSON.stringify(nextSchema).length;
    const metadata: FileMetadata = {
      id: fileId,
      name: nextSchema.name ?? fileId,
      updatedAt: now,
      size,
    };
    const nextRecord: StoredFileRecord = { metadata, schema: nextSchema };
    this.files.set(fileId, nextRecord);
  }

  async saveAs(name: string, schema: PageSchema): Promise<string> {
    const fileId = createFileId(name);
    const nextSchema: PageSchema = {
      ...cloneSchema(schema),
      name,
    };
    await this.write(fileId, nextSchema);
    return fileId;
  }

  async delete(fileId: string): Promise<void> {
    this.files.delete(fileId);
  }
}
