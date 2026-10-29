import { i18n, useCurrentLocale } from '@shenbi/i18n';
import React from 'react';
import { Dropdown, Empty, message } from 'antd';
import {
  Archive,
  ChevronRight,
  Code,
  Database,
  Download,
  File,
  FileText,
  Folder,
  FolderInput,
  FolderPlus,
  Grid,
  Home,
  Info,
  List,
  RefreshCw,
  Trash2,
  Upload,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';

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
  lastUpdateTime: string | number | null;
  createTime: string | number | null;
  creator: string;
  parentFolderId?: string;
  previewUrl?: string;
  downloadUrl?: string;
  readPower?: string;
  writePower?: string;
  versions?: ResourceItem[];
};

type ResourceAction = {
  id: string;
  label: string;
  icon: LucideIcon;
  tone?: 'default' | 'danger';
  visible?: (item: ResourceItem) => boolean;
  isVersion?: boolean;
};

type ResourceDialogState =
  | { type: 'create-folder' }
  | { type: 'properties'; item: ResourceItem }
  | { type: 'delete'; item: ResourceItem; isVersion?: boolean }
  | { type: 'move'; item: ResourceItem }
  | null;

type ResourceFolderTrailItem = {
  id: string;
  name: string;
};

type ResourceCommandExecutor = (commandId: string, payload?: unknown) => Promise<unknown>;

type ResourceMetadata = Record<string, unknown>;

const pendingProjectFileLibraryLoads = new WeakMap<ResourceCommandExecutor, Promise<unknown>>();

const pendingProjectFileFolderLoads = new WeakMap<
  ResourceCommandExecutor,
  Map<string, Promise<unknown>>
>();

const resourceActions: ResourceAction[] = [
  {
    id: 'download',
    get label() {
      return i18n.t('resourcePanel.download', { ns: 'editorUi' });
    },
    icon: Download,
  },
  {
    id: 'properties',
    get label() {
      return i18n.t('resourcePanel.properties', { ns: 'editorUi' });
    },
    icon: Info,
  },
  {
    id: 'move',
    get label() {
      return i18n.t('resourcePanel.moveTo', { ns: 'editorUi' });
    },
    icon: FolderInput,
    visible: (item) => item.kind !== 'folder',
  },
  {
    id: 'delete',
    get label() {
      return i18n.t('resourcePanel.delete', { ns: 'editorUi' });
    },
    icon: Trash2,
    tone: 'danger',
  },
];

const groupedResourceActions: ResourceAction[] = [
  {
    id: 'properties',
    get label() {
      return i18n.t('resourcePanel.properties', { ns: 'editorUi' });
    },
    icon: Info,
  },
  {
    id: 'download',
    get label() {
      return i18n.t('resourcePanel.downloadLatest', { ns: 'editorUi' });
    },
    icon: Download,
  },
];

const folderWritePowerOptions = [
  {
    value: 'G',
    get label() {
      return i18n.t('resourcePanel.permission.loggedIn', { ns: 'editorUi' });
    },
  },
  {
    value: 'T',
    get label() {
      return i18n.t('resourcePanel.permission.tenant', { ns: 'editorUi' });
    },
  },
  {
    value: 'W',
    get label() {
      return i18n.t('resourcePanel.permission.project', { ns: 'editorUi' });
    },
  },
  {
    value: 'U',
    get label() {
      return i18n.t('resourcePanel.permission.unit', { ns: 'editorUi' });
    },
  },
  {
    value: 'O',
    get label() {
      return i18n.t('resourcePanel.permission.owner', { ns: 'editorUi' });
    },
  },
  {
    value: 'P',
    get label() {
      return i18n.t('resourcePanel.permission.platform', { ns: 'editorUi' });
    },
  },
];
const folderReadPowerOptions = [
  {
    value: 'A',
    get label() {
      return i18n.t('resourcePanel.permission.anonymous', { ns: 'editorUi' });
    },
  },
  ...folderWritePowerOptions,
];

