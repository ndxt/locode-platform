import { createDisplayError } from '@shenbi/i18n/core';
import { adminText, useAdminLocale } from '../i18n';
import {
  App,
  Button,
  DatePicker,
  Input,
  Popconfirm,
  Select,
  Spin,
  Table,
  Tabs,
  Tooltip,
  Tree,
  type TableColumnsType,
  type TreeProps,
} from 'antd';
import { Check, Copy, Pencil, Plus, Search, Trash2, X } from 'lucide-react';
import dayjs from 'dayjs';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ResizableSplitPane } from '@shenbi/editor-ui';
import { getPluginBackendAccess } from '@shenbi/editor-plugin-api';
import { invokeAdminHostAction } from '../admin-host';
import {
  copyAdminText,
  createAdminLocalCache,
  getAdminCopyTooltip,
  getAdminInputEventValue,
  getAdminPluginContextCacheKey,
} from '../admin-utils';
import { AdminUsersBlock } from '../block/AdminUsersBlock';
import type {
  AdminAuthorizationAppOption,
  AdminAuthorizationFilters,
  AdminAuthorizationPowerNode,
  AdminAuthorizationRoleDraftValues,
  AdminAuthorizationRoleRow,
  AdminAuthorizationRoleUserDraftValues,
  AdminAuthorizationRoleUserRow,
  AdminAuthorizationViewProps,
  AdminUserOption,
} from '../types';

const NEW_ROLE_KEY = '__new_role__';
const NEW_ROLE_USER_KEY = '__new_role_user__';
const TENANT_ROLE_APPLICATION_ID = '';
const roleDisplayPriority = new Map([
  ['public', 0],
  ['anonymous', 1],
]);

const INITIAL_FILTERS: AdminAuthorizationFilters = {
  roleName: '',
  applicationId: '',
};
const STRICT_MODE_BOOTSTRAP_CACHE_TTL_MS = 1200;

const authorizationAppOptionsCache = createAdminLocalCache<AdminAuthorizationAppOption[]>(
  STRICT_MODE_BOOTSTRAP_CACHE_TTL_MS,
);
const authorizationUserOptionsCache = createAdminLocalCache<AdminUserOption[]>(
  STRICT_MODE_BOOTSTRAP_CACHE_TTL_MS,
);
const authorizationRoleListCache = createAdminLocalCache<Record<string, unknown>[]>(
  STRICT_MODE_BOOTSTRAP_CACHE_TTL_MS,
);
const authorizationPermissionTreeCache = createAdminLocalCache<AdminAuthorizationPowerNode[]>(
  STRICT_MODE_BOOTSTRAP_CACHE_TTL_MS,
);

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function unwrapPayload(value: unknown): unknown {
  if (isRecord(value) && Object.prototype.hasOwnProperty.call(value, 'code')) {
    return value.data;
  }
  return value;
}

function extractRows(value: unknown): Record<string, unknown>[] {
  const payload = unwrapPayload(value);
  if (Array.isArray(payload)) return payload.filter(isRecord);
  if (!isRecord(payload)) return [];
  for (const key of ['rows', 'objList', 'list', 'records', 'data']) {
    const rows = payload[key];
    if (Array.isArray(rows)) return rows.filter(isRecord);
  }
  return [];
}

function pickString(record: Record<string, unknown> | undefined, key: string): string {
  const value = record?.[key];
  return typeof value === 'string'
    ? value
    : value === undefined || value === null
      ? ''
      : String(value);
}

function normalizeRole(
  value: unknown,
  appMap: Map<string, string>,
): AdminAuthorizationRoleRow | undefined {
  if (!isRecord(value)) return undefined;
  const roleCode = pickString(value, 'roleCode').trim();
  if (!roleCode) return undefined;
  const applicationId =
    pickString(value, 'roleType') === 'S' ? pickString(value, 'applicationId').trim() : '';
  return {
    id: roleCode,
    key: roleCode,
    roleCode,
    roleName: pickString(value, 'roleName').trim(),
    applicationId,
    appName:
      pickString(value, 'appName').trim() ||
      appMap.get(applicationId) ||
      (applicationId === TENANT_ROLE_APPLICATION_ID ? adminText('tenantRoles') : applicationId),
    roleDesc: pickString(value, 'roleDesc').trim(),
    roleType: pickString(value, 'roleType').trim(),
    raw: { ...value },
  };
}

function normalizeRoleUsers(value: unknown): AdminAuthorizationRoleUserRow[] {
  return extractRows(value)
    .map((row): AdminAuthorizationRoleUserRow | undefined => {
      const userCode = pickString(row, 'userCode').trim();
      if (!userCode) return undefined;
      return {
        id: userCode,
        key: userCode,
        userCode,
        userName: pickString(row, 'userName').trim(),
        loginName: pickString(row, 'loginName').trim(),
        obtainDate: pickString(row, 'obtainDate').trim() || undefined,
        secedeDate: pickString(row, 'secedeDate').trim() || undefined,
        changeDesc: pickString(row, 'changeDesc').trim() || undefined,
      };
    })
    .filter((row): row is AdminAuthorizationRoleUserRow => Boolean(row));
}

function readTreeKey(value: unknown, fallback: string): string {
  const key = String(value ?? '').trim();
  return key || fallback;
}

