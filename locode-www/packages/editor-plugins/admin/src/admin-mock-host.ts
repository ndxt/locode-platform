import type { AdminHostAdapter } from './admin-host-adapter';
import type {
  AdminHostInvokeRequest,
  AdminHostInvokeResult,
  AdminPageModule,
  AdminPageQueryValues,
} from './types';

const MOCK_STATUS_BY_DOMAIN = {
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

function applyMockQuery(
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

export function createMockAdminHostInvokeResult(
  request: AdminHostInvokeRequest,
  pageModule: AdminPageModule,
): AdminHostInvokeResult {
  if (request.action !== 'list' && request.action !== 'refresh') {
    return {
      ok: false,
      reason: `mock adapter 暂未处理 ${request.action} 动作`,
      data: {
        viewId: request.viewId,
        action: request.action,
        hostNamespace: pageModule.hostNamespace,
      },
    };
  }

  const queryValues = extractQueryValues(request.params);
  const rows = applyMockQuery(
    [
      {
        id: `${pageModule.hostNamespace}.mock.1`,
        name: `${pageModule.label}样例一`,
        scope: pageModule.authorizationScope === 'admin' ? '后台鉴权' : '应用鉴权',
        status: MOCK_STATUS_BY_DOMAIN[pageModule.businessDomain],
        owner: 'IDE Host Mock',
      },
      {
        id: `${pageModule.hostNamespace}.mock.2`,
        name: `${pageModule.label}样例二`,
        scope: pageModule.authorizationScope === 'admin' ? '后台鉴权' : '应用鉴权',
        status: '待接真实接口',
        owner: 'IDE Host Mock',
      },
    ],
    queryValues,
  );

  return {
    ok: true,
    reason: 'admin.invoke mock adapter 已响应，真实接口尚未接入',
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
      appliedQuery: queryValues,
    },
  };
}

export function createMockAdminHostAdapter(): AdminHostAdapter {
  return {
    id: 'admin.mock-host',
    order: 1000,
    supports: () => true,
    invoke: ({ request, pageModule }) => createMockAdminHostInvokeResult(request, pageModule),
  };
}
