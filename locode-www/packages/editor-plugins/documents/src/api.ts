import type {
  DocumentNode,
  DocumentsApiClientOptions,
  DocumentsApiRecord,
  DocumentsBackendRequestOptions,
  DocumentsRequestExecutor,
} from './types';

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function requestMissing(): never {
  throw new Error('当前环境缺少文档宿主命令。');
}

function unwrap<T>(value: T): T {
  if (!isRecord(value)) {
    return value;
  }
  if ('data' in value && value.data !== undefined && (value.code !== undefined || value.success !== undefined)) {
    return value.data as T;
  }
  return value;
}

function pickString(record: Record<string, unknown> | undefined, keys: string[]): string | undefined {
  if (!record) {
    return undefined;
  }
  for (const key of keys) {
    const value = record[key];
    if (typeof value === 'string' && value.trim()) {
      return value.trim();
    }
  }
  return undefined;
}

function pickNumber(record: Record<string, unknown> | undefined, keys: string[]): number {
  if (!record) {
    return 0;
  }
  for (const key of keys) {
    const value = record[key];
    const parsed = typeof value === 'number' ? value : Number(value);
    if (Number.isFinite(parsed)) {
      return parsed;
    }
  }
  return 0;
}

function extractRows(value: unknown): Record<string, unknown>[] {
  if (Array.isArray(value)) {
    return value.filter(isRecord);
  }
  if (!isRecord(value)) {
    return [];
  }
  for (const candidate of [value.rows, value.list, value.records, value.objList, value.data]) {
    if (Array.isArray(candidate)) {
      return candidate.filter(isRecord);
    }
  }
  return [];
}

function normalizeDocumentNode(value: unknown, fallbackApplicationId = ''): DocumentNode | undefined {
  if (!isRecord(value)) {
    return undefined;
  }
  const id = pickString(value, ['id', 'docId']);
  const name = pickString(value, ['name', 'title', 'docTitle']);
  if (!id || !name) {
    return undefined;
  }
  const content = pickString(value, ['content', 'body', 'markdown', 'docFile']);
  const applicationId = pickString(value, ['applicationId']) ?? fallbackApplicationId;
  const parentIdValue =
    typeof value.parentId === 'string'
      ? value.parentId
      : value.parentId === null
        ? null
        : typeof value.parentDocId === 'string'
          ? value.parentDocId
          : value.parentDocId === null
            ? null
            : undefined;
  const updatedAt = value.updatedAt ?? value.lastUpdateTime;
  return {
    id,
    applicationId,
    parentId: parentIdValue,
    name,
    sortOrder: pickNumber(value, ['sortOrder', 'order', 'docOrder']),
    ...(content ? { content } : {}),
    ...(typeof updatedAt === 'string' || typeof updatedAt === 'number'
      ? { updatedAt }
      : {}),
  };
}

function normalizeNodeTree(value: unknown, fallbackApplicationId = ''): DocumentNode[] {
  return extractRows(value).flatMap((record) => {
    const node = normalizeDocumentNode(record, fallbackApplicationId);
    if (!node) {
      return [];
    }
    const children = normalizeNodeTree((record as DocumentsApiRecord).children, node.applicationId);
    return [
      {
        ...node,
        ...(children.length > 0 ? { children } : {}),
      },
    ];
  });
}

async function invoke<T>(
  request: DocumentsRequestExecutor | undefined,
  path: string,
  options?: DocumentsBackendRequestOptions,
): Promise<T> {
  if (!request) {
    requestMissing();
  }
  return unwrap(await request<T>(path, options));
}

function withTopUnit(
  options: DocumentsBackendRequestOptions | undefined,
  topUnit: string | undefined,
): DocumentsBackendRequestOptions | undefined {
  const normalizedTopUnit = topUnit?.trim();
  if (!normalizedTopUnit) {
    return options;
  }
  return {
    ...(options ?? {}),
    query: {
      ...(options?.query ?? {}),
      topUnit: normalizedTopUnit,
    },
  };
}

function normalizeOptionalString(value: string | null | undefined): string | undefined {
  if (typeof value !== 'string') {
    return undefined;
  }
  const normalized = value.trim();
  return normalized ? normalized : undefined;
}

function normalizeApplicationDisplayName(value: unknown): string | undefined {
  if (typeof value === 'string') {
    return normalizeOptionalString(value);
  }
  if (!isRecord(value)) {
    return undefined;
  }
  return pickString(value, ['appName', 'applicationName', 'displayName', 'projectName', 'name']);
}

function buildHelpDocMutationBody(
  record: Partial<DocumentNode> & {
    id?: string | undefined;
    name?: string | undefined;
    applicationId?: string | undefined;
    parentId?: string | null | undefined;
    content?: string | undefined;
    sortOrder?: number | undefined;
  },
  options: {
    fallbackApplicationId: string;
    topUnit: string;
  },
): Record<string, unknown> {
  const normalizedApplicationId = record.applicationId?.trim() || options.fallbackApplicationId;
  const normalizedName = record.name?.trim();
  const body: Record<string, unknown> = {
    applicationId: normalizedApplicationId,
    ...(normalizedName ? { docTitle: normalizedName } : {}),
    ...(typeof record.content === 'string' ? { docFile: record.content } : {}),
    ...(record.id ? { docId: record.id } : {}),
    ...(typeof record.sortOrder === 'number' && Number.isFinite(record.sortOrder)
      ? { docOrder: record.sortOrder }
      : {}),
  };
  if (options.topUnit) {
    body.topUnit = options.topUnit;
  }
  if (Object.prototype.hasOwnProperty.call(record, 'parentId')) {
    body.parentDocId = normalizeOptionalString(record.parentId) ?? null;
  }
  return body;
}

