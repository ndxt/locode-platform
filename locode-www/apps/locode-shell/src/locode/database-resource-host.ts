import type { PluginFileSystemService, PluginPersistenceService } from '@shenbi/editor-plugin-api';
import {
  cloneRemoteDatabaseSnapshot,
  createBlankDatabaseDocument,
  type DatabaseResourceBindInput,
  mapBackendDatabaseTypeToDatabaseType,
  normalizeDatabaseDocument,
  type DatabaseERDocument,
  type DatabaseResourceCreateInput,
  type DatabaseResourceDetail,
  type DatabaseResourceDraftOpenInput,
  type DatabaseResourceDraftOpenResult,
  type DatabaseResourceListItem,
  type DatabaseResourceListResult,
  type DatabaseResourceReferenceListResult,
  type DatabaseResourceSummary,
  type DatabaseResourceUnbindInput,
  type DatabaseResourceUpdateInput,
  type RemoteDatabaseSnapshot,
} from '@shenbi/editor-plugin-database-er';
import {
  bindExistingLocodeDatabaseResourceWorkflow,
  createAndBindLocodeDatabaseResourceWorkflow,
  updateLocodeDatabaseResourceWorkflow,
  type LocodeDatabaseResourceApi,
} from './database-resources';
import {
  findLocodeDatabaseDraftBindingByFileId,
  findLocodeDatabaseDraftBindingByServiceId,
  getLocodeDatabaseDraftFileName,
  listLocodeDatabaseDraftBindings,
  removeLocodeDatabaseDraftBindingByServiceId,
  upsertLocodeDatabaseDraftBinding,
} from './database-draft-bindings';

interface FileOptionLike {
  label: string;
  rawValue: string;
}

export interface LocodeDatabaseCommandContext {
  applicationId?: string;
  topUnit?: string;
  userCode?: string;
  filesystem?: PluginFileSystemService;
  persistence?: PluginPersistenceService;
  openTab?: (fileId: string) => Promise<void>;
}

const physicalSchemaInflightReads = new Map<
  string,
  Promise<
    | { remoteSnapshot: RemoteDatabaseSnapshot; scanError?: undefined }
    | { remoteSnapshot?: undefined; scanError: string }
  >
>();
const physicalSchemaSuccessReads = new Map<string, RemoteDatabaseSnapshot>();
const physicalSchemaFailedReads = new Map<string, string>();

function getAvailableDatabaseFileOptions(filesystem: PluginFileSystemService): FileOptionLike[] {
  return (filesystem.queryFileOptions?.('db') ?? []).filter(
    (item): item is FileOptionLike =>
      Boolean(item) && typeof item.label === 'string' && typeof item.rawValue === 'string',
  );
}

function requireFilesystem(context: LocodeDatabaseCommandContext): PluginFileSystemService {
  if (!context.filesystem) {
    throw new Error('当前工作区文件系统不可用');
  }
  return context.filesystem;
}

function requirePersistence(context: LocodeDatabaseCommandContext): PluginPersistenceService {
  if (!context.persistence) {
    throw new Error('当前工作区持久化服务不可用');
  }
  return context.persistence;
}

function requireApplicationId(context: LocodeDatabaseCommandContext): string {
  if (!context.applicationId) {
    throw new Error('当前应用未初始化，暂时无法创建数据库资源');
  }
  return context.applicationId;
}

function requireTopUnit(context: LocodeDatabaseCommandContext): string {
  if (!context.topUnit) {
    throw new Error('当前登录态缺少 topUnit，暂时无法创建数据库资源');
  }
  return context.topUnit;
}

function buildDisabledReason(context: LocodeDatabaseCommandContext): string | undefined {
  if (!context.applicationId) {
    return '当前应用未初始化，暂时无法创建数据库资源';
  }
  if (!context.topUnit) {
    return '当前登录态缺少 topUnit，暂时无法创建数据库资源';
  }
  if (!context.filesystem || !context.persistence) {
    return '当前工作区尚未初始化完成，请稍后再试';
  }
  return undefined;
}

function syncDraftDocumentMetadata(
  document: DatabaseERDocument,
  resource: DatabaseResourceSummary,
): DatabaseERDocument {
  const nextDatabaseType = mapBackendDatabaseTypeToDatabaseType(resource.dbtype);
  if (document.name === resource.serviceName && document.databaseType === nextDatabaseType) {
    return document;
  }
  return {
    ...document,
    name: resource.serviceName,
    databaseType: nextDatabaseType,
  };
}

