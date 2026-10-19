import type { ActiveProjectConfig } from '../../../preview/src/constants';
import {
  loadProjectList,
  saveActiveProject,
  upsertProjectInList,
} from '../../../preview/src/project-registry';
import { getLocodeApplicationDetail } from './application';
import type { LocodeApiClient } from './client';
import type { LocodeApplicationDetail } from './store';
import { setLocodeCurrentApplication } from './store';

export interface LocodeProjectBootstrapResult {
  status: 'ready' | 'missing';
  project?: ActiveProjectConfig;
  application?: LocodeApplicationDetail;
  /** Owner returned by the native application detail, before applying display fallbacks. */
  applicationTopUnit?: string;
}

function mergeApplicationDetail(
  detail: LocodeApplicationDetail,
  fallbackTopUnit?: string,
): LocodeApplicationDetail {
  const topUnit = detail.topUnit ?? fallbackTopUnit;
  return {
    ...detail,
    ...(topUnit ? { topUnit } : {}),
    raw: {
      ...detail.raw,
      ...(topUnit ? { topUnit } : {}),
    },
  };
}

function buildLocodeProjectConfig(
  applicationId: string,
  application: LocodeApplicationDetail,
  existingProject?: ActiveProjectConfig,
): ActiveProjectConfig {
  const now = Date.now();
  const projectName = application.appName?.trim() || existingProject?.projectName || applicationId;
  const displayName = application.appName?.trim() || existingProject?.displayName || projectName;
  return {
    id: applicationId,
    vfsProjectId: applicationId,
    applicationId,
    ...(application.topUnit ? { topUnit: application.topUnit } : {}),
    ...(application.tenantName ? { tenantName: application.tenantName } : {}),
    projectName,
    displayName,
    createdAt: existingProject?.createdAt ?? now,
    lastOpenedAt: now,
  };
}

export async function ensureLocodeProjectBootstrap(
  client: LocodeApiClient,
  input: {
    applicationId: string;
    fallbackTopUnit?: string;
  },
): Promise<LocodeProjectBootstrapResult> {
  const nativeDetail = await getLocodeApplicationDetail(client, input.applicationId);
  const detail = mergeApplicationDetail(nativeDetail, input.fallbackTopUnit);
  if (!detail.applicationId) {
    return { status: 'missing' };
  }

  const existingProjects = await loadProjectList();
  const existingProject = existingProjects.find(
    (project) =>
      (project.id ?? project.vfsProjectId) === input.applicationId ||
      project.applicationId === input.applicationId,
  );
  const project = buildLocodeProjectConfig(input.applicationId, detail, existingProject);

  await Promise.all([upsertProjectInList(project), saveActiveProject(project)]);

  const application = setLocodeCurrentApplication({
    applicationId: input.applicationId,
    ...detail.raw,
    ...(detail.appName ? { appName: detail.appName } : {}),
    ...(detail.topUnit ? { topUnit: detail.topUnit } : {}),
    ...(detail.tenantName ? { tenantName: detail.tenantName } : {}),
  }) ?? {
    ...detail,
    ...(detail.applicationId ? {} : { applicationId: input.applicationId }),
  };

  return {
    status: 'ready',
    project,
    application,
    ...(nativeDetail.topUnit?.trim() ? { applicationTopUnit: nativeDetail.topUnit.trim() } : {}),
  };
}
