import { adminText, useAdminLocale } from '../i18n';
import {
  App,
  Button,
  DatePicker,
  Empty,
  Form,
  Input,
  Popconfirm,
  Table,
  Tabs,
  Tag,
  Tooltip,
} from 'antd';
import type { TableColumnsType } from 'antd';
import dayjs from 'dayjs';
import { Check, Pencil, Plus, RefreshCw, Search, Trash2, X } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ResizableSplitPane } from '@shenbi/editor-ui';
import { invokeAdminHostAction } from '../admin-host';
import { buildTree, findTreeNode, getAdminInputEventValue, searchTree } from '../admin-utils';
import { AdminDictsBlock } from '../block/AdminDictsBlock';
import { AdminRolesBlock } from '../block/AdminRolesBlock';
import { AdminTreeBlock } from '../block/AdminTreeBlock';
import { AdminUnitsBlock } from '../block/AdminUnitsBlock';
import type {
  AdminDeptUserRoleFormValues,
  AdminDeptUserRoleRow,
  AdminDeptUserRow,
  AdminDeptUserTreeRow,
  AdminDeptUserUnitFormValues,
  AdminDeptUserUnitRow,
  AdminDeptUserRelationTabKey as RelationTabKey,
  AdminDeptUserViewProps,
  AdminHostAction,
} from '../types';

const NEW_UNIT_KEY = '__new_unit__';
const NEW_ROLE_KEY = '__new_role__';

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

function pickFirstString(record: Record<string, unknown> | undefined, keys: string[]): string {
  for (const key of keys) {
    const value = pickString(record, key).trim();
    if (value) return value;
  }
  return '';
}

function resolveUnitCode(record: Record<string, unknown> | undefined): string {
  return pickFirstString(record, ['unitCode', 'unitId', 'code', 'id', 'value']);
}

function resolveUserCode(record: Record<string, unknown> | undefined): string {
  return pickFirstString(record, ['userCode', 'userId', 'code', 'id', 'value']);
}

function pickNumber(
  record: Record<string, unknown> | undefined,
  key: string,
  fallback = 0,
): number {
  const value = record?.[key];
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value === 'string' && value.trim()) {
    const parsed = Number(value);
    if (Number.isFinite(parsed)) return parsed;
  }
  return fallback;
}

function formatStatus(value?: string): { text: string; color: string } {
  if (value === 'T') return { text: adminText('employed'), color: 'green' };
  if (value === 'F') return { text: adminText('leftEmployment'), color: 'red' };
  if (value === 'W') return { text: adminText('notAMember'), color: 'orange' };
  return { text: value || adminText('unknown'), color: 'default' };
}

function formatUserType(value?: string): { text: string; color: string } {
  if (value === 'R') return { text: adminText('selfRegistered'), color: 'green' };
  if (value === 'M') return { text: adminText('createdBySystem'), color: 'blue' };
  return { text: value || adminText('unknown'), color: 'default' };
}

function formatUnitStatus(value?: string): { text: string; color: string } {
  if (value === 'T') return { text: adminText('enabled'), color: 'green' };
  if (value === 'F') return { text: adminText('disabled'), color: 'red' };
  return { text: value || adminText('unknown'), color: 'default' };
}

function formatDateRange(obtainDate?: string, secedeDate?: string): string {
  if (obtainDate && secedeDate) return `${obtainDate} ~ ${secedeDate}`;
  return obtainDate || secedeDate || '-';
}

function normalizeDeptUserRow(value: unknown): AdminDeptUserRow | undefined {
  if (!isRecord(value)) return undefined;
  const userCode = resolveUserCode(value);
  const userName = pickString(value, 'userName').trim();
  const loginName = pickString(value, 'loginName').trim();
  if (!userCode) return undefined;
  return {
    id: userCode || loginName || userName,
    key: userCode || loginName || userName,
    userCode,
    userName,
    loginName,
    phoneNumber: pickString(value, 'phoneNumber'),
    emailId: pickString(value, 'emailId'),
    userType: pickString(value, 'userType'),
    userStatus: pickString(value, 'userStatus'),
    jobNumber: pickString(value, 'jobNumber'),
    userOrder: pickNumber(value, 'userOrder', 0) || undefined,
    userTag: pickString(value, 'userTag'),
    userWord: pickString(value, 'userWord'),
    raw: { ...value },
  };
}

function normalizeDeptUserTree(value: unknown): AdminDeptUserTreeRow[] {
  const rows = extractRows(value);
  const units = rows
    .map((row, index): AdminDeptUserTreeRow | undefined => {
      const unitCode = resolveUnitCode(row);
      const unitName = pickString(row, 'unitName').trim();
      if (!unitCode) return undefined;
      const unitUsers = Array.isArray(row.unitUsers) ? row.unitUsers : [];
      const userChildren = unitUsers
        .map((userRow: unknown): AdminDeptUserTreeRow | undefined => {
          const normalized = normalizeDeptUserRow(userRow);
          if (!normalized?.userCode) return undefined;
          return {
            id: normalized.userCode,
            key: normalized.userCode,
            nodeType: 'user',
            unitCode,
            unitName,
            parentUnit: unitCode,
            userCode: normalized.userCode,
            userName: normalized.userName,
            loginName: normalized.loginName,
            raw: normalized.raw,
          };
        })
        .filter((item): item is AdminDeptUserTreeRow => Boolean(item));
      const subUnits = Array.isArray(row.subUnits)
        ? row.subUnits
        : Array.isArray(row.children)
          ? row.children
          : [];
      const childUnits = subUnits
        .map((child) => normalizeDeptUserTree([child])[0])
        .filter((item): item is AdminDeptUserTreeRow => Boolean(item))
        .map((child) => ({ ...child, parentUnit: unitCode }));
      return {
        id: unitCode || unitName || `unit-${index}`,
        key: unitCode || unitName || `unit-${index}`,
        nodeType: 'unit',
        unitCode,
        unitName,
        parentUnit: pickString(row, 'parentUnit'),
        raw: { ...row },
        children: [...childUnits, ...userChildren],
      };
    })
    .filter((item): item is AdminDeptUserTreeRow => Boolean(item));

  const tree = rows.some((row) => Array.isArray((row as Record<string, unknown>).children))
    ? units
    : (buildTree(units, { key: 'unitCode', parentKey: 'parentUnit' }) as AdminDeptUserTreeRow[]);

  const sortNodes = (nodes: AdminDeptUserTreeRow[]): AdminDeptUserTreeRow[] =>
    nodes
      .map((node) => ({
        ...node,
        ...(Array.isArray(node.children) && node.children.length
          ? { children: sortNodes(node.children) }
          : {}),
      }))
      .sort((left, right) => {
        if (left.nodeType !== right.nodeType) return left.nodeType === 'unit' ? -1 : 1;
        return String(left.unitName ?? left.userName ?? left.loginName ?? '').localeCompare(
          String(right.unitName ?? right.userName ?? right.loginName ?? ''),
          'zh-Hans-CN',
        );
      });

  return sortNodes(tree);
}

