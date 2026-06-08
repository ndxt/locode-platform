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
  Edit,
  Plus,
  RefreshCw,
  ShieldCheck,
  Trash2,
  UserRoundX,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { invokeAdminHostAction } from '../admin-host';
import type {
  AdminCurrentTenantRow,
  AdminCurrentTenantViewProps,
  AdminTenantAdminFormValues,
  AdminTenantAdminRow,
  AdminTenantBlankOutFormValues,
  AdminTenantTransferFormValues,
} from '../types';
import { AdminSplitPane } from './AdminSplitPane';
import { AdminUsersBlock } from './AdminUsersBlock';
import '../styles/admin-split-pane.css';
import '../styles/admin-current-tenant-view.css';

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
    databaseNumberLimit: Number(payload.databaseNumberLimit ?? 0),
    userNumberLimit: Number(payload.userNumberLimit ?? 0),
    unitNumberLimit: Number(payload.unitNumberLimit ?? 0),
    dataSpaceLimit: Number(payload.dataSpaceLimit ?? 0),
    fileSpaceLimit: Number(payload.fileSpaceLimit ?? 0),
    remarks: pickString(payload, 'remarks'),
    tenantDesc: pickString(payload, 'tenantDesc'),
    raw: payload,
  };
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

function tenantStatus(value: string | undefined) {
  if (value === 'T') return { text: '正常', color: 'green' };
  if (value === 'F') return { text: '异常', color: 'red' };
  return { text: value || '-', color: 'default' };
}

function roleName(value: string): string {
  const labels: Record<string, string> = {
    tenantOwner: '租户拥有者',
    tenantAdmin: '租户管理员',
    orgAdmin: '机构管理员',
  };
  return labels[value] ?? value;
}

