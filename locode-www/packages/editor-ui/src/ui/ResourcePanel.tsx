import React from 'react';
import { Descriptions, Empty, Modal, Spin, Tag, message } from 'antd';
import {
  Archive,
  ArrowUpDown,
  ChevronRight,
  ChevronUp,
  Code,
  Database,
  Download,
  File,
  FileText,
  Filter,
  Folder,
  FolderPlus,
  Grid,
  Home,
  Image,
  Info,
  List,
  MoreHorizontal,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  Trash2,
  Upload,
} from 'lucide-react';

type ResourceViewMode = 'grid' | 'list';
type ResourceKind =
  | 'folder'
  | 'pdf'
  | 'csv'
  | 'image'
  | 'json'
  | 'md'
  | 'xlsx'
  | 'drawio'
  | 'ts'
  | 'docx'
  | 'log'
  | 'zip'
  | 'py'
  | 'sql'
  | 'txt'
  | 'pbix'
  | 'sketch';

type ResourceItem = {
  id: string;
  uiKey: string;
  name: string;
  kind: ResourceKind;
  typeLabel: string;
  size: string;
  updatedAt: string;
  location: string;
  parentFolderId?: string;
  previewUrl?: string;
  downloadUrl?: string;
  readPower?: string;
  writePower?: string;
  deleted?: boolean;
  uploading?: boolean;
  uploadProgress?: number;
  count?: number;
};

type ResourceCategory = {
  id: string;
  label: string;
  icon: React.ElementType;
  match: (item: ResourceItem) => boolean;
};

type ResourceAction = {
  id: string;
  label: string;
  icon: React.ElementType;
  tone?: 'default' | 'danger';
  disabled?: boolean;
  title?: string;
  visible?: (item: ResourceItem) => boolean;
};

type ResourceDialogState =
  | { type: 'create-folder' }
  | { type: 'rename'; item: ResourceItem }
  | { type: 'delete'; item: ResourceItem }
  | null;

type ResourceFolderTrailItem = {
  id: string;
  name: string;
};

type ResourceCommandExecutor = (commandId: string, payload?: unknown) => Promise<unknown>;

type ResourceFileDetail = Record<string, unknown>;

const pendingProjectFileLibraryLoads = new WeakMap<ResourceCommandExecutor, Promise<unknown>>();

const pendingProjectFileFolderLoads = new WeakMap<
  ResourceCommandExecutor,
  Map<string, Promise<unknown>>
>();

const categories: ResourceCategory[] = [
  { id: 'all', label: '全部资源', icon: Plus, match: (item) => !item.deleted },
  {
    id: 'project',
    label: '项目文件',
    icon: Folder,
    match: (item) => !item.deleted && item.location === '/项目文件',
  },
  {
    id: 'images',
    label: '图片',
    icon: Image,
    match: (item) => !item.deleted && item.kind === 'image',
  },
  {
    id: 'datasets',
    label: '数据集',
    icon: Database,
    match: (item) => !item.deleted && (item.kind === 'csv' || item.kind === 'xlsx'),
  },
  {
    id: 'documents',
    label: '文档',
    icon: FileText,
    match: (item) => !item.deleted && ['pdf', 'md', 'docx', 'txt'].includes(item.kind),
  },
  { id: 'trash', label: '回收站', icon: Trash2, match: (item) => Boolean(item.deleted) },
];

const defaultCategory = categories[0] as ResourceCategory;

const resourceActions: ResourceAction[] = [
  { id: 'download', label: '下载', icon: Download },
  { id: 'detail', label: '详情', icon: Info, visible: (item) => item.kind !== 'folder' },
  { id: 'rename', label: '修改', icon: Pencil },
  { id: 'delete', label: '删除', icon: Trash2, tone: 'danger' },
];

const folderPowerOptions = [
  { value: 'A', label: '可公开静态资源' },
  { value: 'G', label: '需用户登录' },
  { value: 'T', label: '同租户' },
  { value: 'W', label: '同工作组' },
  { value: 'U', label: '同机构' },
  { value: 'O', label: '仅所有者' },
  { value: 'P', label: '仅平台组件' },
];

const categoryDefaultLocations: Record<string, string> = {
  all: '/',
  project: '/项目文件',
  images: '/素材库',
  datasets: '/数据集',
  documents: '/项目文件',
};

const uploadProgressStep = 15;

