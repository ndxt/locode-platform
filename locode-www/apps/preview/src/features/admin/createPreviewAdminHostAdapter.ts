import { adminHostText } from './i18n';
import type {
  AdminHostAdapter,
  AdminHostInvokeRequest,
  AdminHostInvokeResult,
  AdminHostRuntimeContext,
  AdminPageModule,
  AdminPageQueryValues,
} from '@shenbi/editor-plugin-admin';
import type { PreviewProjectState } from '../../preview-types';

interface PreviewAdminHostRuntimeContextInput {
  project: PreviewProjectState;
  locode?:
    | {
        applicationId?: string;
        topUnit?: string;
        userCode?: string;
        tenantRole?: string;
        isSystemAdmin?: boolean;
      }
    | undefined;
}

const HOST_STATUS_BY_DOMAIN = {
  system: '平台治理',
  application: '应用上下文',
  tenant: '租户维护',
  resource: '资源治理',
} as const;

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function extractQueryValues(params: Record<string, unknown> | undefined): AdminPageQueryValues {
  if (!isRecord(params?.query)) {
    return {};
  }
  const queryValues: AdminPageQueryValues = {};
  for (const [key, rawValue] of Object.entries(params.query)) {
    if (typeof rawValue !== 'string') {
      continue;
    }
    const value = rawValue.trim();
    if (value) {
      queryValues[key] = value;
    }
  }
  return queryValues;
}

function applyQuery(
  rows: Record<string, unknown>[],
  queryValues: AdminPageQueryValues,
): Record<string, unknown>[] {
  const keyword = queryValues.keyword?.toLocaleLowerCase();
  const status = queryValues.status;
  return rows.filter((row) => {
    const name = String(row.name ?? '').toLocaleLowerCase();
    const owner = String(row.owner ?? '').toLocaleLowerCase();
    const matchesKeyword = keyword ? name.includes(keyword) || owner.includes(keyword) : true;
    const matchesStatus = status ? row.status === status : true;
    return matchesKeyword && matchesStatus;
  });
}

export function createPreviewAdminHostRuntimeContext({
  project,
  locode,
}: PreviewAdminHostRuntimeContextInput): AdminHostRuntimeContext {
  return {
    projectId: project.activeProjectId ?? project.activeProjectConfig?.vfsProjectId ?? undefined,
    applicationId:
      locode?.applicationId ??
      project.activeProjectConfig?.applicationId ??
      project.activeProjectId ??
      undefined,
    topUnit: locode?.topUnit,
    userCode: locode?.userCode,
    tenantRole: locode?.tenantRole,
    isSystemAdmin: locode?.isSystemAdmin,
    source: locode ? 'locode-shell' : 'preview',
  };
}

function createPreviewAdminRows(
  runtimeContext: AdminHostRuntimeContext,
  pageModule: AdminPageModule,
): Record<string, unknown>[] {
  const projectId = runtimeContext.projectId ?? runtimeContext.applicationId ?? 'preview-local';
  const owner = runtimeContext.userCode ?? 'Preview Host';
  const scopeLabel = pageModule.authorizationScope === 'admin' ? '后台鉴权' : '应用鉴权';

  return [
    {
      id: `${pageModule.hostNamespace}.${projectId}.host.1`,
      name: `${pageModule.label}宿主样例一`,
      scope: scopeLabel,
      status: HOST_STATUS_BY_DOMAIN[pageModule.businessDomain],
      owner,
    },
    {
      id: `${pageModule.hostNamespace}.${projectId}.host.2`,
      name: `${pageModule.label}宿主样例二`,
      scope: scopeLabel,
      status: '待接真实接口',
      owner: runtimeContext.topUnit ?? runtimeContext.source ?? 'Preview Host',
    },
  ];
}

function createPreviewAdminListResult(
  runtimeContext: AdminHostRuntimeContext,
  request: AdminHostInvokeRequest,
  pageModule: AdminPageModule,
): AdminHostInvokeResult {
  const appliedQuery = extractQueryValues(request.params);
  const rows = applyQuery(createPreviewAdminRows(runtimeContext, pageModule), appliedQuery);
  return {
    ok: true,
    get reason() {
      return adminHostText('previewResponded');
    },
    data: {
      viewId: pageModule.viewId,
      title: pageModule.label,
      description: pageModule.description,
      authorizationScope: pageModule.authorizationScope,
      hostNamespace: pageModule.hostNamespace,
      columns: pageModule.layout.columns,
      rows,
      total: rows.length,
      mock: true,
      appliedQuery,
      runtimeContext,
    },
  };
}

export function createPreviewAdminHostAdapter(): AdminHostAdapter {
  return {
    id: 'preview.admin-host',
    order: 10,
    supports: ({ request }) => request.action === 'list' || request.action === 'refresh',
    invoke: ({ request, pageModule, runtimeContext }) =>
      createPreviewAdminListResult(runtimeContext, request, pageModule),
  };
}
