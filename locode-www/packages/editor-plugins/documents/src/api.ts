import { createDisplayError } from '@shenbi/i18n/core';
import { i18n } from './i18n';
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
    throw createDisplayError(() => i18n.t('errors.backendMissing', { ns: 'pluginDocuments' }));
  }
  const payload = await request<unknown>(path, options);
  if (isRecord(payload) && Object.prototype.hasOwnProperty.call(payload, 'code')) {
    if (payload.code !== 0) {
      throw new Error(
        optionalString(payload.message) ?? i18n.t('errors.backendCall', { ns: 'pluginDocuments' }),
      );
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
    throw createDisplayError(() => i18n.t('errors.invalidTree', { ns: 'pluginDocuments' }));
  }
  return value.map((record) => {
    const node = documentNode(record, applicationId);
    if (!node || !isRecord(record)) {
      throw createDisplayError(() => i18n.t('errors.invalidDocument', { ns: 'pluginDocuments' }));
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
    const normalizedDocId = requiredString(
      docId,
      i18n.t('errors.selectDocument', { ns: 'pluginDocuments' }),
    );
    const payload = await invoke<unknown>(
      request,
      `/pm/help/${encodeURIComponent(normalizedDocId)}`,
    );
    if (payload === undefined || payload === null) {
      return undefined;
    }
    const node = documentNode(payload, applicationId);
    if (!node) {
      throw createDisplayError(() => i18n.t('errors.invalidDocument', { ns: 'pluginDocuments' }));
    }
    return node;
  };

  const mutationScope = (recordApplicationId?: string) => ({
    applicationId: requiredString(
      recordApplicationId ?? applicationId,
      i18n.t('errors.applicationMissing', { ns: 'pluginDocuments' }),
    ),
    topUnit: requiredString(topUnit, i18n.t('errors.tenantMissing', { ns: 'pluginDocuments' })),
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
          docTitle: requiredString(
            record.name,
            i18n.t('errors.titleMissing', { ns: 'pluginDocuments' }),
          ),
          parentDocId: optionalString(record.parentId) ?? null,
          docFile: record.content ?? '',
        },
      });
      const created = documentNode(payload, scope.applicationId);
      if (!created) {
        // A title is not unique. Never infer a successful create from another tree node's title.
        throw createDisplayError(() => i18n.t('errors.createResponse', { ns: 'pluginDocuments' }));
      }
      return created;
    },
    async updateDocument(record: { id: string; name: string; applicationId?: string }) {
      const scope = mutationScope(record.applicationId);
      await invoke<unknown>(request, '/pm/help', {
        method: 'PUT',
        body: {
          ...scope,
          docId: requiredString(
            record.id,
            i18n.t('errors.selectDocument', { ns: 'pluginDocuments' }),
          ),
          docTitle: requiredString(
            record.name,
            i18n.t('errors.titleMissing', { ns: 'pluginDocuments' }),
          ),
        },
      });
      return loadDocumentById(record.id);
    },
    async updateContent(record: { id: string; content: string }) {
      const docId = requiredString(
        record.id,
        i18n.t('errors.selectDocument', { ns: 'pluginDocuments' }),
      );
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
          docId: requiredString(
            record.id,
            i18n.t('errors.selectDocument', { ns: 'pluginDocuments' }),
          ),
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
        `/pm/help/${encodeURIComponent(requiredString(docId, i18n.t('errors.selectDocument', { ns: 'pluginDocuments' })))}`,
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
  const normalizedApplicationId = requiredString(
    applicationId,
    i18n.t('errors.applicationMissing', { ns: 'pluginDocuments' }),
  );
  const application = await invoke<unknown>(
    request,
    `/app/info/${encodeURIComponent(normalizedApplicationId)}`,
  );
  if (!isRecord(application)) {
    throw createDisplayError(() => i18n.t('errors.applicationRead', { ns: 'pluginDocuments' }));
  }
  const topUnit = requiredString(
    application.topUnit,
    i18n.t('errors.tenantUnknown', { ns: 'pluginDocuments' }),
  );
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
