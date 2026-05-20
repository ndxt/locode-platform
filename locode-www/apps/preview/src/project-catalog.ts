import type { LocodeApplicationListItem } from '../../locode-shell/src/locode/application';
import type { ActiveProjectConfig } from './constants';

export type RuntimeProjectSyncStatus = 'normal' | 'cloud' | 'deleted';

export interface RuntimeProjectListItem extends ActiveProjectConfig {
  source: 'local' | 'backend' | 'merged';
  syncStatus: RuntimeProjectSyncStatus;
  hasLocalRecord: boolean;
  hasBackendRecord: boolean;
  appStatus?: string | undefined;
  appType?: string | undefined;
  remoteLastUpdateAt?: number | undefined;
}

function projectKey(project: ActiveProjectConfig): string {
  return project.applicationId || project.id || project.vfsProjectId;
}

function parseTimestamp(value?: string | undefined): number | undefined {
  if (!value) {
    return undefined;
  }
  const normalized = value.includes('T') ? value : value.replace(' ', 'T');
  const timestamp = Date.parse(normalized);
  return Number.isNaN(timestamp) ? undefined : timestamp;
}

function compareProjects(a: RuntimeProjectListItem, b: RuntimeProjectListItem): number {
  const aPrimary = a.lastOpenedAt > 0 ? a.lastOpenedAt : (a.remoteLastUpdateAt ?? 0);
  const bPrimary = b.lastOpenedAt > 0 ? b.lastOpenedAt : (b.remoteLastUpdateAt ?? 0);
  if (aPrimary !== bPrimary) {
    return bPrimary - aPrimary;
  }
  return (a.displayName || a.projectName || a.applicationId || a.id || '').localeCompare(
    b.displayName || b.projectName || b.applicationId || b.id || '',
    'zh-CN',
  );
}

function compareRecentProjects(a: RuntimeProjectListItem, b: RuntimeProjectListItem): number {
  if (a.lastOpenedAt !== b.lastOpenedAt) {
    return b.lastOpenedAt - a.lastOpenedAt;
  }
  return compareProjects(a, b);
}

export function toRuntimeProjectListItem(
  project: ActiveProjectConfig,
  overrides: Partial<RuntimeProjectListItem> = {},
): RuntimeProjectListItem {
  return {
    ...project,
    source: 'local',
    syncStatus: 'normal',
    hasLocalRecord: true,
    hasBackendRecord: false,
    ...overrides,
  };
}

export function mergeProjectCatalog(
  localProjects: ActiveProjectConfig[],
  backendApplications: LocodeApplicationListItem[],
): RuntimeProjectListItem[] {
  const mergedProjects: RuntimeProjectListItem[] = [];
  const matchedLocalKeys = new Set<string>();

  for (const application of backendApplications) {
    if (!application.applicationId) {
      continue;
    }
    const localMatch = localProjects.find(
      (project) =>
        project.applicationId === application.applicationId ||
        project.id === application.applicationId ||
        project.vfsProjectId === application.applicationId,
    );
    if (localMatch) {
      matchedLocalKeys.add(projectKey(localMatch));
    }
    mergedProjects.push(
      toRuntimeProjectListItem(
        localMatch ?? {
          id: application.applicationId,
          vfsProjectId: application.applicationId,
          projectName: application.appName || application.applicationId,
          ...(application.topUnit ? { topUnit: application.topUnit } : {}),
          ...(application.tenantName ? { tenantName: application.tenantName } : {}),
          lastOpenedAt: 0,
        },
        {
          id: application.applicationId,
          vfsProjectId: application.applicationId,
          applicationId: application.applicationId,
          ...((application.topUnit ?? localMatch?.topUnit)
            ? { topUnit: application.topUnit ?? localMatch?.topUnit }
            : {}),
          ...((application.tenantName ?? localMatch?.tenantName)
            ? { tenantName: application.tenantName ?? localMatch?.tenantName }
            : {}),
          projectName: application.appName || localMatch?.projectName || application.applicationId,
          displayName: application.appName || localMatch?.displayName || localMatch?.projectName,
          ...(localMatch?.createdAt
            ? {}
            : parseTimestamp(application.createTime)
              ? { createdAt: parseTimestamp(application.createTime) }
              : {}),
          appStatus: application.appStatus,
          appType: application.appType,
          remoteLastUpdateAt: parseTimestamp(application.lastUpdateTime),
          source: localMatch ? 'merged' : 'backend',
          syncStatus: localMatch ? 'normal' : 'cloud',
          hasLocalRecord: Boolean(localMatch),
          hasBackendRecord: true,
        },
      ),
    );
  }

  for (const project of localProjects) {
    const key = projectKey(project);
    if (matchedLocalKeys.has(key)) {
      continue;
    }
    mergedProjects.push(
      toRuntimeProjectListItem(project, {
        syncStatus: project.applicationId ? 'deleted' : 'normal',
        hasLocalRecord: true,
        hasBackendRecord: false,
      }),
    );
  }

  return mergedProjects.sort(compareProjects);
}

export function selectRecentProjects(projects: RuntimeProjectListItem[]): RuntimeProjectListItem[] {
  return projects
    .filter((project) => project.hasLocalRecord && project.lastOpenedAt > 0)
    .sort(compareRecentProjects);
}

export function selectTenantApplications(
  projects: RuntimeProjectListItem[],
  selectedTopUnit?: string | undefined,
): RuntimeProjectListItem[] {
  return projects
    .filter((project) => {
      if (!project.hasBackendRecord) {
        return false;
      }
      if (!selectedTopUnit) {
        return true;
      }
      return project.topUnit === selectedTopUnit;
    })
    .sort(compareProjects);
}
