import type { PluginContext, PluginFileSystemService } from '@shenbi/editor-plugin-api';
import {
  applyJsonPatchOperations,
  setJsonPathValue,
  type JsonPatchOperationType,
} from './json-path';
import type { AgentTool } from './types';

export type SupportedDocType = 'page' | 'api' | 'model';

export interface SupportedJsonFile {
  fileId: string;
  name: string;
  path: string;
  docType: SupportedDocType;
  parentId?: string;
  storageFileType: 'page' | 'api' | 'db';
  storageName: string;
}

const DOC_CONFIG: Record<SupportedDocType, { suffix: string; fileType: 'page' | 'api' | 'db' }> =
  {
  page: { suffix: '.page.json', fileType: 'page' },
  api: { suffix: '.api.json', fileType: 'api' },
  model: { suffix: '.model.json.txt', fileType: 'db' },
  };

interface FileOptionLike {
  label?: string;
  path?: string;
  rawValue?: string;
  parentId?: string;
}

type SupportedFileCache = Map<string, SupportedJsonFile>;

interface PatchJsonOperationInput {
  op: JsonPatchOperationType;
  path: string;
  value?: unknown;
  oldValue?: unknown;
}

interface NormalizedGatewayNode extends Record<string, unknown> {
  id: string;
  kind: string;
  label: string;
  position: {
    x: number;
    y: number;
  };
  config: Record<string, unknown>;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function createGeneratedNodeId(componentType: string, usedIds: Set<string>): string {
  const normalized =
    componentType
      .trim()
      .replace(/[^a-zA-Z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .toLowerCase() || 'node';

  let candidate = '';
  do {
    const randomSuffix =
      typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
        ? crypto.randomUUID().slice(0, 8)
        : Math.random().toString(36).slice(2, 10);
    candidate = `${normalized}-${randomSuffix}`;
  } while (usedIds.has(candidate));

  usedIds.add(candidate);
  return candidate;
}

function isTableColumnLike(value: unknown): value is Record<string, unknown> {
  if (!isRecord(value)) {
    return false;
  }

  return ['title', 'dataIndex', 'key', 'render', 'editRender'].some((key) =>
    Object.prototype.hasOwnProperty.call(value, key),
  );
}

function normalizeTableColumnsValue(value: unknown): Record<string, unknown>[] | undefined {
  if (Array.isArray(value)) {
    return value.filter(isRecord);
  }

  return isTableColumnLike(value) ? [value] : undefined;
}

function extractColumnsFromTableChildren(value: unknown): {
  columns: Record<string, unknown>[];
  children: unknown[] | undefined;
} {
  if (isRecord(value) && typeof value.component !== 'string') {
    const columns: Record<string, unknown>[] = [];
    const wrappedColumns = normalizeTableColumnsValue(value.columns);
    if (wrappedColumns) {
      columns.push(...wrappedColumns);
    }

    const directColumnCandidate = Object.fromEntries(
      Object.entries(value).filter(([key]) => key !== 'columns'),
    );
    if (isTableColumnLike(directColumnCandidate)) {
      columns.push(directColumnCandidate);
    }

    return { columns, children: undefined };
  }

  if (!Array.isArray(value)) {
    return { columns: [], children: undefined };
  }

  const columns: Record<string, unknown>[] = [];
  const children: unknown[] = [];

  value.forEach((child) => {
    if (child == null) {
      return;
    }

    if (isRecord(child) && typeof child.component !== 'string') {
      const wrappedColumns = normalizeTableColumnsValue(child.columns);
      if (wrappedColumns) {
        columns.push(...wrappedColumns);
      }

      const directColumnCandidate = Object.fromEntries(
        Object.entries(child).filter(([key]) => key !== 'columns'),
      );
      if (isTableColumnLike(directColumnCandidate)) {
        columns.push(directColumnCandidate);
        return;
      }

      if (wrappedColumns) {
        return;
      }
    }

    children.push(child);
  });

  return {
    columns,
    children: children.length > 0 ? children : undefined,
  };
}

function normalizePageSchemaNodeIds<T>(value: T, usedIds: Set<string>): T {
  if (Array.isArray(value)) {
    return value.map((item) => normalizePageSchemaNodeIds(item, usedIds)) as T;
  }

  if (!value || typeof value !== 'object') {
    return value;
  }

  const record = value as Record<string, unknown>;
  const normalizedEntries = Object.entries(record).map(([key, child]) => [
    key,
    normalizePageSchemaNodeIds(child, usedIds),
  ]);
  const normalizedRecord = Object.fromEntries(normalizedEntries) as Record<string, unknown>;

  if (typeof normalizedRecord.component === 'string') {
    if (normalizedRecord.component === 'Table') {
      let columns = normalizeTableColumnsValue(normalizedRecord.columns);

      if (isRecord(normalizedRecord.props)) {
        const nextProps = { ...normalizedRecord.props };
        const propColumns = normalizeTableColumnsValue(nextProps.columns);
        if (!columns && propColumns) {
          columns = propColumns;
        }
        if (Object.prototype.hasOwnProperty.call(nextProps, 'columns')) {
          delete nextProps.columns;
        }
        normalizedRecord.props = nextProps;
      }

      const extracted = extractColumnsFromTableChildren(normalizedRecord.children);
      if (extracted.columns.length > 0) {
        columns = [...(columns ?? []), ...extracted.columns];
      }

      if (columns && columns.length > 0) {
        normalizedRecord.columns = columns;
      } else {
        delete normalizedRecord.columns;
      }

      if (extracted.children) {
        normalizedRecord.children = extracted.children;
      } else {
        delete normalizedRecord.children;
      }
    }

    const existingId =
      typeof normalizedRecord.id === 'string' ? normalizedRecord.id.trim() : '';

    if (existingId && !usedIds.has(existingId)) {
      usedIds.add(existingId);
      normalizedRecord.id = existingId;
    } else {
      normalizedRecord.id = createGeneratedNodeId(normalizedRecord.component, usedIds);
    }
  }

  return normalizedRecord as T;
}

function normalizePageSchemaContent(content: Record<string, unknown>): Record<string, unknown> {
  return normalizePageSchemaNodeIds(content, new Set<string>());
}

function sanitizeGatewayId(value: string): string {
  return value
    .trim()
    .replace(/[^a-zA-Z0-9_-]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '');
}

function mapGatewayHttpMethodToTaskType(value: unknown): 'G' | 'P' | 'U' | 'D' | 'T' | 'M' | 'S' {
  const method = typeof value === 'string' ? value.trim().toUpperCase() : '';
  switch (method) {
    case 'POST':
      return 'P';
    case 'PUT':
    case 'PATCH':
      return 'U';
    case 'DELETE':
      return 'D';
    default:
      return 'G';
  }
}

function createGatewayDocumentRepairHint(baseName: string): string {
  return JSON.stringify(
    {
      id: sanitizeGatewayId(baseName) || 'gateway-task',
      name: baseName || 'gatewayTask',
      type: 'api-gateway',
      meta: {
        taskType: 'G',
        routeUrl: '/example/path',
        requestBodyType: 'obj',
        exitWhenError: false,
        logLevel: 1,
      },
      nodes: [
        {
          id: 'node-start',
          kind: 'start',
          label: '开始',
          position: { x: 80, y: 180 },
          config: { httpMethod: 'GET', path: '/example/path' },
        },
        {
          id: 'node-query',
          kind: 'query',
          label: '查询数据',
          position: { x: 320, y: 180 },
          config: { tableId: 'table-id', queryType: 'list' },
        },
        {
          id: 'node-end',
          kind: 'end',
          label: '结束',
          position: { x: 560, y: 180 },
          config: { resultType: 'data', returnData: '{{ query.result }}' },
        },
      ],
      edges: [
        {
          id: 'edge-start-query',
          source: 'node-start',
          sourceHandle: 'next',
          target: 'node-query',
          targetHandle: 'input',
        },
        {
          id: 'edge-query-end',
          source: 'node-query',
          sourceHandle: 'result',
          target: 'node-end',
          targetHandle: 'input',
        },
      ],
    },
    null,
    2,
  );
}

function normalizeGatewayDocumentContent(content: Record<string, unknown>): Record<string, unknown> {
  const inferredBaseName =
    typeof content.name === 'string' && content.name.trim()
      ? content.name.trim()
      : typeof content.id === 'string' && content.id.trim()
        ? content.id.trim()
        : 'gatewayTask';

  if (Object.prototype.hasOwnProperty.call(content, 'interfaces')) {
    throw new Error(
      [
        'Legacy mock api payload with "interfaces" is no longer supported.',
        'API documents must be real GatewayDocumentSchema objects with type "api-gateway", meta, nodes, and edges.',
        `Gateway skeleton example:\n${createGatewayDocumentRepairHint(inferredBaseName)}`,
      ].join('\n'),
    );
  }

  const id =
    typeof content.id === 'string' && content.id.trim()
      ? content.id.trim()
      : sanitizeGatewayId(inferredBaseName);
  const name =
    typeof content.name === 'string' && content.name.trim() ? content.name.trim() : id;
  const type = typeof content.type === 'string' ? content.type.trim() : '';
  if (type !== 'api-gateway') {
    throw new Error(
      `GatewayDocumentSchema.type must be "api-gateway". Gateway skeleton example:\n${createGatewayDocumentRepairHint(name)}`,
    );
  }

  if (!Array.isArray(content.nodes)) {
    throw new Error(
      `GatewayDocumentSchema.nodes must be an array. Gateway skeleton example:\n${createGatewayDocumentRepairHint(name)}`,
    );
  }
  if (!Array.isArray(content.edges)) {
    throw new Error(
      `GatewayDocumentSchema.edges must be an array. Gateway skeleton example:\n${createGatewayDocumentRepairHint(name)}`,
    );
  }

  const nodes: NormalizedGatewayNode[] = content.nodes.map((node, index) => {
    if (!isRecord(node)) {
      throw new Error(`GatewayDocumentSchema.nodes[${index}] must be an object`);
    }
    const nodeId = typeof node.id === 'string' ? node.id.trim() : '';
    if (!nodeId) {
      throw new Error(`GatewayDocumentSchema.nodes[${index}].id must be a non-empty string`);
    }
    const nodeKind = typeof node.kind === 'string' ? node.kind.trim() : '';
    if (!nodeKind) {
      throw new Error(`GatewayDocumentSchema.nodes[${index}].kind must be a non-empty string`);
    }
    if (!isRecord(node.position)) {
      throw new Error(`GatewayDocumentSchema.nodes[${index}].position must be an object`);
    }
    const positionX = node.position.x;
    const positionY = node.position.y;
    if (typeof positionX !== 'number' || typeof positionY !== 'number') {
      throw new Error(
        `GatewayDocumentSchema.nodes[${index}].position must include numeric x and y`,
      );
    }
    const nodeConfig = isRecord(node.config) ? node.config : null;
    if (!nodeConfig) {
      throw new Error(`GatewayDocumentSchema.nodes[${index}].config must be an object`);
    }
    const label = typeof node.label === 'string' && node.label.trim() ? node.label.trim() : nodeKind;
    return {
      ...node,
      id: nodeId,
      kind: nodeKind,
      label,
      position: { x: positionX, y: positionY },
      config: nodeConfig,
    };
  });

  const edges = content.edges.map((edge, index) => {
    if (!isRecord(edge)) {
      throw new Error(`GatewayDocumentSchema.edges[${index}] must be an object`);
    }
    for (const field of ['id', 'source', 'sourceHandle', 'target', 'targetHandle'] as const) {
      if (typeof edge[field] !== 'string' || !(edge[field] as string).trim()) {
        throw new Error(
          `GatewayDocumentSchema.edges[${index}].${field} must be a non-empty string`,
        );
      }
    }
    return edge;
  });

  const startNode = nodes.find((node) => node.kind === 'start');
  const startConfig = startNode && isRecord(startNode.config) ? startNode.config : {};
  const metaCandidate = isRecord(content.meta) ? content.meta : {};
  const routeUrl =
    typeof metaCandidate.routeUrl === 'string' && metaCandidate.routeUrl.trim()
      ? metaCandidate.routeUrl.trim()
      : typeof startConfig.path === 'string' && startConfig.path.trim()
        ? startConfig.path.trim()
        : '/';
  const taskType =
    typeof metaCandidate.taskType === 'string' && metaCandidate.taskType.trim()
      ? metaCandidate.taskType.trim()
      : mapGatewayHttpMethodToTaskType(startConfig.httpMethod);

  return {
    ...content,
    id,
    name,
    type: 'api-gateway',
    nodes,
    edges,
    meta: {
      taskType,
      routeUrl,
      requestBodyType:
        typeof metaCandidate.requestBodyType === 'string' && metaCandidate.requestBodyType.trim()
          ? metaCandidate.requestBodyType.trim()
          : 'obj',
      exitWhenError:
        typeof metaCandidate.exitWhenError === 'boolean' ? metaCandidate.exitWhenError : false,
      logLevel: typeof metaCandidate.logLevel === 'number' ? metaCandidate.logLevel : 1,
      ...(typeof metaCandidate.taskCron === 'string' ? { taskCron: metaCandidate.taskCron } : {}),
      ...(typeof metaCandidate.optDesc === 'string' ? { optDesc: metaCandidate.optDesc } : {}),
      ...(typeof metaCandidate.apiTag === 'string' ? { apiTag: metaCandidate.apiTag } : {}),
      ...(typeof metaCandidate.fakeData === 'string' ? { fakeData: metaCandidate.fakeData } : {}),
    },
  };
}

function normalizeContentForDocType(
  docType: SupportedDocType,
  content: Record<string, unknown>,
): Record<string, unknown> {
  if (docType === 'page') {
    return normalizePageSchemaContent(content);
  }
  if (docType === 'api') {
    return normalizeGatewayDocumentContent(content);
  }
  return content;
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

function getDocSuffix(docType: SupportedDocType): string {
  return DOC_CONFIG[docType].suffix;
}

function ensureDisplayName(name: string, docType: SupportedDocType): string {
  const suffix = getDocSuffix(docType);
  return name.endsWith(suffix) ? name : `${name}${suffix}`;
}

function stripDisplaySuffix(name: string, docType: SupportedDocType): string {
  const suffix = getDocSuffix(docType);
  return name.endsWith(suffix) ? name.slice(0, -suffix.length) : name;
}

function inferDocType(name: string): SupportedDocType | null {
  if (name.endsWith(getDocSuffix('page'))) {
    return 'page';
  }
  if (name.endsWith(getDocSuffix('api'))) {
    return 'api';
  }
  if (name.endsWith(getDocSuffix('model'))) {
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

async function listSupportedFiles(
  context: PluginContext,
  cache?: SupportedFileCache,
): Promise<SupportedJsonFile[]> {
  const filesystem = requireFilesystem(context);
  const discovered = (Object.keys(DOC_CONFIG) as SupportedDocType[])
    .flatMap((requestedDocType) => {
      const config = DOC_CONFIG[requestedDocType];
      return (filesystem.queryFileOptions?.(config.fileType) ?? []).map((option) => ({
        option: option as FileOptionLike,
        requestedDocType,
      }));
    })
    .map(({ option, requestedDocType }) => {
      const optionLabel = option.label ?? '';
      const docType =
        DOC_CONFIG[requestedDocType].fileType === 'db' ? inferDocType(optionLabel) : requestedDocType;
      if (!option.rawValue || !docType) {
        return null;
      }
      const storageName =
        DOC_CONFIG[docType].fileType === 'page'
          ? stripDisplaySuffix(optionLabel, docType)
          : optionLabel;
      const name = ensureDisplayName(storageName, docType);
      return {
        fileId: option.rawValue,
        name,
        path: option.path ?? `${DOC_CONFIG[docType].fileType}.${option.rawValue}`,
        docType,
        storageFileType: DOC_CONFIG[docType].fileType,
        storageName,
        ...(option.parentId ? { parentId: option.parentId } : {}),
      } satisfies SupportedJsonFile;
    })
    .filter((item): item is SupportedJsonFile => item !== null)
    .sort((left, right) => left.name.localeCompare(right.name));

  const merged = new Map<string, SupportedJsonFile>();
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

async function readSupportedFile(
  context: PluginContext,
  fileIdentifier: string,
  cache?: SupportedFileCache,
): Promise<{ meta: SupportedJsonFile; content: Record<string, unknown> }> {
  const files = await listSupportedFiles(context, cache);
  const normalizedIdentifier = fileIdentifier.trim();
  const meta = files.find(
    (file) =>
      file.fileId === normalizedIdentifier ||
      file.name === normalizedIdentifier ||
      file.storageName === normalizedIdentifier,
  );
  if (!meta) {
    throw new Error(`Supported JSON document not found: ${fileIdentifier}`);
  }
  const content = await requireFilesystem(context).readFile(meta.fileId);
  return { meta, content };
}

function normalizeFileIdentifiers(input: Record<string, unknown>): string[] {
  const identifiers = [
    typeof input.fileId === 'string' ? input.fileId : '',
    typeof input.name === 'string' ? input.name : '',
    ...(Array.isArray(input.fileIds)
      ? input.fileIds.filter((value): value is string => typeof value === 'string')
      : []),
    ...(Array.isArray(input.names)
      ? input.names.filter((value): value is string => typeof value === 'string')
      : []),
  ]
    .map((value) => value.trim())
    .filter(Boolean);

  return Array.from(new Set(identifiers));
}

async function resolveSupportedFiles(
  context: PluginContext,
  input: Record<string, unknown>,
  cache?: SupportedFileCache,
): Promise<SupportedJsonFile[]> {
  const identifiers = normalizeFileIdentifiers(input);
  if (identifiers.length === 0) {
    throw new Error('delete_json_file requires fileId, name, fileIds, or names');
  }

  const files = await listSupportedFiles(context, cache);
  const resolved = identifiers.map((identifier) => {
    const matched = files.find(
      (file) =>
        file.fileId === identifier || file.name === identifier || file.storageName === identifier,
    );
    if (!matched) {
      throw new Error(`Supported JSON document not found: ${identifier}`);
    }
    return matched;
  });

  return resolved
    .filter(
      (file, index, list) =>
        list.findIndex((candidate) => candidate.fileId === file.fileId) === index,
    )
    .sort((left, right) => left.name.localeCompare(right.name));
}

function normalizePatchOperations(value: unknown): PatchJsonOperationInput[] {
  if (!Array.isArray(value)) {
    return [];
  }

  return value.flatMap((item) => {
    if (!item || typeof item !== 'object') {
      return [];
    }
    const op = (item as { op?: unknown }).op;
    const path =
      typeof (item as { path?: unknown }).path === 'string'
        ? (item as { path: string }).path.trim()
        : '';
    if (
      (op !== 'set' &&
        op !== 'delete' &&
        op !== 'insert' &&
        op !== 'replace' &&
        op !== 'add' &&
        op !== 'remove' &&
        op !== 'test') ||
      !path
    ) {
      return [];
    }
    return [
      {
        op,
        path,
        ...((item as { value?: unknown }).value !== undefined
          ? { value: (item as { value?: unknown }).value }
          : {}),
        ...(Object.prototype.hasOwnProperty.call(item, 'oldValue')
          ? { oldValue: (item as { oldValue?: unknown }).oldValue }
          : {}),
      },
    ];
  });
}

function summarizePatchOperations(operations: PatchJsonOperationInput[]): string {
  const counts = operations.reduce<Record<JsonPatchOperationType, number>>(
    (acc, operation) => ({
      ...acc,
      [operation.op]: (acc[operation.op] ?? 0) + 1,
    }),
    { set: 0, delete: 0, insert: 0, replace: 0, add: 0, remove: 0, test: 0 },
  );

  const pieces = [
    counts.set + counts.add > 0 ? `设置 ${counts.set + counts.add} 处` : null,
    counts.replace > 0 ? `替换 ${counts.replace} 处` : null,
    counts.insert > 0 ? `插入 ${counts.insert} 处` : null,
    counts.delete + counts.remove > 0 ? `删除 ${counts.delete + counts.remove} 处` : null,
    counts.test > 0 ? `校验 ${counts.test} 处` : null,
  ].filter((value): value is string => Boolean(value));

  return pieces.length > 0 ? pieces.join('，') : `修改 ${operations.length} 处`;
}

export function createJsonFileTools(context: PluginContext): AgentTool[] {
  const fileCache: SupportedFileCache = new Map();

  return [
    {
      name: 'list_files',
      description:
        'List supported .page.json page files, .api.json Gateway files, and .model.json.txt model docs.',
      inputSchema: '{ "docType"?: "page" | "api" | "model" }',
      async execute(input) {
        const requestedType =
          input.docType === 'page' || input.docType === 'api' || input.docType === 'model'
            ? input.docType
            : undefined;
        const files = await listSupportedFiles(context, fileCache);
        const filtered = requestedType
          ? files.filter((file) => file.docType === requestedType)
          : files;
        return {
          summary:
            filtered.length > 0
              ? `Found ${filtered.length} supported file(s)`
              : 'No supported JSON files found',
          output: {
            files: filtered,
          },
        };
      },
    },
    {
      name: 'read_json',
      description: 'Read a supported JSON document by fileId or name.',
      inputSchema:
        '{ "fileId": "..." } or { "name": "...page.json" | "...api.json" | "...model.json.txt" }',
      async execute(input) {
        const fileIdentifier =
          typeof input.fileId === 'string'
            ? input.fileId
            : typeof input.name === 'string'
              ? input.name
              : '';
        if (!fileIdentifier) {
          throw new Error('read_json requires fileId or name');
        }
        const { meta, content } = await readSupportedFile(context, fileIdentifier, fileCache);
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
      description:
        'Create a supported JSON document. Page docs use .page.json, api docs use real Gateway .api.json, model docs use .model.json.txt.',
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
        const normalizedContent = normalizeContentForDocType(
          docType,
          content as Record<string, unknown>,
        );
        const safeBaseName = sanitizeBaseName(baseName, docType);
        const storageName =
          DOC_CONFIG[docType].fileType === 'page' || DOC_CONFIG[docType].fileType === 'api'
            ? stripDisplaySuffix(safeBaseName, docType) || `untitled-${docType}`
            : ensureDisplayName(safeBaseName, docType);
        const fileName = ensureDisplayName(storageName, docType);
        const existing = (await listSupportedFiles(context, fileCache)).find(
          (file) => file.name === fileName,
        );
        if (existing) {
          throw new Error(
            `Supported JSON document already exists: ${fileName}. Use replace_json or modify_json instead.`,
          );
        }
        const fileId = await requireFilesystem(context).createFile(
          storageName,
          DOC_CONFIG[docType].fileType,
          normalizedContent,
          typeof input.parentId === 'string' ? input.parentId : undefined,
        );
        const createdMeta: SupportedJsonFile = {
          fileId,
          name: fileName,
          path: `${DOC_CONFIG[docType].fileType}.${fileId}`,
          docType,
          storageFileType: DOC_CONFIG[docType].fileType,
          storageName,
          ...(typeof input.parentId === 'string' ? { parentId: input.parentId } : {}),
        };
        fileCache.set(fileId, createdMeta);
        return {
          summary: `Created ${fileName}`,
          output: {
            file: createdMeta,
          },
        };
      },
    },
    {
      name: 'delete_json_file',
      description: 'Delete one or more supported JSON documents.',
      inputSchema:
        '{ "fileId": "..." } or { "name": "...page.json|...api.json|...model.json.txt" } or { "fileIds": ["..."] } or { "names": ["...page.json|...api.json|...model.json.txt"] }',
      async execute(input) {
        const files = await resolveSupportedFiles(context, input, fileCache);
        const commands = requireCommandService(context);
        for (const file of files) {
          await commands.execute('fs.deleteNode', { nodeId: file.fileId });
          fileCache.delete(file.fileId);
        }

        return {
          summary:
            files.length === 1 ? `已删除 ${files[0]?.name}` : `已删除 ${files.length} 个文档`,
          output: {
            files,
          },
        };
      },
    },
    {
      name: 'replace_json',
      description: 'Replace the full JSON content of a supported JSON document.',
      inputSchema:
        '{ "fileId": "...", "content": { ... } } or { "name": "...", "content": { ... } }',
      async execute(input) {
        const fileIdentifier =
          typeof input.fileId === 'string'
            ? input.fileId
            : typeof input.name === 'string'
              ? input.name
              : '';
        const content = input.content;
        if (!fileIdentifier) {
          throw new Error('replace_json requires fileId or name');
        }
        if (!content || typeof content !== 'object' || Array.isArray(content)) {
          throw new Error('replace_json content must be a JSON object');
        }
        const { meta } = await readSupportedFile(context, fileIdentifier, fileCache);
        const normalizedContent = normalizeContentForDocType(
          meta.docType,
          content as Record<string, unknown>,
        );
        await requireFilesystem(context).writeFile(meta.fileId, normalizedContent);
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
      description: 'Update one JSON path in a supported JSON document.',
      inputSchema:
        '{ "fileId": "...", "path": "$.field" | "/field/0", "value": <json value> } or { "name": "...", ... }',
      async execute(input) {
        const fileIdentifier =
          typeof input.fileId === 'string'
            ? input.fileId
            : typeof input.name === 'string'
              ? input.name
              : '';
        const path = typeof input.path === 'string' ? input.path : '';
        if (!fileIdentifier) {
          throw new Error('modify_json requires fileId or name');
        }
        if (!path) {
          throw new Error('modify_json requires path');
        }
        const { meta, content } = await readSupportedFile(context, fileIdentifier, fileCache);
        const nextContent = normalizeContentForDocType(
          meta.docType,
          setJsonPathValue(content, path, input.value),
        );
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
    {
      name: 'patch_json',
      description: 'Apply multiple JSON patch operations to one supported JSON document.',
      inputSchema:
        '{ "fileId": "..." | "name": "...", "operations": [{ "op": "set" | "delete" | "insert" | "replace" | "add" | "remove" | "test", "path": "$.field" | "$.items[0]" | "/field/0" | "/field/-", "value"?: <json>, "oldValue"?: <json> }] }',
      async execute(input) {
        const fileIdentifier =
          typeof input.fileId === 'string'
            ? input.fileId
            : typeof input.name === 'string'
              ? input.name
              : '';
        if (!fileIdentifier) {
          throw new Error('patch_json requires fileId or name');
        }

        const operations = normalizePatchOperations(input.operations);
        if (operations.length === 0) {
          throw new Error('patch_json requires at least one valid operation');
        }

        const { meta, content } = await readSupportedFile(context, fileIdentifier, fileCache);
        const nextContent = normalizeContentForDocType(
          meta.docType,
          applyJsonPatchOperations(content, operations),
        );
        await requireFilesystem(context).writeFile(meta.fileId, nextContent);
        const operationSummary = summarizePatchOperations(operations);
        return {
          summary: `Patched ${meta.name} with ${operations.length} operation(s)`,
          output: {
            file: meta,
            mode: 'patch_json',
            operations,
            changeSummary: operationSummary,
            stats: {
              total: operations.length,
              set: operations.filter(
                (operation) => operation.op === 'set' || operation.op === 'add',
              ).length,
              replace: operations.filter((operation) => operation.op === 'replace').length,
              insert: operations.filter((operation) => operation.op === 'insert').length,
              delete: operations.filter(
                (operation) => operation.op === 'delete' || operation.op === 'remove',
              ).length,
              test: operations.filter((operation) => operation.op === 'test').length,
            },
          },
        };
      },
    },
  ];
}

export function getSupportedDocSuffixes(): string[] {
  return Object.values(DOC_CONFIG).map((config) => config.suffix);
}
