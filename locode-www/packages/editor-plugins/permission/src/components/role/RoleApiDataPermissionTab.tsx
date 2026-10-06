import { permissionText, usePermissionLocale } from '../../i18n';
import { useDisplayMessageState } from '@shenbi/i18n';
import { Button, Checkbox, Empty, Input, Modal, Tooltip, message as antdMessage } from 'antd';
import { Pencil, RotateCcw, Search } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { PluginContext } from '@shenbi/editor-plugin-api';
import { DataScopeEditForm } from '../datascope/DataScopeEditForm';
import { refreshDataScopeOptions, refreshPermissionRoleEditor } from '../permission-state';
import type {
  PermissionApiResource,
  PermissionMenuItem,
  PermissionMenuRoleGrant,
  PermissionDataScopeMode,
  PermissionDataScopeOption,
  PermissionDataScopeRecord,
  PermissionRole,
  PermissionRoleApiGrant,
  PermissionRoleDataScope,
} from '../../types';

interface RoleApiDataPermissionTabProps {
  context: PluginContext;
  active?: boolean;
  role: PermissionRole;
  menus: PermissionMenuItem[];
  menuRoleGrants: PermissionMenuRoleGrant[];
  apiResourcesLoaded: boolean;
  apiResources: PermissionApiResource[];
  apiGrants: PermissionRoleApiGrant[];
  dataScopes: PermissionRoleDataScope[];
  dataScopeOptions: PermissionDataScopeOption[];
  /** 数据范围选项加载失败的错误消息；非空时优先于空列表提示展示 */
  dataScopeOptionsError?: string;
  onRetryDataScopeOptions?: () => void;
  onOpenDataScopeDefinition?: (moduleId?: string) => void;
  onSave: (
    apiIds: string[],
    dataScopes: PermissionRoleDataScope[],
    menuIds: string[],
  ) => void | Promise<void>;
}

const DATA_SCOPE_MODES: Array<{
  label: string;
  value: PermissionDataScopeMode;
  description: string;
}> = [
  {
    get label() {
      return permissionText('allData');
    },
    value: 'all',
    get description() {
      return permissionText('explicitlySaveAllAllowingAccessToAllBusinessDataUnderAuthorizedAPIs');
    },
  },
  {
    get label() {
      return permissionText('RoleApiDataPermissionTabDisabled');
    },
    value: 'none',
    get description() {
      return permissionText('saveAnEmptyValueDataScopeFilteringIsDisabledForTheAPI');
    },
  },
  {
    get label() {
      return permissionText('selectedDataScopes');
    },
    value: 'scopes',
    get description() {
      return permissionText('selectScopesDefinedInThisApplicationMultipleScopesFormAUnion');
    },
  },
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
      scopeCodes: [],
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
      .map((scope) => [scope.apiId, { ...scope, scopeCodes: [...scope.scopeCodes] }]),
  );
}

