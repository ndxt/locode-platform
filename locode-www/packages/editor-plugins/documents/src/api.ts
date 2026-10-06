import type {
  DocumentNode,
  DocumentsAccess,
  DocumentsApiClientOptions,
  DocumentsBackendRequestOptions,
  DocumentsRequestExecutor,
} from './types';

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function optionalString(value: unknown): string | undefined {
  return typeof value === 'string' && value.trim() ? value.trim() : undefined;
}

async function invoke<T>(
  request: DocumentsRequestExecutor | undefined,
  path: string,
  options?: DocumentsBackendRequestOptions,
): Promise<T> {
  if (!request) {
    throw new Error('当前环境缺少文档后台接口。');
  }
  const payload = await request<unknown>(path, options);
  if (isRecord(payload) && Object.prototype.hasOwnProperty.call(payload, 'code')) {
    if (payload.code !== 0) {
      throw new Error(optionalString(payload.message) ?? '文档后台接口调用失败。');
    }
    return payload.data as T;
  }
  return payload as T;
}

/** The backend exposes HelpDoc records, with docId/docTitle/parentDocId/docFile fields. */
function documentNode(value: unknown, applicationId: string): DocumentNode | undefined {
  if (!isRecord(value)) {
    return undefined;
  }
  const id = optionalString(value.docId);
  const name = optionalString(value.docTitle);
  if (!id || !name) {
    return undefined;
  }
  return {
    id,
    applicationId: optionalString(value.applicationId) ?? applicationId,
    parentId: optionalString(value.parentDocId) ?? null,
    name,
    sortOrder:
      typeof value.docOrder === 'number' && Number.isFinite(value.docOrder) ? value.docOrder : 0,
    // Empty content and leading/trailing whitespace are part of the saved document.
    ...(typeof value.docFile === 'string' ? { content: value.docFile } : {}),
    ...(typeof value.lastUpdateTime === 'string' || typeof value.lastUpdateTime === 'number'
      ? { updatedAt: value.lastUpdateTime }
      : {}),
  };
}

function documentTree(value: unknown, applicationId: string): DocumentNode[] {
  if (!Array.isArray(value)) {
    throw new Error('文档后台返回了无效的目录。');
  }
  return value.map((record) => {
    const node = documentNode(record, applicationId);
    if (!node || !isRecord(record)) {
      throw new Error('文档后台返回了无效的文档信息。');
    }
    return {
      ...node,
      ...(record.children !== undefined && record.children !== null
        ? { children: documentTree(record.children, node.applicationId) }
        : {}),
    };
  });
}

function requiredString(value: unknown, message: string): string {
  const normalized = optionalString(value);
  if (!normalized) {
    throw new Error(message);
  }
  return normalized;
}