function normalizePermissionTree(
  value: unknown,
  generations: Record<string, string | undefined>,
): AdminAuthorizationPowerNode[] {
  const rows = extractRows(value);
  const collectPermissionChildren = (node: Record<string, unknown>): Record<string, unknown>[] => {
    const nextChildren: Record<string, unknown>[] = [];
    for (const key of ['modules', 'children', 'optApis']) {
      const items = node[key];
      if (Array.isArray(items)) {
        nextChildren.push(...items.filter(isRecord));
      }
    }
    return nextChildren;
  };
  const walk = (
    nodes: Record<string, unknown>[],
    parentKey: string,
    parentApplicationId?: string,
  ): AdminAuthorizationPowerNode[] =>
    nodes.map((node, index) => {
      const children = collectPermissionChildren(node);
      const applicationId = pickString(node, 'applicationId') || parentApplicationId;
      const key = readTreeKey(
        node.optApiId ?? node.moduleId ?? node.applicationId ?? node.key,
        `${parentKey}-${index}`,
      );
      return {
        ...node,
        key,
        title:
          pickString(node, 'optName') ||
          pickString(node, 'moduleName') ||
          pickString(node, 'appName') ||
          key,
        checkable: Boolean(node.optApiId),
        optApiId: pickString(node, 'optApiId') || undefined,
        moduleId: pickString(node, 'moduleId') || undefined,
        applicationId,
        expectedGeneration: applicationId ? generations[applicationId] : undefined,
        children: children.length ? walk(children, key, applicationId) : undefined,
      };
    });
  return walk(rows, 'permission');
}

function markPermissionParents(
  nodes: AdminAuthorizationPowerNode[],
  selectedIds: Set<string>,
): AdminAuthorizationPowerNode[] {
  return nodes.map((node) => {
    const children = node.children?.length ? markPermissionParents(node.children, selectedIds) : [];
    const hasSelectedChild = children.some(
      (child) => child.isBlue || selectedIds.has(String(child.optApiId ?? child.key)),
    );
    return {
      ...node,
      isBlue: !node.optApiId && hasSelectedChild,
      children: children.length ? children : undefined,
    };
  });
}

function isRoleLocked(row: AdminAuthorizationRoleRow): boolean {
  return ['F', 'G'].includes(row.roleType);
}

function getRoleOperationDisabledReason(
  row: AdminAuthorizationRoleRow,
  editingRoleKey: string,
): string | null {
  if (editingRoleKey && editingRoleKey !== row.key) {
    return adminText('finishEditingTheCurrentRoleFirst');
  }
  if (isRoleLocked(row)) {
    return adminText('builtInSystemRolesCannotBeModified');
  }
  return null;
}

function buildRoleDraft(row?: AdminAuthorizationRoleRow | null): AdminAuthorizationRoleDraftValues {
  return {
    expectedGenerations: row?.raw.expectedGenerations,
    expectedGeneration: row?.raw.expectedGeneration,
    roleCode: row?.roleCode ?? '',
    roleName: row?.roleName ?? '',
    applicationId: row?.applicationId ?? '',
    roleDesc: row?.roleDesc ?? '',
  };
}

function formatDateRange(obtainDate?: string, secedeDate?: string): string {
  if (obtainDate && secedeDate) return `${obtainDate} ~ ${secedeDate}`;
  return obtainDate || secedeDate || '-';
}

function buildRoleUserDraft(
  row?: AdminAuthorizationRoleUserRow | null,
): AdminAuthorizationRoleUserDraftValues {
  return {
    userCode: row?.userCode ?? '',
    userName: row?.userName ?? '',
    loginName: row?.loginName ?? '',
    obtainDate: row?.obtainDate ?? '',
    secedeDate: row?.secedeDate ?? '',
    changeDesc: row?.changeDesc ?? '',
  };
}

function buildRoleUserOptionLabel(value: Record<string, unknown>): string {
  const userName = pickString(value, 'userName').trim();
  const loginName = pickString(value, 'loginName').trim();
  const userCode = pickString(value, 'userCode').trim();
  const displayName = userName || userCode;
  return `${displayName}（${loginName || userCode}）`;
}

function buildRolePayload(
  values: AdminAuthorizationRoleDraftValues,
  row?: AdminAuthorizationRoleRow | null,
): Record<string, unknown> {
  const applicationId = values.applicationId.trim();
  return {
    ...(row?.raw ?? {}),
    ...(values.roleCode.trim() ? { roleCode: values.roleCode.trim() } : {}),
    roleName: values.roleName.trim(),
    applicationId,
    roleDesc: values.roleDesc.trim(),
    roleType: row?.roleType || (applicationId === TENANT_ROLE_APPLICATION_ID ? 'D' : 'S'),
    expectedGeneration: values.expectedGeneration,
    expectedGenerations: values.expectedGenerations,
  };
}

function getAuthorizationCacheScope(
  pluginContext: AdminAuthorizationViewProps['pluginContext'],
  pageModule: AdminAuthorizationViewProps['pageModule'],
): string {
  return `${getAdminPluginContextCacheKey(pluginContext)}::${pageModule.hostNamespace}`;
}

function getAuthorizationRoleListCacheKey(
  cacheScope: string,
  topUnit: string | undefined,
  filters: AdminAuthorizationFilters,
): string {
  return `${cacheScope}::roles::${topUnit ?? ''}::${filters.roleName.trim()}::${filters.applicationId.trim()}`;
}

