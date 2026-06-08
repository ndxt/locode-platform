import {
  App,
  Button,
  Descriptions,
  Form,
  Input,
  InputNumber,
  Modal,
  Popconfirm,
  Table,
  Tag,
  Tooltip,
  type TableColumnsType,
} from 'antd';
import { Edit, Plus, RefreshCw, Search, Settings, Trash2, X } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { invokeAdminHostAction } from '../admin-host';
import type {
  AdminHostAction,
  AdminListPaginationState,
  AdminPageListData,
  AdminTenantFilters,
  AdminTenantFormValues,
  AdminTenantQuotaFormValues,
  AdminTenantRow,
  AdminTenantViewProps,
} from '../types';
import { AdminPaginatedBlock } from './AdminPaginatedBlock';
import { AdminSplitPane } from './AdminSplitPane';
import { AdminUsersBlock } from './AdminUsersBlock';
import '../styles/admin-split-pane.css';

const EMPTY_FILTERS: AdminTenantFilters = { tenantName: '' };
const DEFAULT_PAGE_SIZE = 20;
const INITIAL_PAGINATION: AdminListPaginationState = { current: 1, pageSize: DEFAULT_PAGE_SIZE };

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

function pickNumber(record: Record<string, unknown> | undefined, key: string): number | undefined {
  const value = record?.[key];
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value === 'string' && value !== '') {
    const n = Number(value);
    if (Number.isFinite(n)) return n;
  }
  return undefined;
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

function extractListDataRows(value: unknown): Record<string, unknown>[] {
  if (isRecord(value) && Array.isArray(value.rows)) return value.rows.filter(isRecord);
  return extractRows(value);
}

function extractListTotal(value: unknown, fallback: number): number {
  if (!isRecord(value)) return fallback;
  if (typeof value.total === 'number') return value.total;
  const pageDesc = isRecord(value.pageDesc) ? value.pageDesc : undefined;
  const total = pageDesc?.totalRows ?? pageDesc?.total ?? value.totalRows ?? value.rowCount;
  return typeof total === 'number' && Number.isFinite(total) ? total : fallback;
}

function normalizeTenant(value: unknown): AdminTenantRow | undefined {
  if (!isRecord(value)) return undefined;
  const topUnit = pickString(value, 'topUnit').trim();
  const tenantName = pickString(value, 'tenantName').trim();
  if (!topUnit && !tenantName) return undefined;
  return {
    topUnit,
    tenantName,
    tenantStatus: pickString(value, 'tenantStatus'),
    logoFileId: pickString(value, 'logoFileId'),
    ownUser: pickString(value, 'ownUser'),
    ownerName: pickString(value, 'ownerName') || pickString(value, 'ownUserName'),
    appNumberLimit: pickNumber(value, 'appNumberLimit'),
    databaseNumberLimit: pickNumber(value, 'databaseNumberLimit'),
    userNumberLimit: pickNumber(value, 'userNumberLimit'),
    unitNumberLimit: pickNumber(value, 'unitNumberLimit'),
    dataSpaceLimit: pickNumber(value, 'dataSpaceLimit'),
    fileSpaceLimit: pickNumber(value, 'fileSpaceLimit'),
    tenantDesc: pickString(value, 'tenantDesc'),
    remarks: pickString(value, 'remarks'),
    raw: { ...value },
  };
}

function tenantStatusTag(status: string | undefined) {
  if (status === 'T') return { text: '正常', color: 'green' };
  if (status === 'F') return { text: '异常', color: 'red' };
  return { text: status || '-', color: 'default' as const };
}

