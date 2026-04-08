import type { PluginContext, PluginFileSystemService } from '@shenbi/editor-plugin-api';
import { setJsonPathValue } from './json-path';
import type { AgentTool } from './types';

export type SupportedDocType = 'page' | 'api' | 'model';

export interface SupportedJsonFile {
  fileId: string;
  name: string;
  path: string;
  docType: SupportedDocType;
  parentId?: string;
}

const DOC_SUFFIXES: Record<SupportedDocType, string> = {
  page: '.page.json.txt',
  api: '.api.json.txt',
  model: '.model.json.txt',
};

interface FileOptionLike {
  label?: string;
  path?: string;
  rawValue?: string;
  parentId?: string;
}

function requireFilesystem(context: PluginContext): PluginFileSystemService {
  if (!context.filesystem) {
    throw new Error('Plugin filesystem service is unavailable');
  }
  return context.filesystem;
}

function inferDocType(name: string): SupportedDocType | null {
  if (name.endsWith(DOC_SUFFIXES.page)) {
    return 'page';
  }
  if (name.endsWith(DOC_SUFFIXES.api)) {
    return 'api';
  }
  if (name.endsWith(DOC_SUFFIXES.model)) {
    return 'model';
  }
  return null;
}

function sanitizeBaseName(baseName: string, docType: SupportedDocType): string {
  const normalized = baseName
    .trim()
    .replace(/[\\/:*?"<>|]+/g, '-')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '');
  return normalized || `untitled-${docType}`;
}

async function listSupportedFiles(context: PluginContext): Promise<SupportedJsonFile[]> {
  const filesystem = requireFilesystem(context);
  const options = filesystem.queryFileOptions?.('db') ?? [];

  return (options as FileOptionLike[])
    .map((option) => {
      const name = option.label ?? '';
      const docType = inferDocType(name);
      if (!option.rawValue || !docType) {
        return null;
      }
      return {
        fileId: option.rawValue,
        name,
        path: option.path ?? `db.${option.rawValue}`,
        docType,
        ...(option.parentId ? { parentId: option.parentId } : {}),
      } satisfies SupportedJsonFile;
    })
    .filter((item): item is SupportedJsonFile => item !== null)
    .sort((left, right) => left.name.localeCompare(right.name));
}

async function readSupportedFile(
  context: PluginContext,
  fileId: string,
): Promise<{ meta: SupportedJsonFile; content: Record<string, unknown> }> {
  const files = await listSupportedFiles(context);
  const meta = files.find((file) => file.fileId === fileId);
  if (!meta) {
    throw new Error(`Supported txt JSON document not found: ${fileId}`);
  }
  const content = await requireFilesystem(context).readFile(fileId);
  return { meta, content };
}

export function createJsonFileTools(context: PluginContext): AgentTool[] {
  return [
    {
      name: 'list_files',
      description: 'List supported .page.json.txt, .api.json.txt, and .model.json.txt db files.',
      inputSchema: '{ "docType"?: "page" | "api" | "model" }',
      async execute(input) {
        const requestedType =
          input.docType === 'page' || input.docType === 'api' || input.docType === 'model'
            ? input.docType
            : undefined;
        const files = await listSupportedFiles(context);
        const filtered = requestedType ? files.filter((file) => file.docType === requestedType) : files;
        return {
          summary:
            filtered.length > 0
              ? `Found ${filtered.length} supported file(s)`
              : 'No supported txt JSON files found',
          output: {
            files: filtered,
          },
        };
      },
    },
    {
      name: 'read_json',
      description: 'Read a supported JSON txt document by fileId.',
      inputSchema: '{ "fileId": "..." }',
      async execute(input) {
        const fileId = typeof input.fileId === 'string' ? input.fileId : '';
        if (!fileId) {
          throw new Error('read_json requires fileId');
        }
        const { meta, content } = await readSupportedFile(context, fileId);
        return {
          summary: `Read ${meta.name}`,
          output: {
            file: meta,
            content,
          },
        };
      },
    },
    {
      name: 'create_json_file',
      description: 'Create a new supported JSON txt document as a db file.',
      inputSchema:
        '{ "docType": "page" | "api" | "model", "baseName": "...", "parentId"?: "...", "content": { ... } }',
      async execute(input) {
        const docType =
          input.docType === 'page' || input.docType === 'api' || input.docType === 'model'
            ? input.docType
            : null;
        if (!docType) {
          throw new Error('create_json_file requires docType');
        }
        const baseName = typeof input.baseName === 'string' ? input.baseName : '';
        const content = input.content;
        if (!content || typeof content !== 'object' || Array.isArray(content)) {
          throw new Error('create_json_file content must be a JSON object');
        }
        const safeBaseName = sanitizeBaseName(baseName, docType);
        const fileName = `${safeBaseName}.${docType}.json.txt`;
        const fileId = await requireFilesystem(context).createFile(
          fileName,
          'db',
          content as Record<string, unknown>,
          typeof input.parentId === 'string' ? input.parentId : undefined,
        );
        return {
          summary: `Created ${fileName}`,
          output: {
            file: {
              fileId,
              name: fileName,
              docType,
            },
          },
        };
      },
    },
    {
      name: 'replace_json',
      description: 'Replace the full JSON content of a supported txt document.',
      inputSchema: '{ "fileId": "...", "content": { ... } }',
      async execute(input) {
        const fileId = typeof input.fileId === 'string' ? input.fileId : '';
        const content = input.content;
        if (!fileId) {
          throw new Error('replace_json requires fileId');
        }
        if (!content || typeof content !== 'object' || Array.isArray(content)) {
          throw new Error('replace_json content must be a JSON object');
        }
        const { meta } = await readSupportedFile(context, fileId);
        await requireFilesystem(context).writeFile(fileId, content as Record<string, unknown>);
        return {
          summary: `Replaced ${meta.name}`,
          output: {
            file: meta,
          },
        };
      },
    },
    {
      name: 'modify_json',
      description: 'Update one JSON path in a supported txt document.',
      inputSchema: '{ "fileId": "...", "path": "$.field" | "/field/0", "value": <json value> }',
      async execute(input) {
        const fileId = typeof input.fileId === 'string' ? input.fileId : '';
        const path = typeof input.path === 'string' ? input.path : '';
        if (!fileId) {
          throw new Error('modify_json requires fileId');
        }
        if (!path) {
          throw new Error('modify_json requires path');
        }
        const { meta, content } = await readSupportedFile(context, fileId);
        const nextContent = setJsonPathValue(content, path, input.value);
        await requireFilesystem(context).writeFile(fileId, nextContent);
        return {
          summary: `Updated ${meta.name} at ${path}`,
          output: {
            file: meta,
            path,
          },
        };
      },
    },
  ];
}

export function getSupportedDocSuffixes(): string[] {
  return Object.values(DOC_SUFFIXES);
}
