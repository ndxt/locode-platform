import {
  App,
  Button,
  Checkbox,
  Empty,
  Form,
  Input,
  InputNumber,
  Modal,
  Popconfirm,
  Select,
  Switch,
  Table,
  Tabs,
  Tag,
  Tooltip,
} from 'antd';
import type { TableColumnsType } from 'antd';
import {
  Check,
  KeyRound,
  Pencil,
  Plus,
  RefreshCw,
  RotateCcw,
  Save,
  Search,
  Trash2,
  Undo2,
  X,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { invokeAdminHostAction } from '../admin-host';
import { AdminDictsBlock } from '../block/AdminDictsBlock';
import { AdminPaginatedBlock } from '../block/AdminPaginatedBlock';
import { AdminRolesBlock } from '../block/AdminRolesBlock';
import { AdminUnitsBlock } from '../block/AdminUnitsBlock';
import type {
  AdminHostAction,
  AdminListPaginationState,
  AdminSystemUserApplyFormValues,
  AdminSystemUserFilters,
  AdminSystemUserFormValues,
  AdminSystemUserLeftTab,
  AdminSystemUserPasswordFormValues,
  AdminSystemUserPendingRow,
  AdminSystemUserRoleFormValues,
  AdminSystemUserRoleRow,
  AdminSystemUserRow,
  AdminSystemUserUnitFormValues,
  AdminSystemUserUnitRow,
  AdminSystemUserViewProps,
} from '../types';
import { AdminSplitPane } from './AdminSplitPane';
import '../styles/admin-split-pane.css';
import '../styles/admin-system-user-view.css';

const DEFAULT_PAGE_SIZE = 20;
const RELATION_PAGE_SIZE = 10;
const NEW_USER_KEY = '__new_user__';
const NEW_UNIT_KEY = '__new_unit__';
const NEW_ROLE_KEY = '__new_role__';
const EMPTY_FILTERS: AdminSystemUserFilters = {
  userName: '',
  loginName: '',
  phoneNumber: '',
  unitCode: '',
  userStation: '',
  userRank: '',
  userTag: '',
  subUnit: false,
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

function extractTotal(value: unknown, fallback: number): number {
  const payload = unwrapPayload(value);
  if (!isRecord(payload)) return fallback;
  const pageDesc = isRecord(payload.pageDesc) ? payload.pageDesc : undefined;
  for (const candidate of [
    payload.total,
    payload.totalRows,
    payload.rowCount,
    pageDesc?.total,
    pageDesc?.totalRows,
    pageDesc?.rowCount,
  ]) {
    if (typeof candidate === 'number' && Number.isFinite(candidate)) return candidate;
  }
  return fallback;
}

function pickString(record: Record<string, unknown> | undefined, key: string): string {
  const value = record?.[key];
  return typeof value === 'string'
    ? value
    : value === undefined || value === null
      ? ''
      : String(value);
}

function pickNumber(record: Record<string, unknown> | undefined, key: string): number | undefined {
  const value = record?.[key];
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value === 'string' && value.trim()) {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : undefined;
  }
  return undefined;
}

function resolveCode(record: Record<string, unknown> | undefined, keys: string[]): string {
  for (const key of keys) {
    const value = pickString(record, key).trim();
    if (value) return value;
  }
  return '';
}

function resolveUserCode(record: Record<string, unknown> | undefined): string {
  return resolveCode(record, ['userCode', 'userId', 'code', 'id', 'value']);
}

function resolveUnitCode(record: Record<string, unknown> | undefined): string {
  return resolveCode(record, ['unitCode', 'unitId', 'code', 'id', 'value']);
}

function formatUserStatus(value?: string): { text: string; color: string } {
  if (value === 'T') return { text: '在职', color: 'green' };
  if (value === 'F') return { text: '离职', color: 'red' };
  if (value === 'W') return { text: '未加入', color: 'orange' };
  return { text: value || '未知', color: 'default' };
}

function formatUserType(value?: string): { text: string; color: string } {
  if (value === 'R') return { text: '自行注册', color: 'green' };
  if (value === 'M') return { text: '系统创建', color: 'blue' };
  return { text: value || '未知', color: 'default' };
}

function formatApplyState(value?: string): { text: string; color: string } {
  if (value === 'A') return { text: '待确认', color: 'processing' };
  if (value === 'R') return { text: '已拒绝', color: 'red' };
  if (value === 'T') return { text: '已确认', color: 'green' };
  return { text: value || '未知', color: 'default' };
}

function normalizeUser(value: unknown): AdminSystemUserRow | undefined {
  if (!isRecord(value)) return undefined;
  const userCode = resolveUserCode(value);
  const loginName = pickString(value, 'loginName').trim();
  const userName = pickString(value, 'userName').trim();
  if (!userCode && !loginName && !userName) return undefined;
  const key = userCode || loginName || userName;
  return {
    id: key,
    key,
    userCode,
    loginName,
    userName,
    phoneNumber: pickString(value, 'phoneNumber'),
    emailId: pickString(value, 'emailId'),
    userType: pickString(value, 'userType'),
    userStatus: pickString(value, 'userStatus'),
    jobNumber: pickString(value, 'jobNumber'),
    userOrder: pickNumber(value, 'userOrder'),
    userTag: pickString(value, 'userTag'),
    userWord: pickString(value, 'userWord'),
    raw: { ...value },
  };
}

function normalizeUsers(value: unknown): AdminSystemUserRow[] {
  return extractRows(value)
    .map((row) => normalizeUser(row))
    .filter((row): row is AdminSystemUserRow => Boolean(row));
}

function normalizePendingUsers(value: unknown): AdminSystemUserPendingRow[] {
  return extractRows(value)
    .map((row): AdminSystemUserPendingRow | undefined => {
      const userCode = resolveUserCode(row);
      const userName = pickString(row, 'userName').trim();
      if (!userCode && !userName) return undefined;
      const key = pickString(row, 'applyId').trim() || userCode || userName;
      return {
        id: key,
        key,
        userCode,
        userName,
        loginName: pickString(row, 'loginName'),
        unitCode: pickString(row, 'unitCode'),
        unitName: pickString(row, 'unitName'),
        userStation: pickString(row, 'userStation'),
        userStationText: pickString(row, 'userStationText'),
        userRank: pickString(row, 'userRank'),
        userRankText: pickString(row, 'userRankText'),
        applyState: pickString(row, 'applyState'),
        raw: { ...row },
      };
    })
    .filter((row): row is AdminSystemUserPendingRow => Boolean(row));
}

function normalizeUserUnits(value: unknown): AdminSystemUserUnitRow[] {
  return extractRows(value)
    .map((row, index): AdminSystemUserUnitRow | undefined => {
      const userUnitId = pickString(row, 'userUnitId').trim();
      const unitCode = resolveUnitCode(row);
      const unitName = pickString(row, 'unitName').trim();
      if (!userUnitId && !unitCode && !unitName) return undefined;
      return {
        id: userUnitId || `${unitCode || unitName}-${index}`,
        key: userUnitId || `${unitCode || unitName}-${index}`,
        userUnitId: userUnitId || undefined,
        unitCode,
        unitName: unitName || unitCode,
        unitPathName: pickString(row, 'unitPathName'),
        userStation: pickString(row, 'userStation'),
        userStationText: pickString(row, 'userStationText'),
        userRank: pickString(row, 'userRank'),
        userRankText: pickString(row, 'userRankText'),
        postRank: pickString(row, 'postRank'),
        userPostText: pickString(row, 'userPostText'),
        relType: pickString(row, 'relType'),
        relTypeText: pickString(row, 'relTypeText'),
        userOrder: pickNumber(row, 'userOrder'),
        rankMemo: pickString(row, 'rankMemo'),
        raw: { ...row },
      };
    })
    .filter((row): row is AdminSystemUserUnitRow => Boolean(row));
}

function normalizeUserRoles(value: unknown): AdminSystemUserRoleRow[] {
  return extractRows(value)
    .map((row): AdminSystemUserRoleRow | undefined => {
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
        createTime: pickString(row, 'createTime'),
        changeDesc: pickString(row, 'changeDesc'),
        raw: { ...row },
      };
    })
    .filter((row): row is AdminSystemUserRoleRow => Boolean(row));
}