export function ResourcePanel({
  resourceCommandExecutor,
}: {
  resourceCommandExecutor?: ResourceCommandExecutor | undefined;
}) {
  const [resourceItems, setResourceItems] = React.useState<ResourceItem[]>([]);
  const [viewMode, setViewMode] = React.useState<ResourceViewMode>('grid');
  const [activeCategoryId, setActiveCategoryId] = React.useState('all');
  const [currentFolderPath, setCurrentFolderPath] = React.useState<string | null>(null);
  const [currentFolderTrail, setCurrentFolderTrail] = React.useState<ResourceFolderTrailItem[]>([]);
  const [libraryFolderId, setLibraryFolderId] = React.useState<string | null>(null);
  const [libraryAppName, setLibraryAppName] = React.useState('');
  const [libraryReady, setLibraryReady] = React.useState(!resourceCommandExecutor);
  const [loading, setLoading] = React.useState(Boolean(resourceCommandExecutor));
  const [openActionMenuId, setOpenActionMenuId] = React.useState<string | null>(null);
  const [lastActionText, setLastActionText] = React.useState('就绪');
  const [dialogState, setDialogState] = React.useState<ResourceDialogState>(null);
  const [detailItem, setDetailItem] = React.useState<ResourceItem | null>(null);
  const [detailInfo, setDetailInfo] = React.useState<ResourceFileDetail | null>(null);
  const [detailLoading, setDetailLoading] = React.useState(false);
  const [folderNameDraft, setFolderNameDraft] = React.useState('');
  const [renameDraft, setRenameDraft] = React.useState('');
  const [folderReadPowerDraft, setFolderReadPowerDraft] = React.useState('T');
  const [folderWritePowerDraft, setFolderWritePowerDraft] = React.useState('W');
  const uploadInputRef = React.useRef<HTMLInputElement>(null);
  const uploadTimersRef = React.useRef<Map<string, number>>(new Map());
  const resourceSequenceRef = React.useRef(0);
  const hostReloadRequestSeqRef = React.useRef(0);
  const activeCategory =
    categories.find((category) => category.id === activeCategoryId) ?? defaultCategory;
  const currentFolderName = currentFolderTrail.at(-1)?.name ?? null;
  const visibleResources = React.useMemo(
    () =>
      resourceCommandExecutor
        ? resourceItems.filter((item) =>
          currentFolderPath ? !item.deleted : activeCategory.match(item),
        )
        : currentFolderPath
          ? resourceItems.filter((item) => !item.deleted && item.location === currentFolderPath)
          : resourceItems.filter((item) => activeCategory.match(item)),
    [activeCategory, currentFolderPath, resourceCommandExecutor, resourceItems],
  );

  React.useEffect(() => {
    if (!openActionMenuId) {
      return;
    }
    if (!resourceItems.some((item) => item.uiKey === openActionMenuId)) {
      setOpenActionMenuId(null);
    }
  }, [openActionMenuId, resourceItems]);

  const executeLoadLibrary = React.useCallback(async () => {
    if (!resourceCommandExecutor) {
      return undefined;
    }
    const pending = pendingProjectFileLibraryLoads.get(resourceCommandExecutor);
    if (pending) {
      return pending;
    }
    const request = resourceCommandExecutor('locode.projectFiles.loadLibrary').finally(() => {
      pendingProjectFileLibraryLoads.delete(resourceCommandExecutor);
    });
    pendingProjectFileLibraryLoads.set(resourceCommandExecutor, request);
    return request;
  }, [resourceCommandExecutor]);

  const executeListFolder = React.useCallback(
    async (folderId: string | null | undefined) => {
      if (!resourceCommandExecutor) {
        return undefined;
      }
      const requestKey = folderId ?? '__root__';
      const pendingRequests =
        pendingProjectFileFolderLoads.get(resourceCommandExecutor) ?? new Map<string, Promise<unknown>>();
      pendingProjectFileFolderLoads.set(resourceCommandExecutor, pendingRequests);
      const pending = pendingRequests.get(requestKey);
      if (pending) {
        return pending;
      }
      const request = resourceCommandExecutor('locode.projectFiles.listFolder', {
        ...(folderId ? { folderId } : {}),
      }).finally(() => {
        const currentPending = pendingProjectFileFolderLoads.get(resourceCommandExecutor);
        currentPending?.delete(requestKey);
        if (currentPending && currentPending.size === 0) {
          pendingProjectFileFolderLoads.delete(resourceCommandExecutor);
        }
      });
      pendingRequests.set(requestKey, request);
      return request;
    },
    [resourceCommandExecutor],
  );

  const reloadFromHost = React.useCallback(async (folderIdOverride?: string | null) => {
    if (!resourceCommandExecutor) return;
    const requestSeq = hostReloadRequestSeqRef.current + 1;
    hostReloadRequestSeqRef.current = requestSeq;
    try {
      setLoading(true);
      const folderId = folderIdOverride ?? currentFolderPath ?? libraryFolderId ?? undefined;
      const result = await executeListFolder(folderId);
      if (hostReloadRequestSeqRef.current !== requestSeq) {
        return;
      }
      const rows = extractHostRows(result);
      setResourceItems(rows.map(normalizeHostResource));
      setLastActionText('资源已刷新');
    } catch (error) {
      if (hostReloadRequestSeqRef.current !== requestSeq) {
        return;
      }
      setLastActionText(`资源加载失败：${error instanceof Error ? error.message : '未知错误'}`);
    } finally {
      if (hostReloadRequestSeqRef.current === requestSeq) {
        setLoading(false);
      }
    }
  }, [currentFolderPath, executeListFolder, libraryFolderId, resourceCommandExecutor]);

  const loadLibraryFromHost = React.useCallback(async () => {
    if (!resourceCommandExecutor || libraryFolderId) {
      return;
    }
    try {
      setLoading(true);
      setResourceItems([]);
      const result = await executeLoadLibrary();
      const record = isPlainRecord(result) ? result : {};
      const nextFolderId =
        pickFirstString(record, ['folderId', 'rootFolderId', 'libraryId', 'id']) || null;
      setLibraryAppName(
        pickFirstString(record, ['appName', 'applicationName', 'name', 'libraryName']),
      );
      setLibraryFolderId(nextFolderId);
      if (!currentFolderPath && nextFolderId) {
        await reloadFromHost(nextFolderId);
      }
      setLibraryReady(true);
    } catch (error) {
      setLastActionText(`资源库加载失败：${error instanceof Error ? error.message : '未知错误'}`);
    } finally {
      setLoading(false);
    }
  }, [currentFolderPath, executeLoadLibrary, libraryFolderId, reloadFromHost, resourceCommandExecutor]);

  React.useEffect(() => {
    void loadLibraryFromHost();
  }, [loadLibraryFromHost]);

  React.useEffect(() => {
    if (!resourceCommandExecutor || !libraryReady || !currentFolderPath) {
      return;
    }
    void reloadFromHost();
  }, [currentFolderPath, libraryReady, reloadFromHost, resourceCommandExecutor]);

  React.useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setOpenActionMenuId(null);
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  React.useEffect(
    () => () => {
      uploadTimersRef.current.forEach((timerId) => window.clearInterval(timerId));
      uploadTimersRef.current.clear();
    },
    [],
  );

  const getCurrentTargetLocation = React.useCallback(
    () => currentFolderPath ?? categoryDefaultLocations[activeCategoryId] ?? '/',
    [activeCategoryId, currentFolderPath],
  );

  const getCurrentFolderNamePath = React.useCallback(
    () => currentFolderTrail.map((item) => item.name).filter(Boolean).join('/'),
    [currentFolderTrail],
  );

  const getNextResourceId = React.useCallback((prefix: string) => {
    resourceSequenceRef.current += 1;
    return `${prefix}-${resourceSequenceRef.current}`;
  }, []);

  const handleViewModeChange = React.useCallback((nextViewMode: ResourceViewMode) => {
    setViewMode(nextViewMode);
    setOpenActionMenuId(null);
    setLastActionText(nextViewMode === 'grid' ? '已切换到网格视图' : '已切换到列表视图');
  }, []);

  const handleOpenCreateFolderDialog = React.useCallback(() => {
    if (activeCategoryId === 'trash') {
      return;
    }

    const targetLocation = getCurrentTargetLocation();
    setFolderNameDraft(getUniqueResourceName('新建文件夹', targetLocation, resourceItems));
    setDialogState({ type: 'create-folder' });
    setOpenActionMenuId(null);
  }, [activeCategoryId, getCurrentTargetLocation, resourceItems]);

  const handleUploadButtonClick = React.useCallback(() => {
    if (activeCategoryId === 'trash') {
      return;
    }

    uploadInputRef.current?.click();
  }, [activeCategoryId]);

  const handleAction = React.useCallback((item: ResourceItem, action: ResourceAction) => {
    setOpenActionMenuId(null);
    if (action.disabled) {
      return;
    }

    if (action.id === 'download') {
      void (async () => {
        try {
          const downloadUrl =
            item.downloadUrl ||
            (resourceCommandExecutor
              ? String(
                (await resourceCommandExecutor('locode.projectFiles.downloadUrl', {
                  id: item.id,
                  fileId: item.id,
                  folderId: item.id,
                  kind: item.kind,
                })) ?? '',
              ).trim()
              : '');
          if (downloadUrl) {
            window.open(downloadUrl, '_blank', 'noopener,noreferrer');
            setLastActionText(`已开始下载：${item.name}`);
            return;
          }
          setLastActionText(`暂不支持下载：${item.name}`);
        } catch (error) {
          const errorMessage = getErrorMessage(error, `下载失败：${item.name}`);
          void message.error(errorMessage);
          setLastActionText(errorMessage);
        }
      })();
      return;
    }

    if (action.id === 'detail') {
      if (item.kind === 'folder') {
        return;
      }
      void (async () => {
        try {
          setDetailItem(item);
          setDetailLoading(true);
          setDetailInfo(null);
          const detail = resourceCommandExecutor
            ? await resourceCommandExecutor('locode.projectFiles.detail', {
              id: item.id,
              fileId: item.id,
            })
            : {};
          setDetailInfo(isPlainRecord(detail) ? detail : {});
        } catch (error) {
          const errorMessage = getErrorMessage(error, `加载详情失败：${item.name}`);
          void message.error(errorMessage);
          setLastActionText(errorMessage);
          setDetailItem(null);
        } finally {
          setDetailLoading(false);
        }
      })();
      return;
    }

    if (action.id === 'rename') {
      if (item.kind === 'folder') {
        setFolderNameDraft(item.name);
        setFolderReadPowerDraft(item.readPower?.trim() || 'T');
        setFolderWritePowerDraft(item.writePower?.trim() || 'W');
      } else {
        setRenameDraft(item.name);
      }
      setDialogState({ type: 'rename', item });
      return;
    }

    if (action.id === 'delete') {
      setDialogState({ type: 'delete', item });
    }
  }, [resourceCommandExecutor]);

  const handleCloseDialog = React.useCallback(() => {
    setDialogState(null);
    setFolderNameDraft('');
    setRenameDraft('');
    setFolderReadPowerDraft('T');
    setFolderWritePowerDraft('W');
  }, []);

  const handleConfirmCreateFolder = React.useCallback(async () => {
    if (dialogState?.type !== 'create-folder') {
      return;
    }

    const targetLocation = getCurrentTargetLocation();
    const nextName = getUniqueResourceName(
      folderNameDraft.trim() || '新建文件夹',
      targetLocation,
      resourceItems,
    );
    const nextFolder: ResourceItem = {
      id: getNextResourceId('folder'),
      uiKey: getNextResourceId('folder-ui'),
      name: nextName,
      kind: 'folder',
      typeLabel: '文件夹',
      size: '-',
      updatedAt: '刚刚',
      location: targetLocation,
      count: 0,
    };

    if (resourceCommandExecutor) {
      await resourceCommandExecutor('locode.projectFiles.createFolder', {
        name: nextName,
        parentFolderId: currentFolderPath || undefined,
      });
      await reloadFromHost();
    } else setResourceItems((current) => [nextFolder, ...current]);
    setLastActionText(`已新建文件夹：${nextName}`);
    handleCloseDialog();
  }, [
    dialogState,
    folderNameDraft,
    getCurrentTargetLocation,
    getNextResourceId,
    handleCloseDialog,
    resourceItems,
    currentFolderPath,
    reloadFromHost,
    resourceCommandExecutor,
  ]);

  const handleConfirmRename = React.useCallback(async () => {
    if (dialogState?.type !== 'rename') {
      return;
    }

    const nextName =
      dialogState.item.kind === 'folder' ? folderNameDraft.trim() : renameDraft.trim();
    if (!nextName) {
      return;
    }

    if (resourceCommandExecutor) {
      await resourceCommandExecutor(
        dialogState.item.kind === 'folder'
          ? 'locode.projectFiles.renameFolder'
          : 'locode.projectFiles.renameFile',
        dialogState.item.kind === 'folder'
          ? {
            id: dialogState.item.id,
            name: nextName,
            folderName: nextName,
            readPower: folderReadPowerDraft,
            writePower: folderWritePowerDraft,
          }
          : { id: dialogState.item.id, name: nextName },
      );
      await reloadFromHost();
    } else setResourceItems((current) =>
      current.map((item) =>
        item.id === dialogState.item.id
          ? {
            ...item,
            name: nextName,
            ...(dialogState.item.kind === 'folder'
              ? {
                readPower: folderReadPowerDraft,
                writePower: folderWritePowerDraft,
              }
              : {}),
          }
          : item,
      ),
    );
    setLastActionText(`已修改：${nextName}`);
    handleCloseDialog();
  }, [
    dialogState,
    folderNameDraft,
    folderReadPowerDraft,
    folderWritePowerDraft,
    handleCloseDialog,
    reloadFromHost,
    renameDraft,
    resourceCommandExecutor,
  ]);

  const handleConfirmDelete = React.useCallback(async () => {
    if (dialogState?.type !== 'delete') {
      return;
    }

    if (resourceCommandExecutor) {
      await resourceCommandExecutor(
        dialogState.item.kind === 'folder' ? 'locode.projectFiles.removeFolder' : 'locode.projectFiles.removeFile',
        { id: dialogState.item.id },
      );
      await reloadFromHost();
    } else setResourceItems((current) =>
      current.map((item) =>
        item.id === dialogState.item.id
          ? {
            ...item,
            deleted: true,
          }
          : item,
      ),
    );
    setLastActionText(`已删除：${dialogState.item.name}`);
    handleCloseDialog();
  }, [dialogState, handleCloseDialog, reloadFromHost, resourceCommandExecutor]);

  const handleCategoryChange = React.useCallback((category: ResourceCategory) => {
    setActiveCategoryId(category.id);
    setCurrentFolderPath(null);
    setCurrentFolderTrail([]);
    setOpenActionMenuId(null);
    setLastActionText(`已切换到${category.label}`);
    if (resourceCommandExecutor && libraryFolderId) {
      void reloadFromHost(libraryFolderId);
    }
  }, [libraryFolderId, reloadFromHost, resourceCommandExecutor]);

  const handleOpenFolder = React.useCallback((item: ResourceItem) => {
    if (item.kind !== 'folder') {
      const previewWindow = window.open('about:blank', '_blank');
      if (!previewWindow) {
        setLastActionText(`浏览器拦截了新窗口：${item.name}`);
        return;
      }
      try {
        previewWindow.opener = null;
      } catch {
        // ignore cross-browser assignment issues
      }
      void (async () => {
        try {
          const targetUrl =
            item.kind === 'image' && item.previewUrl
              ? item.previewUrl
              : resourceCommandExecutor
                ? String(
                    (await resourceCommandExecutor('locode.projectFiles.previewUrl', {
                      id: item.id,
                      fileId: item.id,
                    })) ?? '',
                  ).trim()
                : '';
          if (!targetUrl) {
            previewWindow.close();
            setLastActionText(`暂不支持打开：${item.name}`);
            return;
          }
          previewWindow.location.href = targetUrl;
          setLastActionText(`已打开文件：${item.name}`);
        } catch (error) {
          previewWindow.close();
          const errorMessage = getErrorMessage(error, `打开文件失败：${item.name}`);
          void message.error(errorMessage);
          setLastActionText(errorMessage);
        }
      })();
      return;
    }

    const nextTrail = [...currentFolderTrail, { id: item.id, name: item.name }];
    setOpenActionMenuId(null);
    setLoading(true);
    void executeListFolder(item.id)
      .then((result) => {
        const rows = extractHostRows(result);
        setResourceItems(rows.map(normalizeHostResource));
        setCurrentFolderPath(item.id);
        setCurrentFolderTrail(nextTrail);
        setActiveCategoryId('all');
        setLastActionText(`已进入文件夹：${item.name}`);
      })
      .catch((error) => {
        const errorMessage = getErrorMessage(error, `访问文件夹失败：${item.name}`);
        void message.error(errorMessage);
        setLastActionText(errorMessage);
      })
      .finally(() => {
        setLoading(false);
      });
  }, [currentFolderTrail, executeListFolder, resourceCommandExecutor]);

  const handleResetFolder = React.useCallback(() => {
    setCurrentFolderPath(null);
    setCurrentFolderTrail([]);
    setOpenActionMenuId(null);
    setLastActionText('已返回根目录');
    if (libraryFolderId) {
      void reloadFromHost(libraryFolderId);
    }
  }, [libraryFolderId, reloadFromHost]);

  const handleJumpToTrailIndex = React.useCallback((trailIndex: number) => {
    setCurrentFolderTrail((current) => {
      const nextTrail = current.slice(0, trailIndex + 1);
      setCurrentFolderPath(nextTrail.at(-1)?.id ?? null);
      if (nextTrail.length === 0 && libraryFolderId) {
        void reloadFromHost(libraryFolderId);
      }
      return nextTrail;
    });
  }, [libraryFolderId, reloadFromHost]);

  const completeUpload = React.useCallback(
    (uploadId: string, fileName: string, targetLocation: string, kind: ResourceKind) => {
      const timerId = uploadTimersRef.current.get(uploadId);
      if (timerId) {
        window.clearInterval(timerId);
        uploadTimersRef.current.delete(uploadId);
      }

      setResourceItems((current) =>
        current.map((item) =>
          item.id === uploadId
            ? {
                ...item,
                uploading: false,
                uploadProgress: 100,
              }
            : item,
        ),
      );

      const uploadedItem = {
        id: uploadId,
        uiKey: uploadId,
        name: fileName,
        kind,
        typeLabel: getTypeLabelForKind(kind),
        size: '',
        updatedAt: '刚刚',
        location: targetLocation,
      };
      const visibleHere = currentFolderPath
        ? targetLocation === currentFolderPath
        : activeCategory.match(uploadedItem);
      setLastActionText(
        visibleHere ? `上传完成：${fileName}` : `上传完成，可在全部资源查看：${fileName}`,
      );
    },
    [activeCategory, currentFolderPath],
  );

  const startUploadProgress = React.useCallback(
    (uploadId: string, fileName: string, targetLocation: string, kind: ResourceKind) => {
      let progress = 0;
      const timerId = window.setInterval(() => {
        progress = Math.min(100, progress + uploadProgressStep);
        setResourceItems((current) =>
          current.map((item) =>
            item.id === uploadId && item.uploading
              ? {
                ...item,
                uploadProgress: progress,
              }
              : item,
          ),
        );

        if (progress >= 100) {
          completeUpload(uploadId, fileName, targetLocation, kind);
        }
      }, 150);

      uploadTimersRef.current.set(uploadId, timerId);
    },
    [completeUpload],
  );

  const handleUploadFiles = React.useCallback(
    async (event: React.ChangeEvent<HTMLInputElement>) => {
      const files = Array.from(event.target.files ?? []);
      event.target.value = '';
      if (files.length === 0) {
        return;
      }

      const targetLocation = getCurrentTargetLocation();
      const targetFolderPath = getCurrentFolderNamePath();
      if (resourceCommandExecutor) {
        await Promise.all(files.map((file) => resourceCommandExecutor('locode.projectFiles.upload', {
          file,
          folderId: currentFolderPath ?? libraryFolderId ?? undefined,
          folderPath: targetFolderPath,
        })));
        await reloadFromHost();
        setLastActionText(`上传完成：${files[0]?.name ?? '文件'}`);
        return;
      }
      const uploadItems = files.map((file) => {
        const kind = getResourceKindFromFileName(file.name);
        return {
          item: {
            id: getNextResourceId('upload'),
            uiKey: getNextResourceId('upload-ui'),
            name: file.name,
            kind,
            typeLabel: getTypeLabelForKind(kind),
            size: formatFileSize(file.size),
            updatedAt: '刚刚',
            location: targetLocation,
            uploading: true,
            uploadProgress: 0,
          } satisfies ResourceItem,
          kind,
          fileName: file.name,
        };
      });

      setResourceItems((current) => [...uploadItems.map(({ item }) => item), ...current]);
      setLastActionText(`正在上传：${uploadItems[0]?.fileName ?? '文件'}`);
      uploadItems.forEach(({ item, fileName, kind }) =>
        startUploadProgress(item.id, fileName, targetLocation, kind),
      );
    },
    [
      currentFolderPath,
      getCurrentFolderNamePath,
      getCurrentTargetLocation,
      getNextResourceId,
      libraryFolderId,
      reloadFromHost,
      resourceCommandExecutor,
      startUploadProgress,
    ],
  );

  return (
    <div
      className="flex h-full min-h-0 flex-col overflow-hidden bg-bg-panel text-[12px] text-text-primary"
      onClick={() => setOpenActionMenuId(null)}
    >
      <style>
        {`
          @keyframes resource-panel-fade {
            from {
              opacity: 0;
              transform: translateY(2px);
            }
            to {
              opacity: 1;
              transform: translateY(0);
            }
          }
        `}
      </style>
      <div className="flex h-11 shrink-0 items-center justify-between gap-2 border-b border-border-ide px-3">
        <div className="flex shrink-0 items-center gap-2">
          <button
            className="inline-flex h-8 items-center gap-1.5 rounded bg-primary px-3 text-[12px] font-medium text-white shadow-sm hover:bg-primary/90 disabled:cursor-not-allowed disabled:bg-primary/45"
            disabled={activeCategoryId === 'trash'}
            onClick={handleUploadButtonClick}
          >
            <Upload size={14} />
            上传文件
          </button>
          <input
            ref={uploadInputRef}
            type="file"
            multiple
            className="hidden"
            aria-label="上传文件输入"
            onChange={handleUploadFiles}
          />
          <button
            className="inline-flex h-8 items-center gap-1.5 rounded border border-border-ide bg-bg-panel px-3 text-[12px] text-text-primary hover:bg-text-primary/5 disabled:cursor-not-allowed disabled:text-text-secondary/45 disabled:hover:bg-bg-panel"
            disabled={activeCategoryId === 'trash'}
            onClick={handleOpenCreateFolderDialog}
          >
            <FolderPlus size={14} />
            新建文件夹
          </button>
        </div>

        <div className="hidden min-w-[220px] flex-1 items-center justify-center gap-2 text-[12px] text-text-secondary xl:flex">
          <Info size={14} />
          <span>支持拖拽上传文件，单个文件最大 2GB</span>
        </div>

        <div className="flex min-w-0 shrink items-center justify-end gap-2">
          <label className="relative hidden w-[240px] min-w-0 lg:block">
            <Search
              size={14}
              className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-text-secondary"
            />
            <input
              className="h-8 w-full rounded border border-border-ide bg-bg-panel pl-8 pr-3 text-[12px] outline-none placeholder:text-text-secondary/70 focus:border-primary"
              placeholder="搜索文件或文件夹"
            />
          </label>
          <span className="hidden max-w-[160px] truncate text-text-secondary 2xl:inline">
            {lastActionText}
          </span>
          <IconTextButton icon={ArrowUpDown} label="排序" />
          <IconTextButton icon={Filter} label="筛选" />
          <button className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded border border-border-ide bg-bg-panel px-2.5 text-[12px] text-text-primary hover:bg-text-primary/5" onClick={() => void reloadFromHost()}>
            <RefreshCw size={14} /><span className="hidden sm:inline">刷新</span>
          </button>
          <div className="flex h-8 overflow-hidden rounded border border-border-ide">
            <ViewToggleButton
              active={viewMode === 'grid'}
              icon={Grid}
              label="网格视图"
              onClick={() => handleViewModeChange('grid')}
            />
            <ViewToggleButton
              active={viewMode === 'list'}
              icon={List}
              label="列表视图"
              onClick={() => handleViewModeChange('list')}
            />
          </div>
        </div>
      </div>

      <div className="flex min-h-0 flex-1">
        <aside className="flex w-[176px] shrink-0 flex-col border-r border-border-ide bg-bg-panel px-2 py-2">
          <div className="mb-1.5 flex items-center justify-between px-1 text-[12px] font-semibold">
            <span>资源目录</span>
            <ChevronUp size={15} className="text-text-secondary" />
          </div>
          <nav className="flex flex-col gap-1">
            {categories.map((category) => {
              const Icon = category.icon;
              const active = category.id === activeCategoryId;
              return (
                <button
                  key={category.id}
                  className={`flex h-8 items-center gap-2 rounded px-2 text-left text-[12px] transition-colors ${active
                      ? 'bg-primary/10 font-medium text-primary'
                      : 'text-text-secondary hover:bg-text-primary/5 hover:text-text-primary'
                    }`}
                  onClick={(event) => {
                    event.stopPropagation();
                    handleCategoryChange(category);
                  }}
                >
                  <Icon size={15} />
                  <span>{category.label}</span>
                </button>
              );
            })}
          </nav>
          <div className="mt-auto px-1 pb-1">
            <div className="mb-1 text-[12px] font-medium">存储使用</div>
            <div className="text-[12px] text-text-primary">2.45 GB / 10.00 GB</div>
            <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-text-primary/10">
              <div className="h-full w-[24.5%] rounded-full bg-primary" />
            </div>
          </div>
        </aside>

        <main className="min-w-0 flex-1 overflow-auto bg-bg-canvas px-3 py-2">
          <div
            key={`${activeCategoryId}-${viewMode}`}
            className="h-full min-h-0 animate-[resource-panel-fade_120ms_ease-out]"
          >
            {viewMode === 'grid' ? (
              <ResourceGrid
                items={visibleResources}
                categoryLabel={currentFolderName ?? activeCategory.label}
                currentFolderPath={currentFolderPath}
                currentFolderTrail={currentFolderTrail}
                loading={loading}
                openActionMenuId={openActionMenuId}
                onToggleActionMenu={setOpenActionMenuId}
                onAction={handleAction}
                onOpenFolder={handleOpenFolder}
                onResetFolder={handleResetFolder}
                onJumpToTrailIndex={handleJumpToTrailIndex}
              />
            ) : (
              <ResourceList
                items={visibleResources}
                categoryLabel={currentFolderName ?? activeCategory.label}
                currentFolderPath={currentFolderPath}
                currentFolderTrail={currentFolderTrail}
                loading={loading}
                openActionMenuId={openActionMenuId}
                onToggleActionMenu={setOpenActionMenuId}
                onAction={handleAction}
                onOpenFolder={handleOpenFolder}
                onResetFolder={handleResetFolder}
                onJumpToTrailIndex={handleJumpToTrailIndex}
              />
            )}
          </div>
        </main>
      </div>
      {dialogState ? (
        <ResourceOperationDialog
          state={dialogState}
          folderNameDraft={folderNameDraft}
          renameDraft={renameDraft}
          folderReadPowerDraft={folderReadPowerDraft}
          folderWritePowerDraft={folderWritePowerDraft}
          appName={libraryAppName}
          currentFolderTrail={currentFolderTrail}
          onFolderNameDraftChange={setFolderNameDraft}
          onRenameDraftChange={setRenameDraft}
          onFolderReadPowerDraftChange={setFolderReadPowerDraft}
          onFolderWritePowerDraftChange={setFolderWritePowerDraft}
          onCancel={handleCloseDialog}
          onConfirmCreateFolder={handleConfirmCreateFolder}
          onConfirmRename={handleConfirmRename}
          onConfirmDelete={handleConfirmDelete}
        />
      ) : null}
      <ResourceDetailDialog
        item={detailItem}
        info={detailInfo}
        appName={libraryAppName}
        currentFolderTrail={currentFolderTrail}
        loading={detailLoading}
        onClose={() => {
          setDetailItem(null);
          setDetailInfo(null);
          setDetailLoading(false);
        }}
      />
    </div>
  );
}