function findNodeById(nodes: DocumentNode[], id: string): DocumentNode | undefined {
  for (const node of nodes) {
    if (node.id === id) {
      return node;
    }
    const childMatch = node.children ? findNodeById(node.children, id) : undefined;
    if (childMatch) {
      return childMatch;
    }
  }
  return undefined;
}

function getChildrenForParent(nodes: DocumentNode[], parentId: string | null): DocumentNode[] {
  if (!parentId) {
    return nodes;
  }
  return findNodeById(nodes, parentId)?.children ?? [];
}

export function createDocumentsApiClient(options: DocumentsApiClientOptions = {}) {
  const request = options.request;
  const applicationId = options.applicationId?.trim() ?? '';
  const topUnit = options.topUnit?.trim() ?? '';

  const loadTreeByApplication = async (nextApplicationId = applicationId): Promise<DocumentNode[]> => {
    const normalizedApplicationId = nextApplicationId.trim();
    if (!normalizedApplicationId) {
      return [];
    }
    const payload = await invoke<unknown>(
      request,
      `/pm/help/tree/${encodeURIComponent(normalizedApplicationId)}`,
      withTopUnit(undefined, topUnit),
    );
    return normalizeNodeTree(payload, normalizedApplicationId);
  };

  const loadDocumentById = async (
    docId: string,
    fallbackApplicationId = applicationId,
  ): Promise<DocumentNode | undefined> => {
    const normalizedDocId = docId.trim();
    if (!normalizedDocId) {
      return undefined;
    }
    const payload = await invoke<unknown>(
      request,
      `/pm/help/${encodeURIComponent(normalizedDocId)}`,
      withTopUnit(undefined, topUnit),
    );
    return normalizeDocumentNode(payload, fallbackApplicationId);
  };

  return {
    async loadTree(nextApplicationId = applicationId): Promise<DocumentNode[]> {
      return loadTreeByApplication(nextApplicationId);
    },
    async loadDocument(docId: string): Promise<DocumentNode | undefined> {
      return loadDocumentById(docId, applicationId);
    },
    async createDocument(record: Partial<DocumentNode> & { name: string; applicationId?: string }) {
      const resolvedApplicationId = record.applicationId?.trim() || applicationId;
      const resolvedParentId = normalizeOptionalString(record.parentId) ?? null;
      const resolvedName = record.name.trim();
      const payload = await invoke<unknown>(request, '/pm/help', {
        method: 'POST',
        body: buildHelpDocMutationBody(record, {
          fallbackApplicationId: applicationId,
          topUnit,
        }),
      });
      const created = normalizeDocumentNode(payload, resolvedApplicationId);
      if (created) {
        return created;
      }
      const nextTree = await loadTreeByApplication(resolvedApplicationId);
      const siblingDocs = getChildrenForParent(nextTree, resolvedParentId);
      const createdCandidates = siblingDocs.filter((node) => node.name === resolvedName);
      return createdCandidates[createdCandidates.length - 1];
    },
    async updateDocument(record: Partial<DocumentNode> & { id: string }) {
      const resolvedApplicationId = record.applicationId?.trim() || applicationId;
      const payload = await invoke<unknown>(request, '/pm/help', {
        method: 'PUT',
        body: buildHelpDocMutationBody(record, {
          fallbackApplicationId: applicationId,
          topUnit,
        }),
      });
      const updated = normalizeDocumentNode(payload, resolvedApplicationId);
      return updated ?? (await loadDocumentById(record.id, resolvedApplicationId));
    },
    async updateContent(record: { id: string; content: string }) {
      const payload = await invoke<unknown>(request, '/pm/help/content', {
        method: 'PUT',
        query: {
          docId: record.id,
          ...(topUnit ? { topUnit } : {}),
        },
        body: record.content,
      });
      const updated = normalizeDocumentNode(payload, applicationId);
      return updated ?? (await loadDocumentById(record.id, applicationId));
    },
    async moveDocument(record: {
      id: string;
      applicationId?: string;
      parentId?: string | null;
      beforeId?: string | null;
      afterId?: string | null;
      sortOrder?: number;
    }) {
      await invoke<unknown>(request, '/pm/help/move', {
        method: 'PUT',
        query: {
          docId: record.id,
          newParentDocId: normalizeOptionalString(record.parentId) ?? '',
          ...(typeof record.sortOrder === 'number' && Number.isFinite(record.sortOrder)
            ? { docOrder: record.sortOrder }
            : {}),
          ...(topUnit ? { topUnit } : {}),
        },
      });
    },
    async deleteDocument(docId: string) {
      await invoke<unknown>(request, `/pm/help/${encodeURIComponent(docId.trim())}`, {
        method: 'DELETE',
        ...(topUnit ? { query: { topUnit } } : {}),
      });
    },
  };
}

export async function loadApplicationDisplayName(
  request: DocumentsRequestExecutor | undefined,
  applicationId: string,
  topUnit?: string | undefined,
): Promise<string | undefined> {
  const normalizedApplicationId = applicationId.trim();
  if (!normalizedApplicationId) {
    return undefined;
  }
  const payload = await invoke<unknown>(
    request,
    `/app/info/${encodeURIComponent(normalizedApplicationId)}`,
    withTopUnit(undefined, topUnit),
  );
  return normalizeApplicationDisplayName(payload);
}
