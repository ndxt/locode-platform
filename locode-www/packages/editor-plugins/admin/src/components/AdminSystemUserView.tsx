import { useLocaleFormErrors } from '@shenbi/i18n';
import { adminText, useAdminLocale } from '../i18n';
import {
  App,
  Button,
  Checkbox,
  DatePicker,
  Empty,
  Form,
  Input,
  InputNumber,
  Modal,
  Popconfirm,
  Radio,
  Switch,
  Table,
  Tabs,
  Tag,
  Tooltip,
} from 'antd';
import {
  DndContext,
  closestCenter,
  type DragEndEvent,
  KeyboardSensor,
  PointerSensor,
  useSensor,
  useSensors,
} from '@dnd-kit/core';
import type { TableColumnsType } from 'antd';
import {
  arrayMove,
  SortableContext,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import dayjs from 'dayjs';
import {
  Check,
  UserCheck,
  KeyRound,
  GripVertical,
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
import {
  cloneElement,
  isValidElement,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type HTMLAttributes,
  type ReactElement,
} from 'react';
import { canEditAdminSystemResources } from '../admin-permissions';
import { getAdminInputEventValue } from '../admin-utils';
import { invokeAdminHostAction } from '../admin-host';
import { AdminDictsBlock } from '../block/AdminDictsBlock';
import { AdminPaginatedBlock } from '../block/AdminPaginatedBlock';
import { AdminRolesBlock } from '../block/AdminRolesBlock';
import { AdminUnitsBlock } from '../block/AdminUnitsBlock';
import type {
  AdminHostAction,
  AdminListPaginationState,
  AdminSystemUserApplyFormValues,
  AdminSystemUserEditingDraft,
  AdminSystemUserFilters,
  AdminSystemUserFormValues,
  AdminSystemUserLeftTab,
  AdminHostInvokeResult,
  AdminSystemUserPasswordFormValues,
  AdminSystemUserPendingRow,
  AdminSystemUserRoleFormValues,
  AdminSystemUserRoleRow,
  AdminSystemUserRow,
  AdminSystemUserUnitFormValues,
  AdminSystemUserUnitRow,
  AdminSystemUserViewProps,
  TimedInvokeCacheEntry,
  UserBootstrapCacheEntry,
  SortableTableRowProps,
} from '../types';
import { ResizableSplitPane } from '@shenbi/editor-ui';

const DEFAULT_PAGE_SIZE = 20;
const NEW_USER_KEY = '__new_user__';
const NEW_UNIT_KEY = '__new_unit__';
const NEW_ROLE_KEY = '__new_role__';
const STRICT_MODE_LIST_CACHE_TTL_MS = 1200;
const STRICT_MODE_DETAIL_CACHE_TTL_MS = 1200;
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

const userBootstrapInvokeCache = new Map<string, UserBootstrapCacheEntry>();
const userDetailInvokeCache = new Map<string, TimedInvokeCacheEntry>();
const userRelationInvokeCache = new Map<string, TimedInvokeCacheEntry>();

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
  if (value === 'T') return { text: adminText('employed'), color: 'green' };
  if (value === 'F') return { text: adminText('leftEmployment'), color: 'red' };
  if (value === 'W') return { text: adminText('notAMember'), color: 'orange' };
  return { text: value || adminText('unknown'), color: 'default' };
}

function formatUserType(value?: string): { text: string; color: string } {
  if (value === 'R') return { text: adminText('selfRegistered'), color: 'green' };
  if (value === 'M') return { text: adminText('createdBySystem'), color: 'blue' };
  return { text: value || adminText('createdBySystem'), color: 'default' };
}

function formatDateRange(obtainDate?: string, secedeDate?: string): string {
  if (obtainDate && secedeDate) return `${obtainDate} ~ ${secedeDate}`;
  return obtainDate || secedeDate || '-';
}

function readUserBootstrapInvokeCache(
  key: string,
  loader: () => Promise<AdminHostInvokeResult>,
  enabled = true,
): Promise<AdminHostInvokeResult> {
  if (!enabled) {
    return loader();
  }
  const now = Date.now();
  const cached = userBootstrapInvokeCache.get(key);
  if (cached) {
    if (cached.result && cached.expiresAt > now) {
      return Promise.resolve(cached.result);
    }
    if (cached.promise) {
      return cached.promise;
    }
    userBootstrapInvokeCache.delete(key);
  }
  const promise = loader();
  userBootstrapInvokeCache.set(key, {
    expiresAt: now + STRICT_MODE_LIST_CACHE_TTL_MS,
    promise,
  });
  return promise
    .then((result) => {
      userBootstrapInvokeCache.set(key, {
        expiresAt: Date.now() + STRICT_MODE_LIST_CACHE_TTL_MS,
        result,
      });
      return result;
    })
    .catch((error) => {
      userBootstrapInvokeCache.delete(key);
      throw error;
    });
}

function readTimedInvokeCache(
  cache: Map<string, TimedInvokeCacheEntry>,
  ttlMs: number,
  key: string,
  loader: () => Promise<AdminHostInvokeResult>,
  enabled = true,
): Promise<AdminHostInvokeResult> {
  if (!enabled) {
    return loader();
  }
  const now = Date.now();
  const cached = cache.get(key);
  if (cached) {
    if (cached.result && cached.expiresAt > now) {
      return Promise.resolve(cached.result);
    }
    if (cached.promise) {
      return cached.promise;
    }
    cache.delete(key);
  }
  const promise = loader();
  cache.set(key, {
    expiresAt: now + ttlMs,
    promise,
  });
  return promise
    .then((result) => {
      cache.set(key, {
        expiresAt: Date.now() + ttlMs,
        result,
      });
      return result;
    })
    .catch((error) => {
      cache.delete(key);
      throw error;
    });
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
    avatarImage: pickString(value, 'avatarImage'),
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
        applyRemark: pickString(row, 'applyRemark'),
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

function createUserDraft(): AdminSystemUserEditingDraft {
  const suffix = Date.now().toString(36);
  return {
    draftId: `system-user-draft-new-${suffix}`,
    isNew: true,
    id: `system-user-new-${suffix}`,
    key: `system-user-new-${suffix}`,
    userCode: '',
    loginName: '',
    userName: '',
    phoneNumber: '',
    emailId: '',
    userType: '',
    userStatus: 'T',
    jobNumber: '',
    userOrder: undefined,
    userTag: '',
    userWord: '',
    raw: {},
  };
}

function cloneUserForEdit(user: AdminSystemUserRow): AdminSystemUserEditingDraft {
  return {
    ...user,
    draftId: `system-user-draft-edit-${user.id}`,
    isNew: false,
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

type ImportMetaWithEnv = ImportMeta & { env?: { PROD?: boolean } };

function resolveLocodeApiPrefix(): string {
  const env = (import.meta as ImportMetaWithEnv).env;
  return env?.PROD ? '\locode2\api' : '/apis/locode';
}

function randomPassword(): string {
  return Math.random().toString(36).slice(2, 10);
}

function SortableTableRow({ children, ...props }: SortableTableRowProps) {
  const locale = useAdminLocale();
  const rowKey = props['data-row-key'];
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: rowKey,
  });
  const style = {
    ...props.style,
    transform: CSS.Transform.toString(transform),
    transition,
  };

  return (
    <tr
      {...props}
      ref={setNodeRef}
      style={style}
      className={[
        props.className,
        isDragging ? 'admin-table__sortable-row admin-table__sortable-row--dragging' : '',
      ]
        .filter(Boolean)
        .join(' ')}
    >
      {Array.isArray(children)
        ? children.map((child, index) =>
            index === 0 && isValidElement(child)
              ? cloneElement(child as ReactElement<{ children?: unknown }>, {
                  children: (
                    <span className="admin-table__drag-handle" {...attributes} {...listeners}>
                      <GripVertical size={14} />
                    </span>
                  ),
                })
              : child,
          )
        : children}
    </tr>
  );
}

export function AdminSystemUserView({
  pageModule,
  pluginContext,
  runtimeContext,
}: AdminSystemUserViewProps) {
  const locale = useAdminLocale();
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
  const [userDraft, setUserDraft] = useState<AdminSystemUserEditingDraft | null>(null);
  const [userUnits, setUserUnits] = useState<AdminSystemUserUnitRow[]>([]);
  const [unitSearch, setUnitSearch] = useState('');
  const [unitSearchDraft, setUnitSearchDraft] = useState('');
  useEffect(() => {
    setUnitSearch('');
    setUnitSearchDraft('');
  }, [selectedUser?.userCode]);
  const [userRoles, setUserRoles] = useState<AdminSystemUserRoleRow[]>([]);
  const [relationTab, setRelationTab] = useState('userUnits');
  const [relationLoading, setRelationLoading] = useState(false);
  const [editingUserKey, setEditingUserKey] = useState('');
  const [editingUnitKey, setEditingUnitKey] = useState('');
  const [editingRoleKey, setEditingRoleKey] = useState('');
  const [unitDraft, setUnitDraft] = useState<AdminSystemUserUnitFormValues | null>(null);
  const [roleDraft, setRoleDraft] = useState<AdminSystemUserRoleFormValues | null>(null);
  const [passwordModalOpen, setPasswordModalOpen] = useState(false);
  const [passwordUser, setPasswordUser] = useState<AdminSystemUserRow | null>(null);
  const [passwordSaving, setPasswordSaving] = useState(false);
  const [auditModalOpen, setAuditModalOpen] = useState(false);
  const [auditUser, setAuditUser] = useState<AdminSystemUserPendingRow | null>(null);
  const [auditSaving, setAuditSaving] = useState(false);
  const [userForm] = Form.useForm<AdminSystemUserFormValues>();
  useLocaleFormErrors(userForm);
  const [auditForm] = Form.useForm<AdminSystemUserApplyFormValues>();
  useLocaleFormErrors(auditForm);
  const [passwordForm] = Form.useForm<AdminSystemUserPasswordFormValues>();
  useLocaleFormErrors(passwordForm);
  const pageModuleRef = useRef(pageModule);
  const pluginContextRef = useRef(pluginContext);
  const listInFlightKeyRef = useRef('');
  const relationInFlightKeyRef = useRef('');
  const activeLeftRef = useRef<AdminSystemUserLeftTab>(activeLeft);
  const selectedUserCodeRef = useRef('');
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

  const selectedStatus = useMemo(
    () => formatUserStatus((userDraft ?? selectedUser)?.userStatus),
    [locale, selectedUser?.userStatus, userDraft?.userStatus],
  );
  const selectedType = useMemo(
    () => formatUserType((userDraft ?? selectedUser)?.userType),
    [locale, selectedUser?.userType, userDraft?.userType],
  );
  const isReadOnly = !canEditAdminSystemResources(runtimeContext?.tenantRole);
  const activeUser = userDraft ?? selectedUser;
  const isUserEditing = Boolean(userDraft);
  const isCreatingUser = Boolean(userDraft?.isNew);
  const relationLocked = isUserEditing;
  const showUserRelations = activeLeft === 'O' && Boolean(selectedUser);

  useEffect(() => {
    if (isReadOnly && activeLeft !== 'O') {
      setActiveLeft('O');
    }
  }, [activeLeft, isReadOnly]);

  useEffect(() => {
    selectedUserCodeRef.current = selectedUser?.userCode || '';
  }, [selectedUser?.userCode]);

  const loadList = useCallback(
    async (
      nextTab: AdminSystemUserLeftTab,
      nextFilters: AdminSystemUserFilters,
      nextPagination: AdminListPaginationState,
      force = false,
      bootstrap = false,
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
        const result = await readUserBootstrapInvokeCache(
          requestKey,
          () =>
            invoke(nextTab === 'O' ? 'list' : 'refresh', {
              ...(nextTab !== 'O' ? { scope: 'pendingUsers' } : {}),
              query,
              page: {
                pageNo: nextPagination.current,
                pageSize: nextPagination.pageSize,
              },
            }),
          bootstrap,
        );
        if (!result.ok) {
          void message.warning(result.reason ?? adminText('failedToLoadUsers'));
          if (nextTab === 'O') setRows([]);
          else setPendingRows([]);
          setTotal(0);
          if (nextTab === 'O') {
            setSelectedUser(null);
            setUserUnits([]);
            setUserRoles([]);
          }
          return;
        }
        if (nextTab === 'O') {
          const nextRows = normalizeUsers(result.data);
          setRows(nextRows);
          setTotal(extractTotal(result.data, nextRows.length));
          setSelectedUser((current) => {
            if (current && !nextRows.some((row) => row.userCode === current.userCode)) {
              setUserUnits([]);
              setUserRoles([]);
              return null;
            }
            return current;
          });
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
    [invoke, message],
  );

  const loadUserDetail = useCallback(
    async (row: AdminSystemUserRow | AdminSystemUserPendingRow) => {
      const requestKey = `${activeLeft}:${row.userCode || row.loginName || row.key}`;
      const result = await readTimedInvokeCache(
        userDetailInvokeCache,
        STRICT_MODE_DETAIL_CACHE_TTL_MS,
        requestKey,
        () =>
          invoke(activeLeft === 'O' ? 'detail' : 'exactQueryUser', {
            record: row,
            query: row.loginName ? { loginName: row.loginName } : { userCode: row.userCode },
            page: { pageNo: 1, pageSize: 1 },
          }),
      );
      if (!result.ok) {
        setSelectedUser(normalizeUser(row) ?? null);
        void message.warning(result.reason ?? adminText('failedToLoadUserDetails'));
        return;
      }
      const detail =
        activeLeft === 'O'
          ? normalizeUser(unwrapPayload(result.data))
          : (normalizeUsers(result.data)[0] ?? normalizeUser(row));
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
      const requestKey = `${userCode}`;
      if (!force && relationInFlightKeyRef.current === requestKey) return;
      relationInFlightKeyRef.current = requestKey;
      setRelationLoading(true);
      try {
        const [unitResult, roleResult] = await Promise.all([
          readTimedInvokeCache(
            userRelationInvokeCache,
            STRICT_MODE_DETAIL_CACHE_TTL_MS,
            `${userCode}:userUnits`,
            () => invoke('list', { scope: 'userUnits', record: { userCode } }),
          ),
          readTimedInvokeCache(
            userRelationInvokeCache,
            STRICT_MODE_DETAIL_CACHE_TTL_MS,
            `${userCode}:userRoles`,
            () => invoke('list', { scope: 'userRoles', record: { userCode } }),
          ),
        ]);
        if (unitResult.ok) setUserUnits(normalizeUserUnits(unitResult.data));
        else void message.warning(unitResult.reason ?? adminText('failedToLoadUserOrganizations'));
        if (roleResult.ok) setUserRoles(normalizeUserRoles(roleResult.data));
        else void message.warning(roleResult.reason ?? adminText('failedToLoadUserRoles'));
      } finally {
        relationInFlightKeyRef.current = '';
        setRelationLoading(false);
      }
    },
    [activeLeft, invoke, message],
  );

  const selectUser = useCallback(
    async (row: AdminSystemUserRow | AdminSystemUserPendingRow) => {
      if (activeLeft === 'O' && row.userCode && selectedUserCodeRef.current === row.userCode) {
        return;
      }
      await loadUserDetail(row);
      if (activeLeft === 'O' && row.userCode) {
        await loadRelations(row.userCode, true);
      }
    },
    [activeLeft, loadRelations, loadUserDetail],
  );

  useEffect(() => {
    if (activeLeft !== 'O' || editingUserKey || selectedUser || rows.length === 0) {
      return;
    }
    const firstRow = rows[0];
    if (firstRow) {
      void selectUser(firstRow);
    }
  }, [activeLeft, editingUserKey, rows, selectedUser, selectUser]);

  useEffect(() => {
    const previousActiveLeft = activeLeftRef.current;
    activeLeftRef.current = activeLeft;
    if (activeLeft === 'O') {
      if (previousActiveLeft !== 'O' && selectedUser?.userCode && !editingUserKey) {
        void loadRelations(selectedUser.userCode, true);
      }
      return;
    }
    setRelationTab('userUnits');
    setEditingUserKey('');
    setUserDraft(null);
    setUserUnits([]);
    setUserRoles([]);
    setRelationLoading(false);
  }, [activeLeft, editingUserKey, loadRelations, selectedUser?.userCode]);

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
    setUserDraft(createUserDraft());
  }, []);

  const startEditUser = useCallback((row: AdminSystemUserRow) => {
    setEditingUserKey(row.key);
    setUserDraft(cloneUserForEdit(row));
  }, []);

  const cancelUserEdit = useCallback(() => {
    setEditingUserKey('');
    setUserDraft(null);
    if (!selectedUser) {
      void loadList(activeLeft, filters, pagination, true);
    }
  }, [activeLeft, filters, loadList, pagination, selectedUser]);

  const saveUser = useCallback(
    async (baseUser: AdminSystemUserRow | null) => {
      const values = await userForm.validateFields();
      const result = await invoke(isCreatingUser ? 'create' : 'update', {
        record: buildUserPayload(values, isCreatingUser ? null : baseUser),
      });
      if (!result.ok) {
        void message.error(result.reason ?? adminText('failedToSaveTheUser'));
        return;
      }
      if (!isCreatingUser && baseUser?.userCode && userUnits.length <= 1) {
        const currentUnit = userUnits[0];
        if (values.unitCode && values.unitCode !== currentUnit?.unitCode) {
          const unitResult = await invoke(currentUnit ? 'update' : 'create', {
            scope: 'userUnits',
            record: {
              ...(currentUnit?.raw ?? {}),
              ...(currentUnit?.userUnitId ? { userUnitId: currentUnit.userUnitId } : {}),
              userCode: baseUser.userCode,
              unitCode: values.unitCode,
            },
          });
          if (!unitResult.ok) {
            void message.error(
              unitResult.reason ??
                adminText('userInformationSavedButTheDepartmentCouldNotBeSavedTryAgain'),
            );
            return;
          }
        }
      }
      const savedUser =
        normalizeUser(unwrapPayload(result.data)) ??
        (isRecord(result.data) ? normalizeUser(result.data) : undefined);
      const savedUserCode = savedUser?.userCode || baseUser?.userCode || '';
      const savedUserName = savedUser?.userName || values.userName.trim();
      const savedLoginName = savedUser?.loginName || values.loginName.trim();
      const savedUserRow: AdminSystemUserRow | null = savedUserCode
        ? {
            id: savedUserCode,
            key: savedUserCode,
            userCode: savedUserCode,
            loginName: savedLoginName,
            userName: savedUserName,
            phoneNumber: savedUser?.phoneNumber,
            emailId: savedUser?.emailId,
            userType: savedUser?.userType,
            userStatus: savedUser?.userStatus,
            jobNumber: savedUser?.jobNumber,
            userOrder: savedUser?.userOrder,
            userTag: savedUser?.userTag,
            userWord: savedUser?.userWord,
            raw: savedUser?.raw ?? {},
          }
        : null;
      setEditingUserKey('');
      setUserDraft(null);
      void message.success(result.reason ?? adminText('saved'));
      await loadList(activeLeft, filters, pagination, true);
      if (savedUserRow) {
        setSelectedUser(savedUserRow);
        if (activeLeft === 'O') {
          await loadRelations(savedUserRow.userCode, true);
        }
      }
    },
    [
      activeLeft,
      editingUserKey,
      filters,
      invoke,
      loadList,
      message,
      pagination,
      isCreatingUser,
      userUnits,
      loadRelations,
      userForm,
    ],
  );

  const deleteUser = useCallback(
    async (row: AdminSystemUserRow) => {
      const result = await invoke('delete', { record: row });
      if (!result.ok) {
        void message.error(result.reason ?? adminText('deleteFailed'));
        return;
      }
      void message.success(result.reason ?? adminText('deleted'));
      setSelectedUser((current) => (current?.userCode === row.userCode ? null : current));
      await loadList(activeLeft, filters, pagination, true);
    },
    [activeLeft, filters, invoke, loadList, message, pagination],
  );

  const startAudit = useCallback(
    (row: AdminSystemUserPendingRow) => {
      setAuditUser(row);
      setAuditModalOpen(true);
      auditForm.setFieldsValue({
        isAccept: true,
        unitCode: row.unitCode || '',
        userStation: row.userStation || '',
        userRank: row.userRank || '',
        approveRemark: '',
      });
    },
    [auditForm],
  );

  const closeAuditModal = useCallback(() => {
    setAuditModalOpen(false);
    setAuditUser(null);
    setAuditSaving(false);
  }, []);

  const saveAudit = useCallback(async () => {
    if (!auditUser) return;
    try {
      setAuditSaving(true);
      const values = await auditForm.validateFields();
      const action = values.isAccept ? 'acceptUserApply' : 'rejectUserApply';
      const result = await invoke(action, {
        record: {
          ...(auditUser.raw ?? {}),
          userCode: auditUser.userCode,
          userName: auditUser.userName,
          unitCode: values.unitCode || auditUser.unitCode,
          userStation: values.userStation || '',
          userRank: values.userRank || '',
          approveRemark: values.approveRemark || '',
          isAccept: values.isAccept,
        },
      });
      if (!result.ok) {
        void message.error(result.reason ?? adminText('reviewFailed'));
        return;
      }
      void message.success(
        result.reason ?? (values.isAccept ? adminText('accepted') : adminText('rejected2')),
      );
      closeAuditModal();
      await loadList(activeLeft, filters, pagination, true);
    } finally {
      setAuditSaving(false);
    }
  }, [
    activeLeft,
    auditForm,
    auditUser,
    closeAuditModal,
    filters,
    invoke,
    loadList,
    message,
    pagination,
  ]);

  const revokeInvite = useCallback(
    async (row: AdminSystemUserPendingRow) => {
      const result = await invoke('delete', { scope: 'pendingUsers', record: row });
      if (!result.ok) {
        void message.error(result.reason ?? adminText('withdrawalFailed'));
        return;
      }
      void message.success(result.reason ?? adminText('withdrawn'));
      await loadList(activeLeft, filters, pagination, true);
    },
    [activeLeft, filters, invoke, loadList, message, pagination],
  );

  const startCreateUnit = useCallback(() => {
    if (relationLocked) {
      void message.warning(adminText('saveOrCancelTheUserEditBeforeManagingUserOrganizations'));
      return;
    }
    if (!selectedUser?.userCode) return;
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
  }, [message, relationLocked, selectedUser?.userCode]);

  const startEditUnit = useCallback(
    (row: AdminSystemUserUnitRow) => {
      if (relationLocked) {
        void message.warning(adminText('saveOrCancelTheUserEditBeforeManagingUserOrganizations'));
        return;
      }
      setEditingUnitKey(row.key);
      setUnitDraft({
        unitCode: row.unitCode || '',
        userStation: row.userStation || pickString(row.raw, 'userStation'),
        userRank: row.userRank || pickString(row.raw, 'userRank'),
        postRank: row.postRank || pickString(row.raw, 'postRank'),
        relType: row.relType || pickString(row.raw, 'relType'),
        userOrder: row.userOrder,
        rankMemo: row.rankMemo || '',
      });
    },
    [message, relationLocked],
  );

  const saveUnit = useCallback(
    async (row: AdminSystemUserUnitRow) => {
      if (!selectedUser?.userCode) return;
      const values = unitDraft;
      if (!values) return;
      if (!values.unitCode) {
        void message.warning(adminText('selectOrganizationMessage'));
        return;
      }
      const result = await invoke(row.key === NEW_UNIT_KEY ? 'create' : 'update', {
        scope: 'userUnits',
        record: buildUnitPayload(
          selectedUser.userCode,
          values,
          row.key === NEW_UNIT_KEY ? null : row,
        ),
      });
      if (!result.ok) {
        void message.error(result.reason ?? adminText('failedToSaveTheUserOrganization'));
        return;
      }
      void message.success(result.reason ?? adminText('saved'));
      setEditingUnitKey('');
      setUnitDraft(null);
      await loadRelations(selectedUser.userCode, true);
    },
    [invoke, loadRelations, message, selectedUser?.userCode, unitDraft],
  );

  const deleteUnit = useCallback(
    async (row: AdminSystemUserUnitRow) => {
      if (!selectedUser?.userCode) return;
      const result = await invoke('delete', { scope: 'userUnits', record: row });
      if (!result.ok) {
        void message.error(result.reason ?? adminText('deleteFailed'));
        return;
      }
      void message.success(result.reason ?? adminText('deleted'));
      await loadRelations(selectedUser.userCode, true);
    },
    [invoke, loadRelations, message, selectedUser?.userCode],
  );

  const startCreateRole = useCallback(() => {
    if (relationLocked) {
      void message.warning(adminText('saveOrCancelTheUserEditBeforeManagingUserRoles'));
      return;
    }
    if (!selectedUser?.userCode) return;
    setEditingRoleKey(NEW_ROLE_KEY);
    setRoleDraft({
      roleCode: '',
      obtainDate: '',
      secedeDate: '',
      changeDesc: '',
    });
  }, [message, relationLocked, selectedUser?.userCode]);

  const startEditRole = useCallback(
    (row: AdminSystemUserRoleRow) => {
      if (relationLocked) {
        void message.warning(adminText('saveOrCancelTheUserEditBeforeManagingUserRoles'));
        return;
      }
      setEditingRoleKey(row.key);
      setRoleDraft({
        roleCode: row.roleCode,
        obtainDate: row.obtainDate || '',
        secedeDate: row.secedeDate || '',
        changeDesc: row.changeDesc || '',
      });
    },
    [message, relationLocked],
  );

  const saveRole = useCallback(
    async (row: AdminSystemUserRoleRow) => {
      if (!selectedUser?.userCode) return;
      const values = roleDraft;
      if (!values) return;
      if (!values.roleCode) {
        void message.warning(adminText('selectARole'));
        return;
      }
      const result = await invoke(row.key === NEW_ROLE_KEY ? 'create' : 'update', {
        scope: 'userRoles',
        record: buildRolePayload(
          selectedUser.userCode,
          values,
          row.key === NEW_ROLE_KEY ? null : row,
        ),
      });
      if (!result.ok) {
        void message.error(result.reason ?? adminText('failedToSaveTheUserRole'));
        return;
      }
      void message.success(result.reason ?? adminText('saved'));
      setEditingRoleKey('');
      setRoleDraft(null);
      await loadRelations(selectedUser.userCode, true);
    },
    [invoke, loadRelations, message, roleDraft, selectedUser?.userCode],
  );

  const deleteRole = useCallback(
    async (row: AdminSystemUserRoleRow) => {
      if (!selectedUser?.userCode) return;
      const result = await invoke('delete', {
        scope: 'userRoles',
        record: { ...row, userCode: selectedUser.userCode },
      });
      if (!result.ok) {
        void message.error(result.reason ?? adminText('deleteFailed'));
        return;
      }
      void message.success(result.reason ?? adminText('deleted'));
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
        void message.error(result.reason ?? adminText('failedToResetThePassword'));
        return;
      }
      void message.success(adminText('passwordResetMessage', { password: values.newPassword }));
      setPasswordModalOpen(false);
      setPasswordUser(null);
    } finally {
      setPasswordSaving(false);
    }
  }, [invoke, message, passwordForm, passwordUser?.userCode]);

  const userColumns = useMemo<TableColumnsType<AdminSystemUserRow>>(
    () => [
      {
        title: '',
        key: 'avatar',
        width: 40,
        className: 'admin-table__avatar-cell',
        render: (_: unknown, row: AdminSystemUserRow) => {
          const avatarImage = row.avatarImage?.trim();
          if (avatarImage) {
            const previewUrl = `${resolveLocodeApiPrefix()}/file/download/preview/${encodeURIComponent(avatarImage)}`;
            return <img src={previewUrl} alt="" className="w-6 h-6 rounded-full" />;
          }
          return (
            <div className="w-6 h-6 rounded-full bg-[#4b9efa] text-white text-[11px] font-semibold flex items-center justify-center">
              {(row.userName || '?').trim().charAt(0).toUpperCase()}
            </div>
          );
        },
      },
      {
        title: adminText('userName'),
        dataIndex: 'userName',
        ellipsis: true,
        render: (value) => value || '-',
      },
      {
        title: adminText('loginName'),
        dataIndex: 'loginName',
        ellipsis: true,
        render: (value) => value || '-',
      },
      {
        title: adminText('phone'),
        dataIndex: 'phoneNumber',
        ellipsis: true,
        render: (value) => value || '-',
      },
      {
        title: adminText('email'),
        dataIndex: 'emailId',
        ellipsis: true,
        render: (value) => value || '-',
      },
      {
        title: adminText('status'),
        dataIndex: 'userStatus',
        ellipsis: true,
        render: (value) => {
          const status = formatUserStatus(String(value || ''));
          return <Tag color={status.color}>{status.text}</Tag>;
        },
      },
      ...(isReadOnly
        ? []
        : [
            {
              title: adminText('operations'),
              key: 'operation',
              width: 70,
              className: 'admin-table__actions-cell',
              render: (_: unknown, row: AdminSystemUserRow) => (
                <span className="admin-table__actions">
                  <Tooltip title={adminText('resetPassword')}>
                    <Button
                      size="small"
                      className="admin-icon-button"
                      icon={<KeyRound size={14} />}
                      disabled={Boolean(editingUserKey)}
                      onClick={() => openPasswordModal(row)}
                    />
                  </Tooltip>
                  <Tooltip title={adminText('deleteUser')}>
                    <Popconfirm
                      title={adminText('deleteUserConfirm', {
                        name: row.userName || row.loginName || row.userCode || '',
                      })}
                      onConfirm={() => void deleteUser(row)}
                    >
                      <Button
                        size="small"
                        danger
                        className="admin-icon-button admin-icon-button--danger"
                        icon={<Trash2 size={14} />}
                        disabled={Boolean(editingUserKey)}
                      />
                    </Popconfirm>
                  </Tooltip>
                </span>
              ),
            },
          ]),
    ],
    [locale, deleteUser, editingUserKey, isReadOnly, openPasswordModal, startEditUser],
  );

  const pendingColumns = useMemo<TableColumnsType<AdminSystemUserPendingRow>>(
    () => [
      {
        title: adminText('userId'),
        dataIndex: 'userCode',
        ellipsis: true,
        render: (value) => value || '-',
      },
      {
        title: adminText('userName'),
        dataIndex: 'userName',
        ellipsis: true,
        render: (value) => value || '-',
      },
      {
        title: adminText('loginName'),
        dataIndex: 'loginName',
        ellipsis: true,
        render: (value) => value || '-',
      },
      {
        title: adminText('department'),
        dataIndex: 'unitName',
        ellipsis: true,
        render: (value) => value || '-',
      },
      ...(isReadOnly
        ? []
        : [
            {
              title: adminText('operations'),
              key: 'operation',
              fixed: 'right' as const,
              width: 70,
              className: 'admin-table__actions-cell',
              render: (_: unknown, row: AdminSystemUserPendingRow) => {
                if (activeLeft === 'U') {
                  return (
                    <Tooltip
                      title={
                        row.applyRemark
                          ? adminText('applicationReasonWithDetails', { reason: row.applyRemark })
                          : adminText('reviewMembershipRequest')
                      }
                    >
                      <Button
                        size="small"
                        className="admin-icon-button"
                        icon={<UserCheck size={14} />}
                        onClick={() => startAudit(row)}
                      />
                    </Tooltip>
                  );
                }
                return row.applyState === 'R' ? (
                  <Tag color="red">{adminText('rejected2')}</Tag>
                ) : (
                  <Tooltip title={adminText('withdrawInvitation')}>
                    <Popconfirm
                      title={adminText('withdrawJoinInvitationConfirm', {
                        name: row.userName || row.userCode,
                      })}
                      onConfirm={() => void revokeInvite(row)}
                    >
                      <Button
                        size="small"
                        className="admin-icon-button admin-icon-button--danger"
                        icon={<Undo2 size={14} />}
                      />
                    </Popconfirm>
                  </Tooltip>
                );
              },
            },
          ]),
    ],
    [locale, activeLeft, isReadOnly, pluginContext, revokeInvite, startAudit],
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
  }, [locale, editingUnitKey, userUnits]);

  const unitDragDisabled = useMemo(
    () => Boolean(editingUnitKey) || Boolean(unitSearch.trim()) || userUnits.length < 2,
    [locale, editingUnitKey, unitSearch, userUnits.length],
  );

  const filteredUnitRows = useMemo(() => {
    const keyword = unitSearch.trim().toLocaleLowerCase();
    return unitRows.filter(
      (row) =>
        row.key === editingUnitKey ||
        !keyword ||
        (row.unitName ?? '').toLocaleLowerCase().includes(keyword),
    );
  }, [unitRows, unitSearch, editingUnitKey]);

  const unitDragSensors = useSensors(
    useSensor(PointerSensor, {
      activationConstraint: { distance: 6 },
    }),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
    }),
  );

  const persistUnitOrder = useCallback(
    async (orderedRows: AdminSystemUserUnitRow[]) => {
      if (!selectedUser) return false;
      try {
        for (const [index, row] of orderedRows.entries()) {
          const response = await invoke('update', {
            scope: 'userUnits',
            record: buildUnitPayload(
              selectedUser.userCode,
              {
                unitCode: row.unitCode || '',
                userStation: row.userStation,
                userRank: row.userRank,
                postRank: row.postRank,
                relType: row.relType,
                userOrder: index + 1,
                rankMemo: row.rankMemo || '',
              },
              row,
            ),
          });
          if (!response.ok) {
            void message.warning(
              response.reason ?? adminText('failedToSaveTheUserOrganizationOrder'),
            );
            return false;
          }
        }
        setUserUnits(
          orderedRows.map((row, index) => ({
            ...row,
            userOrder: index + 1,
            raw: {
              ...(row.raw ?? {}),
              userOrder: index + 1,
            },
          })),
        );
        return true;
      } catch (error) {
        void message.error(
          error instanceof Error
            ? error.message
            : adminText('failedToSaveTheUserOrganizationOrder'),
        );
        return false;
      }
    },
    [invoke, message, selectedUser],
  );

  const handleUnitDragEnd = useCallback(
    (event: DragEndEvent) => {
      if (unitDragDisabled) return;
      const { active, over } = event;
      if (!over || active.id === over.id) return;
      const oldIndex = unitRows.findIndex((row) => row.key === String(active.id));
      const newIndex = unitRows.findIndex((row) => row.key === String(over.id));
      if (oldIndex < 0 || newIndex < 0 || oldIndex === newIndex) return;
      const reorderedRows = arrayMove(unitRows, oldIndex, newIndex);
      void persistUnitOrder(reorderedRows);
    },
    [persistUnitOrder, unitDragDisabled, unitRows],
  );

  const unitSortableIds = useMemo(() => unitRows.map((row) => row.key), [locale, unitRows]);

  const unitTableComponents = useMemo(() => {
    if (unitDragDisabled) {
      return undefined;
    }
    return {
      body: {
        wrapper: ({ children, ...props }: HTMLAttributes<HTMLTableSectionElement>) => (
          <SortableContext items={unitSortableIds} strategy={verticalListSortingStrategy}>
            <tbody {...props}>{children}</tbody>
          </SortableContext>
        ),
        row: SortableTableRow,
      },
    };
  }, [locale, unitDragDisabled, unitSortableIds]);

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
  }, [locale, editingRoleKey, userRoles]);

  const unitColumns = useMemo<TableColumnsType<AdminSystemUserUnitRow>>(
    () => [
      {
        title: '',
        key: 'sort',
        width: 42,
        className: 'admin-table__drag-cell',
        render: () => null,
      },
      {
        title: adminText('organization'),
        dataIndex: 'unitName',
        ellipsis: true,
        render: (value, row) =>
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
            value || row.unitCode || '-'
          ),
      },
      {
        title: adminText('station'),
        dataIndex: 'userStationText',
        ellipsis: true,
        render: (value, row) =>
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
            value || row.userStation || '-'
          ),
      },
      {
        title: adminText('jobTitle'),
        dataIndex: 'userRankText',
        ellipsis: true,
        render: (value, row) =>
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
            value || row.userRank || '-'
          ),
      },
      {
        title: adminText('rank'),
        dataIndex: 'userPostText',
        ellipsis: true,
        render: (value, row) =>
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
            value || row.postRank || '-'
          ),
      },
      {
        title: adminText('relation'),
        dataIndex: 'relTypeText',
        ellipsis: true,
        render: (value, row) =>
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
            value || row.relType || '-'
          ),
      },
      {
        title: adminText('description'),
        dataIndex: 'rankMemo',
        ellipsis: true,
        render: (value, row) =>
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
      ...(isReadOnly
        ? []
        : [
            {
              title: adminText('operations'),
              key: 'operation',
              width: 80,
              className: 'admin-table__actions-cell',
              render: (_: unknown, row: AdminSystemUserUnitRow) =>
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
                        onClick={() => {
                          setEditingUnitKey('');
                          setUnitDraft(null);
                        }}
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
                          name: row.unitName || row.unitCode,
                        })}
                        onConfirm={() => void deleteUnit(row)}
                      >
                        <Button
                          size="small"
                          danger
                          className="admin-icon-button admin-icon-button--danger"
                          icon={<Trash2 size={14} />}
                          disabled={Boolean(editingUnitKey) || userUnits.length <= 1}
                        />
                      </Popconfirm>
                    </Tooltip>
                  </span>
                ),
            },
          ]),
    ],
    [
      locale,
      deleteUnit,
      editingUnitKey,
      isReadOnly,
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
        title: adminText('role'),
        dataIndex: 'roleName',
        ellipsis: true,
        render: (value, row) =>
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
        ellipsis: true,
        render: (value) => value || '-',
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
        ellipsis: true,
        render: (value, row) =>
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
      ...(isReadOnly
        ? []
        : [
            {
              title: adminText('operations'),
              key: 'operation',
              width: 70,
              className: 'admin-table__actions-cell',
              render: (_: unknown, row: AdminSystemUserRoleRow) =>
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
                        onClick={() => {
                          setEditingRoleKey('');
                          setRoleDraft(null);
                        }}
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
                          name: row.roleName || row.roleCode,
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
          ]),
    ],
    [locale, deleteRole, editingRoleKey, isReadOnly, pluginContext, saveRole, startEditRole],
  );

  useEffect(() => {
    const nextPagination = { current: 1, pageSize: DEFAULT_PAGE_SIZE };
    setPagination(nextPagination);
    setSelectedUser(null);
    setUserDraft(null);
    setUserUnits([]);
    setUserRoles([]);
    setEditingUserKey('');
    setPasswordModalOpen(false);
    setPasswordUser(null);
    closeAuditModal();
    void loadList(activeLeft, filters, nextPagination, true, true);
  }, [activeLeft, closeAuditModal, filters, loadList, pageModule.hostNamespace, pageModule.viewId]);

  useEffect(() => {
    if (!activeUser) {
      return;
    }
    if (userDraft?.isNew) {
      userForm.setFieldsValue({
        loginName: '',
        userName: '',
        unitCode: '',
        userStation: '',
        userRank: '',
        postRank: '',
        relType: '',
        phoneNumber: '',
        emailId: '',
        jobNumber: '',
        userOrder: undefined,
        userTag: '',
        userStatus: true,
      });
      return;
    }
    if (userDraft || selectedUser) {
      userForm.setFieldsValue({
        ...buildUserValues(userDraft ?? selectedUser),
        unitCode: userUnits.length === 1 ? (userUnits[0]?.unitCode ?? '') : '',
      });
      return;
    }
    userForm.resetFields();
  }, [activeUser, selectedUser, userDraft, userForm, userUnits]);

  const relationExtra =
    showUserRelations && !isReadOnly ? (
      <div className="admin-menu-tools">
        {relationTab === 'userUnits' ? (
          <Tooltip title={adminText('addUserOrganization')}>
            <Button
              size="small"
              className="admin-icon-button"
              icon={<Plus size={14} />}
              disabled={relationLocked || Boolean(editingUnitKey)}
              onClick={startCreateUnit}
            />
          </Tooltip>
        ) : (
          <Tooltip title={adminText('addUserRole')}>
            <Button
              size="small"
              className="admin-icon-button"
              icon={<Plus size={14} />}
              disabled={relationLocked || Boolean(editingRoleKey)}
              onClick={startCreateRole}
            />
          </Tooltip>
        )}
      </div>
    ) : null;
  const relationTabItems = useMemo(
    () => [
      {
        key: 'userUnits',
        label: adminText('userOrganizations'),
        children: relationLocked ? (
          <div className="admin-empty">
            {adminText('saveOrCancelTheUserEditBeforeManagingUserOrganizations')}
          </div>
        ) : (
          <>
            <div className="admin-params-list">
              <Input
                allowClear
                size="small"
                prefix={<Search size={14} />}
                placeholder={adminText('searchOrganizationName')}
                aria-label={adminText('searchOrganizationName')}
                value={unitSearchDraft}
                disabled={Boolean(editingUnitKey)}
                onChange={(event) => setUnitSearchDraft(getAdminInputEventValue(event))}
                onPressEnter={() => setUnitSearch(unitSearchDraft)}
              />
              <div className="admin-params__actions">
                <Button
                  size="small"
                  className="admin-icon-button"
                  icon={<Search size={14} />}
                  disabled={Boolean(editingUnitKey)}
                  onClick={() => setUnitSearch(unitSearchDraft)}
                >
                  {adminText('search')}
                </Button>
                <Button
                  size="small"
                  className="admin-icon-button"
                  icon={<RotateCcw size={14} />}
                  disabled={Boolean(editingUnitKey)}
                  onClick={() => {
                    setUnitSearchDraft('');
                    setUnitSearch('');
                  }}
                >
                  {adminText('reset')}
                </Button>
              </div>
            </div>
            <DndContext
              sensors={unitDragSensors}
              collisionDetection={closestCenter}
              onDragEnd={handleUnitDragEnd}
            >
              <Table<AdminSystemUserUnitRow>
                className="admin-table--compact"
                size="small"
                rowKey="key"
                columns={unitColumns}
                dataSource={filteredUnitRows}
                loading={relationLoading}
                pagination={false}
                tableLayout="fixed"
                scroll={{ y: '100%' }}
                {...(unitTableComponents ? { components: unitTableComponents } : {})}
                locale={{ emptyText: adminText('thisUserHasNoOrganizationRelations') }}
              />
            </DndContext>
          </>
        ),
      },
      {
        key: 'userRoles',
        label: adminText('userRoles'),
        children: relationLocked ? (
          <div className="admin-empty">
            {adminText('saveOrCancelTheUserEditBeforeManagingUserRoles')}
          </div>
        ) : (
          <Table<AdminSystemUserRoleRow>
            className="admin-table--compact"
            size="small"
            rowKey="key"
            columns={roleColumns}
            dataSource={roleRows}
            loading={relationLoading}
            pagination={false}
            tableLayout="fixed"
            scroll={{ y: '100%' }}
            locale={{ emptyText: adminText('thisUserHasNoRoleRelations') }}
          />
        ),
      },
    ],
    [
      locale,
      handleUnitDragEnd,
      relationLoading,
      relationLocked,
      roleColumns,
      roleRows,
      unitColumns,
      unitDragSensors,
      unitRows,
      filteredUnitRows,
      unitSearch,
      unitSearchDraft,
      editingUnitKey,
      unitTableComponents,
    ],
  );

  return (
    <section className="admin-page admin-management-page">
      <ResizableSplitPane>
        <div className="admin-catalog-list">
          <div className="admin-section-title">
            <span>{adminText('systemUser')}</span>
            {isReadOnly ? null : (
              <div className="admin-menu-tools">
                <Tooltip title={adminText('addUser')}>
                  <Button
                    size="small"
                    className="admin-icon-button"
                    icon={<Plus size={14} />}
                    disabled={activeLeft !== 'O' || Boolean(editingUserKey)}
                    onClick={startCreateUser}
                  />
                </Tooltip>
              </div>
            )}
          </div>
          {isReadOnly ? null : (
            <Tabs
              activeKey={activeLeft}
              items={[
                { key: 'O', label: adminText('joinedUsers') },
                { key: 'U', label: adminText('pendingReview') },
                { key: 'T', label: adminText('tenantInvitations') },
              ]}
              onChange={(key) => setActiveLeft(key as AdminSystemUserLeftTab)}
            />
          )}
          <div className="admin-params-list">
            <Input
              allowClear
              size="small"
              placeholder={adminText('searchUserName')}
              value={filtersDraft.userName}
              onChange={(event) =>
                setFiltersDraft((previous) => ({
                  ...previous,
                  userName: getAdminInputEventValue(event),
                }))
              }
              onPressEnter={applyFilters}
            />
            <Input
              allowClear
              size="small"
              placeholder={adminText('searchLoginName')}
              value={filtersDraft.loginName}
              onChange={(event) =>
                setFiltersDraft((previous) => ({
                  ...previous,
                  loginName: getAdminInputEventValue(event),
                }))
              }
              onPressEnter={applyFilters}
            />
            <Input
              allowClear
              size="small"
              placeholder={adminText('searchPhone')}
              value={filtersDraft.phoneNumber}
              onChange={(event) =>
                setFiltersDraft((previous) => ({
                  ...previous,
                  phoneNumber: getAdminInputEventValue(event),
                }))
              }
              onPressEnter={applyFilters}
            />
            <AdminUnitsBlock
              pluginContext={pluginContext}
              pageModule={pageModule}
              size="small"
              placeholder={adminText('searchByDepartment')}
              value={filtersDraft.unitCode}
              onChange={(value) =>
                setFiltersDraft((previous) => ({ ...previous, unitCode: String(value ?? '') }))
              }
            />
            <AdminDictsBlock
              pluginContext={pluginContext}
              catalogCode="ST"
              size="small"
              placeholder={adminText('searchByPosition')}
              value={filtersDraft.userStation}
              onChange={(value) =>
                setFiltersDraft((previous) => ({ ...previous, userStation: value }))
              }
            />
            <AdminDictsBlock
              pluginContext={pluginContext}
              catalogCode="RT"
              size="small"
              placeholder={adminText('searchByJobTitle')}
              value={filtersDraft.userRank}
              onChange={(value) =>
                setFiltersDraft((previous) => ({ ...previous, userRank: value }))
              }
            />
            <Checkbox
              checked={filtersDraft.subUnit}
              disabled={!filtersDraft.unitCode}
              onChange={(event) =>
                setFiltersDraft((previous) => ({ ...previous, subUnit: event.target.checked }))
              }
            >
              {adminText('includeChildDepartments')}
            </Checkbox>
            <div className="admin-params__actions">
              <Tooltip title={adminText('search')}>
                <Button
                  size="small"
                  type="primary"
                  className="admin-icon-button"
                  icon={<Search size={14} />}
                  onClick={applyFilters}
                >
                  {adminText('search')}
                </Button>
              </Tooltip>
              <Tooltip title={adminText('reset')}>
                <Button
                  size="small"
                  className="admin-icon-button"
                  icon={<RotateCcw size={14} />}
                  onClick={resetFilters}
                >
                  {adminText('reset')}
                </Button>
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
                <Table<AdminSystemUserRow>
                  className="admin-table--compact"
                  size="small"
                  rowKey="key"
                  columns={userColumns}
                  dataSource={rows}
                  loading={listLoading}
                  pagination={paginationConfig}
                  tableLayout="fixed"
                  scroll={{ y: '100%' }}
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
                  locale={{
                    emptyText: listLoading ? adminText('loading') : adminText('noUserData'),
                  }}
                />
              ) : (
                <Table<AdminSystemUserPendingRow>
                  className="admin-table--compact"
                  size="small"
                  rowKey="key"
                  columns={pendingColumns}
                  dataSource={pendingRows}
                  loading={listLoading}
                  pagination={paginationConfig}
                  tableLayout="fixed"
                  scroll={{ y: '100%' }}
                  onRow={(record) => ({
                    onClick: () => {
                      void selectUser(record);
                    },
                  })}
                  locale={{
                    emptyText: listLoading ? adminText('loading') : adminText('noPendingUsers'),
                  }}
                />
              )
            }
          </AdminPaginatedBlock>
        </div>

        <section className="admin-detail-panel">
          <div className="admin-detail-summary">
            {activeUser ? (
              <div className="admin-detail-summary__line">
                <span className="admin-detail-summary__title">
                  {isCreatingUser
                    ? adminText('newUser')
                    : activeUser?.userName ||
                      activeUser?.loginName ||
                      activeUser?.userCode ||
                      adminText('unnamedUser')}
                </span>
              </div>
            ) : (
              <span className="admin-detail-summary__empty">
                {adminText('selectAUserOnTheLeft')}
              </span>
            )}
            <div className="admin-detail-summary__tools">
              {isReadOnly ? null : isUserEditing ? (
                <>
                  <Tooltip title={adminText('saveUser')}>
                    <Button
                      size="small"
                      className="admin-icon-button"
                      icon={<Check size={14} />}
                      onClick={() => void saveUser(selectedUser)}
                    />
                  </Tooltip>
                  <Tooltip title={adminText('cancelEditing')}>
                    <Button
                      size="small"
                      className="admin-icon-button admin-icon-button--danger"
                      icon={<X size={14} />}
                      onClick={cancelUserEdit}
                    />
                  </Tooltip>
                </>
              ) : selectedUser && activeLeft === 'O' ? (
                <Tooltip title={adminText('editUser')}>
                  <Button
                    size="small"
                    className="admin-icon-button"
                    icon={<Pencil size={14} />}
                    onClick={() => startEditUser(selectedUser)}
                  />
                </Tooltip>
              ) : null}
            </div>
          </div>

          {activeUser ? (
            <div className="admin-detail-content">
              <Form
                form={userForm}
                layout="vertical"
                className={`admin-form--compact${isUserEditing ? '' : ' admin-form--readonly'}`}
              >
                <div className="admin-form__grid">
                  <div className="admin-form__grid__cols__4">
                    <Form.Item label={adminText('userId')}>
                      <Input
                        size="small"
                        className="admin-form__control admin-form__control--input admin-form__control--readonly"
                        value={activeUser?.userCode || adminText('createdBySystem')}
                        readOnly
                      />
                    </Form.Item>
                    <Form.Item label={adminText('type')}>
                      <Input
                        size="small"
                        className="admin-form__control admin-form__control--input admin-form__control--readonly"
                        value={selectedType.text}
                        readOnly
                      />
                    </Form.Item>
                    <Form.Item
                      name="loginName"
                      label={adminText('loginName')}
                      rules={[{ required: true, message: adminText('enterALoginName') }]}
                    >
                      {isUserEditing ? (
                        <Input
                          size="small"
                          className="admin-form__control admin-form__control--input"
                          placeholder={adminText('enterALoginName')}
                        />
                      ) : (
                        <Input
                          size="small"
                          className="admin-form__control admin-form__control--input admin-form__control--readonly"
                          value={activeUser?.loginName || '-'}
                          readOnly
                        />
                      )}
                    </Form.Item>
                    <Form.Item name="jobNumber" label={adminText('employeeNumber')}>
                      {isUserEditing ? (
                        <Input
                          size="small"
                          className="admin-form__control admin-form__control--input"
                          placeholder={adminText('enterAnEmployeeNumber')}
                        />
                      ) : (
                        <Input
                          size="small"
                          className="admin-form__control admin-form__control--input admin-form__control--readonly"
                          value={activeUser?.jobNumber || '-'}
                          readOnly
                        />
                      )}
                    </Form.Item>
                    <Form.Item
                      name="userName"
                      label={adminText('userName')}
                      rules={[{ required: true, message: adminText('enterYourName') }]}
                    >
                      {isUserEditing ? (
                        <Input
                          size="small"
                          className="admin-form__control admin-form__control--input"
                          placeholder={adminText('enterYourName')}
                        />
                      ) : (
                        <Input
                          size="small"
                          className="admin-form__control admin-form__control--input admin-form__control--readonly"
                          value={activeUser?.userName || '-'}
                          readOnly
                        />
                      )}
                    </Form.Item>
                    {isUserEditing && (isCreatingUser || userUnits.length <= 1) ? (
                      <Form.Item
                        name="unitCode"
                        label={adminText('department')}
                        rules={[{ required: true, message: adminText('selectADepartment2') }]}
                      >
                        <AdminUnitsBlock
                          pluginContext={pluginContext}
                          pageModule={pageModule}
                          size="small"
                          className="admin-form__control admin-form__control--select"
                          placeholder={adminText('selectADepartment2')}
                        />
                      </Form.Item>
                    ) : (
                      <Form.Item label={adminText('department')}>
                        <Input
                          size="small"
                          className="admin-form__control admin-form__control--input admin-form__control--readonly"
                          value={
                            userUnits.map((unit) => unit.unitName || unit.unitCode).join('、') ||
                            '-'
                          }
                          title={
                            userUnits.length > 1
                              ? adminText('manageDepartmentsInTheUserOrganizationsSectionBelow')
                              : undefined
                          }
                          readOnly
                        />
                      </Form.Item>
                    )}
                    <Form.Item name="phoneNumber" label={adminText('phone')}>
                      {isUserEditing ? (
                        <Input
                          size="small"
                          className="admin-form__control admin-form__control--input"
                          placeholder={adminText('enterPhone')}
                        />
                      ) : (
                        <Input
                          size="small"
                          className="admin-form__control admin-form__control--input admin-form__control--readonly"
                          value={activeUser?.phoneNumber || '-'}
                          readOnly
                        />
                      )}
                    </Form.Item>
                    <Form.Item name="emailId" label={adminText('email')}>
                      {isUserEditing ? (
                        <Input
                          size="small"
                          className="admin-form__control admin-form__control--input"
                          placeholder={adminText('enterAnEmailAddress')}
                        />
                      ) : (
                        <Input
                          size="small"
                          className="admin-form__control admin-form__control--input admin-form__control--readonly"
                          value={activeUser?.emailId || '-'}
                          readOnly
                        />
                      )}
                    </Form.Item>
                    {isUserEditing ? (
                      <Form.Item name="userStation" label={adminText('station')}>
                        <AdminDictsBlock
                          pluginContext={pluginContext}
                          catalogCode="ST"
                          size="small"
                          className="admin-form__control admin-form__control--select"
                          placeholder={adminText('selectAPosition2')}
                        />
                      </Form.Item>
                    ) : (
                      <Form.Item label={adminText('station')}>
                        <Input
                          size="small"
                          className="admin-form__control admin-form__control--input admin-form__control--readonly"
                          value={pickString(activeUser?.raw, 'userStationText') || '-'}
                          readOnly
                        />
                      </Form.Item>
                    )}
                    {isUserEditing ? (
                      <Form.Item name="userRank" label={adminText('jobTitle')}>
                        <AdminDictsBlock
                          pluginContext={pluginContext}
                          catalogCode="RT"
                          size="small"
                          className="admin-form__control admin-form__control--select"
                          placeholder={adminText('selectAJobTitle2')}
                        />
                      </Form.Item>
                    ) : (
                      <Form.Item label={adminText('jobTitle')}>
                        <Input
                          size="small"
                          className="admin-form__control admin-form__control--input admin-form__control--readonly"
                          value={pickString(activeUser?.raw, 'userRankText') || '-'}
                          readOnly
                        />
                      </Form.Item>
                    )}
                    {isUserEditing ? (
                      <Form.Item name="postRank" label={adminText('rank')}>
                        <AdminDictsBlock
                          pluginContext={pluginContext}
                          catalogCode="PR"
                          size="small"
                          className="admin-form__control admin-form__control--select"
                          placeholder={adminText('selectARank')}
                        />
                      </Form.Item>
                    ) : (
                      <Form.Item label={adminText('rank')}>
                        <Input
                          size="small"
                          className="admin-form__control admin-form__control--input admin-form__control--readonly"
                          value={pickString(activeUser?.raw, 'postRankText') || '-'}
                          readOnly
                        />
                      </Form.Item>
                    )}
                    {isUserEditing ? (
                      <Form.Item name="relType" label={adminText('relation')}>
                        <AdminDictsBlock
                          pluginContext={pluginContext}
                          catalogCode="RL"
                          size="small"
                          className="admin-form__control admin-form__control--select"
                          placeholder={adminText('selectARelation')}
                        />
                      </Form.Item>
                    ) : (
                      <Form.Item label={adminText('relation')}>
                        <Input
                          size="small"
                          className="admin-form__control admin-form__control--input admin-form__control--readonly"
                          value={pickString(activeUser?.raw, 'relTypeText') || '-'}
                          readOnly
                        />
                      </Form.Item>
                    )}
                    <Form.Item name="userOrder" label={adminText('order')}>
                      {isUserEditing ? (
                        <InputNumber
                          size="small"
                          className="admin-form__control admin-form__control--number"
                          min={0}
                          placeholder={adminText('enterTheOrder')}
                        />
                      ) : (
                        <Input
                          size="small"
                          className="admin-form__control admin-form__control--input admin-form__control--readonly"
                          value={activeUser?.userOrder ?? '-'}
                          readOnly
                        />
                      )}
                    </Form.Item>
                    <Form.Item name="userTag" label={adminText('tags')}>
                      {isUserEditing ? (
                        <Input
                          size="small"
                          className="admin-form__control admin-form__control--input"
                          placeholder={adminText('enterTags')}
                        />
                      ) : (
                        <Input
                          size="small"
                          className="admin-form__control admin-form__control--input admin-form__control--readonly"
                          value={activeUser?.userTag || '-'}
                          readOnly
                        />
                      )}
                    </Form.Item>
                    {activeUser?.userWord ? (
                      <Form.Item label={adminText('ldapIdentifier')}>
                        <Input
                          size="small"
                          className="admin-form__control admin-form__control--input admin-form__control--readonly"
                          value={activeUser.userWord}
                          readOnly
                        />
                      </Form.Item>
                    ) : null}
                    {isUserEditing ? (
                      <Form.Item
                        name="userStatus"
                        label={adminText('status')}
                        valuePropName="checked"
                      >
                        <Switch size="small" />
                      </Form.Item>
                    ) : (
                      <Form.Item label={adminText('status')}>
                        <Tag color={selectedStatus.color}>{selectedStatus.text}</Tag>
                      </Form.Item>
                    )}
                  </div>
                </div>
              </Form>

              {showUserRelations ? (
                <Tabs
                  activeKey={relationTab}
                  onChange={setRelationTab}
                  tabBarExtraContent={relationExtra}
                  items={relationTabItems}
                />
              ) : null}
            </div>
          ) : (
            <Empty className="admin-empty" />
          )}
        </section>
      </ResizableSplitPane>

      <Modal
        title={adminText('resetPassword')}
        open={passwordModalOpen}
        centered
        destroyOnHidden
        width={350}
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
          labelCol={{ span: 6 }}
          className="admin-modal-form"
        >
          <Form.Item label={adminText('user')}>
            <Input
              value={
                passwordUser
                  ? `${passwordUser.userName || passwordUser.loginName || passwordUser.userCode || '-'}${
                      passwordUser.loginName ? `（${passwordUser.loginName}）` : ''
                    }`
                  : '-'
              }
              readOnly
            />
          </Form.Item>
          <Form.Item
            name="newPassword"
            label={adminText('newPassword')}
            rules={[{ required: true, message: adminText('enterANewPassword') }]}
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

      <Modal
        title={adminText('reviewUser')}
        open={auditModalOpen}
        centered
        destroyOnHidden
        mask={{ closable: false }}
        confirmLoading={auditSaving}
        okText={adminText('submit')}
        onOk={() => void saveAudit()}
        onCancel={closeAuditModal}
      >
        <Form<AdminSystemUserApplyFormValues>
          form={auditForm}
          labelCol={{ span: 3 }}
          className="admin-modal-form"
        >
          <Form.Item label={adminText('userName')}>
            <Input
              value={auditUser?.userName || auditUser?.loginName || auditUser?.userCode || '-'}
              readOnly
            />
          </Form.Item>
          <Form.Item
            name="isAccept"
            label={adminText('response')}
            rules={[{ required: true, message: adminText('selectAResponse') }]}
          >
            <Radio.Group
              options={[
                { label: adminText('accept'), value: true },
                { label: adminText('reject'), value: false },
              ]}
            />
          </Form.Item>
          <Form.Item noStyle shouldUpdate={(prev, next) => prev.isAccept !== next.isAccept}>
            {({ getFieldValue }) =>
              getFieldValue('isAccept') ? (
                <>
                  <Form.Item
                    name="unitCode"
                    label={adminText('department')}
                    rules={[{ required: true, message: adminText('selectADepartment2') }]}
                  >
                    <AdminUnitsBlock pluginContext={pluginContext} pageModule={pageModule} />
                  </Form.Item>
                  <Form.Item
                    name="userStation"
                    label={adminText('station')}
                    rules={[{ required: true, message: adminText('selectAPosition2') }]}
                  >
                    <AdminDictsBlock pluginContext={pluginContext} catalogCode="ST" />
                  </Form.Item>
                  <Form.Item
                    name="userRank"
                    label={adminText('jobTitle')}
                    rules={[{ required: true, message: adminText('selectAJobTitle2') }]}
                  >
                    <AdminDictsBlock pluginContext={pluginContext} catalogCode="RT" />
                  </Form.Item>
                </>
              ) : (
                <Form.Item
                  name="approveRemark"
                  label={adminText('reason')}
                  rules={[{ required: true, message: adminText('enterAReason') }]}
                >
                  <Input.TextArea rows={3} placeholder={adminText('enterAReason')} />
                </Form.Item>
              )
            }
          </Form.Item>
        </Form>
      </Modal>
    </section>
  );
}
