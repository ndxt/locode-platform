import { useLocaleFormErrors } from '@shenbi/i18n';
import { adminText, useAdminLocale } from '../i18n';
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
import { Download, Plus, RotateCcw, Search, Trash2 } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { invokeAdminHostAction } from '../admin-host';
import { getAdminInputEventValue } from '../admin-utils';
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
import { AdminPaginatedBlock } from '../block/AdminPaginatedBlock';
import { AdminUploadBlock } from '../block/AdminUploadBlock';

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

export function AdminApkView({ pageModule, pluginContext }: AdminApkViewProps) {
  const locale = useAdminLocale();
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
  useLocaleFormErrors(form);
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
          message.warning(result.reason ?? adminText('failedToLoadApks'));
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
        message.error(error instanceof Error ? error.message : adminText('failedToLoadApks'));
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
      message.warning(result.reason ?? adminText('failedToLoadApplications'));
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
        message.warning(adminText('selectTheApplicationFirst'));
        return;
      }
      setUploadState((previous) => ({ ...previous, uploading: true }));
      try {
        const result = await invoke('uploadApk', { file, applicationId });
        if (!result.ok) {
          message.error(result.reason ?? adminText('uploadFailed'));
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
        message.success(result.reason ?? adminText('uploaded'));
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
      message.error(result.reason ?? adminText('saveFailed'));
      return;
    }
    message.success(result.reason ?? adminText('saved2'));
    setModalOpen(false);
    void loadRows(filters, pagination);
  }, [filters, form, invoke, loadRows, message, pagination]);

  const remove = useCallback(
    async (row: AdminApkRow) => {
      const result = await invoke('delete', { record: { id: row.apkId || row.id } });
      if (!result.ok) {
        message.error(result.reason ?? adminText('deleteFailed'));
        return;
      }
      message.success(result.reason ?? adminText('deleted2'));
      void loadRows(filters, pagination);
    },
    [filters, invoke, loadRows, message, pagination],
  );

  const download = useCallback(
    async (row: AdminApkRow) => {
      const result = await invoke('downloadApk', { fileId: row.apkFileId });
      if (!result.ok || typeof result.data !== 'string' || !result.data) {
        message.warning(result.reason ?? adminText('failedToGetTheDownloadUrl'));
        return;
      }
      window.open(result.data, '_blank', 'noopener,noreferrer');
    },
    [invoke, message],
  );

  const columns = useMemo<TableColumnsType<AdminApkRow>>(
    () => [
      { title: adminText('applicationName'), dataIndex: 'appName' },
      { title: adminText('version'), dataIndex: 'apkVersion' },
      { title: adminText('deviceType'), dataIndex: 'apkType' },
      {
        title: adminText('packageSize'),
        dataIndex: 'apkFileSize',
        render: (value) => formatFileSize(value),
      },
      { title: adminText('createdAt'), dataIndex: 'createTime' },
      {
        title: adminText('operations'),
        key: 'operation',
        width: 90,
        className: 'admin-table__actions-cell',
        render: (_, row) => (
          <div className="admin-table__actions">
            <Tooltip title={adminText('download')}>
              <Button
                size="small"
                className="admin-icon-button"
                icon={<Download size={14} />}
                onClick={() => void download(row)}
              />
            </Tooltip>
            <Tooltip title={adminText('delete')}>
              <Popconfirm
                title={adminText('deleteNamedItem', { name: row.apkVersion })}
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
    [locale, download, remove],
  );

  return (
    <div className="admin-page admin-management-page">
      <section className="admin-detail-panel">
        <div className="admin-section-title">
          <span>{pageModule.label}</span>
          <div className="admin-menu-tools">
            <Tooltip title={adminText('newVersion')}>
              <Button
                size="small"
                className="admin-icon-button"
                icon={<Plus size={14} />}
                onClick={openCreateModal}
              />
            </Tooltip>
          </div>
        </div>
        <div className="admin-params-list">
          <Input
            size="small"
            allowClear
            placeholder={adminText('enterApplicationName')}
            value={filtersDraft.appName}
            onPressEnter={search}
            onChange={(event) =>
              setFiltersDraft((previous) => ({
                ...previous,
                appName: getAdminInputEventValue(event),
              }))
            }
          />
          <Input
            size="small"
            allowClear
            placeholder={adminText('enterVersionNumber')}
            value={filtersDraft.apkVersion}
            onPressEnter={search}
            onChange={(event) =>
              setFiltersDraft((previous) => ({
                ...previous,
                apkVersion: getAdminInputEventValue(event),
              }))
            }
          />
          <Select
            size="small"
            placeholder={adminText('selectDeviceType')}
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
          <div className="admin-params__actions">
            <Button size="small" type="primary" icon={<Search size={14} />} onClick={search}>
              {adminText('search')}
            </Button>
            <Button size="small" icon={<RotateCcw size={14} />} onClick={reset}>
              {adminText('reset')}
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
                emptyText: loading ? adminText('loading') : adminText('emptyDataMessage'),
              }}
            />
          )}
        </AdminPaginatedBlock>
      </section>

      <Modal
        title={adminText('newVersion')}
        open={modalOpen}
        centered
        mask={{ closable: false }}
        destroyOnHidden
        onCancel={() => setModalOpen(false)}
        onOk={() => void submit()}
      >
        <Form<AdminApkFormValues> form={form} className="admin-modal-form" labelCol={{ span: 4 }}>
          <Form.Item
            name="applicationId"
            label={adminText('application')}
            rules={[{ required: true, message: adminText('selectAnApplication') }]}
          >
            <Select
              showSearch
              optionFilterProp="label"
              options={appOptions}
              placeholder={adminText('selectAnApplication')}
            />
          </Form.Item>
          <Form.Item
            name="apkVersion"
            label={adminText('version')}
            rules={[{ required: true, message: adminText('enterVersionNumber') }]}
          >
            <Input />
          </Form.Item>
          <Form.Item
            name="apkType"
            label={adminText('type')}
            rules={[{ required: true, message: adminText('selectAType') }]}
          >
            <Radio.Group
              options={[
                { label: 'Android', value: 'Android' },
                { label: 'iOS', value: 'iOS' },
              ]}
            />
          </Form.Item>
          <Form.Item
            name="apkFileId"
            label={adminText('installationPackage')}
            rules={[{ required: true, message: adminText('uploadAnInstallationPackage') }]}
          >
            <div className="admin-modal-form__upload">
              <AdminUploadBlock
                fileList={uploadState.fileList}
                uploading={uploadState.uploading}
                onUpload={uploadApk}
                onRemove={() => {
                  form.setFieldsValue({ apkFileId: '', apkFileName: '', apkFileSize: undefined });
                  setUploadState({ fileList: [], uploading: false });
                }}
              />
            </div>
          </Form.Item>
          <Form.Item name="publishDate" label={adminText('releaseDate')}>
            <DatePicker format="YYYY-MM-DD" />
          </Form.Item>
          <Form.Item name="publishDesc" label={adminText('description')}>
            <Input.TextArea rows={3} />
          </Form.Item>
        </Form>
      </Modal>
    </div>
  );
}
