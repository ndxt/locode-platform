import { createElement, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { PrimaryPanelContribution, SidebarTabContribution } from '@shenbi/editor-plugin-api';
import { createDisplayError, i18n, useCurrentLocale, useTranslation } from '@shenbi/i18n';
import { getEditorCoreDisplayMessage, isFileSaveConflict } from '@shenbi/editor-core';
import type { FilePanelFileItem } from './FilePanel';
import { FilePanel } from './FilePanel';
import { createFilesSidebarTab, type CreateFilesSidebarTabOptions } from './sidebar-tab';
import './i18n';

export type EditorMode = 'shell' | 'scenarios';

export interface FileWorkspaceSnapshot {
  currentFileId: string | undefined;
  fileName?: string | undefined;
  activeDocType?: string | undefined;
  schemaName: string | undefined;
  isDirty: boolean;
  canUndo: boolean;
  canRedo: boolean;
}

export interface FileCommandExecutor {
  execute(commandId: string, args?: unknown): Promise<unknown>;
}

export interface UseFileWorkspaceOptions {
  mode: EditorMode;
  snapshot: FileWorkspaceSnapshot;
  commands: FileCommandExecutor;
  onError?: (message: string) => void;
  promptFileName?: (defaultName: string) => string | null | Promise<string | null>;
  documentState?:
    | {
        isDirty: boolean;
        canUndo: boolean;
        canRedo: boolean;
      }
    | undefined;
  documentActions?:
    | {
        save: () => void | Promise<void>;
        undo: () => void | Promise<void>;
        redo: () => void | Promise<void>;
      }
    | undefined;
}

export interface UseFileWorkspaceResult {
  activeFileId: string | undefined;
  activeFileName: string | undefined;
  isDirty: boolean;
  canUndo: boolean;
  canRedo: boolean;
  fileStatus: string;
  activeDocType: string | undefined;
  showPageContextPanel: boolean;
  filesPrimaryPanel: PrimaryPanelContribution | undefined;
  filesPrimaryPanelOptions: CreateFilesSidebarTabOptions | undefined;
  filesSidebarTab: SidebarTabContribution | undefined;
  filesSidebarTabOptions: CreateFilesSidebarTabOptions | undefined;
  handleSave: () => Promise<void>;
  handleUndo: () => void;
  handleRedo: () => void;
  refreshFiles: () => void;
}

type FileStatusState =
  | { kind: 'idle' }
  | { kind: 'saved'; fileId: string }
  | { kind: 'opened'; fileId: string }
  | { kind: 'error'; translationKey: string; message?: string | (() => string); file?: string };

function getErrorMessage(error: unknown): string {
  const displayMessage = getEditorCoreDisplayMessage(error);
  if (displayMessage !== undefined) return displayMessage;
  if (error instanceof Error && error.message) {
    return error.message;
  }
  return String(i18n.t('status.unknownError', { ns: 'pluginFiles' }));
}

function normalizeFileMetadataList(value: unknown): FilePanelFileItem[] {
  if (!Array.isArray(value)) {
    return [];
  }
  return value.filter((item): item is FilePanelFileItem => {
    return (
      Boolean(item) &&
      typeof item === 'object' &&
      typeof (item as { id?: unknown }).id === 'string' &&
      typeof (item as { name?: unknown }).name === 'string' &&
      typeof (item as { updatedAt?: unknown }).updatedAt === 'number'
    );
  });
}

function isEditableHotkeyTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) {
    return false;
  }
  if (target.isContentEditable) {
    return true;
  }
  const tagName = target.tagName.toLowerCase();
  if (tagName === 'input' || tagName === 'textarea' || tagName === 'select') {
    return true;
  }
  return target.closest('[contenteditable="true"]') !== null;
}

