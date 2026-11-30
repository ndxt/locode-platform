import type { LocodeApplicationListItem } from '../../locode-shell/src/locode/application';
import type { ActiveProjectConfig } from './constants';

export type RuntimeProjectSyncStatus = 'normal' | 'cloud';

export interface RuntimeProjectListItem extends ActiveProjectConfig {
  source: 'local' | 'backend' | 'merged';
  syncStatus: RuntimeProjectSyncStatus | undefined;
  hasLocalRecord: boolean;
  hasBackendRecord: boolean;
  appStatus?: string | undefined;
  appType?: string | undefined;
  remoteLastUpdateAt?: number | undefined;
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
    syncStatus: project.applicationId ? undefined : 'normal',
    hasLocalRecord: true,
    hasBackendRecord: false,
    ...overrides,
  };
}

export function buildApplicationCatalog(
  applications: LocodeApplicationListItem[],
  selectedTopUnit: string | undefined,
  lastOpenedAt: (topUnit: string, applicationId: string) => number,
): RuntimeProjectListItem[] {
  const projects: RuntimeProjectListItem[] = [];
  for (const application of applications) {
    const { applicationId, topUnit, tenantName } = application;
    if (!applicationId || !topUnit || topUnit !== selectedTopUnit) continue;
    const opened = lastOpenedAt(topUnit, applicationId);
    const projectName = application.appName || applicationId;
    projects.push({
      id: applicationId,
      vfsProjectId: applicationId,
      projectName,
      displayName: projectName,
      applicationId,
      topUnit,
      tenantName,
      lastOpenedAt: opened,
      createdAt: parseTimestamp(application.createTime),
      remoteLastUpdateAt: parseTimestamp(application.lastUpdateTime),
      appStatus: application.appStatus,
      appType: application.appType,
      source: opened ? 'merged' : 'backend',
      syncStatus: opened ? 'normal' : 'cloud',
      hasLocalRecord: opened > 0,
      hasBackendRecord: true,
    });
  }
  return projects.sort(compareProjects);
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