export function createDocumentsApiClient(options: DocumentsApiClientOptions = {}) {
  const request = options.request;
  const applicationId = options.applicationId?.trim() ?? '';
  const topUnit = options.topUnit?.trim() ?? '';

  const loadDocumentById = async (docId: string): Promise<DocumentNode | undefined> => {
    const normalizedDocId = requiredString(docId, '请选择文档。');
    const payload = await invoke<unknown>(
      request,
      `/pm/help/${encodeURIComponent(normalizedDocId)}`,
    );
    if (payload === undefined || payload === null) {
      return undefined;
    }
    const node = documentNode(payload, applicationId);
    if (!node) {
      throw new Error('文档后台返回了无效的文档信息。');
    }
    return node;
  };

  const mutationScope = (recordApplicationId?: string) => ({
    applicationId: requiredString(recordApplicationId ?? applicationId, '缺少文档所属应用。'),
    topUnit: requiredString(topUnit, '缺少文档所属租户，请重新加载页面。'),
  });

  return {
    async loadTree(nextApplicationId = applicationId): Promise<DocumentNode[]> {
      const normalizedApplicationId = nextApplicationId.trim();
      if (!normalizedApplicationId) {
        return [];
      }
      const payload = await invoke<unknown>(
        request,
        `/pm/help/tree/${encodeURIComponent(normalizedApplicationId)}`,
      );
      return documentTree(payload, normalizedApplicationId);
    },
    async loadDocument(docId: string): Promise<DocumentNode | undefined> {
      return loadDocumentById(docId);
    },
    async createDocument(record: {
      name: string;
      applicationId?: string;
      parentId?: string | null;
      content?: string;
    }): Promise<DocumentNode> {
      const scope = mutationScope(record.applicationId);
      const payload = await invoke<unknown>(request, '/pm/help', {
        method: 'POST',
        body: {
          ...scope,
          docTitle: requiredString(record.name, '请输入文档标题。'),
          parentDocId: optionalString(record.parentId) ?? null,
          docFile: record.content ?? '',
        },
      });
      const created = documentNode(payload, scope.applicationId);
      if (!created) {
        // A title is not unique. Never infer a successful create from another tree node's title.
        throw new Error('新建文档未返回文档信息，请刷新目录确认结果。');
      }
      return created;
    },
    async updateDocument(record: { id: string; name: string; applicationId?: string }) {
      const scope = mutationScope(record.applicationId);
      await invoke<unknown>(request, '/pm/help', {
        method: 'PUT',
        body: {
          ...scope,
          docId: requiredString(record.id, '请选择文档。'),
          docTitle: requiredString(record.name, '请输入文档标题。'),
        },
      });
      return loadDocumentById(record.id);
    },
    async updateContent(record: { id: string; content: string }) {
      const docId = requiredString(record.id, '请选择文档。');
      await invoke<unknown>(request, '/pm/help/content', {
        method: 'PUT',
        query: { docId },
        body: { docFile: record.content },
      });
      return loadDocumentById(docId);
    },
    async moveDocument(record: {
      id: string;
      applicationId?: string;
      parentId?: string | null;
      sortOrder?: number;
    }) {
      await invoke<unknown>(request, '/pm/help/move', {
        method: 'PUT',
        query: {
          docId: requiredString(record.id, '请选择文档。'),
          newParentDocId: optionalString(record.parentId) ?? '',
          ...(typeof record.sortOrder === 'number' && Number.isFinite(record.sortOrder)
            ? { docOrder: record.sortOrder }
            : {}),
        },
      });
    },
    async deleteDocument(docId: string) {
      await invoke<unknown>(
        request,
        `/pm/help/${encodeURIComponent(requiredString(docId, '请选择文档。'))}`,
        { method: 'DELETE' },
      );
    },
  };
}

/** Resolve the application's real tenant before checking the signed-in user's maintenance role. */
export async function loadDocumentsAccess(
  request: DocumentsRequestExecutor | undefined,
  applicationId: string,
  authenticated: boolean,
): Promise<DocumentsAccess> {
  const normalizedApplicationId = requiredString(applicationId, '缺少文档所属应用。');
  const application = await invoke<unknown>(
    request,
    `/app/info/${encodeURIComponent(normalizedApplicationId)}`,
  );
  if (!isRecord(application)) {
    throw new Error('无法读取文档所属应用。');
  }
  const topUnit = requiredString(application.topUnit, '无法确定文档所属租户。');
  const applicationName = optionalString(application.appName);
  let editable = false;
  if (authenticated) {
    const power = await invoke<unknown>(
      request,
      `/sys/auth/userPower/${encodeURIComponent(topUnit)}`,
    );
    const roles = isRecord(power) && isRecord(power.userGroupRoles) ? power.userGroupRoles : {};
    const tenantRole = isRecord(roles[topUnit]) ? roles[topUnit].roleCode : undefined;
    const projectRole = isRecord(roles[normalizedApplicationId])
      ? roles[normalizedApplicationId].roleCode
      : undefined;
    editable =
      (typeof tenantRole === 'string' && ['tenantAdmin', 'tenantOwner'].includes(tenantRole)) ||
      (typeof projectRole === 'string' && ['developer', 'manager'].includes(projectRole));
  }
  return { topUnit, editable, ...(applicationName ? { applicationName } : {}) };
}