export function useFileWorkspace(options: UseFileWorkspaceOptions): UseFileWorkspaceResult {
  const { mode, snapshot, commands, onError, promptFileName, documentState, documentActions } =
    options;
  const [storedFiles, setStoredFiles] = useState<FilePanelFileItem[]>([]);
  const [statusState, setStatusState] = useState<FileStatusState>({ kind: 'idle' });
  const { t } = useTranslation('pluginFiles');
  const currentLocale = useCurrentLocale();

  const activeFileId = mode === 'shell' ? snapshot.currentFileId : undefined;
  const activeDocType = mode === 'shell' ? snapshot.activeDocType : undefined;
  const isDirty = mode === 'shell' ? (documentState?.isDirty ?? snapshot.isDirty) : false;
  const canUndo = mode === 'shell' ? (documentState?.canUndo ?? snapshot.canUndo) : false;
  const canRedo = mode === 'shell' ? (documentState?.canRedo ?? snapshot.canRedo) : false;

  const commandsRef = useRef(commands);
  commandsRef.current = commands;
  const storedFilesRef = useRef(storedFiles);
  storedFilesRef.current = storedFiles;
  const onErrorRef = useRef(onError);
  onErrorRef.current = onError;
  const promptFileNameRef = useRef(promptFileName);
  promptFileNameRef.current = promptFileName;
  const documentActionsRef = useRef(documentActions);
  documentActionsRef.current = documentActions;
  const snapshotRef = useRef(snapshot);
  snapshotRef.current = snapshot;
  const activeFileIdRef = useRef(activeFileId);
  activeFileIdRef.current = activeFileId;
  const canUndoRef = useRef(canUndo);
  canUndoRef.current = canUndo;
  const canRedoRef = useRef(canRedo);
  canRedoRef.current = canRedo;

  const fileStatus = useMemo(() => {
    if (statusState.kind === 'idle') {
      return t('status.noBoundFile');
    }
    if (statusState.kind === 'saved') {
      return t('status.saved', { fileId: statusState.fileId });
    }
    if (statusState.kind === 'opened') {
      return t('status.opened', { fileId: statusState.fileId });
    }
    return t(statusState.translationKey, {
      file: statusState.file,
      message:
        typeof statusState.message === 'function'
          ? statusState.message()
          : (statusState.message ?? ''),
    });
  }, [currentLocale, statusState, t]);

  const reportError = useCallback((translationKey: string, error: unknown, file?: string) => {
    const nextStatus: FileStatusState = {
      kind: 'error',
      translationKey:
        translationKey === 'status.saveFailed' && isFileSaveConflict(error)
          ? 'status.saveConflict'
          : translationKey,
      message: () => getErrorMessage(error),
      ...(file ? { file } : {}),
    };
    setStatusState(nextStatus);
    onErrorRef.current?.(
      String(
        i18n.t(nextStatus.translationKey, {
          ns: 'pluginFiles',
          message: getErrorMessage(error),
          file,
        }),
      ),
    );
  }, []);

  const refreshFiles = useCallback(() => {
    void commandsRef.current
      .execute('file.listSchemas')
      .then((listResult) => {
        const files = normalizeFileMetadataList(listResult);
        const sorted = [...files].sort((left, right) => right.updatedAt - left.updatedAt);
        setStoredFiles(sorted);
      })
      .catch((error) => {
        reportError('status.listLoadFailed', error);
      });
  }, [reportError]);

  const requestSaveAs = useCallback(async () => {
    const defaultName = snapshotRef.current.schemaName?.trim() || 'new-page';
    const nextName = (await promptFileNameRef.current?.(defaultName)) ?? null;
    if (!nextName || !nextName.trim()) {
      return;
    }

    try {
      const saveAsResult = await commandsRef.current.execute('file.saveAs', {
        name: nextName.trim(),
      });
      const nextFileId = typeof saveAsResult === 'string' ? saveAsResult : nextName.trim();
      setStatusState({ kind: 'saved', fileId: nextFileId });
      refreshFiles();
    } catch (error) {
      reportError('status.saveAsFailed', error);
    }
  }, [refreshFiles, reportError]);

  const handleOpenFile = useCallback(
    (fileId: string) => {
      void commandsRef.current
        .execute('file.openSchema', { fileId })
        .then(() => {
          setStatusState({ kind: 'opened', fileId });
          refreshFiles();
        })
        .catch((error) => {
          reportError('status.openFailed', error);
        });
    },
    [refreshFiles, reportError],
  );

  const handleSave = useCallback(async () => {
    const savingFileId = activeFileIdRef.current;
    const savingFile =
      snapshotRef.current.fileName ||
      storedFilesRef.current.find((file) => file.id === savingFileId)?.name ||
      snapshotRef.current.schemaName ||
      savingFileId ||
      t('status.noActiveFile');
    if (mode === 'shell') {
      if (documentActionsRef.current) {
        try {
          await Promise.resolve(documentActionsRef.current.save());
          if (savingFileId) {
            setStatusState({ kind: 'saved', fileId: savingFileId });
          }
          refreshFiles();
        } catch (error) {
          reportError('status.saveFailed', error, savingFile);
        }
        return;
      }
      if (!activeFileIdRef.current) {
        const translationKey = 'status.createOrOpenFirst';
        setStatusState({ kind: 'error', translationKey });
        onErrorRef.current?.(t(translationKey));
        return;
      }
      try {
        const result = await commandsRef.current.execute('tab.save');
        if (result && typeof result === 'object' && 'saved' in result && result.saved === false)
          throw createDisplayError(() =>
            String(i18n.t('status.saveNotConfirmed', { ns: 'pluginFiles' })),
          );
        setStatusState({ kind: 'saved', fileId: savingFileId! });
        refreshFiles();
      } catch (error) {
        reportError('status.saveFailed', error, savingFile);
      }
      return;
    }

    if (!activeFileIdRef.current) {
      await requestSaveAs();
      return;
    }
    try {
      await commandsRef.current.execute('file.saveSchema');
      setStatusState({ kind: 'saved', fileId: savingFileId! });
      refreshFiles();
    } catch (error) {
      reportError('status.saveFailed', error, savingFile);
    }
  }, [mode, refreshFiles, reportError, requestSaveAs, t]);

  const handleSaveAs = useCallback(() => {
    requestSaveAs();
  }, [requestSaveAs]);

  const handleUndo = useCallback(() => {
    if (!canUndoRef.current) {
      return;
    }
    if (documentActionsRef.current) {
      void Promise.resolve(documentActionsRef.current.undo()).catch((error) => {
        reportError('status.undoFailed', error);
      });
      return;
    }
    void commandsRef.current.execute('editor.undo').catch((error) => {
      reportError('status.undoFailed', error);
    });
  }, [reportError]);

  const handleRedo = useCallback(() => {
    if (!canRedoRef.current) {
      return;
    }
    if (documentActionsRef.current) {
      void Promise.resolve(documentActionsRef.current.redo()).catch((error) => {
        reportError('status.redoFailed', error);
      });
      return;
    }
    void commandsRef.current.execute('editor.redo').catch((error) => {
      reportError('status.redoFailed', error);
    });
  }, [reportError]);

  useEffect(() => {
    if (mode !== 'shell') {
      return;
    }
    refreshFiles();
  }, [mode, refreshFiles]);

  useEffect(() => {
    if (mode !== 'shell' || documentActions) {
      return;
    }

    const handleKeyDown = (event: KeyboardEvent) => {
      const withPrimaryModifier = event.ctrlKey || event.metaKey;
      if (!withPrimaryModifier || event.altKey) {
        return;
      }

      const key = event.key.toLowerCase();
      if (key === 's') {
        event.preventDefault();
        handleSave();
        return;
      }

      if (isEditableHotkeyTarget(event.target)) {
        return;
      }

      if (key === 'z' && !event.shiftKey) {
        if (!canUndoRef.current) {
          return;
        }
        event.preventDefault();
        handleUndo();
        return;
      }

      if ((key === 'z' && event.shiftKey) || key === 'y') {
        if (!canRedoRef.current) {
          return;
        }
        event.preventDefault();
        handleRedo();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [documentActions, handleRedo, handleSave, handleUndo, mode]);

  useEffect(() => {
    if (mode !== 'shell' || !isDirty) {
      return;
    }
    const handleBeforeUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = '';
    };
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => {
      window.removeEventListener('beforeunload', handleBeforeUnload);
    };
  }, [isDirty, mode]);

  const activeFileName = useMemo(() => {
    if (!activeFileId) {
      return undefined;
    }
    return snapshot.fileName || storedFiles.find((file) => file.id === activeFileId)?.name;
  }, [activeFileId, snapshot.fileName, storedFiles]);

  const filesSidebarTab = useMemo<SidebarTabContribution | undefined>(() => {
    if (mode !== 'shell') {
      return undefined;
    }
    return createFilesSidebarTab({
      files: storedFiles,
      activeFileId,
      status: fileStatus,
      onOpenFile: handleOpenFile,
      onSaveFile: handleSave,
      onSaveAsFile: handleSaveAs,
      onRefresh: refreshFiles,
    });
  }, [
    activeFileId,
    currentLocale,
    fileStatus,
    handleOpenFile,
    handleSave,
    handleSaveAs,
    mode,
    refreshFiles,
    storedFiles,
    t,
  ]);
  const filesSidebarTabOptions = useMemo<CreateFilesSidebarTabOptions | undefined>(() => {
    if (mode !== 'shell') {
      return undefined;
    }
    return {
      files: storedFiles,
      activeFileId,
      status: fileStatus,
      onOpenFile: handleOpenFile,
      onSaveFile: handleSave,
      onSaveAsFile: handleSaveAs,
      onRefresh: refreshFiles,
    };
  }, [
    activeFileId,
    currentLocale,
    fileStatus,
    handleOpenFile,
    handleSave,
    handleSaveAs,
    mode,
    refreshFiles,
    storedFiles,
    t,
  ]);
  const filesPrimaryPanel = useMemo<PrimaryPanelContribution | undefined>(() => {
    if (mode !== 'shell' || !filesSidebarTabOptions) {
      return undefined;
    }
    return {
      id: 'files',
      get label() {
        return i18n.t('title', { ns: 'pluginFiles' });
      },
      order: 35,
      render: () =>
        createElement(FilePanel, {
          files: filesSidebarTabOptions.files,
          activeFileId: filesSidebarTabOptions.activeFileId,
          status: filesSidebarTabOptions.status,
          onOpenFile: filesSidebarTabOptions.onOpenFile,
          onSaveFile: filesSidebarTabOptions.onSaveFile,
          onSaveAsFile: filesSidebarTabOptions.onSaveAsFile,
          onRefresh: filesSidebarTabOptions.onRefresh,
        }),
    };
  }, [filesSidebarTabOptions, mode, t]);

  return {
    activeFileId,
    activeFileName,
    activeDocType,
    isDirty,
    canUndo,
    canRedo,
    fileStatus,
    showPageContextPanel: activeDocType === 'page' || activeDocType === 'mobile',
    filesPrimaryPanel,
    filesPrimaryPanelOptions: filesSidebarTabOptions,
    filesSidebarTab,
    filesSidebarTabOptions,
    handleSave,
    handleUndo,
    handleRedo,
    refreshFiles,
  };
}
