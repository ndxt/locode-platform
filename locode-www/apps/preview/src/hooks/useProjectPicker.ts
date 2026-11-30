import { useCallback, useEffect, useMemo, useState } from 'react';
import type { IdeHistoryOwner } from '@shenbi/editor-core';
import type { LocodeApplicationListItem } from '../../../locode-shell/src/locode/application';
import type { ActiveProjectConfig } from '../constants';
import {
  buildApplicationCatalog,
  selectRecentProjects,
  selectTenantApplications,
  toRuntimeProjectListItem,
} from '../project-catalog';
import { loadProjectList } from '../project-registry';
import { readProjectLastOpenedAt, subscribeRecentProjects } from '../recent-project-history';

export function useProjectPicker({
  backendApplications,
  selectedTopUnit,
  onSelectTenant,
  onSelectProject,
  activeProject,
  ideHistoryOwner,
  localPreview = false,
  enabled = true,
}: {
  backendApplications: LocodeApplicationListItem[];
  selectedTopUnit?: string | undefined;
  onSelectTenant?: ((topUnit: string) => Promise<void> | void) | undefined;
  onSelectProject: (project: ActiveProjectConfig) => void;
  activeProject?: ActiveProjectConfig | null | undefined;
  ideHistoryOwner?: IdeHistoryOwner | undefined;
  localPreview?: boolean | undefined;
  enabled?: boolean;
}) {
  const [localProjects, setLocalProjects] = useState<ActiveProjectConfig[]>([]);
  const [historyRevision, setHistoryRevision] = useState(0);
  useEffect(() => {
    if (!enabled || !localPreview) return;
    let cancelled = false;
    void loadProjectList().then((list) => {
      if (!cancelled) setLocalProjects(list);
    });
    return () => {
      cancelled = true;
    };
  }, [activeProject, enabled, localPreview]);

  useEffect(() => {
    if (enabled && ideHistoryOwner) {
      return subscribeRecentProjects(() => setHistoryRevision((revision) => revision + 1));
    }
  }, [enabled, ideHistoryOwner]);

  const mergedProjects = useMemo(() => {
    if (!enabled) return [];
    if (localPreview) return localProjects.map((project) => toRuntimeProjectListItem(project));
    if (ideHistoryOwner && !ideHistoryOwner.isCurrent()) return [];
    return buildApplicationCatalog(backendApplications, selectedTopUnit, (topUnit, id) =>
      readProjectLastOpenedAt(ideHistoryOwner, topUnit, id),
    );
  }, [
    backendApplications,
    enabled,
    historyRevision,
    ideHistoryOwner,
    localPreview,
    localProjects,
    selectedTopUnit,
  ]);
  const recentProjects = useMemo(() => selectRecentProjects(mergedProjects), [mergedProjects]);
  const tenantApplications = useMemo(
    () => selectTenantApplications(mergedProjects, selectedTopUnit),
    [mergedProjects, selectedTopUnit],
  );
  const openProject = useCallback(
    async (project: ActiveProjectConfig) => {
      if (project.topUnit && project.topUnit !== selectedTopUnit && onSelectTenant) {
        try {
          await onSelectTenant(project.topUnit);
        } catch {
          // The saved tenant preference is optional when opening a specific application.
        }
      }
      if (ideHistoryOwner && !ideHistoryOwner.isCurrent()) return;
      onSelectProject(project);
    },
    [ideHistoryOwner, onSelectProject, onSelectTenant, selectedTopUnit],
  );
  return { mergedProjects, recentProjects, tenantApplications, openProject };
}
