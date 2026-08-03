export interface ApplicationSwaggerRequestOptions {
  query?: Record<string, unknown>;
}

export interface ApplicationSwaggerClient {
  request<T = unknown>(path: string, options?: ApplicationSwaggerRequestOptions): Promise<T>;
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
  warnings: string[];
}

export interface ApplicationSwaggerGroup {
  folderPath: string;
  apis: ApplicationSwaggerApi[];
}

export interface ApplicationSwaggerLoadResult {
  groups: ApplicationSwaggerGroup[];
  totalApiCount: number;
  swaggerApiCount: number;
  failedApiCount: number;
  warnings: string[];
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

interface FileTreeReadResult {
  nodes: FileTreeNode[];
  warnings: string[];
}

interface ApiDraftCandidate {
  id: string;
  name: string;
  row: Record<string, unknown>;
}

interface ResolvedApiDraft {
  candidate: ApiDraftCandidate;
  draft?: Record<string, unknown>;
  error?: string;
}

interface SwaggerExtractionResult {
  spec?: OpenApiDocument;
  invalid: boolean;
  warnings: string[];
}

const API_DRAFT_PAGE_SIZE = 500;
const API_DRAFT_MAX_PAGES = 20;
const API_DETAIL_CONCURRENCY = 6;
const UNCATEGORIZED_FOLDER = '未分类';
const FILE_TREE_WARNING = '文件树读取失败，接口将归入“未分类”';

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function hasOwnKey(value: Record<string, unknown>, key: string): boolean {
  return Object.prototype.hasOwnProperty.call(value, key);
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

function getErrorMessage(error: unknown): string {
  return error instanceof Error && error.message ? error.message : String(error);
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

function extractFileTreeNodes(payload: unknown): { exists: boolean; nodes: FileTreeNode[] } {
  const fileTree = extractFileTreeFromPayload(payload);
  const raw = parseOptionalJsonRecord(fileTree);
  return {
    exists: Boolean(raw && Array.isArray(raw.nodes)),
    nodes: normalizeFileTreeNodes(fileTree),
  };
}

async function readSharedFileTreeNodes(
  client: ApplicationSwaggerClient,
  applicationId: string,
): Promise<FileTreeReadResult> {
  const fileModuleId = getApplicationFileModuleId(applicationId);
  let tableDesignFailed = false;
  try {
    const tableDesign = await client.request<unknown>(`/app/module/tableDesign/${fileModuleId}`);
    const tableDesignState = extractFileTreeNodes(tableDesign);
    if (tableDesignState.exists) {
      return { nodes: tableDesignState.nodes, warnings: [] };
    }
  } catch {
    tableDesignFailed = true;
  }

  let legacyModuleFailed = false;
  try {
    const moduleInfo = await client.request<unknown>(`/app/module/${fileModuleId}`);
    const moduleConfig = parseOptionalJsonRecord(parseOptionalJsonRecord(moduleInfo)?.moduleConfig);
    const legacyState = extractFileTreeNodes(moduleConfig);
    if (legacyState.exists) {
      return { nodes: legacyState.nodes, warnings: [] };
    }
  } catch {
    legacyModuleFailed = true;
  }

  return {
    nodes: [],
    warnings: tableDesignFailed || legacyModuleFailed ? [FILE_TREE_WARNING] : [],
  };
}

function extractRows(payload: unknown): Record<string, unknown>[] {
  if (Array.isArray(payload)) {
    return payload.filter(isRecord);
  }
  const raw = parseOptionalJsonRecord(payload);
  if (!raw) return [];
  for (const key of ['list', 'rows', 'content']) {
    if (Array.isArray(raw[key])) {
      return raw[key].filter(isRecord);
    }
  }
  const data = parseOptionalJsonRecord(raw.data);
  if (data) {
    return extractRows(data);
  }
  return [];
}

function extractTotalRows(payload: unknown): number | undefined {
  const raw = parseOptionalJsonRecord(payload);
  if (!raw) return undefined;
  const direct = firstNumber(raw, ['totalRows', 'total', 'totalElements']);
  if (direct !== undefined) return direct;
  const data = parseOptionalJsonRecord(raw.data);
  return data ? extractTotalRows(data) : undefined;
}

async function readApplicationApiDraftRows(
  client: ApplicationSwaggerClient,
  applicationId: string,
): Promise<Record<string, unknown>[]> {
  const fileModuleId = getApplicationFileModuleId(applicationId);
  const rows: Record<string, unknown>[] = [];
  for (let pageNo = 1; pageNo <= API_DRAFT_MAX_PAGES; pageNo += 1) {
    let payload: unknown;
    try {
      payload = await client.request<unknown>(`/dde/info/draft/module/${fileModuleId}`, {
        query: { pageNo, pageSize: API_DRAFT_PAGE_SIZE },
      });
    } catch (error) {
      throw new Error(`API 草稿列表读取失败：${getErrorMessage(error)}`, { cause: error });
    }
    const pageRows = extractRows(payload);
    rows.push(...pageRows);
    const totalRows = extractTotalRows(payload);
    if (
      (totalRows !== undefined && rows.length >= totalRows) ||
      (totalRows === undefined && pageRows.length < API_DRAFT_PAGE_SIZE)
    ) {
      return rows;
    }
  }
  throw new Error(`API 草稿列表超过 ${API_DRAFT_MAX_PAGES * API_DRAFT_PAGE_SIZE} 条读取上限`);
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
  return segments.join('/') || UNCATEGORIZED_FOLDER;
}

function extractSwaggerSpec(extPropsValue: unknown): SwaggerExtractionResult {
  const extProps = parseOptionalJsonRecord(extPropsValue);
  if (!extProps) {
    return {
      invalid: typeof extPropsValue === 'string' && Boolean(extPropsValue.trim()),
      warnings: [],
    };
  }
  if (!hasOwnKey(extProps, 'swagger')) {
    return { invalid: false, warnings: [] };
  }
  const swagger = parseOptionalJsonRecord(extProps.swagger);
  const spec = parseOptionalJsonRecord(swagger?.spec);
  const swaggerWarnings = Array.isArray(swagger?.warnings)
    ? swagger.warnings.filter(
        (warning): warning is string => typeof warning === 'string' && Boolean(warning.trim()),
      )
    : [];
  if (spec?.openapi !== '3.0.3' || !isRecord(spec.info) || !isRecord(spec.paths)) {
    return { invalid: true, warnings: swaggerWarnings };
  }
  return { spec: spec as unknown as OpenApiDocument, invalid: false, warnings: swaggerWarnings };
}

function getDraftName(draft: Record<string, unknown>, fallback: string): string {
  return firstString(draft, ['optName', 'apiName', 'name']) ?? fallback;
}

function normalizeApiDraftCandidates(rows: Record<string, unknown>[]): ApiDraftCandidate[] {
  const seen = new Set<string>();
  return rows.flatMap((row): ApiDraftCandidate[] => {
    const id = firstString(row, ['optApiId']);
    if (!id || seen.has(id)) return [];
    seen.add(id);
    return [{ id, name: firstString(row, ['optName', 'name']) ?? id, row }];
  });
}

async function mapWithConcurrency<T, R>(
  items: readonly T[],
  concurrency: number,
  mapper: (item: T) => Promise<R>,
): Promise<R[]> {
  const results = new Array<R>(items.length);
  let nextIndex = 0;
  const workers = Array.from(
    { length: Math.min(concurrency, items.length) },
    async (): Promise<void> => {
      while (nextIndex < items.length) {
        const index = nextIndex;
        nextIndex += 1;
        const item = items[index];
        if (item !== undefined) {
          results[index] = await mapper(item);
        }
      }
    },
  );
  await Promise.all(workers);
  return results;
}

async function resolveApiDrafts(
  client: ApplicationSwaggerClient,
  candidates: ApiDraftCandidate[],
): Promise<ResolvedApiDraft[]> {
  return await mapWithConcurrency(candidates, API_DETAIL_CONCURRENCY, async (candidate) => {
    if (hasOwnKey(candidate.row, 'extProps')) {
      return { candidate, draft: candidate.row };
    }
    try {
      const detail = await client.request<unknown>(`/dde/info/draft/${candidate.id}`);
      if (!isRecord(detail)) {
        return { candidate, error: '返回格式无效' };
      }
      return {
        candidate,
        draft: detail,
      };
    } catch (error) {
      return { candidate, error: getErrorMessage(error) };
    }
  });
}

export async function loadApplicationSwaggerGroups(
  client: ApplicationSwaggerClient,
  applicationId: string,
): Promise<ApplicationSwaggerLoadResult> {
  const normalizedApplicationId = applicationId.trim();
  if (!normalizedApplicationId) {
    return {
      groups: [],
      totalApiCount: 0,
      swaggerApiCount: 0,
      failedApiCount: 0,
      warnings: [],
    };
  }

  const [fileTreeResult, draftRows] = await Promise.all([
    readSharedFileTreeNodes(client, normalizedApplicationId),
    readApplicationApiDraftRows(client, normalizedApplicationId),
  ]);
  const directoryById = new Map(
    fileTreeResult.nodes.flatMap((node) =>
      node.type === 'directory' ? ([[node.id, node]] as const) : [],
    ),
  );
  const apiNodeByRemoteId = new Map(
    fileTreeResult.nodes.flatMap((node) =>
      node.type === 'file' && node.fileType === 'api' ? ([[node.remoteId, node]] as const) : [],
    ),
  );
  const candidates = normalizeApiDraftCandidates(draftRows).sort((left, right) => {
    const leftNode = apiNodeByRemoteId.get(left.id);
    const rightNode = apiNodeByRemoteId.get(right.id);
    if (leftNode && rightNode) return compareNodes(leftNode, rightNode);
    if (leftNode || rightNode) return leftNode ? -1 : 1;
    return left.name.localeCompare(right.name, 'zh-Hans-CN');
  });
  const resolvedDrafts = await resolveApiDrafts(client, candidates);
  const warnings = [...fileTreeResult.warnings];
  const groupsByPath = new Map<string, ApplicationSwaggerApi[]>();
  let failedApiCount = 0;

  for (const resolved of resolvedDrafts) {
    const { candidate } = resolved;
    if (resolved.error) {
      failedApiCount += 1;
      warnings.push(`接口“${candidate.name}”（${candidate.id}）详情读取失败：${resolved.error}`);
      continue;
    }
    const draft = resolved.draft ?? candidate.row;
    const swagger = extractSwaggerSpec(draft.extProps);
    if (swagger.invalid) {
      failedApiCount += 1;
      warnings.push(`接口“${candidate.name}”（${candidate.id}）的 Swagger 文档结构无效`);
      continue;
    }
    if (!swagger.spec) {
      continue;
    }
    const fileNode = apiNodeByRemoteId.get(candidate.id);
    const folderPath = fileNode ? getFolderPath(fileNode, directoryById) : UNCATEGORIZED_FOLDER;
    groupsByPath.set(folderPath, [
      ...(groupsByPath.get(folderPath) ?? []),
      {
        id: candidate.id,
        name: getDraftName(draft, candidate.name),
        folderPath,
        spec: swagger.spec,
        warnings: swagger.warnings,
      },
    ]);
  }

  const groups = [...groupsByPath.entries()]
    .map(([folderPath, apis]) => ({ folderPath, apis }))
    .sort((left, right) => left.folderPath.localeCompare(right.folderPath, 'zh-Hans-CN'));

  return {
    groups,
    totalApiCount: candidates.length,
    swaggerApiCount: groups.reduce((sum, group) => sum + group.apis.length, 0),
    failedApiCount,
    warnings,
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
