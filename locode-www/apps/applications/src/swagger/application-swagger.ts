export interface ApplicationSwaggerClient {
  request<T = unknown>(path: string): Promise<T>;
}

export interface OpenApiDocument {
  openapi: string;
  info: {
    title: string;
    version: string;
    [key: string]: unknown;
  };
  paths: Record<string, Record<string, Record<string, unknown>>>;
  tags?: Array<{ name: string; description?: string }>;
  components?: Record<string, unknown>;
  servers?: Array<Record<string, unknown>>;
  [key: string]: unknown;
}

export interface ApplicationSwaggerApi {
  id: string;
  name: string;
  folderPath: string;
  spec: OpenApiDocument;
}

export interface ApplicationSwaggerGroup {
  folderPath: string;
  apis: ApplicationSwaggerApi[];
}

export interface ApplicationSwaggerLoadResult {
  groups: ApplicationSwaggerGroup[];
  totalApiCount: number;
  swaggerApiCount: number;
}

interface FileTreeDirectoryNode {
  id: string;
  type: 'directory';
  name: string;
  parentId: string | null;
  sortOrder?: number;
}

interface FileTreeFileNode {
  id: string;
  type: 'file';
  fileType: string;
  name: string;
  parentId: string | null;
  remoteId: string;
  sortOrder?: number;
}

type FileTreeNode = FileTreeDirectoryNode | FileTreeFileNode;

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function parseOptionalJsonRecord(value: unknown): Record<string, unknown> | undefined {
  if (isRecord(value)) return value;
  if (typeof value !== 'string' || !value.trim()) return undefined;
  try {
    const parsed = JSON.parse(value) as unknown;
    return isRecord(parsed) ? parsed : undefined;
  } catch {
    return undefined;
  }
}

function firstString(value: Record<string, unknown>, keys: string[]): string | undefined {
  for (const key of keys) {
    const candidate = value[key];
    if (typeof candidate === 'string' && candidate.trim()) {
      return candidate.trim();
    }
  }
  return undefined;
}

function firstNumber(value: Record<string, unknown>, keys: string[]): number | undefined {
  for (const key of keys) {
    const candidate = value[key];
    const parsed =
      typeof candidate === 'number'
        ? candidate
        : typeof candidate === 'string' && candidate.trim()
          ? Number(candidate)
          : Number.NaN;
    if (Number.isFinite(parsed)) {
      return parsed;
    }
  }
  return undefined;
}

function getApplicationFileModuleId(applicationId: string): string {
  return `${applicationId}_files`;
}

function normalizeFileTreeNodes(value: unknown): FileTreeNode[] {
  const raw = parseOptionalJsonRecord(value);
  if (!raw || !Array.isArray(raw.nodes)) {
    return [];
  }
  return raw.nodes.flatMap((item): FileTreeNode[] => {
    if (!isRecord(item)) return [];
    const id = firstString(item, ['id']);
    const name = firstString(item, ['name']);
    if (!id || !name) return [];
    const parentId = typeof item.parentId === 'string' && item.parentId ? item.parentId : null;
    const sortOrder = firstNumber(item, ['sortOrder']);
    if (item.type === 'directory') {
      return [
        {
          id,
          type: 'directory',
          name,
          parentId,
          ...(sortOrder !== undefined ? { sortOrder } : {}),
        },
      ];
    }
    const fileType = firstString(item, ['fileType']);
    if (item.type !== 'file' || fileType !== 'api') {
      return [];
    }
    return [
      {
        id,
        type: 'file',
        fileType,
        name,
        parentId,
        remoteId: firstString(item, ['remoteId']) ?? id,
        ...(sortOrder !== undefined ? { sortOrder } : {}),
      },
    ];
  });
}

function extractFileTreeFromPayload(payload: unknown): unknown {
  const raw = parseOptionalJsonRecord(payload);
  const locodeIde = parseOptionalJsonRecord(raw?.locodeIde);
  return locodeIde?.fileTree;
}

async function readSharedFileTreeNodes(
  client: ApplicationSwaggerClient,
  applicationId: string,
): Promise<FileTreeNode[]> {
  const fileModuleId = getApplicationFileModuleId(applicationId);
  const tableDesign = await client
    .request<unknown>(`/app/module/tableDesign/${fileModuleId}`)
    .catch(() => undefined);
  const tableDesignNodes = normalizeFileTreeNodes(extractFileTreeFromPayload(tableDesign));
  if (tableDesignNodes.length > 0) {
    return tableDesignNodes;
  }

  const moduleInfo = await client
    .request<unknown>(`/app/module/${fileModuleId}`)
    .catch(() => undefined);
  const moduleConfig = parseOptionalJsonRecord(parseOptionalJsonRecord(moduleInfo)?.moduleConfig);
  const locodeIde = parseOptionalJsonRecord(moduleConfig?.locodeIde);
  return normalizeFileTreeNodes(locodeIde?.fileTree);
}