function ResourceGrid({
  items,
  categoryLabel,
  currentFolderPath,
  currentFolderTrail,
  loading,
  openActionMenuId,
  onToggleActionMenu,
  onAction,
  onOpenFolder,
  onResetFolder,
  onJumpToTrailIndex,
}: {
  items: ResourceItem[];
  categoryLabel: string;
  currentFolderPath: string | null;
  currentFolderTrail: ResourceFolderTrailItem[];
  loading: boolean;
  openActionMenuId: string | null;
  onToggleActionMenu: (itemId: string | null) => void;
  onAction: (item: ResourceItem, action: ResourceAction) => void;
  onOpenFolder: (item: ResourceItem) => void;
  onResetFolder: () => void;
  onJumpToTrailIndex: (trailIndex: number) => void;
}) {
  return (
    <div className="flex min-h-full flex-col gap-2">
      <ResourceBreadcrumb
        categoryLabel={categoryLabel}
        currentFolderPath={currentFolderPath}
        currentFolderTrail={currentFolderTrail}
        itemCount={items.length}
        onResetFolder={onResetFolder}
        onJumpToTrailIndex={onJumpToTrailIndex}
      />
      <div className="relative">
        <div className="grid grid-cols-[repeat(auto-fill,minmax(180px,1fr))] gap-2">
          {items.map((item) => (
            <ResourceCard
              key={item.uiKey}
              item={item}
              menuOpen={openActionMenuId === item.uiKey}
              onToggleActionMenu={onToggleActionMenu}
              onAction={onAction}
              onOpenFolder={onOpenFolder}
            />
          ))}
        </div>
        {loading && items.length > 0 ? <ResourceLoadingOverlay /> : null}
      </div>
      {loading && items.length === 0 ? <ResourceLoadingState /> : null}
      {!loading && items.length === 0 ? <ResourceEmptyState categoryLabel={categoryLabel} /> : null}
    </div>
  );
}

