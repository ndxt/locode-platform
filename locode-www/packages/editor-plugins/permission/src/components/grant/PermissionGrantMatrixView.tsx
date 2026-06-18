import { useEffect, useMemo, useRef, useState } from 'react';
import { Tabs } from 'antd';
import type { PluginContext } from '@shenbi/editor-plugin-api';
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
  const { roles, menus, apiResources, menuRoleGrants, apiGrants, setMenuRoleGrants, setApiGrants } =
    usePermissionState(context);
  const normalRoles = useMemo(() => roles.filter((role) => role.kind === 'normal'), [roles]);
  const [activeTab, setActiveTab] = useState<GrantMatrixTabKey>('menu');
  const [selectedRoleIds, setSelectedRoleIds] = useState<string[]>([]);
  const roleFilterInitializedRef = useRef(false);
  const menuGrantMap = useMemo(
    () => menuGrantsToResourceRoleMap(menuRoleGrants),
    [menuRoleGrants],
  );
  const apiGrantMap = useMemo(
    () => apiGrantsToResourceRoleMap(apiGrants),
    [apiGrants],
  );
  const menuGrantCount = menuRoleGrants.length;
  const apiGrantCount = useMemo(
    () => apiGrants.reduce((total, grant) => total + grant.apiIds.length, 0),
    [apiGrants],
  );
  const menuRows = useMemo(() => flattenMenuGrantRows(menus), [menus]);
  const apiRows = useMemo(() => buildApiGrantRows(apiResources), [apiResources]);
  const visibleRoles = useMemo(() => {
    const selectedRoleIdSet = new Set(selectedRoleIds);
    return normalRoles.filter((role) => selectedRoleIdSet.has(role.id));
  }, [normalRoles, selectedRoleIds]);
  const updateMenuGrants = (nextGrantMap: ResourceRoleGrantMap) => {
    setMenuRoleGrants(resourceRoleMapToMenuGrants(nextGrantMap, menuRoleGrants, normalRoles));
  };
  const updateApiGrants = (nextGrantMap: ResourceRoleGrantMap) => {
    setApiGrants(resourceRoleMapToApiGrants(nextGrantMap, normalRoles));
  };

  useEffect(() => {
    const validRoleIds = new Set(normalRoles.map((role) => role.id));
    if (!roleFilterInitializedRef.current) {
      roleFilterInitializedRef.current = true;
      setSelectedRoleIds(normalRoles.map((role) => role.id));
      return;
    }
    setSelectedRoleIds((previous) => previous.filter((roleId) => validRoleIds.has(roleId)));
  }, [normalRoles]);

  return (
    <section className="permission-page permission-menu-page">
      <div className="permission-grant-page">
        <div className="permission-grant-header">
          <div className="permission-grant-header__title">
            <strong>授权管理</strong>
          </div>
          <div className="permission-grant-header__meta">
            <span>角色：{normalRoles.length}</span>
            <span>菜单授权：{menuGrantCount}</span>
            <span>接口授权：{apiGrantCount}</span>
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
                  grantMap={menuGrantMap}
                  emptyText="暂无菜单资源。"
                  onChange={updateMenuGrants}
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
                  grantMap={apiGrantMap}
                  emptyText="暂无可授权的接口文件。"
                  onChange={updateApiGrants}
                />
              ),
            },
          ]}
        />
      </div>
    </section>
  );
}