function buildStoredResourceSummary(binding: {
  serviceId: string;
  serviceName: string;
  dbtype?: DatabaseResourceSummary['dbtype'];
  serviceUrl?: string;
  serviceDesc?: string;
  asDefault?: string;
}): DatabaseResourceSummary {
  return {
    serviceId: binding.serviceId,
    serviceName: binding.serviceName,
    ...(binding.dbtype ? { dbtype: binding.dbtype } : {}),
    ...(binding.serviceUrl ? { serviceUrl: binding.serviceUrl } : {}),
    ...(binding.serviceDesc ? { serviceDesc: binding.serviceDesc } : {}),
    ...(binding.asDefault ? { asDefault: binding.asDefault } : {}),
  };
}

function getScanErrorMessage(error: unknown): string {
  if (error instanceof Error && error.message) {
    return error.message;
  }
  return '物理表读取失败，可稍后重试';
}

function clearPhysicalSchemaCache(serviceId: string | undefined) {
  if (!serviceId) {
    return;
  }
  physicalSchemaInflightReads.delete(serviceId);
  physicalSchemaSuccessReads.delete(serviceId);
  physicalSchemaFailedReads.delete(serviceId);
}

async function readPhysicalSchemaOnce(
  api: LocodeDatabaseResourceApi,
  resource: DatabaseResourceSummary,
  options?: {
    refreshRemoteSnapshot?: boolean;
  },
): Promise<
  | { remoteSnapshot: RemoteDatabaseSnapshot; scanError?: undefined }
  | { remoteSnapshot?: undefined; scanError: string }
> {
  const serviceId = resource.serviceId;
  if (!serviceId) {
    try {
      return {
        remoteSnapshot: await api.readPhysicalSchema(resource),
      };
    } catch (error) {
      return {
        scanError: getScanErrorMessage(error),
      };
    }
  }

  if (options?.refreshRemoteSnapshot) {
    physicalSchemaSuccessReads.delete(serviceId);
    physicalSchemaFailedReads.delete(serviceId);
  }

  const cachedSnapshot = physicalSchemaSuccessReads.get(serviceId);
  if (cachedSnapshot) {
    return {
      remoteSnapshot: cloneRemoteDatabaseSnapshot(cachedSnapshot),
    };
  }

  const cachedFailure = physicalSchemaFailedReads.get(serviceId);
  if (cachedFailure) {
    return {
      scanError: cachedFailure,
    };
  }

  const inflight = physicalSchemaInflightReads.get(serviceId);
  if (inflight) {
    return await inflight;
  }

  const request = api
    .readPhysicalSchema(resource)
    .then((remoteSnapshot) => {
      physicalSchemaSuccessReads.set(serviceId, cloneRemoteDatabaseSnapshot(remoteSnapshot));
      physicalSchemaFailedReads.delete(serviceId);
      return {
        remoteSnapshot: cloneRemoteDatabaseSnapshot(remoteSnapshot),
      };
    })
    .catch((error) => {
      const scanError = getScanErrorMessage(error);
      physicalSchemaSuccessReads.delete(serviceId);
      physicalSchemaFailedReads.set(serviceId, scanError);
      return {
        scanError,
      };
    })
    .finally(() => {
      physicalSchemaInflightReads.delete(serviceId);
    });

  physicalSchemaInflightReads.set(serviceId, request);
  return await request;
}

async function ensureLocodeDatabaseResourceDraft(
  context: LocodeDatabaseCommandContext,
  resource: DatabaseResourceSummary,
): Promise<{ fileId: string; document: DatabaseERDocument }> {
  const applicationId = requireApplicationId(context);
  const filesystem = requireFilesystem(context);
  const persistence = requirePersistence(context);
  const fileOptions = getAvailableDatabaseFileOptions(filesystem);
  const existingFileIds = new Set(fileOptions.map((item) => item.rawValue));
  const expectedDraftFileName = getLocodeDatabaseDraftFileName(resource.serviceId);

  const binding = await findLocodeDatabaseDraftBindingByServiceId(
    persistence,
    applicationId,
    resource.serviceId,
  );
  let fileId = binding && existingFileIds.has(binding.fileId) ? binding.fileId : undefined;
  if (!fileId) {
    fileId = fileOptions.find((item) => item.label === expectedDraftFileName)?.rawValue;
  }

  const blankDocument = createBlankDatabaseDocument(
    resource.serviceName,
    mapBackendDatabaseTypeToDatabaseType(resource.dbtype),
  );

  let document = blankDocument;
  let shouldWriteDocument = false;
  if (fileId) {
    const content = await filesystem.readFile(fileId).catch(() => undefined);
    if (content) {
      const normalizedDocument = normalizeDatabaseDocument(content, resource.serviceName);
      document = syncDraftDocumentMetadata(normalizedDocument, resource);
      shouldWriteDocument =
        document.name !== normalizedDocument.name ||
        document.databaseType !== normalizedDocument.databaseType;
    } else {
      document = blankDocument;
      shouldWriteDocument = true;
    }
  } else {
    fileId = await filesystem.createFile(
      expectedDraftFileName,
      'db',
      blankDocument as unknown as Record<string, unknown>,
    );
  }

  if (shouldWriteDocument) {
    await filesystem.writeFile(fileId, document as unknown as Record<string, unknown>);
  }

  await upsertLocodeDatabaseDraftBinding(persistence, {
    applicationId,
    fileId,
    serviceId: resource.serviceId,
    serviceName: resource.serviceName,
    ...(resource.dbtype ? { dbtype: resource.dbtype } : {}),
    ...(resource.serviceUrl ? { serviceUrl: resource.serviceUrl } : {}),
    ...(resource.serviceDesc ? { serviceDesc: resource.serviceDesc } : {}),
    ...(resource.asDefault ? { asDefault: resource.asDefault } : {}),
    updatedAt: new Date().toISOString(),
  });

  return {
    fileId,
    document,
  };
}