function normalizeDeptUserDetail(
  value: unknown,
  fallback?: AdminDeptUserRow | null,
): AdminDeptUserRow | null {
  const row = normalizeDeptUserRow(unwrapPayload(value));
  if (!row) return fallback ?? null;
  return {
    ...(fallback ?? {}),
    ...row,
    raw: row.raw ?? fallback?.raw,
  };
}

function normalizeDeptUserUnits(value: unknown): AdminDeptUserUnitRow[] {
  return extractRows(value)
    .map((row): AdminDeptUserUnitRow | undefined => {
      const userUnitId = pickString(row, 'userUnitId').trim();
      const unitCode = resolveUnitCode(row);
      const unitName = pickString(row, 'unitName').trim();
      if (!userUnitId && !unitCode && !unitName) return undefined;
      if (!unitCode) return undefined;
      return {
        id: userUnitId || unitCode,
        key: userUnitId || unitCode,
        userUnitId: userUnitId || undefined,
        unitCode,
        unitName,
        unitPathName: pickString(row, 'unitPathName'),
        userStationText: pickString(row, 'userStationText'),
        userRankText: pickString(row, 'userRankText'),
        userPostText: pickString(row, 'userPostText'),
        relTypeText: pickString(row, 'relTypeText'),
        userOrder: pickNumber(row, 'userOrder', 0) || undefined,
        rankMemo: pickString(row, 'rankMemo'),
        raw: { ...row },
      };
    })
    .filter((item): item is AdminDeptUserUnitRow => Boolean(item));
}

function normalizeDeptUserRoles(value: unknown): AdminDeptUserRoleRow[] {
  return extractRows(value)
    .map((row): AdminDeptUserRoleRow | undefined => {
      const roleCode = pickString(row, 'roleCode').trim();
      const roleName = pickString(row, 'roleName').trim();
      const userRoleId = pickString(row, 'userRoleId').trim();
      if (!roleCode && !roleName && !userRoleId) return undefined;
      return {
        id: userRoleId || roleCode || roleName,
        key: userRoleId || roleCode || roleName,
        userRoleId: userRoleId || undefined,
        roleCode,
        roleName,
        obtainDate: pickString(row, 'obtainDate'),
        secedeDate: pickString(row, 'secedeDate'),
        changeDesc: pickString(row, 'changeDesc'),
        raw: { ...row },
      };
    })
    .filter((item): item is AdminDeptUserRoleRow => Boolean(item));
}

function buildUserUnitPayload(
  userCode: string,
  values: AdminDeptUserUnitFormValues,
  row?: AdminDeptUserUnitRow | null,
): Record<string, unknown> {
  return {
    ...(row?.raw ?? {}),
    ...(row?.userUnitId ? { userUnitId: row.userUnitId } : {}),
    userCode,
    unitCode: values.unitCode,
    userStation: values.userStation || '',
    userRank: values.userRank || '',
    postRank: values.postRank || '',
    relType: values.relType || '',
    userOrder: values.userOrder,
    rankMemo: values.rankMemo || '',
  };
}

function buildUserRolePayload(
  userCode: string,
  values: AdminDeptUserRoleFormValues,
  row?: AdminDeptUserRoleRow | null,
): Record<string, unknown> {
  return {
    ...(row?.raw ?? {}),
    ...(row?.userRoleId ? { userRoleId: row.userRoleId } : {}),
    userCode,
    roleCode: values.roleCode,
    obtainDate: values.obtainDate || '',
    secedeDate: values.secedeDate || '',
    changeDesc: values.changeDesc || '',
  };
}

function findFirstUnitNode(nodes: AdminDeptUserTreeRow[]): AdminDeptUserTreeRow | null {
  for (const node of nodes) {
    if (node.nodeType === 'unit' && node.unitCode) return node;
    if (Array.isArray(node.children) && node.children.length > 0) {
      const childNode = findFirstUnitNode(node.children);
      if (childNode) return childNode;
    }
  }
  return null;
}

function UnitTreeTitle({
  node,
  selected,
  onSelect,
}: {
  node: AdminDeptUserTreeRow;
  selected: boolean;
  onSelect: () => void;
}) {
  const locale = useAdminLocale();
  const status =
    node.nodeType === 'user'
      ? formatStatus(pickString(node.raw, 'userStatus'))
      : formatUnitStatus(pickString(node.raw, 'unitStatus'));
  const name = node.nodeType === 'user' ? node.userName || node.loginName : node.unitName;
  const code =
    node.nodeType === 'user' ? node.loginName || node.userCode : node.unitCode || node.id;
  return (
    <div
      className={`admin-tree__title${selected ? ' admin-tree__title--selected' : ''}`}
      onClick={(event) => {
        event.stopPropagation();
        onSelect();
      }}
    >
      <div className="admin-tree__title-main">
        <span className="admin-tree__name">{name || '-'}</span>
      </div>
      <span className="admin-tree__code">{code || '-'}</span>
      <span className="admin-tree__code">
        {node.nodeType === 'unit' ? adminText('organization') : adminText('user')}
      </span>
      <span className="admin-tree__status">
        <Tag color={status.color}>{status.text}</Tag>
      </span>
    </div>
  );
}

