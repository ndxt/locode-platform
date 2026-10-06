import { parseApiDocView, type ApiDocView } from './api-doc-view';

export interface ApplicationSwaggerRequestOptions {
  query?: Record<string, unknown>;
}

export interface ApplicationSwaggerClient {
  request<T = unknown>(path: string, options?: ApplicationSwaggerRequestOptions): Promise<T>;
}

export interface ApplicationSwaggerApi {
  id: string;
  name: string;
  folderPath: string;
  document: ApiDocView;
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

interface ApiDocCandidate {
  id: string;
  name: string;
  moduleName?: string;
}

interface ResolvedApiDoc {
  candidate: ApiDocCandidate;
  view?: Record<string, unknown>;
  error?: string;
}

const API_DETAIL_CONCURRENCY = 6;
const UNCATEGORIZED_FOLDER = '未分类';
const FILE_TREE_WARNING = '文件树读取失败，接口按正式元数据中的模块分组';

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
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

function normalizeFileTreeNodes(value: unknown, applicationId: string): FileTreeNode[] {
  if (!isRecord(value) || value.applicationId !== applicationId || !Array.isArray(value.nodes)) {
    throw new Error('工作区文件树返回格式或项目归属无效');
  }
  return value.nodes.flatMap((item): FileTreeNode[] => {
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

async function readSharedFileTreeNodes(
  client: ApplicationSwaggerClient,
  applicationId: string,
): Promise<FileTreeReadResult> {
  try {
    const snapshot = await client.request<unknown>(
      `/app/workspace/${encodeURIComponent(applicationId)}/snapshot`,
    );
    if (!isRecord(snapshot) || snapshot.applicationId !== applicationId) {
      throw new Error('工作区快照返回格式或项目归属无效');
    }
    return { nodes: normalizeFileTreeNodes(snapshot.fileTree, applicationId), warnings: [] };
  } catch {
    return { nodes: [], warnings: [FILE_TREE_WARNING] };
  }
}

async function readApplicationApiDocCandidates(
  client: ApplicationSwaggerClient,
  applicationId: string,
): Promise<ApiDocCandidate[]> {
  let payload: unknown;
  try {
    payload = await client.request<unknown>(
      `/dde/meta/applications/${encodeURIComponent(applicationId)}/doc`,
    );
  } catch (error) {
    throw new Error(`正式接口文档目录读取失败：${getErrorMessage(error)}`, { cause: error });
  }
  if (
    !isRecord(payload) ||
    !Array.isArray(payload.modules) ||
    !isRecord(payload.application) ||
    payload.application.applicationId !== applicationId
  ) {
    throw new Error('正式接口文档目录返回格式无效');
  }
  const seen = new Set<string>();
  const candidates: ApiDocCandidate[] = [];
  for (const module of payload.modules) {
    if (!isRecord(module) || !Array.isArray(module.apis)) {
      throw new Error('正式接口文档目录中的模块格式无效');
    }
    for (const row of module.apis) {
      if (!isRecord(row) || !firstString(row, ['optApiId'])) {
        throw new Error('正式接口文档目录中的接口缺少 ID');
      }
      const id = firstString(row, ['optApiId'])!;
      if (seen.has(id)) continue;
      seen.add(id);
      const moduleName = firstString(row, ['moduleName']) ?? firstString(module, ['moduleName']);
      candidates.push({
        id,
        name: firstString(row, ['optName']) ?? id,
        ...(moduleName ? { moduleName } : {}),
      });
    }
  }
  return candidates;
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

async function resolveApiDocs(
  client: ApplicationSwaggerClient,
  candidates: ApiDocCandidate[],
  applicationId: string,
): Promise<ResolvedApiDoc[]> {
  return await mapWithConcurrency(candidates, API_DETAIL_CONCURRENCY, async (candidate) => {
    try {
      const detail = await client.request<unknown>(`/dde/meta/${encodeURIComponent(candidate.id)}`);
      if (
        !isRecord(detail) ||
        detail.optApiId !== candidate.id ||
        detail.applicationId !== applicationId
      ) {
        return { candidate, error: '返回格式或接口归属无效' };
      }
      return {
        candidate,
        view: detail,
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

  const [fileTreeResult, candidates] = await Promise.all([
    readSharedFileTreeNodes(client, normalizedApplicationId),
    readApplicationApiDocCandidates(client, normalizedApplicationId),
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
  candidates.sort((left, right) => {
    const leftNode = apiNodeByRemoteId.get(left.id);
    const rightNode = apiNodeByRemoteId.get(right.id);
    if (leftNode && rightNode) return compareNodes(leftNode, rightNode);
    if (leftNode || rightNode) return leftNode ? -1 : 1;
    return left.name.localeCompare(right.name, 'zh-Hans-CN');
  });
  const resolvedDocs = await resolveApiDocs(client, candidates, normalizedApplicationId);
  const warnings = [...fileTreeResult.warnings];
  const groupsByPath = new Map<string, ApplicationSwaggerApi[]>();
  let failedApiCount = 0;

  for (const resolved of resolvedDocs) {
    const { candidate } = resolved;
    if (resolved.error) {
      failedApiCount += 1;
      warnings.push(
        `接口“${candidate.name}”（${candidate.id}）正式元数据读取失败：${resolved.error}`,
      );
      continue;
    }
    const view = resolved.view!;
    if (
      typeof view.taskType === 'string' &&
      ['T', 'M', 'S'].includes(view.taskType.toUpperCase())
    ) {
      warnings.push(
        `接口“${candidate.name}”（${candidate.id}）为非 HTTP 类型 ${view.taskType}，不展示操作文档`,
      );
      continue;
    }
    let document: ApiDocView;
    try {
      document = parseApiDocView(view);
    } catch (error) {
      failedApiCount += 1;
      warnings.push(
        `接口“${candidate.name}”（${candidate.id}）无法展示：${getErrorMessage(error)}`,
      );
      continue;
    }
    const fileNode = apiNodeByRemoteId.get(candidate.id);
    const folderPath = fileNode
      ? getFolderPath(fileNode, directoryById)
      : (firstString(view, ['moduleName']) ?? candidate.moduleName ?? UNCATEGORIZED_FOLDER);
    groupsByPath.set(folderPath, [
      ...(groupsByPath.get(folderPath) ?? []),
      {
        id: candidate.id,
        name: firstString(view, ['optName']) ?? candidate.name,
        folderPath,
        document,
        warnings: document.warnings,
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