export function RoleApiDataPermissionTab({
  context,
  active = true,
  role,
  menus,
  menuRoleGrants,
  apiResourcesLoaded,
  apiResources,
  apiGrants,
  dataScopes,
  dataScopeOptions,
  dataScopeOptionsError = '',
  onRetryDataScopeOptions,
  onOpenDataScopeDefinition,
  onSave,
}: RoleApiDataPermissionTabProps) {
  const locale = usePermissionLocale();
  const contextRef = useRef(context);
  contextRef.current = context;
  const backendRequest = context.backend?.request;
  const applicationId = context.backend?.applicationId;
  const topUnit = context.backend?.topUnit;
  const backendMode = Boolean(backendRequest && applicationId);
  const editorKey = `${topUnit}:${applicationId}:${role.code}`;
  const [refreshedKey, setRefreshedKey] = useState('');
  const [refreshing, setRefreshing] = useState(false);
  const [refreshError, setRefreshError] = useDisplayMessageState();
  const [saving, setSaving] = useState(false);
  const savingRef = useRef<string | null>(null);
  const refreshVersion = useRef(0);
  const refreshPermissions = useCallback(async () => {
    if (!backendMode || savingRef.current === role.code) return;
    const version = ++refreshVersion.current;
    setRefreshing(true);
    setRefreshedKey('');
    setRefreshError('');
    try {
      await refreshPermissionRoleEditor(contextRef.current, role.code);
      if (version === refreshVersion.current) setRefreshedKey(editorKey);
    } catch (error) {
      if (version === refreshVersion.current) {
        setRefreshError(() =>
          error instanceof Error
            ? error.message
            : permissionText('failedToLoadRolePermissionsRefreshAndRetry'),
        );
      }
    } finally {
      if (version === refreshVersion.current) setRefreshing(false);
    }
  }, [backendMode, backendRequest, editorKey, role.code]);
  useEffect(() => {
    if (active) void refreshPermissions();
    return () => {
      refreshVersion.current += 1;
    };
  }, [active, refreshPermissions]);
  const permissionsReady = !backendMode || refreshedKey === editorKey;
  const editingDisabled = saving || refreshing || !permissionsReady || !apiResourcesLoaded;
  const [checkedMenuIds, setCheckedMenuIds] = useState<Set<string>>(new Set());
  useEffect(() => {
    setCheckedMenuIds(
      new Set(
        menuRoleGrants
          .filter((grant) => grant.roleIds.includes(role.id))
          .map((grant) => grant.menuId),
      ),
    );
  }, [menuRoleGrants, role.id]);
  const modules = useMemo(() => {
    const flatten = (items: PermissionMenuItem[]): PermissionMenuItem[] =>
      items.flatMap((item) => [item, ...flatten(item.children ?? [])]);
    return new Map(flatten(menus).map((menu) => [menu.id, menu]));
  }, [menus]);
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
  /** 编辑中的数据范围记录 */
  const [editingScope, setEditingScope] = useState<PermissionDataScopeRecord | null>(null);
  /** 编辑表单弹窗是否打开 */
  const [editFormOpen, setEditFormOpen] = useState(false);
  const openEditForm = (optionItem: PermissionDataScopeOption) => {
    setEditingScope({
      optScopeCode: optionItem.code,
      scopeName: optionItem.name,
      moduleId: optionItem.moduleId ?? '',
      filterCondition: optionItem.filterCondition ?? '',
      scopeMemo: optionItem.memo ?? '',
    });
    setEditFormOpen(true);
  };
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
    for (const [id, menu] of modules) {
      if (!normalizedKeyword || menu.name.toLowerCase().includes(normalizedKeyword))
        groups.set(id, []);
    }
    for (const resource of filteredResources) {
      const id = resource.moduleId || '';
      groups.set(id, [...(groups.get(id) ?? []), resource]);
    }
    return [...groups.entries()];
  }, [filteredResources, modules, normalizedKeyword]);
  const selectedResource = useMemo(
    () => apiResources.find((resource) => resource.id === selectedApiId),
    [apiResources, selectedApiId],
  );
  const selectedScope = selectedApiId
    ? (dataScopeDrafts[selectedApiId] ?? getRoleDataScope(dataScopes, role.id, selectedApiId))
    : undefined;
  const scopeMode = selectedScope?.mode ?? 'all';
  const scopeCodes = selectedScope?.scopeCodes ?? [];
  const activeMode = DATA_SCOPE_MODES.find((option) => option.value === scopeMode);
  const selectedApiChecked = selectedApiId ? checkedApiIds.has(selectedApiId) : false;
  const optionsEditable = Boolean(selectedResource) && selectedApiChecked && !editingDisabled;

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

  const toggleScopeCode = (code: string) => {
    updateSelectedScope({
      scopeCodes: scopeCodes.includes(code)
        ? scopeCodes.filter((item) => item !== code)
        : [...scopeCodes, code],
    });
  };

  return (
    <div className="permission-role-api-layout">
      <div className="permission-role-api-panel">
        <div className="permission-role-tab-toolbar">
          <Input
            allowClear
            prefix={<Search size={14} />}
            placeholder={permissionText('searchAPIsPathsMethodsOrPermissionIdentifiers')}
            value={keyword}
            onChange={(event) => setKeyword(event.target.value)}
          />
          <span>{permissionText('selectedApis', { count: checkedApiIds.size })}</span>
          {backendMode && (
            <Tooltip title={permissionText('refreshPermissionsReloadSavedConfiguration')}>
              <Button
                size="small"
                aria-label={permissionText('refreshPermissions')}
                icon={<RotateCcw size={14} />}
                loading={refreshing}
                disabled={saving || refreshing}
                onClick={() => void refreshPermissions()}
              />
            </Tooltip>
          )}
        </div>
        <div className="permission-role-api-list">
          {refreshError && <p role="alert">{refreshError}</p>}
          {!apiResourcesLoaded && (
            <p role="alert">
              {permissionText('theAPIListIsIncompleteRefreshBeforeSavingPermissions')}
            </p>
          )}
          {groupedResources.length === 0 ? (
            <Empty
              description={permissionText(
                'RoleApiDataPermissionTabNoAPIFilesAvailableForAuthorization',
              )}
            />
          ) : null}
          {groupedResources.map(([group, resources]) => {
            const checkedCount = resources.filter((resource) =>
              checkedApiIds.has(resource.id),
            ).length;
            const checked = resources.length > 0 && checkedCount === resources.length;
            const indeterminate = checkedCount > 0 && !checked;
            return (
              <div key={group} className="permission-role-api-group">
                <div className="permission-role-api-group__head">
                  <Checkbox
                    aria-label={permissionText('selectAllAPIs')}
                    disabled={editingDisabled || resources.length === 0}
                    checked={checked}
                    indeterminate={indeterminate}
                    onChange={(event) => toggleGroup(resources, event.target.checked)}
                  />
                  <strong>
                    {modules.get(group)?.name || permissionText('uncategorizedModule')}
                  </strong>
                  <div>
                    {modules.get(group)?.visible && (
                      <Checkbox
                        disabled={editingDisabled}
                        checked={checkedMenuIds.has(group)}
                        onChange={(event) =>
                          setCheckedMenuIds((previous) => {
                            const next = new Set(previous);
                            if (event.target.checked) next.add(group);
                            else next.delete(group);
                            return next;
                          })
                        }
                      >
                        {permissionText('menuVisible')}
                      </Checkbox>
                    )}
                    <span>
                      {checkedCount}/{resources.length}
                    </span>
                  </div>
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
                          disabled={editingDisabled}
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
        <div className="permission-role-data-panel__title">
          {permissionText('dataScope')}
          {selectedResource ? ` - ${selectedResource.group}` : ''}
        </div>
        <div className="permission-role-data-panel__target">
          {selectedResource ? (
            <>
              <strong>{selectedResource.name}</strong>
              <span>{selectedResource.path}</span>
              {!selectedApiChecked ? (
                <em>{permissionText('unauthorizedDataScopesTakeEffectAfterSelectingTheAPI')}</em>
              ) : null}
            </>
          ) : (
            <span>{permissionText('selectAnAPI')}</span>
          )}
        </div>
        <div className="permission-role-data-options">
          {DATA_SCOPE_MODES.map((option) => (
            <div
              key={option.value}
              className={`permission-role-data-option ${
                scopeMode === option.value ? 'permission-role-data-option--selected' : ''
              }`}
            >
              <label className="permission-role-data-option__label">
                <input
                  type="radio"
                  name={`permission-data-scope-${role.id}`}
                  disabled={!optionsEditable}
                  checked={scopeMode === option.value}
                  onChange={() => updateSelectedScope({ mode: option.value, scopeCodes: [] })}
                />
                <span>
                  <strong>{option.label}</strong>
                  <em>{option.description}</em>
                </span>
              </label>
              {option.value === 'scopes' ? (
                <div className="permission-role-data-scope-list">
                  {dataScopeOptionsError ? (
                    <Empty
                      description={permissionText('loadScopeFailedWithReason', {
                        reason: dataScopeOptionsError,
                      })}
                    >
                      {onRetryDataScopeOptions ? (
                        <Button size="small" onClick={onRetryDataScopeOptions}>
                          {permissionText('retry')}
                        </Button>
                      ) : null}
                    </Empty>
                  ) : dataScopeOptions.length === 0 ? (
                    <Empty description={permissionText('thisApplicationHasNoDataScopes')}>
                      {onOpenDataScopeDefinition ? (
                        <Button
                          size="small"
                          onClick={() => onOpenDataScopeDefinition(selectedResource?.moduleId)}
                        >
                          {permissionText('defineScopes')}
                        </Button>
                      ) : null}
                    </Empty>
                  ) : (
                    dataScopeOptions.map((optionItem) => (
                      <div
                        key={optionItem.code}
                        className="permission-role-data-scope-item"
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          gap: 8,
                        }}
                      >
                        <Checkbox
                          disabled={!optionsEditable || scopeMode !== 'scopes'}
                          checked={scopeCodes.includes(optionItem.code)}
                          onChange={() => toggleScopeCode(optionItem.code)}
                          style={{ flex: 'auto' }}
                        >
                          <span title={optionItem.memo || optionItem.code}>{optionItem.name}</span>
                        </Checkbox>
                        <Tooltip title={permissionText('editDataScope')}>
                          <Button
                            type="text"
                            size="small"
                            disabled={!optionsEditable || scopeMode !== 'scopes'}
                            icon={<Pencil size={14} />}
                            aria-label={permissionText('editDataScope')}
                            onClick={() => openEditForm(optionItem)}
                          />
                        </Tooltip>
                      </div>
                    ))
                  )}
                </div>
              ) : null}
            </div>
          ))}
        </div>
        <div className="permission-role-data-notice">
          {scopeMode === 'scopes' && scopeCodes.length === 0
            ? permissionText('selectAtLeastOneScopeWhenUsingSelectedDataScopes')
            : permissionText(
                'multipleScopesFormAUnionAllDataAndDisabledAreEquivalentAtRuntimeNeither',
              )}
        </div>
        <div className="permission-role-data-summary">
          {permissionText('currentScope')}
          {activeMode?.label ?? permissionText('unknown')}
          {scopeMode === 'scopes' && scopeCodes.length > 0
            ? permissionText('scopeSelectedCount', { count: scopeCodes.length })
            : ''}
        </div>
        <Button
          type="primary"
          loading={saving}
          disabled={editingDisabled || (scopeMode === 'scopes' && scopeCodes.length === 0)}
          onClick={async () => {
            if (savingRef.current || editingDisabled) return;
            savingRef.current = role.code;
            setSaving(true);
            const nextApiIds = [...checkedApiIds];
            try {
              await onSave(
                nextApiIds,
                nextApiIds.map((apiId) => {
                  const scope =
                    dataScopeDrafts[apiId] ?? getRoleDataScope(dataScopes, role.id, apiId);
                  return {
                    roleId: role.id,
                    apiId,
                    mode: scope.mode,
                    scopeCodes: scope.mode === 'scopes' ? [...scope.scopeCodes] : [],
                  };
                }),
                [...checkedMenuIds],
              );
            } catch (error) {
              void antdMessage.error(
                error instanceof Error ? error.message : permissionText('failedToSavePermissions'),
              );
            } finally {
              savingRef.current = null;
              setSaving(false);
            }
          }}
        >
          {permissionText('saveFunctionalAndAPIPermissions')}
        </Button>

        <DataScopeEditForm
          context={context}
          open={editFormOpen}
          editing={editingScope}
          moduleId={editingScope?.moduleId ?? ''}
          onCancel={() => {
            setEditFormOpen(false);
            setEditingScope(null);
          }}
          onSaved={async () => {
            setEditFormOpen(false);
            setEditingScope(null);
            try {
              await refreshDataScopeOptions(context, true);
            } catch {
              void antdMessage.error(permissionText('dataScopeSavedButOptionsCouldNotBeRefreshed'));
            }
          }}
        />
      </div>
    </div>
  );
}
