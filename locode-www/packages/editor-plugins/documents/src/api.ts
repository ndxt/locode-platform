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
  const name = pickString(value, ['name', 'title']);
  if (!id || !name) {
    return undefined;
  }
  const content = pickString(value, ['content', 'body', 'markdown']);
  const applicationId = pickString(value, ['applicationId']) ?? fallbackApplicationId;
  return {
    id,
    applicationId,
    parentId:
      typeof value.parentId === 'string'
        ? value.parentId
        : value.parentId === null
          ? null
          : undefined,
    name,
    sortOrder: pickNumber(value, ['sortOrder', 'order']),
    ...(content ? { content } : {}),
    ...(typeof value.updatedAt === 'string' || typeof value.updatedAt === 'number'
      ? { updatedAt: value.updatedAt }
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

export function createDocumentsApiClient(options: DocumentsApiClientOptions = {}) {
  const request = options.request;
  const applicationId = options.applicationId?.trim() ?? '';
  const topUnit = options.topUnit?.trim() ?? '';

  return {
    async loadTree(nextApplicationId = applicationId): Promise<DocumentNode[]> {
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
    },
    async loadDocument(docId: string): Promise<DocumentNode | undefined> {
      const normalizedDocId = docId.trim();
      if (!normalizedDocId) {
        return undefined;
      }
      const payload = await invoke<unknown>(
        request,
        `/pm/help/${encodeURIComponent(normalizedDocId)}`,
        withTopUnit(undefined, topUnit),
      );
      return normalizeDocumentNode(payload, applicationId);
    },
    async createDocument(record: Partial<DocumentNode> & { name: string; applicationId?: string }) {
      const payload = await invoke<unknown>(request, '/pm/help', {
        method: 'POST',
        body: {
          ...record,
          applicationId: record.applicationId?.trim() || applicationId,
          ...(topUnit ? { topUnit } : {}),
        },
      });
      return normalizeDocumentNode(payload, record.applicationId?.trim() || applicationId);
    },
    async updateDocument(record: Partial<DocumentNode> & { id: string }) {
      const payload = await invoke<unknown>(request, '/pm/help', {
        method: 'PUT',
        body: {
          ...record,
          applicationId: record.applicationId?.trim() || applicationId,
          ...(topUnit ? { topUnit } : {}),
        },
      });
      return normalizeDocumentNode(payload, record.applicationId?.trim() || applicationId);
    },
    async updateContent(record: { id: string; content: string }) {
      const payload = await invoke<unknown>(request, '/pm/help/content', {
        method: 'PUT',
        body: {
          ...record,
          ...(topUnit ? { topUnit } : {}),
        },
      });
      return normalizeDocumentNode(payload, applicationId);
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
        body: {
          ...record,
          applicationId: record.applicationId?.trim() || applicationId,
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
