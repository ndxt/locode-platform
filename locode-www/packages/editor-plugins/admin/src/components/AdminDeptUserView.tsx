import { App, Button, Descriptions, Empty, Form, Input, Modal, Popconfirm, Spin, Switch, Table, Tag, Tooltip, Tree } from 'antd';
import type { TableColumnsType, TreeProps } from 'antd';
import { Building2, Pencil, Plus, RefreshCw, Search, Trash2, UserRound } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { invokeAdminHostAction } from '../admin-host';
import { AdminSplitPane } from './AdminSplitPane';
import { AdminDictsBlock } from '../block/AdminDictsBlock';
import { AdminRolesBlock } from '../block/AdminRolesBlock';
import { AdminUnitsBlock } from '../block/AdminUnitsBlock';
import { buildTree, findTreeNode, searchTree } from '../admin-tree-utils';
import type {
  AdminDeptUserFormValues,
  AdminDeptUserRoleFormValues,
  AdminDeptUserRoleRow,
  AdminDeptUserRow,
  AdminDeptUserTreeRow,
  AdminDeptUserUnitFormValues,
  AdminDeptUserUnitRow,
  AdminDeptUserViewProps,
  AdminHostAction,
  AdminPageModule,
} from '../types';
import '../styles/admin-split-pane.css';
import '../styles/admin-dept-view.css';

const EMPTY_USER_FORM: AdminDeptUserFormValues = {
  loginName: '',
  userName: '',
  unitCode: '',
  userStation: '',
  userRank: '',
  postRank: '',
  phoneNumber: '',
  emailId: '',
  jobNumber: '',
  userOrder: undefined,
  userTag: '',
  newPassword: '',
  userStatus: true,
};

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

function pickNumber(record: Record<string, unknown> | undefined, key: string, fallback = 0): number {
  const value = record?.[key];
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value === 'string' && value.trim()) {
    const parsed = Number(value);
    if (Number.isFinite(parsed)) return parsed;
  }
  return fallback;
}

function normalizeUserStatus(value: unknown): boolean {
  return value !== 'F' && value !== false;
}