function ResourceList({
  items,
  categoryLabel,
  currentFolderPath,
  currentFolderTrail,
  loading,
  openActionMenuId,
  onToggleActionMenu,
  onAction,
  onOpenFolder,
  onResetFolder,
  onJumpToTrailIndex,
}: {
  items: ResourceItem[];
  categoryLabel: string;
  currentFolderPath: string | null;
  currentFolderTrail: ResourceFolderTrailItem[];
  loading: boolean;
  openActionMenuId: string | null;
  onToggleActionMenu: (itemId: string | null) => void;
  onAction: (item: ResourceItem, action: ResourceAction) => void;
  onOpenFolder: (item: ResourceItem) => void;
  onResetFolder: () => void;
  onJumpToTrailIndex: (trailIndex: number) => void;
}) {
  return (
    <div className="flex min-h-full flex-col gap-2">
      <ResourceBreadcrumb
        categoryLabel={categoryLabel}
        currentFolderPath={currentFolderPath}
        currentFolderTrail={currentFolderTrail}
        itemCount={items.length}
        onResetFolder={onResetFolder}
        onJumpToTrailIndex={onJumpToTrailIndex}
      />
      <div className="text-[12px] text-text-secondary">
        {loading ? `${categoryLabel}，加载中` : `${categoryLabel}，共 ${items.length} 项，已按最近更新排序`}
      </div>
      <div className="relative min-w-[820px] rounded border border-border-ide bg-bg-panel">
        <div className="grid h-9 grid-cols-[minmax(260px,1.6fr)_minmax(120px,0.8fr)_minmax(100px,0.6fr)_minmax(150px,0.9fr)_minmax(160px,1fr)_44px] items-center border-b border-border-ide px-3 text-[12px] font-medium text-text-secondary">
          <div className="flex items-center gap-1">
            名称
            <ArrowUpDown size={13} />
          </div>
          <div>类型</div>
          <div>大小</div>
          <div>更新时间</div>
          <div>位置 / 标签</div>
          <div />
        </div>
        {items.slice(0, 16).map((item) => (
          <div
            key={item.uiKey}
            className={`relative grid h-8 grid-cols-[minmax(260px,1.6fr)_minmax(120px,0.8fr)_minmax(100px,0.6fr)_minmax(150px,0.9fr)_minmax(160px,1fr)_44px] items-center border-b border-border-ide/80 px-3 text-[12px] last:border-b-0 hover:bg-text-primary/[0.03] ${item.kind === 'folder' ? 'cursor-pointer' : ''
              } ${openActionMenuId === item.uiKey ? 'bg-primary/5' : ''}`}
            onClick={() => onOpenFolder(item)}
          >
            <div className="flex min-w-0 items-center gap-3">
              <ResourceIcon item={item} compact />
              <span className="truncate font-medium text-text-primary">{item.name}</span>
            </div>
            <div className="truncate text-text-secondary">{item.typeLabel}</div>
            <div className="truncate text-text-secondary">
              {item.uploading ? `上传中 ${item.uploadProgress ?? 0}%` : item.size}
            </div>
            <div className="truncate text-text-secondary">{item.updatedAt}</div>
            <div className="truncate text-text-secondary">{item.location}</div>
            <button
              className={`ml-auto inline-flex h-7 w-7 items-center justify-center rounded text-text-secondary hover:bg-text-primary/5 hover:text-text-primary ${openActionMenuId === item.uiKey ? 'bg-primary/10 text-primary' : ''
                } disabled:cursor-not-allowed disabled:text-text-secondary/35`}
              disabled={item.uploading}
              aria-expanded={openActionMenuId === item.uiKey}
              aria-label={`${item.name} 更多操作`}
              title="更多操作"
              onClick={(event) => {
                event.stopPropagation();
                onToggleActionMenu(openActionMenuId === item.uiKey ? null : item.uiKey);
              }}
            >
              <MoreHorizontal size={16} />
            </button>
            {openActionMenuId === item.uiKey ? (
              <ResourceActionMenu item={item} onAction={onAction} align="right" />
            ) : null}
            {item.uploading ? (
              <div className="absolute bottom-0 left-0 right-0 h-0.5 bg-primary/10">
                <div
                  className="h-full bg-primary transition-all"
                  style={{ width: `${item.uploadProgress ?? 0}%` }}
                />
              </div>
            ) : null}
          </div>
        ))}
        {loading && items.length > 0 ? <ResourceLoadingOverlay /> : null}
      </div>
      {loading && items.length === 0 ? <ResourceLoadingState /> : null}
      {!loading && items.length === 0 ? <ResourceEmptyState categoryLabel={categoryLabel} /> : null}
    </div>
  );
}