function buildUserValues(user?: AdminSystemUserRow | null): AdminSystemUserFormValues {
  return {
    loginName: user?.loginName ?? '',
    userName: user?.userName ?? '',
    unitCode: pickString(user?.raw, 'unitCode'),
    userStation: pickString(user?.raw, 'userStation'),
    userRank: pickString(user?.raw, 'userRank'),
    postRank: pickString(user?.raw, 'postRank'),
    relType: pickString(user?.raw, 'relType'),
    phoneNumber: user?.phoneNumber ?? '',
    emailId: user?.emailId ?? '',
    jobNumber: user?.jobNumber ?? '',
    userOrder: user?.userOrder,
    userTag: user?.userTag ?? '',
    newPassword: '',
    userStatus: user?.userStatus !== 'F',
  };
}

function buildUserPayload(
  values: AdminSystemUserFormValues,
  base?: AdminSystemUserRow | null,
): Record<string, unknown> {
  return {
    ...(base?.raw ?? {}),
    ...(base?.userCode ? { userCode: base.userCode } : {}),
    loginName: values.loginName.trim(),
    userName: values.userName.trim(),
    unitCode: values.unitCode || '',
    userStation: values.userStation || '',
    userRank: values.userRank || '',
    postRank: values.postRank || '',
    relType: values.relType || '',
    phoneNumber: values.phoneNumber || '',
    emailId: values.emailId || '',
    jobNumber: values.jobNumber || '',
    userOrder: values.userOrder,
    userTag: values.userTag || '',
    ...(values.newPassword ? { newPassword: values.newPassword } : {}),
    userStatus: values.userStatus === false ? 'F' : 'T',
  };
}

