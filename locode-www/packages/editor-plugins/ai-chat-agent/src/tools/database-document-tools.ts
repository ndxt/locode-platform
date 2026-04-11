import type { PluginContext, PluginFileSystemService } from '@shenbi/editor-plugin-api';
import { setJsonPathValue } from './json-path';
import type { AgentTool } from './types';
import { normalizeDatabaseDocumentContent } from './database-document-contract';
import type { DatabaseERDocument } from '../../../database-er/src/types';

export interface DatabaseDocumentFile {
  fileId: string;
  name: string;
  path: string;
  docType: 'model';
  storageFileType: 'db';
}

type DatabaseFileCache = Map<string, DatabaseDocumentFile>;

interface FileOptionLike {
  label?: string;
  path?: string;
  rawValue?: string;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function requireFilesystem(context: PluginContext): PluginFileSystemService {
  if (!context.filesystem) {
    throw new Error('Plugin filesystem service is unavailable');
  }
  return context.filesystem;
}

async function listDatabaseDocuments(
  context: PluginContext,
  cache?: DatabaseFileCache,
): Promise<DatabaseDocumentFile[]> {
  const options = (requireFilesystem(context).queryFileOptions?.('db') ?? []) as FileOptionLike[];
  const discovered = options
    .filter(
      (option): option is Required<Pick<FileOptionLike, 'label' | 'rawValue'>> & FileOptionLike =>
        typeof option.label === 'string' && typeof option.rawValue === 'string',
    )
    .map((option) => ({
      fileId: option.rawValue,
      name: option.label,
      path: option.path ?? `db.${option.rawValue}`,
      docType: 'model' as const,
      storageFileType: 'db' as const,
    }))
    .sort((left, right) => left.name.localeCompare(right.name));

  const merged = new Map<string, DatabaseDocumentFile>();
  for (const file of discovered) {
    merged.set(file.fileId, file);
    cache?.set(file.fileId, file);
  }
  if (cache) {
    for (const file of cache.values()) {
      if (!merged.has(file.fileId)) {
        merged.set(file.fileId, file);
      }
    }
  }

  return Array.from(merged.values()).sort((left, right) => left.name.localeCompare(right.name));
}

async function readDatabaseDocument(
  context: PluginContext,
  identifier: string,
  cache?: DatabaseFileCache,
): Promise<{ file: DatabaseDocumentFile; content: DatabaseERDocument }> {
  const files = await listDatabaseDocuments(context, cache);
  const normalizedIdentifier = identifier.trim();
  const file = files.find(
    (candidate) => candidate.fileId === normalizedIdentifier || candidate.name === normalizedIdentifier,
  );
  if (!file) {
    throw new Error(`Database document not found: ${identifier}`);
  }
  const content = await requireFilesystem(context).readFile(file.fileId);
  if (!isRecord(content)) {
    throw new Error(`Database document ${file.name} must be a JSON object`);
  }
  return {
    file,
    content: normalizeDatabaseDocumentContent(content, file.name),
  };
}

export function createDatabaseDocumentTools(context: PluginContext): AgentTool[] {
  const fileCache: DatabaseFileCache = new Map();

  return [
    {
      name: 'list_database_documents',
      description: 'List real db documents available to model tasks.',
      inputSchema: '{}',
      async execute() {
        const files = await listDatabaseDocuments(context, fileCache);
        return {
          summary:
            files.length > 0
              ? `Found ${files.length} database document(s)`
              : 'No database documents found',
          output: {
            files,
          },
        };
      },
    },
    {
      name: 'read_database_document',
      description: 'Read a real db document by fileId or name.',
      inputSchema: '{ "fileId": "..." } or { "name": "..." }',
      async execute(input) {
        const identifier =
          typeof input.fileId === 'string'
            ? input.fileId
            : typeof input.name === 'string'
              ? input.name
              : '';
        if (!identifier) {
          throw new Error('read_database_document requires fileId or name');
        }
        const result = await readDatabaseDocument(context, identifier, fileCache);
        return {
          summary: `Read ${result.file.name}`,
          output: result,
        };
      },
    },
    {
      name: 'replace_database_document',
      description: 'Replace the full content of a real db document with a DatabaseERDocument object.',
      inputSchema: '{ "fileId": "..." | "name": "...", "content": { ... } }',
      async execute(input) {
        const identifier =
          typeof input.fileId === 'string'
            ? input.fileId
            : typeof input.name === 'string'
              ? input.name
              : '';
        if (!identifier) {
          throw new Error('replace_database_document requires fileId or name');
        }
        if (!isRecord(input.content)) {
          throw new Error('replace_database_document content must be a JSON object');
        }
        const { file } = await readDatabaseDocument(context, identifier, fileCache);
        const content = normalizeDatabaseDocumentContent(input.content, file.name);
        await requireFilesystem(context).writeFile(file.fileId, content as unknown as Record<string, unknown>);
        return {
          summary: `Replaced ${file.name}`,
          output: {
            file,
          },
        };
      },
    },
    {
      name: 'modify_database_document',
      description: 'Update one JSON path in a real db document, then validate it as DatabaseERDocument.',
      inputSchema:
        '{ "fileId": "..." | "name": "...", "path": "$.field" | "/field/0", "value": <json value> }',
      async execute(input) {
        const identifier =
          typeof input.fileId === 'string'
            ? input.fileId
            : typeof input.name === 'string'
              ? input.name
              : '';
        const path = typeof input.path === 'string' ? input.path : '';
        if (!identifier) {
          throw new Error('modify_database_document requires fileId or name');
        }
        if (!path) {
          throw new Error('modify_database_document requires path');
        }
        const { file, content } = await readDatabaseDocument(context, identifier, fileCache);
        const nextContent = normalizeDatabaseDocumentContent(
          setJsonPathValue(content as unknown as Record<string, unknown>, path, input.value),
          file.name,
        );
        await requireFilesystem(context).writeFile(file.fileId, nextContent as unknown as Record<string, unknown>);
        return {
          summary: `Updated ${file.name} at ${path}`,
          output: {
            file,
            path,
          },
        };
      },
    },
  ];
}
