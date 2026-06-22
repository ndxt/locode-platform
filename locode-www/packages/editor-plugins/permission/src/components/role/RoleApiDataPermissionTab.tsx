import { Button, Checkbox, Input, Select } from 'antd';
import { Search } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import type {
  PermissionApiResource,
  PermissionDataScopeMode,
  PermissionOrgOption,
  PermissionRole,
  PermissionRoleApiGrant,
  PermissionRoleDataScope,
} from '../../types';

interface RoleApiDataPermissionTabProps {
  role: PermissionRole;
  apiResources: PermissionApiResource[];
  apiGrants: PermissionRoleApiGrant[];
  dataScopes: PermissionRoleDataScope[];
  orgOptions: PermissionOrgOption[];
  onSave: (apiIds: string[], dataScopes: PermissionRoleDataScope[]) => void | Promise<void>;
}

const DATA_SCOPE_OPTIONS: Array<{
  label: string;
  value: PermissionDataScopeMode;
  description: string;
}> = [
  { label: '全部数据', value: 'all', description: '可访问授权接口下的全部业务数据。' },
  { label: '本机构', value: 'org', description: '仅访问当前用户所在机构数据。' },
  { label: '本机构及下级', value: 'org-and-children', description: '访问当前机构及下级机构数据。' },
  { label: '仅本人', value: 'self', description: '仅访问当前用户本人相关数据。' },
  { label: '自定义机构', value: 'custom', description: '访问选定机构的数据范围。' },
];

function getRoleApiIds(grants: PermissionRoleApiGrant[], roleId: string): string[] {
  return grants.find((grant) => grant.roleId === roleId)?.apiIds ?? [];
}

function getRoleDataScope(
  scopes: PermissionRoleDataScope[],
  roleId: string,
  apiId: string,
): PermissionRoleDataScope {
  return (
    scopes.find((scope) => scope.roleId === roleId && scope.apiId === apiId) ?? {
      roleId,
      apiId,
      mode: 'all',
      orgIds: [],
    }
  );
}

function buildRoleDataScopeDrafts(
  scopes: PermissionRoleDataScope[],
  roleId: string,
): Record<string, PermissionRoleDataScope> {
  return Object.fromEntries(
    scopes
      .filter((scope) => scope.roleId === roleId)
      .map((scope) => [scope.apiId, { ...scope, orgIds: [...scope.orgIds] }]),
  );
}