function buildUnitPayload(
  userCode: string,
  values: AdminSystemUserUnitFormValues,
  row?: AdminSystemUserUnitRow | null,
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

function buildRolePayload(
  userCode: string,
  values: AdminSystemUserRoleFormValues,
  row?: AdminSystemUserRoleRow | null,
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

function randomPassword(): string {
  return Math.random().toString(36).slice(2, 10);
}

export function AdminSystemUserView({ pageModule, pluginContext }: AdminSystemUserViewProps) {
  const { message } = App.useApp();
  const [activeLeft, setActiveLeft] = useState<AdminSystemUserLeftTab>('O');
  const [filtersDraft, setFiltersDraft] = useState<AdminSystemUserFilters>(EMPTY_FILTERS);
  const [filters, setFilters] = useState<AdminSystemUserFilters>(EMPTY_FILTERS);
  const [pagination, setPagination] = useState<AdminListPaginationState>({
    current: 1,
    pageSize: DEFAULT_PAGE_SIZE,
  });
  const [rows, setRows] = useState<AdminSystemUserRow[]>([]);
  const [pendingRows, setPendingRows] = useState<AdminSystemUserPendingRow[]>([]);
  const [total, setTotal] = useState(0);
  const [listLoading, setListLoading] = useState(false);
  const [selectedUser, setSelectedUser] = useState<AdminSystemUserRow | null>(null);
  const [userUnits, setUserUnits] = useState<AdminSystemUserUnitRow[]>([]);
  const [userRoles, setUserRoles] = useState<AdminSystemUserRoleRow[]>([]);
  const [relationTab, setRelationTab] = useState('userUnits');
  const [relationLoading, setRelationLoading] = useState(false);
  const [editingUserKey, setEditingUserKey] = useState('');
  const [editingPendingKey, setEditingPendingKey] = useState('');
  const [editingUnitKey, setEditingUnitKey] = useState('');
  const [editingRoleKey, setEditingRoleKey] = useState('');
  const [passwordModalOpen, setPasswordModalOpen] = useState(false);
  const [passwordUser, setPasswordUser] = useState<AdminSystemUserRow | null>(null);
  const [passwordSaving, setPasswordSaving] = useState(false);
  const [userForm] = Form.useForm<Record<string, AdminSystemUserFormValues>>();
  const [pendingForm] = Form.useForm<Record<string, AdminSystemUserApplyFormValues>>();
  const [unitForm] = Form.useForm<Record<string, AdminSystemUserUnitFormValues>>();
  const [roleForm] = Form.useForm<Record<string, AdminSystemUserRoleFormValues>>();
  const [passwordForm] = Form.useForm<AdminSystemUserPasswordFormValues>();
  const pageModuleRef = useRef(pageModule);
  const pluginContextRef = useRef(pluginContext);
  const listInFlightKeyRef = useRef('');
  const relationInFlightKeyRef = useRef('');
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

  const effectiveRows = useMemo(() => {
    if (editingUserKey === NEW_USER_KEY) {
      return [
        {
          id: NEW_USER_KEY,
          key: NEW_USER_KEY,
          userCode: '',
          userName: '',
          loginName: '',
          userStatus: 'T',
          raw: {},
        },
        ...rows,
      ];
    }
    return rows;
  }, [editingUserKey, rows]);

  const selectedStatus = useMemo(
    () => formatUserStatus(selectedUser?.userStatus),
    [selectedUser?.userStatus],
  );
  const selectedType = useMemo(() => formatUserType(selectedUser?.userType), [selectedUser?.userType]);

  const loadList = useCallback(
    async (
      nextTab = activeLeft,
      nextFilters = filters,
      nextPagination = pagination,
      force = false,
    ) => {
      const requestKey = JSON.stringify({
        nextTab,
        nextFilters,
        nextPagination,
      });
      if (!force && listInFlightKeyRef.current === requestKey) return;
      listInFlightKeyRef.current = requestKey;
      setListLoading(true);
      try {
        const query: Record<string, unknown> = {
          ...nextFilters,
          ...(nextFilters.subUnit ? { unitPath: nextFilters.unitCode, unitCode: '' } : {}),
          ...(nextTab !== 'O' ? { applyType: nextTab } : {}),
        };
        const result = await invoke(nextTab === 'O' ? 'list' : 'refresh', {
          ...(nextTab !== 'O' ? { scope: 'pendingUsers' } : {}),
          query,
          page: {
            pageNo: nextPagination.current,
            pageSize: nextPagination.pageSize,
          },
        });
        if (!result.ok) {
          void message.warning(result.reason ?? '用户列表读取失败。');
          if (nextTab === 'O') setRows([]);
          else setPendingRows([]);
          setTotal(0);
          return;
        }
        if (nextTab === 'O') {
          const nextRows = normalizeUsers(result.data);
          setRows(nextRows);
          setTotal(extractTotal(result.data, nextRows.length));
          if (selectedUser && !nextRows.some((row) => row.userCode === selectedUser.userCode)) {
            setSelectedUser(null);
          }
        } else {
          const nextRows = normalizePendingUsers(result.data);
          setPendingRows(nextRows);
          setTotal(extractTotal(result.data, nextRows.length));
          setSelectedUser(null);
        }
      } finally {
        listInFlightKeyRef.current = '';
        setListLoading(false);
      }
    },
    [activeLeft, filters, invoke, message, pagination, selectedUser],
  );

  const loadUserDetail = useCallback(
    async (row: AdminSystemUserRow | AdminSystemUserPendingRow) => {
      const result = await invoke(activeLeft === 'O' ? 'detail' : 'exactQueryUser', {
        record: row,
        query: row.loginName ? { loginName: row.loginName } : { userCode: row.userCode },
        page: { pageNo: 1, pageSize: 1 },
      });
      if (!result.ok) {
        setSelectedUser(normalizeUser(row) ?? null);
        void message.warning(result.reason ?? '用户详情读取失败。');
        return;
      }
      const detail =
        activeLeft === 'O'
          ? normalizeUser(unwrapPayload(result.data))
          : normalizeUsers(result.data)[0] ?? normalizeUser(row);
      setSelectedUser(detail ?? null);
    },
    [activeLeft, invoke, message],
  );

  const loadRelations = useCallback(
    async (userCode: string, force = false) => {
      if (!userCode || activeLeft !== 'O') {
        setUserUnits([]);
        setUserRoles([]);
        return;
      }
      const requestKey = `${userCode}:${relationTab}`;
      if (!force && relationInFlightKeyRef.current === requestKey) return;
      relationInFlightKeyRef.current = requestKey;
      setRelationLoading(true);
      try {
        const [unitResult, roleResult] = await Promise.all([
          invoke('list', { scope: 'userUnits', record: { userCode } }),
          invoke('list', { scope: 'userRoles', record: { userCode } }),
        ]);
        if (unitResult.ok) setUserUnits(normalizeUserUnits(unitResult.data));
        else void message.warning(unitResult.reason ?? '用户机构读取失败。');
        if (roleResult.ok) setUserRoles(normalizeUserRoles(roleResult.data));
        else void message.warning(roleResult.reason ?? '用户角色读取失败。');
      } finally {
        relationInFlightKeyRef.current = '';
        setRelationLoading(false);
      }
    },
    [activeLeft, invoke, message, relationTab],
  );

  const selectUser = useCallback(
    async (row: AdminSystemUserRow | AdminSystemUserPendingRow) => {
      await loadUserDetail(row);
      if (activeLeft === 'O' && row.userCode) {
        await loadRelations(row.userCode, true);
      }
    },
    [activeLeft, loadRelations, loadUserDetail],
  );

  const applyFilters = useCallback(() => {
    const nextPagination = { current: 1, pageSize: pagination.pageSize };
    setFilters(filtersDraft);
    setPagination(nextPagination);
    void loadList(activeLeft, filtersDraft, nextPagination, true);
  }, [activeLeft, filtersDraft, loadList, pagination.pageSize]);

  const resetFilters = useCallback(() => {
    const nextPagination = { current: 1, pageSize: pagination.pageSize };
    setFiltersDraft(EMPTY_FILTERS);
    setFilters(EMPTY_FILTERS);
    setPagination(nextPagination);
    void loadList(activeLeft, EMPTY_FILTERS, nextPagination, true);
  }, [activeLeft, loadList, pagination.pageSize]);

  const startCreateUser = useCallback(() => {
    setEditingUserKey(NEW_USER_KEY);
    userForm.setFieldsValue({
      [NEW_USER_KEY]: {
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
        newPassword: randomPassword(),
        userStatus: true,
      },
    });
  }, [userForm]);

  const startEditUser = useCallback(
    (row: AdminSystemUserRow) => {
      setEditingUserKey(row.key);
      userForm.setFieldsValue({ [row.key]: buildUserValues(row) });
    },
    [userForm],
  );

  const cancelUserEdit = useCallback(() => {
    setEditingUserKey('');
    userForm.resetFields();
  }, [userForm]);

  const saveUser = useCallback(
    async (row: AdminSystemUserRow) => {
      const values = (await userForm.validateFields())[row.key];
      if (!values) return;
      const result = await invoke(row.key === NEW_USER_KEY ? 'create' : 'update', {
        record: buildUserPayload(values, row.key === NEW_USER_KEY ? null : row),
      });
      if (!result.ok) {
        void message.error(result.reason ?? '用户保存失败。');
        return;
      }
      void message.success(result.reason ?? '保存成功');
      cancelUserEdit();
      await loadList(activeLeft, filters, pagination, true);
    },
    [activeLeft, cancelUserEdit, filters, invoke, loadList, message, pagination, userForm],
  );

  const deleteUser = useCallback(
    async (row: AdminSystemUserRow) => {
      const result = await invoke('delete', { record: row });
      if (!result.ok) {
        void message.error(result.reason ?? '删除失败。');
        return;
      }
      void message.success(result.reason ?? '删除成功');
      setSelectedUser((current) => (current?.userCode === row.userCode ? null : current));
      await loadList(activeLeft, filters, pagination, true);
    },
    [activeLeft, filters, invoke, loadList, message, pagination],
  );

  const startAudit = useCallback(
    (row: AdminSystemUserPendingRow) => {
      setEditingPendingKey(row.key);
      pendingForm.setFieldsValue({
        [row.key]: {
          isAccept: true,
          unitCode: row.unitCode || '',
          userStation: row.userStation || '',
          userRank: row.userRank || '',
          approveRemark: '',
        },
      });
    },
    [pendingForm],
  );

  const saveAudit = useCallback(
    async (row: AdminSystemUserPendingRow) => {
      const values = (await pendingForm.validateFields())[row.key];
      if (!values) return;
      const action = values.isAccept ? 'acceptUserApply' : 'rejectUserApply';
      const result = await invoke(action, {
        record: {
          ...(row.raw ?? {}),
          userCode: row.userCode,
          userName: row.userName,
          unitCode: values.unitCode || row.unitCode,
          userStation: values.userStation || '',
          userRank: values.userRank || '',
          approveRemark: values.approveRemark || '',
          isAccept: values.isAccept,
        },
      });
      if (!result.ok) {
        void message.error(result.reason ?? '审核失败。');
        return;
      }
      void message.success(result.reason ?? (values.isAccept ? '已同意' : '已拒绝'));
      setEditingPendingKey('');
      await loadList(activeLeft, filters, pagination, true);
    },
    [activeLeft, filters, invoke, loadList, message, pagination, pendingForm],
  );

  const revokeInvite = useCallback(
    async (row: AdminSystemUserPendingRow) => {
      const result = await invoke('delete', { scope: 'pendingUsers', record: row });
      if (!result.ok) {
        void message.error(result.reason ?? '撤销失败。');
        return;
      }
      void message.success(result.reason ?? '已撤销');
      await loadList(activeLeft, filters, pagination, true);
    },
    [activeLeft, filters, invoke, loadList, message, pagination],
  );

  const startCreateUnit = useCallback(() => {
    if (!selectedUser?.userCode) return;
    setEditingUnitKey(NEW_UNIT_KEY);
    unitForm.setFieldsValue({
      [NEW_UNIT_KEY]: {
        unitCode: '',
        userStation: '',
        userRank: '',
        postRank: '',
        relType: '',
        userOrder: undefined,
        rankMemo: '',
      },
    });
  }, [selectedUser?.userCode, unitForm]);

  const startEditUnit = useCallback(
    (row: AdminSystemUserUnitRow) => {
      setEditingUnitKey(row.key);
      unitForm.setFieldsValue({
        [row.key]: {
          unitCode: row.unitCode || '',
          userStation: row.userStation || pickString(row.raw, 'userStation'),
          userRank: row.userRank || pickString(row.raw, 'userRank'),
          postRank: row.postRank || pickString(row.raw, 'postRank'),
          relType: row.relType || pickString(row.raw, 'relType'),
          userOrder: row.userOrder,
          rankMemo: row.rankMemo || '',
        },
      });
    },
    [unitForm],
  );

  const saveUnit = useCallback(
    async (row: AdminSystemUserUnitRow) => {
      if (!selectedUser?.userCode) return;
      const values = (await unitForm.validateFields())[row.key];
      if (!values) return;
      const result = await invoke(row.key === NEW_UNIT_KEY ? 'create' : 'update', {
        scope: 'userUnits',
        record: buildUnitPayload(selectedUser.userCode, values, row.key === NEW_UNIT_KEY ? null : row),
      });
      if (!result.ok) {
        void message.error(result.reason ?? '用户机构保存失败。');
        return;
      }
      void message.success(result.reason ?? '保存成功');
      setEditingUnitKey('');
      unitForm.resetFields();
      await loadRelations(selectedUser.userCode, true);
    },
    [invoke, loadRelations, message, selectedUser?.userCode, unitForm],
  );

  const deleteUnit = useCallback(
    async (row: AdminSystemUserUnitRow) => {
      if (!selectedUser?.userCode) return;
      const result = await invoke('delete', { scope: 'userUnits', record: row });
      if (!result.ok) {
        void message.error(result.reason ?? '删除失败。');
        return;
      }
      void message.success(result.reason ?? '删除成功');
      await loadRelations(selectedUser.userCode, true);
    },
    [invoke, loadRelations, message, selectedUser?.userCode],
  );

  const startCreateRole = useCallback(() => {
    if (!selectedUser?.userCode) return;
    setEditingRoleKey(NEW_ROLE_KEY);
    roleForm.setFieldsValue({
      [NEW_ROLE_KEY]: { roleCode: '', obtainDate: '', secedeDate: '', changeDesc: '' },
    });
  }, [roleForm, selectedUser?.userCode]);

  const startEditRole = useCallback(
    (row: AdminSystemUserRoleRow) => {
      setEditingRoleKey(row.key);
      roleForm.setFieldsValue({
        [row.key]: {
          roleCode: row.roleCode,
          obtainDate: row.obtainDate || '',
          secedeDate: row.secedeDate || '',
          changeDesc: row.changeDesc || '',
        },
      });
    },
    [roleForm],
  );

  const saveRole = useCallback(
    async (row: AdminSystemUserRoleRow) => {
      if (!selectedUser?.userCode) return;
      const values = (await roleForm.validateFields())[row.key];
      if (!values) return;
      const result = await invoke(row.key === NEW_ROLE_KEY ? 'create' : 'update', {
        scope: 'userRoles',
        record: buildRolePayload(selectedUser.userCode, values, row.key === NEW_ROLE_KEY ? null : row),
      });
      if (!result.ok) {
        void message.error(result.reason ?? '用户角色保存失败。');
        return;
      }
      void message.success(result.reason ?? '保存成功');
      setEditingRoleKey('');
      roleForm.resetFields();
      await loadRelations(selectedUser.userCode, true);
    },
    [invoke, loadRelations, message, roleForm, selectedUser?.userCode],
  );

  const deleteRole = useCallback(
    async (row: AdminSystemUserRoleRow) => {
      if (!selectedUser?.userCode) return;
      const result = await invoke('delete', {
        scope: 'userRoles',
        record: { ...row, userCode: selectedUser.userCode },
      });
      if (!result.ok) {
        void message.error(result.reason ?? '删除失败。');
        return;
      }
      void message.success(result.reason ?? '删除成功');
      await loadRelations(selectedUser.userCode, true);
    },
    [invoke, loadRelations, message, selectedUser?.userCode],
  );

  const openPasswordModal = useCallback(
    (row: AdminSystemUserRow) => {
      setPasswordUser(row);
      passwordForm.setFieldsValue({ newPassword: randomPassword() });
      setPasswordModalOpen(true);
    },
    [passwordForm],
  );

  const savePassword = useCallback(async () => {
    if (!passwordUser?.userCode) return;
    const values = await passwordForm.validateFields();
    setPasswordSaving(true);
    try {
      const result = await invoke('changeUserPassword', {
        record: {
          userCode: passwordUser.userCode,
          newPassword: values.newPassword,
        },
      });
      if (!result.ok) {
        void message.error(result.reason ?? '重置密码失败。');
        return;
      }
      void message.success(`密码已重置：${values.newPassword}`);
      setPasswordModalOpen(false);
      setPasswordUser(null);
    } finally {
      setPasswordSaving(false);
    }
  }, [invoke, message, passwordForm, passwordUser?.userCode]);

  const userColumns = useMemo<TableColumnsType<AdminSystemUserRow>>(
    () => [
      {
        title: '姓名',
        dataIndex: 'userName',
        width: 120,
        render: (value, row) =>
          editingUserKey === row.key ? (
            <Form.Item name={[row.key, 'userName']} rules={[{ required: true, message: '请输入姓名' }]}>
              <Input size="small" />
            </Form.Item>
          ) : (
            value || '-'
          ),
      },
      {
        title: '登录名',
        dataIndex: 'loginName',
        width: 130,
        render: (value, row) =>
          editingUserKey === row.key ? (
            <Form.Item name={[row.key, 'loginName']} rules={[{ required: true, message: '请输入登录名' }]}>
              <Input size="small" disabled={row.key !== NEW_USER_KEY} />
            </Form.Item>
          ) : (
            value || '-'
          ),
      },
      {
        title: '主机构',
        dataIndex: 'unitCode',
        width: 180,
        render: (_, row) =>
          editingUserKey === row.key && row.key === NEW_USER_KEY ? (
            <Form.Item name={[row.key, 'unitCode']} rules={[{ required: true, message: '请选择主机构' }]}>
              <AdminUnitsBlock pluginContext={pluginContext} pageModule={pageModule} size="small" />
            </Form.Item>
          ) : (
            pickString(row.raw, 'unitName') || pickString(row.raw, 'unitCode') || '-'
          ),
      },
      {
        title: '岗位',
        dataIndex: 'userStation',
        width: 120,
        render: (_, row) =>
          editingUserKey === row.key && row.key === NEW_USER_KEY ? (
            <Form.Item name={[row.key, 'userStation']}>
              <AdminDictsBlock pluginContext={pluginContext} catalogCode="ST" size="small" />
            </Form.Item>
          ) : (
            pickString(row.raw, 'userStationText') || '-'
          ),
      },
      {
        title: '职务',
        dataIndex: 'userRank',
        width: 120,
        render: (_, row) =>
          editingUserKey === row.key && row.key === NEW_USER_KEY ? (
            <Form.Item name={[row.key, 'userRank']}>
              <AdminDictsBlock pluginContext={pluginContext} catalogCode="RT" size="small" />
            </Form.Item>
          ) : (
            pickString(row.raw, 'userRankText') || '-'
          ),
      },
      {
        title: '手机',
        dataIndex: 'phoneNumber',
        width: 120,
        render: (value, row) =>
          editingUserKey === row.key ? (
            <Form.Item name={[row.key, 'phoneNumber']}>
              <Input size="small" />
            </Form.Item>
          ) : (
            value || '-'
          ),
      },
      {
        title: '邮箱',
        dataIndex: 'emailId',
        width: 170,
        render: (value, row) =>
          editingUserKey === row.key ? (
            <Form.Item name={[row.key, 'emailId']}>
              <Input size="small" />
            </Form.Item>
          ) : (
            value || '-'
          ),
      },
      {
        title: '密码',
        dataIndex: 'newPassword',
        width: 130,
        render: (_, row) =>
          editingUserKey === row.key && row.key === NEW_USER_KEY ? (
            <Form.Item name={[row.key, 'newPassword']} rules={[{ required: true, message: '请输入密码' }]}>
              <Input.Password size="small" />
            </Form.Item>
          ) : (
            '-'
          ),
      },
      {
        title: '启用',
        dataIndex: 'userStatus',
        width: 80,
        render: (value, row) =>
          editingUserKey === row.key ? (
            <Form.Item name={[row.key, 'userStatus']} valuePropName="checked">
              <Switch size="small" />
            </Form.Item>
          ) : (
            <Tag color={formatUserStatus(String(value || '')).color}>
              {formatUserStatus(String(value || '')).text}
            </Tag>
          ),
      },
      {
        title: '操作',
        key: 'operation',
        fixed: 'right',
        width: 150,
        className: 'admin-table__actions-cell',
        render: (_, row) =>
          editingUserKey === row.key ? (
            <span className="admin-table__actions">
              <Tooltip title="保存">
                <Button size="small" className="admin-icon-button" icon={<Save size={14} />} onClick={() => void saveUser(row)} />
              </Tooltip>
              <Tooltip title="取消">
                <Button size="small" className="admin-icon-button" icon={<X size={14} />} onClick={cancelUserEdit} />
              </Tooltip>
            </span>
          ) : (
            <span className="admin-table__actions">
              <Tooltip title="修改用户">
                <Button size="small" className="admin-icon-button" icon={<Pencil size={14} />} disabled={Boolean(editingUserKey)} onClick={() => startEditUser(row)} />
              </Tooltip>
              <Tooltip title="重置密码">
                <Button size="small" className="admin-icon-button" icon={<KeyRound size={14} />} disabled={Boolean(editingUserKey)} onClick={() => openPasswordModal(row)} />
              </Tooltip>
              <Tooltip title="删除用户">
                <Popconfirm title={`删除用户（${row.userName || row.loginName || row.userCode}）？`} onConfirm={() => void deleteUser(row)}>
                  <Button size="small" danger className="admin-icon-button admin-icon-button--danger" icon={<Trash2 size={14} />} disabled={Boolean(editingUserKey)} />
                </Popconfirm>
              </Tooltip>
            </span>
          ),
      },
    ],
    [
      cancelUserEdit,
      deleteUser,
      editingUserKey,
      openPasswordModal,
      pageModule,
      pluginContext,
      saveUser,
      startEditUser,
      userForm,
    ],
  );

  const pendingColumns = useMemo<TableColumnsType<AdminSystemUserPendingRow>>(
    () => [
      { title: '用户ID', dataIndex: 'userCode', width: 120, render: (value) => value || '-' },
      { title: '姓名', dataIndex: 'userName', width: 120, render: (value) => value || '-' },
      { title: '登录名', dataIndex: 'loginName', width: 130, render: (value) => value || '-' },
      { title: '部门', dataIndex: 'unitName', width: 160, render: (value) => value || '-' },
      {
        title: '回复',
        dataIndex: 'isAccept',
        width: 110,
        render: (_, row) =>
          editingPendingKey === row.key ? (
            <Form.Item name={[row.key, 'isAccept']} rules={[{ required: true }]}>
              <Select
                size="small"
                options={[
                  { value: true, label: '同意' },
                  { value: false, label: '拒绝' },
                ]}
              />
            </Form.Item>
          ) : (
            <Tag color={formatApplyState(row.applyState).color}>{formatApplyState(row.applyState).text}</Tag>
          ),
      },
      {
        title: '机构',
        dataIndex: 'unitCode',
        width: 180,
        render: (_, row) =>
          editingPendingKey === row.key ? (
            <Form.Item name={[row.key, 'unitCode']}>
              <AdminUnitsBlock pluginContext={pluginContext} pageModule={pageModule} size="small" />
            </Form.Item>
          ) : (
            row.unitName || row.unitCode || '-'
          ),
      },
      {
        title: '岗位',
        dataIndex: 'userStation',
        width: 120,
        render: (_, row) =>
          editingPendingKey === row.key ? (
            <Form.Item name={[row.key, 'userStation']}>
              <AdminDictsBlock pluginContext={pluginContext} catalogCode="ST" size="small" />
            </Form.Item>
          ) : (
            row.userStationText || row.userStation || '-'
          ),
      },
      {
        title: '职务',
        dataIndex: 'userRank',
        width: 120,
        render: (_, row) =>
          editingPendingKey === row.key ? (
            <Form.Item name={[row.key, 'userRank']}>
              <AdminDictsBlock pluginContext={pluginContext} catalogCode="RT" size="small" />
            </Form.Item>
          ) : (
            row.userRankText || row.userRank || '-'
          ),
      },
      {
        title: '理由',
        dataIndex: 'approveRemark',
        width: 160,
        render: (_, row) =>
          editingPendingKey === row.key ? (
            <Form.Item name={[row.key, 'approveRemark']}>
              <Input size="small" />
            </Form.Item>
          ) : (
            '-'
          ),
      },
      {
        title: '操作',
        key: 'operation',
        fixed: 'right',
        width: 96,
        className: 'admin-table__actions-cell',
        render: (_, row) => {
          if (editingPendingKey === row.key) {
            return (
              <span className="admin-table__actions">
                <Tooltip title="保存">
                  <Button size="small" className="admin-icon-button" icon={<Save size={14} />} onClick={() => void saveAudit(row)} />
                </Tooltip>
                <Tooltip title="取消">
                  <Button size="small" className="admin-icon-button" icon={<X size={14} />} onClick={() => setEditingPendingKey('')} />
                </Tooltip>
              </span>
            );
          }
          if (activeLeft === 'U') {
            return (
              <Tooltip title="审核加入">
                <Button size="small" className="admin-icon-button" icon={<Check size={14} />} disabled={Boolean(editingPendingKey)} onClick={() => startAudit(row)} />
              </Tooltip>
            );
          }
          return row.applyState === 'R' ? (
            <Tag color="red">已拒绝</Tag>
          ) : (
            <Tooltip title="撤销邀请">
              <Popconfirm title={`撤销邀请（${row.userName || row.userCode}）加入？`} onConfirm={() => void revokeInvite(row)}>
                <Button size="small" className="admin-icon-button" icon={<Undo2 size={14} />} disabled={Boolean(editingPendingKey)} />
              </Popconfirm>
            </Tooltip>
          );
        },
      },
    ],
    [
      activeLeft,
      editingPendingKey,
      pageModule,
      pluginContext,
      revokeInvite,
      saveAudit,
      startAudit,
    ],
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
      ] as AdminSystemUserUnitRow[];
    }
    return userUnits;
  }, [editingUnitKey, userUnits]);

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
      ] as AdminSystemUserRoleRow[];
    }
    return userRoles;
  }, [editingRoleKey, userRoles]);

  const unitColumns = useMemo<TableColumnsType<AdminSystemUserUnitRow>>(
    () => [
      {
        title: '机构',
        dataIndex: 'unitName',
        width: 190,
        render: (value, row) =>
          editingUnitKey === row.key ? (
            <Form.Item name={[row.key, 'unitCode']} rules={[{ required: true, message: '请选择机构' }]}>
              <AdminUnitsBlock pluginContext={pluginContext} pageModule={pageModule} size="small" disabled={row.key !== NEW_UNIT_KEY} />
            </Form.Item>
          ) : (
            <Tooltip title={row.unitPathName || value || row.unitCode || '-'}>
              <span>{value || row.unitCode || '-'}</span>
            </Tooltip>
          ),
      },
      {
        title: '岗位',
        dataIndex: 'userStationText',
        width: 120,
        render: (value, row) =>
          editingUnitKey === row.key ? (
            <Form.Item name={[row.key, 'userStation']}>
              <AdminDictsBlock pluginContext={pluginContext} catalogCode="ST" size="small" />
            </Form.Item>
          ) : (
            value || row.userStation || '-'
          ),
      },
      {
        title: '职务',
        dataIndex: 'userRankText',
        width: 120,
        render: (value, row) =>
          editingUnitKey === row.key ? (
            <Form.Item name={[row.key, 'userRank']}>
              <AdminDictsBlock pluginContext={pluginContext} catalogCode="RT" size="small" />
            </Form.Item>
          ) : (
            value || row.userRank || '-'
          ),
      },
      {
        title: '职级',
        dataIndex: 'userPostText',
        width: 120,
        render: (value, row) =>
          editingUnitKey === row.key ? (
            <Form.Item name={[row.key, 'postRank']}>
              <AdminDictsBlock pluginContext={pluginContext} catalogCode="PR" size="small" />
            </Form.Item>
          ) : (
            value || row.postRank || '-'
          ),
      },
      {
        title: '关系',
        dataIndex: 'relTypeText',
        width: 120,
        render: (value, row) =>
          editingUnitKey === row.key ? (
            <Form.Item name={[row.key, 'relType']}>
              <AdminDictsBlock pluginContext={pluginContext} catalogCode="relType" size="small" />
            </Form.Item>
          ) : (
            value || row.relType || '-'
          ),
      },
      {
        title: '排序',
        dataIndex: 'userOrder',
        width: 90,
        render: (value, row) =>
          editingUnitKey === row.key ? (
            <Form.Item name={[row.key, 'userOrder']}>
              <InputNumber size="small" min={1} />
            </Form.Item>
          ) : (
            value ?? '-'
          ),
      },
      {
        title: '操作',
        key: 'operation',
        width: 96,
        className: 'admin-table__actions-cell',
        render: (_, row) =>
          editingUnitKey === row.key ? (
            <span className="admin-table__actions">
              <Tooltip title="保存">
                <Button size="small" className="admin-icon-button" icon={<Save size={14} />} onClick={() => void saveUnit(row)} />
              </Tooltip>
              <Tooltip title="取消">
                <Button size="small" className="admin-icon-button" icon={<X size={14} />} onClick={() => setEditingUnitKey('')} />
              </Tooltip>
            </span>
          ) : (
            <span className="admin-table__actions">
              <Tooltip title="修改机构关系">
                <Button size="small" className="admin-icon-button" icon={<Pencil size={14} />} disabled={Boolean(editingUnitKey)} onClick={() => startEditUnit(row)} />
              </Tooltip>
              <Tooltip title="删除机构关系">
                <Popconfirm title={`删除用户机构（${row.unitName || row.unitCode}）？`} onConfirm={() => void deleteUnit(row)}>
                  <Button size="small" danger className="admin-icon-button admin-icon-button--danger" icon={<Trash2 size={14} />} disabled={Boolean(editingUnitKey) || userUnits.length <= 1} />
                </Popconfirm>
              </Tooltip>
            </span>
          ),
      },
    ],
    [
      deleteUnit,
      editingUnitKey,
      pageModule,
      pluginContext,
      saveUnit,
      startEditUnit,
      userUnits.length,
    ],
  );

  const roleColumns = useMemo<TableColumnsType<AdminSystemUserRoleRow>>(
    () => [
      {
        title: '角色',
        dataIndex: 'roleName',
        width: 220,
        render: (value, row) =>
          editingRoleKey === row.key ? (
            <Form.Item name={[row.key, 'roleCode']} rules={[{ required: true, message: '请选择角色' }]}>
              <AdminRolesBlock pluginContext={pluginContext} size="small" disabled={row.key !== NEW_ROLE_KEY} />
            </Form.Item>
          ) : (
            value || row.roleCode || '-'
          ),
      },
      {
        title: '编码',
        dataIndex: 'roleCode',
        width: 140,
        render: (value) => value || '-',
      },
      {
        title: '生效日期',
        dataIndex: 'obtainDate',
        width: 140,
        render: (value, row) =>
          editingRoleKey === row.key ? (
            <Form.Item name={[row.key, 'obtainDate']}>
              <Input size="small" type="date" />
            </Form.Item>
          ) : (
            value || '-'
          ),
      },
      {
        title: '失效日期',
        dataIndex: 'secedeDate',
        width: 140,
        render: (value, row) =>
          editingRoleKey === row.key ? (
            <Form.Item name={[row.key, 'secedeDate']}>
              <Input size="small" type="date" />
            </Form.Item>
          ) : (
            value || '-'
          ),
      },
      {
        title: '描述',
        dataIndex: 'changeDesc',
        render: (value, row) =>
          editingRoleKey === row.key ? (
            <Form.Item name={[row.key, 'changeDesc']}>
              <Input size="small" />
            </Form.Item>
          ) : (
            value || '-'
          ),
      },
      {
        title: '操作',
        key: 'operation',
        width: 96,
        className: 'admin-table__actions-cell',
        render: (_, row) =>
          editingRoleKey === row.key ? (
            <span className="admin-table__actions">
              <Tooltip title="保存">
                <Button size="small" className="admin-icon-button" icon={<Save size={14} />} onClick={() => void saveRole(row)} />
              </Tooltip>
              <Tooltip title="取消">
                <Button size="small" className="admin-icon-button" icon={<X size={14} />} onClick={() => setEditingRoleKey('')} />
              </Tooltip>
            </span>
          ) : (
            <span className="admin-table__actions">
              <Tooltip title="修改角色关系">
                <Button size="small" className="admin-icon-button" icon={<Pencil size={14} />} disabled={Boolean(editingRoleKey)} onClick={() => startEditRole(row)} />
              </Tooltip>
              <Tooltip title="删除角色关系">
                <Popconfirm title={`删除用户角色（${row.roleName || row.roleCode}）？`} onConfirm={() => void deleteRole(row)}>
                  <Button size="small" danger className="admin-icon-button admin-icon-button--danger" icon={<Trash2 size={14} />} disabled={Boolean(editingRoleKey)} />
                </Popconfirm>
              </Tooltip>
            </span>
          ),
      },
    ],
    [deleteRole, editingRoleKey, pluginContext, saveRole, startEditRole],
  );

  useEffect(() => {
    const nextPagination = { current: 1, pageSize: DEFAULT_PAGE_SIZE };
    setPagination(nextPagination);
    setSelectedUser(null);
    setUserUnits([]);
    setUserRoles([]);
    setEditingUserKey('');
    setEditingPendingKey('');
    void loadList(activeLeft, filters, nextPagination, true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeLeft, pageModule.hostNamespace, pageModule.viewId]);

  useEffect(() => {
    if (activeLeft === 'O' && selectedUser?.userCode) {
      void loadRelations(selectedUser.userCode, true);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedUser?.userCode]);

  const relationExtra = selectedUser ? (
    <div className="admin-menu-tools">
      <Tooltip title="新增用户机构">
        <Button
          size="small"
          className="admin-icon-button"
          icon={<Plus size={14} />}
          disabled={relationTab !== 'userUnits' || Boolean(editingUnitKey)}
          onClick={startCreateUnit}
        />
      </Tooltip>
      <Tooltip title="新增用户角色">
        <Button
          size="small"
          className="admin-icon-button"
          icon={<Plus size={14} />}
          disabled={relationTab !== 'userRoles' || Boolean(editingRoleKey)}
          onClick={startCreateRole}
        />
      </Tooltip>
      <Tooltip title="刷新关系">
        <Button
          size="small"
          className="admin-icon-button"
          icon={<RefreshCw size={14} />}
          onClick={() => selectedUser.userCode && void loadRelations(selectedUser.userCode, true)}
        />
      </Tooltip>
    </div>
  ) : null;

  return (
    <section className="admin-page admin-management-page admin-system-user-page">
      <AdminSplitPane className="admin-system-user-page__split" defaultLeftWidth={640}>
        <div className="admin-catalog-list admin-system-user-page__left">
          <div className="admin-section-title">
            <span>用户管理</span>
            <div className="admin-menu-tools">
              <Tooltip title="新增用户">
                <Button
                  size="small"
                  className="admin-icon-button"
                  icon={<Plus size={14} />}
                  disabled={activeLeft !== 'O' || Boolean(editingUserKey)}
                  onClick={startCreateUser}
                />
              </Tooltip>
              <Tooltip title="刷新">
                <Button
                  size="small"
                  className="admin-icon-button"
                  icon={<RefreshCw size={14} />}
                  onClick={() => void loadList(activeLeft, filters, pagination, true)}
                />
              </Tooltip>
            </div>
          </div>
          <Tabs
            activeKey={activeLeft}
            items={[
              { key: 'O', label: '已加入用户' },
              { key: 'U', label: '待审核用户' },
              { key: 'T', label: '待用户确认' },
            ]}
            onChange={(key) => setActiveLeft(key as AdminSystemUserLeftTab)}
          />
          <div className="admin-params-list admin-system-user-page__filters">
            <Input
              allowClear
              size="small"
              placeholder="按姓名搜索"
              value={filtersDraft.userName}
              onChange={(event) => setFiltersDraft((previous) => ({ ...previous, userName: event.target.value }))}
              onPressEnter={applyFilters}
            />
            <Input
              allowClear
              size="small"
              placeholder="按登录名搜索"
              value={filtersDraft.loginName}
              disabled={activeLeft !== 'O'}
              onChange={(event) => setFiltersDraft((previous) => ({ ...previous, loginName: event.target.value }))}
              onPressEnter={applyFilters}
            />
            <Input
              allowClear
              size="small"
              placeholder="按手机搜索"
              value={filtersDraft.phoneNumber}
              disabled={activeLeft !== 'O'}
              onChange={(event) => setFiltersDraft((previous) => ({ ...previous, phoneNumber: event.target.value }))}
              onPressEnter={applyFilters}
            />
            <AdminUnitsBlock
              pluginContext={pluginContext}
              pageModule={pageModule}
              size="small"
              placeholder="部门"
              value={filtersDraft.unitCode}
              onChange={(value) => setFiltersDraft((previous) => ({ ...previous, unitCode: String(value ?? '') }))}
            />
            <AdminDictsBlock
              pluginContext={pluginContext}
              catalogCode="ST"
              size="small"
              placeholder="岗位"
              value={filtersDraft.userStation}
              disabled={activeLeft !== 'O'}
              onChange={(value) => setFiltersDraft((previous) => ({ ...previous, userStation: value }))}
            />
            <AdminDictsBlock
              pluginContext={pluginContext}
              catalogCode="RT"
              size="small"
              placeholder="职务"
              value={filtersDraft.userRank}
              disabled={activeLeft !== 'O'}
              onChange={(value) => setFiltersDraft((previous) => ({ ...previous, userRank: value }))}
            />
            <Input
              allowClear
              size="small"
              placeholder="按标签搜索"
              value={filtersDraft.userTag}
              disabled={activeLeft !== 'O'}
              onChange={(event) => setFiltersDraft((previous) => ({ ...previous, userTag: event.target.value }))}
              onPressEnter={applyFilters}
            />
            <Checkbox
              checked={filtersDraft.subUnit}
              disabled={activeLeft !== 'O' || !filtersDraft.unitCode}
              onChange={(event) => setFiltersDraft((previous) => ({ ...previous, subUnit: event.target.checked }))}
            >
              包含下级部门
            </Checkbox>
            <div className="admin-params__actions">
              <Tooltip title="搜索">
                <Button size="small" type="primary" className="admin-icon-button" icon={<Search size={14} />} onClick={applyFilters} />
              </Tooltip>
              <Tooltip title="重置">
                <Button size="small" className="admin-icon-button" icon={<RotateCcw size={14} />} onClick={resetFilters} />
              </Tooltip>
            </div>
          </div>

          <AdminPaginatedBlock
            paginationState={pagination}
            total={total}
            onPageChange={(nextPagination) => {
              setPagination(nextPagination);
              void loadList(activeLeft, filters, nextPagination, true);
            }}
          >
            {(paginationConfig) =>
              activeLeft === 'O' ? (
                <Form form={userForm} component={false}>
                  <Table<AdminSystemUserRow>
                    className="admin-table--compact admin-system-user-page__table"
                    size="small"
                    rowKey="key"
                    columns={userColumns}
                    dataSource={effectiveRows}
                    loading={listLoading}
                    pagination={paginationConfig}
                    tableLayout="fixed"
                    scroll={{ x: 1350, y: '100%' }}
                    onRow={(record) => ({
                      onClick: () => {
                        if (!editingUserKey && record.key !== NEW_USER_KEY) {
                          void selectUser(record);
                        }
                      },
                    })}
                    rowClassName={(record) =>
                      record.userCode && record.userCode === selectedUser?.userCode
                        ? 'admin-table-row--selected'
                        : ''
                    }
                    locale={{ emptyText: listLoading ? '正在加载...' : '暂无用户数据。' }}
                  />
                </Form>
              ) : (
                <Form form={pendingForm} component={false}>
                  <Table<AdminSystemUserPendingRow>
                    className="admin-table--compact admin-system-user-page__table"
                    size="small"
                    rowKey="key"
                    columns={pendingColumns}
                    dataSource={pendingRows}
                    loading={listLoading}
                    pagination={paginationConfig}
                    tableLayout="fixed"
                    scroll={{ x: 1250, y: '100%' }}
                    onRow={(record) => ({
                      onClick: () => {
                        if (!editingPendingKey) {
                          void selectUser(record);
                        }
                      },
                    })}
                    locale={{ emptyText: listLoading ? '正在加载...' : '暂无待处理用户。' }}
                  />
                </Form>
              )
            }
          </AdminPaginatedBlock>
        </div>

        <section className="admin-detail-panel admin-system-user-page__detail">
          <div className="admin-detail-summary">
            {selectedUser ? (
              <div className="admin-detail-summary__line">
                <span className="admin-detail-summary__title">
                  {selectedUser.userName || selectedUser.loginName || selectedUser.userCode || '未命名用户'}
                </span>
                <Tag color={selectedStatus.color}>{selectedStatus.text}</Tag>
                <span className="admin-system-user-page__code">
                  {selectedUser.loginName || selectedUser.userCode || '-'}
                </span>
              </div>
            ) : (
              <span className="admin-detail-summary__empty">请选择左侧用户。</span>
            )}
            <div className="admin-detail-summary__tools">
              <Tooltip title="刷新详情">
                <Button
                  size="small"
                  className="admin-icon-button"
                  icon={<RefreshCw size={14} />}
                  disabled={!selectedUser}
                  onClick={() => selectedUser && void selectUser(selectedUser)}
                />
              </Tooltip>
            </div>
          </div>

          <div className="admin-detail-content admin-system-user-page__content">
            {selectedUser ? (
              <>
                <div className="admin-system-user-page__basic">
                  <div className="admin-form--compact admin-system-user-page__basic-grid">
                    {[
                      ['用户ID', selectedUser.userCode],
                      ['姓名', selectedUser.userName],
                      ['登录名', selectedUser.loginName],
                      ['工号', selectedUser.jobNumber],
                      ['手机', selectedUser.phoneNumber],
                      ['邮箱', selectedUser.emailId],
                      ['排序', selectedUser.userOrder],
                      ['标签', selectedUser.userTag],
                      ...(selectedUser.userWord ? ([['LDAP标识', selectedUser.userWord]] as Array<[string, unknown]>) : []),
                    ].map(([label, value]) => (
                      <div key={label} className="admin-system-user-page__basic-item">
                        <span>{label}</span>
                        <strong>{value === undefined || value === '' ? '-' : String(value)}</strong>
                      </div>
                    ))}
                    <div className="admin-system-user-page__basic-item">
                      <span>类型</span>
                      <strong>
                        <Tag color={selectedType.color}>{selectedType.text}</Tag>
                      </strong>
                    </div>
                    <div className="admin-system-user-page__basic-item">
                      <span>状态</span>
                      <strong>
                        <Tag color={selectedStatus.color}>{selectedStatus.text}</Tag>
                      </strong>
                    </div>
                  </div>
                </div>

                {activeLeft === 'O' ? (
                  <Tabs
                    activeKey={relationTab}
                    onChange={setRelationTab}
                    tabBarExtraContent={relationExtra}
                    items={[
                      {
                        key: 'userUnits',
                        label: '用户机构',
                        children: (
                          <Form form={unitForm} component={false}>
                            <Table<AdminSystemUserUnitRow>
                              className="admin-table--compact"
                              size="small"
                              rowKey="key"
                              columns={unitColumns}
                              dataSource={unitRows}
                              loading={relationLoading}
                              pagination={false}
                              tableLayout="fixed"
                              scroll={{ x: 980, y: 260 }}
                              locale={{ emptyText: '当前用户还没有机构关系。' }}
                            />
                          </Form>
                        ),
                      },
                      {
                        key: 'userRoles',
                        label: '用户角色',
                        children: (
                          <Form form={roleForm} component={false}>
                            <Table<AdminSystemUserRoleRow>
                              className="admin-table--compact"
                              size="small"
                              rowKey="key"
                              columns={roleColumns}
                              dataSource={roleRows}
                              loading={relationLoading}
                              pagination={false}
                              tableLayout="fixed"
                              scroll={{ x: 850, y: 260 }}
                              locale={{ emptyText: '当前用户还没有角色关系。' }}
                            />
                          </Form>
                        ),
                      },
                    ]}
                  />
                ) : null}
              </>
            ) : (
              <Empty className="admin-empty" />
            )}
          </div>
        </section>
      </AdminSplitPane>

      <Modal
        title="重置密码"
        open={passwordModalOpen}
        centered
        destroyOnHidden
        mask={{ closable: false }}
        confirmLoading={passwordSaving}
        onOk={() => void savePassword()}
        onCancel={() => {
          setPasswordModalOpen(false);
          setPasswordUser(null);
        }}
      >
        <Form<AdminSystemUserPasswordFormValues>
          form={passwordForm}
          layout="horizontal"
          labelCol={{ span: 5 }}
          className="admin-modal-form"
        >
          <Form.Item label="用户">
            <Input value={passwordUser?.userName || passwordUser?.loginName || '-'} readOnly />
          </Form.Item>
          <Form.Item
            name="newPassword"
            label="新密码"
            rules={[{ required: true, message: '请输入新密码' }]}
          >
            <Input
              suffix={
                <Button
                  type="text"
                  size="small"
                  className="admin-icon-button"
                  icon={<RefreshCw size={14} />}
                  onClick={() => passwordForm.setFieldValue('newPassword', randomPassword())}
                />
              }
            />
          </Form.Item>
        </Form>
      </Modal>
    </section>
  );
}
