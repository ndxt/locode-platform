import {
  App,
  Button,
  DatePicker,
  Form,
  Input,
  Modal,
  Popconfirm,
  Radio,
  Select,
  Table,
  Tooltip,
  type TableColumnsType,
  type UploadFile,
} from 'antd';
import dayjs from 'dayjs';
import { Download, Plus, RefreshCw, RotateCcw, Search, Trash2 } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { invokeAdminHostAction } from '../admin-host';
import type {
  AdminApkFilters,
  AdminApkFormValues,
  AdminApkRow,
  AdminApkUploadState,
  AdminApkViewProps,
  AdminApplicationOption,
  AdminListPaginationState,
  AdminPageListData,
} from '../types';
import { AdminPaginatedBlock } from './AdminPaginatedBlock';
import { AdminUploadBlock } from './AdminUploadBlock';

const EMPTY_FILTERS: AdminApkFilters = { appName: '', apkVersion: '', apkType: '' };
const INITIAL_PAGINATION: AdminListPaginationState = { current: 1, pageSize: 20 };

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
  return typeof total === 'number' ? total : fallback;
}

function normalizeApk(value: unknown): AdminApkRow | undefined {
  if (!isRecord(value)) return undefined;
  const apkId = pickString(value, 'apkId') || pickString(value, 'id');
  const id = apkId || pickString(value, 'apkFileId');
  if (!id) return undefined;
  return {
    id,
    apkId,
    appName: pickString(value, 'appName'),
    applicationId: pickString(value, 'applicationId'),
    apkVersion: pickString(value, 'apkVersion'),
    apkType: pickString(value, 'apkType'),
    apkFileId: pickString(value, 'apkFileId'),
    apkFileName: pickString(value, 'apkFileName'),
    apkFileSize: Number(value.apkFileSize ?? 0),
    publishDate: pickString(value, 'publishDate'),
    publishDesc: pickString(value, 'publishDesc'),
    createTime: pickString(value, 'createTime'),
    raw: value,
  };
}

function normalizeApplicationOption(value: unknown): AdminApplicationOption | undefined {
  if (!isRecord(value)) return undefined;
  const applicationId = pickString(value, 'applicationId');
  const appName = pickString(value, 'appName');
  if (!applicationId) return undefined;
  return { label: appName || applicationId, value: applicationId, raw: value };
}

function buildListQuery(filters: AdminApkFilters): Record<string, string> {
  return Object.fromEntries(Object.entries(filters).filter(([, value]) => value.trim().length > 0));
}

function formatFileSize(value: number | undefined): string {
  if (!value) return '-';
  if (value < 1024 * 1024) return `${Math.round(value / 1024)} KB`;
  return `${(value / 1024 / 1024).toFixed(1)} MB`;
}

