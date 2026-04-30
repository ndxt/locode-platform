import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Button, Tabs, message as antdMessage } from 'antd';
import { getPluginFeedbackAccess, type PluginContext } from '@shenbi/editor-plugin-api';
import { usePermissionState } from '../permission-state';
import { GrantMatrixTable } from './GrantMatrixTable';
import { GrantRoleFilter } from './GrantRoleFilter';
import {
  apiGrantsToResourceRoleMap,
  buildApiGrantRows,
  flattenMenuGrantRows,
  menuGrantsToResourceRoleMap,
  resourceRoleMapToApiGrants,
  resourceRoleMapToMenuGrants,
  type ResourceRoleGrantMap,
} from './grant-matrix-utils';

interface PermissionGrantMatrixViewProps {
  context: PluginContext;
}

type GrantMatrixTabKey = 'menu' | 'api';

export function PermissionGrantMatrixView({ context }: PermissionGrantMatrixViewProps) {
  const feedbackAccess = useMemo(() => getPluginFeedbackAccess(context), [context]);
  const { roles, menus, apiResources, menuRoleGrants, apiGrants, setMenuRoleGrants, setApiGrants } =
    usePermissionState(context);
  const normalRoles = useMemo(() => roles.filter((role) => role.kind === 'normal'), [roles]);
  const [activeTab, setActiveTab] = useState<GrantMatrixTabKey>('menu');
  const [selectedRoleIds, setSelectedRoleIds] = useState<string[]>([]);
  const roleFilterInitializedRef = useRef(false);
  const [menuDraft, setMenuDraft] = useState<ResourceRoleGrantMap>(() =>
    menuGrantsToResourceRoleMap(menuRoleGrants),
  );
  const [apiDraft, setApiDraft] = useState<ResourceRoleGrantMap>(() =>
    apiGrantsToResourceRoleMap(apiGrants),
  );
  const menuRows = useMemo(() => flattenMenuGrantRows(menus), [menus]);
  const apiRows = useMemo(() => buildApiGrantRows(apiResources), [apiResources]);
  const visibleRoles = useMemo(() => {
    const selectedRoleIdSet = new Set(selectedRoleIds);
    return normalRoles.filter((role) => selectedRoleIdSet.has(role.id));
  }, [normalRoles, selectedRoleIds]);
  const menuGrantCount = useMemo(
    () => resourceRoleMapToMenuGrants(menuDraft, menuRoleGrants, normalRoles).length,
    [menuDraft, menuRoleGrants, normalRoles],
  );
  const apiGrantCount = useMemo(
    () =>
      resourceRoleMapToApiGrants(apiDraft, normalRoles).reduce(
        (total, grant) => total + grant.apiIds.length,
        0,
      ),
    [apiDraft, normalRoles],
  );

  useEffect(() => {
    const validRoleIds = new Set(normalRoles.map((role) => role.id));
    if (!roleFilterInitializedRef.current) {
      roleFilterInitializedRef.current = true;
      setSelectedRoleIds(normalRoles.map((role) => role.id));
      return;
    }
    setSelectedRoleIds((previous) => previous.filter((roleId) => validRoleIds.has(roleId)));
  }, [normalRoles]);

  useEffect(() => {
    setMenuDraft(menuGrantsToResourceRoleMap(menuRoleGrants));
  }, [menuRoleGrants]);

  useEffect(() => {
    setApiDraft(apiGrantsToResourceRoleMap(apiGrants));
  }, [apiGrants]);

  const notifySuccess = useCallback(
    (message: string) => {
      if (feedbackAccess.notifications?.success) {
        feedbackAccess.notifications.success(message);
        return;
      }
      void antdMessage.success(message);
    },
    [feedbackAccess],
  );

  const handleSave = useCallback(() => {
    setMenuRoleGrants(resourceRoleMapToMenuGrants(menuDraft, menuRoleGrants, normalRoles));
    setApiGrants(resourceRoleMapToApiGrants(apiDraft, normalRoles));
    notifySuccess('已保存权限矩阵。');
  }, [
    apiDraft,
    menuDraft,
    menuRoleGrants,
    normalRoles,
    notifySuccess,
    setApiGrants,
    setMenuRoleGrants,
  ]);

  const handleReset = useCallback(() => {
    setMenuDraft(menuGrantsToResourceRoleMap(menuRoleGrants));
    setApiDraft(apiGrantsToResourceRoleMap(apiGrants));
  }, [apiGrants, menuRoleGrants]);

  return (
    <section className="permission-page permission-menu-page">
      <div className="permission-grant-page">
        <div className="permission-grant-header">
          <div className="permission-grant-header__title">
            <strong>权限管理</strong>
            <span>按资源和角色批量维护授权关系。</span>
          </div>
          <div className="permission-grant-header__meta">
            <span>角色：{normalRoles.length}</span>
            <span>菜单授权：{menuGrantCount}</span>
            <span>接口授权：{apiGrantCount}</span>
          </div>
          <div className="permission-grant-header__actions">
            <Button onClick={handleReset}>重置</Button>
            <Button type="primary" onClick={handleSave}>
              保存权限
            </Button>
          </div>
        </div>

        <GrantRoleFilter
          roles={normalRoles}
          selectedRoleIds={selectedRoleIds}
          onChange={setSelectedRoleIds}
        />

        <Tabs
          activeKey={activeTab}
          onChange={(key) => setActiveTab(key as GrantMatrixTabKey)}
          items={[
            {
              key: 'menu',
              label: '菜单权限',
              children: (
                <GrantMatrixTable
                  rows={menuRows}
                  roles={visibleRoles}
                  grantMap={menuDraft}
                  emptyText="暂无菜单资源。"
                  onChange={setMenuDraft}
                />
              ),
            },
            {
              key: 'api',
              label: '接口权限',
              children: (
                <GrantMatrixTable
                  rows={apiRows}
                  roles={visibleRoles}
                  grantMap={apiDraft}
                  emptyText="暂无可授权的接口文件。"
                  onChange={setApiDraft}
                />
              ),
            },
          ]}
        />
      </div>
    </section>
  );
}