export function RoleApiDataPermissionTab({
  role,
  apiResources,
  apiGrants,
  dataScopes,
  orgOptions,
  onSave,
}: RoleApiDataPermissionTabProps) {
  const [keyword, setKeyword] = useState('');
  const [checkedApiIds, setCheckedApiIds] = useState<Set<string>>(
    () => new Set(getRoleApiIds(apiGrants, role.id)),
  );
  const [selectedApiId, setSelectedApiId] = useState(
    () => getRoleApiIds(apiGrants, role.id)[0] ?? apiResources[0]?.id ?? '',
  );
  const [dataScopeDrafts, setDataScopeDrafts] = useState<Record<string, PermissionRoleDataScope>>(
    () => buildRoleDataScopeDrafts(dataScopes, role.id),
  );
  const normalizedKeyword = keyword.trim().toLowerCase();
  const filteredResources = useMemo(
    () =>
      apiResources.filter((resource) => {
        if (!normalizedKeyword) {
          return true;
        }
        return [resource.name, resource.group, resource.path, resource.method, resource.permission]
          .join(' ')
          .toLowerCase()
          .includes(normalizedKeyword);
      }),
    [apiResources, normalizedKeyword],
  );
  const groupedResources = useMemo(() => {
    const groups = new Map<string, PermissionApiResource[]>();
    for (const resource of filteredResources) {
      groups.set(resource.group, [...(groups.get(resource.group) ?? []), resource]);
    }
    return [...groups.entries()];
  }, [filteredResources]);
  const selectedResource = useMemo(
    () => apiResources.find((resource) => resource.id === selectedApiId),
    [apiResources, selectedApiId],
  );
  const selectedScope = selectedApiId
    ? (dataScopeDrafts[selectedApiId] ?? getRoleDataScope(dataScopes, role.id, selectedApiId))
    : undefined;
  const scopeMode = selectedScope?.mode ?? 'all';
  const scopeOrgIds = selectedScope?.orgIds ?? [];
  const activeScope = DATA_SCOPE_OPTIONS.find((option) => option.value === scopeMode);
  const selectedApiChecked = selectedApiId ? checkedApiIds.has(selectedApiId) : false;

  useEffect(() => {
    const roleApiIds = getRoleApiIds(apiGrants, role.id);
    const validApiIds = new Set(apiResources.map((resource) => resource.id));
    const checkedIds = roleApiIds.filter((apiId) => validApiIds.has(apiId));
    setCheckedApiIds(new Set(checkedIds));
    setDataScopeDrafts(buildRoleDataScopeDrafts(dataScopes, role.id));
    setSelectedApiId((previous) => {
      if (previous && apiResources.some((resource) => resource.id === previous)) {
        return previous;
      }
      return checkedIds[0] ?? apiResources[0]?.id ?? '';
    });
  }, [apiGrants, apiResources, dataScopes, role.id]);

  const toggleApi = (apiId: string) => {
    setCheckedApiIds((previous) => {
      const next = new Set(previous);
      if (next.has(apiId)) {
        next.delete(apiId);
      } else {
        next.add(apiId);
      }
      return next;
    });
  };

  const toggleGroup = (resources: PermissionApiResource[], checked: boolean) => {
    setCheckedApiIds((previous) => {
      const next = new Set(previous);
      for (const resource of resources) {
        if (checked) {
          next.add(resource.id);
        } else {
          next.delete(resource.id);
        }
      }
      return next;
    });
  };

  const updateSelectedScope = (patch: Partial<PermissionRoleDataScope>) => {
    if (!selectedApiId) {
      return;
    }
    setDataScopeDrafts((previous) => {
      const current =
        previous[selectedApiId] ?? getRoleDataScope(dataScopes, role.id, selectedApiId);
      return {
        ...previous,
        [selectedApiId]: {
          ...current,
          ...patch,
          roleId: role.id,
          apiId: selectedApiId,
        },
      };
    });
  };

  return (
    <div className="permission-role-api-layout">
      <div className="permission-role-api-panel">
        <div className="permission-role-tab-toolbar">
          <Input
            allowClear
            prefix={<Search size={14} />}
            placeholder="搜索接口、路径、方法或权限标识"
            value={keyword}
            onChange={(event) => setKeyword(event.target.value)}
          />
          <span>已选 {checkedApiIds.size} 个接口</span>
        </div>
        <div className="permission-role-api-list">
          {groupedResources.length === 0 ? (
            <div className="permission-role-empty">没有可授权的接口文件。</div>
          ) : null}
          {groupedResources.map(([group, resources]) => {
            const checkedCount = resources.filter((resource) =>
              checkedApiIds.has(resource.id),
            ).length;
            const checked = checkedCount === resources.length;
            const indeterminate = checkedCount > 0 && !checked;
            return (
              <div key={group} className="permission-role-api-group">
                <div className="permission-role-api-group__head">
                  <Checkbox
                    checked={checked}
                    indeterminate={indeterminate}
                    onChange={(event) => toggleGroup(resources, event.target.checked)}
                  />
                  <strong>{group}</strong>
                  <span>
                    {checkedCount}/{resources.length}
                  </span>
                </div>
                {resources.map((resource) => {
                  const selected = selectedApiId === resource.id;
                  return (
                    <div
                      key={resource.id}
                      role="button"
                      tabIndex={0}
                      className={`permission-role-api-row ${
                        selected ? 'permission-role-api-row--selected' : ''
                      }`}
                      onClick={() => setSelectedApiId(resource.id)}
                      onKeyDown={(event) => {
                        if (event.key === 'Enter') {
                          setSelectedApiId(resource.id);
                        }
                      }}
                    >
                      <span
                        onClick={(event) => event.stopPropagation()}
                        onKeyDown={(event) => event.stopPropagation()}
                      >
                        <Checkbox
                          checked={checkedApiIds.has(resource.id)}
                          onChange={() => toggleApi(resource.id)}
                        />
                      </span>
                      <span
                        className={`permission-api-method permission-api-method--${resource.method}`}
                      >
                        {resource.method}
                      </span>
                      <span className="permission-role-api-row__name">{resource.name}</span>
                      <span className="permission-role-api-row__path">{resource.path}</span>
                      <span className="permission-role-api-row__permission">
                        {resource.permission}
                      </span>
                    </div>
                  );
                })}
              </div>
            );
          })}
        </div>
      </div>

      <div className="permission-role-data-panel">
        <div className="permission-role-data-panel__title">数据范围</div>
        <div className="permission-role-data-panel__target">
          {selectedResource ? (
            <>
              <strong>{selectedResource.name}</strong>
              <span>{selectedResource.path}</span>
              {!selectedApiChecked ? <em>未授权，勾选接口后数据范围生效</em> : null}
            </>
          ) : (
            <span>请选择接口</span>
          )}
        </div>
        <div className="permission-role-data-options">
          {DATA_SCOPE_OPTIONS.map((option) => (
            <label
              key={option.value}
              className={`permission-role-data-option ${
                scopeMode === option.value ? 'permission-role-data-option--selected' : ''
              }`}
            >
              <input
                type="radio"
                name={`permission-data-scope-${role.id}`}
                disabled={!selectedResource || !selectedApiChecked}
                checked={scopeMode === option.value}
                onChange={() => updateSelectedScope({ mode: option.value, orgIds: [] })}
              />
              <span>
                <strong>{option.label}</strong>
                <em>{option.description}</em>
              </span>
            </label>
          ))}
        </div>
        <div className="permission-role-data-custom">
          <span>自定义机构</span>
          <Select
            mode="multiple"
            disabled={!selectedResource || !selectedApiChecked || scopeMode !== 'custom'}
            value={scopeOrgIds}
            options={orgOptions.map((org) => ({ label: org.name, value: org.id }))}
            placeholder="请选择机构"
            onChange={(orgIds) => updateSelectedScope({ orgIds })}
          />
        </div>
        <div className="permission-role-data-summary">
          当前范围：{activeScope?.label ?? '仅本人'}
          {scopeMode === 'custom' && scopeOrgIds.length > 0
            ? `，已选 ${scopeOrgIds.length} 个机构`
            : ''}
        </div>
        <Button
          type="primary"
          onClick={() => {
            const nextApiIds = [...checkedApiIds];
            onSave(
              nextApiIds,
              nextApiIds.map((apiId) => {
                const scope =
                  dataScopeDrafts[apiId] ?? getRoleDataScope(dataScopes, role.id, apiId);
                return {
                  roleId: role.id,
                  apiId,
                  mode: scope.mode,
                  orgIds: scope.mode === 'custom' ? scope.orgIds : [],
                };
              }),
            );
          }}
        >
          保存接口数据权限
        </Button>
      </div>
    </div>
  );
}
