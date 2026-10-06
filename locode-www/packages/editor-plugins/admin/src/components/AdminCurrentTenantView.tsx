import { useLocaleFormErrors } from '@shenbi/i18n';
import { createDisplayError } from '@shenbi/i18n/core';
import { adminText, useAdminLocale } from '../i18n';
import {
  App,
  Avatar,
  Button,
  Descriptions,
  Form,
  Input,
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
  if (value === 'T') return { text: adminText('normal'), color: 'green' };
  if (value === 'F') return { text: adminText('abnormal'), color: 'red' };
  return { text: value || '-', color: 'default' };
}

function roleName(value: string): string {
  const labels: Record<string, string> = {
    tenantOwner: adminText('tenantOwner'),
    tenantAdmin: adminText('tenantAdministrator'),
    orgAdmin: adminText('organizationAdministrator'),
    resourceAdmin: adminText('resourceAdministrator'),
  };
  return labels[value] ?? value;
}

const ADMIN_TENANT_ROLE_OPTIONS = [
  // { label: '租户拥有者', value: 'tenantOwner' },
  {
    get label() {
      return adminText('tenantAdministrator');
    },
    value: 'tenantAdmin',
  },
  {
    get label() {
      return adminText('organizationAdministrator');
    },
    value: 'orgAdmin',
  },
  {
    get label() {
      return adminText('resourceAdministrator');
    },
    value: 'resourceAdmin',
  },
] as const;

const DEFAULT_ADMIN_PAGE_SIZE = 20;
const INITIAL_ADMIN_PAGINATION: AdminListPaginationState = {
  current: 1,
  pageSize: DEFAULT_ADMIN_PAGE_SIZE,
};

const NEW_ADMIN_ID = 'tenant-admin-new';