function formatStatus(value?: string): { text: string; color: string } {
  if (value === 'T') return { text: '在职', color: 'green' };
  if (value === 'F') return { text: '离职', color: 'red' };
  if (value === 'W') return { text: '未加入', color: 'orange' };
  return { text: value || '未知', color: 'default' };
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
        .map((userRow: unknown, userIndex: number): AdminDeptUserTreeRow | undefined => {
          const normalized = normalizeDeptUserRow(userRow);
          if (!normalized) return undefined;
          const userCode = normalized.userCode.trim();
          if (!userCode) return undefined;
          return {
            id: `${unitCode || unitName}-${userCode}`,
            key: `${unitCode || unitName}-${userCode}`,
            nodeType: 'user',
            unitCode,
            unitName,
            parentUnit: pickString(row, 'parentUnit'),
            userCode,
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
      const children = [...childUnits, ...userChildren];
      return {
        id: unitCode || unitName || `unit-${index}`,
        key: unitCode || unitName || `unit-${index}`,
        nodeType: 'unit',
        unitCode,
        unitName,
        parentUnit: pickString(row, 'parentUnit'),
        raw: { ...row },
        ...(children.length ? { children } : {}),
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
        if (left.nodeType !== right.nodeType) {
          return left.nodeType === 'unit' ? -1 : 1;
        }
        return String(left.unitName ?? left.userName ?? left.loginName ?? '')
          .localeCompare(String(right.unitName ?? right.userName ?? right.loginName ?? ''), 'zh-Hans-CN');
      });

  return sortNodes(tree);
}

function normalizeDeptUserDetail(value: unknown, fallback?: AdminDeptUserRow | null): AdminDeptUserRow | null {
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
        id: userUnitId || `${unitCode || unitName}-${Date.now().toString(36)}`,
        key: userUnitId || `${unitCode || unitName}-${Date.now().toString(36)}`,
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

function buildUserFormValues(user?: AdminDeptUserRow | null): AdminDeptUserFormValues {
  return {
    loginName: user?.loginName ?? '',
    userName: user?.userName ?? '',
    unitCode: resolveUnitCode(user?.raw),
    userStation: pickString(user?.raw, 'userStation'),
    userRank: pickString(user?.raw, 'userRank'),
    postRank: pickString(user?.raw, 'postRank'),
    phoneNumber: user?.phoneNumber ?? '',
    emailId: user?.emailId ?? '',
    jobNumber: user?.jobNumber ?? '',
    userOrder: user?.userOrder,
    userTag: user?.userTag ?? '',
    newPassword: '',
    userStatus: normalizeUserStatus(user?.userStatus),
  };
}

function buildUserPayload(
  topUnit: string,
  values: AdminDeptUserFormValues,
  base?: AdminDeptUserRow | null,
): Record<string, unknown> {
  return {
    ...(base?.raw ?? {}),
    ...(base ? { userCode: base.userCode } : {}),
    topUnit,
    loginName: values.loginName.trim(),
    userName: values.userName.trim(),
    unitCode: values.unitCode || '',
    userStation: values.userStation || '',
    userRank: values.userRank || '',
    postRank: values.postRank || '',
    phoneNumber: values.phoneNumber || '',
    emailId: values.emailId || '',
    jobNumber: values.jobNumber || '',
    userOrder: values.userOrder,
    userTag: values.userTag || '',
    ...(values.newPassword ? { newPassword: values.newPassword } : {}),
    userStatus: values.userStatus === false ? 'F' : 'T',
  };
}

function buildUserUnitPayload(
  topUnit: string,
  userCode: string,
  values: AdminDeptUserUnitFormValues,
  row?: AdminDeptUserUnitRow | null,
): Record<string, unknown> {
  return {
    ...(row?.raw ?? {}),
    ...(row?.userUnitId ? { userUnitId: row.userUnitId } : {}),
    topUnit,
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
  topUnit: string,
  userCode: string,
  values: AdminDeptUserRoleFormValues,
  row?: AdminDeptUserRoleRow | null,
): Record<string, unknown> {
  return {
    ...(row?.raw ?? {}),
    ...(row?.userRoleId ? { userRoleId: row.userRoleId } : {}),
    topUnit,
    userCode,
    roleCode: values.roleCode,
    changeDesc: values.changeDesc || '',
  };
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
  return (
    <div
      className={`admin-dept-tree__title${selected ? ' admin-dept-tree__title--selected' : ''}`}
      onClick={(event) => {
        event.stopPropagation();
        onSelect();
      }}
    >
      <div className="admin-dept-tree__title-main">
        {node.nodeType === 'unit' ? <Building2 size={14} /> : <UserRound size={14} />}
        <span className="admin-dept-tree__name">{node.unitName || node.userName || node.loginName || '-'}</span>
      </div>
      <span className="admin-dept-tree__code">
        {node.nodeType === 'unit' ? node.unitCode || '-' : node.loginName || node.userCode || '-'}
      </span>
    </div>
  );
}

function findFirstUnitNode(nodes: AdminDeptUserTreeRow[]): AdminDeptUserTreeRow | null {
  for (const node of nodes) {
    if (node.nodeType === 'unit' && node.unitCode) {
      return node;
    }
    if (Array.isArray(node.children) && node.children.length > 0) {
      const childNode = findFirstUnitNode(node.children);
      if (childNode) {
        return childNode;
      }
    }
  }
  return null;
}

export function AdminDeptUserView({ pageModule, pluginContext }: AdminDeptUserViewProps) {
  const { message } = App.useApp();
  const [treeData, setTreeData] = useState<AdminDeptUserTreeRow[]>([]);
  const [treeLoading, setTreeLoading] = useState(false);
  const [treeKeyword, setTreeKeyword] = useState('');
  const [selectedUnitCode, setSelectedUnitCode] = useState('');
  const [selectedUserCode, setSelectedUserCode] = useState('');
  const [selectedUnit, setSelectedUnit] = useState<AdminDeptUserTreeRow | null>(null);
  const [selectedUser, setSelectedUser] = useState<AdminDeptUserRow | null>(null);
  const [unitUsers, setUnitUsers] = useState<AdminDeptUserRow[]>([]);
  const [userUnits, setUserUnits] = useState<AdminDeptUserUnitRow[]>([]);
  const [userRoles, setUserRoles] = useState<AdminDeptUserRoleRow[]>([]);
  const [userModalOpen, setUserModalOpen] = useState(false);
  const [editingUserCode, setEditingUserCode] = useState('');
  const [userSaving, setUserSaving] = useState(false);
  const [userUnitModalOpen, setUserUnitModalOpen] = useState(false);
  const [editingUserUnit, setEditingUserUnit] = useState<AdminDeptUserUnitRow | null>(null);
  const [userUnitSaving, setUserUnitSaving] = useState(false);
  const [userRoleModalOpen, setUserRoleModalOpen] = useState(false);
  const [editingUserRole, setEditingUserRole] = useState<AdminDeptUserRoleRow | null>(null);
  const [userRoleSaving, setUserRoleSaving] = useState(false);
  const [userForm] = Form.useForm<AdminDeptUserFormValues>();
  const [userUnitForm] = Form.useForm<AdminDeptUserUnitFormValues>();
  const [userRoleForm] = Form.useForm<AdminDeptUserRoleFormValues>();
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

  const selectedUnitNode = useMemo(
    () => selectedUnit ?? findTreeNode(treeData, selectedUnitCode)?.node ?? null,
    [selectedUnit, selectedUnitCode, treeData],
  );

  const selectedUserNode = useMemo(
    () => selectedUser ?? (findTreeNode(treeData, selectedUserCode)?.node as AdminDeptUserRow | undefined) ?? null,
    [selectedUser, selectedUserCode, treeData],
  );

  const currentTopUnit = useMemo(
    () =>
      pickString(selectedUserNode?.raw, 'topUnit') ||
      pickString(selectedUnitNode?.raw, 'topUnit') ||
      pickString(treeData[0]?.raw, 'topUnit') ||
      '',
    [selectedUserNode, selectedUnitNode, treeData],
  );

  const filteredTree = useMemo(
    () =>
      searchTree(treeData, treeKeyword, {
        keys: ['unitName', 'userName', 'loginName', 'unitCode', 'userCode'],
      }) as AdminDeptUserTreeRow[],
    [treeData, treeKeyword],
  );

  const unitUsersForSelectedUnit = useMemo(
    () =>
      (selectedUnitNode?.children ?? [])
        .filter((item) => item.nodeType === 'user' && item.userCode)
        .map((item) => ({
          id: item.id,
          key: item.key,
          userCode: item.userCode || '',
          userName: item.userName || '',
          loginName: item.loginName || '',
          userStatus: item.raw ? pickString(item.raw, 'userStatus') : '',
          phoneNumber: item.raw ? pickString(item.raw, 'phoneNumber') : '',
          emailId: item.raw ? pickString(item.raw, 'emailId') : '',
          jobNumber: item.raw ? pickString(item.raw, 'jobNumber') : '',
          userOrder: item.raw ? pickNumber(item.raw, 'userOrder', 0) || undefined : undefined,
          userTag: item.raw ? pickString(item.raw, 'userTag') : '',
          raw: item.raw,
        })) as AdminDeptUserRow[],
    [selectedUnitNode],
  );

  const userStatus = useMemo(
    () => formatStatus(selectedUserNode?.userStatus),
    [selectedUserNode?.userStatus],
  );

  const userType = useMemo(() => {
    if (selectedUserNode?.userType === 'R') return { text: '自行注册', color: 'green' };
    if (selectedUserNode?.userType === 'M') return { text: '系统创建', color: 'blue' };
    return { text: selectedUserNode?.userType || '未知', color: 'default' };
  }, [selectedUserNode?.userType]);

  const loadTree = useCallback(
    async (preferredUserCode?: string) => {
      const requestKey = JSON.stringify({
        viewId: pageModuleRef.current.viewId,
        keyword: treeKeyword,
      });
      if (
        treeLoadInFlightKeyRef.current === requestKey ||
        treeLoadedKeyRef.current === requestKey
      ) {
        return;
      }
      treeLoadInFlightKeyRef.current = requestKey;
      setTreeLoading(true);
      try {
        const result = await invoke('list', {
          page: { pageNo: 1, pageSize: -1 },
        });
        if (!result.ok) {
          setTreeData([]);
          setSelectedUnitCode('');
          setSelectedUserCode('');
          setSelectedUnit(null);
          setSelectedUser(null);
          setUnitUsers([]);
          setUserUnits([]);
          setUserRoles([]);
          message.warning(result.reason ?? '部门用户读取失败。');
          return;
        }
        const normalizedTree = normalizeDeptUserTree(result.data);
        setTreeData(normalizedTree);
        treeLoadedKeyRef.current = requestKey;

        const firstUnit = findFirstUnitNode(normalizedTree);
        const preferredUserNode = preferredUserCode
          ? (findTreeNode(normalizedTree, preferredUserCode)?.node as AdminDeptUserTreeRow | undefined)
          : undefined;
        const selectedUserTreeNode = selectedUserCode
          ? (findTreeNode(normalizedTree, selectedUserCode)?.node as AdminDeptUserTreeRow | undefined)
          : undefined;
        const nextUserNode =
          (preferredUserNode?.nodeType === 'user' && preferredUserNode.userCode
            ? preferredUserNode
            : undefined) ??
          (selectedUserTreeNode?.nodeType === 'user' && selectedUserTreeNode.userCode
            ? selectedUserTreeNode
            : undefined) ??
          (firstUnit?.children ?? []).find((item) => item.nodeType === 'user' && item.userCode) ??
          null;
        const nextUnitCode =
          nextUserNode?.nodeType === 'user'
            ? nextUserNode.parentUnit || nextUserNode.unitCode || firstUnit?.unitCode || ''
            : firstUnit?.unitCode || '';
        setSelectedUnitCode(nextUnitCode);
        setSelectedUnit(
          nextUnitCode ? (findTreeNode(normalizedTree, nextUnitCode)?.node as AdminDeptUserTreeRow | undefined) ?? firstUnit : firstUnit,
        );
        setUnitUsers(
          nextUnitCode
            ? (findTreeNode(normalizedTree, nextUnitCode)?.node as AdminDeptUserTreeRow | undefined)?.children?.filter((item) => item.nodeType === 'user').map((item) => ({
                id: item.id,
                key: item.key,
                userCode: item.userCode || '',
                userName: item.userName || '',
                loginName: item.loginName || '',
                raw: item.raw,
              })) as AdminDeptUserRow[] ?? []
            : [],
        );
        if (nextUserNode?.nodeType === 'user' && nextUserNode.userCode) {
          await selectUser(nextUserNode.userCode, normalizedTree);
        } else if (!nextUserNode) {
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
    [invoke, message, selectedUserCode, treeKeyword],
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
          message.warning(result.reason ?? '用户详情读取失败。');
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
    async (userCode: string) => {
      if (!userCode) {
        setUserUnits([]);
        return;
      }
      const requestKey = userCode;
      if (
        userUnitsLoadInFlightKeyRef.current === requestKey ||
        userUnitsLoadedKeyRef.current === requestKey
      ) {
        return;
      }
      userUnitsLoadInFlightKeyRef.current = requestKey;
      try {
        const result = await invoke('list', {
          scope: 'userUnits',
          userCode,
        });
        if (!result.ok) {
          message.warning(result.reason ?? '用户机构读取失败。');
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
    async (userCode: string) => {
      if (!userCode) {
        setUserRoles([]);
        return;
      }
      const requestKey = userCode;
      if (
        userRolesLoadInFlightKeyRef.current === requestKey ||
        userRolesLoadedKeyRef.current === requestKey
      ) {
        return;
      }
      userRolesLoadInFlightKeyRef.current = requestKey;
      try {
        const result = await invoke('list', {
          scope: 'userRoles',
          userCode,
        });
        if (!result.ok) {
          message.warning(result.reason ?? '用户角色读取失败。');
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
      const node = findTreeNode(sourceTree, userCode)?.node as AdminDeptUserTreeRow | undefined;
      const fallback = normalizeDeptUserRow(node?.raw) ?? null;
      setSelectedUserCode(userCode);
      setSelectedUnitCode(node?.parentUnit || node?.unitCode || selectedUnitCode || '');
      setSelectedUnit(
        node?.parentUnit
          ? ((findTreeNode(sourceTree, node.parentUnit)?.node as AdminDeptUserTreeRow | undefined) ?? selectedUnit)
          : selectedUnit,
      );
      setSelectedUser(fallback);
      await Promise.all([
        loadUserDetail(userCode, fallback),
        loadUserUnits(userCode),
        loadUserRoles(userCode),
      ]);
    },
    [loadUserDetail, loadUserRoles, loadUserUnits, selectedUnit, selectedUnitCode, treeData],
  );

  const selectUnit = useCallback(
    async (unitCode: string, sourceTree = treeData) => {
      if (!unitCode) {
        setSelectedUnitCode('');
        setSelectedUnit(null);
        setUnitUsers([]);
        return;
      }
      const node = findTreeNode(sourceTree, unitCode)?.node as AdminDeptUserTreeRow | undefined;
      const nextUnit = node?.nodeType === 'unit' ? node : null;
      const users = (nextUnit?.children ?? [])
        .filter((item) => item.nodeType === 'user')
        .map((item) => normalizeDeptUserRow(item.raw))
        .filter((item): item is AdminDeptUserRow => Boolean(item));
      setSelectedUnitCode(unitCode);
      setSelectedUnit(nextUnit);
      setUnitUsers(users);
      const nextUserCode =
        users.find((item) => item.userCode === selectedUserCode)?.userCode ?? users[0]?.userCode ?? '';
      if (nextUserCode) {
        await selectUser(nextUserCode, sourceTree);
      } else {
        setSelectedUserCode('');
        setSelectedUser(null);
        setUserUnits([]);
        setUserRoles([]);
      }
    },
    [selectedUserCode, selectUser, treeData],
  );

  const openCreateUser = useCallback(() => {
    setEditingUserCode('');
    userForm.resetFields();
    userForm.setFieldsValue({
      ...EMPTY_USER_FORM,
      unitCode: selectedUnitCode,
      userStatus: true,
    });
    setUserModalOpen(true);
  }, [selectedUnitCode, userForm]);

  const openEditUser = useCallback(
    (row: AdminDeptUserRow) => {
      setEditingUserCode(row.userCode);
      userForm.resetFields();
      userForm.setFieldsValue(buildUserFormValues(row));
      setUserModalOpen(true);
    },
    [userForm],
  );

  const closeUserModal = useCallback(() => {
    setUserModalOpen(false);
    setEditingUserCode('');
    userForm.resetFields();
  }, [userForm]);

  const submitUser = useCallback(async () => {
    setUserSaving(true);
    try {
      const values = await userForm.validateFields();
      const payload = buildUserPayload(currentTopUnit, values, {
        ...(editingUserCode
          ? {
              ...(selectedUser ?? {}),
              userCode: editingUserCode,
            }
          : {}),
      } as AdminDeptUserRow | null);
      const result = await invoke(editingUserCode ? 'update' : 'create', {
        record: payload,
      });
      if (!result.ok) {
        message.warning(result.reason ?? '用户保存失败。');
        return;
      }
      message.success(result.reason ?? '用户保存成功。');
      closeUserModal();
      await loadTree(selectedUserCode || editingUserCode);
    } finally {
      setUserSaving(false);
    }
  }, [closeUserModal, currentTopUnit, editingUserCode, invoke, loadTree, message, selectedUser, selectedUserCode, userForm]);

  const removeUser = useCallback(
    async (row: AdminDeptUserRow) => {
      if (!row.userCode) return;
      const result = await invoke('delete', {
        record: { userCode: row.userCode },
      });
      if (!result.ok) {
        message.warning(result.reason ?? '用户删除失败。');
        return;
      }
      message.success(result.reason ?? '用户删除成功。');
      if (selectedUserCode === row.userCode) {
        setSelectedUserCode('');
        setSelectedUser(null);
      }
      await loadTree(selectedUserCode === row.userCode ? '' : selectedUserCode);
    },
    [invoke, loadTree, message, selectedUserCode],
  );

  const openCreateUserUnit = useCallback(() => {
    if (!selectedUserNode?.userCode) {
      message.warning('请先选择用户。');
      return;
    }
    setEditingUserUnit(null);
    userUnitForm.resetFields();
    userUnitForm.setFieldsValue({
      unitCode: selectedUnitCode,
      userStation: '',
      userRank: '',
      postRank: '',
      relType: '',
      userOrder: 1,
      rankMemo: '',
    });
    setUserUnitModalOpen(true);
  }, [message, selectedUnitCode, selectedUserNode?.userCode, userUnitForm]);

  const openEditUserUnit = useCallback(
    (row: AdminDeptUserUnitRow) => {
      setEditingUserUnit(row);
      userUnitForm.resetFields();
      userUnitForm.setFieldsValue({
        unitCode: row.unitCode || '',
        userStation: row.raw ? pickString(row.raw, 'userStation') : '',
        userRank: row.raw ? pickString(row.raw, 'userRank') : '',
        postRank: row.raw ? pickString(row.raw, 'postRank') : '',
        relType: row.raw ? pickString(row.raw, 'relType') : '',
        userOrder: row.userOrder,
        rankMemo: row.rankMemo,
      });
      setUserUnitModalOpen(true);
    },
    [userUnitForm],
  );

  const closeUserUnitModal = useCallback(() => {
    setUserUnitModalOpen(false);
    setEditingUserUnit(null);
    userUnitForm.resetFields();
  }, [userUnitForm]);

  const submitUserUnit = useCallback(async () => {
    if (!selectedUserNode?.userCode) {
      message.warning('请先选择用户。');
      return;
    }
    setUserUnitSaving(true);
    try {
      const values = await userUnitForm.validateFields();
      const payload = buildUserUnitPayload(currentTopUnit, selectedUserNode.userCode || '', values, editingUserUnit);
      const result = await invoke(editingUserUnit ? 'update' : 'create', {
        scope: 'userUnits',
        record: payload,
      });
      if (!result.ok) {
        message.warning(result.reason ?? '用户机构保存失败。');
        return;
      }
      message.success(result.reason ?? '用户机构保存成功。');
      closeUserUnitModal();
      await loadUserUnits(selectedUserNode.userCode || '');
      await loadTree(selectedUserNode.userCode || '');
    } finally {
      setUserUnitSaving(false);
    }
  }, [closeUserUnitModal, currentTopUnit, editingUserUnit, invoke, loadTree, loadUserUnits, message, selectedUserNode?.userCode, userUnitForm]);

  const removeUserUnit = useCallback(
    async (row: AdminDeptUserUnitRow) => {
      if (!row.userUnitId) return;
      const result = await invoke('delete', {
        scope: 'userUnits',
        record: { userUnitId: row.userUnitId },
      });
      if (!result.ok) {
        message.warning(result.reason ?? '用户机构删除失败。');
        return;
      }
      message.success(result.reason ?? '用户机构删除成功。');
      await loadUserUnits(selectedUserNode?.userCode || '');
      await loadTree(selectedUserNode?.userCode || '');
    },
    [invoke, loadTree, loadUserUnits, message, selectedUserNode?.userCode],
  );

  const openCreateUserRole = useCallback(() => {
    if (!selectedUserNode?.userCode) {
      message.warning('请先选择用户。');
      return;
    }
    setEditingUserRole(null);
      userRoleForm.resetFields();
      userRoleForm.setFieldsValue({
        roleCode: '',
        changeDesc: '',
      });
    setUserRoleModalOpen(true);
  }, [message, selectedUserNode?.userCode, userRoleForm]);

  const openEditUserRole = useCallback(
    (row: AdminDeptUserRoleRow) => {
      setEditingUserRole(row);
      userRoleForm.resetFields();
      userRoleForm.setFieldsValue({
        roleCode: row.roleCode,
        changeDesc: row.changeDesc,
      });
      setUserRoleModalOpen(true);
    },
    [userRoleForm],
  );

  const closeUserRoleModal = useCallback(() => {
    setUserRoleModalOpen(false);
    setEditingUserRole(null);
    userRoleForm.resetFields();
  }, [userRoleForm]);

  const submitUserRole = useCallback(async () => {
    if (!selectedUserNode?.userCode) {
      message.warning('请先选择用户。');
      return;
    }
    setUserRoleSaving(true);
    try {
      const values = await userRoleForm.validateFields();
      const payload = buildUserRolePayload(currentTopUnit, selectedUserNode.userCode || '', values, editingUserRole);
      const result = await invoke(editingUserRole ? 'update' : 'create', {
        scope: 'userRoles',
        record: payload,
      });
      if (!result.ok) {
        message.warning(result.reason ?? '用户角色保存失败。');
        return;
      }
      message.success(result.reason ?? '用户角色保存成功。');
      closeUserRoleModal();
      await loadUserRoles(selectedUserNode.userCode || '');
    } finally {
      setUserRoleSaving(false);
    }
  }, [closeUserRoleModal, currentTopUnit, editingUserRole, invoke, loadUserRoles, message, selectedUserNode?.userCode, userRoleForm]);

  const removeUserRole = useCallback(
    async (row: AdminDeptUserRoleRow) => {
      if (!row.roleCode || !selectedUserNode?.userCode) return;
      const result = await invoke('delete', {
        scope: 'userRoles',
        record: { userCode: selectedUserNode.userCode, roleCode: row.roleCode, userRoleId: row.userRoleId },
      });
      if (!result.ok) {
        message.warning(result.reason ?? '用户角色删除失败。');
        return;
      }
      message.success(result.reason ?? '用户角色删除成功。');
      await loadUserRoles(selectedUserNode.userCode);
    },
    [invoke, loadUserRoles, message, selectedUserNode?.userCode],
  );

  const unitUserColumns = useMemo<TableColumnsType<AdminDeptUserRow>>(
    () => [
      {
        title: '姓名',
        dataIndex: 'userName',
        key: 'userName',
        width: 160,
        ellipsis: true,
        render: (value: string | undefined, row) => (
          <span className="admin-list-code-cell">
            <span className="admin-list-code-text">{value || row.loginName || row.userCode || '-'}</span>
          </span>
        ),
      },
      {
        title: '登录名',
        dataIndex: 'loginName',
        key: 'loginName',
        width: 140,
        ellipsis: true,
        render: (value: string | undefined) => value || '-',
      },
      {
        title: '手机',
        dataIndex: 'phoneNumber',
        key: 'phoneNumber',
        width: 140,
        ellipsis: true,
        render: (value: string | undefined) => value || '-',
      },
      {
        title: '邮箱',
        dataIndex: 'emailId',
        key: 'emailId',
        ellipsis: true,
        render: (value: string | undefined) => value || '-',
      },
      {
        title: '状态',
        dataIndex: 'userStatus',
        key: 'userStatus',
        width: 96,
        align: 'center',
        render: (value: string | undefined) => {
          const status = formatStatus(value);
          return <Tag color={status.color}>{status.text}</Tag>;
        },
      },
      {
        title: '操作',
        key: 'operation',
        width: 96,
        className: 'admin-table__actions-cell',
        render: (_, row) => (
          <span className="admin-table__actions">
            <Tooltip title="修改用户">
              <Button
                size="small"
                className="admin-icon-button"
                icon={<Pencil size={14} />}
                onClick={(event) => {
                  event.stopPropagation();
                  openEditUser(row);
                }}
              />
            </Tooltip>
            <Tooltip title="删除用户">
              <Popconfirm
                title={`删除用户（${row.userName || row.loginName || row.userCode || ''}）？`}
                onConfirm={() => void removeUser(row)}
              >
                <Button
                  size="small"
                  danger
                  className="admin-icon-button admin-icon-button--danger"
                  icon={<Trash2 size={14} />}
                />
              </Popconfirm>
            </Tooltip>
          </span>
        ),
      },
    ],
    [openEditUser, removeUser],
  );

  const userUnitColumns = useMemo<TableColumnsType<AdminDeptUserUnitRow>>(
    () => [
      {
        title: '机构',
        dataIndex: 'unitName',
        key: 'unitName',
        width: 220,
        ellipsis: true,
        render: (value: string | undefined, row) => (
          <Tooltip title={row.unitPathName ? `${row.unitPathName}/${value || ''}` : value || ''}>
            <span>{value || row.unitCode || '-'}</span>
          </Tooltip>
        ),
      },
      { title: '岗位', dataIndex: 'userStationText', key: 'userStationText', width: 120, ellipsis: true, render: (value: string | undefined) => value || '-' },
      { title: '职务', dataIndex: 'userRankText', key: 'userRankText', width: 120, ellipsis: true, render: (value: string | undefined) => value || '-' },
      { title: '职级', dataIndex: 'userPostText', key: 'userPostText', width: 120, ellipsis: true, render: (value: string | undefined) => value || '-' },
      { title: '关系', dataIndex: 'relTypeText', key: 'relTypeText', width: 100, ellipsis: true, render: (value: string | undefined) => value || '-' },
      {
        title: '排序',
        dataIndex: 'userOrder',
        key: 'userOrder',
        width: 80,
        align: 'center',
        render: (value: number | undefined) => value ?? '-',
      },
      {
        title: '操作',
        key: 'operation',
        width: 96,
        className: 'admin-table__actions-cell',
        render: (_, row) => (
          <span className="admin-table__actions">
            <Tooltip title="修改机构关系">
              <Button
                size="small"
                className="admin-icon-button"
                icon={<Pencil size={14} />}
                onClick={(event) => {
                  event.stopPropagation();
                  openEditUserUnit(row);
                }}
              />
            </Tooltip>
            <Tooltip title="删除机构关系">
              <Popconfirm
                title={`删除用户（${selectedUserNode?.userName || selectedUserNode?.loginName || ''}）的机构关系？`}
                onConfirm={() => void removeUserUnit(row)}
              >
                <Button
                  size="small"
                  danger
                  className="admin-icon-button admin-icon-button--danger"
                  icon={<Trash2 size={14} />}
                />
              </Popconfirm>
            </Tooltip>
          </span>
        ),
      },
    ],
    [openEditUserUnit, removeUserUnit, selectedUserNode?.loginName, selectedUserNode?.userName],
  );

  const userRoleColumns = useMemo<TableColumnsType<AdminDeptUserRoleRow>>(
    () => [
      { title: '角色编码', dataIndex: 'roleCode', key: 'roleCode', width: 160, ellipsis: true, render: (value: string | undefined) => value || '-' },
      { title: '角色名称', dataIndex: 'roleName', key: 'roleName', width: 200, ellipsis: true, render: (value: string | undefined) => value || '-' },
      { title: '生效日期', dataIndex: 'obtainDate', key: 'obtainDate', width: 140, ellipsis: true, render: (value: string | undefined) => value || '-' },
      { title: '失效日期', dataIndex: 'secedeDate', key: 'secedeDate', width: 140, ellipsis: true, render: (value: string | undefined) => value || '-' },
      { title: '描述', dataIndex: 'changeDesc', key: 'changeDesc', ellipsis: true, render: (value: string | undefined) => value || '-' },
      {
        title: '操作',
        key: 'operation',
        width: 96,
        className: 'admin-table__actions-cell',
        render: (_, row) => (
          <span className="admin-table__actions">
            <Tooltip title="修改角色关系">
              <Button
                size="small"
                className="admin-icon-button"
                icon={<Pencil size={14} />}
                onClick={(event) => {
                  event.stopPropagation();
                  openEditUserRole(row);
                }}
              />
            </Tooltip>
            <Tooltip title="删除角色关系">
              <Popconfirm
                title={`删除用户（${selectedUserNode?.userName || selectedUserNode?.loginName || ''}）的角色（${row.roleName || row.roleCode || ''}）？`}
                onConfirm={() => void removeUserRole(row)}
              >
                <Button
                  size="small"
                  danger
                  className="admin-icon-button admin-icon-button--danger"
                  icon={<Trash2 size={14} />}
                />
              </Popconfirm>
            </Tooltip>
          </span>
        ),
      },
    ],
    [openEditUserRole, removeUserRole, selectedUserNode?.loginName, selectedUserNode?.userName],
  );

  const selectedUserStatus = useMemo(
    () => formatStatus(selectedUserNode?.userStatus),
    [selectedUserNode?.userStatus],
  );

  useEffect(() => {
    void loadTree();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pageModule.hostNamespace, pageModule.viewId]);

  return (
    <section className="admin-page admin-management-page admin-dept-user-page">
      <AdminSplitPane defaultLeftWidth={420} className="admin-dept-user-page__split">
        <div className="admin-catalog-list admin-dept-user-page__tree-pane">
          <div className="admin-section-title">
            <span>部门用户</span>
            <div className="admin-menu-tools">
              <Tooltip title="新增用户">
                <Button
                  size="small"
                  className="admin-icon-button"
                  icon={<Plus size={14} />}
                  onClick={openCreateUser}
                />
              </Tooltip>
              <Tooltip title="刷新">
                <Button
                  size="small"
                  className="admin-icon-button"
                  icon={<RefreshCw size={14} />}
                  onClick={() => void loadTree()}
                />
              </Tooltip>
            </div>
          </div>
          <div className="admin-params-list">
            <Input
              allowClear
              size="small"
              placeholder="请输入机构或用户名称"
              value={treeKeyword}
              onChange={(event) => setTreeKeyword(event.target.value)}
              onPressEnter={() => void loadTree(selectedUserCode)}
            />
            <div className="admin-params__actions">
              <Button
                size="small"
                type="primary"
                icon={<Search size={14} />}
                onClick={() => void loadTree(selectedUserCode)}
                disabled={treeLoading}
              >
                搜索
              </Button>
              <Button
                size="small"
                icon={<RefreshCw size={14} />}
                onClick={() => {
                  setTreeKeyword('');
                  void loadTree(selectedUserCode);
                }}
                disabled={treeLoading}
              >
                重置
              </Button>
            </div>
          </div>
          {treeLoading ? (
            <div className="admin-dept-tree__loading">
              <Spin />
            </div>
          ) : filteredTree.length ? (
            <>
              <Tree
                blockNode
                defaultExpandAll
              treeData={(filteredTree as TreeProps['treeData']) ?? []}
                selectedKeys={selectedUserCode ? [selectedUserCode] : selectedUnitCode ? [selectedUnitCode] : []}
                onSelect={(_, info) => {
                  const node = info.node as unknown as AdminDeptUserTreeRow;
                  if (node.nodeType === 'unit') {
                    void selectUnit(String(node.unitCode ?? ''), filteredTree);
                  } else {
                    void selectUser(String(node.userCode ?? ''), filteredTree);
                  }
                }}
                titleRender={(node) => {
                  const row = node as unknown as AdminDeptUserTreeRow;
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

              <div className="admin-dept-user-page__tree-table-wrap">
                <div className="admin-section-title admin-dept-user-page__sub-title">
                  <span>当前机构用户</span>
                </div>
                <Table<AdminDeptUserRow>
                  className="admin-table--compact"
                  size="small"
                  rowKey="key"
                  columns={unitUserColumns}
                  dataSource={unitUsersForSelectedUnit}
                  pagination={false}
                  tableLayout="fixed"
                  scroll={{ y: 260 }}
                  locale={{
                    emptyText: '请选择左侧机构。',
                  }}
                  onRow={(record) => ({
                    onClick: () => void selectUser(record.userCode || '', filteredTree),
                  })}
                />
              </div>
            </>
          ) : (
            <Empty className="admin-dept-tree__empty" />
          )}
        </div>

        <section className="admin-detail-panel admin-dept-user-page__detail">
          <div className="admin-detail-summary">
            {selectedUserNode ? (
              <div className="admin-detail-summary__line">
                <span className="admin-detail-summary__title">
                  {selectedUserNode.userName || selectedUserNode.loginName || selectedUserNode.userCode || '未命名用户'}
                </span>
                <Tag color={selectedUserStatus.color}>{selectedUserStatus.text}</Tag>
                <span className="admin-dept-user-page__code">{selectedUserNode.loginName || selectedUserNode.userCode || '-'}</span>
              </div>
            ) : (
              <span className="admin-detail-summary__empty">请选择左侧用户。</span>
            )}
            <div className="admin-detail-summary__tools">
              <Tooltip title="新增用户">
                <Button size="small" className="admin-icon-button" icon={<Plus size={14} />} onClick={openCreateUser} />
              </Tooltip>
              <Tooltip title="修改用户">
                <Button
                  size="small"
                  className="admin-icon-button"
                  icon={<Pencil size={14} />}
                  disabled={!selectedUserNode}
                  onClick={() => selectedUserNode && openEditUser(selectedUserNode)}
                />
              </Tooltip>
              <Tooltip title="刷新详情">
                <Button
                  size="small"
                  className="admin-icon-button"
                  icon={<RefreshCw size={14} />}
                  disabled={!selectedUserNode}
                  onClick={() => selectedUserNode && void selectUser(selectedUserNode.userCode || '', filteredTree)}
                />
              </Tooltip>
            </div>
          </div>

          <div className="admin-detail-content admin-dept-user-page__content">
            {selectedUserNode ? (
              <>
                <Descriptions
                  size="small"
                  column={2}
                  className="admin-dept-user-page__descriptions"
                  items={[
                    { key: 'userCode', label: '用户ID', children: selectedUserNode.userCode || '-' },
                    { key: 'loginName', label: '登录名', children: selectedUserNode.loginName || '-' },
                    { key: 'userName', label: '姓名', children: selectedUserNode.userName || '-' },
                    { key: 'userType', label: '类型', children: <Tag color={userType.color}>{userType.text}</Tag> },
                    { key: 'userStatus', label: '状态', children: <Tag color={userStatus.color}>{userStatus.text}</Tag> },
                    { key: 'jobNumber', label: '工号', children: selectedUserNode.jobNumber || '-' },
                    { key: 'phoneNumber', label: '手机', children: selectedUserNode.phoneNumber || '-' },
                    { key: 'emailId', label: '邮箱', children: selectedUserNode.emailId || '-' },
                    { key: 'userOrder', label: '排序', children: selectedUserNode.userOrder ?? '-' },
                    { key: 'userTag', label: '标签', children: selectedUserNode.userTag || '-' },
                  ]}
                />

                <div className="admin-section-title admin-dept-user-page__sub-title">
                  <span>用户机构</span>
                  <div className="admin-menu-tools">
                    <Tooltip title="新增用户机构">
                      <Button size="small" className="admin-icon-button" icon={<Plus size={14} />} onClick={openCreateUserUnit} />
                    </Tooltip>
                  </div>
                </div>
                <Table<AdminDeptUserUnitRow>
                  className="admin-table--compact"
                  size="small"
                  rowKey="key"
                  columns={userUnitColumns}
                  dataSource={userUnits}
                  pagination={false}
                  tableLayout="fixed"
                  scroll={{ y: 180 }}
                  locale={{ emptyText: '当前用户还没有机构关系。' }}
                />

                <div className="admin-section-title admin-dept-user-page__sub-title">
                  <span>用户角色</span>
                  <div className="admin-menu-tools">
                    <Tooltip title="新增用户角色">
                      <Button size="small" className="admin-icon-button" icon={<Plus size={14} />} onClick={openCreateUserRole} />
                    </Tooltip>
                  </div>
                </div>
                <Table<AdminDeptUserRoleRow>
                  className="admin-table--compact"
                  size="small"
                  rowKey="key"
                  columns={userRoleColumns}
                  dataSource={userRoles}
                  pagination={false}
                  tableLayout="fixed"
                  scroll={{ y: 180 }}
                  locale={{ emptyText: '当前用户还没有角色关系。' }}
                />
              </>
            ) : (
              <Empty className="admin-empty admin-empty--large" />
            )}
          </div>
        </section>
      </AdminSplitPane>

      <Modal
        title={`${editingUserCode ? '修改' : '新建'}用户`}
        open={userModalOpen}
        centered
        destroyOnHidden
        mask={{ closable: false }}
        confirmLoading={userSaving}
        width={760}
        onOk={() => void submitUser()}
        onCancel={closeUserModal}
      >
        <Form<AdminDeptUserFormValues>
          form={userForm}
          layout="horizontal"
          labelCol={{ span: 5 }}
          className="admin-modal-form admin-modal-form--two-column"
        >
          <Form.Item name="loginName" label="登录名" rules={[{ required: true, message: '请输入登录名' }]}>
            <Input placeholder="请输入登录名" />
          </Form.Item>
          <Form.Item name="userName" label="姓名" rules={[{ required: true, message: '请输入姓名' }]}>
            <Input placeholder="请输入姓名" />
          </Form.Item>
          <Form.Item name="unitCode" label="主机构" rules={[{ required: true, message: '请选择主机构' }]}>
            <AdminUnitsBlock pluginContext={pluginContext} pageModule={pageModule} placeholder="请选择主机构" />
          </Form.Item>
          <Form.Item name="userStation" label="岗位">
            <AdminDictsBlock pluginContext={pluginContext} catalogCode="ST" placeholder="请选择岗位" />
          </Form.Item>
          <Form.Item name="userRank" label="职务">
            <AdminDictsBlock pluginContext={pluginContext} catalogCode="RT" placeholder="请选择职务" />
          </Form.Item>
          <Form.Item name="postRank" label="职级">
            <AdminDictsBlock pluginContext={pluginContext} catalogCode="PR" placeholder="请选择职级" />
          </Form.Item>
          <Form.Item name="phoneNumber" label="手机">
            <Input placeholder="请输入手机" />
          </Form.Item>
          <Form.Item name="emailId" label="邮箱">
            <Input placeholder="请输入邮箱" />
          </Form.Item>
          <Form.Item name="jobNumber" label="工号">
            <Input placeholder="请输入工号" />
          </Form.Item>
          <Form.Item name="userOrder" label="排序">
            <Input type="number" placeholder="请输入排序" />
          </Form.Item>
          <Form.Item name="userTag" label="标签">
            <Input placeholder="请输入标签" />
          </Form.Item>
          <Form.Item name="newPassword" label="密码">
            <Input.Password placeholder="请输入密码" />
          </Form.Item>
          <Form.Item name="userStatus" label="启用" valuePropName="checked">
            <Switch checkedChildren="启用" unCheckedChildren="停用" />
          </Form.Item>
        </Form>
      </Modal>

      <Modal
        title={`${editingUserUnit ? '修改' : '新增'}用户机构`}
        open={userUnitModalOpen}
        centered
        destroyOnHidden
        mask={{ closable: false }}
        confirmLoading={userUnitSaving}
        width={720}
        onOk={() => void submitUserUnit()}
        onCancel={closeUserUnitModal}
      >
        <Form<AdminDeptUserUnitFormValues>
          form={userUnitForm}
          layout="horizontal"
          labelCol={{ span: 5 }}
          className="admin-modal-form admin-modal-form--two-column"
        >
          <Form.Item name="unitCode" label="机构" rules={[{ required: true, message: '请选择机构' }]}>
            <AdminUnitsBlock pluginContext={pluginContext} pageModule={pageModule} placeholder="请选择机构" />
          </Form.Item>
          <Form.Item name="userStation" label="岗位">
            <AdminDictsBlock pluginContext={pluginContext} catalogCode="ST" placeholder="请选择岗位" />
          </Form.Item>
          <Form.Item name="userRank" label="职务">
            <AdminDictsBlock pluginContext={pluginContext} catalogCode="RT" placeholder="请选择职务" />
          </Form.Item>
          <Form.Item name="postRank" label="职级">
            <AdminDictsBlock pluginContext={pluginContext} catalogCode="PR" placeholder="请选择职级" />
          </Form.Item>
          <Form.Item name="relType" label="关系">
            <AdminDictsBlock pluginContext={pluginContext} catalogCode="relType" placeholder="请选择关系" />
          </Form.Item>
          <Form.Item name="userOrder" label="排序">
            <Input type="number" placeholder="请输入排序" />
          </Form.Item>
          <Form.Item name="rankMemo" label="描述" style={{ gridColumn: '1 / -1' }}>
            <Input.TextArea rows={3} placeholder="请输入描述" />
          </Form.Item>
        </Form>
      </Modal>

      <Modal
        title={`${editingUserRole ? '修改' : '新增'}用户角色`}
        open={userRoleModalOpen}
        centered
        destroyOnHidden
        mask={{ closable: false }}
        confirmLoading={userRoleSaving}
        width={640}
        onOk={() => void submitUserRole()}
        onCancel={closeUserRoleModal}
      >
        <Form<AdminDeptUserRoleFormValues>
          form={userRoleForm}
          layout="horizontal"
          labelCol={{ span: 5 }}
          className="admin-modal-form admin-modal-form--two-column"
        >
          <Form.Item name="roleCode" label="角色" rules={[{ required: true, message: '请选择角色' }]}>
            <AdminRolesBlock pluginContext={pluginContext} placeholder="请选择角色" />
          </Form.Item>
          <Form.Item name="changeDesc" label="描述" style={{ gridColumn: '1 / -1' }}>
            <Input.TextArea rows={3} placeholder="请输入描述" />
          </Form.Item>
        </Form>
      </Modal>
    </section>
  );
}
