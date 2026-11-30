import { useCallback } from 'react';
import { useWorkspacePersistence } from '@shenbi/editor-ui';
import type { DocumentSessionManager, IdeHistoryOwner } from '@shenbi/editor-core';
import type { ScenarioKey, RenderMode } from '../preview-types';
import { createEmptyShellSchema } from '../editor/previewSchemaUtils';

const PREVIEW_PERSISTENCE_NAMESPACE = 'preview-debug';
const ACTIVE_SCENARIO_PERSISTENCE_KEY = 'active-scenario';
const SHELL_SESSION_PERSISTENCE_KEY = 'shell-session';
const RENDER_MODE_PERSISTENCE_KEY = 'canvas-render-mode';

export interface UsePreviewPersistenceOptions {
  appMode: 'shell' | 'scenarios';
  activeProjectId: string;
  localPreview: boolean;
  ideApplicationScope?: (IdeHistoryOwner & { topUnit: string; applicationId: string }) | undefined;
  shellSessionPersistenceEnabled?: boolean | undefined;
  activeScenario: ScenarioKey;
  setActiveScenario: (scenario: ScenarioKey) => void;
  renderMode: RenderMode;
  setRenderMode: (mode: RenderMode) => void;
  fileEditor: {
    commands: {
      execute: (commandId: string, payload?: unknown) => Promise<unknown>;
    };
  };
  fileExplorerExpandedIds: string[];
  fileExplorerFocusedId?: string | undefined;
  setFileExplorerExpandedIds: (value: string[]) => void;
  setFileExplorerFocusedId: (value: string | undefined) => void;
  scenarioValues: ScenarioKey[];
  tabManager: {
    restoreSnapshot: (snapshot: import('@shenbi/editor-core').TabManagerSnapshot) => void;
  };
  tabSnapshot: import('@shenbi/editor-core').TabManagerSnapshot;
  vfs: Pick<import('@shenbi/editor-core').VirtualFileSystemAdapter, 'listTree' | 'readFile'>;
  vfsInitialized: boolean;
  vfsInitializationFailed: boolean;
  workspacePersistence: {
    getJSON: <T>(namespace: string, key: string) => Promise<T | null | undefined>;
    setJSON: <T>(namespace: string, key: string, value: T) => Promise<void>;
  };
  sessions: DocumentSessionManager;
  shouldRestoreShellTab?:
    | ((tab: import('@shenbi/editor-core').TabManagerSnapshot['tabs'][number]) => boolean)
    | undefined;
  openPendingFile?:
    | ((node: import('@shenbi/editor-core').FSNodeMetadata) => Promise<unknown>)
    | undefined;
}

export function usePreviewPersistence(options: UsePreviewPersistenceOptions) {
  const shouldRestoreShellTab = useCallback(
    (tab: import('@shenbi/editor-core').TabManagerSnapshot['tabs'][number]) =>
      options.shouldRestoreShellTab?.(tab) !== false,
    [options.shouldRestoreShellTab],
  );
  const scope = options.ideApplicationScope;
  const localKey = options.activeProjectId
    ? `${SHELL_SESSION_PERSISTENCE_KEY}:${options.activeProjectId}`
    : SHELL_SESSION_PERSISTENCE_KEY;
  const ownedKey =
    scope?.environment &&
    scope.userCode &&
    scope.topUnit &&
    options.activeProjectId &&
    scope.applicationId === options.activeProjectId
      ? 'owned-shell-session:v1:' +
        JSON.stringify([scope.environment, scope.userCode, scope.topUnit, scope.applicationId])
      : undefined;
  const shellSessionKey = options.localPreview ? localKey : ownedKey;
  useWorkspacePersistence({
    ...options,
    shouldRestoreShellTab,
    isShellSessionCurrent: options.localPreview ? undefined : scope?.isCurrent,
    renderModeValues: ['direct', 'iframe'] as const,
    persistenceKeys: {
      namespace: PREVIEW_PERSISTENCE_NAMESPACE,
      activeScenarioKey: ACTIVE_SCENARIO_PERSISTENCE_KEY,
      renderModeKey: RENDER_MODE_PERSISTENCE_KEY,
      shellSessionKey:
        options.shellSessionPersistenceEnabled === false ? undefined : shellSessionKey,
    },
    createEmptySchema: createEmptyShellSchema,
  });
}
