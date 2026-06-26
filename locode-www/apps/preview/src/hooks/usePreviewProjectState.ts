import { useCallback, useEffect, useRef, useState } from 'react';
import { createLocalProjectConfig } from '../constants';
import type { ActiveProjectConfig } from '../constants';
import {
  loadActiveProject,
  loadProjectList,
  saveActiveProject,
  upsertProjectInList,
} from '../project-registry';
import type {
  PreviewGitLabProject,
  PreviewGitLabService,
  PreviewProjectState,
} from '../preview-types';
import { navigateToProjectConfig } from './useProjectIdFromUrl';

interface UsePreviewProjectStateOptions {
  gitlabService: PreviewGitLabService;
  /** Project ID parsed from the URL path. When set, overrides stored state. */
  urlProjectId?: string | null | undefined;
}

export function usePreviewProjectState({
  gitlabService,
  urlProjectId,
}: UsePreviewProjectStateOptions): PreviewProjectState {
  const [activeProjectConfig, setActiveProjectConfig] = useState<ActiveProjectConfig | null>(null);
  const [projectLoaded, setProjectLoaded] = useState(false);
  const [gitlabUser, setGitlabUser] = useState<{ username: string; avatarUrl: string } | null>(null);
  const [gitlabBranches, setGitlabBranches] = useState<string[]>([]);
  const pendingMigrationRef = useRef<{ sourceProjectId: string; targetProjectId: string } | null>(null);
  const activeProjectId = activeProjectConfig?.vfsProjectId ?? null;
  const isFirstLaunch = projectLoaded && activeProjectConfig === null;

  // Load initial project from IndexedDB on mount
  useEffect(() => {
    let cancelled = false;

    async function resolve() {
      if (urlProjectId === null) {
        if (!cancelled) {
          setActiveProjectConfig(null);
          setProjectLoaded(true);
        }
        return;
      }
      if (urlProjectId) {
        const list = await loadProjectList();
        const match = list.find(
          (p) => (p.id ?? p.vfsProjectId) === urlProjectId || p.applicationId === urlProjectId,
        );
        if (match) {
          await saveActiveProject(match);
          if (!cancelled) {
            setActiveProjectConfig(match);
            setProjectLoaded(true);
          }
          return;
        }
        // When the URL explicitly targets a project, never fall back to the
        // previously active local project. That would make a stale cached
        // project override the requested target.
        if (!cancelled) {
          setActiveProjectConfig(null);
          setProjectLoaded(true);
        }
        return;
      }
      const active = await loadActiveProject();
      if (!cancelled) {
        setActiveProjectConfig(active);
        setProjectLoaded(true);
      }
    }

    void resolve();

    return () => {
      cancelled = true;
    };
  // Only run on mount / when urlProjectId changes
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [urlProjectId]);

  useEffect(() => {
    if (!activeProjectConfig?.gitlabProjectId) {
      setGitlabBranches([]);
      return;
    }

    gitlabService.listBranches(activeProjectConfig.gitlabProjectId)
      .then(setGitlabBranches)
      .catch(() => setGitlabBranches([]));
  }, [activeProjectConfig?.gitlabProjectId, gitlabService]);

  const handleBranchChange = useCallback((branch: string) => {
    if (!activeProjectConfig) return;
    const updated = { ...activeProjectConfig, branch };
    void saveActiveProject(updated);
    setActiveProjectConfig(updated);
  }, [activeProjectConfig]);

  const handleLogout = useCallback(() => {
    gitlabService.logout()
      .then(() => {
        setGitlabUser(null);
        setGitlabBranches([]);
        // Broadcast logout success
        const channel = new BroadcastChannel('gitlab-auth');
        channel.postMessage('logout-success');
        channel.close();
      })
      .catch(() => undefined);
  }, [gitlabService]);

  const handleSelectProject = useCallback((config: ActiveProjectConfig) => {
    const previousProjectId = activeProjectConfig?.vfsProjectId;
    // Always update local state immediately so the UI reflects the selection.
    setActiveProjectConfig(config);

    // Persist to IndexedDB. We must await both writes before any navigation
    // because navigateToProject triggers window.location.reload(). If the
    // writes haven't completed before reload, loadActiveProject() will return
    // null and the Welcome dialog will re-appear.
    const persistAndNavigate = async () => {
      await Promise.all([
        saveActiveProject(config),
        upsertProjectInList(config),
      ]);

      // When switching to a different project, navigate to its URL so the
      // editor/VFS/tab instances are cleanly re-created with the correct projectId.
      if (previousProjectId && previousProjectId !== config.vfsProjectId) {
        navigateToProjectConfig(config);
        return;
      }
      // For first project selection, also update the URL (causes a navigation/reload,
      // but state is already persisted to IndexedDB above).
      if (!previousProjectId) {
        navigateToProjectConfig(config);
      }
    };

    void persistAndNavigate();
  }, [activeProjectConfig?.vfsProjectId]);

  const handleSelectGitLabProject = useCallback((project: PreviewGitLabProject) => {
    const nextConfig = gitlabService.selectProjectMetadata(project);
    const nextProjectId = nextConfig.vfsProjectId;
    if (activeProjectId !== null && activeProjectId !== nextProjectId) {
      pendingMigrationRef.current = {
        sourceProjectId: activeProjectId,
        targetProjectId: nextProjectId,
      };
    }

    handleSelectProject(nextConfig);
  }, [activeProjectId, gitlabService, handleSelectProject]);

  const handleDeleteProject = useCallback((projectId: string) => {
    try {
      indexedDB.deleteDatabase(`shenbi-vfs-${projectId}`);
    } catch {
      // Ignore deletion failures from the browser environment.
    }
  }, []);

  const handleUnbindProject = useCallback(() => {
    if (!activeProjectConfig) return;
    const updated = {
      ...activeProjectConfig,
      gitlabProjectId: undefined,
      gitlabUrl: undefined,
      branch: undefined,
    };
    void saveActiveProject(updated);
    setActiveProjectConfig(updated);
    void upsertProjectInList(updated);
    setGitlabBranches([]);
  }, [activeProjectConfig]);

  const consumePendingMigration = useCallback(() => {
    const migration = pendingMigrationRef.current;
    if (!migration || migration.targetProjectId !== activeProjectId) {
      return null;
    }
    pendingMigrationRef.current = null;
    return migration;
  }, [activeProjectId]);

  return {
    activeProjectConfig,
    activeProjectId,
    isFirstLaunch,
    gitlabUser,
    gitlabBranches,
    consumePendingMigration,
    handleBranchChange,
    handleLogout,
    handleSelectProject,
    handleSelectGitLabProject,
    handleDeleteProject,
    handleUnbindProject,
  };
}