export function ResourcePanel({
  resourceCommandExecutor,
}: {
  resourceCommandExecutor?: ResourceCommandExecutor | undefined;
}) {
  useCurrentLocale();
  const [resourceItems, setResourceItems] = React.useState<ResourceItem[]>([]);
  const [viewMode, setViewMode] = React.useState<ResourceViewMode>('grid');
  const [currentFolderPath, setCurrentFolderPath] = React.useState<string | null>(null);
  const [currentFolderTrail, setCurrentFolderTrail] = React.useState<ResourceFolderTrailItem[]>([]);
  const [libraryFolderId, setLibraryFolderId] = React.useState<string | null>(null);
  const [libraryAppName, setLibraryAppName] = React.useState('');
  const [libraryReady, setLibraryReady] = React.useState(!resourceCommandExecutor);
  const [loading, setLoading] = React.useState(Boolean(resourceCommandExecutor));
  const [openActionMenuId, setOpenActionMenuId] = React.useState<string | null>(null);
  const [lastAction, setLastAction] = React.useState<{ value: string | (() => string) }>(() => ({
    value: () => i18n.t('resourcePanel.ready', { ns: 'editorUi' }),
  }));
  const setLastActionText = React.useCallback(
    (value: string | (() => string)) => setLastAction({ value }),
    [],
  );
  const lastActionText =
    typeof lastAction.value === 'function' ? lastAction.value() : lastAction.value;
  const [dialogState, setDialogState] = React.useState<ResourceDialogState>(null);
  const [fileGroupProperties, setFileGroupProperties] = React.useState<ResourceItem | null>(null);
  const [propertyInfo, setPropertyInfo] = React.useState<ResourceMetadata | null>(null);
  const [propertyLoading, setPropertyLoading] = React.useState(false);
  const [folderNameDraft, setFolderNameDraft] = React.useState('');
  const [fileNameDraft, setFileNameDraft] = React.useState('');
  const [folderReadPowerDraft, setFolderReadPowerDraft] = React.useState('T');
  const [folderWritePowerDraft, setFolderWritePowerDraft] = React.useState('W');
  const [operationBusy, setOperationBusy] = React.useState(false);
  const [operationError, setOperationError] = React.useState('');
  const [moveFolderId, setMoveFolderId] = React.useState<string | null>(null);
  const [moveFolderTrail, setMoveFolderTrail] = React.useState<ResourceFolderTrailItem[]>([]);
  const [moveFolders, setMoveFolders] = React.useState<ResourceItem[]>([]);
  const [moveLoading, setMoveLoading] = React.useState(false);
  const initialLibraryLoadExecutorRef = React.useRef<ResourceCommandExecutor | undefined>(
    undefined,
  );
  const libraryLoadRequestSeqRef = React.useRef(0);
  const propertyRequestSeqRef = React.useRef(0);
  const uploadInputRef = React.useRef<HTMLInputElement>(null);
  const zipUploadInputRef = React.useRef<HTMLInputElement>(null);
  const operationBusyRef = React.useRef(false);
  const moveLoadRequestSeqRef = React.useRef(0);
  const hostReloadRequestSeqRef = React.useRef(0);
  const currentFolderName =
    currentFolderTrail.at(-1)?.name ?? i18n.t('resourcePanel.root', { ns: 'editorUi' });
  const groupedItems = React.useMemo(() => groupResourceItems(resourceItems), [resourceItems]);

  React.useEffect(() => {
    if (!openActionMenuId) {
      return;
    }
    if (!groupedItems.some((item) => item.uiKey === openActionMenuId)) {
      setOpenActionMenuId(null);
    }
  }, [openActionMenuId, groupedItems]);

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
        pendingProjectFileFolderLoads.get(resourceCommandExecutor) ??
        new Map<string, Promise<unknown>>();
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
        if (currentPending && currentPending.size === 0)
          pendingProjectFileFolderLoads.delete(resourceCommandExecutor);
      });
      pendingRequests.set(requestKey, request);
      return request;
    },
    [resourceCommandExecutor],
  );

  const reloadFromHost = React.useCallback(
    async (folderIdOverride?: string | null) => {
      if (!resourceCommandExecutor) return false;
      const requestSeq = hostReloadRequestSeqRef.current + 1;
      hostReloadRequestSeqRef.current = requestSeq;
      try {
        setLoading(true);
        const folderId = folderIdOverride ?? currentFolderPath ?? libraryFolderId ?? undefined;
        const result = await executeListFolder(folderId);
        if (hostReloadRequestSeqRef.current !== requestSeq) {
          return false;
        }
        const rows = extractHostRows(result);
        setResourceItems(rows.map(normalizeHostResource));
        setLastActionText(() => i18n.t('resourcePanel.refreshed', { ns: 'editorUi' }));
        return true;
      } catch (error) {
        if (hostReloadRequestSeqRef.current !== requestSeq) {
          return false;
        }
        setLastActionText(() =>
          i18n.t('resourcePanel.loadFailed', {
            ns: 'editorUi',
            value: error instanceof Error ? error.message : '未知错误',
          }),
        );
        return false;
      } finally {
        if (hostReloadRequestSeqRef.current === requestSeq) {
          setLoading(false);
        }
      }
    },
    [currentFolderPath, executeListFolder, libraryFolderId, resourceCommandExecutor],
  );

  const loadLibraryFromHost = React.useCallback(async () => {
    if (!resourceCommandExecutor) return;
    const requestSeq = ++libraryLoadRequestSeqRef.current;
    hostReloadRequestSeqRef.current += 1;
    setLoading(true);
    setLibraryReady(false);
    setResourceItems([]);
    setCurrentFolderPath(null);
    setCurrentFolderTrail([]);
    try {
      const result = await executeLoadLibrary();
      if (requestSeq !== libraryLoadRequestSeqRef.current) return;
      const record = isPlainRecord(result) ? result : {};
      const nextFolderId = typeof record.folderId === 'string' ? record.folderId : '';
      if (!nextFolderId) throw new Error(i18n.t('resourcePanel.missingRoot', { ns: 'editorUi' }));
      setLibraryAppName(typeof record.libraryName === 'string' ? record.libraryName : '');
      setLibraryFolderId(nextFolderId);
      const loaded = await reloadFromHost(nextFolderId);
      if (requestSeq === libraryLoadRequestSeqRef.current) setLibraryReady(loaded);
    } catch (error) {
      if (requestSeq !== libraryLoadRequestSeqRef.current) return;
      setLastActionText(() =>
        i18n.t('resourcePanel.libraryFailed', {
          ns: 'editorUi',
          value: getErrorMessage(error, '未知错误'),
        }),
      );
    } finally {
      if (requestSeq === libraryLoadRequestSeqRef.current) setLoading(false);
    }
  }, [executeLoadLibrary, reloadFromHost, resourceCommandExecutor]);

  React.useEffect(() => {
    if (
      !resourceCommandExecutor ||
      initialLibraryLoadExecutorRef.current === resourceCommandExecutor
    )
      return;
    initialLibraryLoadExecutorRef.current = resourceCommandExecutor;
    void loadLibraryFromHost();
  }, [loadLibraryFromHost, resourceCommandExecutor]);

  React.useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setOpenActionMenuId(null);
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  const getCurrentFolderNamePath = React.useCallback(
    () =>
      currentFolderTrail
        .map((item) => item.name)
        .filter(Boolean)
        .join('/'),
    [currentFolderTrail],
  );

  const handleViewModeChange = React.useCallback((nextViewMode: ResourceViewMode) => {
    setViewMode(nextViewMode);
    setOpenActionMenuId(null);
    setLastActionText(() =>
      nextViewMode === 'grid'
        ? i18n.t('resourcePanel.gridSwitched', { ns: 'editorUi' })
        : i18n.t('resourcePanel.listSwitched', { ns: 'editorUi' }),
    );
  }, []);

  const handleBrowseFolder = React.useCallback(
    async (folderId: string, trail: ResourceFolderTrailItem[]) => {
      if (operationBusyRef.current) return;
      setOpenActionMenuId(null);
      const loaded = await reloadFromHost(folderId);
      if (!loaded) return;
      setCurrentFolderPath(trail.length > 0 ? folderId : null);
      setCurrentFolderTrail(trail);
      setLastActionText(() =>
        trail.length > 0
          ? i18n.t('resourcePanel.enteredFolder', {
              ns: 'editorUi',
              value: trail.at(-1)?.name ?? '',
            })
          : i18n.t('resourcePanel.returnedRoot', { ns: 'editorUi' }),
      );
    },
    [reloadFromHost],
  );

  const handleOpenCreateFolderDialog = React.useCallback(() => {
    if (!resourceCommandExecutor || !libraryReady || operationBusyRef.current) {
      return;
    }
    setFolderNameDraft('新建文件夹');
    setFolderReadPowerDraft('T');
    setFolderWritePowerDraft('W');
    setOperationError('');
    setPropertyLoading(false);
    setDialogState({ type: 'create-folder' });
    setOpenActionMenuId(null);
  }, [libraryReady, resourceCommandExecutor]);

  const handleUploadButtonClick = React.useCallback(() => {
    if (!resourceCommandExecutor || !libraryReady || operationBusyRef.current) {
      return;
    }

    uploadInputRef.current?.click();
  }, [libraryReady, resourceCommandExecutor]);

  const loadMoveFolder = React.useCallback(
    async (folderId: string, trail: ResourceFolderTrailItem[]) => {
      const requestSeq = ++moveLoadRequestSeqRef.current;
      setMoveLoading(true);
      setOperationError('');
      try {
        const result = await executeListFolder(folderId);
        if (moveLoadRequestSeqRef.current !== requestSeq) return;
        setMoveFolders(
          extractHostRows(result)
            .map(normalizeHostResource)
            .filter((item) => item.kind === 'folder'),
        );
        setMoveFolderId(folderId);
        setMoveFolderTrail(trail);
      } catch (error) {
        if (moveLoadRequestSeqRef.current !== requestSeq) return;
        setMoveFolderId(null);
        setOperationError(
          getErrorMessage(error, i18n.t('resourcePanel.targetFailed', { ns: 'editorUi' })),
        );
      } finally {
        if (moveLoadRequestSeqRef.current === requestSeq) setMoveLoading(false);
      }
    },
    [executeListFolder],
  );

  const handleAction = React.useCallback(
    (item: ResourceItem, action: ResourceAction) => {
      setOpenActionMenuId(null);
      if (operationBusyRef.current) return;
      setOperationError('');

      if (action.id === 'properties' && item.versions && item.versions.length > 1) {
        setFileGroupProperties(item);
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
                      kind: item.kind,
                      ...(item.kind === 'folder' ? { latestOnly: true } : {}),
                    })) ?? '',
                  ).trim()
                : '');
            if (downloadUrl) {
              if (item.kind === 'folder') saveResourceDownload(downloadUrl, `${item.name}.zip`);
              else window.open(downloadUrl, '_blank', 'noopener,noreferrer');
              setLastActionText(() =>
                i18n.t('resourcePanel.downloadStarted', { ns: 'editorUi', value: item.name }),
              );
              return;
            }
            setLastActionText(() =>
              i18n.t('resourcePanel.downloadUnsupported', { ns: 'editorUi', value: item.name }),
            );
          } catch (error) {
            const errorMessage = getErrorMessage(
              error,
              i18n.t('resourcePanel.downloadFailed', { ns: 'editorUi', value: item.name }),
            );
            void message.error(errorMessage);
            setLastActionText(errorMessage);
          }
        })();
        return;
      }

      if (action.id === 'properties') {
        if (!resourceCommandExecutor) return;
        setPropertyInfo(null);
        setPropertyLoading(false);
        const requestSeq = ++propertyRequestSeqRef.current;
        if (item.kind === 'folder') {
          setFolderNameDraft(item.name);
          setFolderReadPowerDraft(item.readPower || 'T');
          setFolderWritePowerDraft(item.writePower || 'W');
        } else {
          setFileNameDraft(item.name);
          setPropertyLoading(true);
          void resourceCommandExecutor('locode.projectFiles.detail', { id: item.id })
            .then((info) => {
              if (propertyRequestSeqRef.current === requestSeq)
                setPropertyInfo(isPlainRecord(info) ? info : null);
            })
            .catch((error) => {
              if (propertyRequestSeqRef.current !== requestSeq) return;
              const errorMessage = getErrorMessage(
                error,
                i18n.t('resourcePanel.propertiesFailed', { ns: 'editorUi' }),
              );
              setOperationError(errorMessage);
              setLastActionText(errorMessage);
            })
            .finally(() => {
              if (propertyRequestSeqRef.current === requestSeq) setPropertyLoading(false);
            });
        }
        setDialogState({ type: 'properties', item });
        return;
      }

      if (action.id === 'delete') {
        if (!resourceCommandExecutor) return;
        setDialogState({ type: 'delete', item, isVersion: Boolean(action.isVersion) });
      }
      if (
        action.id === 'move' &&
        resourceCommandExecutor &&
        libraryFolderId &&
        item.kind !== 'folder'
      ) {
        setMoveFolderId(null);
        setMoveFolderTrail([]);
        setMoveFolders([]);
        setDialogState({ type: 'move', item });
        void loadMoveFolder(libraryFolderId, []);
      }
    },
    [libraryFolderId, loadMoveFolder, resourceCommandExecutor],
  );

  const handleCloseDialog = React.useCallback(() => {
    if (operationBusyRef.current) return;
    moveLoadRequestSeqRef.current += 1;
    propertyRequestSeqRef.current += 1;
    setDialogState(null);
    setFolderNameDraft('');
    setFileNameDraft('');
    setFolderReadPowerDraft('T');
    setFolderWritePowerDraft('W');
    setOperationError('');
    setPropertyInfo(null);
    setPropertyLoading(false);
  }, []);

  const handleCopyPath = React.useCallback(async (path: string) => {
    try {
      if (!navigator.clipboard)
        throw new Error(i18n.t('resourcePanel.copyUnsupported', { ns: 'editorUi' }));
      await navigator.clipboard.writeText(path);
      setLastActionText(() => i18n.t('resourcePanel.pathCopied', { ns: 'editorUi', value: path }));
    } catch (error) {
      const errorMessage = getErrorMessage(
        error,
        i18n.t('resourcePanel.copyFailed', { ns: 'editorUi' }),
      );
      setLastActionText(errorMessage);
      setOperationError(errorMessage);
    }
  }, []);

  const runMutation = React.useCallback(
    async (action: () => Promise<unknown>, successText: string | (() => string)) => {
      if (!resourceCommandExecutor || operationBusyRef.current) return;
      operationBusyRef.current = true;
      setOperationBusy(true);
      setOperationError('');
      try {
        await action();
        const refreshed = await reloadFromHost();
        setLastActionText(() =>
          refreshed
            ? typeof successText === 'function'
              ? successText()
              : successText
            : i18n.t('resourcePanel.refreshFailedAfterAction', {
                ns: 'editorUi',
                value: typeof successText === 'function' ? successText() : successText,
              }),
        );
        setDialogState(null);
      } catch (error) {
        const errorMessage = getErrorMessage(
          error,
          i18n.t('resourcePanel.operationFailed', { ns: 'editorUi' }),
        );
        setOperationError(errorMessage);
        setLastActionText(errorMessage);
      } finally {
        operationBusyRef.current = false;
        setOperationBusy(false);
      }
    },
    [reloadFromHost, resourceCommandExecutor],
  );

  const handleConfirmCreateFolder = React.useCallback(async () => {
    if (dialogState?.type !== 'create-folder' || !resourceCommandExecutor) return;
    const nextName = folderNameDraft;
    if (!nextName.trim()) return;
    await runMutation(
      () =>
        resourceCommandExecutor('locode.projectFiles.createFolder', {
          name: nextName,
          parentFolderId: currentFolderPath ?? libraryFolderId ?? undefined,
          readPower: folderReadPowerDraft,
          writePower: folderWritePowerDraft,
        }),
      () => i18n.t('resourcePanel.folderCreated', { ns: 'editorUi', value: nextName }),
    );
  }, [
    currentFolderPath,
    dialogState,
    folderNameDraft,
    folderReadPowerDraft,
    folderWritePowerDraft,
    libraryFolderId,
    resourceCommandExecutor,
    runMutation,
  ]);

  const handleSaveProperties = React.useCallback(async () => {
    if (dialogState?.type !== 'properties' || !resourceCommandExecutor) return;
    const nextName = dialogState.item.kind === 'folder' ? folderNameDraft : fileNameDraft;
    if (!nextName.trim()) return;
    await runMutation(
      () =>
        resourceCommandExecutor(
          dialogState.item.kind === 'folder'
            ? 'locode.projectFiles.updateFolder'
            : 'locode.projectFiles.renameFile',
          dialogState.item.kind === 'folder'
            ? {
                id: dialogState.item.id,
                name: nextName,
                readPower: folderReadPowerDraft,
                writePower: folderWritePowerDraft,
              }
            : { id: dialogState.item.id, name: nextName },
        ),
      () => i18n.t('resourcePanel.modified', { ns: 'editorUi', value: nextName }),
    );
  }, [
    dialogState,
    folderNameDraft,
    folderReadPowerDraft,
    folderWritePowerDraft,
    fileNameDraft,
    resourceCommandExecutor,
    runMutation,
  ]);

  const handleConfirmDelete = React.useCallback(async () => {
    if (dialogState?.type !== 'delete' || !resourceCommandExecutor) return;
    await runMutation(
      () =>
        resourceCommandExecutor(
          dialogState.item.kind === 'folder'
            ? 'locode.projectFiles.removeFolder'
            : 'locode.projectFiles.removeFile',
          { id: dialogState.item.id },
        ),
      () => i18n.t('resourcePanel.deleted', { ns: 'editorUi', value: dialogState.item.name }),
    );
  }, [dialogState, resourceCommandExecutor, runMutation]);

  const handleConfirmMove = React.useCallback(async () => {
    if (dialogState?.type !== 'move' || !resourceCommandExecutor || !moveFolderId || moveLoading)
      return;
    if (moveFolderId === (dialogState.item.parentFolderId ?? currentFolderPath ?? libraryFolderId))
      return;
    await runMutation(
      () =>
        resourceCommandExecutor('locode.projectFiles.moveFile', {
          id: dialogState.item.id,
          folderId: moveFolderId,
        }),
      () => i18n.t('resourcePanel.moved', { ns: 'editorUi', value: dialogState.item.name }),
    );
  }, [
    currentFolderPath,
    dialogState,
    libraryFolderId,
    moveFolderId,
    moveLoading,
    resourceCommandExecutor,
    runMutation,
  ]);

  const handleOpenFolder = React.useCallback(
    (item: ResourceItem) => {
      if (item.versions && item.versions.length > 1) {
        setFileGroupProperties(item);
        return;
      }
      if (item.kind !== 'folder') {
        const previewWindow = window.open('about:blank', '_blank');
        if (!previewWindow) {
          setLastActionText(() =>
            i18n.t('resourcePanel.popupBlocked', { ns: 'editorUi', value: item.name }),
          );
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
                      })) ?? '',
                    ).trim()
                  : '';
            if (!targetUrl) {
              previewWindow.close();
              setLastActionText(() =>
                i18n.t('resourcePanel.openUnsupported', { ns: 'editorUi', value: item.name }),
              );
              return;
            }
            previewWindow.location.href = targetUrl;
            setLastActionText(() =>
              i18n.t('resourcePanel.opened', { ns: 'editorUi', value: item.name }),
            );
          } catch (error) {
            previewWindow.close();
            const errorMessage = getErrorMessage(
              error,
              i18n.t('resourcePanel.openFailed', { ns: 'editorUi', value: item.name }),
            );
            void message.error(errorMessage);
            setLastActionText(errorMessage);
          }
        })();
        return;
      }

      const nextTrail = [...currentFolderTrail, { id: item.id, name: item.name }];
      void handleBrowseFolder(item.id, nextTrail);
    },
    [currentFolderTrail, handleBrowseFolder, resourceCommandExecutor],
  );

  const handleResetFolder = React.useCallback(() => {
    if (libraryFolderId) void handleBrowseFolder(libraryFolderId, []);
  }, [handleBrowseFolder, libraryFolderId]);

  const handleJumpToTrailIndex = React.useCallback(
    (trailIndex: number) => {
      const nextTrail = currentFolderTrail.slice(0, trailIndex + 1);
      const folderId = nextTrail.at(-1)?.id ?? libraryFolderId;
      if (folderId) void handleBrowseFolder(folderId, nextTrail);
    },
    [currentFolderTrail, handleBrowseFolder, libraryFolderId],
  );

  const handleUploadFiles = React.useCallback(
    async (event: React.ChangeEvent<HTMLInputElement>) => {
      const files = Array.from(event.target.files ?? []);
      event.target.value = '';
      if (!resourceCommandExecutor || files.length === 0 || operationBusyRef.current) return;
      operationBusyRef.current = true;
      setOperationBusy(true);
      setOperationError('');
      setLastActionText(() =>
        i18n.t('resourcePanel.uploading', { ns: 'editorUi', value: files[0]?.name ?? '文件' }),
      );
      try {
        const results = await Promise.allSettled(
          files.map((file) =>
            resourceCommandExecutor('locode.projectFiles.upload', {
              file,
              folderId: currentFolderPath ?? libraryFolderId ?? undefined,
              folderPath: getCurrentFolderNamePath(),
            }),
          ),
        );
        const refreshed = await reloadFromHost();
        const failures = results.filter((result) => result.status === 'rejected');
        if (failures.length > 0) {
          const firstFailure = failures[0];
          const errorMessage =
            firstFailure?.status === 'rejected'
              ? getErrorMessage(
                  firstFailure.reason,
                  i18n.t('resourcePanel.uploadFailed', { ns: 'editorUi' }),
                )
              : i18n.t('resourcePanel.uploadFailed', { ns: 'editorUi' });
          setLastActionText(() =>
            i18n.t('resourcePanel.uploadsFailed', {
              ns: 'editorUi',
              value: failures.length,
              detail: errorMessage,
            }),
          );
          void message.error(errorMessage);
        } else {
          setLastActionText(() =>
            refreshed
              ? i18n.t('resourcePanel.uploaded', {
                  ns: 'editorUi',
                  value: files[0]?.name ?? '文件',
                })
              : i18n.t('resourcePanel.uploadRefreshFailed', { ns: 'editorUi' }),
          );
        }
      } catch (error) {
        const errorMessage = getErrorMessage(
          error,
          i18n.t('resourcePanel.uploadFailed', { ns: 'editorUi' }),
        );
        setLastActionText(errorMessage);
        void message.error(errorMessage);
      } finally {
        operationBusyRef.current = false;
        setOperationBusy(false);
      }
    },
    [
      currentFolderPath,
      getCurrentFolderNamePath,
      libraryFolderId,
      reloadFromHost,
      resourceCommandExecutor,
    ],
  );

  const handleDownloadFolder = React.useCallback(async () => {
    const folderId = currentFolderPath ?? libraryFolderId;
    if (!resourceCommandExecutor || !folderId || operationBusyRef.current) return;
    operationBusyRef.current = true;
    setOperationBusy(true);
    try {
      const url = await resourceCommandExecutor('locode.projectFiles.downloadUrl', {
        id: folderId,
        kind: 'folder',
        latestOnly: true,
      });
      if (typeof url !== 'string' || !url)
        throw new Error(
          i18n.t('resourcePanel.downloadUnsupported', { ns: 'editorUi', value: currentFolderName }),
        );
      saveResourceDownload(
        url,
        `${currentFolderTrail.at(-1)?.name || libraryAppName || currentFolderName}.zip`,
      );
      setLastActionText(() =>
        i18n.t('resourcePanel.downloadStarted', { ns: 'editorUi', value: currentFolderName }),
      );
    } catch (error) {
      const detail = getErrorMessage(
        error,
        i18n.t('resourcePanel.downloadFailed', { ns: 'editorUi', value: currentFolderName }),
      );
      setLastActionText(detail);
      void message.error(detail);
    } finally {
      operationBusyRef.current = false;
      setOperationBusy(false);
    }
  }, [
    currentFolderPath,
    libraryFolderId,
    resourceCommandExecutor,
    currentFolderName,
    currentFolderTrail,
    libraryAppName,
    setLastActionText,
  ]);

  const handleUploadZip = React.useCallback(
    async (event: React.ChangeEvent<HTMLInputElement>) => {
      const file = event.target.files?.[0];
      event.target.value = '';
      const folderId = currentFolderPath ?? libraryFolderId;
      if (!file || !folderId || !resourceCommandExecutor || operationBusyRef.current) return;
      operationBusyRef.current = true;
      setOperationBusy(true);
      setLastActionText(() =>
        i18n.t('resourcePanel.uploading', { ns: 'editorUi', value: file.name }),
      );
      try {
        const result = await resourceCommandExecutor('locode.projectFiles.uploadZip', {
          file,
          folderId,
        });
        const count =
          result && typeof result === 'object' && 'importedFileCount' in result
            ? Number(result.importedFileCount)
            : 0;
        const refreshed = await reloadFromHost();
        setLastActionText(() =>
          refreshed
            ? i18n.t('resourcePanel.zipImported', { ns: 'editorUi', count })
            : i18n.t('resourcePanel.uploadRefreshFailed', { ns: 'editorUi' }),
        );
      } catch (error) {
        const detail = getErrorMessage(
          error,
          i18n.t('resourcePanel.uploadFailed', { ns: 'editorUi' }),
        );
        setLastActionText(detail);
        void message.error(detail);
      } finally {
        operationBusyRef.current = false;
        setOperationBusy(false);
      }
    },
    [
      currentFolderPath,
      libraryFolderId,
      resourceCommandExecutor,
      reloadFromHost,
      setLastActionText,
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
      <div className="flex h-11 shrink-0 items-center justify-between gap-2 overflow-x-auto border-b border-border-ide px-3">
        <div className="flex shrink-0 items-center gap-2">
          <button
            className="inline-flex h-8 items-center gap-1.5 rounded border border-border-ide bg-bg-panel px-3 text-[12px] text-text-primary hover:bg-text-primary/5 disabled:cursor-not-allowed disabled:text-text-secondary/45 disabled:hover:bg-bg-panel"
            disabled={!resourceCommandExecutor || !libraryReady || loading || operationBusy}
            onClick={handleOpenCreateFolderDialog}
          >
            <FolderPlus size={14} />
            {i18n.t('resourcePanel.newFolder', { ns: 'editorUi' })}
          </button>
          <input
            ref={uploadInputRef}
            type="file"
            multiple
            className="hidden"
            aria-label={i18n.t('resourcePanel.uploadInput', { ns: 'editorUi' })}
            onChange={handleUploadFiles}
          />
          <button
            className="inline-flex h-8 items-center gap-1.5 rounded bg-primary px-3 text-[12px] font-medium text-white shadow-sm hover:bg-primary/90 disabled:cursor-not-allowed disabled:bg-primary/45"
            disabled={!resourceCommandExecutor || !libraryReady || loading || operationBusy}
            onClick={handleUploadButtonClick}
          >
            <Upload size={14} />
            {i18n.t('resourcePanel.upload', { ns: 'editorUi' })}
          </button>
          <input
            ref={zipUploadInputRef}
            type="file"
            accept=".zip,application/zip"
            className="hidden"
            aria-label={i18n.t('resourcePanel.zipUploadInput', { ns: 'editorUi' })}
            onChange={handleUploadZip}
          />
          <button
            className="inline-flex h-8 items-center gap-1.5 rounded border border-border-ide px-3 hover:bg-text-primary/5 disabled:cursor-not-allowed disabled:text-text-secondary/45"
            disabled={!resourceCommandExecutor || !libraryReady || loading || operationBusy}
            onClick={() => zipUploadInputRef.current?.click()}
          >
            <Archive size={14} />
            {i18n.t('resourcePanel.uploadZip', { ns: 'editorUi' })}
          </button>
          <button
            className="inline-flex h-8 items-center gap-1.5 rounded border border-border-ide px-3 hover:bg-text-primary/5 disabled:cursor-not-allowed disabled:text-text-secondary/45"
            disabled={!resourceCommandExecutor || !libraryReady || loading || operationBusy}
            onClick={() => void handleDownloadFolder()}
          >
            <Download size={14} />
            {i18n.t('resourcePanel.downloadZip', { ns: 'editorUi' })}
          </button>
        </div>

        <div className="flex min-w-0 shrink items-center justify-end gap-2">
          <span
            className="max-w-[240px] truncate text-text-secondary"
            role="status"
            title={lastActionText}
          >
            {lastActionText}
          </span>
          <button
            className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded border border-border-ide bg-bg-panel px-2.5 text-[12px] text-text-primary hover:bg-text-primary/5"
            disabled={!resourceCommandExecutor || loading || operationBusy}
            onClick={() => {
              void (libraryReady && libraryFolderId ? reloadFromHost() : loadLibraryFromHost());
            }}
          >
            <RefreshCw size={14} />
            <span className="hidden sm:inline">
              {i18n.t('resourcePanel.refresh', { ns: 'editorUi' })}
            </span>
          </button>
          <div className="h-8 overflow-hidden rounded border border-border-ide">
            <ViewToggleButton
              active={viewMode === 'grid'}
              icon={Grid}
              label={i18n.t('resourcePanel.gridView', { ns: 'editorUi' })}
              onClick={() => handleViewModeChange('grid')}
            />
            <ViewToggleButton
              active={viewMode === 'list'}
              icon={List}
              label={i18n.t('resourcePanel.listView', { ns: 'editorUi' })}
              onClick={() => handleViewModeChange('list')}
            />
          </div>
        </div>
      </div>

      <div className="flex min-h-0 flex-1">
        <main className="min-w-0 flex-1 overflow-auto bg-bg-canvas px-3 py-2">
          <div
            key={`${currentFolderPath ?? libraryFolderId}-${viewMode}`}
            className="h-full min-h-0 animate-[resource-panel-fade_120ms_ease-out]"
          >
            {viewMode === 'grid' ? (
              <ResourceGrid
                items={groupedItems}
                folderLabel={currentFolderName}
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
                items={groupedItems}
                folderLabel={currentFolderName}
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
      {fileGroupProperties ? (
        <ResourceFileGroupPropertiesDialog
          group={fileGroupProperties}
          trail={currentFolderTrail}
          error={operationError}
          onCopyPath={handleCopyPath}
          onClose={() => setFileGroupProperties(null)}
          onPreview={handleOpenFolder}
          onAction={(item, action) => {
            if (action.id !== 'download') setFileGroupProperties(null);
            handleAction(item, { ...action, isVersion: true });
          }}
        />
      ) : null}
      {dialogState ? (
        <ResourceOperationDialog
          state={dialogState}
          folderNameDraft={folderNameDraft}
          fileNameDraft={fileNameDraft}
          folderReadPowerDraft={folderReadPowerDraft}
          folderWritePowerDraft={folderWritePowerDraft}
          appName={libraryAppName}
          currentFolderTrail={currentFolderTrail}
          busy={operationBusy}
          error={operationError}
          propertyInfo={propertyInfo}
          propertyLoading={propertyLoading}
          onCopyPath={handleCopyPath}
          moveFolders={moveFolders}
          moveFolderTrail={moveFolderTrail}
          moveLoading={moveLoading}
          moveConfirmDisabled={
            !moveFolderId ||
            moveFolderId ===
              (dialogState.type === 'move'
                ? (dialogState.item.parentFolderId ?? currentFolderPath ?? libraryFolderId)
                : null)
          }
          onMoveRoot={() => {
            if (libraryFolderId) void loadMoveFolder(libraryFolderId, []);
          }}
          onMoveFolder={(folder) => {
            void loadMoveFolder(folder.id, [
              ...moveFolderTrail,
              { id: folder.id, name: folder.name },
            ]);
          }}
          onMoveTrail={(index) => {
            const trail = moveFolderTrail.slice(0, index + 1);
            const folderId = trail.at(-1)?.id;
            if (folderId) void loadMoveFolder(folderId, trail);
          }}
          onFolderNameDraftChange={setFolderNameDraft}
          onFileNameDraftChange={setFileNameDraft}
          onFolderReadPowerDraftChange={setFolderReadPowerDraft}
          onFolderWritePowerDraftChange={setFolderWritePowerDraft}
          onCancel={handleCloseDialog}
          onConfirmCreateFolder={handleConfirmCreateFolder}
          onSaveProperties={handleSaveProperties}
          onConfirmDelete={handleConfirmDelete}
          onConfirmMove={handleConfirmMove}
        />
      ) : null}
    </div>
  );
}

function ResourceGrid({
  items,
  folderLabel,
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
  folderLabel: string;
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
    <div className="flex min-h-full flex-col gap-1">
      <ResourceBreadcrumb
        folderLabel={folderLabel}
        currentFolderTrail={currentFolderTrail}
        itemCount={items.length}
        onResetFolder={onResetFolder}
        onJumpToTrailIndex={onJumpToTrailIndex}
      />
      <div className={`relative ${loading && items.length > 0 ? 'flex-1' : ''}`}>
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
      {!loading && items.length === 0 ? <ResourceEmptyState folderLabel={folderLabel} /> : null}
    </div>
  );
}

function ResourceList({
  items,
  folderLabel,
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
  folderLabel: string;
  currentFolderTrail: ResourceFolderTrailItem[];
  loading: boolean;
  openActionMenuId: string | null;
  onToggleActionMenu: (itemId: string | null) => void;
  onAction: (item: ResourceItem, action: ResourceAction) => void;
  onOpenFolder: (item: ResourceItem) => void;
  onResetFolder: () => void;
  onJumpToTrailIndex: (trailIndex: number) => void;
}) {
  useCurrentLocale();
  return (
    <div className="flex min-h-full flex-col gap-1">
      <ResourceBreadcrumb
        folderLabel={folderLabel}
        currentFolderTrail={currentFolderTrail}
        itemCount={items.length}
        onResetFolder={onResetFolder}
        onJumpToTrailIndex={onJumpToTrailIndex}
      />
      <div className="text-[12px] text-text-secondary">
        {loading
          ? i18n.t('resourcePanel.folderLoading', { ns: 'editorUi', value: folderLabel })
          : i18n.t('resourcePanel.folderCount', {
              ns: 'editorUi',
              value: folderLabel,
              detail: items.length,
            })}
      </div>
      <div
        className={`relative min-w-[620px] rounded border border-border-ide bg-bg-panel ${loading && items.length > 0 ? 'flex-1' : ''}`}
      >
        <div className="grid h-9 grid-cols-[minmax(240px,1.6fr)_minmax(120px,0.8fr)_minmax(100px,0.6fr)_minmax(150px,0.9fr)] items-center border-b border-border-ide px-3 text-[12px] font-medium text-text-secondary">
          <div className="flex items-center gap-1">
            {i18n.t('resourcePanel.name', { ns: 'editorUi' })}
          </div>
          <div>{i18n.t('resourcePanel.type', { ns: 'editorUi' })}</div>
          <div>{i18n.t('resourcePanel.size', { ns: 'editorUi' })}</div>
          <div>{i18n.t('resourcePanel.created', { ns: 'editorUi' })}</div>
        </div>
        {items.map((item) => (
          <ResourceContextMenu
            key={item.uiKey}
            item={item}
            open={openActionMenuId === item.uiKey}
            onOpenChange={(open) => onToggleActionMenu(open ? item.uiKey : null)}
            onAction={onAction}
          >
            <div
              className={`relative grid h-8 grid-cols-[minmax(240px,1.6fr)_minmax(120px,0.8fr)_minmax(100px,0.6fr)_minmax(150px,0.9fr)] items-center border-b border-border-ide/80 px-3 text-[12px] last:border-b-0 hover:bg-text-primary/[0.03] ${
                item.kind === 'folder' ? 'cursor-pointer' : ''
              } ${openActionMenuId === item.uiKey ? 'bg-primary/5' : ''}`}
              onClick={() => onOpenFolder(item)}
            >
              <div className="flex min-w-0 items-center gap-3">
                <ResourceIcon item={item} compact />
                <span className="truncate font-medium text-text-primary">{item.name}</span>
                <ResourceVersionButton item={item} onAction={onAction} />
              </div>
              <div className="truncate text-text-secondary">{getTypeLabelForKind(item.kind)}</div>
              <div className="truncate text-text-secondary">{item.size}</div>
              <div className="truncate text-text-secondary">
                {formatCreationTime(item.createTime)}
              </div>
            </div>
          </ResourceContextMenu>
        ))}
        {loading && items.length > 0 ? <ResourceLoadingOverlay /> : null}
      </div>
      {loading && items.length === 0 ? <ResourceLoadingState /> : null}
      {!loading && items.length === 0 ? <ResourceEmptyState folderLabel={folderLabel} /> : null}
    </div>
  );
}

function ResourceEmptyState({ folderLabel }: { folderLabel: string }) {
  useCurrentLocale();
  return (
    <div className="flex min-h-[120px] flex-1 items-center justify-center rounded border border-dashed border-border-ide bg-bg-panel/70 px-4">
      <Empty
        image={Empty.PRESENTED_IMAGE_SIMPLE}
        description={i18n.t('resourcePanel.folderEmpty', { ns: 'editorUi', value: folderLabel })}
      />
    </div>
  );
}

function ResourceLoadingState() {
  useCurrentLocale();
  return (
    <div className="flex min-h-[120px] flex-1 flex-col items-center justify-center rounded border border-dashed border-border-ide bg-bg-panel/70 text-[12px] text-text-secondary">
      <RefreshCw size={18} className="mb-2 animate-spin" />
      <div>{i18n.t('resourcePanel.loading', { ns: 'editorUi' })}</div>
    </div>
  );
}

function ResourceLoadingOverlay() {
  useCurrentLocale();
  return (
    <div className="absolute inset-0 z-10 flex items-center justify-center rounded bg-bg-panel/75 backdrop-blur-[1px]">
      <div className="flex items-center gap-2 rounded border border-border-ide bg-bg-panel px-3 py-2 text-[12px] text-text-secondary shadow-sm">
        <RefreshCw size={16} className="animate-spin" />
        <span>{i18n.t('resourcePanel.switching', { ns: 'editorUi' })}</span>
      </div>
    </div>
  );
}

function ResourceBreadcrumb({
  folderLabel,
  currentFolderTrail,
  itemCount,
  onResetFolder,
  onJumpToTrailIndex,
}: {
  folderLabel: string;
  currentFolderTrail: ResourceFolderTrailItem[];
  itemCount: number;
  onResetFolder: () => void;
  onJumpToTrailIndex: (trailIndex: number) => void;
}) {
  useCurrentLocale();
  const showFolderTrail = currentFolderTrail.length > 0;

  return (
    <nav
      aria-label={i18n.t('resourcePanel.directoryPath', { ns: 'editorUi' })}
      className="flex h-6 items-center gap-1.5 text-[12px] text-text-secondary"
    >
      <Home size={15} />
      <ChevronRight size={14} />
      {showFolderTrail ? (
        <>
          <button
            className="rounded px-1 text-text-secondary hover:bg-text-primary/5 hover:text-text-primary"
            aria-label={i18n.t('resourcePanel.returnRoot', { ns: 'editorUi' })}
            onClick={(event) => {
              event.stopPropagation();
              onResetFolder();
            }}
          >
            {i18n.t('resourcePanel.root', { ns: 'editorUi' })}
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
        <span>{folderLabel}</span>
      )}
      <span className="text-text-secondary/70">
        {i18n.t('resourcePanel.itemCount', { ns: 'editorUi', count: itemCount })}
      </span>
    </nav>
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
    <ResourceContextMenu
      item={item}
      open={menuOpen}
      onOpenChange={(open) => onToggleActionMenu(open ? item.uiKey : null)}
      onAction={onAction}
    >
      <div
        className={`group relative flex h-[64px] min-w-0 items-center gap-2 rounded border bg-bg-panel px-2.5 py-2 shadow-sm transition-colors hover:border-primary/30 ${
          item.kind === 'folder' ? 'cursor-pointer' : ''
        } ${menuOpen ? 'border-primary/50 ring-1 ring-primary/20' : 'border-border-ide'}`}
        onClick={() => onOpenFolder(item)}
      >
        <ResourceIcon item={item} />
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1 text-[12px] font-semibold leading-4 text-text-primary">
            <span className="truncate">{item.name}</span>
            <ResourceVersionButton item={item} onAction={onAction} />
          </div>
          {item.kind !== 'folder' && (
            <div className="mt-0.5 truncate text-[12px] leading-4 text-text-secondary">
              {item.size}
            </div>
          )}
          <div className="whitespace-nowrap text-[12px] leading-4 text-text-secondary">
            {formatCreationTime(item.kind === 'folder' ? item.lastUpdateTime : item.createTime)}
          </div>
        </div>
      </div>
    </ResourceContextMenu>
  );
}

function ResourceVersionButton({
  item,
  onAction,
}: {
  item: ResourceItem;
  onAction: (item: ResourceItem, action: ResourceAction) => void;
}) {
  useCurrentLocale();
  if (!item.versions || item.versions.length < 2) return null;
  return (
    <button
      className="shrink-0 rounded bg-primary/10 px-1 text-[10px] font-normal text-primary"
      aria-label={i18n.t('resourcePanel.viewVersions', { ns: 'editorUi', value: item.name })}
      onClick={(event) => {
        event.stopPropagation();
        onAction(item, groupedResourceActions[0]!);
      }}
    >
      {item.versions.length} {i18n.t('resourcePanel.versionsSuffix', { ns: 'editorUi' })}
    </button>
  );
}

function ResourceFileGroupPropertiesDialog({
  group,
  trail,
  error,
  onCopyPath,
  onClose,
  onPreview,
  onAction,
}: {
  group: ResourceItem;
  trail: ResourceFolderTrailItem[];
  error: string;
  onCopyPath: (path: string) => void;
  onClose: () => void;
  onPreview: (item: ResourceItem) => void;
  onAction: (item: ResourceItem, action: ResourceAction) => void;
}) {
  useCurrentLocale();
  const fullPath = buildResourcePath(group.name, trail);
  return (
    <div
      className="absolute inset-0 z-[80] flex items-center justify-center bg-black/10"
      role="presentation"
      onClick={(event) => {
        event.stopPropagation();
        onClose();
      }}
    >
      <div
        className="w-[720px] max-w-[calc(100%_-_24px)] rounded border border-border-ide bg-bg-panel p-3 text-[12px] shadow-xl"
        role="dialog"
        aria-modal="true"
        aria-label={i18n.t('resourcePanel.namedProperties', { ns: 'editorUi', value: group.name })}
        onClick={(event) => event.stopPropagation()}
      >
        <div className="mb-3 flex items-center justify-between gap-3">
          <div className="truncate font-semibold">
            {group.name} {i18n.t('resourcePanel.propertiesSuffix', { ns: 'editorUi' })}
          </div>
          <button
            className="shrink-0 rounded px-2 py-1 text-text-secondary hover:bg-text-primary/5"
            onClick={onClose}
          >
            {i18n.t('resourcePanel.close', { ns: 'editorUi' })}
          </button>
        </div>
        <div className="mb-3 flex items-start gap-2 text-text-secondary">
          <span className="shrink-0">
            {i18n.t('resourcePanel.fullPathPrefix', { ns: 'editorUi' })}
          </span>
          <span className="min-w-0 flex-1 break-all">{fullPath}</span>
          <button
            className="shrink-0 rounded px-1 text-primary hover:bg-primary/10"
            onClick={() => onCopyPath(fullPath)}
          >
            {i18n.t('resourcePanel.copyPath', { ns: 'editorUi' })}
          </button>
        </div>
        {error ? (
          <div role="alert" className="mb-2 text-red-500">
            {error}
          </div>
        ) : null}
        <div className="max-h-[320px] space-y-2 overflow-auto">
          {group.versions?.map((version) => (
            <div
              key={version.id}
              className="rounded border border-border-ide p-2"
              role="group"
              aria-label={i18n.t('resourcePanel.version', { ns: 'editorUi', value: version.id })}
            >
              <div className="flex flex-wrap gap-x-4 gap-y-1 text-text-secondary">
                <span>
                  {i18n.t('resourcePanel.uploadedPrefix', { ns: 'editorUi' })}
                  {formatCreationTime(version.createTime)}
                </span>
                <span>
                  {i18n.t('resourcePanel.modifiedPrefix', { ns: 'editorUi' })}
                  {version.lastUpdateTime === null
                    ? '—'
                    : formatCreationTime(version.lastUpdateTime)}
                </span>
                <span>
                  {i18n.t('resourcePanel.sizePrefix', { ns: 'editorUi' })}
                  {version.size}
                </span>
                <span>
                  {i18n.t('resourcePanel.creatorPrefix', { ns: 'editorUi' })}
                  {version.creator || '-'}
                </span>
              </div>
              <div className="mt-1 break-all text-text-secondary">
                {i18n.t('resourcePanel.fileIdPrefix', { ns: 'editorUi' })}
                {version.id}
              </div>
              <div className="mt-2 flex flex-wrap gap-2">
                <button
                  className="rounded border border-border-ide px-2 py-1 text-text-primary hover:bg-text-primary/5"
                  onClick={() => onPreview(version)}
                >
                  {i18n.t('resourcePanel.preview', { ns: 'editorUi' })}
                </button>
                {resourceActions
                  .filter((action) => !action.visible || action.visible(version))
                  .map((action) => (
                    <button
                      key={action.id}
                      className={`rounded border border-border-ide px-2 py-1 hover:bg-text-primary/5 ${action.tone === 'danger' ? 'text-red-500' : 'text-text-primary'}`}
                      onClick={() => onAction(version, action)}
                    >
                      {action.label}
                    </button>
                  ))}
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

function ResourceContextMenu({
  item,
  open,
  onOpenChange,
  onAction,
  children,
}: {
  item: ResourceItem;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onAction: (item: ResourceItem, action: ResourceAction) => void;
  children: React.ReactElement;
}) {
  return (
    <Dropdown
      trigger={['contextMenu']}
      open={open}
      onOpenChange={onOpenChange}
      autoAdjustOverflow
      getPopupContainer={() => document.body}
      overlayStyle={{
        maxHeight: 'calc(100vh - 16px)',
        maxWidth: 'calc(100vw - 16px)',
        overflowY: 'auto',
        borderRadius: 8,
        boxShadow: '0 8px 24px rgba(0, 0, 0, 0.2), 0 2px 6px rgba(0, 0, 0, 0.12)',
      }}
      menu={{
        items: (item.versions && item.versions.length > 1
          ? groupedResourceActions
          : resourceActions
        )
          .filter((action) => !action.visible || action.visible(item))
          .map((action) => {
            const Icon = action.icon;
            return {
              key: action.id,
              label: <span>{action.label}</span>,
              icon: <Icon size={14} />,
              danger: action.tone === 'danger',
              onClick: ({ domEvent }) => {
                domEvent.stopPropagation();
                onOpenChange(false);
                onAction(item, action);
              },
            };
          }),
      }}
    >
      {children}
    </Dropdown>
  );
}

function ResourceBasicProperties({
  item,
  info,
  trail,
  loading,
  onCopyPath,
}: {
  item: ResourceItem;
  info: ResourceMetadata | null;
  trail: ResourceFolderTrailItem[];
  loading: boolean;
  onCopyPath: (path: string) => void;
}) {
  useCurrentLocale();
  const fullPath = buildResourcePath(item.name, trail);
  const createTime =
    typeof info?.createTime === 'string' || typeof info?.createTime === 'number'
      ? info.createTime
      : item.createTime;
  const lastUpdateTime =
    typeof info?.lastUpdateTime === 'string' || typeof info?.lastUpdateTime === 'number'
      ? info.lastUpdateTime
      : item.lastUpdateTime;
  const rows = [
    [
      item.kind === 'folder'
        ? i18n.t('resourcePanel.folderId', { ns: 'editorUi' })
        : i18n.t('resourcePanel.fileId', { ns: 'editorUi' }),
      item.id,
    ],
    [
      item.kind === 'folder' ? i18n.t('resourcePanel.created', { ns: 'editorUi' }) : '上传时间',
      formatCreationTime(createTime),
    ],
    ['修改时间', lastUpdateTime === null ? '—' : formatCreationTime(lastUpdateTime)],
    ['创建人', recordText(info, 'creator') || item.creator || '—'],
    ...(item.kind === 'folder'
      ? []
      : [
          [
            i18n.t('resourcePanel.size', { ns: 'editorUi' }),
            typeof info?.fileSize === 'number' ? formatFileSize(info.fileSize) : item.size,
          ],
        ]),
  ];
  return (
    <div className="mb-4 rounded border border-border-ide bg-bg-canvas/40 p-2">
      <dl className="grid grid-cols-[80px_minmax(0,1fr)] gap-x-2 gap-y-1.5">
        <dt className="text-text-secondary">
          {i18n.t('resourcePanel.fullPath', { ns: 'editorUi' })}
        </dt>
        <dd className="flex items-start gap-2">
          <span className="min-w-0 flex-1 break-all">{fullPath}</span>
          <button
            className="shrink-0 rounded px-1 text-primary hover:bg-primary/10"
            onClick={() => onCopyPath(fullPath)}
          >
            {i18n.t('resourcePanel.copyPath', { ns: 'editorUi' })}
          </button>
        </dd>
        {rows.map(([label, value]) => (
          <React.Fragment key={label}>
            <dt className="text-text-secondary">{label}</dt>
            <dd className="break-all">{value}</dd>
          </React.Fragment>
        ))}
      </dl>
      {loading ? (
        <div className="mt-2 text-text-secondary" role="status">
          {i18n.t('resourcePanel.propertiesLoading', { ns: 'editorUi' })}
        </div>
      ) : null}
    </div>
  );
}

function ResourceOperationDialog({
  state,
  folderNameDraft,
  fileNameDraft,
  folderReadPowerDraft,
  folderWritePowerDraft,
  appName,
  currentFolderTrail,
  busy,
  error,
  propertyInfo,
  propertyLoading,
  onCopyPath,
  moveFolders,
  moveFolderTrail,
  moveLoading,
  moveConfirmDisabled,
  onMoveRoot,
  onMoveFolder,
  onMoveTrail,
  onFolderNameDraftChange,
  onFileNameDraftChange,
  onFolderReadPowerDraftChange,
  onFolderWritePowerDraftChange,
  onCancel,
  onConfirmCreateFolder,
  onSaveProperties,
  onConfirmDelete,
  onConfirmMove,
}: {
  state: Exclude<ResourceDialogState, null>;
  folderNameDraft: string;
  fileNameDraft: string;
  folderReadPowerDraft: string;
  folderWritePowerDraft: string;
  appName: string;
  currentFolderTrail: ResourceFolderTrailItem[];
  busy: boolean;
  error: string;
  propertyInfo: ResourceMetadata | null;
  propertyLoading: boolean;
  onCopyPath: (path: string) => void;
  moveFolders: ResourceItem[];
  moveFolderTrail: ResourceFolderTrailItem[];
  moveLoading: boolean;
  moveConfirmDisabled: boolean;
  onMoveRoot: () => void;
  onMoveFolder: (folder: ResourceItem) => void;
  onMoveTrail: (index: number) => void;
  onFolderNameDraftChange: (value: string) => void;
  onFileNameDraftChange: (value: string) => void;
  onFolderReadPowerDraftChange: (value: string) => void;
  onFolderWritePowerDraftChange: (value: string) => void;
  onCancel: () => void;
  onConfirmCreateFolder: () => void;
  onSaveProperties: () => void;
  onConfirmDelete: () => void;
  onConfirmMove: () => void;
}) {
  useCurrentLocale();
  const isCreateFolder = state.type === 'create-folder';
  const isProperties = state.type === 'properties';
  const isDelete = state.type === 'delete';
  const isMove = state.type === 'move';
  const isFolderProperties = isProperties && state.item.kind === 'folder';
  const isFolderForm = isCreateFolder || isFolderProperties;
  const title = isCreateFolder
    ? i18n.t('resourcePanel.newFolder', { ns: 'editorUi' })
    : isProperties
      ? isFolderProperties
        ? i18n.t('resourcePanel.folderProperties', { ns: 'editorUi' })
        : i18n.t('resourcePanel.fileProperties', { ns: 'editorUi' })
      : isMove
        ? i18n.t('resourcePanel.moveFile', { ns: 'editorUi' })
        : i18n.t('resourcePanel.deleteResource', { ns: 'editorUi' });
  const confirmText = busy
    ? i18n.t('resourcePanel.busy', { ns: 'editorUi' })
    : isDelete
      ? i18n.t('resourcePanel.delete', { ns: 'editorUi' })
      : isMove
        ? i18n.t('resourcePanel.move', { ns: 'editorUi' })
        : isProperties
          ? i18n.t('resourcePanel.save', { ns: 'editorUi' })
          : i18n.t('resourcePanel.confirm', { ns: 'editorUi' });
  const confirmDisabled =
    propertyLoading ||
    (isCreateFolder
      ? folderNameDraft.trim().length === 0
      : isProperties
        ? isFolderProperties
          ? folderNameDraft.trim().length === 0
          : fileNameDraft.trim().length === 0
        : isMove
          ? moveLoading || moveConfirmDisabled
          : false);
  const confirmClass = isDelete
    ? 'bg-red-500 text-white hover:bg-red-600 disabled:bg-red-500/45'
    : 'bg-primary text-white hover:bg-primary/90 disabled:bg-primary/45';

  const handleConfirm = () => {
    if (isCreateFolder) {
      onConfirmCreateFolder();
      return;
    }
    if (isProperties) {
      onSaveProperties();
      return;
    }
    if (isMove) {
      onConfirmMove();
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
        className={`rounded border border-border-ide bg-bg-panel p-3 text-[12px] text-text-primary shadow-xl ${
          isFolderForm || isMove || isProperties ? 'w-[520px]' : 'w-[320px]'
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
            disabled={busy}
          >
            {i18n.t('resourcePanel.close', { ns: 'editorUi' })}
          </button>
        </div>

        {state.type === 'properties' ? (
          <ResourceBasicProperties
            item={state.item}
            info={propertyInfo}
            trail={currentFolderTrail}
            loading={propertyLoading}
            onCopyPath={onCopyPath}
          />
        ) : null}

        {isProperties && !isFolderProperties ? (
          <label className="block">
            <span className="mb-1 block text-text-secondary">
              {i18n.t('resourcePanel.fileName', { ns: 'editorUi' })}
            </span>
            <input
              className="h-8 w-full rounded border border-border-ide bg-bg-panel px-2 text-[12px] outline-none focus:border-primary"
              value={fileNameDraft}
              disabled={busy || propertyLoading}
              aria-label={i18n.t('resourcePanel.fileName', { ns: 'editorUi' })}
              onChange={(event) => onFileNameDraftChange(event.target.value)}
              autoFocus
            />
          </label>
        ) : null}

        {isProperties || isMove ? (
          <p className="my-2 text-[11px] leading-5 text-amber-600">
            {i18n.t('resourcePanel.pathReferenceWarning', { ns: 'editorUi' })}
          </p>
        ) : null}

        {isFolderForm ? (
          <div className="space-y-4">
            <div className="grid grid-cols-[84px_minmax(0,1fr)] items-center gap-x-2 gap-y-4">
              <div className="text-right text-text-secondary">
                {i18n.t('resourcePanel.appNamePrefix', { ns: 'editorUi' })}
              </div>
              <div>{appName || '-'}</div>

              {isCreateFolder ? (
                <>
                  <div className="text-right text-text-secondary">
                    {i18n.t('resourcePanel.currentPathPrefix', { ns: 'editorUi' })}
                  </div>
                  <div>{currentPath || '-'}</div>
                </>
              ) : null}

              <div className="text-right text-text-secondary">
                <span className="mr-1 text-red-500">*</span>
                {i18n.t('resourcePanel.namePrefix', { ns: 'editorUi' })}
              </div>
              <input
                className="h-8 w-full rounded border border-border-ide bg-bg-panel px-2 text-[12px] outline-none focus:border-primary"
                value={folderNameDraft}
                disabled={busy}
                aria-label={i18n.t('resourcePanel.folderName', { ns: 'editorUi' })}
                onChange={(event) => onFolderNameDraftChange(event.target.value)}
                autoFocus
              />

              <div className="text-right text-text-secondary">
                <span className="mr-1 text-red-500">*</span>
                {i18n.t('resourcePanel.readPermissionPrefix', { ns: 'editorUi' })}
              </div>
              <select
                className="h-8 w-full rounded border border-border-ide bg-bg-panel px-2 text-[12px] outline-none focus:border-primary"
                value={folderReadPowerDraft}
                disabled={busy}
                aria-label={i18n.t('resourcePanel.readPermission', { ns: 'editorUi' })}
                onChange={(event) => onFolderReadPowerDraftChange(event.target.value)}
              >
                {folderReadPowerOptions.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>

              <div className="text-right text-text-secondary">
                <span className="mr-1 text-red-500">*</span>
                {i18n.t('resourcePanel.writePermissionPrefix', { ns: 'editorUi' })}
              </div>
              <select
                className="h-8 w-full rounded border border-border-ide bg-bg-panel px-2 text-[12px] outline-none focus:border-primary"
                value={folderWritePowerDraft}
                disabled={busy}
                aria-label={i18n.t('resourcePanel.writePermission', { ns: 'editorUi' })}
                onChange={(event) => onFolderWritePowerDraftChange(event.target.value)}
              >
                {folderWritePowerOptions.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
            </div>
            <div className="text-[11px] leading-5 text-text-secondary">
              {i18n.t('resourcePanel.permissionHint', { ns: 'editorUi' })}
            </div>
          </div>
        ) : null}

        {isDelete ? (
          <div className="leading-5 text-text-secondary">
            {i18n.t('resourcePanel.deleteStart', { ns: 'editorUi' })}
            <span className="text-text-primary">
              {state.type === 'delete' ? state.item.name : ''}
            </span>
            {i18n.t('resourcePanel.deleteEnd', { ns: 'editorUi' })}
            {state.type === 'delete' && state.item.kind === 'folder'
              ? i18n.t('resourcePanel.deleteChildren', { ns: 'editorUi' })
              : ''}
            {state.type === 'delete' && state.isVersion ? (
              <div className="mt-2 break-all">
                {i18n.t('resourcePanel.creationTime', {
                  ns: 'editorUi',
                  time: formatCreationTime(state.item.createTime),
                })}
                <br />
                {i18n.t('resourcePanel.fileIdPrefix', { ns: 'editorUi' })}
                {state.item.id}
                <br />
                {i18n.t('resourcePanel.deleteVersion', { ns: 'editorUi' })}
              </div>
            ) : null}
          </div>
        ) : null}

        {isMove ? (
          <div className="space-y-2">
            <div className="text-text-secondary">
              {i18n.t('resourcePanel.moveStart', { ns: 'editorUi' })}
              {state.type === 'move' ? state.item.name : ''}
              {i18n.t('resourcePanel.moveEnd', { ns: 'editorUi' })}
            </div>
            <div className="flex flex-wrap items-center gap-1">
              <button
                className="rounded px-1 py-0.5 text-primary hover:bg-primary/10"
                onClick={onMoveRoot}
                disabled={busy || moveLoading}
              >
                {i18n.t('resourcePanel.root', { ns: 'editorUi' })}
              </button>
              {moveFolderTrail.map((folder, index) => (
                <React.Fragment key={folder.id}>
                  <ChevronRight size={14} className="text-text-secondary" />
                  <button
                    className="rounded px-1 py-0.5 text-primary hover:bg-primary/10"
                    onClick={() => onMoveTrail(index)}
                    disabled={busy || moveLoading}
                  >
                    {folder.name}
                  </button>
                </React.Fragment>
              ))}
            </div>
            <div className="text-text-secondary">
              {i18n.t('resourcePanel.destinationPrefix', { ns: 'editorUi' })}
              {moveFolderTrail.map((folder) => folder.name).join('/')}
            </div>
            <div
              className="h-[160px] overflow-auto rounded border border-border-ide p-1"
              aria-label={i18n.t('resourcePanel.destinationList', { ns: 'editorUi' })}
            >
              {moveLoading ? (
                <div className="p-2 text-text-secondary">
                  {i18n.t('resourcePanel.destinationLoading', { ns: 'editorUi' })}
                </div>
              ) : moveFolders.length === 0 ? (
                <div className="p-2 text-text-secondary">
                  {i18n.t('resourcePanel.noSubfolders', { ns: 'editorUi' })}
                </div>
              ) : (
                moveFolders.map((folder) => (
                  <button
                    key={folder.uiKey}
                    className="flex w-full items-center gap-2 rounded px-2 py-1.5 text-left hover:bg-primary/10"
                    onClick={() => onMoveFolder(folder)}
                    disabled={busy}
                  >
                    <Folder size={16} className="text-[#f5b42e]" />
                    {folder.name}
                    <ChevronRight size={14} className="ml-auto text-text-secondary" />
                  </button>
                ))
              )}
            </div>
          </div>
        ) : null}

        {error ? (
          <div role="alert" className="mt-3 text-red-500">
            {error}
          </div>
        ) : null}

        <div className="mt-4 flex justify-end gap-2">
          <button
            className="h-8 rounded border border-border-ide bg-bg-panel px-3 text-[12px] text-text-primary hover:bg-text-primary/5"
            onClick={onCancel}
            disabled={busy}
          >
            {i18n.t('resourcePanel.cancel', { ns: 'editorUi' })}
          </button>
          <button
            className={`h-8 rounded px-3 text-[12px] font-medium ${confirmClass}`}
            disabled={busy || confirmDisabled}
            onClick={handleConfirm}
          >
            {confirmText}
          </button>
        </div>
      </div>
    </div>
  );
}

function ResourceIcon({ item, compact = false }: { item: ResourceItem; compact?: boolean }) {
  if (item.kind === 'image' && item.previewUrl) {
    return (
      <div
        className={`overflow-hidden rounded border border-border-ide bg-white ${
          compact ? 'h-7 w-7' : 'h-9 w-9'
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
        className={`flex shrink-0 items-center justify-center text-[#f5b42e] ${
          compact ? 'h-6 w-6' : 'h-11 w-11'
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
      className={`relative flex shrink-0 items-center justify-center rounded border bg-bg-panel ${style.color} ${
        compact ? 'h-7 w-7' : 'h-9 w-9'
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
  icon: LucideIcon;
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
  if (!Array.isArray(value))
    throw new Error(i18n.t('resourcePanel.invalidDirectory', { ns: 'editorUi' }));
  return value.filter(isPlainRecord);
}

function recordText(record: ResourceMetadata | null, key: string): string {
  const value = record?.[key];
  return typeof value === 'string' || typeof value === 'number' ? String(value) : '';
}

function formatCreationTime(value: string | number | null): string {
  if (typeof value === 'number')
    return new Date(value).toLocaleString(i18n.language, { hour12: false });
  return value || '-';
}

function creationTimestamp(value: string | number | null): number {
  if (typeof value === 'number') return Number.isFinite(value) ? value : 0;
  if (!value) return 0;
  const timestamp = Date.parse(value);
  return Number.isFinite(timestamp) ? timestamp : 0;
}

function groupResourceItems(items: ResourceItem[]): ResourceItem[] {
  const groups = new Map<string, ResourceItem[]>();
  for (const item of items) {
    if (item.kind === 'folder') continue;
    const key = JSON.stringify([item.parentFolderId, item.name]);
    const versions = groups.get(key) ?? [];
    if (!versions.some((version) => version.id === item.id)) versions.push(item);
    groups.set(key, versions);
  }
  for (const versions of groups.values())
    versions.sort((left, right) => {
      const timeDifference =
        creationTimestamp(right.createTime) - creationTimestamp(left.createTime);
      return timeDifference || (left.id < right.id ? -1 : left.id > right.id ? 1 : 0);
    });
  const emitted = new Set<string>();
  const grouped: ResourceItem[] = [];
  for (const item of items) {
    if (item.kind === 'folder') {
      grouped.push(item);
      continue;
    }
    const key = JSON.stringify([item.parentFolderId, item.name]);
    if (emitted.has(key)) continue;
    emitted.add(key);
    const versions = groups.get(key)!;
    const latest = versions[0]!;
    grouped.push(
      versions.length > 1 ? { ...latest, uiKey: `file-group:${key}`, versions } : latest,
    );
  }
  return grouped;
}

function saveResourceDownload(url: string, fileName: string) {
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  link.remove();
  if (url.startsWith('blob:')) setTimeout(() => URL.revokeObjectURL?.(url), 60_000);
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

function normalizeHostResource(item: Record<string, unknown>): ResourceItem {
  const fileId = typeof item.fileId === 'string' ? item.fileId : '';
  const folderId = typeof item.folderId === 'string' ? item.folderId : '';
  const isFolder = !fileId && typeof item.folderName === 'string';
  const id = isFolder ? folderId : fileId;
  if (!id) throw new Error(i18n.t('resourcePanel.missingId', { ns: 'editorUi' }));
  const name = String(isFolder ? item.folderName : item.fileName);
  const createTime =
    typeof item.createTime === 'string' || typeof item.createTime === 'number'
      ? item.createTime
      : null;
  const kind = isFolder ? 'folder' : getResourceKindFromFileName(name);
  return {
    id,
    uiKey: `${isFolder ? 'folder' : 'file'}:${id}`,
    name,
    kind,
    typeLabel: getTypeLabelForKind(kind),
    size: isFolder ? '-' : formatFileSize(Number(item.fileSize ?? 0)),
    createTime,
    creator: typeof item.creator === 'string' ? item.creator : '',
    lastUpdateTime:
      typeof item.lastUpdateTime === 'string' || typeof item.lastUpdateTime === 'number'
        ? item.lastUpdateTime
        : null,
    parentFolderId: isFolder ? recordText(item, 'parentFolder') : folderId,
    ...(typeof item.previewUrl === 'string' ? { previewUrl: item.previewUrl } : {}),
    ...(typeof item.downloadUrl === 'string' ? { downloadUrl: item.downloadUrl } : {}),
    ...(typeof item.readPower === 'string' ? { readPower: item.readPower } : {}),
    ...(typeof item.writePower === 'string' ? { writePower: item.writePower } : {}),
  };
}

function getTypeLabelForKind(kind: ResourceKind): string {
  switch (kind) {
    case 'folder':
      return i18n.t('resourcePanel.kinds.folder', { ns: 'editorUi' });
    case 'pdf':
      return i18n.t('resourcePanel.kinds.pdf', { ns: 'editorUi' });
    case 'csv':
      return i18n.t('resourcePanel.kinds.csv', { ns: 'editorUi' });
    case 'image':
      return i18n.t('resourcePanel.kinds.image', { ns: 'editorUi' });
    case 'json':
      return i18n.t('resourcePanel.kinds.json', { ns: 'editorUi' });
    case 'md':
      return i18n.t('resourcePanel.kinds.md', { ns: 'editorUi' });
    case 'xlsx':
      return i18n.t('resourcePanel.kinds.xlsx', { ns: 'editorUi' });
    case 'drawio':
      return i18n.t('resourcePanel.kinds.drawio', { ns: 'editorUi' });
    case 'ts':
      return i18n.t('resourcePanel.kinds.ts', { ns: 'editorUi' });
    case 'docx':
      return i18n.t('resourcePanel.kinds.docx', { ns: 'editorUi' });
    case 'log':
      return i18n.t('resourcePanel.kinds.log', { ns: 'editorUi' });
    case 'zip':
      return i18n.t('resourcePanel.kinds.zip', { ns: 'editorUi' });
    case 'py':
      return i18n.t('resourcePanel.kinds.py', { ns: 'editorUi' });
    case 'sql':
      return i18n.t('resourcePanel.kinds.sql', { ns: 'editorUi' });
    case 'pbix':
      return i18n.t('resourcePanel.kinds.pbix', { ns: 'editorUi' });
    case 'sketch':
      return i18n.t('resourcePanel.kinds.sketch', { ns: 'editorUi' });
    case 'txt':
    default:
      return i18n.t('resourcePanel.kinds.txt', { ns: 'editorUi' });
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

function buildFolderDialogPath(appName: string, trail: ResourceFolderTrailItem[]): string {
  const path = trail
    .map((item) => item.name)
    .filter(Boolean)
    .join(' / ');
  if (appName && path) {
    return `${appName} / ${path}`;
  }
  return appName || (path ? `/${path}` : '/');
}

function buildResourcePath(name: string, trail: ResourceFolderTrailItem[]): string {
  return `/${[...trail.map((folder) => folder.name), name].join('/')}`;
}

function ViewToggleButton({
  active,
  icon: Icon,
  label,
  onClick,
}: {
  active: boolean;
  icon: LucideIcon;
  label: string;
  onClick: () => void;
}) {
  return (
    <button
      aria-label={label}
      title={label}
      onClick={onClick}
      className={`inline-flex h-full w-[30px] items-center justify-center transition-colors ${
        active ? 'bg-primary text-white' : 'bg-bg-panel text-text-secondary hover:text-text-primary'
      }`}
    >
      <Icon size={14} />
    </button>
  );
}
