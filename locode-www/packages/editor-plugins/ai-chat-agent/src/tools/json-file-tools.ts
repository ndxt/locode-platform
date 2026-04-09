import type { PluginContext, PluginFileSystemService } from '@shenbi/editor-plugin-api';
import type { AgentSummaryFileChange } from '../agent/types';
import { setJsonPathValue } from './json-path';
import type { AgentTool, AgentToolInteractions } from './types';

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

function requireCommandService(context: PluginContext) {
  if (!context.commands?.execute) {
    throw new Error('Plugin command service is unavailable');
  }
  return context.commands;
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
  fileIdentifier: string,
): Promise<{ meta: SupportedJsonFile; content: Record<string, unknown> }> {
  const files = await listSupportedFiles(context);
  const normalizedIdentifier = fileIdentifier.trim();
  const meta = files.find((file) => file.fileId === normalizedIdentifier || file.name === normalizedIdentifier);
  if (!meta) {
    throw new Error(`Supported txt JSON document not found: ${fileIdentifier}`);
  }
  const content = await requireFilesystem(context).readFile(meta.fileId);
  return { meta, content };
}

function normalizeFileIdentifiers(input: Record<string, unknown>): string[] {
  const identifiers = [
    typeof input.fileId === 'string' ? input.fileId : '',
    typeof input.name === 'string' ? input.name : '',
    ...(Array.isArray(input.fileIds) ? input.fileIds.filter((value): value is string => typeof value === 'string') : []),
    ...(Array.isArray(input.names) ? input.names.filter((value): value is string => typeof value === 'string') : []),
  ]
    .map((value) => value.trim())
    .filter(Boolean);

  return Array.from(new Set(identifiers));
}

async function resolveSupportedFiles(
  context: PluginContext,
  input: Record<string, unknown>,
): Promise<SupportedJsonFile[]> {
  const identifiers = normalizeFileIdentifiers(input);
  if (identifiers.length === 0) {
    throw new Error('delete_json_file requires fileId, name, fileIds, or names');
  }

  const files = await listSupportedFiles(context);
  const resolved = identifiers.map((identifier) => {
    const matched = files.find((file) => file.fileId === identifier || file.name === identifier);
    if (!matched) {
      throw new Error(`Supported txt JSON document not found: ${identifier}`);
    }
    return matched;
  });

  return resolved
    .filter((file, index, list) => list.findIndex((candidate) => candidate.fileId === file.fileId) === index)
    .sort((left, right) => left.name.localeCompare(right.name));
}

function toSummaryFileChange(file: SupportedJsonFile): AgentSummaryFileChange {
  return {
    fileId: file.fileId,
    name: file.name,
    docType: file.docType,
    change: 'deleted',
  };
}

export function createJsonFileTools(
  context: PluginContext,
  interactions?: AgentToolInteractions,
): AgentTool[] {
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
      inputSchema: '{ "fileId": "..." } or { "name": "...page.json.txt" }',
      async execute(input) {
        const fileIdentifier = typeof input.fileId === 'string'
          ? input.fileId
          : (typeof input.name === 'string' ? input.name : '');
        if (!fileIdentifier) {
          throw new Error('read_json requires fileId or name');
        }
        const { meta, content } = await readSupportedFile(context, fileIdentifier);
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
        const existing = (await listSupportedFiles(context)).find((file) => file.name === fileName);
        if (existing) {
          throw new Error(`Supported txt JSON document already exists: ${fileName}. Use replace_json or modify_json instead.`);
        }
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
      name: 'delete_json_file',
      description: 'Delete one or more supported JSON txt documents after in-chat user confirmation.',
      inputSchema:
        '{ "fileId": "..." } or { "name": "...json.txt" } or { "fileIds": ["..."] } or { "names": ["...json.txt"] }',
      async execute(input) {
        const files = await resolveSupportedFiles(context, input);
        if (!interactions?.requestDeleteConfirmation) {
          throw new Error('Delete confirmation interaction is unavailable');
        }

        const confirmation = await interactions.requestDeleteConfirmation(files.map(toSummaryFileChange));
        if (confirmation.outcome !== 'confirmed') {
          return {
            summary: '用户已取消删除',
            output: {
              files: [],
              cancelled: true,
              confirmationMessageId: confirmation.messageId,
            },
          };
        }

        const commands = requireCommandService(context);
        for (const file of files) {
          await commands.execute('fs.deleteNode', { nodeId: file.fileId });
        }

        return {
          summary: files.length === 1 ? `已删除 ${files[0]?.name}` : `已删除 ${files.length} 个文档`,
          output: {
            files,
            cancelled: false,
            confirmationMessageId: confirmation.messageId,
          },
        };
      },
    },
    {
      name: 'replace_json',
      description: 'Replace the full JSON content of a supported txt document.',
      inputSchema: '{ "fileId": "...", "content": { ... } } or { "name": "...", "content": { ... } }',
      async execute(input) {
        const fileIdentifier = typeof input.fileId === 'string'
          ? input.fileId
          : (typeof input.name === 'string' ? input.name : '');
        const content = input.content;
        if (!fileIdentifier) {
          throw new Error('replace_json requires fileId or name');
        }
        if (!content || typeof content !== 'object' || Array.isArray(content)) {
          throw new Error('replace_json content must be a JSON object');
        }
        const { meta } = await readSupportedFile(context, fileIdentifier);
        await requireFilesystem(context).writeFile(meta.fileId, content as Record<string, unknown>);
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
      inputSchema:
        '{ "fileId": "...", "path": "$.field" | "/field/0", "value": <json value> } or { "name": "...", ... }',
      async execute(input) {
        const fileIdentifier = typeof input.fileId === 'string'
          ? input.fileId
          : (typeof input.name === 'string' ? input.name : '');
        const path = typeof input.path === 'string' ? input.path : '';
        if (!fileIdentifier) {
          throw new Error('modify_json requires fileId or name');
        }
        if (!path) {
          throw new Error('modify_json requires path');
        }
        const { meta, content } = await readSupportedFile(context, fileIdentifier);
        const nextContent = setJsonPathValue(content, path, input.value);
        await requireFilesystem(context).writeFile(meta.fileId, nextContent);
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
