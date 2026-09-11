import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import * as antd from 'antd';
import {
  getPluginCommandAccess,
  getPluginFeedbackAccess,
  getPluginStorageAccess,
  getPluginWorkspaceAccess,
  type SidebarTabRenderContext,
} from '@shenbi/editor-plugin-api';
import { Database, LoaderCircle, Pencil, Plus, Trash2 } from 'lucide-react';
import { compareDatabaseSchemas } from '../compare';
import {
  createEmptyDatabaseDocument,
  normalizeDatabaseDocument,
  parseDatabaseType,
} from '../document';
import {
  createMockDatabaseResources,
  isMockDatabaseDocument,
  rehydrateMockDatabaseDocument,
} from '../mock-data';
import { useDatabaseErStore } from '../store';
import { DatabaseBrandIcon } from './DatabaseBrandIcon';
import { DatabaseResourceCreateModal } from './DatabaseResourceCreateModal';
import type {
  DatabaseERDocument,
  DatabaseResourceCreateInput,
  DatabaseResourceDetail,
  DatabaseResourceDraftOpenResult,
  DatabaseResourceListItem,
  DatabaseResourceListResult,
  DatabaseResourceSummary,
  DatabaseTableDesignDocumentItem,
  DatabaseTableDesignDocumentListResult,
  DatabaseType,
} from '../types';
import '../styles/er.css';

export interface DatabaseSidebarPanelProps {
  context: SidebarTabRenderContext;
}

interface DatabaseOption {
  label: string;
  rawValue: string;
  type: DatabaseType;
}

type SidebarMode = 'probing' | 'local' | 'locode';

const locodeResourcesInflightByWorkspace = new Map<
  string,
  Promise<DatabaseResourceListResult | undefined>
>();

const DATABASE_TYPE_META: Record<
  DatabaseType,
  {
    badge: string;
    label: string;
  }
> = {
  generic: { badge: 'DB', label: '通用数据库' },
  mysql: { badge: 'MY', label: 'MySQL' },
  oracle: { badge: 'OR', label: 'Oracle' },
  postgresql: { badge: 'PG', label: 'PostgreSQL' },
  sqlserver: { badge: 'MS', label: 'SQL Server' },
};

function isCommandNotFoundError(error: unknown): boolean {
  return error instanceof Error && error.message.includes('Command not found');
}

function promptForDatabaseType(
  currentType: DatabaseType,
  feedbackAccess?: ReturnType<typeof getPluginFeedbackAccess>,
): DatabaseType | undefined {
  const nextInput = window
    .prompt('请输入数据库类型（mysql / oracle / postgresql / sqlserver / generic）', currentType)
    ?.trim();

  if (!nextInput) {
    return undefined;
  }

  const nextType = parseDatabaseType(nextInput);
  if (!nextType) {
    feedbackAccess?.notifications?.warning?.(
      '数据库类型仅支持 mysql / oracle / postgresql / sqlserver / generic。',
    );
    return undefined;
  }

  return nextType;
}

function DatabaseTypeIcon({ type }: { type: DatabaseType }) {
  const meta = DATABASE_TYPE_META[type];
  return (
    <span
      className={`database-sidebar__database-icon database-sidebar__database-icon--${type}`}
      title={meta.label}
      aria-label={meta.label}
    >
      <span>{meta.badge}</span>
    </span>
  );
}

function isLocodeResourceActive(
  resource: DatabaseResourceListItem,
  activeDatabaseId: string | undefined,
  activeServiceId: string | undefined,
) {
  const serviceId = resource.serviceId.trim();
  if (serviceId && activeServiceId === serviceId) {
    return true;
  }
  if (!activeDatabaseId) {
    return false;
  }
  if (resource.draftFileId === activeDatabaseId) {
    return true;
  }
  return Boolean(
    serviceId && (activeDatabaseId === serviceId || activeDatabaseId.endsWith(`_${serviceId}`)),
  );
}

/**
 * 无资源关联的文档画布（模块级/空白设计）以 docId 为草稿定位键
 */
function isTableDesignDocumentActive(
  doc: Pick<DatabaseTableDesignDocumentItem, 'docId' | 'draftFileId' | 'resource'>,
  activeDatabaseId: string | undefined,
  activeServiceId: string | undefined,
) {
  if (doc.resource) {
    return isLocodeResourceActive(doc.resource, activeDatabaseId, activeServiceId);
  }
  if (activeServiceId === doc.docId) {
    return true;
  }
  if (!activeDatabaseId) {
    return false;
  }
  if (activeDatabaseId === doc.docId) {
    return true;
  }
  return Boolean(
    doc.draftFileId &&
      (activeDatabaseId === doc.draftFileId || activeDatabaseId.endsWith(`_${doc.docId}`)),
  );
}