export function AdminAuthorizationView({
  pageModule,
  pluginContext,
  runtimeContext,
}: AdminAuthorizationViewProps) {
  const locale = useAdminLocale();
  const { message } = App.useApp();
  const topUnit = runtimeContext?.topUnit;
  const [filters, setFilters] = useState<AdminAuthorizationFilters>(INITIAL_FILTERS);
  const [filtersDraft, setFiltersDraft] = useState<AdminAuthorizationFilters>(INITIAL_FILTERS);
  const [appOptions, setAppOptions] = useState<AdminAuthorizationAppOption[]>([
    { value: TENANT_ROLE_APPLICATION_ID, label: adminText('tenantRoles') },
  ]);
  const [userOptions, setUserOptions] = useState<AdminUserOption[]>([]);
  const [roles, setRoles] = useState<AdminAuthorizationRoleRow[]>([]);
  const [selectedRoleCode, setSelectedRoleCode] = useState('');
  const [roleDrafts, setRoleDrafts] = useState<Record<string, AdminAuthorizationRoleDraftValues>>(
    {},
  );
  const [editingRoleKey, setEditingRoleKey] = useState('');
  const [roleUsers, setRoleUsers] = useState<AdminAuthorizationRoleUserRow[]>([]);
  const [roleUserDrafts, setRoleUserDrafts] = useState<
    Record<string, AdminAuthorizationRoleUserDraftValues>
  >({});
  const [editingRoleUserKey, setEditingRoleUserKey] = useState('');
  const [permissionTree, setPermissionTree] = useState<AdminAuthorizationPowerNode[]>([]);
  const [checkedPermissionKeys, setCheckedPermissionKeys] = useState<React.Key[]>([]);
  const [activeTab, setActiveTab] = useState('users');
  const [loading, setLoading] = useState(false);
  const [userLoading, setUserLoading] = useState(false);
  const [permissionLoading, setPermissionLoading] = useState(false);
  const cacheScope = useMemo(
    () => getAuthorizationCacheScope(pluginContext, pageModule),
    [locale, pageModule, pluginContext],
  );

  const appMap = useMemo(
    () => new Map(appOptions.map((item) => [item.value, item.label])),
    [locale, appOptions],
  );
  const appMapRef = useRef(appMap);
  const roleCreateGenerations = useRef<Record<string, string | undefined>>({});
  const userOptionMap = useMemo(
    () => new Map(userOptions.map((item) => [item.value, item])),
    [locale, userOptions],
  );

  const selectedRole = useMemo(
    () => roles.find((item) => item.roleCode === selectedRoleCode) ?? null,
    [locale, roles, selectedRoleCode],
  );

  const roleRows = useMemo(
    () =>
      editingRoleKey === NEW_ROLE_KEY
        ? [
            {
              id: NEW_ROLE_KEY,
              key: NEW_ROLE_KEY,
              roleCode: '',
              roleName: '',
              applicationId: '',
              appName: '',
              roleDesc: '',
              roleType: '',
              raw: {},
            },
            ...roles,
          ]
        : roles,
    [locale, editingRoleKey, roles],
  );

  const roleUserRows = useMemo(
    () =>
      editingRoleUserKey === NEW_ROLE_USER_KEY
        ? [
            {
              id: NEW_ROLE_USER_KEY,
              key: NEW_ROLE_USER_KEY,
              userCode: '',
              userName: '',
              loginName: '',
              obtainDate: '',
              secedeDate: '',
              changeDesc: '',
            },
            ...roleUsers,
          ]
        : roleUsers,
    [locale, editingRoleUserKey, roleUsers],
  );

  const loadApplicationOptions = useCallback(async () => {
    try {
      const nextOptions = await authorizationAppOptionsCache.getOrLoad(
        `${cacheScope}::application-options::${topUnit ?? ''}`,
        async () => {
          const result = await invokeAdminHostAction(
            pluginContext,
            pageModule,
            'listApplicationOptions',
            {
              page: { pageNo: 1, pageSize: -1 },
            },
          );
          if (!result.ok) {
            throw createDisplayError(() => result.reason ?? adminText('failedToLoadApplications'));
          }
          return (
            await Promise.all(
              extractRows(result.data).map(
                async (row): Promise<AdminAuthorizationAppOption | undefined> => {
                  const value = pickString(row, 'applicationId').trim();
                  if (!value) return undefined;
                  const state = unwrapPayload(
                    await getPluginBackendAccess(pluginContext)
                      .request<unknown>(
                        `/sys/power/application/${encodeURIComponent(value)}/writeState`,
                      )
                      ?.catch(() => undefined),
                  );
                  return {
                    value,
                    label: pickString(row, 'appName').trim() || value,
                    generation:
                      isRecord(state) && typeof state.generation === 'string'
                        ? state.generation
                        : undefined,
                  };
                },
              ),
            )
          ).filter((item): item is AdminAuthorizationAppOption => Boolean(item));
        },
      );
      setAppOptions([
        { value: TENANT_ROLE_APPLICATION_ID, label: adminText('tenantRoles') },
        ...nextOptions.filter((item) => item.value !== TENANT_ROLE_APPLICATION_ID),
      ]);
    } catch (error) {
      void message.warning(
        error instanceof Error ? error.message : adminText('failedToLoadApplications'),
      );
    }
  }, [cacheScope, message, pageModule, pluginContext, topUnit]);

  const loadUserOptions = useCallback(async () => {
    try {
      const nextOptions = await authorizationUserOptionsCache.getOrLoad(
        `${cacheScope}::user-options::${topUnit ?? ''}`,
        async () => {
          const result = await invokeAdminHostAction(pluginContext, pageModule, 'listUserOptions', {
            page: { pageNo: 1, pageSize: -1 },
          });
          if (!result.ok) {
            throw createDisplayError(() => result.reason ?? adminText('failedToLoadUsers'));
          }
          const options: AdminUserOption[] = [];
          for (const row of extractRows(result.data)) {
            const value = pickString(row, 'userCode').trim();
            if (!value) continue;
            options.push({
              value,
              label: buildRoleUserOptionLabel(row),
              raw: { ...row },
            });
          }
          return options;
        },
      );
      setUserOptions(nextOptions);
    } catch (error) {
      void message.warning(error instanceof Error ? error.message : adminText('failedToLoadUsers'));
    }
  }, [cacheScope, message, pageModule, pluginContext, topUnit]);

  const loadRoles = useCallback(
    async (
      nextFilters: AdminAuthorizationFilters,
      keepSelection = true,
      options?: { forceReload?: boolean },
    ) => {
      const cacheKey = getAuthorizationRoleListCacheKey(cacheScope, topUnit, nextFilters);
      if (options?.forceReload) {
        authorizationRoleListCache.delete(cacheKey);
      }
      setLoading(true);
      try {
        const nextRoleRows = await authorizationRoleListCache.getOrLoad(cacheKey, async () => {
          const result = await invokeAdminHostAction(pluginContext, pageModule, 'list', {
            query: nextFilters,
            page: { pageNo: 1, pageSize: -1 },
          });
          if (!result.ok) {
            throw createDisplayError(() => result.reason ?? adminText('failedToLoadRoles'));
          }
          return await Promise.all(
            extractRows(result.data).map(async (row) => {
              if (!['D', 'S'].includes(pickString(row, 'roleType'))) return { ...row };
              const state = unwrapPayload(
                await getPluginBackendAccess(pluginContext)
                  .request<unknown>(
                    `/sys/power/role/${encodeURIComponent(pickString(row, 'roleCode'))}/writeState`,
                  )
                  ?.catch(() => undefined),
              );
              const generations =
                isRecord(state) && isRecord(state.generations) ? state.generations : undefined;
              const applicationId = pickString(row, 'applicationId');
              return {
                ...row,
                expectedGenerations: generations,
                expectedGeneration: generations?.[applicationId],
              };
            }),
          );
        });
        const nextRoles = nextRoleRows
          .map((row) => normalizeRole(row, appMapRef.current))
          .filter((row): row is AdminAuthorizationRoleRow => Boolean(row))
          .sort(
            (left, right) =>
              (roleDisplayPriority.get(left.roleCode) ?? 2) -
              (roleDisplayPriority.get(right.roleCode) ?? 2),
          );
        setRoles(nextRoles);
        setSelectedRoleCode((current) => {
          if (keepSelection && current && nextRoles.some((item) => item.roleCode === current)) {
            return current;
          }
          return nextRoles[0]?.roleCode ?? '';
        });
      } catch (error) {
        setRoles([]);
        setSelectedRoleCode('');
        void message.error(error instanceof Error ? error.message : adminText('failedToLoadRoles'));
      } finally {
        setLoading(false);
      }
    },
    [cacheScope, message, pageModule, pluginContext, topUnit],
  );

  const loadRoleUsers = useCallback(
    async (roleCode: string) => {
      if (!roleCode) {
        setRoleUsers([]);
        return;
      }
      setUserLoading(true);
      try {
        const result = await invokeAdminHostAction(pluginContext, pageModule, 'listRoleUsers', {
          roleCode,
        });
        if (!result.ok) {
          setRoleUsers([]);
          void message.warning(result.reason ?? adminText('failedToLoadRoleMembers'));
          return;
        }
        setRoleUsers(normalizeRoleUsers(result.data));
      } finally {
        setUserLoading(false);
      }
    },
    [message, pageModule, pluginContext],
  );

  const loadPermissionTree = useCallback(async () => {
    setPermissionLoading(true);
    try {
      const nextTree = await authorizationPermissionTreeCache.getOrLoad(
        `${cacheScope}::permission-tree::${topUnit ?? ''}::${JSON.stringify(appOptions.map((option) => [option.value, option.generation]))}`,
        async () => {
          const result = await invokeAdminHostAction(
            pluginContext,
            pageModule,
            'listPermissionTree',
          );
          if (!result.ok) {
            throw createDisplayError(
              () => result.reason ?? adminText('failedToLoadTheBusinessPermissionTree'),
            );
          }
          return normalizePermissionTree(
            result.data,
            Object.fromEntries(appOptions.map((option) => [option.value, option.generation])),
          );
        },
      );
      setPermissionTree(nextTree);
    } catch (error) {
      setPermissionTree([]);
      void message.warning(
        error instanceof Error ? error.message : adminText('failedToLoadTheBusinessPermissionTree'),
      );
    } finally {
      setPermissionLoading(false);
    }
  }, [appOptions, cacheScope, message, pageModule, pluginContext, topUnit]);

  const loadCheckedPermissions = useCallback(
    async (roleCode: string) => {
      if (!roleCode) {
        setCheckedPermissionKeys([]);
        return;
      }
      const result = await invokeAdminHostAction(pluginContext, pageModule, 'listRolePowers', {
        roleCode,
      });
      if (!result.ok) {
        setCheckedPermissionKeys([]);
        void message.warning(result.reason ?? adminText('failedToLoadRolePermissions'));
        return;
      }
      const ids = extractRows(result.data)
        .map((row) => pickString(row, 'optApiId').trim())
        .filter(Boolean);
      setCheckedPermissionKeys(ids);
    },
    [message, pageModule, pluginContext],
  );

  useEffect(() => {
    void loadApplicationOptions();
  }, [loadApplicationOptions]);

  useEffect(() => {
    void loadUserOptions();
  }, [loadUserOptions]);

  useEffect(() => {
    void loadRoles(filters, false);
  }, [filters, loadRoles]);

  useEffect(() => {
    setRoleUserDrafts({});
    setEditingRoleUserKey('');
    void loadRoleUsers(selectedRoleCode);
    void loadCheckedPermissions(selectedRoleCode);
  }, [loadCheckedPermissions, loadRoleUsers, selectedRoleCode]);

  useEffect(() => {
    void loadPermissionTree();
  }, [loadPermissionTree]);

  useEffect(() => {
    appMapRef.current = appMap;
    setRoles((current) =>
      current
        .map((row) => normalizeRole(row.raw, appMap))
        .filter((row): row is AdminAuthorizationRoleRow => Boolean(row)),
    );
  }, [appMap]);

  const decoratedPermissionTree = useMemo(
    () => markPermissionParents(permissionTree, new Set(checkedPermissionKeys.map(String))),
    [locale, checkedPermissionKeys, permissionTree],
  );

  const updateRoleUserDraft = useCallback(
    (row: AdminAuthorizationRoleUserRow, patch: Partial<AdminAuthorizationRoleUserDraftValues>) => {
      setRoleUserDrafts((current) => {
        const nextDraft = {
          ...(current[row.key] ?? buildRoleUserDraft(row.key === NEW_ROLE_USER_KEY ? null : row)),
          ...patch,
        };
        if (Object.prototype.hasOwnProperty.call(patch, 'userCode')) {
          const userCode = String(patch.userCode ?? '').trim();
          const matchedOption = userOptionMap.get(userCode);
          const matchedRaw = matchedOption?.raw;
          nextDraft.userName = pickString(matchedRaw, 'userName').trim();
          nextDraft.loginName = pickString(matchedRaw, 'loginName').trim();
          if (!userCode) {
            nextDraft.userName = '';
            nextDraft.loginName = '';
          }
        }
        return {
          ...current,
          [row.key]: nextDraft,
        };
      });
    },
    [userOptionMap],
  );

  const updateRoleDraft = useCallback(
    (row: AdminAuthorizationRoleRow, patch: Partial<AdminAuthorizationRoleDraftValues>) => {
      setRoleDrafts((current) => ({
        ...current,
        [row.key]: {
          ...(current[row.key] ?? buildRoleDraft(row.key === NEW_ROLE_KEY ? null : row)),
          ...patch,
          ...(row.key === NEW_ROLE_KEY && patch.applicationId !== undefined
            ? { expectedGeneration: roleCreateGenerations.current[patch.applicationId] }
            : {}),
        },
      }));
    },
    [],
  );

  const startCreateRole = useCallback(() => {
    if (editingRoleKey) return;
    roleCreateGenerations.current = Object.fromEntries(
      appOptions.map((option) => [option.value, option.generation]),
    );
    setRoleDrafts({ [NEW_ROLE_KEY]: buildRoleDraft() });
    setEditingRoleKey(NEW_ROLE_KEY);
  }, [appOptions, editingRoleKey]);

  const startEditRole = useCallback(
    (row: AdminAuthorizationRoleRow) => {
      if (editingRoleKey || isRoleLocked(row)) return;
      setRoleDrafts({ [row.key]: buildRoleDraft(row) });
      setEditingRoleKey(row.key);
    },
    [editingRoleKey],
  );

  const cancelRoleEdit = useCallback(() => {
    setRoleDrafts({});
    setEditingRoleKey('');
  }, []);

  const saveRole = useCallback(
    async (row: AdminAuthorizationRoleRow) => {
      const values = roleDrafts[row.key];
      if (!values) return;
      if (!values.roleName.trim()) {
        void message.warning(adminText('enterTheRoleNameAndApplication'));
        return;
      }
      const action = row.key === NEW_ROLE_KEY ? 'create' : 'update';
      const result = await invokeAdminHostAction(pluginContext, pageModule, action, {
        record: buildRolePayload(values, row.key === NEW_ROLE_KEY ? null : row),
      });
      if (!result.ok) {
        void message.error(result.reason ?? adminText('failedToSaveTheRole'));
        return;
      }
      setRoleDrafts({});
      setEditingRoleKey('');
      void message.success(result.reason ?? adminText('saved2'));
      const savedRole = unwrapPayload(result.data);
      setSelectedRoleCode(
        (isRecord(savedRole) ? pickString(savedRole, 'roleCode') : '') || values.roleCode.trim(),
      );
      await loadRoles(filters, false, { forceReload: true });
    },
    [filters, loadRoles, message, pageModule, pluginContext, roleDrafts],
  );

  const deleteRole = useCallback(
    async (row: AdminAuthorizationRoleRow) => {
      const result = await invokeAdminHostAction(pluginContext, pageModule, 'delete', {
        record: {
          roleCode: row.roleCode,
          roleType: row.roleType,
          expectedGeneration: row.raw.expectedGeneration,
          expectedGenerations: row.raw.expectedGenerations,
        },
      });
      if (!result.ok) {
        void message.error(result.reason ?? adminText('failedToDeleteTheRole'));
        return;
      }
      void message.success(result.reason ?? adminText('deleted2'));
      await loadRoles(filters, false, { forceReload: true });
    },
    [filters, loadRoles, message, pageModule, pluginContext],
  );

  const startCreateRoleUser = useCallback(() => {
    if (!selectedRole || editingRoleUserKey) return;
    setRoleUserDrafts({ [NEW_ROLE_USER_KEY]: buildRoleUserDraft() });
    setEditingRoleUserKey(NEW_ROLE_USER_KEY);
  }, [editingRoleUserKey, selectedRole]);

  const cancelRoleUserEdit = useCallback(() => {
    setRoleUserDrafts({});
    setEditingRoleUserKey('');
  }, []);

  const saveRoleUser = useCallback(
    async (row: AdminAuthorizationRoleUserRow) => {
      if (!selectedRole) return;
      const values = roleUserDrafts[row.key];
      if (!values?.userCode.trim()) {
        void message.warning(adminText('selectUsers2'));
        return;
      }
      if (!values.obtainDate.trim() || !values.secedeDate.trim()) {
        void message.warning(adminText('selectAnEffectiveDate'));
        return;
      }
      const result = await invokeAdminHostAction(pluginContext, pageModule, 'addRoleUser', {
        record: {
          roleCode: selectedRole.roleCode,
          roleName: selectedRole.roleName,
          userCode: values.userCode.trim(),
          userName: values.userName.trim(),
          loginName: values.loginName.trim(),
          obtainDate: values.obtainDate.trim(),
          secedeDate: values.secedeDate.trim(),
          changeDesc: values.changeDesc.trim(),
        },
      });
      if (!result.ok) {
        void message.error(result.reason ?? adminText('failedToSaveRoleMembers'));
        return;
      }
      setRoleUserDrafts({});
      setEditingRoleUserKey('');
      void message.success(result.reason ?? adminText('saved2'));
      await loadRoleUsers(selectedRole.roleCode);
    },
    [loadRoleUsers, message, pageModule, pluginContext, roleUserDrafts, selectedRole],
  );

  const deleteRoleUser = useCallback(
    async (row: AdminAuthorizationRoleUserRow) => {
      if (!selectedRole) return;
      const result = await invokeAdminHostAction(pluginContext, pageModule, 'removeRoleUser', {
        record: {
          roleCode: selectedRole.roleCode,
          userCode: row.userCode,
        },
      });
      if (!result.ok) {
        void message.error(result.reason ?? adminText('failedToRemoveRoleMembers'));
        return;
      }
      void message.success(result.reason ?? adminText('deleted2'));
      await loadRoleUsers(selectedRole.roleCode);
    },
    [loadRoleUsers, message, pageModule, pluginContext, selectedRole],
  );

  const onPermissionCheck = useCallback<NonNullable<TreeProps['onCheck']>>(
    async (_checkedKeys, info) => {
      if (!selectedRole) return;
      const node = info.node as unknown as AdminAuthorizationPowerNode;
      if (!node.optApiId) return;
      const action = info.checked ? 'addRolePower' : 'removeRolePower';
      const result = await invokeAdminHostAction(pluginContext, pageModule, action, {
        record: {
          roleCode: selectedRole.roleCode,
          optApiId: node.optApiId,
          powerType: 'A',
          expectedGeneration: node.expectedGeneration,
        },
      });
      if (!result.ok) {
        void message.warning(result.reason ?? adminText('failedToSetPermissions'));
        return;
      }
      void message.success(result.reason ?? adminText('permissionsUpdated'));
      await loadCheckedPermissions(selectedRole.roleCode);
    },
    [loadCheckedPermissions, message, pageModule, pluginContext, selectedRole],
  );

  const roleColumns = useMemo<TableColumnsType<AdminAuthorizationRoleRow>>(
    () => [
      {
        title: adminText('roleCode'),
        dataIndex: 'roleCode',
        ellipsis: true,
        render: (value, row) => {
          const isEditing = editingRoleKey === row.key;
          const draft = roleDrafts[row.key];
          if (isEditing) {
            return (
              <Input
                size="small"
                value={draft?.roleCode}
                onChange={(event) =>
                  updateRoleDraft(row, { roleCode: getAdminInputEventValue(event) })
                }
              />
            );
          }
          return (
            <span className="admin-list-code-cell">
              <span className="admin-list-code-text" title={value}>
                {value || '-'}
              </span>
              {value ? (
                <Tooltip title={getAdminCopyTooltip(adminText('roleCode'))}>
                  <Button
                    size="small"
                    className="admin-icon-button"
                    icon={<Copy size={12} />}
                    aria-label={getAdminCopyTooltip(adminText('roleCode'))}
                    onClick={(event) => {
                      event.stopPropagation();
                      void copyAdminText({ value });
                    }}
                  />
                </Tooltip>
              ) : null}
            </span>
          );
        },
      },
      {
        title: adminText('roleName'),
        dataIndex: 'roleName',
        ellipsis: true,
        render: (value, row) =>
          editingRoleKey === row.key ? (
            <Input
              size="small"
              value={roleDrafts[row.key]?.roleName}
              onChange={(event) =>
                updateRoleDraft(row, { roleName: getAdminInputEventValue(event) })
              }
            />
          ) : row.roleCode === 'public' || row.roleCode === 'anonymous' ? (
            <strong>{value || '-'}</strong>
          ) : (
            value || '-'
          ),
      },
      {
        title: adminText('application'),
        dataIndex: 'applicationId',
        ellipsis: true,
        render: (_value, row) =>
          editingRoleKey === row.key ? (
            <Select
              size="small"
              value={roleDrafts[row.key]?.applicationId || null}
              placeholder={adminText('selectAnApplication')}
              popupMatchSelectWidth={false}
              options={appOptions}
              onChange={(value) => updateRoleDraft(row, { applicationId: String(value ?? '') })}
            />
          ) : (
            row.appName || row.applicationId || '-'
          ),
      },
      {
        title: adminText('description'),
        dataIndex: 'roleDesc',
        ellipsis: true,
        render: (value, row) =>
          editingRoleKey === row.key ? (
            <Input
              size="small"
              value={roleDrafts[row.key]?.roleDesc}
              onChange={(event) =>
                updateRoleDraft(row, { roleDesc: getAdminInputEventValue(event) })
              }
            />
          ) : (
            value || '-'
          ),
      },
      {
        title: adminText('operations'),
        key: 'operation',
        width: 70,
        className: 'admin-table__actions-cell',
        render: (_, row) => {
          const isEditing = editingRoleKey === row.key;
          const disabledReason = getRoleOperationDisabledReason(row, editingRoleKey);
          return (
            <div className="admin-table__actions">
              {isEditing ? (
                <>
                  <Tooltip title={adminText('saveRole')}>
                    <Button
                      size="small"
                      className="admin-icon-button"
                      icon={<Check size={14} />}
                      onClick={() => void saveRole(row)}
                    />
                  </Tooltip>
                  <Tooltip title={adminText('cancelEditing')}>
                    <Button
                      size="small"
                      className="admin-icon-button admin-icon-button--danger"
                      icon={<X size={14} />}
                      onClick={cancelRoleEdit}
                    />
                  </Tooltip>
                </>
              ) : (
                <>
                  <Tooltip title={disabledReason ?? adminText('editRole')}>
                    <Button
                      size="small"
                      className="admin-icon-button"
                      icon={<Pencil size={14} />}
                      disabled={Boolean(disabledReason)}
                      onClick={() => startEditRole(row)}
                    />
                  </Tooltip>
                  <Tooltip title={disabledReason ?? adminText('deleteRole')}>
                    <Popconfirm
                      title={adminText('deleteRoleConfirm', { name: row.roleName || row.roleCode })}
                      onConfirm={() => void deleteRole(row)}
                    >
                      <Button
                        size="small"
                        danger
                        className="admin-icon-button admin-icon-button--danger"
                        icon={<Trash2 size={14} />}
                        disabled={Boolean(disabledReason)}
                      />
                    </Popconfirm>
                  </Tooltip>
                </>
              )}
            </div>
          );
        },
      },
    ],
    [
      locale,
      appOptions,
      cancelRoleEdit,
      deleteRole,
      editingRoleKey,
      roleDrafts,
      saveRole,
      startEditRole,
      updateRoleDraft,
    ],
  );

  const roleUserColumns = useMemo<TableColumnsType<AdminAuthorizationRoleUserRow>>(
    () => [
      {
        title: adminText('userName'),
        dataIndex: 'userName',
        ellipsis: true,
        render: (value, row) =>
          editingRoleUserKey === row.key ? (
            <AdminUsersBlock
              pageModule={pageModule}
              pluginContext={pluginContext}
              topUnit={topUnit}
              value={roleUserDrafts[row.key]?.userCode ?? ''}
              disabledValues={roleUsers.map((item) => item.userCode)}
              allowClear={false}
              onChange={(nextValue) =>
                updateRoleUserDraft(row, {
                  userCode: nextValue,
                })
              }
            />
          ) : (
            value || row.userCode || '-'
          ),
      },
      {
        title: adminText('loginName'),
        dataIndex: 'loginName',
        ellipsis: true,
        render: (value, row) =>
          editingRoleUserKey === row.key
            ? (roleUserDrafts[row.key]?.loginName ?? value ?? '-')
            : value || '-',
      },
      {
        title: adminText('codeLabel'),
        dataIndex: 'userCode',
        ellipsis: true,
        render: (value, row) =>
          editingRoleUserKey === row.key
            ? (roleUserDrafts[row.key]?.userCode ?? value ?? '-')
            : value || '-',
      },
      {
        title: adminText('effectiveDate'),
        key: 'dateRange',
        ellipsis: true,
        render: (_, row) =>
          editingRoleUserKey === row.key ? (
            <DatePicker.RangePicker
              size="small"
              style={{ width: '100%' }}
              value={
                roleUserDrafts[row.key]?.obtainDate || roleUserDrafts[row.key]?.secedeDate
                  ? [
                      roleUserDrafts[row.key]?.obtainDate
                        ? dayjs(roleUserDrafts[row.key]?.obtainDate)
                        : null,
                      roleUserDrafts[row.key]?.secedeDate
                        ? dayjs(roleUserDrafts[row.key]?.secedeDate)
                        : null,
                    ]
                  : null
              }
              onChange={(_, dateStrings) =>
                updateRoleUserDraft(row, {
                  obtainDate: dateStrings[0] || '',
                  secedeDate: dateStrings[1] || '',
                })
              }
            />
          ) : (
            formatDateRange(row.obtainDate, row.secedeDate)
          ),
      },
      {
        title: adminText('description'),
        dataIndex: 'changeDesc',
        ellipsis: true,
        render: (value, row) =>
          editingRoleUserKey === row.key ? (
            <Input.TextArea
              size="small"
              autoSize={{ minRows: 1, maxRows: 3 }}
              value={roleUserDrafts[row.key]?.changeDesc ?? value ?? ''}
              onChange={(event) =>
                updateRoleUserDraft(row, {
                  changeDesc: getAdminInputEventValue(event),
                })
              }
            />
          ) : (
            value || '-'
          ),
      },
      {
        title: adminText('operations'),
        key: 'operation',
        width: 70,
        className: 'admin-table__actions-cell',
        render: (_, row) =>
          editingRoleUserKey === row.key ? (
            <div className="admin-table__actions">
              <Tooltip title={adminText('save')}>
                <Button
                  size="small"
                  className="admin-icon-button"
                  icon={<Check size={14} />}
                  onClick={() => void saveRoleUser(row)}
                />
              </Tooltip>
              <Tooltip title={adminText('cancel')}>
                <Button
                  size="small"
                  className="admin-icon-button admin-icon-button--danger"
                  icon={<X size={14} />}
                  onClick={cancelRoleUserEdit}
                />
              </Tooltip>
            </div>
          ) : editingRoleUserKey ? null : (
            <Tooltip title={adminText('removeUser')}>
              <Popconfirm
                title={adminText('removeRoleUserConfirm', { name: row.userName || row.userCode })}
                onConfirm={() => void deleteRoleUser(row)}
              >
                <Button
                  size="small"
                  danger
                  className="admin-icon-button admin-icon-button--danger"
                  icon={<Trash2 size={14} />}
                />
              </Popconfirm>
            </Tooltip>
          ),
      },
    ],
    [
      locale,
      cancelRoleUserEdit,
      deleteRoleUser,
      editingRoleUserKey,
      pageModule,
      pluginContext,
      roleUserDrafts,
      roleUsers,
      saveRoleUser,
      topUnit,
      updateRoleUserDraft,
    ],
  );

  const relationExtra = selectedRole ? (
    <div className="admin-menu-tools">
      {activeTab === 'users' ? (
        <Tooltip title={adminText('addRoleUser')}>
          <Button
            size="small"
            className="admin-icon-button"
            icon={<Plus size={14} />}
            disabled={Boolean(editingRoleUserKey)}
            onClick={startCreateRoleUser}
          />
        </Tooltip>
      ) : null}
    </div>
  ) : null;

  const applyFilters = useCallback(() => {
    setFilters({ ...filtersDraft });
  }, [filtersDraft]);

  const resetFilters = useCallback(() => {
    setFiltersDraft(INITIAL_FILTERS);
    setFilters(INITIAL_FILTERS);
  }, []);

  return (
    <section className="admin-page admin-management-page">
      <ResizableSplitPane defaultLeftWidth={600}>
        <div className="admin-catalog-list">
          <div className="admin-section-title">
            <span>{adminText('authorization')}</span>
            <div className="admin-menu-tools">
              <Tooltip title={adminText('addRole')}>
                <Button
                  size="small"
                  className="admin-icon-button"
                  disabled={Boolean(editingRoleKey)}
                  onClick={startCreateRole}
                >
                  <Plus size={14} />
                </Button>
              </Tooltip>
            </div>
          </div>

          <div className="admin-params-list">
            <Input
              allowClear
              size="small"
              value={filtersDraft.roleName}
              placeholder={adminText('enterRoleName')}
              onChange={(event) =>
                setFiltersDraft((current) => ({
                  ...current,
                  roleName: getAdminInputEventValue(event),
                }))
              }
              onPressEnter={applyFilters}
            />
            <Select
              allowClear
              size="small"
              value={filtersDraft.applicationId || null}
              placeholder={adminText('selectAnApplication')}
              popupMatchSelectWidth={false}
              options={appOptions}
              onChange={(value) =>
                setFiltersDraft((current) => ({
                  ...current,
                  applicationId: String(value ?? ''),
                }))
              }
            />
            <div className="admin-params__actions">
              <Button
                type="primary"
                size="small"
                icon={<Search size={14} />}
                onClick={applyFilters}
              >
                {adminText('search')}
              </Button>
              <Button size="small" onClick={resetFilters}>
                {adminText('reset')}
              </Button>
            </div>
          </div>

          <Table<AdminAuthorizationRoleRow>
            className="admin-table--compact"
            size="small"
            rowKey="roleCode"
            loading={loading}
            pagination={false}
            columns={roleColumns}
            dataSource={roleRows}
            tableLayout="fixed"
            scroll={{ y: '100%' }}
            rowClassName={(record) =>
              record.roleCode === selectedRoleCode ? 'admin-table__row--selected' : ''
            }
            onRow={(record) => ({
              onClick: () => {
                if (record.key === NEW_ROLE_KEY || editingRoleKey) return;
                setSelectedRoleCode(record.roleCode);
              },
            })}
          />
        </div>
        <section className="admin-detail-panel">
          <div className="admin-detail-summary">
            {selectedRole ? (
              <div className="admin-detail-summary__headline">
                <span className="admin-detail-summary__title">
                  {selectedRole.roleName || selectedRole.roleCode}
                </span>
                {selectedRole.roleDesc ? (
                  <span className="admin-detail-summary__description" title={selectedRole.roleDesc}>
                    {selectedRole.roleDesc}
                  </span>
                ) : null}
              </div>
            ) : (
              <span className="admin-detail-summary__empty">
                {adminText('selectARoleOnTheLeft')}
              </span>
            )}
          </div>

          <div className="admin-detail-content admin-detail-content--tabs">
            <Tabs
              activeKey={activeTab}
              onChange={setActiveTab}
              tabBarExtraContent={relationExtra}
              items={[
                {
                  key: 'users',
                  label: adminText('roleUsers'),
                  className: 'admin-authorization-users',
                  children: selectedRole ? (
                    <Table<AdminAuthorizationRoleUserRow>
                      className="admin-table--compact"
                      size="small"
                      rowKey="key"
                      loading={userLoading}
                      pagination={false}
                      columns={roleUserColumns}
                      dataSource={roleUserRows}
                      tableLayout="fixed"
                      scroll={{ y: '100%' }}
                    />
                  ) : null,
                },
                {
                  key: 'powers',
                  label: adminText('businessPermissions'),
                  children: selectedRole ? (
                    <Spin spinning={permissionLoading}>
                      <Tree
                        blockNode
                        checkable
                        selectable={false}
                        checkedKeys={checkedPermissionKeys}
                        treeData={
                          decoratedPermissionTree as unknown as NonNullable<TreeProps['treeData']>
                        }
                        titleRender={(node) => {
                          const record = node as unknown as AdminAuthorizationPowerNode;
                          return (
                            <span
                              style={
                                record.optApiId
                                  ? { color: '#e89a3c' }
                                  : record.isBlue
                                    ? { color: '#2db7f5' }
                                    : undefined
                              }
                            >
                              {record.title}
                            </span>
                          );
                        }}
                        onCheck={onPermissionCheck}
                      />
                    </Spin>
                  ) : null,
                },
              ]}
            />
          </div>
        </section>
      </ResizableSplitPane>
    </section>
  );
}