export function AdminCurrentTenantView({ pageModule, pluginContext }: AdminCurrentTenantViewProps) {
  const { message } = App.useApp();
  const [tenant, setTenant] = useState<AdminCurrentTenantRow | null>(null);
  const [admins, setAdmins] = useState<AdminTenantAdminRow[]>([]);
  const [tenantLoading, setTenantLoading] = useState(false);
  const [adminLoading, setAdminLoading] = useState(false);
  const [adminModalOpen, setAdminModalOpen] = useState(false);
  const [editingAdmin, setEditingAdmin] = useState<AdminTenantAdminRow | null>(null);
  const [transferOpen, setTransferOpen] = useState(false);
  const [blankOutOpen, setBlankOutOpen] = useState(false);
  const [adminForm] = Form.useForm<AdminTenantAdminFormValues>();
  const [transferForm] = Form.useForm<AdminTenantTransferFormValues>();
  const [blankOutForm] = Form.useForm<AdminTenantBlankOutFormValues>();
  const didInitialLoadRef = useRef(false);
  const hasTenant = Boolean(tenant?.topUnit);

  const invoke = useCallback(
    (action: Parameters<typeof invokeAdminHostAction>[2], params?: Record<string, unknown>) =>
      invokeAdminHostAction(pluginContext, pageModule, action, params),
    [pageModule, pluginContext],
  );

  const loadAdmins = useCallback(
    async (topUnit: string) => {
      setAdminLoading(true);
      try {
        const result = await invoke('listTenantAdmins', { topUnit });
        if (!result.ok) {
          setAdmins([]);
          message.warning(result.reason ?? '管理员列表读取失败。');
          return;
        }
        setAdmins(
          extractRows(result.data)
            .map(normalizeAdmin)
            .filter((row): row is AdminTenantAdminRow => Boolean(row)),
        );
      } catch (error) {
        setAdmins([]);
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
        message.warning(result.reason ?? '当前租户读取失败。');
        return;
      }
      const nextTenant = normalizeTenant(result.data);
      setTenant(nextTenant);
      if (nextTenant?.topUnit) {
        await loadAdmins(nextTenant.topUnit);
      }
    } catch (error) {
      message.error(error instanceof Error ? error.message : '当前租户读取失败。');
    } finally {
      setTenantLoading(false);
    }
  }, [invoke, loadAdmins, message]);

  const refreshAdmins = useCallback(async () => {
    if (!tenant?.topUnit) {
      return;
    }
    await loadAdmins(tenant.topUnit);
  }, [loadAdmins, tenant?.topUnit]);

  useEffect(() => {
    if (didInitialLoadRef.current) return;
    didInitialLoadRef.current = true;
    void loadTenant();
  }, [loadTenant]);

  const openAdminModal = useCallback(
    (row?: AdminTenantAdminRow) => {
      setEditingAdmin(row ?? null);
      adminForm.resetFields();
      adminForm.setFieldsValue(
        row
          ? { ...row }
          : {
              roleCode: 'tenantAdmin',
            },
      );
      setAdminModalOpen(true);
    },
    [adminForm],
  );

  const submitAdmin = useCallback(async () => {
    if (!tenant?.topUnit) return;
    const values = await adminForm.validateFields();
    const result = await invoke('setTenantAdmin', {
      record: {
        ...values,
        topUnit: tenant.topUnit,
        groupId: tenant.topUnit,
        authParams: Array.isArray(values.authParams)
          ? values.authParams.join(',')
          : values.authParams,
      },
    });
    if (!result.ok) {
      message.error(result.reason ?? '保存失败。');
      return;
    }
    message.success(result.reason ?? '保存成功。');
    setAdminModalOpen(false);
    await refreshAdmins();
  }, [adminForm, invoke, message, refreshAdmins, tenant?.topUnit]);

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

  const openTransfer = useCallback(() => {
    transferForm.resetFields();
    transferForm.setFieldsValue({
      tenantName: tenant?.tenantName ?? '',
      userName: tenant?.ownerName ?? tenant?.ownUser ?? '',
    });
    setTransferOpen(true);
  }, [tenant, transferForm]);

  const submitTransfer = useCallback(async () => {
    if (!tenant?.topUnit) return;
    const values = await transferForm.validateFields();
    const result = await invoke('transferTenantOwner', {
      record: { ...values, topUnit: tenant.topUnit },
    });
    if (!result.ok) {
      message.error(result.reason ?? '转让失败。');
      return;
    }
    message.success(result.reason ?? '转让成功。');
    setTransferOpen(false);
    await loadTenant();
  }, [invoke, loadTenant, message, tenant?.topUnit, transferForm]);

  const openBlankOut = useCallback(() => {
    blankOutForm.resetFields();
    setBlankOutOpen(true);
  }, [blankOutForm]);

  const submitBlankOut = useCallback(async () => {
    if (!tenant?.topUnit) return;
    const values = await blankOutForm.validateFields();
    const result = await invoke('blankOutTenant', {
      record: { topUnit: tenant.topUnit, tenantNameConf: tenant.tenantName, ...values },
    });
    if (!result.ok) {
      message.error(result.reason ?? '注销失败。');
      return;
    }
    message.success(result.reason ?? '注销成功。');
    setBlankOutOpen(false);
    setTenant(null);
    setAdmins([]);
  }, [blankOutForm, invoke, message, tenant]);

  const columns = useMemo<TableColumnsType<AdminTenantAdminRow>>(
    () => [
      { title: '用户代码', dataIndex: 'userCode' },
      { title: '姓名', dataIndex: 'userName' },
      { title: '角色', dataIndex: 'roleCode', render: (value) => roleName(String(value ?? '')) },
      { title: '授权说明', dataIndex: 'authDesc' },
      {
        title: '操作',
        key: 'operation',
        width: 80,
        className: 'admin-table__actions-cell',
        render: (_, row) =>
          row.roleCode === 'tenantOwner' ? null : (
            <div className="admin-table__actions">
              <Tooltip title="修改管理员">
                <Button
                  size="small"
                  className="admin-icon-button"
                  icon={<Edit size={14} />}
                  onClick={() => openAdminModal(row)}
                />
              </Tooltip>
              <Popconfirm
                title={`删除（${row.userName || row.userCode}）？`}
                onConfirm={() => void removeAdmin(row)}
              >
                <Tooltip title="删除管理员">
                  <Button
                    size="small"
                    className="admin-icon-button admin-icon-button--danger"
                    icon={<Trash2 size={14} />}
                  />
                </Tooltip>
              </Popconfirm>
            </div>
          ),
      },
    ],
    [openAdminModal, removeAdmin],
  );

  const status = tenantStatus(tenant?.tenantStatus);

  return (
    <section className="admin-page admin-management-page admin-current-tenant-page">
      <AdminSplitPane defaultLeftWidth={320} className="admin-current-tenant-page__split">
        <section className="admin-catalog-list admin-current-tenant-page__tenant">
          <div className="admin-section-title">
            <span>当前租户</span>
            <div className="admin-menu-tools">
              <Tooltip title="刷新">
                <Button
                  size="small"
                  className="admin-icon-button"
                  icon={<RefreshCw size={14} />}
                  onClick={() => void loadTenant()}
                  disabled={tenantLoading}
                />
              </Tooltip>
            </div>
          </div>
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
                      children: tenant?.appNumberLimit ?? 0,
                    },
                    {
                      key: 'databaseNumberLimit',
                      label: '数据库数量',
                      children: tenant?.databaseNumberLimit ?? 0,
                    },
                    {
                      key: 'userNumberLimit',
                      label: '用户数量',
                      children: tenant?.userNumberLimit ?? 0,
                    },
                    {
                      key: 'unitNumberLimit',
                      label: '机构数量',
                      children: tenant?.unitNumberLimit ?? 0,
                    },
                    {
                      key: 'dataSpaceLimit',
                      label: '数据空间',
                      children: tenant?.dataSpaceLimit ?? 0,
                    },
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
                      icon={<UserRoundX size={16} />}
                      onClick={openBlankOut}
                      disabled={!hasTenant || tenantLoading || adminLoading}
                    />
                  </Tooltip>
                </div>
              </div>
            </div>
          ) : (
            <div className="admin-empty admin-empty--large">暂无当前租户信息。</div>
          )}
        </section>

        <section className="admin-detail-panel admin-current-tenant-page__admins">
          <div className="admin-section-title">
            <span>管理员</span>
            <div className="admin-menu-tools">
              <Tooltip title="刷新管理员">
                <Button
                  size="small"
                  className="admin-icon-button"
                  icon={<RefreshCw size={14} />}
                  onClick={() => void refreshAdmins()}
                  disabled={!hasTenant || tenantLoading || adminLoading}
                />
              </Tooltip>
              <Tooltip title="新建管理员">
                <Button
                  size="small"
                  className="admin-icon-button"
                  icon={<Plus size={14} />}
                  onClick={() => openAdminModal()}
                  disabled={!hasTenant || tenantLoading || adminLoading}
                />
              </Tooltip>
            </div>
          </div>
          <Table<AdminTenantAdminRow>
            className="admin-table--compact admin-current-tenant-page__admin-table"
            rowKey="id"
            loading={tenantLoading || adminLoading}
            columns={columns}
            dataSource={admins}
            pagination={false}
            locale={{
              emptyText: hasTenant ? '暂无管理员。' : '请先加载当前租户。',
            }}
            tableLayout="fixed"
            scroll={{ y: '100%' }}
          />
        </section>
      </AdminSplitPane>

      <Modal
        title={`${editingAdmin ? '修改' : '新建'}管理员`}
        open={adminModalOpen}
        width={520}
        mask={{ closable: false }}
        destroyOnHidden
        onCancel={() => setAdminModalOpen(false)}
        onOk={() => void submitAdmin()}
      >
        <Form<AdminTenantAdminFormValues>
          form={adminForm}
          layout="vertical"
          className="admin-modal-form"
        >
          <Form.Item
            name="userCode"
            label="用户"
            rules={editingAdmin ? [] : [{ required: true, message: '请选择用户' }]}
          >
            <AdminUsersBlock
              pageModule={pageModule}
              pluginContext={pluginContext}
              disabled={Boolean(editingAdmin)}
            />
          </Form.Item>
          <Form.Item
            name="roleCode"
            label="角色"
            rules={[{ required: true, message: '请选择角色' }]}
          >
            <Select
              options={[
                { label: '租户管理员', value: 'tenantAdmin' },
                { label: '机构管理员', value: 'orgAdmin' },
              ]}
            />
          </Form.Item>
          <Form.Item name="authDesc" label="授权说明">
            <Input.TextArea rows={3} />
          </Form.Item>
        </Form>
      </Modal>

      <Modal
        title="转让归属人"
        open={transferOpen}
        width={520}
        mask={{ closable: false }}
        destroyOnHidden
        onCancel={() => setTransferOpen(false)}
        onOk={() => void submitTransfer()}
      >
        <Form<AdminTenantTransferFormValues>
          form={transferForm}
          layout="vertical"
          className="admin-modal-form"
        >
          <Form.Item name="tenantName" label="租户名称">
            <Input readOnly />
          </Form.Item>
          <Form.Item name="userName" label="转让人">
            <Input readOnly />
          </Form.Item>
          <Form.Item
            name="userCode"
            label="受让人"
            rules={[{ required: true, message: '请选择受让人' }]}
          >
            <AdminUsersBlock pageModule={pageModule} pluginContext={pluginContext} />
          </Form.Item>
        </Form>
      </Modal>

      <Modal
        title="注销租户"
        open={blankOutOpen}
        width={520}
        mask={{ closable: false }}
        destroyOnHidden
        onCancel={() => setBlankOutOpen(false)}
        onOk={() => void submitBlankOut()}
      >
        <Form<AdminTenantBlankOutFormValues>
          form={blankOutForm}
          layout="vertical"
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