export function AdminApkView({ viewId, pageModule, pluginContext }: AdminApkViewProps) {
  const { message } = App.useApp();
  const [filtersDraft, setFiltersDraft] = useState<AdminApkFilters>(EMPTY_FILTERS);
  const [filters, setFilters] = useState<AdminApkFilters>(EMPTY_FILTERS);
  const [rows, setRows] = useState<AdminApkRow[]>([]);
  const [pagination, setPagination] = useState<AdminListPaginationState>(INITIAL_PAGINATION);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(false);
  const [modalOpen, setModalOpen] = useState(false);
  const [appOptions, setAppOptions] = useState<AdminApplicationOption[]>([]);
  const [uploadState, setUploadState] = useState<AdminApkUploadState>({
    fileList: [],
    uploading: false,
  });
  const [form] = Form.useForm<AdminApkFormValues>();
  const didInitialLoadRef = useRef(false);

  const invoke = useCallback(
    (action: Parameters<typeof invokeAdminHostAction>[2], params?: Record<string, unknown>) =>
      invokeAdminHostAction(pluginContext, pageModule, action, params),
    [pageModule, pluginContext],
  );

  const loadRows = useCallback(
    async (nextFilters: AdminApkFilters, nextPagination: AdminListPaginationState) => {
      setLoading(true);
      try {
        const result = await invoke('list', {
          query: buildListQuery(nextFilters),
          page: { pageNo: nextPagination.current, pageSize: nextPagination.pageSize },
        });
        if (!result.ok) {
          message.warning(result.reason ?? 'Apk 列表读取失败。');
          return;
        }
        const data = result.data as AdminPageListData | undefined;
        const source = data?.rows ?? result.data;
        const nextRows = extractRows(source)
          .map(normalizeApk)
          .filter((row): row is AdminApkRow => Boolean(row));
        setRows(nextRows);
        setTotal(data?.total ?? extractTotal(result.data, nextRows.length));
      } catch (error) {
        message.error(error instanceof Error ? error.message : 'Apk 列表读取失败。');
      } finally {
        setLoading(false);
      }
    },
    [invoke, message],
  );

  useEffect(() => {
    if (didInitialLoadRef.current) return;
    didInitialLoadRef.current = true;
    void loadRows(EMPTY_FILTERS, INITIAL_PAGINATION);
  }, [loadRows]);

  const loadApplicationOptions = useCallback(async () => {
    const result = await invoke('listApplicationOptions');
    if (!result.ok) {
      message.warning(result.reason ?? '应用列表读取失败。');
      return;
    }
    setAppOptions(
      extractRows(result.data)
        .map(normalizeApplicationOption)
        .filter((option): option is AdminApplicationOption => Boolean(option)),
    );
  }, [invoke, message]);

  const search = useCallback(() => {
    setFilters(filtersDraft);
    setPagination(INITIAL_PAGINATION);
    void loadRows(filtersDraft, INITIAL_PAGINATION);
  }, [filtersDraft, loadRows]);

  const reset = useCallback(() => {
    setFiltersDraft(EMPTY_FILTERS);
    setFilters(EMPTY_FILTERS);
    setPagination(INITIAL_PAGINATION);
    void loadRows(EMPTY_FILTERS, INITIAL_PAGINATION);
  }, [loadRows]);

  const openCreateModal = useCallback(() => {
    form.resetFields();
    form.setFieldsValue({ apkType: 'Android' });
    setUploadState({ fileList: [], uploading: false });
    setModalOpen(true);
    void loadApplicationOptions();
  }, [form, loadApplicationOptions]);

  const uploadApk = useCallback(
    async (file: File) => {
      const applicationId = form.getFieldValue('applicationId');
      if (!applicationId) {
        message.warning('请先选择所属应用。');
        return;
      }
      setUploadState((previous) => ({ ...previous, uploading: true }));
      try {
        const result = await invoke('uploadApk', { file, applicationId });
        if (!result.ok) {
          message.error(result.reason ?? '上传失败。');
          return;
        }
        const payload = unwrapPayload(result.data);
        const record = isRecord(payload) ? payload : {};
        const fileId = pickString(record, 'fileId');
        const fileName = pickString(record, 'fileName') || file.name;
        const fileSize = Number(record.fileSize ?? file.size);
        form.setFieldsValue({ apkFileId: fileId, apkFileName: fileName, apkFileSize: fileSize });
        setUploadState({
          uploading: false,
          fileList: [{ uid: fileId || file.name, name: fileName, status: 'done' } as UploadFile],
        });
        message.success(result.reason ?? '上传成功。');
      } finally {
        setUploadState((previous) => ({ ...previous, uploading: false }));
      }
    },
    [form, invoke, message],
  );

  const submit = useCallback(async () => {
    const values = await form.validateFields();
    const result = await invoke('create', {
      record: {
        ...values,
        publishDate: values.publishDate
          ? dayjs(values.publishDate).format('YYYY-MM-DD')
          : undefined,
      },
    });
    if (!result.ok) {
      message.error(result.reason ?? '保存失败。');
      return;
    }
    message.success(result.reason ?? '保存成功。');
    setModalOpen(false);
    void loadRows(filters, pagination);
  }, [filters, form, invoke, loadRows, message, pagination]);

  const remove = useCallback(
    async (row: AdminApkRow) => {
      const result = await invoke('delete', { record: { id: row.apkId || row.id } });
      if (!result.ok) {
        message.error(result.reason ?? '删除失败。');
        return;
      }
      message.success(result.reason ?? '删除成功。');
      void loadRows(filters, pagination);
    },
    [filters, invoke, loadRows, message, pagination],
  );

  const download = useCallback(
    async (row: AdminApkRow) => {
      const result = await invoke('downloadApk', { fileId: row.apkFileId });
      if (!result.ok || typeof result.data !== 'string' || !result.data) {
        message.warning(result.reason ?? '下载地址获取失败。');
        return;
      }
      window.open(result.data, '_blank', 'noopener,noreferrer');
    },
    [invoke, message],
  );

  const columns = useMemo<TableColumnsType<AdminApkRow>>(
    () => [
      { title: '应用名称', dataIndex: 'appName' },
      { title: '版本号', dataIndex: 'apkVersion' },
      { title: '设备类型', dataIndex: 'apkType' },
      { title: '安装包大小', dataIndex: 'apkFileSize', render: (value) => formatFileSize(value) },
      { title: '创建时间', dataIndex: 'createTime' },
      {
        title: '操作',
        key: 'operation',
        width: 90,
        className: 'admin-table__actions-cell',
        render: (_, row) => (
          <div className="admin-table__actions">
            <Tooltip title="下载">
              <Button
                size="small"
                className="admin-icon-button"
                icon={<Download size={14} />}
                onClick={() => void download(row)}
              />
            </Tooltip>
            <Tooltip title="删除">
              <Popconfirm
                title={`删除（${row.apkVersion}）？`}
                placement="topRight"
                onConfirm={() => void remove(row)}
              >
                <Button
                  size="small"
                  className="admin-icon-button admin-icon-button--danger"
                  icon={<Trash2 size={14} />}
                />
              </Popconfirm>
            </Tooltip>
          </div>
        ),
      },
    ],
    [download, remove],
  );

  return (
    <div className="admin-page admin-management-page">
      <section className="admin-detail-panel">
        <div className="admin-section-title">
          <span>{pageModule.label}</span>
          <div className="admin-menu-tools">
            <Tooltip title="新建版本">
              <Button
                size="small"
                className="admin-icon-button"
                icon={<Plus size={14} />}
                onClick={openCreateModal}
              />
            </Tooltip>
            <Tooltip title="刷新">
              <Button
                size="small"
                className="admin-icon-button"
                icon={<RefreshCw size={14} />}
                onClick={() => void loadRows(filters, pagination)}
              />
            </Tooltip>
          </div>
        </div>
        <div className="admin-catalog-list__filters">
          <Input
            size="small"
            allowClear
            placeholder="请输入应用名称"
            value={filtersDraft.appName}
            onPressEnter={search}
            onChange={(event) =>
              setFiltersDraft((previous) => ({ ...previous, appName: event.target.value }))
            }
          />
          <Input
            size="small"
            allowClear
            placeholder="请输入版本号"
            value={filtersDraft.apkVersion}
            onPressEnter={search}
            onChange={(event) =>
              setFiltersDraft((previous) => ({ ...previous, apkVersion: event.target.value }))
            }
          />
          <Select
            size="small"
            placeholder="请选择设备类型"
            allowClear
            value={filtersDraft.apkType || undefined}
            options={[
              { label: 'Android', value: 'Android' },
              { label: 'iOS', value: 'iOS' },
            ]}
            onChange={(value) =>
              setFiltersDraft((previous) => ({ ...previous, apkType: value ?? '' }))
            }
          />
          <div className="admin-catalog-list__filter-actions">
            <Button size="small" type="primary" icon={<Search size={14} />} onClick={search}>
              搜索
            </Button>
            <Button size="small" icon={<RotateCcw size={14} />} onClick={reset}>
              重置
            </Button>
          </div>
        </div>
        <AdminPaginatedBlock
          paginationState={pagination}
          total={total}
          onPageChange={(nextPagination) => {
            setPagination(nextPagination);
            void loadRows(filters, nextPagination);
          }}
        >
          {(tablePagination) => (
            <Table<AdminApkRow>
              className="admin-table--compact"
              size="small"
              rowKey="id"
              loading={loading}
              columns={columns}
              dataSource={rows}
              pagination={tablePagination}
              tableLayout="fixed"
              scroll={{ y: '100%' }}
              locale={{
                emptyText: loading ? '正在加载...' : '暂无数据。',
              }}
            />
          )}
        </AdminPaginatedBlock>
      </section>

      <Modal
        title="新建版本"
        open={modalOpen}
        width={520}
        centered
        mask={{ closable: false }}
        destroyOnHidden
        onCancel={() => setModalOpen(false)}
        onOk={() => void submit()}
      >
        <Form<AdminApkFormValues>
          form={form}
          className="admin-modal-form admin-form--compact"
          layout="vertical"
        >
          <Form.Item
            name="applicationId"
            label="所属应用"
            rules={[{ required: true, message: '请选择所属应用' }]}
          >
            <Select
              showSearch
              optionFilterProp="label"
              options={appOptions}
              placeholder="请选择所属应用"
            />
          </Form.Item>
          <Form.Item
            name="apkVersion"
            label="版本号"
            rules={[{ required: true, message: '请输入版本号' }]}
          >
            <Input />
          </Form.Item>
          <Form.Item
            name="apkType"
            label="类型"
            rules={[{ required: true, message: '请选择类型' }]}
          >
            <Radio.Group
              optionType="button"
              buttonStyle="solid"
              options={[
                { label: 'Android', value: 'Android' },
                { label: 'iOS', value: 'iOS' },
              ]}
            />
          </Form.Item>
          <Form.Item
            name="apkFileId"
            label="安装包"
            rules={[{ required: true, message: '请上传安装包' }]}
          >
            <div className="admin-modal-form__upload">
              <AdminUploadBlock
                fileList={uploadState.fileList}
                uploading={uploadState.uploading}
                uploadKind="other"
                onUpload={uploadApk}
                onRemove={() => {
                  form.setFieldsValue({ apkFileId: '', apkFileName: '', apkFileSize: undefined });
                  setUploadState({ fileList: [], uploading: false });
                }}
                notifyWarning={(text) => {
                  message.warning(text);
                }}
              />
            </div>
          </Form.Item>
          <Form.Item name="publishDate" label="发行日期">
            <DatePicker format="YYYY-MM-DD" />
          </Form.Item>
          <Form.Item name="publishDesc" label="描述">
            <Input.TextArea rows={3} />
          </Form.Item>
        </Form>
      </Modal>
    </div>
  );
}