function ResourceEmptyState({ categoryLabel }: { categoryLabel: string }) {
  return (
    <div className="flex min-h-[120px] items-center justify-center rounded border border-dashed border-border-ide bg-bg-panel/70 px-4">
      <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description={`${categoryLabel}暂无资源`} />
    </div>
  );
}

function ResourceLoadingState() {
  return (
    <div className="flex min-h-[120px] flex-col items-center justify-center rounded border border-dashed border-border-ide bg-bg-panel/70 text-[12px] text-text-secondary">
      <RefreshCw size={18} className="mb-2 animate-spin" />
      <div>正在加载资源...</div>
    </div>
  );
}

function ResourceLoadingOverlay() {
  return (
    <div className="absolute inset-0 z-10 flex items-center justify-center rounded bg-bg-panel/75 backdrop-blur-[1px]">
      <div className="flex items-center gap-2 rounded border border-border-ide bg-bg-panel px-3 py-2 text-[12px] text-text-secondary shadow-sm">
        <RefreshCw size={16} className="animate-spin" />
        <span>正在切换文件夹...</span>
      </div>
    </div>
  );
}

function ResourceBreadcrumb({
  categoryLabel,
  currentFolderPath,
  currentFolderTrail,
  itemCount,
  onResetFolder,
  onJumpToTrailIndex,
}: {
  categoryLabel: string;
  currentFolderPath: string | null;
  currentFolderTrail: ResourceFolderTrailItem[];
  itemCount: number;
  onResetFolder: () => void;
  onJumpToTrailIndex: (trailIndex: number) => void;
}) {
  const showFolderTrail = currentFolderTrail.length > 0;

  return (
    <div className="flex h-6 items-center gap-1.5 text-[12px] text-text-secondary">
      <Home size={15} />
      <ChevronRight size={14} />
      {showFolderTrail ? (
        <>
          <button
            className="rounded px-1 text-text-secondary hover:bg-text-primary/5 hover:text-text-primary"
            aria-label="返回全部资源"
            onClick={(event) => {
              event.stopPropagation();
              onResetFolder();
            }}
          >
            全部资源
          </button>
          {currentFolderTrail.map((item, index) => (
            <React.Fragment key={`${item.id}:${item.name}:${index}`}>
              <ChevronRight size={14} />
              {index === currentFolderTrail.length - 1 ? (
                <span className="text-text-primary">{item.name}</span>
              ) : (
                <button
                  className="rounded px-1 text-text-secondary hover:bg-text-primary/5 hover:text-text-primary"
                  onClick={(event) => {
                    event.stopPropagation();
                    onJumpToTrailIndex(index);
                  }}
                >
                  {item.name}
                </button>
              )}
            </React.Fragment>
          ))}
        </>
      ) : (
        <span>{categoryLabel}</span>
      )}
      <span className="text-text-secondary/70">{itemCount} 项</span>
    </div>
  );
}

