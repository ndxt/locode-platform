import type { ActiveProjectConfig } from '../../../preview/src/constants';
import { getLocodeApplicationDetail } from './application';
import { shellError, shellText } from './i18n';
import type { LocodeApiClient } from './client';
import type { LocodeApplicationDetail } from './store';

export interface LocodeProjectBootstrapResult {
  status: 'ready' | 'missing';
  project?: ActiveProjectConfig;
  application?: LocodeApplicationDetail;
}

export async function ensureLocodeProjectBootstrap(
  client: LocodeApiClient,
  input: {
    applicationId: string;
  },
): Promise<LocodeProjectBootstrapResult> {
  const detail = await getLocodeApplicationDetail(client, input.applicationId);
  if (detail.applicationId !== input.applicationId) {
    return { status: 'missing' };
  }
  if (!detail.topUnit?.trim()) {
    throw shellError(() => shellText('messages.missingApplicationTenant'));
  }

  const projectName = detail.appName || input.applicationId;
  return {
    status: 'ready',
    application: detail,
    project: {
      id: input.applicationId,
      vfsProjectId: input.applicationId,
      applicationId: input.applicationId,
      ...(typeof detail.raw.projectIdentity === 'string'
        ? { projectIdentity: detail.raw.projectIdentity }
        : {}),
      topUnit: detail.topUnit,
      tenantName: detail.tenantName,
      projectName,
      displayName: projectName,
      lastOpenedAt: Date.now(),
    },
  };
}
