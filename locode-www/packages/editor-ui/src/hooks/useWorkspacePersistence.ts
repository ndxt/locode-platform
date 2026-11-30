import { useEffect, useRef, useState } from 'react';
import type {
  DocumentSessionManager,
  FSNodeMetadata,
  TabManagerSnapshot,
  VirtualFileSystemAdapter,
} from '@shenbi/editor-core';
import { isFileTabUnavailable, isPageSchemaDocType, type FileContent } from '@shenbi/editor-core';
import type { PageSchema } from '@shenbi/schema';

export interface WorkspacePersistenceService {
  getJSON: <T>(namespace: string, key: string) => Promise<T | null | undefined>;
  setJSON: <T>(namespace: string, key: string, value: T) => Promise<void>;
}

export interface PersistedWorkspaceShellSession {
  tabs: TabManagerSnapshot;
  ownerKey?: string;
  /** Dirty tab contents for crash recovery. Keyed by fileId. */
  dirtyContents?: Record<string, FileContent> | undefined;
  /** Descriptors awaiting a fresh open; no placeholder content is persisted. */
  pendingFileIds?: string[] | undefined;
  expandedIds: string[];
  focusedId?: string | undefined;
}

export interface WorkspacePersistenceKeys {
  namespace: string;
  activeScenarioKey: string;
  renderModeKey: string;
  shellSessionKey: string | undefined;
}

export interface UseWorkspacePersistenceOptions<
  TScenario extends string,
  TRenderMode extends string,
> {
  appMode: 'shell' | 'scenarios';
  activeProjectId: string;
  activeScenario: TScenario;
  setActiveScenario: (scenario: TScenario) => void;
  renderMode: TRenderMode;
  setRenderMode: (mode: TRenderMode) => void;
  fileEditor: {
    commands: {
      execute: (commandId: string, payload?: unknown) => Promise<unknown>;
    };
  };
  fileExplorerExpandedIds: string[];
  fileExplorerFocusedId?: string | undefined;
  setFileExplorerExpandedIds: (value: string[]) => void;
  setFileExplorerFocusedId: (value: string | undefined) => void;
  scenarioValues: readonly TScenario[];
  renderModeValues: readonly TRenderMode[];
  tabManager: {
    restoreSnapshot: (snapshot: TabManagerSnapshot) => void;
  };
  tabSnapshot: TabManagerSnapshot;
  vfs: Pick<VirtualFileSystemAdapter, 'listTree' | 'readFile'>;
  vfsInitialized: boolean;
  vfsInitializationFailed: boolean;
  workspacePersistence: WorkspacePersistenceService;
  persistenceKeys: WorkspacePersistenceKeys;
  createEmptySchema: () => PageSchema;
  sessions: Pick<DocumentSessionManager, 'ensureSession' | 'getSession'>;
  /** The authenticated host must still own the snapshot when an async read or delayed write completes. */
  isShellSessionCurrent?: (() => boolean) | undefined;
  /** Filters persisted tabs during shell-session hydration without restricting runtime tab opens. */
  shouldRestoreShellTab?: ((tab: TabManagerSnapshot['tabs'][number]) => boolean) | undefined;
  /** Reopen pending descriptors through the host's resource resolver without taking focus. */
  openPendingFile?: ((node: FSNodeMetadata) => Promise<unknown>) | undefined;
}