async function resolveResourceForDraft(
  context: LocodeDatabaseCommandContext,
  api: LocodeDatabaseResourceApi,
  input: DatabaseResourceDraftOpenInput,
): Promise<DatabaseResourceSummary | undefined> {
  if (input.resource) {
    return input.resource;
  }

  if (!input.fileId) {
    return undefined;
  }

  const applicationId = requireApplicationId(context);
  const persistence = requirePersistence(context);
  const binding = await findLocodeDatabaseDraftBindingByFileId(
    persistence,
    applicationId,
    input.fileId,
  );
  if (!binding) {
    return undefined;
  }

  return buildStoredResourceSummary(binding);
}

async function finalizeDraftOpen(
  context: LocodeDatabaseCommandContext,
  resource: DatabaseResourceSummary,
  options?: {
    openTab?: boolean;
    remoteSnapshot?: RemoteDatabaseSnapshot;
    scanError?: string;
  },
): Promise<DatabaseResourceDraftOpenResult> {
  const { fileId, document } = await ensureLocodeDatabaseResourceDraft(context, resource);

  if (options?.openTab !== false) {
    await context.openTab?.(fileId);
  }

  return {
    resource,
    fileId,
    document,
    ...(options?.remoteSnapshot ? { remoteSnapshot: options.remoteSnapshot } : {}),
    ...(options?.scanError ? { scanError: options.scanError } : {}),
  };
}

export async function listLocodeDatabaseResourceList(
  context: LocodeDatabaseCommandContext,
  api: LocodeDatabaseResourceApi,
): Promise<DatabaseResourceListResult> {
  const disabledReason = buildDisabledReason(context);
  if (!context.applicationId) {
    return {
      resources: [],
      canCreate: false,
      ...(disabledReason ? { disabledReason } : {}),
    };
  }

  const resources = await api.listResources({ applicationId: context.applicationId });
  const items: DatabaseResourceListItem[] =
    context.persistence && context.filesystem
      ? await (async () => {
          const bindings = await listLocodeDatabaseDraftBindings(
            context.persistence!,
            context.applicationId!,
          );
          const fileOptions = getAvailableDatabaseFileOptions(context.filesystem!);
          const existingFileIds = new Set(fileOptions.map((item) => item.rawValue));
          const bindingByServiceId = new Map(
            bindings.map((binding) => [binding.serviceId, binding]),
          );

          return resources.map((resource) => {
            const binding = bindingByServiceId.get(resource.serviceId);
            return {
              ...resource,
              ...(binding && existingFileIds.has(binding.fileId)
                ? { draftFileId: binding.fileId }
                : {}),
            };
          });
        })()
      : resources;

  return {
    resources: items,
    canCreate: !disabledReason,
    ...(disabledReason ? { disabledReason } : {}),
  };
}

export async function listLocodeReferenceableDatabaseResources(
  context: LocodeDatabaseCommandContext,
  api: LocodeDatabaseResourceApi,
): Promise<DatabaseResourceReferenceListResult> {
  const disabledReason = buildDisabledReason(context);
  if (!context.applicationId || !context.topUnit) {
    return {
      resources: [],
      canBind: false,
      ...(disabledReason ? { disabledReason } : {}),
    };
  }

  const [allResources, boundResources] = await Promise.all([
    api.listAllResources({ topUnit: context.topUnit }),
    api.listResources({ applicationId: context.applicationId }),
  ]);
  const boundIds = new Set(boundResources.map((resource) => resource.serviceId));

  return {
    resources: allResources.filter((resource) => !boundIds.has(resource.serviceId)),
    canBind: !disabledReason,
    ...(disabledReason ? { disabledReason } : {}),
  };
}

