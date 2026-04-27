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
  onSave: (apiIds: string[], dataScope: PermissionRoleDataScope) => void;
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
): PermissionRoleDataScope {
  return scopes.find((scope) => scope.roleId === roleId) ?? { roleId, mode: 'self', orgIds: [] };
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
  const [scopeMode, setScopeMode] = useState<PermissionDataScopeMode>(
    () => getRoleDataScope(dataScopes, role.id).mode,
  );
  const [scopeOrgIds, setScopeOrgIds] = useState<string[]>(
    () => getRoleDataScope(dataScopes, role.id).orgIds,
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
  const activeScope = DATA_SCOPE_OPTIONS.find((option) => option.value === scopeMode);

  useEffect(() => {
    const dataScope = getRoleDataScope(dataScopes, role.id);
    setCheckedApiIds(new Set(getRoleApiIds(apiGrants, role.id)));
    setScopeMode(dataScope.mode);
    setScopeOrgIds(dataScope.orgIds);
  }, [apiGrants, dataScopes, role.id]);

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
          {groupedResources.map(([group, resources]) => {
            const checkedCount = resources.filter((resource) =>
              checkedApiIds.has(resource.id),
            ).length;
            const checked = checkedCount === resources.length;
            const indeterminate = checkedCount > 0 && !checked;
            return (
              <div key={group} className="permission-role-api-group">
                <label className="permission-role-api-group__head">
                  <Checkbox
                    checked={checked}
                    indeterminate={indeterminate}
                    onChange={(event) => toggleGroup(resources, event.target.checked)}
                  />
                  <strong>{group}</strong>
                  <span>
                    {checkedCount}/{resources.length}
                  </span>
                </label>
                {resources.map((resource) => (
                  <label key={resource.id} className="permission-role-api-row">
                    <Checkbox
                      checked={checkedApiIds.has(resource.id)}
                      onChange={() => toggleApi(resource.id)}
                    />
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
                  </label>
                ))}
              </div>
            );
          })}
        </div>
      </div>

      <div className="permission-role-data-panel">
        <div className="permission-role-data-panel__title">数据范围</div>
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
                checked={scopeMode === option.value}
                onChange={() => setScopeMode(option.value)}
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
            disabled={scopeMode !== 'custom'}
            value={scopeOrgIds}
            options={orgOptions.map((org) => ({ label: org.name, value: org.id }))}
            placeholder="请选择机构"
            onChange={setScopeOrgIds}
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
          onClick={() =>
            onSave([...checkedApiIds], {
              roleId: role.id,
              mode: scopeMode,
              orgIds: scopeMode === 'custom' ? scopeOrgIds : [],
            })
          }
        >
          保存接口数据权限
        </Button>
      </div>
    </div>
  );
}
