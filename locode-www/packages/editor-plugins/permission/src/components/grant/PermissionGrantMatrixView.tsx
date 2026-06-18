import { useEffect, useMemo, useRef, useState } from 'react';
import { Spin, Tabs } from 'antd';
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
import type { PermissionRole } from '../../types';

interface PermissionGrantMatrixViewProps {
  context: PluginContext;
}

type GrantMatrixTabKey = 'menu' | 'api';

const AUTHORIZATION_ROLE_LIST_COMMAND = 'locode.admin.authorization.list';

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function pickString(record: Record<string, unknown>, keys: string[]): string {
  for (const key of keys) {
    const value = record[key];
    if (typeof value === 'string' && value.trim()) {
      return value.trim();
    }
    if (typeof value === 'number') {
      return String(value);
    }
  }
  return '';
}

function getPayloadRows(payload: unknown): Record<string, unknown>[] {
  if (Array.isArray(payload)) {
    return payload.filter(isRecord);
  }
  if (!isRecord(payload)) {
    return [];
  }
  for (const key of ['rows', 'objList', 'list', 'items', 'data']) {
    const value = payload[key];
    if (Array.isArray(value)) {
      return value.filter(isRecord);
    }
    if (isRecord(value)) {
      const nestedRows = getPayloadRows(value);
      if (nestedRows.length > 0) {
        return nestedRows;
      }
    }
  }
  return [];
}

function normalizeBackendRole(
  row: Record<string, unknown>,
  index: number,
): PermissionRole | undefined {
  const code = pickString(row, ['roleCode', 'code', 'id']);
  const name = pickString(row, ['roleName', 'name', 'label']);
  if (!code && !name) {
    return undefined;
  }
  const roleType = pickString(row, ['roleType', 'type']);
  return {
    id: code || name,
    code: code || name,
    name: name || code,
    kind: roleType === 'F' ? 'public' : 'normal',
    status: pickString(row, ['roleStatus', 'status']) === 'F' ? 'disabled' : 'enabled',
    description: pickString(row, ['roleDesc', 'description', 'desc']),
    remark: pickString(row, ['remark']),
    order: Number(row.roleOrder ?? row.order ?? index + 1),
    userIds: [],
  };
}

export function PermissionGrantMatrixView({ context }: PermissionGrantMatrixViewProps) {
  const { roles, menus, apiResources, menuRoleGrants, apiGrants, setMenuRoleGrants, setApiGrants } =
    usePermissionState(context);
  const [backendRoles, setBackendRoles] = useState<PermissionRole[] | undefined>();
  const [loadingRoles, setLoadingRoles] = useState(false);
  const [roleLoadError, setRoleLoadError] = useState('');
  const hasBackendRoleSource = Boolean(context.commands?.execute && context.backend?.topUnit?.trim());
  const effectiveRoles = hasBackendRoleSource ? (backendRoles ?? []) : roles;
  const normalRoles = useMemo(
    () => effectiveRoles.filter((role) => role.kind === 'normal'),
    [effectiveRoles],
  );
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
    const topUnit = context.backend?.topUnit?.trim();
    if (!context.commands?.execute || !topUnit) {
      return;
    }
    let cancelled = false;
    roleFilterInitializedRef.current = false;
    setBackendRoles(undefined);
    setLoadingRoles(true);
    setRoleLoadError('');
    void Promise.resolve(
      context.commands.execute(AUTHORIZATION_ROLE_LIST_COMMAND, {
        topUnit,
        pageSize: -1,
      }),
    )
      .then((payload) => {
        if (cancelled) {
          return;
        }
        const nextRoles = getPayloadRows(payload)
          .map(normalizeBackendRole)
          .filter((role): role is PermissionRole => Boolean(role));
        setBackendRoles(nextRoles);
      })
      .catch((error: unknown) => {
        if (cancelled) {
          return;
        }
        setBackendRoles([]);
        setRoleLoadError(error instanceof Error ? error.message : '加载角色数据失败');
      })
      .finally(() => {
        if (!cancelled) {
          setLoadingRoles(false);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [context.backend?.topUnit, context.commands]);

  useEffect(() => {
    const validRoleIds = new Set(normalRoles.map((role) => role.id));
    if (normalRoles.length === 0) {
      setSelectedRoleIds([]);
      return;
    }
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
        {roleLoadError ? (
          <div className="permission-grant-role-filter__empty">{roleLoadError}</div>
        ) : null}

        <Spin spinning={loadingRoles}>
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
        </Spin>
      </div>
    </section>
  );
}