export function DatabaseSidebarPanel({ context }: DatabaseSidebarPanelProps) {
  const pluginContext = context.environment.pluginContext;
  const commandAccess = useMemo(
    () => (pluginContext ? getPluginCommandAccess(pluginContext) : undefined),
    [pluginContext],
  );
  const storageAccess = useMemo(
    () => (pluginContext ? getPluginStorageAccess(pluginContext) : undefined),
    [pluginContext],
  );
  const feedbackAccess = useMemo(
    () => (pluginContext ? getPluginFeedbackAccess(pluginContext) : undefined),
    [pluginContext],
  );
  const workspaceAccess = useMemo(
    () => (pluginContext ? getPluginWorkspaceAccess(pluginContext) : undefined),
    [pluginContext],
  );
  const confirmAction = useCallback(
    async (message: string) => {
      if (feedbackAccess?.dialogs?.confirm) {
        return await feedbackAccess.dialogs.confirm(message);
      }
      return await new Promise<boolean>((resolve) => {
        let settled = false;
        const finish = (result: boolean) => {
          if (settled) {
            return;
          }
          settled = true;
          resolve(result);
        };
        antd.Modal.confirm({
          title: '确认操作',
          content: message,
          centered: true,
          okText: '确定',
          cancelText: '取消',
          onOk: () => {
            finish(true);
          },
          onCancel: () => {
            finish(false);
          },
        });
      });
    },
    [feedbackAccess],
  );
  const workspaceId = workspaceAccess?.getWorkspaceId() ?? '__default__';

  const activeDatabaseId = useDatabaseErStore((state) => state.activeDatabaseId);
  const documentsByFileId = useDatabaseErStore((state) => state.documentsByFileId);
  const currentFileId = typeof context.file?.id === 'string' ? context.file.id.trim() : '';
  const activeFileId =
    context.file?.type === 'db' && currentFileId.length > 0 ? currentFileId : undefined;
  const activeLocodeDatabaseId = activeFileId ?? activeDatabaseId;
  const [activeLocodeServiceId, setActiveLocodeServiceId] = useState<string | undefined>();
  const setActiveDatabaseId = useDatabaseErStore((state) => state.setActiveDatabaseId);
  const setDocument = useDatabaseErStore((state) => state.setDocument);
  const removeDocument = useDatabaseErStore((state) => state.removeDocument);
  const setCompareResult = useDatabaseErStore((state) => state.setCompareResult);
  const clearCompareResult = useDatabaseErStore((state) => state.clearCompareResult);
  const setFocusedCompareTable = useDatabaseErStore((state) => state.setFocusedCompareTable);

  const queriedFileEntries = (storageAccess?.filesystem?.queryFileOptions?.('db') ?? [])
    .filter(
      (item): item is { label: string; rawValue: string } =>
        typeof item?.label === 'string' && typeof item?.rawValue === 'string',
    )
    .map((item) => ({
      label: item.label,
      rawValue: item.rawValue,
    }));
  const fileEntriesKey = queriedFileEntries
    .map((item) => `${item.rawValue}:${item.label}`)
    .join('|');
  const fileEntries = useMemo(() => queriedFileEntries, [fileEntriesKey]);

  const [sidebarMode, setSidebarMode] = useState<SidebarMode>('probing');
  const [databaseOptions, setDatabaseOptions] = useState<DatabaseOption[]>([]);
  const [isBootstrappingMockDatabases, setIsBootstrappingMockDatabases] = useState(false);
  const [locodeResources, setLocodeResources] = useState<DatabaseResourceListResult>({
    resources: [],
    canCreate: false,
  });
  const [isLoadingLocodeResources, setIsLoadingLocodeResources] = useState(false);
  const [tableDesignDocuments, setTableDesignDocuments] =
    useState<DatabaseTableDesignDocumentListResult>({
      documents: [],
      canCreate: false,
    });
  const [isLoadingTableDesignDocuments, setIsLoadingTableDesignDocuments] = useState(false);
  const [openingServiceId, setOpeningServiceId] = useState<string | undefined>();
  const [editingResource, setEditingResource] = useState<{
    summary: DatabaseResourceListItem;
    detail: DatabaseResourceDetail;
  } | null>(null);
  const locodeResourcesLoadPromiseRef = useRef<Promise<
    DatabaseResourceListResult | undefined
  > | null>(null);
  const openingResourcePromiseRef = useRef<{
    serviceId: string;
    promise: Promise<void>;
  } | null>(null);

  useEffect(() => {
    if (!activeFileId) {
      setActiveLocodeServiceId(undefined);
      return undefined;
    }

    const cachedServiceId = documentsByFileId[activeFileId]?.locodeResource?.serviceId;
    if (cachedServiceId) {
      setActiveLocodeServiceId(cachedServiceId);
      return undefined;
    }

    const readFile = storageAccess?.filesystem?.readFile;
    if (!readFile) {
      setActiveLocodeServiceId(undefined);
      return undefined;
    }

    let canceled = false;
    void Promise.resolve(readFile(activeFileId))
      .then((content) => {
        if (canceled) {
          return;
        }
        const document = normalizeDatabaseDocument(content);
        setActiveLocodeServiceId(document.locodeResource?.serviceId);
      })
      .catch(() => {
        if (!canceled) {
          setActiveLocodeServiceId(undefined);
        }
      });
    return () => {
      canceled = true;
    };
  }, [activeFileId, documentsByFileId, storageAccess]);

  const applyResourceDraftResult = useCallback(
    (
      result: DatabaseResourceDraftOpenResult,
      options?: {
        activate?: boolean;
      },
    ) => {
      const nextDocument = result.document;
      setDocument(result.fileId, nextDocument);
      if (options?.activate ?? true) {
        setActiveDatabaseId(result.fileId);
      }
      setFocusedCompareTable(result.fileId, undefined);

      if (result.schemaBundle) {
        setCompareResult(
          result.fileId,
          compareDatabaseSchemas(nextDocument, result.schemaBundle.metadata, {
            draftSnapshot: result.schemaBundle.draft,
            physicalDrift: result.schemaBundle.physicalDrift,
            scannedAt: result.schemaBundle.scannedAt,
            debugDifferences: true,
            debugSource: `sidebar.openResourceDraft:${result.schemaBundleSource ?? 'unknown'}`,
          }),
        );
      } else if (result.scanError) {
        clearCompareResult(result.fileId);
      }

      setLocodeResources((previous) => ({
        ...previous,
        resources: previous.resources.some(
          (resource) => resource.serviceId === result.resource.serviceId,
        )
          ? previous.resources.map((resource) =>
              resource.serviceId === result.resource.serviceId
                ? {
                    ...resource,
                    ...result.resource,
                    draftFileId: result.fileId,
                  }
                : resource,
            )
          : [
              {
                ...result.resource,
                draftFileId: result.fileId,
              },
              ...previous.resources,
            ],
      }));

      if (result.scanError) {
        feedbackAccess?.notifications?.warning?.(`物理表读取失败，可稍后重试：${result.scanError}`);
      }
    },
    [
      clearCompareResult,
      feedbackAccess,
      setActiveDatabaseId,
      setCompareResult,
      setDocument,
      setFocusedCompareTable,
    ],
  );

  const loadLocodeResources = useCallback(async () => {
    if (locodeResourcesLoadPromiseRef.current) {
      return await locodeResourcesLoadPromiseRef.current;
    }

    const globalInflight = locodeResourcesInflightByWorkspace.get(workspaceId);
    if (globalInflight) {
      locodeResourcesLoadPromiseRef.current = globalInflight;
      return await globalInflight;
    }

    const request = (async () => {
      if (!commandAccess) {
        setSidebarMode('local');
        return undefined;
      }

      setIsLoadingLocodeResources(true);
      try {
        const result = (await commandAccess.execute('locode.database.listResources')) as
          | DatabaseResourceListResult
          | undefined;
        if (!result || !Array.isArray(result.resources)) {
          setSidebarMode('local');
          return undefined;
        }
        setLocodeResources(result);
        setSidebarMode('locode');
        return result;
      } catch (error) {
        if (isCommandNotFoundError(error)) {
          setSidebarMode('local');
          return undefined;
        }
        const fallbackResult: DatabaseResourceListResult = {
          resources: [],
          canCreate: false,
          disabledReason:
            error instanceof Error && error.message ? error.message : '数据库资源加载失败',
        };
        setLocodeResources(fallbackResult);
        setSidebarMode('locode');
        feedbackAccess?.notifications?.warning?.(
          error instanceof Error && error.message
            ? `数据库资源加载失败：${error.message}`
            : '数据库资源加载失败',
        );
        return fallbackResult;
      } finally {
        setIsLoadingLocodeResources(false);
      }
    })().finally(() => {
      if (locodeResourcesLoadPromiseRef.current === request) {
        locodeResourcesLoadPromiseRef.current = null;
      }
      if (locodeResourcesInflightByWorkspace.get(workspaceId) === request) {
        locodeResourcesInflightByWorkspace.delete(workspaceId);
      }
    });

    locodeResourcesLoadPromiseRef.current = request;
    locodeResourcesInflightByWorkspace.set(workspaceId, request);
    return await request;
  }, [commandAccess, feedbackAccess, workspaceId]);

  const loadTableDesignDocuments = useCallback(async () => {
    if (!commandAccess) {
      return;
    }

    setIsLoadingTableDesignDocuments(true);
    try {
      const result = (await commandAccess.execute('locode.database.listTableDesignDocuments')) as
        | DatabaseTableDesignDocumentListResult
        | undefined;
      setTableDesignDocuments(
        result && Array.isArray(result.documents) ? result : { documents: [], canCreate: false },
      );
    } catch (error) {
      feedbackAccess?.notifications?.warning?.(
        error instanceof Error && error.message
          ? `设计文档加载失败：${error.message}`
          : '设计文档加载失败',
      );
    } finally {
      setIsLoadingTableDesignDocuments(false);
    }
  }, [commandAccess, feedbackAccess]);

  useEffect(() => {
    setSidebarMode('probing');
    setLocodeResources({
      resources: [],
      canCreate: false,
    });
    setTableDesignDocuments({
      documents: [],
      canCreate: false,
    });
  }, [workspaceId]);

  useEffect(() => {
    if (sidebarMode !== 'probing') {
      return;
    }
    void loadLocodeResources();
  }, [loadLocodeResources, sidebarMode]);

  useEffect(() => {
    if (sidebarMode !== 'locode') {
      return;
    }
    void loadTableDesignDocuments();
  }, [loadTableDesignDocuments, sidebarMode]);

  useEffect(() => {
    if (sidebarMode !== 'locode') {
      return;
    }
    if (locodeResources.disabledReason !== '当前工作区尚未初始化完成，请稍后再试') {
      return;
    }
    if (!storageAccess?.filesystem) {
      return;
    }
    void loadLocodeResources();
  }, [loadLocodeResources, locodeResources.disabledReason, sidebarMode, storageAccess]);

  useEffect(() => {
    if (sidebarMode !== 'local') {
      return;
    }

    let canceled = false;

    const loadDatabaseOptions = async () => {
      const nextOptions = await Promise.all(
        fileEntries.map(async (item) => {
          const cachedDocument = documentsByFileId[item.rawValue];
          if (cachedDocument) {
            return {
              label: cachedDocument.name,
              rawValue: item.rawValue,
              type: cachedDocument.databaseType ?? 'generic',
            };
          }

          const content = await storageAccess?.filesystem
            ?.readFile?.(item.rawValue)
            .catch(() => undefined);
          const document = content ? normalizeDatabaseDocument(content, item.label) : undefined;
          let effectiveDocument = document;

          if (document && isMockDatabaseDocument(document)) {
            const hydratedDocument = rehydrateMockDatabaseDocument(document);
            if (JSON.stringify(hydratedDocument) !== JSON.stringify(document)) {
              await storageAccess?.filesystem?.writeFile?.(
                item.rawValue,
                hydratedDocument as unknown as Record<string, unknown>,
              );
            }
            if (hydratedDocument.name !== item.label) {
              await commandAccess?.execute('fs.rename', {
                nodeId: item.rawValue,
                newName: hydratedDocument.name,
              });
            }
            setDocument(item.rawValue, hydratedDocument);
            effectiveDocument = hydratedDocument;
          }

          return {
            label: effectiveDocument?.name ?? item.label,
            rawValue: item.rawValue,
            type: effectiveDocument?.databaseType ?? 'generic',
          };
        }),
      );

      if (!canceled) {
        setDatabaseOptions(nextOptions);
      }
    };

    void loadDatabaseOptions();

    return () => {
      canceled = true;
    };
  }, [commandAccess, documentsByFileId, fileEntries, setDocument, sidebarMode, storageAccess]);

  useEffect(() => {
    if (sidebarMode !== 'local') {
      return;
    }

    let canceled = false;

    const bootstrapMockDatabases = async () => {
      if (
        isBootstrappingMockDatabases ||
        fileEntries.length > 0 ||
        databaseOptions.length > 0 ||
        !commandAccess
      ) {
        return;
      }

      setIsBootstrappingMockDatabases(true);
      const mockResources = createMockDatabaseResources();
      const nextOptions: DatabaseOption[] = [];

      for (const resource of mockResources) {
        const result = (await commandAccess.execute('fs.createFile', {
          name: resource.name,
          fileType: 'db',
          content: resource.content,
        })) as { id?: string } | undefined;

        if (!result?.id) {
          continue;
        }

        setDocument(result.id, resource.content);
        nextOptions.push({
          label: resource.name,
          rawValue: result.id,
          type: resource.type,
        });
      }

      if (!canceled && nextOptions.length > 0) {
        setDatabaseOptions(nextOptions);
        feedbackAccess?.notifications?.success?.('已加载预置数据库数据。');
      }

      if (!canceled) {
        setIsBootstrappingMockDatabases(false);
      }
    };

    void bootstrapMockDatabases();

    return () => {
      canceled = true;
    };
  }, [
    commandAccess,
    databaseOptions.length,
    feedbackAccess,
    fileEntries.length,
    isBootstrappingMockDatabases,
    setDocument,
    sidebarMode,
  ]);

  const openLocalDatabase = useCallback(
    async (fileId: string) => {
      setActiveDatabaseId(fileId);
      await commandAccess?.execute('tab.open', { fileId });
    },
    [commandAccess, setActiveDatabaseId],
  );

  const openLocodeResource = useCallback(
    async (resource: DatabaseResourceListItem) => {
      if (!commandAccess) {
        return;
      }

      const serviceId = resource.serviceId;
      const inflight = openingResourcePromiseRef.current;
      if (inflight?.serviceId === serviceId) {
        await inflight.promise.catch(() => undefined);
        return;
      }

      let request!: Promise<void>;
      request = (async () => {
        setOpeningServiceId(serviceId);
        const result = (await commandAccess.execute('locode.database.openResourceDraft', {
          resource,
          openTab: true,
        })) as DatabaseResourceDraftOpenResult | undefined;

        if (!result) {
          feedbackAccess?.notifications?.warning?.('未找到数据库资源对应的内部草稿。');
          return;
        }

        applyResourceDraftResult(result);
      })();
      openingResourcePromiseRef.current = { serviceId, promise: request };

      try {
        await request;
      } catch (error) {
        feedbackAccess?.notifications?.error?.(
          error instanceof Error && error.message ? error.message : '数据库资源打开失败。',
        );
      } finally {
        if (openingResourcePromiseRef.current?.promise === request) {
          openingResourcePromiseRef.current = null;
        }
        setOpeningServiceId((current) => (current === serviceId ? undefined : current));
      }
    },
    [applyResourceDraftResult, commandAccess, feedbackAccess],
  );

  const openTableDesignDocument = useCallback(
    async (doc: DatabaseTableDesignDocumentItem) => {
      if (!commandAccess) {
        return;
      }

      const docId = doc.docId;
      const inflight = openingResourcePromiseRef.current;
      if (inflight?.serviceId === docId) {
        await inflight.promise.catch(() => undefined);
        return;
      }

      let request!: Promise<void>;
      request = (async () => {
        setOpeningServiceId(docId);
        const result = (await commandAccess.execute('locode.database.openTableDesignDocument', {
          docId,
          openTab: true,
        })) as DatabaseResourceDraftOpenResult | undefined;

        if (!result) {
          feedbackAccess?.notifications?.warning?.('设计文档内容为空或格式不受支持，无法打开。');
          return;
        }

        applyResourceDraftResult(result);
      })();
      openingResourcePromiseRef.current = { serviceId: docId, promise: request };

      try {
        await request;
      } catch (error) {
        feedbackAccess?.notifications?.error?.(
          error instanceof Error && error.message ? error.message : '设计文档打开失败。',
        );
      } finally {
        if (openingResourcePromiseRef.current?.promise === request) {
          openingResourcePromiseRef.current = null;
        }
        setOpeningServiceId((current) => (current === docId ? undefined : current));
      }
    },
    [applyResourceDraftResult, commandAccess, feedbackAccess],
  );

  const handleOpenTableDesignDocument = useCallback(
    (doc: DatabaseTableDesignDocumentItem) => {
      if (doc.resource) {
        void openLocodeResource(doc.resource);
        return;
      }
      void openTableDesignDocument(doc);
    },
    [openLocodeResource, openTableDesignDocument],
  );

  const handleCreateTableDesignDocument = useCallback(async () => {
    if (!commandAccess) {
      return;
    }

    const docName = window.prompt('请输入设计文档名称', '未命名设计')?.trim();
    if (!docName) {
      return;
    }

    try {
      await commandAccess.execute('locode.database.createTableDesignDocument', { docName });
      feedbackAccess?.notifications?.success?.(`已创建设计文档「${docName}」。`);
      await loadTableDesignDocuments();
    } catch (error) {
      feedbackAccess?.notifications?.error?.(
        error instanceof Error && error.message ? error.message : '设计文档创建失败。',
      );
    }
  }, [commandAccess, feedbackAccess, loadTableDesignDocuments]);

  const handleDeleteTableDesignDocument = useCallback(
    async (doc: DatabaseTableDesignDocumentItem) => {
      if (!commandAccess) {
        return;
      }

      const message = doc.resource
        ? `确认删除「${doc.docName}」的设计文档吗？数据库连接不受影响，重新打开并保存设计后会自动重建。`
        : `确认删除设计文档「${doc.docName}」吗？`;
      if (!(await confirmAction(message))) {
        return;
      }

      try {
        await commandAccess.execute('locode.database.deleteTableDesignDocument', {
          docId: doc.docId,
        });
        feedbackAccess?.notifications?.success?.(`已删除设计文档「${doc.docName}」。`);
        await loadTableDesignDocuments();
      } catch (error) {
        feedbackAccess?.notifications?.error?.(
          error instanceof Error && error.message ? error.message : '设计文档删除失败。',
        );
      }
    },
    [commandAccess, confirmAction, feedbackAccess, loadTableDesignDocuments],
  );

  const handleOpenEditLocodeResource = useCallback(
    async (resource: DatabaseResourceListItem) => {
      if (!commandAccess) {
        return;
      }

      try {
        const detail = (await commandAccess.execute('locode.database.getResourceDetail', {
          resourceId: resource.serviceId,
        })) as DatabaseResourceDetail | undefined;

        if (!detail) {
          feedbackAccess?.notifications?.warning?.('数据库资源详情读取失败。');
          return;
        }

        setEditingResource({
          summary: resource,
          detail: {
            ...resource,
            ...detail,
          },
        });
      } catch (error) {
        feedbackAccess?.notifications?.error?.(
          error instanceof Error && error.message ? error.message : '数据库资源详情读取失败。',
        );
      }
    },
    [commandAccess, feedbackAccess],
  );

  const handleUpdateLocodeResource = useCallback(
    async (input: DatabaseResourceCreateInput) => {
      if (!commandAccess || !editingResource) {
        return;
      }

      try {
        const updatedResource = (await commandAccess.execute('locode.database.updateResource', {
          serviceId: editingResource.summary.serviceId,
          ...input,
        })) as DatabaseResourceSummary | undefined;

        if (!updatedResource) {
          feedbackAccess?.notifications?.error?.('数据库资源更新失败。');
          return;
        }

        if (editingResource.summary.draftFileId === activeDatabaseId) {
          const refreshedDraft = (await commandAccess.execute('locode.database.openResourceDraft', {
            resource: {
              ...editingResource.summary,
              ...updatedResource,
            },
            openTab: false,
            refreshSchemaBundle: true,
          })) as DatabaseResourceDraftOpenResult | undefined;

          if (refreshedDraft) {
            applyResourceDraftResult(refreshedDraft);
            void Promise.resolve(
              commandAccess.execute('locode.database.enqueueDiffScan', {
                fileId: refreshedDraft.fileId,
                force: true,
              }),
            ).catch(() => undefined);
          }
        }

        setEditingResource(null);
        await loadLocodeResources();
        await loadTableDesignDocuments();
        feedbackAccess?.notifications?.success?.(
          `已更新数据库资源「${updatedResource.serviceName}」。`,
        );
      } catch (error) {
        if (!(error instanceof Error)) {
          return;
        }
        feedbackAccess?.notifications?.error?.(error.message || '数据库资源更新失败。');
      }
    },
    [
      activeDatabaseId,
      applyResourceDraftResult,
      commandAccess,
      editingResource,
      feedbackAccess,
      loadLocodeResources,
      loadTableDesignDocuments,
    ],
  );

  const handleCreateLocalDatabase = async () => {
    const nextName = window.prompt('请输入数据库名称', '未命名数据库')?.trim();
    if (!nextName) {
      return;
    }

    const nextType = promptForDatabaseType('mysql', feedbackAccess);
    if (!nextType) {
      return;
    }

    const nextDocument = createEmptyDatabaseDocument(nextName, nextType);
    const result = (await commandAccess?.execute('fs.createFile', {
      name: nextName,
      fileType: 'db',
      content: nextDocument,
    })) as { id?: string } | undefined;

    if (!result?.id) {
      feedbackAccess?.notifications?.error?.('创建数据库失败。');
      return;
    }

    setDocument(result.id, nextDocument);
    await openLocalDatabase(result.id);
    feedbackAccess?.notifications?.success?.(`已创建数据库「${nextName}」。`);
  };

  const handleTestLocodeResourceConnection = useCallback(
    async (input: DatabaseResourceCreateInput) => {
      if (!commandAccess) {
        return;
      }

      await commandAccess.execute('locode.database.testResourceConnection', input);
    },
    [commandAccess],
  );

  const handleEditDatabase = async (
    fileId: string,
    currentName: string,
    currentType: DatabaseType,
  ) => {
    const nextName = window.prompt('请输入新的数据库名称', currentName)?.trim();
    if (!nextName) {
      return;
    }

    const nextType = promptForDatabaseType(currentType, feedbackAccess);
    if (!nextType) {
      return;
    }

    if (nextName === currentName && nextType === currentType) {
      return;
    }

    const cachedDocument = documentsByFileId[fileId];
    const persistedContent = cachedDocument
      ? undefined
      : await storageAccess?.filesystem?.readFile?.(fileId).catch(() => undefined);
    const baseDocument: DatabaseERDocument =
      cachedDocument ??
      (persistedContent
        ? normalizeDatabaseDocument(persistedContent, currentName)
        : createEmptyDatabaseDocument(currentName, currentType));
    const nextDocument: DatabaseERDocument = {
      ...baseDocument,
      name: nextName,
      databaseType: nextType,
    };

    if (nextName !== currentName) {
      await commandAccess?.execute('fs.rename', { nodeId: fileId, newName: nextName });
    }
    await storageAccess?.filesystem?.writeFile?.(
      fileId,
      nextDocument as unknown as Record<string, unknown>,
    );
    setDocument(fileId, nextDocument);
    feedbackAccess?.notifications?.success?.(`已更新数据库「${nextName}」。`);
  };

  const handleDeleteDatabase = async (fileId: string, name: string) => {
    if (!(await confirmAction(`确认删除数据库「${name}」吗？`))) {
      return;
    }
    await commandAccess?.execute('fs.deleteNode', { nodeId: fileId });
    removeDocument(fileId);
    feedbackAccess?.notifications?.success?.(`已删除数据库「${name}」。`);
  };

  const renderEmptyState = () => {
    if (sidebarMode === 'probing') {
      return <div className="database-sidebar__empty">正在加载数据库资源...</div>;
    }

    if (sidebarMode === 'locode') {
      return (
        <div className="database-sidebar__empty">
          <div>
            {isLoadingTableDesignDocuments || isLoadingLocodeResources
              ? '正在加载数据库设计文档...'
              : '当前应用还没有数据库设计文档'}
          </div>
          {tableDesignDocuments.disabledReason ?? locodeResources.disabledReason ? (
            <div style={{ marginTop: 6, fontSize: 12, color: 'var(--color-text-muted)' }}>
              {tableDesignDocuments.disabledReason ?? locodeResources.disabledReason}
            </div>
          ) : null}
        </div>
      );
    }

    return (
      <div className="database-sidebar__empty">
        {isBootstrappingMockDatabases
          ? '正在加载预置数据库数据...'
          : '暂无数据库，点击标题右侧加号创建。'}
      </div>
    );
  };

  const applicationLevelDocuments = tableDesignDocuments.documents.filter(
    (doc) => doc.applicationLevel,
  );
  const moduleLevelDocuments = tableDesignDocuments.documents.filter((doc) => !doc.applicationLevel);
  const hasTableDesignDocuments = tableDesignDocuments.documents.length > 0;

  const renderTableDesignDocument = (doc: DatabaseTableDesignDocumentItem) => {
    const resource = doc.resource;
    const isActive = isTableDesignDocumentActive(
      doc,
      activeLocodeDatabaseId,
      activeLocodeServiceId,
    );
    const isOpening = openingServiceId === (resource?.serviceId ?? doc.docId);
    return (
      <div
        key={doc.docId}
        className={`database-sidebar__resource-item ${isActive ? 'database-sidebar__resource-item--active' : ''} ${isOpening ? 'database-sidebar__resource-item--loading' : ''}`}
      >
        <button
          type="button"
          className="database-sidebar__resource-main"
          disabled={isOpening}
          aria-busy={isOpening}
          title={doc.applicationLevel ? undefined : `模块设计文档 · ${doc.moduleId}`}
          onClick={() => {
            handleOpenTableDesignDocument(doc);
          }}
        >
          <DatabaseBrandIcon
            className="database-sidebar__database-icon"
            serviceUrl={resource?.serviceUrl}
            dbtype={resource?.dbtype}
          />
          <span>{doc.docName}</span>
          {isOpening ? (
            <span className="database-sidebar__resource-loading">
              <LoaderCircle size={12} />
              打开中...
            </span>
          ) : null}
        </button>
        <div className="database-sidebar__resource-actions">
          {resource ? (
            <button
              type="button"
              className="database-sidebar__icon-button"
              title="编辑连接"
              disabled={isOpening}
              onClick={() => {
                void handleOpenEditLocodeResource(resource);
              }}
            >
              <Pencil size={12} />
            </button>
          ) : null}
          <button
            type="button"
            className="database-sidebar__icon-button"
            title="删除设计文档"
            onClick={() => {
              void handleDeleteTableDesignDocument(doc);
            }}
          >
            <Trash2 size={12} />
          </button>
        </div>
      </div>
    );
  };

  return (
    <>
      <div className="database-sidebar">
        <div className="database-sidebar__header">
          <div className="database-sidebar__header-title">
            <Database size={14} />
            <span>数据库</span>
          </div>
          <div className="database-sidebar__header-actions">
            <button
              type="button"
              className="database-sidebar__header-action"
              title={sidebarMode === 'locode' ? '新建设计文档' : '新建数据库'}
              disabled={
                sidebarMode === 'probing' ||
                (sidebarMode === 'locode' && !tableDesignDocuments.canCreate)
              }
              onClick={() => {
                if (sidebarMode === 'locode') {
                  void handleCreateTableDesignDocument();
                } else {
                  void handleCreateLocalDatabase();
                }
              }}
            >
              <Plus size={14} />
            </button>
          </div>
        </div>

        <div className="database-sidebar__resource-list">
          {sidebarMode === 'locode'
            ? !hasTableDesignDocuments
              ? renderEmptyState()
              : [
                  ...(applicationLevelDocuments.length > 0
                    ? [
                        <div key="__application-design-group" className="database-sidebar__group-label">
                          数据库设计
                        </div>,
                        ...applicationLevelDocuments.map((doc) => renderTableDesignDocument(doc)),
                      ]
                    : []),
                  ...(moduleLevelDocuments.length > 0
                    ? [
                        <div key="__module-design-group" className="database-sidebar__group-label">
                          模块设计
                        </div>,
                        ...moduleLevelDocuments.map((doc) => renderTableDesignDocument(doc)),
                      ]
                    : []),
                ]
            : databaseOptions.length === 0
              ? renderEmptyState()
              : databaseOptions.map((database) => {
                  const isActive = activeDatabaseId === database.rawValue;
                  return (
                    <div
                      key={database.rawValue}
                      className={`database-sidebar__resource-item ${isActive ? 'database-sidebar__resource-item--active' : ''}`}
                    >
                      <button
                        type="button"
                        className="database-sidebar__resource-main"
                        onClick={() => {
                          void openLocalDatabase(database.rawValue);
                        }}
                      >
                        <DatabaseTypeIcon type={database.type} />
                        <span>{database.label}</span>
                      </button>
                      <div className="database-sidebar__resource-actions">
                        <button
                          type="button"
                          className="database-sidebar__icon-button"
                          title="编辑数据库"
                          onClick={() => {
                            void handleEditDatabase(
                              database.rawValue,
                              database.label,
                              database.type,
                            );
                          }}
                        >
                          <Pencil size={12} />
                        </button>
                        <button
                          type="button"
                          className="database-sidebar__icon-button"
                          title="删除数据库"
                          onClick={() => {
                            void handleDeleteDatabase(database.rawValue, database.label);
                          }}
                        >
                          <Trash2 size={12} />
                        </button>
                      </div>
                    </div>
                  );
                })}
        </div>
      </div>

      <DatabaseResourceCreateModal
        open={Boolean(editingResource)}
        mode="edit"
        title="编辑数据库连接"
        submitLabel="保存变更"
        {...(editingResource ? { initialResource: editingResource.detail } : {})}
        onCancel={() => {
          setEditingResource(null);
        }}
        onTestConnection={handleTestLocodeResourceConnection}
        onSubmit={handleUpdateLocodeResource}
      />
    </>
  );
}