export function AdminTenantView({ pageModule, pluginContext }: AdminTenantViewProps) {
  const { message: messageApi } = App.useApp();
  const [draftFilters, setDraftFilters] = useState<AdminTenantFilters>(EMPTY_FILTERS);
  const [filters, setFilters] = useState<AdminTenantFilters>(EMPTY_FILTERS);
  const [pagination, setPagination] = useState<AdminListPaginationState>(INITIAL_PAGINATION);
  const [tenants, setTenants] = useState<AdminTenantRow[]>([]);
  const [total, setTotal] = useState(0);
  const [selectedId, setSelectedId] = useState('');
  const [listLoading, setListLoading] = useState(false);
  const [createOpen, setCreateOpen] = useState(false);
  const [editOpen, setEditOpen] = useState(false);
  const [quotaOpen, setQuotaOpen] = useState(false);
  const [formSaving, setFormSaving] = useState(false);
  const [createForm] = Form.useForm<AdminTenantFormValues>();
  const [editForm] = Form.useForm<AdminTenantFormValues>();
  const [quotaForm] = Form.useForm<AdminTenantQuotaFormValues>();
  const loadedRef = useRef(false);
  const pageModuleRef = useRef(pageModule);
  const pluginContextRef = useRef(pluginContext);
  const messageApiRef = useRef(messageApi);
  const listInFlightKeyRef = useRef('');
  const listLoadedKeyRef = useRef('');
  pageModuleRef.current = pageModule;
  pluginContextRef.current = pluginContext;
  messageApiRef.current = messageApi;

  const selectedTenant = useMemo(
    () => tenants.find((t) => t.topUnit === selectedId) ?? null,
    [tenants, selectedId],
  );

  const invoke = useCallback(async (action: AdminHostAction, params?: Record<string, unknown>) => {
    return await invokeAdminHostAction(
      pluginContextRef.current,
      pageModuleRef.current,
      action,
      params,
    );
  }, []);

  const notifySuccess = useCallback((msg: string) => {
    void messageApiRef.current.success(msg);
  }, []);

  const notifyWarning = useCallback((msg: string) => {
    void messageApiRef.current.warning(msg);
  }, []);

  const notifyError = useCallback((msg: string) => {
    void messageApiRef.current.error(msg);
  }, []);

  const loadTenants = useCallback(
    async (
      nextFilters: AdminTenantFilters,
      nextPagination: AdminListPaginationState = INITIAL_PAGINATION,
      force = false,
    ) => {
      const requestKey = JSON.stringify({ filters: nextFilters, pagination: nextPagination });
      if (
        !force &&
        (listInFlightKeyRef.current === requestKey || listLoadedKeyRef.current === requestKey)
      ) {
        return;
      }
      listInFlightKeyRef.current = requestKey;
      setListLoading(true);
      try {
        const query: Record<string, string> = {};
        if (nextFilters.tenantName.trim()) query.tenantName = nextFilters.tenantName.trim();
        const result = await invoke('list', {
          query,
          page: { pageNo: nextPagination.current, pageSize: nextPagination.pageSize },
        });
        if (!result.ok) {
          notifyWarning(result.reason ?? '租户列表读取失败。');
          setTenants([]);
          setTotal(0);
          setSelectedId('');
          return;
        }
        const rows = extractListDataRows(result.data)
          .map(normalizeTenant)
          .filter((row): row is AdminTenantRow => Boolean(row));
        setTenants(rows);
        setTotal(
          extractListTotal(result.data as AdminPageListData | Record<string, unknown>, rows.length),
        );
        setSelectedId((prev) => {
          if (rows.some((t) => t.topUnit === prev)) return prev;
          return rows[0]?.topUnit ?? '';
        });
        listLoadedKeyRef.current = requestKey;
      } catch (error) {
        notifyError(error instanceof Error ? error.message : '租户列表读取失败。');
      } finally {
        if (listInFlightKeyRef.current === requestKey) listInFlightKeyRef.current = '';
        setListLoading(false);
      }
    },
    [invoke, notifyError, notifyWarning],
  );

  useEffect(() => {
    if (loadedRef.current) return;
    loadedRef.current = true;
    void loadTenants(filters, pagination);
  }, [filters, loadTenants, pagination]);

  const applyFilters = useCallback(() => {
    const nextPagination = { current: 1, pageSize: pagination.pageSize };
    setFilters(draftFilters);
    setPagination(nextPagination);
    void loadTenants(draftFilters, nextPagination);
  }, [draftFilters, loadTenants, pagination.pageSize]);

  const resetFilters = useCallback(() => {
    setDraftFilters(EMPTY_FILTERS);
    setFilters(EMPTY_FILTERS);
    setPagination(INITIAL_PAGINATION);
    void loadTenants(EMPTY_FILTERS, INITIAL_PAGINATION);
  }, [loadTenants]);

  const openCreate = useCallback(() => {
    createForm.resetFields();
    setCreateOpen(true);
  }, [createForm]);

  const submitCreate = useCallback(async () => {
    const values = await createForm.validateFields();
    setFormSaving(true);
    try {
      const result = await invoke('create', { record: values });
      if (!result.ok) {
        notifyError(result.reason ?? '新建租户失败。');
        return;
      }
      notifySuccess(result.reason ?? '新建租户成功。');
      setCreateOpen(false);
      createForm.resetFields();
      await loadTenants(filters, pagination, true);
    } finally {
      setFormSaving(false);
    }
  }, [createForm, filters, invoke, loadTenants, notifyError, notifySuccess, pagination]);

  const openEdit = useCallback(() => {
    if (!selectedTenant) return;
    editForm.resetFields();
    editForm.setFieldsValue({
      tenantName: selectedTenant.tenantName,
      ownUser: selectedTenant.ownUser,
      tenantDesc: selectedTenant.tenantDesc || selectedTenant.remarks,
    });
    setEditOpen(true);
  }, [editForm, selectedTenant]);

  const submitEdit = useCallback(async () => {
    if (!selectedTenant) return;
    const values = await editForm.validateFields();
    setFormSaving(true);
    try {
      const result = await invoke('update', {
        record: { ...values, topUnit: selectedTenant.topUnit },
      });
      if (!result.ok) {
        notifyError(result.reason ?? '修改租户失败。');
        return;
      }
      notifySuccess(result.reason ?? '修改成功。');
      setEditOpen(false);
      await loadTenants(filters, pagination, true);
    } finally {
      setFormSaving(false);
    }
  }, [editForm, filters, invoke, loadTenants, notifyError, notifySuccess, pagination, selectedTenant]);

  const openQuota = useCallback(() => {
    if (!selectedTenant) return;
    quotaForm.resetFields();
    quotaForm.setFieldsValue({
      appNumberLimit: selectedTenant.appNumberLimit,
      databaseNumberLimit: selectedTenant.databaseNumberLimit,
      userNumberLimit: selectedTenant.userNumberLimit,
      unitNumberLimit: selectedTenant.unitNumberLimit,
      dataSpaceLimit: selectedTenant.dataSpaceLimit,
      fileSpaceLimit: selectedTenant.fileSpaceLimit,
    });
    setQuotaOpen(true);
  }, [quotaForm, selectedTenant]);

  const submitQuota = useCallback(async () => {
    if (!selectedTenant) return;
    const values = await quotaForm.validateFields();
    setFormSaving(true);
    try {
      const result = await invoke('update', {
        record: { ...values, topUnit: selectedTenant.topUnit },
      });
      if (!result.ok) {
        notifyError(result.reason ?? '资源配额保存失败。');
        return;
      }
      notifySuccess(result.reason ?? '资源配额已保存。');
      setQuotaOpen(false);
      await loadTenants(filters, pagination, true);
    } finally {
      setFormSaving(false);
    }
  }, [filters, invoke, loadTenants, notifyError, notifySuccess, pagination, quotaForm, selectedTenant]);

  const deleteTenant = useCallback(async () => {
    if (!selectedTenant) return;
    setListLoading(true);
    try {
      const result = await invoke('delete', {
        record: { topUnit: selectedTenant.topUnit },
      });
      if (!result.ok) {
        notifyError(result.reason ?? '删除失败。');
        return;
      }
      notifySuccess(result.reason ?? '删除成功。');
      await loadTenants(filters, pagination, true);
    } finally {
      setListLoading(false);
    }
  }, [filters, invoke, loadTenants, notifyError, notifySuccess, pagination, selectedTenant]);

  const tableColumns = useMemo<TableColumnsType<AdminTenantRow>>(
    () => [
      {
        title: '编码',
        dataIndex: 'topUnit',
        key: 'topUnit',
        width: '26%',
        ellipsis: true,
        render: (value: string) => value || '-',
      },
      {
        title: '名称',
        dataIndex: 'tenantName',
        key: 'tenantName',
        ellipsis: true,
        render: (value: string) => value || '-',
      },
      {
        title: '状态',
        dataIndex: 'tenantStatus',
        key: 'tenantStatus',
        width: 64,
        render: (value: string) => {
          const s = tenantStatusTag(value);
          return <Tag color={s.color}>{s.text}</Tag>;
        },
      },
    ],
    [],
  );

  const status = tenantStatusTag(selectedTenant?.tenantStatus);

  return (
    <section className="admin-page admin-management-page">
      <AdminSplitPane>
        <div className="admin-catalog-list">
          <div className="admin-section-title">
            <span>租户列表</span>
            <div className="admin-menu-tools">
              <Tooltip title="新建租户">
                <Button size="small" className="admin-icon-button" onClick={openCreate}>
                  <Plus size={14} />
                </Button>
              </Tooltip>
              <Tooltip title="刷新">
                <Button
                  size="small"
                  className="admin-icon-button"
                  onClick={() => void loadTenants(filters, pagination, true)}
                >
                  <RefreshCw size={14} />
                </Button>
              </Tooltip>
            </div>
          </div>

          <div className="admin-catalog-list__filters">
            <Input
              allowClear
              size="small"
              placeholder="请输入租户名称"
              value={draftFilters.tenantName}
              onChange={(e) => setDraftFilters({ tenantName: e.target.value })}
              onPressEnter={applyFilters}
            />
            <div className="admin-catalog-list__filter-actions">
              <Button size="small" type="primary" icon={<Search size={14} />} onClick={applyFilters}>
                搜索
              </Button>
              <Button size="small" icon={<X size={14} />} onClick={resetFilters}>
                重置
              </Button>
            </div>
          </div>

          <AdminPaginatedBlock
            paginationState={pagination}
            total={total}
            onPageChange={(nextPagination) => {
              setPagination(nextPagination);
              void loadTenants(filters, nextPagination);
            }}
          >
            {(paginationConfig) => (
              <Table
                className="admin-table--compact"
                size="small"
                rowKey="topUnit"
                columns={tableColumns}
                dataSource={tenants}
                loading={listLoading}
                pagination={paginationConfig}
                tableLayout="fixed"
                scroll={{ y: '100%' }}
                locale={{ emptyText: listLoading ? '正在加载...' : '暂无租户。' }}
                rowClassName={(record) =>
                  record.topUnit === selectedId ? 'admin-table__row--selected' : ''
                }
                onRow={(record) => ({ onClick: () => setSelectedId(record.topUnit) })}
              />
            )}
          </AdminPaginatedBlock>
        </div>

        <div className="admin-detail-panel">
          <div className="admin-detail-summary">
            {selectedTenant ? (
              <div className="admin-detail-summary__line">
                <span className="admin-detail-summary__title">{selectedTenant.tenantName}</span>
                <div className="admin-detail-summary__tools">
                  <Tooltip title="修改租户">
                    <Button size="small" className="admin-icon-button" onClick={openEdit}>
                      <Edit size={14} />
                    </Button>
                  </Tooltip>
                  <Tooltip title="资源配额">
                    <Button size="small" className="admin-icon-button" onClick={openQuota}>
                      <Settings size={14} />
                    </Button>
                  </Tooltip>
                  <Popconfirm
                    title={`确认删除租户「${selectedTenant.tenantName}」？`}
                    onConfirm={() => void deleteTenant()}
                  >
                    <Tooltip title="删除租户">
                      <Button
                        size="small"
                        className="admin-icon-button admin-icon-button--danger"
                      >
                        <Trash2 size={14} />
                      </Button>
                    </Tooltip>
                  </Popconfirm>
                </div>
              </div>
            ) : (
              <span className="admin-detail-summary__empty">暂无选中租户</span>
            )}
          </div>

          {selectedTenant ? (
            <div className="admin-detail-content">
              <Descriptions
                size="small"
                bordered
                column={{ xs: 1, sm: 2, lg: 3 }}
                items={[
                  { key: 'topUnit', label: '编码', children: selectedTenant.topUnit || '-' },
                  { key: 'tenantName', label: '名称', children: selectedTenant.tenantName || '-' },
                  {
                    key: 'tenantStatus',
                    label: '状态',
                    children: <Tag color={status.color}>{status.text}</Tag>,
                  },
                  {
                    key: 'ownUser',
                    label: '归属人',
                    children:
                      selectedTenant.ownerName ||
                      selectedTenant.ownUser ||
                      '-',
                  },
                  {
                    key: 'appNumberLimit',
                    label: '应用数量',
                    children: selectedTenant.appNumberLimit ?? '-',
                  },
                  {
                    key: 'databaseNumberLimit',
                    label: '数据库数量',
                    children: selectedTenant.databaseNumberLimit ?? '-',
                  },
                  {
                    key: 'userNumberLimit',
                    label: '用户数量',
                    children: selectedTenant.userNumberLimit ?? '-',
                  },
                  {
                    key: 'unitNumberLimit',
                    label: '机构数量',
                    children: selectedTenant.unitNumberLimit ?? '-',
                  },
                  {
                    key: 'dataSpaceLimit',
                    label: '数据空间',
                    children: selectedTenant.dataSpaceLimit ?? '-',
                  },
                  {
                    key: 'fileSpaceLimit',
                    label: '文件空间',
                    children: selectedTenant.fileSpaceLimit ?? '-',
                  },
                  {
                    key: 'desc',
                    label: '描述',
                    span: 3,
                    children:
                      selectedTenant.tenantDesc || selectedTenant.remarks || '-',
                  },
                ]}
              />
            </div>
          ) : (
            <div className="admin-empty admin-empty--large">请选择左侧租户。</div>
          )}
        </div>
      </AdminSplitPane>

      <Modal
        title="新建租户"
        open={createOpen}
        centered
        mask={{ closable: false }}
        destroyOnHidden
        confirmLoading={formSaving}
        onOk={() => void submitCreate()}
        onCancel={() => {
          setCreateOpen(false);
          createForm.resetFields();
        }}
      >
        <Form form={createForm} layout="vertical" className="admin-modal-form">
          <Form.Item
            name="tenantName"
            label="名称"
            rules={[{ required: true, message: '请输入租户名称' }]}
          >
            <Input />
          </Form.Item>
          <Form.Item name="ownUser" label="归属人">
            <AdminUsersBlock pageModule={pageModule} pluginContext={pluginContext} />
          </Form.Item>
          <Form.Item name="tenantDesc" label="描述">
            <Input.TextArea rows={3} />
          </Form.Item>
        </Form>
      </Modal>

      <Modal
        title="修改租户"
        open={editOpen}
        centered
        mask={{ closable: false }}
        destroyOnHidden
        confirmLoading={formSaving}
        onOk={() => void submitEdit()}
        onCancel={() => {
          setEditOpen(false);
          editForm.resetFields();
        }}
      >
        <Form form={editForm} layout="vertical" className="admin-modal-form">
          <Form.Item
            name="tenantName"
            label="名称"
            rules={[{ required: true, message: '请输入租户名称' }]}
          >
            <Input />
          </Form.Item>
          <Form.Item name="ownUser" label="归属人">
            <AdminUsersBlock pageModule={pageModule} pluginContext={pluginContext} />
          </Form.Item>
          <Form.Item name="tenantDesc" label="描述">
            <Input.TextArea rows={3} />
          </Form.Item>
        </Form>
      </Modal>

      <Modal
        title="资源配额"
        open={quotaOpen}
        centered
        mask={{ closable: false }}
        destroyOnHidden
        confirmLoading={formSaving}
        onOk={() => void submitQuota()}
        onCancel={() => {
          setQuotaOpen(false);
          quotaForm.resetFields();
        }}
      >
        <Form
          form={quotaForm}
          layout="horizontal"
          labelCol={{ span: 8 }}
          className="admin-modal-form"
        >
          <Form.Item
            name="appNumberLimit"
            label="应用数量"
            rules={[{ required: true, message: '请输入应用数量限制' }]}
          >
            <InputNumber min={1} style={{ width: '100%' }} />
          </Form.Item>
          <Form.Item
            name="databaseNumberLimit"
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
            name="dataSpaceLimit"
            label="数据空间"
            rules={[{ required: true, message: '请输入数据空间限制' }]}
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
        </Form>
      </Modal>
    </section>
  );
}
