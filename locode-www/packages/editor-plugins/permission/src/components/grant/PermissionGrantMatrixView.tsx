import { permissionText, usePermissionLocale } from '../../i18n';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Button, Tabs, Tooltip, message as antdMessage } from 'antd';
import { RotateCcw } from 'lucide-react';
import { getPluginCommandAccess, type PluginContext } from '@shenbi/editor-plugin-api';
import { PERMISSION_ROLE_COMMAND_IDS } from '../role/role-host-commands';
import type { PermissionRoleDataScope } from '../../types';
import {
  usePermissionState,
  refreshPermissionApiResources,
  refreshRoleApiPowerGrant,
} from '../permission-state';
import { collectMenuIds } from '../role/role-utils';
import { GrantMatrixTable } from './GrantMatrixTable';
import { GrantRoleFilter } from './GrantRoleFilter';
import {
  apiGrantsToResourceRoleMap,
  buildApiGrantRows,
  buildBusinessGrantRows,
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
  const locale = usePermissionLocale();
  const {
    roles,
    menus,
    apiResources,
    apiResourcesLoaded,
    menuRoleGrants,
    apiGrants,
    dataScopes,
    setMenuRoleGrants,
    setApiGrants,
  } = usePermissionState(context);
  const [activeTab, setActiveTab] = useState<GrantMatrixTabKey>('menu');
  const [selectedRoleIds, setSelectedRoleIds] = useState<string[]>([]);
  const roleFilterInitializedRef = useRef(false);
  const menuGrantMap = useMemo(() => menuGrantsToResourceRoleMap(menuRoleGrants), [menuRoleGrants]);
  const apiGrantMap = useMemo(() => apiGrantsToResourceRoleMap(apiGrants), [apiGrants]);
  const displayMenus = menus;
  const [expandedModuleIds, setExpandedModuleIds] = useState(() => new Set<string>());
  const [saving, setSaving] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const savingRef = useRef(false);
  const commandAccess = useMemo(() => getPluginCommandAccess(context), [context]);
  const backendReady = Boolean(context.backend?.request && context.backend?.applicationId);
  const disabledRoleIds = new Set(
    backendReady
      ? roles
          .filter((role) => !apiGrants.find((grant) => grant.roleId === role.id)?.fingerprint)
          .map((role) => role.id)
      : [],
  );
  const displayMenuIds = useMemo(() => new Set(collectMenuIds(displayMenus)), [displayMenus]);
  const menuGrantCount = useMemo(
    () => menuRoleGrants.filter((grant) => displayMenuIds.has(grant.menuId)).length,
    [displayMenuIds, menuRoleGrants],
  );
  const apiGrantCount = useMemo(
    () => apiGrants.reduce((total, grant) => total + grant.apiIds.length, 0),
    [apiGrants],
  );
  const menuRows = useMemo(
    () => buildBusinessGrantRows(displayMenus, apiResources, expandedModuleIds),
    [displayMenus, apiResources, expandedModuleIds],
  );
  const apiRows = useMemo(() => buildApiGrantRows(apiResources), [apiResources]);
  const visibleRoles = useMemo(() => {
    const selectedRoleIdSet = new Set(selectedRoleIds);
    return roles.filter((role) => selectedRoleIdSet.has(role.id));
  }, [roles, selectedRoleIds]);
  const updateGrants = async (
    kind: 'menu' | 'api',
    nextGrantMap: ResourceRoleGrantMap,
    roleId: string,
  ) => {
    if (savingRef.current) return;
    if (!backendReady) {
      if (kind === 'menu')
        setMenuRoleGrants(resourceRoleMapToMenuGrants(nextGrantMap, menuRoleGrants, roles));
      else setApiGrants(resourceRoleMapToApiGrants(nextGrantMap, roles));
      return;
    }
    if (!commandAccess.canExecute() || !apiResourcesLoaded || disabledRoleIds.has(roleId)) {
      antdMessage.warning(permissionText('thePermissionListIsIncompleteRefreshAndRetry'));
      return;
    }
    savingRef.current = true;
    setSaving(true);
    try {
      const menuMap = kind === 'menu' ? nextGrantMap : menuGrantMap;
      const apiMap = kind === 'api' ? nextGrantMap : apiGrantMap;
      const apiIds = [...apiMap].filter(([, ids]) => ids.has(roleId)).map(([id]) => id);
      const nextScopes: PermissionRoleDataScope[] = apiIds.map(
        (apiId) =>
          dataScopes.find((scope) => scope.roleId === roleId && scope.apiId === apiId) ?? {
            roleId,
            apiId,
            mode: 'all',
            scopeCodes: [],
          },
      );
      await commandAccess.execute(PERMISSION_ROLE_COMMAND_IDS.saveApiDataPermissions, {
        roleId,
        apiIds,
        dataScopes: nextScopes,
        menuIds: [...menuMap].filter(([, ids]) => ids.has(roleId)).map(([id]) => id),
      });
    } catch (error) {
      antdMessage.error(
        error instanceof Error ? error.message : permissionText('failedToSavePermissionsRetry'),
      );
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  };
  const updateMenuGrants = (map: ResourceRoleGrantMap, roleId: string) => {
    void updateGrants('menu', map, roleId);
  };
  const updateApiGrants = (map: ResourceRoleGrantMap, roleId: string) => {
    void updateGrants('api', map, roleId);
  };
  const refresh = async () => {
    if (savingRef.current) return;
    savingRef.current = true;
    setRefreshing(true);
    try {
      await refreshPermissionApiResources(context);
      if (backendReady) {
        const results = await Promise.allSettled(
          roles.map((role) => refreshRoleApiPowerGrant(context, role.code)),
        );
        if (results.some((result) => result.status === 'rejected'))
          antdMessage.error(permissionText('someRolePermissionsCouldNotBeLoadedRefreshAndRetry'));
      }
    } finally {
      savingRef.current = false;
      setRefreshing(false);
    }
  };

  useEffect(() => {
    roleFilterInitializedRef.current = false;
  }, [context.backend?.applicationId, context.backend?.topUnit]);

  useEffect(() => {
    const validRoleIds = new Set(roles.map((role) => role.id));
    if (roles.length === 0) {
      setSelectedRoleIds([]);
      return;
    }
    if (!roleFilterInitializedRef.current) {
      roleFilterInitializedRef.current = true;
      setSelectedRoleIds(
        roles
          .filter((role) => role.kind !== 'anonymous' && role.kind !== 'public')
          .map((role) => role.id),
      );
      return;
    }
    setSelectedRoleIds((previous) => previous.filter((roleId) => validRoleIds.has(roleId)));
  }, [roles, context.backend?.applicationId, context.backend?.topUnit]);

  return (
    <section className="permission-page permission-menu-page">
      <div className="permission-grant-page">
        <div className="permission-grant-header">
          <div className="permission-grant-header__title">
            <strong>{permissionText('permissionManagement')}</strong>
          </div>
          <div className="permission-grant-header__meta">
            <Tooltip title={permissionText('refreshPermissions')}>
              <Button
                size="small"
                aria-label={permissionText('refreshPermissions')}
                icon={<RotateCcw size={14} />}
                disabled={saving || refreshing}
                loading={refreshing}
                onClick={() => void refresh()}
              />
            </Tooltip>
            <span>
              {permissionText('role')}
              {roles.length}
            </span>
            <span>
              {permissionText('modulePermissions')}
              {menuGrantCount}
            </span>
            <span>
              {permissionText('aPIPermissions')}
              {apiGrantCount}
            </span>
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
              get label() {
                return permissionText('menuPermissions');
              },
              children: (
                <GrantMatrixTable
                  rows={menuRows}
                  roles={visibleRoles}
                  grantMap={menuGrantMap}
                  resourceLabel={permissionText('businessModules')}
                  apiGrantMap={apiGrantMap}
                  onApiChange={updateApiGrants}
                  expandedModuleIds={expandedModuleIds}
                  onToggleModule={(id) =>
                    setExpandedModuleIds((previous) => {
                      const next = new Set(previous);
                      if (next.has(id)) next.delete(id);
                      else next.add(id);
                      return next;
                    })
                  }
                  disabled={
                    saving ||
                    refreshing ||
                    (backendReady && (!apiResourcesLoaded || !commandAccess.canExecute()))
                  }
                  disabledRoleIds={disabledRoleIds}
                  emptyText={permissionText('noBusinessModules')}
                  onChange={updateMenuGrants}
                />
              ),
            },
            {
              key: 'api',
              get label() {
                return permissionText('PermissionGrantMatrixViewAPIPermissions');
              },
              children: (
                <GrantMatrixTable
                  rows={apiRows}
                  roles={visibleRoles}
                  grantMap={apiGrantMap}
                  disabled={
                    saving ||
                    refreshing ||
                    (backendReady && (!apiResourcesLoaded || !commandAccess.canExecute()))
                  }
                  disabledRoleIds={disabledRoleIds}
                  emptyText={permissionText('noAPIFilesAvailableForAuthorization')}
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
