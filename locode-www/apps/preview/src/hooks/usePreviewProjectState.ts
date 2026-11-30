import { useCallback, useEffect, useState } from 'react';
import type { ActiveProjectConfig } from '../constants';
import {
  loadActiveProject,
  loadProjectList,
  saveActiveProject,
  upsertProjectInList,
} from '../project-registry';
import type { PreviewProjectState } from '../preview-types';
import { navigateToProjectConfig } from './useProjectIdFromUrl';

interface UsePreviewProjectStateOptions {
  /** Project ID parsed from the URL path. When set, overrides stored state. */
  urlProjectId?: string | null | undefined;
  localPreview?: boolean;
  hostProject?: ActiveProjectConfig | undefined;
}

export function usePreviewProjectState({
  urlProjectId,
  localPreview = true,
  hostProject,
}: UsePreviewProjectStateOptions = {}): PreviewProjectState {
  const [localProject, setActiveProjectConfig] = useState<ActiveProjectConfig | null>(null);
  const [projectLoaded, setProjectLoaded] = useState(false);
  const activeProjectConfig = localPreview ? localProject : (hostProject ?? null);
  const activeProjectId = activeProjectConfig?.vfsProjectId ?? null;
  const isFirstLaunch = (!localPreview || projectLoaded) && activeProjectConfig === null;

  // Load initial project from IndexedDB on mount
  useEffect(() => {
    if (!localPreview) return;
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
  }, [localPreview, urlProjectId]);

  const handleSelectProject = useCallback(
    (config: ActiveProjectConfig) => {
      if (!localPreview) {
        navigateToProjectConfig(config);
        return;
      }
      const previousProjectId = activeProjectConfig?.vfsProjectId;
      // Always update local state immediately so the UI reflects the selection.
      setActiveProjectConfig(config);

      // Persist to IndexedDB. We must await both writes before any navigation
      // because navigateToProject triggers window.location.reload(). If the
      // writes haven't completed before reload, loadActiveProject() will return
      // null and the Welcome dialog will re-appear.
      const persistAndNavigate = async () => {
        await Promise.all([saveActiveProject(config), upsertProjectInList(config)]);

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
    },
    [activeProjectConfig?.vfsProjectId, localPreview],
  );

  return {
    activeProjectConfig,
    activeProjectId,
    isFirstLaunch,
    handleSelectProject,
  };
}