function ResourceCard({
  item,
  menuOpen,
  onToggleActionMenu,
  onAction,
  onOpenFolder,
}: {
  item: ResourceItem;
  menuOpen: boolean;
  onToggleActionMenu: (itemId: string | null) => void;
  onAction: (item: ResourceItem, action: ResourceAction) => void;
  onOpenFolder: (item: ResourceItem) => void;
}) {
  return (
    <div
      className={`group relative flex h-[64px] min-w-0 items-center gap-2 rounded border bg-bg-panel px-2.5 py-2 shadow-sm transition-colors hover:border-primary/30 ${item.kind === 'folder' ? 'cursor-pointer' : ''
        } ${menuOpen ? 'border-primary/50 ring-1 ring-primary/20' : 'border-border-ide'}`}
      onClick={() => onOpenFolder(item)}
    >
      <ResourceIcon item={item} />
      <div className="min-w-0 flex-1">
        <div className="truncate text-[12px] font-semibold leading-4 text-text-primary">
          {item.name}
        </div>
        <div className="mt-0.5 truncate text-[12px] leading-4 text-text-secondary">
          {item.uploading
            ? `上传中 ${item.uploadProgress ?? 0}%`
            : item.kind === 'folder'
              ? `${item.count ?? 0} 项`
              : item.size}
        </div>
        {item.uploading ? (
          <div className="mt-1 h-1 overflow-hidden rounded-full bg-primary/10">
            <div
              className="h-full rounded-full bg-primary transition-all"
              style={{ width: `${item.uploadProgress ?? 0}%` }}
            />
          </div>
        ) : (
          <div className="whitespace-nowrap text-[12px] leading-4 text-text-secondary">
            {item.updatedAt}
          </div>
        )}
      </div>
      <button
        className={`absolute bottom-1.5 right-1.5 inline-flex h-5 w-5 items-center justify-center rounded transition-opacity hover:bg-text-primary/5 hover:text-text-primary group-hover:opacity-100 ${menuOpen ? 'bg-primary/10 text-primary opacity-100' : 'text-text-secondary opacity-0'
          } disabled:cursor-not-allowed disabled:text-text-secondary/35`}
        disabled={item.uploading}
        aria-label={`${item.name} 更多操作`}
        aria-expanded={menuOpen}
        title="更多操作"
        onClick={(event) => {
          event.stopPropagation();
          onToggleActionMenu(menuOpen ? null : item.uiKey);
        }}
      >
        <MoreHorizontal size={14} />
      </button>
      {menuOpen ? <ResourceActionMenu item={item} onAction={onAction} align="right" /> : null}
    </div>
  );
}

function ResourceActionMenu({
  item,
  onAction,
  align,
}: {
  item: ResourceItem;
  onAction: (item: ResourceItem, action: ResourceAction) => void;
  align: 'right';
}) {
  return (
    <div
      className={`absolute ${align === 'right' ? 'right-1.5' : 'left-1.5'} top-7 z-50 w-[108px] rounded border border-border-ide bg-bg-panel py-1 text-[12px] shadow-lg`}
      role="menu"
      onClick={(event) => event.stopPropagation()}
    >
      {resourceActions.filter((action) => (action.visible ? action.visible(item) : true)).map((action) => {
        const Icon = action.icon;
        const danger = action.tone === 'danger';
        return (
          <button
            key={action.id}
            disabled={action.disabled}
            title={action.title}
            className={`flex h-7 w-full items-center gap-2 px-2 text-left transition-colors ${action.disabled
                ? 'cursor-not-allowed text-text-secondary/45'
                : danger
                  ? 'text-red-500 hover:bg-red-500/10'
                  : 'text-text-primary hover:bg-text-primary/5'
              }`}
            role="menuitem"
            onClick={() => onAction(item, action)}
          >
            <Icon size={14} />
            <span>{action.label}</span>
          </button>
        );
      })}
    </div>
  );
}

