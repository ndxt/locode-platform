import { useCallback, useMemo, useState } from 'react';
import type { PluginContext, WorkbenchViewRenderContext } from '@shenbi/editor-plugin-api';
import { invokeAdminHostAction } from '../admin-host';
import { getAdminPageModule } from '../admin-page-modules';
import type {
  AdminHostAction,
  AdminHostInvokeResult,
  AdminPageContentState,
  AdminPageQueryValues,
  AdminViewId,
} from '../types';
import { findAdminNavigationItem } from '../admin-navigation';
import { AdminPageActionBar } from './AdminPageActionBar';
import { AdminPageContentShell, isAdminPageListData } from './AdminPageContentShell';
import { AdminPageFrame } from './AdminPageFrame';
import { AdminPageQueryPanel } from './AdminPageQueryPanel';
import { AdminDictionaryView } from './AdminDictionaryView';
import { AdminDeptUnitView } from './AdminDeptUnitView';
import { AdminDeptUserView } from './AdminDeptUserView';

interface AdminWorkbenchViewProps {
  viewId: AdminViewId;
  pluginContext: PluginContext;
  tab: WorkbenchViewRenderContext;
}

function createInitialContentState(label: string): AdminPageContentState {
  return {
    kind: 'empty',
    title: `${label}待加载`,
    description: '点击"查询"或"模拟刷新"验证当前 admin 页面通过 IDE 宿主命令获取数据。',
  };
}

function compactQueryValues(values: AdminPageQueryValues): AdminPageQueryValues {
  return Object.fromEntries(
    Object.entries(values)
      .map(([key, value]) => [key, value.trim()] as const)
      .filter(([, value]) => value.length > 0),
  );
}

function mergeActionParams(
  tabParams: Record<string, unknown> | undefined,
  queryValues: AdminPageQueryValues,
  extraParams?: Record<string, unknown> | undefined,
): Record<string, unknown> | undefined {
  const visibleExtraParams = Object.fromEntries(
    Object.entries(extraParams ?? {}).filter(([key]) => key !== 'queryReset'),
  );
  const compactQuery = compactQueryValues(queryValues);
  const shouldSkipQuery = extraParams?.queryReset === true;
  const params = {
    ...(tabParams ?? {}),
    ...(!shouldSkipQuery && Object.keys(compactQuery).length > 0 ? { query: compactQuery } : {}),
    ...visibleExtraParams,
  };
  return Object.keys(params).length > 0 ? params : undefined;
}

export function AdminWorkbenchView({ viewId, pluginContext, tab }: AdminWorkbenchViewProps) {
  const pageModule = useMemo(() => getAdminPageModule(viewId), [viewId]);
  const item = findAdminNavigationItem(viewId);
  const Icon = item?.icon;
  const [queryValues, setQueryValues] = useState<AdminPageQueryValues>({});
  const [lastInvokeResult, setLastInvokeResult] = useState<AdminHostInvokeResult | undefined>();
  const [contentState, setContentState] = useState<AdminPageContentState>(() =>
    createInitialContentState(pageModule?.label ?? viewId),
  );
  const [loading, setLoading] = useState(false);

  const runAction = useCallback(
    async (action: AdminHostAction, extraParams?: Record<string, unknown> | undefined) => {
      if (!pageModule) {
        setContentState({
          kind: 'error',
          title: '页面模块不存在',
          description: '当前 admin viewId 没有匹配到 route-free 页面模块。',
        });
        return;
      }
      setLoading(true);
      setContentState({
        kind: 'loading',
        title: `${pageModule.label}处理中`,
        description: `正在通过 admin.invoke 宿主命令执行 ${action}。`,
      });
      try {
        const result = await invokeAdminHostAction(
          pluginContext,
          pageModule,
          action,
          mergeActionParams(tab.params, queryValues, extraParams),
        );
        setLastInvokeResult(result);
        if (result.ok && isAdminPageListData(result.data)) {
          setContentState({ kind: 'list', data: result.data });
          return;
        }
        setContentState({
          kind: 'error',
          title: '宿主命令未返回可渲染数据',
          description: result.reason ?? 'admin.invoke 返回为空或数据结构不匹配。',
        });
      } finally {
        setLoading(false);
      }
    },
    [pageModule, pluginContext, queryValues, tab.params],
  );

  const resetQuery = useCallback(() => {
    setQueryValues({});
    void runAction('list', { queryReset: true });
  }, [runAction]);

  const handleQueryChange = useCallback((key: string, value: string) => {
    setQueryValues((previous) => ({ ...previous, [key]: value }));
  }, []);

  // Dictionary uses a dedicated split-pane layout matching the IDE dictionary style
  if (viewId === 'admin.resource.dictionary') {
    return pageModule ? (
      <AdminDictionaryView viewId={viewId} pageModule={pageModule} pluginContext={pluginContext} />
    ) : null;
  }

  if (viewId === 'admin.dept.unit') {
    return pageModule ? (
      <AdminDeptUnitView viewId={viewId} pageModule={pageModule} pluginContext={pluginContext} />
    ) : null;
  }

  if (viewId === 'admin.dept.user') {
    return pageModule ? (
      <AdminDeptUserView viewId={viewId} pageModule={pageModule} pluginContext={pluginContext} />
    ) : null;
  }

  return (
    <AdminPageFrame
      pageModule={pageModule}
      viewId={viewId}
      icon={Icon ? <Icon size={26} /> : undefined}
      loading={loading}
      lastInvokeResult={lastInvokeResult}
      onRefresh={() => void runAction('list')}
    >
      {pageModule ? (
        <>
          <AdminPageQueryPanel
            fields={pageModule.layout.queryFields}
            values={queryValues}
            loading={loading}
            onChange={handleQueryChange}
            onSearch={() => void runAction('list')}
            onReset={resetQuery}
          />
          <AdminPageActionBar
            actions={pageModule.layout.toolbarActions}
            loading={loading}
            onAction={(action) => void runAction(action, { source: 'toolbar' })}
          />
        </>
      ) : null}
      <AdminPageContentShell
        state={contentState}
        rowActions={pageModule?.layout.rowActions}
        onRowAction={(action, row) =>
          void runAction(action, {
            source: 'row',
            rowId: row[pageModule?.layout.primaryKey ?? 'id'],
            record: row,
          })
        }
      />
    </AdminPageFrame>
  );
}
