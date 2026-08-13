import {
  App,
  Avatar,
  Button,
  Descriptions,
  Form,
  Input,
  InputNumber,
  Modal,
  Popconfirm,
  Select,
  Table,
  Tag,
  Spin,
  Tooltip,
  type TableColumnsType,
} from 'antd';
import {
  AlertTriangle,
  Building2,
  Check,
  Pencil,
  Plus,
  RefreshCw,
  ShieldCheck,
  Trash2,
  X,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { invokeAdminHostAction } from '../admin-host';
import { getAdminInputEventValue } from '../admin-utils';
import type {
  AdminCurrentTenantRow,
  AdminListPaginationState,
  AdminCurrentTenantViewProps,
  AdminTenantAdminFormValues,
  AdminTenantAdminDraft,
  AdminTenantAdminRow,
  AdminTenantFormValues,
  AdminTenantBlankOutFormValues,
  AdminTenantTransferFormValues,
} from '../types';
import { AdminPaginatedBlock } from '../block/AdminPaginatedBlock';
import { ResizableSplitPane } from '@shenbi/editor-ui';
import { AdminUnitsBlock } from '../block/AdminUnitsBlock';
import { AdminUsersBlock } from '../block/AdminUsersBlock';
import '../styles/admin-view.css';

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function pickString(record: Record<string, unknown> | undefined, key: string): string {
  const value = record?.[key];
  return typeof value === 'string'
    ? value
    : value === undefined || value === null
      ? ''
      : String(value);
}

function unwrapPayload(value: unknown): unknown {
  return isRecord(value) && Object.prototype.hasOwnProperty.call(value, 'code')
    ? value.data
    : value;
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
  const total = payload.total ?? payload.totalRows ?? pageDesc?.totalRows ?? pageDesc?.total;
  return typeof total === 'number' && Number.isFinite(total) ? total : fallback;
}

function normalizeTenant(value: unknown): AdminCurrentTenantRow | null {
  const payload = unwrapPayload(value);
  if (!isRecord(payload)) return null;
  return {
    topUnit: pickString(payload, 'topUnit'),
    tenantName: pickString(payload, 'tenantName'),
    tenantStatus: pickString(payload, 'tenantStatus'),
    logoFileId: pickString(payload, 'logoFileId'),
    ownUser: pickString(payload, 'ownUser'),
    ownerName: pickString(payload, 'ownerName') || pickString(payload, 'ownUserName'),
    appNumberLimit: Number(payload.appNumberLimit ?? 0),
    appCount: Number(payload.appCount ?? 0),
    serviceNumberLimit: Number(payload.serviceNumberLimit ?? 0),
    serviceCount: Number(payload.serviceCount ?? 0),
    userNumberLimit: Number(payload.userNumberLimit ?? 0),
    userCount: Number(payload.userCount ?? 0),
    unitNumberLimit: Number(payload.unitNumberLimit ?? 0),
    unitCount: Number(payload.unitCount ?? 0),
    dataSpaceLimit: Number(payload.dataSpaceLimit ?? 0),
    fileSpaceLimit: Number(payload.fileSpaceLimit ?? 0),
    remarks: pickString(payload, 'remarks'),
    tenantDesc: pickString(payload, 'tenantDesc'),
    raw: payload,
  };
}

function formatUsage(used: number | undefined, limit: number | undefined): string {
  return `${used ?? 0} / ${limit ?? 0}`;
}

function normalizeAdmin(value: unknown): AdminTenantAdminRow | undefined {
  if (!isRecord(value)) return undefined;
  const userCode = pickString(value, 'userCode');
  if (!userCode) return undefined;
  return {
    id: `${userCode}-${pickString(value, 'roleCode')}`,
    userCode,
    userName: pickString(value, 'userName'),
    roleCode: pickString(value, 'roleCode'),
    authParams: pickString(value, 'authParams'),
    authDesc: pickString(value, 'authDesc'),
    raw: value,
  };
}

function splitAuthParams(value: string | string[] | undefined): string[] {
  if (Array.isArray(value)) {
    return value.map((item) => String(item ?? '').trim()).filter(Boolean);
  }
  if (typeof value !== 'string' || !value.trim()) {
    return [];
  }
  return value
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean);
}