export async function openLocodeDatabaseResourceDraft(
  context: LocodeDatabaseCommandContext,
  api: LocodeDatabaseResourceApi,
  input: DatabaseResourceDraftOpenInput,
): Promise<DatabaseResourceDraftOpenResult | undefined> {
  const resource = await resolveResourceForDraft(context, api, input);
  if (!resource) {
    return undefined;
  }

  const schemaRead = await readPhysicalSchemaOnce(api, resource, {
    ...(input.refreshRemoteSnapshot !== undefined
      ? { refreshRemoteSnapshot: input.refreshRemoteSnapshot }
      : {}),
  });
  if (schemaRead.remoteSnapshot) {
    return await finalizeDraftOpen(context, resource, {
      ...(input.openTab !== undefined ? { openTab: input.openTab } : {}),
      remoteSnapshot: schemaRead.remoteSnapshot,
    });
  }

  return await finalizeDraftOpen(context, resource, {
    ...(input.openTab !== undefined ? { openTab: input.openTab } : {}),
    scanError: schemaRead.scanError,
  });
}

export async function getLocodeDatabaseResourceDetail(
  _context: LocodeDatabaseCommandContext,
  api: LocodeDatabaseResourceApi,
  input: { resourceId: string },
): Promise<DatabaseResourceDetail> {
  return await api.getResourceDetail(input);
}

export async function testLocodeDatabaseResourceConnection(
  context: LocodeDatabaseCommandContext,
  api: LocodeDatabaseResourceApi,
  input: DatabaseResourceCreateInput,
): Promise<void> {
  const topUnit = requireTopUnit(context);
  await api.testConnection({
    ...input,
    topUnit,
  });
}

export async function bindLocodeDatabaseResource(
  context: LocodeDatabaseCommandContext,
  api: LocodeDatabaseResourceApi,
  input: DatabaseResourceBindInput,
): Promise<DatabaseResourceDraftOpenResult> {
  const applicationId = requireApplicationId(context);
  const topUnit = requireTopUnit(context);

  const workflowResult = await bindExistingLocodeDatabaseResourceWorkflow(api, {
    applicationId,
    topUnit,
    resource: input.resource,
  });

  clearPhysicalSchemaCache(workflowResult.resource.serviceId);

  return await finalizeDraftOpen(context, workflowResult.resource, {
    openTab: input.openTab ?? true,
    ...(workflowResult.remoteSnapshot ? { remoteSnapshot: workflowResult.remoteSnapshot } : {}),
    ...(workflowResult.scanError ? { scanError: workflowResult.scanError } : {}),
  });
}

export async function createAndBindLocodeDatabaseResource(
  context: LocodeDatabaseCommandContext,
  api: LocodeDatabaseResourceApi,
  input: DatabaseResourceCreateInput,
): Promise<DatabaseResourceDraftOpenResult> {
  const applicationId = requireApplicationId(context);
  const topUnit = requireTopUnit(context);
  const workflowResult = await createAndBindLocodeDatabaseResourceWorkflow(api, {
    applicationId,
    topUnit,
    ...(context.userCode ? { userCode: context.userCode } : {}),
    resource: {
      ...input,
      topUnit,
    },
  });

  return await finalizeDraftOpen(context, workflowResult.resource, {
    openTab: true,
    ...(workflowResult.remoteSnapshot ? { remoteSnapshot: workflowResult.remoteSnapshot } : {}),
    ...(workflowResult.scanError ? { scanError: workflowResult.scanError } : {}),
  });
}

export async function updateLocodeDatabaseResource(
  context: LocodeDatabaseCommandContext,
  api: LocodeDatabaseResourceApi,
  input: DatabaseResourceUpdateInput,
): Promise<DatabaseResourceSummary> {
  const topUnit = requireTopUnit(context);
  const updatedResource = await updateLocodeDatabaseResourceWorkflow(api, {
    topUnit,
    resource: input,
  });
  clearPhysicalSchemaCache(updatedResource.serviceId);
  return updatedResource;
}

export async function unbindLocodeDatabaseResource(
  context: LocodeDatabaseCommandContext,
  api: LocodeDatabaseResourceApi,
  input: DatabaseResourceUnbindInput,
): Promise<void> {
  const applicationId = requireApplicationId(context);
  const persistence = requirePersistence(context);

  await api.unbindResource({
    applicationId,
    resourceId: input.resourceId,
  });
  await removeLocodeDatabaseDraftBindingByServiceId(persistence, applicationId, input.resourceId);
  clearPhysicalSchemaCache(input.resourceId);
}
