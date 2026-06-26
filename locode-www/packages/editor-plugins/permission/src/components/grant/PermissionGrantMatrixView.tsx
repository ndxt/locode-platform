import { useEffect, useMemo, useRef, useState } from 'react';
import { Tabs } from 'antd';
import type { PluginContext } from '@shenbi/editor-plugin-api';
import { usePermissionState } from '../permission-state';
import { collectMenuIds, filterDisplayableMenuTree } from '../role/role-utils';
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
  const [activeTab, setActiveTab] = useState<GrantMatrixTabKey>('menu');
  const [selectedRoleIds, setSelectedRoleIds] = useState<string[]>([]);
  const roleFilterInitializedRef = useRef(false);
  const menuGrantMap = useMemo(() => menuGrantsToResourceRoleMap(menuRoleGrants), [menuRoleGrants]);
  const apiGrantMap = useMemo(() => apiGrantsToResourceRoleMap(apiGrants), [apiGrants]);
  const displayMenus = useMemo(() => filterDisplayableMenuTree(menus), [menus]);
  const displayMenuIds = useMemo(() => new Set(collectMenuIds(displayMenus)), [displayMenus]);
  const menuGrantCount = useMemo(
    () => menuRoleGrants.filter((grant) => displayMenuIds.has(grant.menuId)).length,
    [displayMenuIds, menuRoleGrants],
  );
  const apiGrantCount = useMemo(
    () => apiGrants.reduce((total, grant) => total + grant.apiIds.length, 0),
    [apiGrants],
  );
  const menuRows = useMemo(() => flattenMenuGrantRows(displayMenus), [displayMenus]);
  const apiRows = useMemo(() => buildApiGrantRows(apiResources), [apiResources]);
  const visibleRoles = useMemo(() => {
    const selectedRoleIdSet = new Set(selectedRoleIds);
    return roles.filter((role) => selectedRoleIdSet.has(role.id));
  }, [roles, selectedRoleIds]);
  const updateMenuGrants = (nextGrantMap: ResourceRoleGrantMap) => {
    setMenuRoleGrants(resourceRoleMapToMenuGrants(nextGrantMap, menuRoleGrants, roles));
  };
  const updateApiGrants = (nextGrantMap: ResourceRoleGrantMap) => {
    setApiGrants(resourceRoleMapToApiGrants(nextGrantMap, roles));
  };

  useEffect(() => {
    roleFilterInitializedRef.current = false;
  }, [roles]);

  useEffect(() => {
    const validRoleIds = new Set(roles.map((role) => role.id));
    if (roles.length === 0) {
      setSelectedRoleIds([]);
      return;
    }
    if (!roleFilterInitializedRef.current) {
      roleFilterInitializedRef.current = true;
      setSelectedRoleIds(roles.map((role) => role.id));
      return;
    }
    setSelectedRoleIds((previous) => previous.filter((roleId) => validRoleIds.has(roleId)));
  }, [roles]);

  return (
    <section className="permission-page permission-menu-page">
      <div className="permission-grant-page">
        <div className="permission-grant-header">
          <div className="permission-grant-header__title">
            <strong>授权管理</strong>
          </div>
          <div className="permission-grant-header__meta">
            <span>角色：{roles.length}</span>
            <span>菜单授权：{menuGrantCount}</span>
            <span>接口授权：{apiGrantCount}</span>
          </div>
        </div>

        <GrantRoleFilter
          roles={roles}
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