function tenantStatus(value: string | undefined) {
  if (value === 'T') return { text: '正常', color: 'green' };
  if (value === 'F') return { text: '异常', color: 'red' };
  return { text: value || '-', color: 'default' };
}

function roleName(value: string): string {
  const labels: Record<string, string> = {
    tenantOwner: '租户拥有者',
    tenantAdmin: '租户管理员',
    orgAdmin: '组织管理员',
    resourceAdmin: '资源管理员',
  };
  return labels[value] ?? value;
}

const ADMIN_TENANT_ROLE_OPTIONS = [
  // { label: '租户拥有者', value: 'tenantOwner' },
  { label: '租户管理员', value: 'tenantAdmin' },
  { label: '组织管理员', value: 'orgAdmin' },
  { label: '资源管理员', value: 'resourceAdmin' },
] as const;

const DEFAULT_ADMIN_PAGE_SIZE = 20;
const INITIAL_ADMIN_PAGINATION: AdminListPaginationState = {
  current: 1,
  pageSize: DEFAULT_ADMIN_PAGE_SIZE,
};

const NEW_ADMIN_ID = 'tenant-admin-new';

export function AdminCurrentTenantView({ pageModule, pluginContext }: AdminCurrentTenantViewProps) {
  const { message } = App.useApp();
  const [tenant, setTenant] = useState<AdminCurrentTenantRow | null>(null);
  const [admins, setAdmins] = useState<AdminTenantAdminRow[]>([]);
  const [adminDrafts, setAdminDrafts] = useState<Record<string, AdminTenantAdminDraft>>({});
  const [activeEditingAdminId, setActiveEditingAdminId] = useState('');
  const [adminPagination, setAdminPagination] =
    useState<AdminListPaginationState>(INITIAL_ADMIN_PAGINATION);
  const [adminTotal, setAdminTotal] = useState(0);
  const [tenantLoading, setTenantLoading] = useState(false);
  const [adminLoading, setAdminLoading] = useState(false);
  const [adminSaving, setAdminSaving] = useState(false);
  const [editTenantOpen, setEditTenantOpen] = useState(false);
  const [editTenantSaving, setEditTenantSaving] = useState(false);
  const [transferOpen, setTransferOpen] = useState(false);
  const [transferSaving, setTransferSaving] = useState(false);
  const [blankOutOpen, setBlankOutOpen] = useState(false);
  const [blankOutSaving, setBlankOutSaving] = useState(false);
  const [transferForm] = Form.useForm<AdminTenantTransferFormValues>();
  const [editTenantForm] = Form.useForm<AdminTenantFormValues>();
  const [blankOutForm] = Form.useForm<AdminTenantBlankOutFormValues>();
  const didInitialLoadRef = useRef(false);
  const hasTenant = Boolean(tenant?.topUnit);

  const invoke = useCallback(
    (action: Parameters<typeof invokeAdminHostAction>[2], params?: Record<string, unknown>) =>
      invokeAdminHostAction(pluginContext, pageModule, action, params),
    [pageModule, pluginContext],
  );

  const loadAdmins = useCallback(
    async (
      topUnit: string,
      nextPagination: AdminListPaginationState = INITIAL_ADMIN_PAGINATION,
    ) => {
      setAdminPagination(nextPagination);
      setAdminLoading(true);
      try {
        const result = await invoke('listTenantAdmins', {
          topUnit,
          page: { pageNo: nextPagination.current, pageSize: nextPagination.pageSize },
        });
        if (!result.ok) {
          setAdmins([]);
          setAdminTotal(0);
          message.warning(result.reason ?? '管理员列表读取失败。');
          return;
        }
        const nextAdmins = extractRows(result.data)
          .map(normalizeAdmin)
          .filter((row): row is AdminTenantAdminRow => Boolean(row));
        setAdmins(nextAdmins);
        setAdminDrafts({});
        setActiveEditingAdminId('');
        setAdminTotal(extractTotal(result.data, nextAdmins.length));
      } catch (error) {
        setAdmins([]);
        setAdminDrafts({});
        setActiveEditingAdminId('');
        setAdminTotal(0);
        message.error(error instanceof Error ? error.message : '管理员列表读取失败。');
      } finally {
        setAdminLoading(false);
      }
    },
    [invoke, message],
  );

  const loadTenant = useCallback(async () => {
    setTenantLoading(true);
    try {
      const result = await invoke('getCurrentTenant');
      if (!result.ok) {
        setTenant(null);
        setAdmins([]);
        setAdminTotal(0);
        setAdminPagination(INITIAL_ADMIN_PAGINATION);
        message.warning(result.reason ?? '当前租户读取失败。');
        return;
      }
      const nextTenant = normalizeTenant(result.data);
      setTenant(nextTenant);
      if (nextTenant?.topUnit) {
        await loadAdmins(nextTenant.topUnit, INITIAL_ADMIN_PAGINATION);
      } else {
        setAdmins([]);
        setAdminTotal(0);
        setAdminPagination(INITIAL_ADMIN_PAGINATION);
      }
    } catch (error) {
      setTenant(null);
      setAdmins([]);
      setAdminTotal(0);
      setAdminPagination(INITIAL_ADMIN_PAGINATION);
      message.error(error instanceof Error ? error.message : '当前租户读取失败。');
    } finally {
      setTenantLoading(false);
    }
  }, [invoke, loadAdmins, message]);

  const refreshAdmins = useCallback(async () => {
    if (!tenant?.topUnit) {
      return;
    }
    await loadAdmins(tenant.topUnit, adminPagination);
  }, [adminPagination, loadAdmins, tenant?.topUnit]);

  useEffect(() => {
    if (didInitialLoadRef.current) return;
    didInitialLoadRef.current = true;
    void loadTenant();
  }, [loadTenant]);

  const updateAdminDraft = useCallback(
    (row: AdminTenantAdminRow, patch: Partial<AdminTenantAdminDraft>) => {
      setAdminDrafts((current) => {
        const draft = current[row.id] ?? {
          id: row.id,
          userCode: row.userCode,
          userName: row.userName,
          roleCode: row.roleCode || 'tenantAdmin',
          authParams: splitAuthParams(row.authParams),
          authDesc: row.authDesc,
          draftId: row.id,
        };
        const nextDraft = { ...draft, ...patch };
        if (patch.roleCode && patch.roleCode !== 'orgAdmin') {
          nextDraft.authParams = [];
        }
        return { ...current, [row.id]: nextDraft };
      });
    },
    [],
  );

  const openCreateAdmin = useCallback(() => {
    if (
      !tenant?.topUnit ||
      activeEditingAdminId ||
      admins.some((item) => item.id === NEW_ADMIN_ID)
    ) {
      return;
    }
    const newRow: AdminTenantAdminRow = {
      id: NEW_ADMIN_ID,
      userCode: '',
      userName: '',
      roleCode: 'tenantAdmin',
      authParams: [],
      authDesc: '',
    };
    setAdmins((current) => [newRow, ...current]);
    setAdminDrafts({
      [NEW_ADMIN_ID]: {
        id: NEW_ADMIN_ID,
        userCode: '',
        userName: '',
        roleCode: 'tenantAdmin',
        authParams: [],
        authDesc: '',
        draftId: NEW_ADMIN_ID,
      },
    });
    setActiveEditingAdminId(NEW_ADMIN_ID);
  }, [activeEditingAdminId, admins, tenant?.topUnit]);

  const openEditAdmin = useCallback(
    (row: AdminTenantAdminRow) => {
      if (activeEditingAdminId) return;
      setAdminDrafts({
        [row.id]: {
          id: row.id,
          userCode: row.userCode,
          userName: row.userName,
          roleCode: row.roleCode || 'tenantAdmin',
          authParams: splitAuthParams(row.authParams),
          authDesc: row.authDesc,
          draftId: row.id,
        },
      });
      setActiveEditingAdminId(row.id);
    },
    [activeEditingAdminId],
  );

  const cancelAdminDraft = useCallback((row: AdminTenantAdminRow) => {
    setAdminDrafts((current) => {
      const next = { ...current };
      delete next[row.id];
      return next;
    });
    setActiveEditingAdminId('');
    if (row.id === NEW_ADMIN_ID) {
      setAdmins((current) => current.filter((item) => item.id !== NEW_ADMIN_ID));
    }
  }, []);

  const saveAdmin = useCallback(
    async (row: AdminTenantAdminRow) => {
      if (!tenant?.topUnit) return;
      const values = adminDrafts[row.id];
      if (!values) return;
      if (!values.userCode) {
        message.warning('请选择用户。');
        return;
      }
      if (!values.roleCode) {
        message.warning('请选择角色。');
        return;
      }
      if (values.roleCode === 'orgAdmin' && splitAuthParams(values.authParams).length === 0) {
        message.warning('请选择部门。');
        return;
      }
      setAdminSaving(true);
      try {
        const normalizedAuthParams = Array.isArray(values.authParams)
          ? values.authParams.join(',')
          : values.authParams;
        const result = await invoke('setTenantAdmin', {
          record: {
            ...values,
            topUnit: tenant.topUnit,
            groupId: tenant.topUnit,
            authParams: values.roleCode === 'orgAdmin' ? normalizedAuthParams : '',
          },
        });
        if (!result.ok) {
          message.error(result.reason ?? '保存失败。');
          return;
        }
        message.success(result.reason ?? '保存成功。');
        await refreshAdmins();
      } finally {
        setAdminSaving(false);
      }
    },
    [adminDrafts, invoke, message, refreshAdmins, tenant?.topUnit],
  );

  const removeAdmin = useCallback(
    async (row: AdminTenantAdminRow) => {
      if (!tenant?.topUnit) return;
      const result = await invoke('removeTenantAdmin', {
        record: { topUnit: tenant.topUnit, userCode: row.userCode },
      });
      if (!result.ok) {
        message.error(result.reason ?? '删除失败。');
        return;
      }
      message.success(result.reason ?? '删除成功。');
      await refreshAdmins();
    },
    [invoke, message, refreshAdmins, tenant?.topUnit],
  );

  const openEditTenant = useCallback(() => {
    if (!tenant?.topUnit) return;
    editTenantForm.resetFields();
    editTenantForm.setFieldsValue({
      tenantName: tenant.tenantName,
      ownUser: tenant.ownUser,
      tenantDesc: tenant.tenantDesc || tenant.remarks || '',
      appNumberLimit: tenant.appNumberLimit || 1,
      serviceNumberLimit: tenant.serviceNumberLimit || 1,
      userNumberLimit: tenant.userNumberLimit || 1,
      unitNumberLimit: tenant.unitNumberLimit || 1,
      fileSpaceLimit: tenant.fileSpaceLimit || 1,
    });
    setEditTenantOpen(true);
  }, [editTenantForm, tenant]);

  const closeEditTenant = useCallback(() => {
    setEditTenantOpen(false);
    editTenantForm.resetFields();
  }, [editTenantForm]);

  const submitEditTenant = useCallback(async () => {
    if (!tenant?.topUnit || editTenantSaving) return;
    const values = await editTenantForm.validateFields();
    const record = {
      topUnit: tenant.topUnit,
      ownUser: tenant.ownUser,
      logoFileId: tenant.logoFileId,
      tenantName: String(values.tenantName ?? '').trim(),
      tenantDesc: String(values.tenantDesc ?? '').trim(),
      appNumberLimit: values.appNumberLimit || 1,
      serviceNumberLimit: values.serviceNumberLimit || 1,
      userNumberLimit: values.userNumberLimit || 1,
      unitNumberLimit: values.unitNumberLimit || 1,
      fileSpaceLimit: values.fileSpaceLimit || 1,
    };
    setEditTenantSaving(true);
    try {
      const result = await invoke('update', { record });
      if (!result.ok) {
        message.error(result.reason ?? '修改失败。');
        return;
      }
      const quotaResult = await invoke('configTenantQuota', { record });
      if (!quotaResult.ok) {
        message.error(quotaResult.reason ?? '资源配额保存失败。');
        return;
      }
      message.success(result.reason ?? '修改成功。');
      closeEditTenant();
      await loadTenant();
    } finally {
      setEditTenantSaving(false);
    }
  }, [closeEditTenant, editTenantForm, editTenantSaving, invoke, loadTenant, message, tenant]);

  const openTransfer = useCallback(() => {
    transferForm.resetFields();
    transferForm.setFieldsValue({
      tenantName: tenant?.tenantName ?? '',
      userName: tenant?.ownUser ?? '',
    });
    setTransferOpen(true);
  }, [tenant, transferForm]);

  const closeTransferModal = useCallback(() => {
    setTransferOpen(false);
    transferForm.resetFields();
  }, [transferForm]);

  const submitTransfer = useCallback(async () => {
    if (!tenant?.topUnit) return;
    setTransferSaving(true);
    try {
      const values = await transferForm.validateFields();
      const { userName: _userName, ...record } = values;
      const result = await invoke('transferTenantOwner', {
        record: { ...record, topUnit: tenant.topUnit },
      });
      if (!result.ok) {
        message.error(result.reason ?? '转让失败。');
        return;
      }
      message.success(result.reason ?? '转让成功。');
      closeTransferModal();
      await loadTenant();
    } finally {
      setTransferSaving(false);
    }
  }, [closeTransferModal, invoke, loadTenant, message, tenant?.topUnit, transferForm]);

  const openBlankOut = useCallback(() => {
    blankOutForm.resetFields();
    setBlankOutOpen(true);
  }, [blankOutForm]);

  const closeBlankOutModal = useCallback(() => {
    setBlankOutOpen(false);
    blankOutForm.resetFields();
  }, [blankOutForm]);

  const submitBlankOut = useCallback(async () => {
    if (!tenant?.topUnit) return;
    setBlankOutSaving(true);
    try {
      const values = await blankOutForm.validateFields();
      const result = await invoke('blankOutTenant', {
        record: { topUnit: tenant.topUnit, tenantNameConf: tenant.tenantName, ...values },
      });
      if (!result.ok) {
        message.error(result.reason ?? '注销失败。');
        return;
      }
      message.success(result.reason ?? '注销成功。');
      closeBlankOutModal();
      setTenant(null);
      setAdmins([]);
      setAdminTotal(0);
      setAdminPagination(INITIAL_ADMIN_PAGINATION);
    } finally {
      setBlankOutSaving(false);
    }
  }, [blankOutForm, closeBlankOutModal, invoke, message, tenant]);

  const columns = useMemo<TableColumnsType<AdminTenantAdminRow>>(
    () => [
      { title: '用户代码', dataIndex: 'userCode', ellipsis: true },
      {
        title: '姓名',
        dataIndex: 'userName',
        ellipsis: true,
        render: (_value, row) => {
          const draft = adminDrafts[row.id] ?? row;
          const isEditing = Boolean(adminDrafts[row.id]);
          const disabledValues = admins
            .filter((item) => item.id !== row.id && item.id !== NEW_ADMIN_ID)
            .map((item) => item.userCode);
          return isEditing && row.id === NEW_ADMIN_ID ? (
            <AdminUsersBlock
              pageModule={pageModule}
              pluginContext={pluginContext}
              topUnit={tenant?.topUnit}
              value={draft.userCode}
              disabledValues={disabledValues}
              allowClear={false}
              popupMatchSelectWidth={false}
              onChange={(value) => updateAdminDraft(row, { userCode: value })}
            />
          ) : (
            draft.userName || draft.userCode || '-'
          );
        },
      },
      {
        title: '角色',
        dataIndex: 'roleCode',
        ellipsis: true,
        render: (_value, row) => {
          const draft = adminDrafts[row.id] ?? row;
          const isEditing = Boolean(adminDrafts[row.id]);
          return isEditing ? (
            <Select
              size="small"
              value={draft.roleCode}
              placeholder="请选择角色"
              options={ADMIN_TENANT_ROLE_OPTIONS as unknown as { label: string; value: string }[]}
              onChange={(value) => updateAdminDraft(row, { roleCode: value })}
            />
          ) : (
            roleName(String(draft.roleCode ?? ''))
          );
        },
      },
      {
        title: '部门',
        dataIndex: 'authParams',
        ellipsis: true,
        render: (_value, row) => {
          const draft = adminDrafts[row.id] ?? row;
          const isEditing = Boolean(adminDrafts[row.id]);
          const value = splitAuthParams(draft.authParams);
          if (isEditing && draft.roleCode === 'orgAdmin') {
            return (
              <AdminUnitsBlock
                pageModule={pageModule}
                pluginContext={pluginContext}
                topUnit={tenant?.topUnit}
                value={value}
                multiple
                allowClear={false}
                popupMatchSelectWidth={false}
                placeholder="请选择部门"
                onChange={(nextValue) => updateAdminDraft(row, { authParams: nextValue })}
              />
            );
          }
          return value.length ? value.join('，') : '-';
        },
      },
      {
        title: '授权说明',
        dataIndex: 'authDesc',
        ellipsis: true,
        render: (_value, row) => {
          const draft = adminDrafts[row.id] ?? row;
          const isEditing = Boolean(adminDrafts[row.id]);
          return isEditing ? (
            <Input
              size="small"
              value={draft.authDesc}
              onChange={(event) =>
                updateAdminDraft(row, { authDesc: getAdminInputEventValue(event) })
              }
            />
          ) : (
            draft.authDesc || '-'
          );
        },
      },
      {
        title: '操作',
        key: 'operation',
        width: 70,
        className: 'admin-table__actions-cell',
        render: (_, row) => {
          const isEditing = Boolean(adminDrafts[row.id]);
          const rowLocked = Boolean(activeEditingAdminId) && !isEditing;
          if (row.roleCode === 'tenantOwner') return null;
          return (
            <div className="admin-table__actions">
              {isEditing ? (
                <>
                  <Tooltip title="保存管理员">
                    <Button
                      size="small"
                      className="admin-icon-button"
                      loading={adminSaving}
                      icon={<Check size={14} />}
                      onClick={() => void saveAdmin(row)}
                    />
                  </Tooltip>
                  <Tooltip title="取消编辑">
                    <Button
                      size="small"
                      className="admin-icon-button admin-icon-button--danger"
                      icon={<X size={14} />}
                      disabled={adminSaving}
                      onClick={() => cancelAdminDraft(row)}
                    />
                  </Tooltip>
                </>
              ) : (
                <>
                  <Tooltip title="编辑管理员">
                    <Button
                      size="small"
                      className="admin-icon-button"
                      icon={<Pencil size={14} />}
                      disabled={rowLocked}
                      onClick={() => openEditAdmin(row)}
                    />
                  </Tooltip>
                  <Popconfirm
                    title={`删除（${row.userName || row.userCode}）？`}
                    disabled={rowLocked}
                    onConfirm={() => void removeAdmin(row)}
                  >
                    <Tooltip title="删除管理员">
                      <Button
                        size="small"
                        className="admin-icon-button admin-icon-button--danger"
                        icon={<Trash2 size={14} />}
                        disabled={rowLocked}
                      />
                    </Tooltip>
                  </Popconfirm>
                </>
              )}
            </div>
          );
        },
      },
    ],
    [
      activeEditingAdminId,
      adminDrafts,
      adminSaving,
      admins,
      cancelAdminDraft,
      openEditAdmin,
      pageModule,
      pluginContext,
      removeAdmin,
      saveAdmin,
      updateAdminDraft,
    ],
  );

  const status = tenantStatus(tenant?.tenantStatus);

  return (
    <section className="admin-page admin-management-page">
      <ResizableSplitPane defaultLeftWidth={320}>
        <div className="admin-catalog-list" style={{ padding: 20, overflow: 'auto' }}>
          {tenantLoading && !tenant ? (
            <div className="admin-current-tenant-page__loading">
              <Spin />
            </div>
          ) : hasTenant ? (
            <div className="admin-current-tenant-page__profile-main">
              <div className="admin-current-tenant-page__profile-side">
                <Avatar size={64} icon={<Building2 size={28} />} />
                <div className="admin-current-tenant-page__profile-head-text">
                  <div className="admin-current-tenant-page__name">{tenant?.tenantName || '-'}</div>
                </div>
                <div className="admin-current-tenant-page__profile-status">
                  <Tag color={status.color}>{status.text}</Tag>
                </div>
              </div>
              <div className="admin-current-tenant-page__profile-content">
                <Descriptions
                  size="small"
                  column={1}
                  className="admin-current-tenant-page__profile-desc"
                  items={[
                    { key: 'topUnit', label: '编码', children: tenant?.topUnit || '-' },
                    {
                      key: 'ownUser',
                      label: '归属人',
                      children: tenant?.ownerName || tenant?.ownUser || '-',
                    },
                    {
                      key: 'appNumberLimit',
                      label: '应用数量',
                      children: formatUsage(tenant?.appCount, tenant?.appNumberLimit),
                    },
                    {
                      key: 'serviceNumberLimit',
                      label: '数据库数量',
                      children: formatUsage(tenant?.serviceCount, tenant?.serviceNumberLimit),
                    },
                    {
                      key: 'userNumberLimit',
                      label: '用户数量',
                      children: formatUsage(tenant?.userCount, tenant?.userNumberLimit),
                    },
                    {
                      key: 'unitNumberLimit',
                      label: '机构数量',
                      children: formatUsage(tenant?.unitCount, tenant?.unitNumberLimit),
                    },
                    // {
                    //   key: 'dataSpaceLimit',
                    //   label: '数据空间',
                    //   children: tenant?.dataSpaceLimit ?? 0,
                    // },
                    {
                      key: 'fileSpaceLimit',
                      label: '文件空间',
                      children: tenant?.fileSpaceLimit ?? 0,
                    },
                    {
                      key: 'remarks',
                      label: '描述',
                      children: tenant?.remarks || tenant?.tenantDesc || '-',
                    },
                  ]}
                />
                <div className="admin-current-tenant-page__actions">
                  <Tooltip title="修改信息">
                    <Button
                      size="small"
                      className="admin-icon-button"
                      icon={<Pencil size={16} />}
                      onClick={openEditTenant}
                      disabled={!hasTenant || tenantLoading || adminLoading}
                    />
                  </Tooltip>
                  <Tooltip title="转让归属人">
                    <Button
                      size="small"
                      className="admin-icon-button"
                      icon={<ShieldCheck size={16} />}
                      onClick={openTransfer}
                      disabled={!hasTenant || tenantLoading || adminLoading}
                    />
                  </Tooltip>
                  <Tooltip title="注销租户">
                    <Button
                      size="small"
                      className="admin-icon-button admin-icon-button--danger"
                      icon={<Trash2 size={16} />}
                      onClick={openBlankOut}
                      disabled={!hasTenant || tenantLoading || adminLoading}
                    />
                  </Tooltip>
                </div>
              </div>
            </div>
          ) : (
            <div className="admin-empty">暂无当前租户信息。</div>
          )}
        </div>

        <section className="admin-detail-panel">
          <div className="admin-section-title" style={{ marginBottom: 10 }}>
            <span>管理员</span>
            <div className="admin-menu-tools">
              <Tooltip title="新建管理员">
                <Button
                  size="small"
                  className="admin-icon-button"
                  icon={<Plus size={14} />}
                  onClick={openCreateAdmin}
                  disabled={
                    !hasTenant || tenantLoading || adminLoading || Boolean(activeEditingAdminId)
                  }
                />
              </Tooltip>
              <Tooltip title="刷新管理员">
                <Button
                  size="small"
                  className="admin-icon-button"
                  icon={<RefreshCw size={14} />}
                  onClick={() => void refreshAdmins()}
                  disabled={!hasTenant || tenantLoading || adminLoading}
                />
              </Tooltip>
            </div>
          </div>
          <AdminPaginatedBlock
            paginationState={adminPagination}
            total={adminTotal}
            onPageChange={(nextPagination) => {
              if (!tenant?.topUnit) {
                return;
              }
              setAdminPagination(nextPagination);
              void loadAdmins(tenant.topUnit, nextPagination);
            }}
          >
            {(tablePagination) => (
              <Table<AdminTenantAdminRow>
                className="admin-table--compact"
                size="small"
                rowKey="id"
                loading={tenantLoading || adminLoading}
                columns={columns}
                dataSource={admins}
                pagination={tablePagination}
                locale={{
                  emptyText: hasTenant ? '暂无管理员。' : '请先加载当前租户。',
                }}
                tableLayout="fixed"
                scroll={{ y: '100%' }}
              />
            )}
          </AdminPaginatedBlock>
        </section>
      </ResizableSplitPane>

      <Modal
        title="修改租户信息"
        open={editTenantOpen}
        centered
        mask={{ closable: false }}
        destroyOnHidden
        confirmLoading={editTenantSaving}
        okText="保存"
        onCancel={closeEditTenant}
        onOk={() => void submitEditTenant()}
      >
        <Form
          form={editTenantForm}
          labelCol={{ span: 10 }}
          className="admin-modal-form admin-modal-form--two-column"
        >
          <Form.Item
            name="tenantName"
            label="租户名称"
            labelCol={{ span: 5 }}
            className="admin-modal-form__span-2"
            rules={[{ required: true, message: '请输入租户名称' }]}
          >
            <Input placeholder="请输入租户名称" maxLength={60} />
          </Form.Item>
          <Form.Item
            name="appNumberLimit"
            label="应用数量"
            rules={[{ required: true, message: '请输入应用数量限制' }]}
          >
            <InputNumber min={1} style={{ width: '100%' }} />
          </Form.Item>
          <Form.Item
            name="serviceNumberLimit"
            label="数据库数量"
            rules={[{ required: true, message: '请输入数据库数量限制' }]}
          >
            <InputNumber min={1} style={{ width: '100%' }} />
          </Form.Item>
          <Form.Item
            name="userNumberLimit"
            label="用户数量"
            rules={[{ required: true, message: '请输入用户数量限制' }]}
          >
            <InputNumber min={1} style={{ width: '100%' }} />
          </Form.Item>
          <Form.Item
            name="unitNumberLimit"
            label="机构数量"
            rules={[{ required: true, message: '请输入机构数量限制' }]}
          >
            <InputNumber min={1} style={{ width: '100%' }} />
          </Form.Item>
          <Form.Item
            name="fileSpaceLimit"
            label="文件空间"
            rules={[{ required: true, message: '请输入文件空间限制' }]}
          >
            <InputNumber min={1} style={{ width: '100%' }} />
          </Form.Item>
          <Form.Item
            name="tenantDesc"
            label="描述"
            labelCol={{ span: 5 }}
            className="admin-modal-form__span-2"
          >
            <Input.TextArea rows={3} placeholder="请输入描述" maxLength={200} />
          </Form.Item>
        </Form>
      </Modal>

      <Modal
        title="转让归属人"
        open={transferOpen}
        centered
        mask={{ closable: false }}
        destroyOnHidden
        confirmLoading={transferSaving}
        onCancel={closeTransferModal}
        onOk={() => void submitTransfer()}
      >
        <Form<AdminTenantTransferFormValues>
          form={transferForm}
          labelCol={{ span: 4 }}
          className="admin-modal-form"
        >
          <Form.Item name="tenantName" label="租户名称">
            <Input readOnly />
          </Form.Item>
          <Form.Item name="userName" label="转让人">
            <AdminUsersBlock
              pageModule={pageModule}
              pluginContext={pluginContext}
              topUnit={tenant?.topUnit}
              disabled
              allowClear={false}
              popupMatchSelectWidth={false}
            />
          </Form.Item>
          <Form.Item
            name="userCode"
            label="受让人"
            rules={[{ required: true, message: '请选择受让人' }]}
          >
            <AdminUsersBlock
              pageModule={pageModule}
              pluginContext={pluginContext}
              topUnit={tenant?.topUnit}
              allowClear={false}
              popupMatchSelectWidth={false}
              disabledValues={tenant?.ownUser ? [tenant.ownUser] : []}
            />
          </Form.Item>
        </Form>
      </Modal>

      <Modal
        title="注销租户"
        open={blankOutOpen}
        centered
        mask={{ closable: false }}
        destroyOnHidden
        confirmLoading={blankOutSaving}
        onCancel={closeBlankOutModal}
        onOk={() => void submitBlankOut()}
      >
        <Form<AdminTenantBlankOutFormValues>
          form={blankOutForm}
          labelCol={{ span: 4 }}
          className="admin-modal-form"
        >
          <div className="admin-current-tenant-page__alert">
            <AlertTriangle size={16} />
            <span>一旦注销租户成功，就无法挽回，请确认是否进行注销操作。</span>
          </div>
          <Form.Item
            name="tenantName"
            label="租户名称"
            rules={[
              { required: true, message: '请输入租户名称' },
              {
                validator: (_, value) =>
                  value === tenant?.tenantName
                    ? Promise.resolve()
                    : Promise.reject(new Error('当前租户名称不正确')),
              },
            ]}
          >
            <Input />
          </Form.Item>
        </Form>
      </Modal>
    </section>
  );
}