export function AdminCurrentTenantView({ pageModule, pluginContext }: AdminCurrentTenantViewProps) {
  const locale = useAdminLocale();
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
  useLocaleFormErrors(transferForm);
  const [editTenantForm] = Form.useForm<Pick<AdminTenantFormValues, 'tenantName' | 'tenantDesc'>>();
  useLocaleFormErrors(editTenantForm);
  const [blankOutForm] = Form.useForm<AdminTenantBlankOutFormValues>();
  useLocaleFormErrors(blankOutForm);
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
          message.warning(result.reason ?? adminText('failedToLoadAdministrators'));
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
        message.error(
          error instanceof Error ? error.message : adminText('failedToLoadAdministrators'),
        );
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
        message.warning(result.reason ?? adminText('failedToLoadTheCurrentTenant'));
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
      message.error(
        error instanceof Error ? error.message : adminText('failedToLoadTheCurrentTenant'),
      );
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
        message.warning(adminText('selectUsers2'));
        return;
      }
      if (!values.roleCode) {
        message.warning(adminText('selectARole'));
        return;
      }
      if (values.roleCode === 'orgAdmin' && splitAuthParams(values.authParams).length === 0) {
        message.warning(adminText('selectADepartment'));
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
          message.error(result.reason ?? adminText('saveFailed'));
          return;
        }
        message.success(result.reason ?? adminText('saved2'));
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
        message.error(result.reason ?? adminText('deleteFailed'));
        return;
      }
      message.success(result.reason ?? adminText('deleted2'));
      await refreshAdmins();
    },
    [invoke, message, refreshAdmins, tenant?.topUnit],
  );

  const openEditTenant = useCallback(() => {
    if (!tenant?.topUnit) return;
    editTenantForm.resetFields();
    editTenantForm.setFieldsValue({
      tenantName: tenant.tenantName,
      tenantDesc: tenant.tenantDesc || tenant.remarks || '',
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
      logoFileId: tenant.logoFileId,
      tenantName: String(values.tenantName ?? '').trim(),
      tenantDesc: String(values.tenantDesc ?? '').trim(),
    };
    setEditTenantSaving(true);
    try {
      const result = await invoke('update', { record });
      if (!result.ok) {
        message.error(result.reason ?? adminText('updateFailed'));
        return;
      }
      message.success(result.reason ?? adminText('updated'));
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
        message.error(result.reason ?? adminText('ownershipTransferFailed'));
        return;
      }
      message.success(result.reason ?? adminText('ownershipTransferred'));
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
        message.error(result.reason ?? adminText('closureFailed'));
        return;
      }
      message.success(result.reason ?? adminText('closed'));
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
      { title: adminText('userCode'), dataIndex: 'userCode', ellipsis: true },
      {
        title: adminText('userName'),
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
        title: adminText('role'),
        dataIndex: 'roleCode',
        ellipsis: true,
        render: (_value, row) => {
          const draft = adminDrafts[row.id] ?? row;
          const isEditing = Boolean(adminDrafts[row.id]);
          return isEditing ? (
            <Select
              size="small"
              value={draft.roleCode}
              placeholder={adminText('selectRoles')}
              options={ADMIN_TENANT_ROLE_OPTIONS as unknown as { label: string; value: string }[]}
              onChange={(value) => updateAdminDraft(row, { roleCode: value })}
            />
          ) : (
            roleName(String(draft.roleCode ?? ''))
          );
        },
      },
      {
        title: adminText('department'),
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
                placeholder={adminText('selectADepartment2')}
                onChange={(nextValue) => updateAdminDraft(row, { authParams: nextValue })}
              />
            );
          }
          return value.length ? value.join('，') : '-';
        },
      },
      {
        title: adminText('authorizationDescription2'),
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
        title: adminText('operations'),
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
                  <Tooltip title={adminText('saveAdministrator')}>
                    <Button
                      size="small"
                      className="admin-icon-button"
                      loading={adminSaving}
                      icon={<Check size={14} />}
                      onClick={() => void saveAdmin(row)}
                    />
                  </Tooltip>
                  <Tooltip title={adminText('cancelEditing')}>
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
                  <Tooltip title={adminText('editAdministrator')}>
                    <Button
                      size="small"
                      className="admin-icon-button"
                      icon={<Pencil size={14} />}
                      disabled={rowLocked}
                      onClick={() => openEditAdmin(row)}
                    />
                  </Tooltip>
                  <Popconfirm
                    title={adminText('deleteNamedItem', { name: row.userName || row.userCode })}
                    disabled={rowLocked}
                    onConfirm={() => void removeAdmin(row)}
                  >
                    <Tooltip title={adminText('deleteAdministrator')}>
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
      locale,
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
                    { key: 'topUnit', label: adminText('code'), children: tenant?.topUnit || '-' },
                    {
                      key: 'ownUser',
                      label: adminText('owner'),
                      children: tenant?.ownerName || tenant?.ownUser || '-',
                    },
                    {
                      key: 'appNumberLimit',
                      label: adminText('applicationCount'),
                      children: formatUsage(tenant?.appCount, tenant?.appNumberLimit),
                    },
                    {
                      key: 'serviceNumberLimit',
                      label: adminText('databases'),
                      children: formatUsage(tenant?.serviceCount, tenant?.serviceNumberLimit),
                    },
                    {
                      key: 'userNumberLimit',
                      label: adminText('userCount'),
                      children: formatUsage(tenant?.userCount, tenant?.userNumberLimit),
                    },
                    {
                      key: 'unitNumberLimit',
                      label: adminText('organizationCount'),
                      children: formatUsage(tenant?.unitCount, tenant?.unitNumberLimit),
                    },
                    // {
                    //   key: 'dataSpaceLimit',
                    //   label: '数据空间',
                    //   children: tenant?.dataSpaceLimit ?? 0,
                    // },
                    {
                      key: 'fileSpaceLimit',
                      label: adminText('fileStorage'),
                      children: tenant?.fileSpaceLimit ?? 0,
                    },
                    {
                      key: 'remarks',
                      label: adminText('description'),
                      children: tenant?.remarks || tenant?.tenantDesc || '-',
                    },
                  ]}
                />
                <div className="admin-current-tenant-page__actions">
                  <Tooltip title={adminText('editInformation')}>
                    <Button
                      size="small"
                      className="admin-icon-button"
                      icon={<Pencil size={16} />}
                      onClick={openEditTenant}
                      disabled={!hasTenant || tenantLoading || adminLoading}
                    />
                  </Tooltip>
                  <Tooltip title={adminText('transferOwnership')}>
                    <Button
                      size="small"
                      className="admin-icon-button"
                      icon={<ShieldCheck size={16} />}
                      onClick={openTransfer}
                      disabled={!hasTenant || tenantLoading || adminLoading}
                    />
                  </Tooltip>
                  <Tooltip title={adminText('deactivateTenant')}>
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
            <div className="admin-empty">{adminText('noCurrentTenantInformation')}</div>
          )}
        </div>

        <section className="admin-detail-panel">
          <div className="admin-section-title" style={{ marginBottom: 10 }}>
            <span>{adminText('administrators')}</span>
            <div className="admin-menu-tools">
              <Tooltip title={adminText('addAdministrator')}>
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
              <Tooltip title={adminText('refreshAdministrators')}>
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
                  emptyText: hasTenant
                    ? adminText('noAdministrators')
                    : adminText('loadTheCurrentTenantFirst'),
                }}
                tableLayout="fixed"
                scroll={{ y: '100%' }}
              />
            )}
          </AdminPaginatedBlock>
        </section>
      </ResizableSplitPane>

      <Modal
        title={adminText('editTenantInformation')}
        open={editTenantOpen}
        centered
        mask={{ closable: false }}
        destroyOnHidden
        confirmLoading={editTenantSaving}
        okText={adminText('save')}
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
            label={adminText('tenantName')}
            labelCol={{ span: 5 }}
            className="admin-modal-form__span-2"
            rules={[{ required: true, message: adminText('enterTenantName') }]}
          >
            <Input placeholder={adminText('enterTenantName')} maxLength={60} />
          </Form.Item>
          <Form.Item
            name="tenantDesc"
            label={adminText('description')}
            labelCol={{ span: 5 }}
            className="admin-modal-form__span-2"
          >
            <Input.TextArea rows={3} placeholder={adminText('enterADescription')} maxLength={200} />
          </Form.Item>
        </Form>
      </Modal>

      <Modal
        title={adminText('transferOwnership')}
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
          <Form.Item name="tenantName" label={adminText('tenantName')}>
            <Input readOnly />
          </Form.Item>
          <Form.Item name="userName" label={adminText('currentOwner')}>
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
            label={adminText('newOwner')}
            rules={[{ required: true, message: adminText('selectTheNewOwner') }]}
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
        title={adminText('deactivateTenant')}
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
            <span>{adminText('closingThisTenantIsIrreversibleConfirmThatYouWantToProceed')}</span>
          </div>
          <Form.Item
            name="tenantName"
            label={adminText('tenantName')}
            rules={[
              { required: true, message: adminText('enterTenantName') },
              {
                validator: (_, value) =>
                  value === tenant?.tenantName
                    ? Promise.resolve()
                    : Promise.reject(
                        createDisplayError(() => adminText('theCurrentTenantNameDoesNotMatch')),
                      ),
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