export function useWorkspacePersistence<TScenario extends string, TRenderMode extends string>({
  appMode,
  activeProjectId,
  activeScenario,
  setActiveScenario,
  renderMode,
  setRenderMode,
  fileEditor,
  fileExplorerExpandedIds,
  fileExplorerFocusedId,
  setFileExplorerExpandedIds,
  setFileExplorerFocusedId,
  scenarioValues,
  renderModeValues,
  tabManager,
  tabSnapshot,
  vfs,
  vfsInitialized,
  vfsInitializationFailed,
  workspacePersistence,
  persistenceKeys,
  createEmptySchema,
  sessions,
  isShellSessionCurrent,
  shouldRestoreShellTab,
  openPendingFile,
}: UseWorkspacePersistenceOptions<TScenario, TRenderMode>) {
  const [scenarioPersistenceHydrated, setScenarioPersistenceHydrated] = useState(false);
  const [renderModeHydrated, setRenderModeHydrated] = useState(false);
  const [shellSessionHydrated, setShellSessionHydrated] = useState(false);
  const { shellSessionKey } = persistenceKeys;
  const setFileExplorerExpandedIdsRef = useRef(setFileExplorerExpandedIds);
  const setFileExplorerFocusedIdRef = useRef(setFileExplorerFocusedId);
  const shouldRestoreShellTabRef = useRef(shouldRestoreShellTab);
  const openPendingFileRef = useRef(openPendingFile);
  openPendingFileRef.current = openPendingFile;
  setFileExplorerExpandedIdsRef.current = setFileExplorerExpandedIds;
  setFileExplorerFocusedIdRef.current = setFileExplorerFocusedId;
  shouldRestoreShellTabRef.current = shouldRestoreShellTab;

  useEffect(() => {
    let cancelled = false;

    void workspacePersistence
      .getJSON<TScenario>(persistenceKeys.namespace, persistenceKeys.activeScenarioKey)
      .then((storedScenario) => {
        if (cancelled || !storedScenario || !scenarioValues.includes(storedScenario)) {
          return;
        }
        setActiveScenario(storedScenario);
      })
      .catch(() => undefined)
      .finally(() => {
        if (!cancelled) {
          setScenarioPersistenceHydrated(true);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [
    persistenceKeys.activeScenarioKey,
    persistenceKeys.namespace,
    scenarioValues,
    setActiveScenario,
    workspacePersistence,
  ]);

  useEffect(() => {
    if (!scenarioPersistenceHydrated) {
      return;
    }

    void workspacePersistence
      .setJSON(persistenceKeys.namespace, persistenceKeys.activeScenarioKey, activeScenario)
      .catch(() => undefined);
  }, [
    activeScenario,
    persistenceKeys.activeScenarioKey,
    persistenceKeys.namespace,
    scenarioPersistenceHydrated,
    workspacePersistence,
  ]);

  useEffect(() => {
    let cancelled = false;
    void workspacePersistence
      .getJSON<TRenderMode>(persistenceKeys.namespace, persistenceKeys.renderModeKey)
      .then((storedMode) => {
        if (cancelled || !storedMode || !renderModeValues.includes(storedMode)) {
          return;
        }
        setRenderMode(storedMode);
      })
      .catch(() => undefined)
      .finally(() => {
        if (!cancelled) {
          setRenderModeHydrated(true);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [
    persistenceKeys.namespace,
    persistenceKeys.renderModeKey,
    renderModeValues,
    setRenderMode,
    workspacePersistence,
  ]);

  useEffect(() => {
    if (!renderModeHydrated) {
      return;
    }
    void workspacePersistence
      .setJSON(persistenceKeys.namespace, persistenceKeys.renderModeKey, renderMode)
      .catch(() => undefined);
  }, [
    persistenceKeys.namespace,
    persistenceKeys.renderModeKey,
    renderMode,
    renderModeHydrated,
    workspacePersistence,
  ]);

  const shellSessionHydratedRef = useRef(false);

  useEffect(() => {
    let cancelled = false;
    let didFinishHydration = false;
    const isCurrent = () => !cancelled && (!isShellSessionCurrent || isShellSessionCurrent());

    if (
      appMode !== 'shell' ||
      !shellSessionKey ||
      !isCurrent() ||
      shellSessionHydrated ||
      shellSessionHydratedRef.current
    ) {
      return () => {
        cancelled = true;
      };
    }

    if (!vfsInitialized && !vfsInitializationFailed) {
      return () => {
        cancelled = true;
      };
    }

    // Mark as hydrating immediately (synchronous) to prevent re-entry while the
    // async restore is in flight. The cleanup resets this guard when React
    // StrictMode tears down the first effect pass before the real mount pass.
    shellSessionHydratedRef.current = true;
    const shouldRestoreTab = shouldRestoreShellTabRef.current;

    if (typeof indexedDB === 'undefined' || vfsInitializationFailed) {
      didFinishHydration = true;
      setShellSessionHydrated(true);
      return () => {
        cancelled = true;
      };
    }

    void workspacePersistence
      .getJSON<PersistedWorkspaceShellSession>(persistenceKeys.namespace, shellSessionKey)
      .then(async (storedSession) => {
        if (
          !isCurrent() ||
          !storedSession ||
          (isShellSessionCurrent && storedSession.ownerKey !== shellSessionKey)
        ) {
          return;
        }

        const nodes = await vfs.listTree(activeProjectId);
        if (!isCurrent()) {
          return;
        }

        const nodeMap = new Map(nodes.map((node) => [node.id, node]));
        const restoredTabs: TabManagerSnapshot['tabs'] = [];
        const pendingFileIds = new Set(storedSession.pendingFileIds ?? []);
        const pendingNodes: FSNodeMetadata[] = [];

        for (const persistedTab of storedSession.tabs.tabs) {
          if (shouldRestoreTab?.(persistedTab) === false) {
            continue;
          }

          if (persistedTab.kind === 'workbench') {
            restoredTabs.push({
              ...persistedTab,
              isDirty: false,
              isGenerating: false,
              readOnlyReason: undefined,
              generationUpdatedAt: undefined,
            });
            continue;
          }

          const liveNode = nodeMap.get(persistedTab.fileId);
          if (!liveNode || liveNode.type !== 'file') {
            continue;
          }
          const docType = liveNode.docType ?? persistedTab.docType;

          if (pendingFileIds.has(persistedTab.fileId) || isFileTabUnavailable(persistedTab)) {
            restoredTabs.push({
              ...persistedTab,
              kind: 'file',
              fileName: liveNode.name,
              filePath: liveNode.path,
              docType,
              isDirty: false,
              isGenerating: false,
              loadState: 'loading',
              loadError: undefined,
              readOnlyReason: undefined,
              generationUpdatedAt: undefined,
            });
            pendingNodes.push(liveNode);
            continue;
          }

          const dirtyContents = storedSession.dirtyContents;
          const hasDirtyContent =
            persistedTab.isDirty &&
            dirtyContents !== undefined &&
            Object.hasOwn(dirtyContents, persistedTab.fileId);
          let schema: FileContent;
          if (hasDirtyContent) {
            schema = dirtyContents[persistedTab.fileId]!;
          } else {
            try {
              schema = (await vfs.readFile(activeProjectId, persistedTab.fileId)) as FileContent;
            } catch {
              continue;
            }
          }

          // Seed DocumentSessionManager with the loaded content
          if (!isCurrent()) return;
          sessions.ensureSession({
            fileId: persistedTab.fileId,
            docType,
            content: schema,
            dirty: hasDirtyContent,
          });

          restoredTabs.push({
            ...persistedTab,
            kind: 'file',
            fileName: liveNode.name,
            filePath: liveNode.path,
            docType,
            isDirty: hasDirtyContent,
            isGenerating: false,
            loadState: 'ready',
            loadError: undefined,
            readOnlyReason: undefined,
            generationUpdatedAt: undefined,
          });
        }

        const activeTabId =
          storedSession.tabs.activeTabId &&
          restoredTabs.some((tab) => tab.fileId === storedSession.tabs.activeTabId)
            ? storedSession.tabs.activeTabId
            : restoredTabs[0]?.fileId;

        if (!isCurrent()) return;
        tabManager.restoreSnapshot({
          tabs: restoredTabs,
          activeTabId,
        });

        const directoryIds = new Set(
          nodes.filter((node) => node.type === 'directory').map((node) => node.id),
        );
        setFileExplorerExpandedIdsRef.current(
          (storedSession.expandedIds ?? []).filter((id) => directoryIds.has(id)),
        );
        setFileExplorerFocusedIdRef.current(
          storedSession.focusedId && nodeMap.has(storedSession.focusedId)
            ? storedSession.focusedId
            : undefined,
        );

        const activeTab = activeTabId
          ? restoredTabs.find((tab) => tab.fileId === activeTabId)
          : undefined;

        const activeSession =
          activeTab && activeTab.kind === 'file'
            ? sessions.getSession(activeTab.fileId)
            : undefined;

        await fileEditor.commands.execute('editor.restoreSnapshot', {
          snapshot: activeTab
            ? activeTab.kind === 'workbench'
              ? {
                  schema: createEmptySchema(),
                  isDirty: false,
                }
              : !isPageSchemaDocType(activeTab.docType)
                ? {
                    schema: createEmptySchema(),
                    currentFileId: activeTab.fileId,
                    isDirty: activeTab.isDirty,
                  }
                : {
                    schema: (activeSession?.workingContent as PageSchema) ?? createEmptySchema(),
                    currentFileId: activeTab.fileId,
                    isDirty: activeTab.isDirty,
                    ...(activeTab.selectedNodeId
                      ? { selectedNodeId: activeTab.selectedNodeId }
                      : {}),
                  }
            : {
                schema: createEmptySchema(),
                isDirty: false,
              },
        });
        if (!isCurrent()) return;
        for (const node of pendingNodes) {
          const opening = openPendingFileRef.current
            ? openPendingFileRef.current(node)
            : fileEditor.commands.execute('tab.open', { fileId: node.id, activate: false });
          // Each tab owns its loading/error feedback; another failure must not block it.
          void opening.catch(() => undefined);
        }
      })
      .catch(() => undefined)
      .finally(() => {
        if (isCurrent()) {
          didFinishHydration = true;
          setShellSessionHydrated(true);
        }
      });

    return () => {
      cancelled = true;
      if (!didFinishHydration) {
        shellSessionHydratedRef.current = false;
      }
    };
  }, [
    activeProjectId,
    appMode,
    createEmptySchema,
    fileEditor.commands,
    persistenceKeys.namespace,
    shellSessionKey,
    shellSessionHydrated,
    isShellSessionCurrent,
    tabManager,
    vfs,
    vfsInitializationFailed,
    vfsInitialized,
    workspacePersistence,
  ]);

  useEffect(() => {
    if (appMode !== 'shell' || !shellSessionKey || !shellSessionHydrated || !vfsInitialized) {
      return;
    }

    const timer = setTimeout(() => {
      if (isShellSessionCurrent && !isShellSessionCurrent()) return;
      void workspacePersistence
        .setJSON<PersistedWorkspaceShellSession>(persistenceKeys.namespace, shellSessionKey, {
          ...(isShellSessionCurrent ? { ownerKey: shellSessionKey } : {}),
          tabs: {
            ...tabSnapshot,
            tabs: tabSnapshot.tabs.map((tab) => ({
              ...tab,
              isGenerating: false,
              ...(tab.kind === 'file' ? { loadState: undefined, loadError: undefined } : {}),
              readOnlyReason: undefined,
              generationUpdatedAt: undefined,
            })),
          },
          // Only persist content for dirty tabs (crash recovery)
          dirtyContents: tabSnapshot.tabs.reduce<Record<string, FileContent> | undefined>(
            (acc, tab) => {
              if (tab.kind !== 'file' || !tab.isDirty) return acc;
              const session = sessions.getSession(tab.fileId);
              if (!session) return acc;
              const result = acc ?? {};
              result[tab.fileId] = session.workingContent;
              return result;
            },
            undefined,
          ),
          pendingFileIds: tabSnapshot.tabs.filter(isFileTabUnavailable).map((tab) => tab.fileId),
          expandedIds: fileExplorerExpandedIds,
          ...(fileExplorerFocusedId ? { focusedId: fileExplorerFocusedId } : {}),
        })
        .catch(() => undefined);
    }, 300);

    return () => clearTimeout(timer);
  }, [
    appMode,
    fileExplorerExpandedIds,
    fileExplorerFocusedId,
    persistenceKeys.namespace,
    shellSessionKey,
    shellSessionHydrated,
    isShellSessionCurrent,
    tabSnapshot,
    vfsInitialized,
    workspacePersistence,
  ]);
}