export function AdminDeptUserView({ pageModule, pluginContext }: AdminDeptUserViewProps) {
  const locale = useAdminLocale();
  const { message } = App.useApp();
  const [treeData, setTreeData] = useState<AdminDeptUserTreeRow[]>([]);
  const [treeLoading, setTreeLoading] = useState(false);
  const [treeKeyword, setTreeKeyword] = useState('');
  const [relationTab, setRelationTab] = useState<RelationTabKey>('userUnits');
  const [selectedUnitCode, setSelectedUnitCode] = useState('');
  const [selectedUserCode, setSelectedUserCode] = useState('');
  const [selectedUnit, setSelectedUnit] = useState<AdminDeptUserTreeRow | null>(null);
  const [selectedUser, setSelectedUser] = useState<AdminDeptUserRow | null>(null);
  const [userUnits, setUserUnits] = useState<AdminDeptUserUnitRow[]>([]);
  const [userRoles, setUserRoles] = useState<AdminDeptUserRoleRow[]>([]);
  const [editingUnitKey, setEditingUnitKey] = useState('');
  const [editingRoleKey, setEditingRoleKey] = useState('');
  const [unitDraft, setUnitDraft] = useState<AdminDeptUserUnitFormValues | null>(null);
  const [roleDraft, setRoleDraft] = useState<AdminDeptUserRoleFormValues | null>(null);
  const pageModuleRef = useRef(pageModule);
  const pluginContextRef = useRef(pluginContext);
  const treeLoadInFlightKeyRef = useRef('');
  const treeLoadedKeyRef = useRef('');
  const userDetailLoadInFlightKeyRef = useRef('');
  const userDetailLoadedKeyRef = useRef('');
  const userUnitsLoadInFlightKeyRef = useRef('');
  const userUnitsLoadedKeyRef = useRef('');
  const userRolesLoadInFlightKeyRef = useRef('');
  const userRolesLoadedKeyRef = useRef('');
  const initialLoadKeyRef = useRef('');
  const loadTreeRef = useRef<
    ((preferredUserCode?: string, force?: boolean) => Promise<void>) | null
  >(null);
  pageModuleRef.current = pageModule;
  pluginContextRef.current = pluginContext;

  const invoke = useCallback(async (action: AdminHostAction, params?: Record<string, unknown>) => {
    return await invokeAdminHostAction(
      pluginContextRef.current,
      pageModuleRef.current,
      action,
      params,
    );
  }, []);

  const filteredTree = useMemo(
    () =>
      searchTree(treeData, treeKeyword, {
        keys: ['unitName', 'userName', 'loginName', 'unitCode', 'userCode'],
      }) as AdminDeptUserTreeRow[],
    [locale, treeData, treeKeyword],
  );

  const selectedUnitNode = useMemo(
    () => selectedUnit ?? findTreeNode(treeData, selectedUnitCode)?.node ?? null,
    [locale, selectedUnit, selectedUnitCode, treeData],
  );

  const selectedUserNode = useMemo(
    () => selectedUser ?? normalizeDeptUserRow(findTreeNode(treeData, selectedUserCode)?.node?.raw),
    [locale, selectedUser, selectedUserCode, treeData],
  );

  const loadUserDetail = useCallback(
    async (userCode: string, fallback?: AdminDeptUserRow | null) => {
      if (!userCode) {
        setSelectedUser(null);
        return;
      }
      const requestKey = userCode;
      if (
        userDetailLoadInFlightKeyRef.current === requestKey ||
        userDetailLoadedKeyRef.current === requestKey
      ) {
        return;
      }
      userDetailLoadInFlightKeyRef.current = requestKey;
      try {
        const result = await invoke('detail', { userCode });
        if (!result.ok) {
          void message.warning(result.reason ?? adminText('failedToLoadUserDetails'));
          setSelectedUser(fallback ?? null);
          return;
        }
        setSelectedUser(normalizeDeptUserDetail(result.data, fallback ?? null));
        userDetailLoadedKeyRef.current = requestKey;
      } finally {
        if (userDetailLoadInFlightKeyRef.current === requestKey) {
          userDetailLoadInFlightKeyRef.current = '';
        }
      }
    },
    [invoke, message],
  );

  const loadUserUnits = useCallback(
    async (userCode: string, force = false) => {
      if (!userCode) {
        setUserUnits([]);
        return;
      }
      const requestKey = userCode;
      if (
        !force &&
        (userUnitsLoadInFlightKeyRef.current === requestKey ||
          userUnitsLoadedKeyRef.current === requestKey)
      ) {
        return;
      }
      userUnitsLoadInFlightKeyRef.current = requestKey;
      try {
        const result = await invoke('list', { scope: 'userUnits', userCode });
        if (!result.ok) {
          void message.warning(result.reason ?? adminText('failedToLoadUserOrganizations'));
          setUserUnits([]);
          return;
        }
        setUserUnits(normalizeDeptUserUnits(result.data));
        userUnitsLoadedKeyRef.current = requestKey;
      } finally {
        if (userUnitsLoadInFlightKeyRef.current === requestKey) {
          userUnitsLoadInFlightKeyRef.current = '';
        }
      }
    },
    [invoke, message],
  );

  const loadUserRoles = useCallback(
    async (userCode: string, force = false) => {
      if (!userCode) {
        setUserRoles([]);
        return;
      }
      const requestKey = userCode;
      if (
        !force &&
        (userRolesLoadInFlightKeyRef.current === requestKey ||
          userRolesLoadedKeyRef.current === requestKey)
      ) {
        return;
      }
      userRolesLoadInFlightKeyRef.current = requestKey;
      try {
        const result = await invoke('list', { scope: 'userRoles', userCode });
        if (!result.ok) {
          void message.warning(result.reason ?? adminText('failedToLoadUserRoles'));
          setUserRoles([]);
          return;
        }
        setUserRoles(normalizeDeptUserRoles(result.data));
        userRolesLoadedKeyRef.current = requestKey;
      } finally {
        if (userRolesLoadInFlightKeyRef.current === requestKey) {
          userRolesLoadInFlightKeyRef.current = '';
        }
      }
    },
    [invoke, message],
  );

  const selectUser = useCallback(
    async (userCode: string, sourceTree = treeData) => {
      if (!userCode) {
        setSelectedUserCode('');
        setSelectedUser(null);
        setUserUnits([]);
        setUserRoles([]);
        return;
      }
      const treeNode = findTreeNode(sourceTree, userCode)?.node as AdminDeptUserTreeRow | undefined;
      const fallback = normalizeDeptUserRow(treeNode?.raw) ?? null;
      setSelectedUserCode(userCode);
      setEditingUnitKey('');
      setEditingRoleKey('');
      setUnitDraft(null);
      setRoleDraft(null);
      setSelectedUnitCode(treeNode?.parentUnit || treeNode?.unitCode || '');
      if (treeNode?.parentUnit) {
        setSelectedUnit(
          (findTreeNode(sourceTree, treeNode.parentUnit)?.node as
            | AdminDeptUserTreeRow
            | undefined) ?? null,
        );
      }
      setSelectedUser(fallback);
      await Promise.all([
        loadUserDetail(userCode, fallback),
        loadUserUnits(userCode),
        loadUserRoles(userCode),
      ]);
    },
    [loadUserDetail, loadUserRoles, loadUserUnits, treeData],
  );

  const selectUnit = useCallback(
    async (unitCode: string, sourceTree = treeData) => {
      if (!unitCode) {
        setSelectedUnitCode('');
        setSelectedUnit(null);
        return;
      }
      const unitNode = findTreeNode(sourceTree, unitCode)?.node as AdminDeptUserTreeRow | undefined;
      const nextUnit = unitNode?.nodeType === 'unit' ? unitNode : null;
      setSelectedUnitCode(unitCode);
      setSelectedUnit(nextUnit);
      const firstUser = (nextUnit?.children ?? []).find(
        (item) => item.nodeType === 'user' && item.userCode,
      );
      if (firstUser?.userCode) {
        await selectUser(firstUser.userCode, sourceTree);
        return;
      }
      setSelectedUserCode('');
      setSelectedUser(null);
      setUserUnits([]);
      setUserRoles([]);
    },
    [selectUser, treeData],
  );

  const startCreateUnit = useCallback(() => {
    if (!selectedUserNode?.userCode) return;
    setRelationTab('userUnits');
    setEditingRoleKey('');
    setRoleDraft(null);
    setEditingUnitKey(NEW_UNIT_KEY);
    setUnitDraft({
      unitCode: '',
      userStation: '',
      userRank: '',
      postRank: '',
      relType: '',
      userOrder: undefined,
      rankMemo: '',
    });
  }, [selectedUserNode?.userCode]);

  const startEditUnit = useCallback((row: AdminDeptUserUnitRow) => {
    setEditingUnitKey(row.key);
    setUnitDraft({
      unitCode: row.unitCode || '',
      userStation: pickString(row.raw, 'userStation'),
      userRank: pickString(row.raw, 'userRank'),
      postRank: pickString(row.raw, 'postRank'),
      relType: pickString(row.raw, 'relType'),
      userOrder: row.userOrder,
      rankMemo: row.rankMemo || '',
    });
  }, []);

  const cancelUnitEdit = useCallback(() => {
    setEditingUnitKey('');
    setUnitDraft(null);
  }, []);

  const saveUnit = useCallback(
    async (row: AdminDeptUserUnitRow) => {
      if (!selectedUserNode?.userCode || !unitDraft) return;
      if (!unitDraft.unitCode) {
        void message.warning(adminText('selectOrganizationMessage'));
        return;
      }
      const result = await invoke(row.key === NEW_UNIT_KEY ? 'create' : 'update', {
        scope: 'userUnits',
        record: buildUserUnitPayload(
          selectedUserNode.userCode,
          unitDraft,
          row.key === NEW_UNIT_KEY ? null : row,
        ),
      });
      if (!result.ok) {
        void message.error(result.reason ?? adminText('failedToSaveTheUserOrganization'));
        return;
      }
      void message.success(result.reason ?? adminText('saved'));
      cancelUnitEdit();
      await loadUserUnits(selectedUserNode.userCode, true);
    },
    [cancelUnitEdit, invoke, loadUserUnits, message, selectedUserNode?.userCode, unitDraft],
  );

  const deleteUnit = useCallback(
    async (row: AdminDeptUserUnitRow) => {
      if (!selectedUserNode?.userCode) return;
      const result = await invoke('delete', {
        scope: 'userUnits',
        record: { ...row, userCode: selectedUserNode.userCode },
      });
      if (!result.ok) {
        void message.error(result.reason ?? adminText('deleteFailed'));
        return;
      }
      void message.success(result.reason ?? adminText('deleted'));
      await loadUserUnits(selectedUserNode.userCode, true);
    },
    [invoke, loadUserUnits, message, selectedUserNode?.userCode],
  );

  const startCreateRole = useCallback(() => {
    if (!selectedUserNode?.userCode) return;
    setRelationTab('userRoles');
    setEditingUnitKey('');
    setUnitDraft(null);
    setEditingRoleKey(NEW_ROLE_KEY);
    setRoleDraft({
      roleCode: '',
      obtainDate: '',
      secedeDate: '',
      changeDesc: '',
    });
  }, [selectedUserNode?.userCode]);

  const startEditRole = useCallback((row: AdminDeptUserRoleRow) => {
    setEditingRoleKey(row.key);
    setRoleDraft({
      roleCode: row.roleCode,
      obtainDate: row.obtainDate || '',
      secedeDate: row.secedeDate || '',
      changeDesc: row.changeDesc || '',
    });
  }, []);

  const cancelRoleEdit = useCallback(() => {
    setEditingRoleKey('');
    setRoleDraft(null);
  }, []);

  const saveRole = useCallback(
    async (row: AdminDeptUserRoleRow) => {
      if (!selectedUserNode?.userCode || !roleDraft) return;
      if (!roleDraft.roleCode) {
        void message.warning(adminText('selectARole'));
        return;
      }
      const result = await invoke(row.key === NEW_ROLE_KEY ? 'create' : 'update', {
        scope: 'userRoles',
        record: buildUserRolePayload(
          selectedUserNode.userCode,
          roleDraft,
          row.key === NEW_ROLE_KEY ? null : row,
        ),
      });
      if (!result.ok) {
        void message.error(result.reason ?? adminText('failedToSaveTheUserRole'));
        return;
      }
      void message.success(result.reason ?? adminText('saved'));
      cancelRoleEdit();
      await loadUserRoles(selectedUserNode.userCode, true);
    },
    [cancelRoleEdit, invoke, loadUserRoles, message, roleDraft, selectedUserNode?.userCode],
  );

  const deleteRole = useCallback(
    async (row: AdminDeptUserRoleRow) => {
      if (!selectedUserNode?.userCode) return;
      const result = await invoke('delete', {
        scope: 'userRoles',
        record: { ...row, userCode: selectedUserNode.userCode },
      });
      if (!result.ok) {
        void message.error(result.reason ?? adminText('deleteFailed'));
        return;
      }
      void message.success(result.reason ?? adminText('deleted'));
      await loadUserRoles(selectedUserNode.userCode, true);
    },
    [invoke, loadUserRoles, message, selectedUserNode?.userCode],
  );

  const loadTree = useCallback(
    async (preferredUserCode?: string, force = false) => {
      const requestKey = JSON.stringify({
        viewId: pageModuleRef.current.viewId,
        keyword: treeKeyword,
      });
      if (
        !force &&
        (treeLoadInFlightKeyRef.current === requestKey || treeLoadedKeyRef.current === requestKey)
      ) {
        return;
      }
      treeLoadInFlightKeyRef.current = requestKey;
      setTreeLoading(true);
      try {
        const result = await invoke('list', { page: { pageNo: 1, pageSize: -1 } });
        if (!result.ok) {
          setTreeData([]);
          setSelectedUnitCode('');
          setSelectedUserCode('');
          setSelectedUnit(null);
          setSelectedUser(null);
          setUserUnits([]);
          setUserRoles([]);
          void message.warning(result.reason ?? adminText('failedToLoadDepartmentUsers'));
          return;
        }
        const normalizedTree = normalizeDeptUserTree(result.data);
        setTreeData(normalizedTree);
        treeLoadedKeyRef.current = requestKey;

        const firstUnit = findFirstUnitNode(normalizedTree);
        const preferredUserNode = preferredUserCode
          ? (findTreeNode(normalizedTree, preferredUserCode)?.node as
              | AdminDeptUserTreeRow
              | undefined)
          : undefined;
        const nextUserNode =
          preferredUserNode?.nodeType === 'user' && preferredUserNode.userCode
            ? preferredUserNode
            : ((firstUnit?.children ?? []).find(
                (item) => item.nodeType === 'user' && item.userCode,
              ) ?? null);
        const nextUnitCode =
          nextUserNode?.parentUnit || nextUserNode?.unitCode || firstUnit?.unitCode || '';
        setSelectedUnitCode(nextUnitCode);
        setSelectedUnit(
          nextUnitCode
            ? ((findTreeNode(normalizedTree, nextUnitCode)?.node as
                | AdminDeptUserTreeRow
                | undefined) ?? firstUnit)
            : firstUnit,
        );
        if (nextUserNode?.userCode) {
          await selectUser(nextUserNode.userCode, normalizedTree);
        } else {
          setSelectedUserCode('');
          setSelectedUser(null);
          setUserUnits([]);
          setUserRoles([]);
        }
      } finally {
        if (treeLoadInFlightKeyRef.current === requestKey) {
          treeLoadInFlightKeyRef.current = '';
        }
        setTreeLoading(false);
      }
    },
    [invoke, message, selectUser, treeKeyword],
  );

  loadTreeRef.current = loadTree;

  const treeColumns = useMemo<TableColumnsType<AdminDeptUserTreeRow>>(
    () => [
      { title: adminText('organizationUser'), dataIndex: 'unitName', key: 'name', ellipsis: true },
      { title: adminText('codeLoginName'), dataIndex: 'unitCode', key: 'code', width: 100 },
      {
        title: adminText('type'),
        dataIndex: 'nodeType',
        key: 'nodeType',
        width: 70,
        align: 'center',
        render: (value: AdminDeptUserTreeRow['nodeType']) =>
          value === 'unit' ? adminText('organization') : adminText('user'),
      },
      { title: adminText('status'), dataIndex: 'raw', key: 'status', width: 70, align: 'center' },
    ],
    [locale],
  );

  const unitRows = useMemo(() => {
    if (editingUnitKey === NEW_UNIT_KEY) {
      return [
        {
          id: NEW_UNIT_KEY,
          key: NEW_UNIT_KEY,
          unitName: '',
          raw: {},
        },
        ...userUnits,
      ] as AdminDeptUserUnitRow[];
    }
    return userUnits;
  }, [locale, editingUnitKey, userUnits]);

  const roleRows = useMemo(() => {
    if (editingRoleKey === NEW_ROLE_KEY) {
      return [
        {
          id: NEW_ROLE_KEY,
          key: NEW_ROLE_KEY,
          roleCode: '',
          roleName: '',
          raw: {},
        },
        ...userRoles,
      ] as AdminDeptUserRoleRow[];
    }
    return userRoles;
  }, [locale, editingRoleKey, userRoles]);

  const userUnitColumns = useMemo<TableColumnsType<AdminDeptUserUnitRow>>(
    () => [
      {
        title: adminText('organization'),
        dataIndex: 'unitName',
        key: 'unitName',
        ellipsis: true,
        render: (value: string | undefined, row) =>
          editingUnitKey === row.key ? (
            <AdminUnitsBlock
              pluginContext={pluginContext}
              pageModule={pageModule}
              size="small"
              value={unitDraft?.unitCode}
              onChange={(nextValue) =>
                setUnitDraft((previous) => ({
                  ...(previous ?? { unitCode: '' }),
                  unitCode: String(nextValue ?? ''),
                }))
              }
            />
          ) : (
            <Tooltip title={row.unitPathName ? `${row.unitPathName}/${value || ''}` : value || ''}>
              <span>{value || row.unitCode || '-'}</span>
            </Tooltip>
          ),
      },
      {
        title: adminText('station'),
        dataIndex: 'userStationText',
        key: 'userStationText',
        ellipsis: true,
        render: (value: string | undefined, row) =>
          editingUnitKey === row.key ? (
            <AdminDictsBlock
              pluginContext={pluginContext}
              catalogCode="ST"
              size="small"
              value={unitDraft?.userStation}
              onChange={(nextValue) =>
                setUnitDraft((previous) => ({
                  ...(previous ?? { unitCode: '' }),
                  userStation: nextValue,
                }))
              }
            />
          ) : (
            value || pickString(row.raw, 'userStation') || '-'
          ),
      },
      {
        title: adminText('jobTitle'),
        dataIndex: 'userRankText',
        key: 'userRankText',
        ellipsis: true,
        render: (value: string | undefined, row) =>
          editingUnitKey === row.key ? (
            <AdminDictsBlock
              pluginContext={pluginContext}
              catalogCode="RT"
              size="small"
              value={unitDraft?.userRank}
              onChange={(nextValue) =>
                setUnitDraft((previous) => ({
                  ...(previous ?? { unitCode: '' }),
                  userRank: nextValue,
                }))
              }
            />
          ) : (
            value || pickString(row.raw, 'userRank') || '-'
          ),
      },
      {
        title: adminText('rank'),
        dataIndex: 'userPostText',
        key: 'userPostText',
        ellipsis: true,
        render: (value: string | undefined, row) =>
          editingUnitKey === row.key ? (
            <AdminDictsBlock
              pluginContext={pluginContext}
              catalogCode="PR"
              size="small"
              value={unitDraft?.postRank}
              onChange={(nextValue) =>
                setUnitDraft((previous) => ({
                  ...(previous ?? { unitCode: '' }),
                  postRank: nextValue,
                }))
              }
            />
          ) : (
            value || pickString(row.raw, 'postRank') || '-'
          ),
      },
      {
        title: adminText('relation'),
        dataIndex: 'relTypeText',
        key: 'relTypeText',
        ellipsis: true,
        render: (value: string | undefined, row) =>
          editingUnitKey === row.key ? (
            <AdminDictsBlock
              pluginContext={pluginContext}
              catalogCode="RL"
              size="small"
              value={unitDraft?.relType}
              onChange={(nextValue) =>
                setUnitDraft((previous) => ({
                  ...(previous ?? { unitCode: '' }),
                  relType: nextValue,
                }))
              }
            />
          ) : (
            value || pickString(row.raw, 'relType') || '-'
          ),
      },
      {
        title: adminText('description'),
        dataIndex: 'rankMemo',
        key: 'rankMemo',
        ellipsis: true,
        render: (value: string | undefined, row) =>
          editingUnitKey === row.key ? (
            <Input
              size="small"
              value={unitDraft?.rankMemo}
              onChange={(event) =>
                setUnitDraft((previous) => ({
                  ...(previous ?? { unitCode: '' }),
                  rankMemo: getAdminInputEventValue(event),
                }))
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
          editingUnitKey === row.key ? (
            <span className="admin-table__actions">
              <Tooltip title={adminText('saveOrganizationRelation')}>
                <Button
                  size="small"
                  className="admin-icon-button"
                  icon={<Check size={14} />}
                  onClick={() => void saveUnit(row)}
                />
              </Tooltip>
              <Tooltip title={adminText('cancelEditing')}>
                <Button
                  size="small"
                  className="admin-icon-button admin-icon-button--danger"
                  icon={<X size={14} />}
                  onClick={cancelUnitEdit}
                />
              </Tooltip>
            </span>
          ) : (
            <span className="admin-table__actions">
              <Tooltip title={adminText('editOrganizationRelation')}>
                <Button
                  size="small"
                  className="admin-icon-button"
                  icon={<Pencil size={14} />}
                  disabled={Boolean(editingUnitKey)}
                  onClick={() => startEditUnit(row)}
                />
              </Tooltip>
              <Tooltip title={adminText('deleteOrganizationRelation')}>
                <Popconfirm
                  title={adminText('deleteUserOrganizationConfirm', {
                    name: row.unitName || row.unitCode || '',
                  })}
                  onConfirm={() => void deleteUnit(row)}
                >
                  <Button
                    size="small"
                    danger
                    className="admin-icon-button admin-icon-button--danger"
                    icon={<Trash2 size={14} />}
                    disabled={Boolean(editingUnitKey)}
                  />
                </Popconfirm>
              </Tooltip>
            </span>
          ),
      },
    ],
    [
      locale,
      cancelUnitEdit,
      deleteUnit,
      editingUnitKey,
      pageModule,
      pluginContext,
      saveUnit,
      startEditUnit,
      unitDraft,
    ],
  );

  const userRoleColumns = useMemo<TableColumnsType<AdminDeptUserRoleRow>>(
    () => [
      {
        title: adminText('role'),
        dataIndex: 'roleName',
        key: 'roleName',
        ellipsis: true,
        render: (value: string | undefined, row) =>
          editingRoleKey === row.key ? (
            <AdminRolesBlock
              pluginContext={pluginContext}
              size="small"
              value={roleDraft?.roleCode}
              disabled={row.key !== NEW_ROLE_KEY}
              onChange={(nextValue) =>
                setRoleDraft((previous) => ({
                  ...(previous ?? { roleCode: '' }),
                  roleCode: nextValue,
                }))
              }
            />
          ) : (
            value || row.roleCode || '-'
          ),
      },
      {
        title: adminText('code'),
        dataIndex: 'roleCode',
        key: 'roleCode',
        ellipsis: true,
        render: (value: string | undefined) => value || '-',
      },
      {
        title: adminText('validityPeriod'),
        key: 'dateRange',
        ellipsis: true,
        render: (_, row) =>
          editingRoleKey === row.key ? (
            <DatePicker.RangePicker
              size="small"
              value={
                roleDraft?.obtainDate || roleDraft?.secedeDate
                  ? [
                      roleDraft.obtainDate ? dayjs(roleDraft.obtainDate) : null,
                      roleDraft.secedeDate ? dayjs(roleDraft.secedeDate) : null,
                    ]
                  : null
              }
              onChange={(_, dateStrings) =>
                setRoleDraft((previous) => ({
                  ...(previous ?? { roleCode: '' }),
                  obtainDate: dateStrings[0] || '',
                  secedeDate: dateStrings[1] || '',
                }))
              }
            />
          ) : (
            formatDateRange(row.obtainDate, row.secedeDate)
          ),
      },
      {
        title: adminText('description'),
        dataIndex: 'changeDesc',
        key: 'changeDesc',
        ellipsis: true,
        render: (value: string | undefined, row) =>
          editingRoleKey === row.key ? (
            <Input
              size="small"
              value={roleDraft?.changeDesc}
              onChange={(event) =>
                setRoleDraft((previous) => ({
                  ...(previous ?? { roleCode: '' }),
                  changeDesc: getAdminInputEventValue(event),
                }))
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
          editingRoleKey === row.key ? (
            <span className="admin-table__actions">
              <Tooltip title={adminText('saveRoleRelation')}>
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
            </span>
          ) : (
            <span className="admin-table__actions">
              <Tooltip title={adminText('editRoleRelation')}>
                <Button
                  size="small"
                  className="admin-icon-button"
                  icon={<Pencil size={14} />}
                  disabled={Boolean(editingRoleKey)}
                  onClick={() => startEditRole(row)}
                />
              </Tooltip>
              <Tooltip title={adminText('deleteRoleRelation')}>
                <Popconfirm
                  title={adminText('deleteUserRoleConfirm', {
                    name: row.roleName || row.roleCode || '',
                  })}
                  onConfirm={() => void deleteRole(row)}
                >
                  <Button
                    size="small"
                    danger
                    className="admin-icon-button admin-icon-button--danger"
                    icon={<Trash2 size={14} />}
                    disabled={Boolean(editingRoleKey)}
                  />
                </Popconfirm>
              </Tooltip>
            </span>
          ),
      },
    ],
    [
      locale,
      cancelRoleEdit,
      deleteRole,
      editingRoleKey,
      pluginContext,
      roleDraft,
      saveRole,
      startEditRole,
    ],
  );

  useEffect(() => {
    const initialLoadKey = `${pageModule.hostNamespace}:${pageModule.viewId}`;
    if (initialLoadKeyRef.current === initialLoadKey) {
      return;
    }
    initialLoadKeyRef.current = initialLoadKey;
    treeLoadedKeyRef.current = '';
    userDetailLoadedKeyRef.current = '';
    userUnitsLoadedKeyRef.current = '';
    userRolesLoadedKeyRef.current = '';
    void loadTreeRef.current?.(undefined, true);
  }, [pageModule.hostNamespace, pageModule.viewId]);

  const userStatus = formatStatus(selectedUserNode?.userStatus);
  const userType = formatUserType(selectedUserNode?.userType);
  const relationExtra = selectedUserNode ? (
    <div className="admin-menu-tools">
      {relationTab === 'userUnits' ? (
        <Tooltip title={adminText('addUserOrganization')}>
          <Button
            size="small"
            className="admin-icon-button"
            icon={<Plus size={14} />}
            disabled={Boolean(editingUnitKey)}
            onClick={startCreateUnit}
          />
        </Tooltip>
      ) : (
        <Tooltip title={adminText('addUserRole')}>
          <Button
            size="small"
            className="admin-icon-button"
            icon={<Plus size={14} />}
            disabled={Boolean(editingRoleKey)}
            onClick={startCreateRole}
          />
        </Tooltip>
      )}
    </div>
  ) : null;

  return (
    <section className="admin-page admin-management-page">
      <ResizableSplitPane>
        <div className="admin-catalog-list">
          <div className="admin-section-title">
            <span>{adminText('departmentUser')}</span>
          </div>

          <div className="admin-params-list">
            <Input
              allowClear
              size="small"
              placeholder={adminText('enterOrganizationOrUserName')}
              value={treeKeyword}
              onChange={(event) => setTreeKeyword(getAdminInputEventValue(event))}
              onPressEnter={() => void loadTree(selectedUserCode, true)}
            />
            <div className="admin-params__actions">
              <Button
                size="small"
                type="primary"
                icon={<Search size={14} />}
                onClick={() => void loadTree(selectedUserCode, true)}
                disabled={treeLoading}
              >
                {adminText('search')}
              </Button>
              <Button
                size="small"
                icon={<RefreshCw size={14} />}
                onClick={() => {
                  setTreeKeyword('');
                  void loadTree(selectedUserCode, true);
                }}
                disabled={treeLoading}
              >
                {adminText('reset')}
              </Button>
            </div>
          </div>

          <AdminTreeBlock<AdminDeptUserTreeRow>
            columns={treeColumns}
            rowKey="key"
            loading={treeLoading}
            treeData={filteredTree}
            selectedKeys={
              selectedUserCode ? [selectedUserCode] : selectedUnitCode ? [selectedUnitCode] : []
            }
            onSelect={(_, info) => {
              const node = info.node as AdminDeptUserTreeRow;
              if (node.nodeType === 'unit') {
                void selectUnit(String(node.unitCode ?? ''), filteredTree);
              } else {
                void selectUser(String(node.userCode ?? ''), filteredTree);
              }
            }}
            titleRender={(node) => {
              const row = node as AdminDeptUserTreeRow;
              return (
                <UnitTreeTitle
                  node={row}
                  selected={
                    row.nodeType === 'unit'
                      ? row.unitCode === selectedUnitCode
                      : row.userCode === selectedUserCode
                  }
                  onSelect={() =>
                    row.nodeType === 'unit'
                      ? void selectUnit(String(row.unitCode ?? ''), filteredTree)
                      : void selectUser(String(row.userCode ?? ''), filteredTree)
                  }
                />
              );
            }}
          />
        </div>

        <section className="admin-detail-panel">
          <div className="admin-detail-summary">
            {selectedUserNode ? (
              <div className="admin-detail-summary__line">
                <span className="admin-detail-summary__title">
                  {selectedUserNode.userName ||
                    selectedUserNode.loginName ||
                    selectedUserNode.userCode ||
                    adminText('unnamedUser')}
                </span>
              </div>
            ) : (
              <span className="admin-detail-summary__empty">
                {adminText('selectAUserOnTheLeft')}
              </span>
            )}
          </div>

          {selectedUserNode ? (
            <div className="admin-detail-content">
              <Form layout="vertical" className="admin-form--compact admin-form--readonly">
                <div className="admin-form__grid admin-form__grid__cols__4">
                  <Form.Item label={adminText('userId')}>
                    <Input
                      size="small"
                      className="admin-form__control admin-form__control--input admin-form__control--readonly"
                      value={selectedUserNode.userCode || '-'}
                      readOnly
                    />
                  </Form.Item>
                  <Form.Item label={adminText('loginName')}>
                    <Input
                      size="small"
                      className="admin-form__control admin-form__control--input admin-form__control--readonly"
                      value={selectedUserNode.loginName || '-'}
                      readOnly
                    />
                  </Form.Item>
                  <Form.Item label={adminText('userName')}>
                    <Input
                      size="small"
                      className="admin-form__control admin-form__control--input admin-form__control--readonly"
                      value={selectedUserNode.userName || '-'}
                      readOnly
                    />
                  </Form.Item>
                  <Form.Item label={adminText('affiliatedOrganization')}>
                    <Input
                      size="small"
                      className="admin-form__control admin-form__control--input admin-form__control--readonly"
                      value={selectedUnitNode?.unitName || selectedUnitNode?.unitCode || '-'}
                      readOnly
                    />
                  </Form.Item>
                  <Form.Item label={adminText('employeeNumber')}>
                    <Input
                      size="small"
                      className="admin-form__control admin-form__control--input admin-form__control--readonly"
                      value={selectedUserNode.jobNumber || '-'}
                      readOnly
                    />
                  </Form.Item>
                  <Form.Item label={adminText('phone')}>
                    <Input
                      size="small"
                      className="admin-form__control admin-form__control--input admin-form__control--readonly"
                      value={selectedUserNode.phoneNumber || '-'}
                      readOnly
                    />
                  </Form.Item>
                  <Form.Item label={adminText('email')}>
                    <Input
                      size="small"
                      className="admin-form__control admin-form__control--input admin-form__control--readonly"
                      value={selectedUserNode.emailId || '-'}
                      readOnly
                    />
                  </Form.Item>
                  <Form.Item label={adminText('order')}>
                    <Input
                      size="small"
                      className="admin-form__control admin-form__control--input admin-form__control--readonly"
                      value={selectedUserNode.userOrder ?? '-'}
                      readOnly
                    />
                  </Form.Item>
                  <Form.Item label={adminText('tags')}>
                    <Input
                      size="small"
                      className="admin-form__control admin-form__control--input admin-form__control--readonly"
                      value={selectedUserNode.userTag || '-'}
                      readOnly
                    />
                  </Form.Item>
                  <Form.Item label={adminText('ldapIdentifier')}>
                    <Input
                      size="small"
                      className="admin-form__control admin-form__control--input admin-form__control--readonly"
                      value={selectedUserNode.userWord || '-'}
                      readOnly
                    />
                  </Form.Item>
                  <Form.Item label={adminText('type')}>
                    <Tag color={userType.color}>{userType.text}</Tag>
                  </Form.Item>
                  <Form.Item label={adminText('status')}>
                    <Tag color={userStatus.color}>{userStatus.text}</Tag>
                  </Form.Item>
                </div>
              </Form>

              <Tabs
                activeKey={relationTab}
                onChange={(key) => setRelationTab(key as RelationTabKey)}
                tabBarExtraContent={relationExtra}
                items={[
                  {
                    key: 'userUnits',
                    label: adminText('userOrganizations'),
                    children: (
                      <Table<AdminDeptUserUnitRow>
                        className="admin-table--compact"
                        size="small"
                        rowKey="key"
                        columns={userUnitColumns}
                        dataSource={unitRows}
                        pagination={false}
                        tableLayout="fixed"
                        scroll={{ y: 260 }}
                        locale={{ emptyText: adminText('thisUserHasNoOrganizationRelations') }}
                      />
                    ),
                  },
                  {
                    key: 'userRoles',
                    label: adminText('userRoles'),
                    children: (
                      <Table<AdminDeptUserRoleRow>
                        className="admin-table--compact"
                        size="small"
                        rowKey="key"
                        columns={userRoleColumns}
                        dataSource={roleRows}
                        pagination={false}
                        tableLayout="fixed"
                        scroll={{ y: 260 }}
                        locale={{ emptyText: adminText('thisUserHasNoRoleRelations') }}
                      />
                    ),
                  },
                ]}
              />
            </div>
          ) : (
            <Empty className="admin-empty" />
          )}
        </section>
      </ResizableSplitPane>
    </section>
  );
}