function ResourceOperationDialog({
  state,
  folderNameDraft,
  renameDraft,
  folderReadPowerDraft,
  folderWritePowerDraft,
  appName,
  currentFolderTrail,
  onFolderNameDraftChange,
  onRenameDraftChange,
  onFolderReadPowerDraftChange,
  onFolderWritePowerDraftChange,
  onCancel,
  onConfirmCreateFolder,
  onConfirmRename,
  onConfirmDelete,
}: {
  state: Exclude<ResourceDialogState, null>;
  folderNameDraft: string;
  renameDraft: string;
  folderReadPowerDraft: string;
  folderWritePowerDraft: string;
  appName: string;
  currentFolderTrail: ResourceFolderTrailItem[];
  onFolderNameDraftChange: (value: string) => void;
  onRenameDraftChange: (value: string) => void;
  onFolderReadPowerDraftChange: (value: string) => void;
  onFolderWritePowerDraftChange: (value: string) => void;
  onCancel: () => void;
  onConfirmCreateFolder: () => void;
  onConfirmRename: () => void;
  onConfirmDelete: () => void;
}) {
  const isCreateFolder = state.type === 'create-folder';
  const isRename = state.type === 'rename';
  const isDelete = state.type === 'delete';
  const isFolderRename = isRename && state.item.kind === 'folder';
  const title = isCreateFolder
    ? '新建文件夹'
    : isRename
      ? isFolderRename
        ? '修改文件夹'
        : '修改文件'
      : '删除资源';
  const confirmText = isDelete ? '删除' : '确认';
  const confirmDisabled = isCreateFolder
    ? folderNameDraft.trim().length === 0
    : isRename
      ? isFolderRename
        ? folderNameDraft.trim().length === 0
        : renameDraft.trim().length === 0
      : false;
  const confirmClass = isDelete
    ? 'bg-red-500 text-white hover:bg-red-600 disabled:bg-red-500/45'
    : 'bg-primary text-white hover:bg-primary/90 disabled:bg-primary/45';

  const handleConfirm = () => {
    if (isCreateFolder) {
      onConfirmCreateFolder();
      return;
    }
    if (isRename) {
      onConfirmRename();
      return;
    }
    onConfirmDelete();
  };

  const currentPath = buildFolderDialogPath(appName, currentFolderTrail);

  return (
    <div
      className="absolute inset-0 z-[80] flex items-center justify-center bg-black/10"
      role="presentation"
      onClick={(event) => {
        event.stopPropagation();
        onCancel();
      }}
    >
      <div
        className={`rounded border border-border-ide bg-bg-panel p-3 text-[12px] text-text-primary shadow-xl ${isFolderRename ? 'w-[520px]' : 'w-[320px]'
          }`}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        onClick={(event) => event.stopPropagation()}
      >
        <div className="mb-3 flex items-center justify-between">
          <div className="font-semibold">{title}</div>
          <button
            className="rounded px-1.5 py-0.5 text-text-secondary hover:bg-text-primary/5 hover:text-text-primary"
            onClick={onCancel}
          >
            关闭
          </button>
        </div>

        {isCreateFolder ? (
          <label className="block">
            <span className="mb-1 block text-text-secondary">文件夹名称</span>
            <input
              className="h-8 w-full rounded border border-border-ide bg-bg-panel px-2 text-[12px] outline-none focus:border-primary"
              value={folderNameDraft}
              aria-label="文件夹名称"
              onChange={(event) => onFolderNameDraftChange(event.target.value)}
              autoFocus
            />
          </label>
        ) : null}

        {isRename && !isFolderRename ? (
          <label className="block">
            <span className="mb-1 block text-text-secondary">文件名称</span>
            <input
              className="h-8 w-full rounded border border-border-ide bg-bg-panel px-2 text-[12px] outline-none focus:border-primary"
              value={renameDraft}
              aria-label="文件名称"
              onChange={(event) => onRenameDraftChange(event.target.value)}
              autoFocus
            />
          </label>
        ) : null}

        {isFolderRename ? (
          <div className="space-y-4">
            <div className="grid grid-cols-[84px_minmax(0,1fr)] items-center gap-x-2 gap-y-4">
              <div className="text-right text-text-secondary">应用名称：</div>
              <div>{appName || '-'}</div>

              <div className="text-right text-text-secondary">当前路径：</div>
              <div>{currentPath || '-'}</div>

              <div className="text-right text-text-secondary">
                <span className="mr-1 text-red-500">*</span>名称：
              </div>
              <input
                className="h-8 w-full rounded border border-border-ide bg-bg-panel px-2 text-[12px] outline-none focus:border-primary"
                value={folderNameDraft}
                aria-label="文件夹名称"
                onChange={(event) => onFolderNameDraftChange(event.target.value)}
                autoFocus
              />

              <div className="text-right text-text-secondary">
                <span className="mr-1 text-red-500">*</span>读取权限：
              </div>
              <select
                className="h-8 w-full rounded border border-border-ide bg-bg-panel px-2 text-[12px] outline-none focus:border-primary"
                value={folderReadPowerDraft}
                aria-label="读取权限"
                onChange={(event) => onFolderReadPowerDraftChange(event.target.value)}
              >
                {folderPowerOptions.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>

              <div className="text-right text-text-secondary">
                <span className="mr-1 text-red-500">*</span>写入权限：
              </div>
              <select
                className="h-8 w-full rounded border border-border-ide bg-bg-panel px-2 text-[12px] outline-none focus:border-primary"
                value={folderWritePowerDraft}
                aria-label="写入权限"
                onChange={(event) => onFolderWritePowerDraftChange(event.target.value)}
              >
                {folderPowerOptions.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
            </div>
          </div>
        ) : null}

        {isDelete ? (
          <div className="leading-5 text-text-secondary">
            确认删除“
            <span className="text-text-primary">
              {state.type === 'delete' ? state.item.name : ''}
            </span>
            ”？删除后可在回收站查看。
          </div>
        ) : null}

        <div className="mt-4 flex justify-end gap-2">
          <button
            className="h-8 rounded border border-border-ide bg-bg-panel px-3 text-[12px] text-text-primary hover:bg-text-primary/5"
            onClick={onCancel}
          >
            取消
          </button>
          <button
            className={`h-8 rounded px-3 text-[12px] font-medium ${confirmClass}`}
            disabled={confirmDisabled}
            onClick={handleConfirm}
          >
            {confirmText}
          </button>
        </div>
      </div>
    </div>
  );
}

const resourceFileStateMap: Record<string, { text: string; color: string }> = {
  C: { text: '正在上传', color: 'orange' },
  N: { text: '正常', color: 'blue' },
  Z: { text: '空文件', color: 'default' },
  F: { text: '上传失败', color: 'red' },
};

function ResourceDetailDialog({
  item,
  info,
  appName,
  currentFolderTrail,
  loading,
  onClose,
}: {
  item: ResourceItem | null;
  info: ResourceFileDetail | null;
  appName: string;
  currentFolderTrail: ResourceFolderTrailItem[];
  loading: boolean;
  onClose: () => void;
}) {
  const stateKey = String(info?.fileState ?? 'N').trim() || 'N';
  const state = resourceFileStateMap[stateKey] ?? resourceFileStateMap.N ?? {
    text: '正常',
    color: 'blue',
  };
  const trailPath = buildDetailTrailPath(currentFolderTrail);
  const detailPath =
    pickFirstString(info ?? {}, ['path', 'filePath', 'folderPath', 'pathName']) ||
    trailPath ||
    normalizeDetailPath(item?.location ?? '');
  const resolvedAppName =
    pickFirstString(info ?? {}, ['appName', 'applicationName', 'topUnitName']) || appName;
  const fileId = pickFirstString(info ?? {}, ['fileId', 'id']);
  const fileName = pickFirstString(info ?? {}, ['fileName', 'name']) || item?.name || '';
  const fileSize = formatDetailFileSize(info?.fileSize);
  const fileType = pickFirstString(info ?? {}, ['fileType', 'type']) || getFileExtension(fileName);
  const createTime = pickFirstString(info ?? {}, ['createTime', 'createdTime', 'lastUpdateTime']);
  const fileMd5 = pickFirstString(info ?? {}, ['fileMd5', 'md5']);
  const downloadTimes = pickFirstString(info ?? {}, ['downloadTimes', 'downloadCount']);

  return (
    <Modal
      centered
      open={Boolean(item)}
      title="文件详情"
      footer={null}
      onCancel={onClose}
      destroyOnClose
    >
      {loading ? (
        <div className="flex min-h-[220px] items-center justify-center">
          <Spin description="正在加载详情..." />
        </div>
      ) : (
        <Descriptions
          column={1}
          size="small"
          bordered={false}
          styles={{
            label: {
              width: 88,
              minWidth: 88,
              justifyContent: 'flex-end',
              textAlign: 'right',
              color: 'var(--color-text-secondary)',
            },
            content: {
              wordBreak: 'break-all',
            },
          }}
          items={[
            { key: 'appName', label: '应用名称', children: resolvedAppName || '-' },
            { key: 'path', label: '文件路径', children: detailPath || '-' },
            { key: 'fileId', label: '文件ID', children: fileId || '-' },
            { key: 'fileName', label: '文件名', children: fileName || '-' },
            { key: 'fileSize', label: '文件大小', children: fileSize || '-' },
            { key: 'fileType', label: '文件类型', children: fileType || '-' },
            {
              key: 'fileState',
              label: '文件状态',
              children: (
                <Tag variant="filled" color={state.color}>
                  {state.text}
                </Tag>
              ),
            },
            { key: 'createTime', label: '创建时间', children: createTime || '-' },
            { key: 'fileMd5', label: 'MD5', children: fileMd5 || '-' },
            { key: 'downloadTimes', label: '下载次数', children: downloadTimes || '0' },
          ]}
        />
      )}
    </Modal>
  );
}

function ResourceIcon({ item, compact = false }: { item: ResourceItem; compact?: boolean }) {
  if (item.kind === 'image' && item.previewUrl) {
    return (
      <div
        className={`overflow-hidden rounded border border-border-ide bg-white ${compact ? 'h-7 w-7' : 'h-9 w-9'
          }`}
      >
        <img
          src={item.previewUrl}
          alt={item.name}
          className="h-full w-full object-cover"
          draggable={false}
        />
      </div>
    );
  }

  if (item.kind === 'folder') {
    return (
      <div
        className={`flex shrink-0 items-center justify-center text-[#f5b42e] ${compact ? 'h-6 w-6' : 'h-11 w-11'
          }`}
      >
        <Folder size={compact ? 22 : 30} fill="currentColor" strokeWidth={1.3} />
      </div>
    );
  }

  const style = getFileIconStyle(item.kind);
  const Icon = style.icon;
  return (
    <div
      className={`relative flex shrink-0 items-center justify-center rounded border bg-bg-panel ${style.color} ${compact ? 'h-7 w-7' : 'h-9 w-9'
        }`}
    >
      <Icon size={compact ? 16 : 24} strokeWidth={1.7} />
      {!compact ? (
        <span className="absolute bottom-0 rounded-sm bg-bg-panel px-0.5 text-[8px] font-semibold leading-3">
          {style.badge}
        </span>
      ) : null}
    </div>
  );
}

function getFileIconStyle(kind: ResourceKind): {
  icon: React.ElementType;
  color: string;
  badge: string;
} {
  switch (kind) {
    case 'pdf':
      return { icon: FileText, color: 'border-red-400 text-red-500', badge: 'PDF' };
    case 'csv':
      return { icon: Database, color: 'border-emerald-500 text-emerald-600', badge: 'CSV' };
    case 'xlsx':
      return { icon: Database, color: 'border-emerald-500 text-emerald-600', badge: 'XLSX' };
    case 'json':
      return { icon: Code, color: 'border-violet-500 text-violet-600', badge: 'JSON' };
    case 'md':
      return { icon: FileText, color: 'border-slate-400 text-slate-500', badge: 'MD' };
    case 'drawio':
      return { icon: Code, color: 'border-orange-500 text-orange-600', badge: 'DRAW' };
    case 'ts':
      return { icon: Code, color: 'border-blue-500 text-blue-600', badge: 'TS' };
    case 'docx':
      return { icon: FileText, color: 'border-blue-500 text-blue-600', badge: 'DOCX' };
    case 'log':
      return { icon: File, color: 'border-slate-400 text-slate-500', badge: 'LOG' };
    case 'zip':
      return { icon: Archive, color: 'border-amber-500 text-amber-600', badge: 'ZIP' };
    case 'py':
      return { icon: Code, color: 'border-blue-500 text-blue-600', badge: 'PY' };
    case 'sql':
      return { icon: Database, color: 'border-violet-500 text-violet-600', badge: 'SQL' };
    case 'txt':
      return { icon: FileText, color: 'border-slate-400 text-slate-500', badge: 'TXT' };
    case 'pbix':
      return { icon: FileText, color: 'border-amber-500 text-amber-600', badge: 'PBIX' };
    case 'sketch':
      return { icon: File, color: 'border-yellow-500 text-yellow-500', badge: 'SK' };
    default:
      return { icon: File, color: 'border-border-ide text-text-secondary', badge: 'FILE' };
  }
}

function getResourceKindFromFileName(fileName: string): ResourceKind {
  const extension = fileName.split('.').pop()?.toLowerCase() ?? '';
  switch (extension) {
    case 'pdf':
      return 'pdf';
    case 'csv':
      return 'csv';
    case 'xls':
    case 'xlsx':
      return 'xlsx';
    case 'png':
    case 'jpg':
    case 'jpeg':
    case 'gif':
    case 'webp':
      return 'image';
    case 'json':
      return 'json';
    case 'md':
      return 'md';
    case 'drawio':
      return 'drawio';
    case 'ts':
    case 'tsx':
      return 'ts';
    case 'doc':
    case 'docx':
      return 'docx';
    case 'log':
      return 'log';
    case 'zip':
      return 'zip';
    case 'py':
      return 'py';
    case 'sql':
      return 'sql';
    case 'pbix':
      return 'pbix';
    case 'sketch':
      return 'sketch';
    case 'txt':
    default:
      return 'txt';
  }
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function extractHostRows(value: unknown): Record<string, unknown>[] {
  if (Array.isArray(value)) {
    return value.filter((item): item is Record<string, unknown> => Boolean(item) && typeof item === 'object');
  }
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return [];
  }
  const record = value as Record<string, unknown>;
  const candidates = [record.objList, record.rows, record.list, record.data];
  for (const candidate of candidates) {
    if (Array.isArray(candidate)) {
      return candidate.filter((item): item is Record<string, unknown> => Boolean(item) && typeof item === 'object');
    }
  }
  return [];
}

function pickFirstString(record: Record<string, unknown>, keys: string[]): string {
  for (const key of keys) {
    const value = record[key];
    if (typeof value === 'string' && value.trim()) {
      return value.trim();
    }
    if (typeof value === 'number' && Number.isFinite(value)) {
      return String(value);
    }
  }
  return '';
}

function getErrorMessage(error: unknown, fallback: string): string {
  if (error instanceof Error && error.message.trim()) {
    return error.message.trim();
  }
  if (typeof error === 'string' && error.trim()) {
    return error.trim();
  }
  return fallback;
}

function normalizeHostResource(value: unknown): ResourceItem {
  const item = (value && typeof value === 'object' ? value : {}) as Record<string, unknown>;
  const folderId = String(item.folderId ?? '');
  const fileId = String(item.fileId ?? '');
  const parentFolderId = String(item.parentFolder ?? item.parentFolderId ?? folderId ?? '');
  const name = String(item.folderName ?? item.fileName ?? item.name ?? '未命名资源');
  const size = Number(item.fileSize ?? item.size ?? 0);
  const updatedAt = String(item.lastUpdateTime ?? item.createTime ?? item.updatedAt ?? '');
  const location = String(item.path ?? item.folderPath ?? '/');
  const normalizedLocation = location.startsWith('/') ? location : `/${location}`;
  const isFolder =
    !fileId &&
    (Boolean(folderId) ||
      Object.prototype.hasOwnProperty.call(item, 'folderName') ||
      item.kind === 'folder');
  const resourceId = isFolder
    ? `folder:${folderId || [parentFolderId, normalizedLocation, name].join(':')}`
    : `file:${fileId || [parentFolderId, normalizedLocation, name].join(':')}`;
  return {
    id: isFolder ? folderId : fileId,
    uiKey: resourceId,
    name,
    kind: isFolder ? 'folder' : getResourceKindFromFileName(name),
    typeLabel: isFolder ? '文件夹' : getTypeLabelForKind(getResourceKindFromFileName(name)),
    size: isFolder ? '-' : formatFileSize(Number.isFinite(size) ? size : 0),
    updatedAt,
    location: normalizedLocation,
    ...(parentFolderId ? { parentFolderId } : {}),
    ...(typeof item.previewUrl === 'string' && item.previewUrl.trim()
      ? { previewUrl: item.previewUrl.trim() }
      : {}),
    ...(typeof item.downloadUrl === 'string' && item.downloadUrl.trim()
      ? { downloadUrl: item.downloadUrl.trim() }
      : {}),
    ...(typeof item.readPower === 'string' && item.readPower.trim()
      ? { readPower: item.readPower.trim() }
      : {}),
    ...(typeof item.writePower === 'string' && item.writePower.trim()
      ? { writePower: item.writePower.trim() }
      : {}),
    ...(isFolder ? { count: Number(item.fileCount ?? item.count ?? 0) } : {}),
  };
}

function getTypeLabelForKind(kind: ResourceKind): string {
  switch (kind) {
    case 'folder':
      return '文件夹';
    case 'pdf':
      return 'PDF 文档';
    case 'csv':
      return 'CSV 文件';
    case 'image':
      return '图片';
    case 'json':
      return 'JSON 文件';
    case 'md':
      return 'MD 文档';
    case 'xlsx':
      return 'XLSX 表格';
    case 'drawio':
      return 'DRAWIO 图表';
    case 'ts':
      return 'TS 文件';
    case 'docx':
      return 'DOCX 文档';
    case 'log':
      return 'LOG 文件';
    case 'zip':
      return 'ZIP 压缩包';
    case 'py':
      return 'PY 文件';
    case 'sql':
      return 'SQL 文件';
    case 'pbix':
      return 'PBIX 报表';
    case 'sketch':
      return 'SKETCH 文件';
    case 'txt':
    default:
      return 'TXT 文件';
  }
}

function formatFileSize(size: number): string {
  if (size < 1024) {
    return `${size} B`;
  }
  if (size < 1024 * 1024) {
    return `${(size / 1024).toFixed(size < 10 * 1024 ? 2 : 0)} KB`;
  }
  return `${(size / 1024 / 1024).toFixed(2)} MB`;
}

function formatDetailFileSize(size: unknown): string {
  if (typeof size === 'number' && Number.isFinite(size)) {
    return formatFileSize(size);
  }
  if (typeof size === 'string' && size.trim()) {
    const parsed = Number(size);
    return Number.isFinite(parsed) ? formatFileSize(parsed) : size.trim();
  }
  return '';
}

function normalizeDetailPath(location: string): string {
  const normalized = location.trim();
  if (!normalized || normalized === '/') {
    return '/';
  }
  return normalized.startsWith('/') ? normalized : `/${normalized}`;
}

function buildDetailTrailPath(trail: ResourceFolderTrailItem[]): string {
  if (trail.length === 0) {
    return '';
  }
  return `/${trail.map((item) => item.name.trim()).filter(Boolean).join('/')}`;
}

function buildFolderDialogPath(appName: string, trail: ResourceFolderTrailItem[]): string {
  const path = trail.map((item) => item.name.trim()).filter(Boolean).join(' / ');
  if (appName && path) {
    return `${appName} / ${path}`;
  }
  return appName || (path ? `/${path}` : '/');
}

function getFileExtension(fileName: string): string {
  const extension = fileName.split('.').pop()?.trim().toLowerCase() ?? '';
  return extension || '';
}

function getUniqueResourceName(baseName: string, location: string, resources: ResourceItem[]) {
  const normalizedBaseName = baseName.trim() || '新建文件夹';
  const existingNames = new Set(
    resources
      .filter((item) => !item.deleted && item.location === location)
      .map((item) => item.name),
  );

  if (!existingNames.has(normalizedBaseName)) {
    return normalizedBaseName;
  }

  let index = 2;
  let nextName = `${normalizedBaseName} ${index}`;
  while (existingNames.has(nextName)) {
    index += 1;
    nextName = `${normalizedBaseName} ${index}`;
  }
  return nextName;
}

function IconTextButton({ icon: Icon, label }: { icon: React.ElementType; label: string }) {
  return (
    <button className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded border border-border-ide bg-bg-panel px-2.5 text-[12px] text-text-primary hover:bg-text-primary/5">
      <Icon size={14} />
      <span className="hidden sm:inline">{label}</span>
    </button>
  );
}

function ViewToggleButton({
  active,
  icon: Icon,
  label,
  onClick,
}: {
  active: boolean;
  icon: React.ElementType;
  label: string;
  onClick: () => void;
}) {
  return (
    <button
      aria-label={label}
      title={label}
      onClick={onClick}
      className={`inline-flex h-full w-9 items-center justify-center transition-colors ${active ? 'bg-primary text-white' : 'bg-bg-panel text-text-secondary hover:text-text-primary'
        }`}
    >
      <Icon size={14} />
    </button>
  );
}