function compareNodes(left: FileTreeNode, right: FileTreeNode): number {
  const leftOrder = left.sortOrder;
  const rightOrder = right.sortOrder;
  if (leftOrder !== undefined && rightOrder !== undefined && leftOrder !== rightOrder) {
    return leftOrder - rightOrder;
  }
  if (leftOrder !== undefined || rightOrder !== undefined) {
    return leftOrder !== undefined ? -1 : 1;
  }
  return left.name.localeCompare(right.name, 'zh-Hans-CN');
}

function getFolderPath(
  node: FileTreeFileNode,
  directoryById: Map<string, FileTreeDirectoryNode>,
): string {
  const segments: string[] = [];
  let parentId = node.parentId;
  const visited = new Set<string>();
  while (parentId && !visited.has(parentId)) {
    visited.add(parentId);
    const parent = directoryById.get(parentId);
    if (!parent) break;
    segments.unshift(parent.name);
    parentId = parent.parentId;
  }
  return segments.join('/') || '未分类';
}

function extractSwaggerSpec(draft: unknown): OpenApiDocument | undefined {
  const raw = parseOptionalJsonRecord(draft);
  const extProps = parseOptionalJsonRecord(raw?.extProps);
  const swagger = parseOptionalJsonRecord(extProps?.swagger);
  const spec = parseOptionalJsonRecord(swagger?.spec);
  if (spec?.openapi !== '3.0.3' || !isRecord(spec.info) || !isRecord(spec.paths)) {
    return undefined;
  }
  return spec as unknown as OpenApiDocument;
}

function getDraftName(draft: unknown, fallback: string): string {
  const raw = parseOptionalJsonRecord(draft);
  return firstString(raw ?? {}, ['optName', 'apiName', 'name']) ?? fallback;
}

export async function loadApplicationSwaggerGroups(
  client: ApplicationSwaggerClient,
  applicationId: string,
): Promise<ApplicationSwaggerLoadResult> {
  const normalizedApplicationId = applicationId.trim();
  if (!normalizedApplicationId) {
    return { groups: [], totalApiCount: 0, swaggerApiCount: 0 };
  }

  const nodes = await readSharedFileTreeNodes(client, normalizedApplicationId);
  const directoryById = new Map(
    nodes.flatMap((node) => (node.type === 'directory' ? [[node.id, node]] : [])),
  );
  const apiNodes = nodes
    .filter((node): node is FileTreeFileNode => node.type === 'file' && node.fileType === 'api')
    .sort(compareNodes);
  const groupsByPath = new Map<string, ApplicationSwaggerApi[]>();

  for (const node of apiNodes) {
    const draft = await client
      .request<unknown>(`/dde/info/draft/${node.remoteId}`)
      .catch(() => undefined);
    const spec = extractSwaggerSpec(draft);
    if (!spec) {
      continue;
    }
    const folderPath = getFolderPath(node, directoryById);
    groupsByPath.set(folderPath, [
      ...(groupsByPath.get(folderPath) ?? []),
      {
        id: node.remoteId,
        name: getDraftName(draft, node.name),
        folderPath,
        spec,
      },
    ]);
  }

  const groups = [...groupsByPath.entries()]
    .map(([folderPath, apis]) => ({ folderPath, apis }))
    .sort((left, right) => left.folderPath.localeCompare(right.folderPath, 'zh-Hans-CN'));

  return {
    groups,
    totalApiCount: apiNodes.length,
    swaggerApiCount: groups.reduce((sum, group) => sum + group.apis.length, 0),
  };
}

export function buildApplicationSwaggerSpec(
  applicationName: string | undefined,
  groups: readonly ApplicationSwaggerGroup[],
): OpenApiDocument {
  const title = applicationName?.trim() || '应用';
  const paths: OpenApiDocument['paths'] = {};
  const components: Record<string, unknown> = {};
  for (const group of groups) {
    for (const api of group.apis) {
      if (api.spec.components) {
        Object.assign(components, api.spec.components);
      }
      for (const [path, operations] of Object.entries(api.spec.paths)) {
        const nextOperations = { ...(paths[path] ?? {}) };
        for (const [method, operation] of Object.entries(operations)) {
          nextOperations[method] = {
            ...operation,
            tags: [group.folderPath],
          };
        }
        paths[path] = nextOperations;
      }
    }
  }
  return {
    openapi: '3.0.3',
    info: {
      title: `${title} Swagger`,
      version: '1.0.0',
    },
    tags: groups.map((group) => ({ name: group.folderPath })),
    paths,
    ...(Object.keys(components).length > 0 ? { components } : {}),
  };
}
