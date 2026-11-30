import { useLocaleFormErrors } from '@shenbi/i18n';
import { createDisplayError } from '@shenbi/i18n/core';
import { adminText, useAdminLocale } from '../i18n';
import {
  App,
  Button,
  Form,
  Input,
  InputNumber,
  Popconfirm,
  Table,
  Tag,
  Tooltip,
  type TableColumnsType,
  type UploadFile,
} from 'antd';
import { Check, RefreshCw, Copy, Pencil, Plus, Search, Trash2, X } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { invokeAdminHostAction } from '../admin-host';
import { copyAdminText, getAdminCopyTooltip, getAdminInputEventValue } from '../admin-utils';
import type {
  AdminHostAction,
  AdminListPaginationState,
  AdminPageListData,
  AdminTenantFilters,
  AdminTenantFormValues,
  AdminTenantDraft,
  AdminTenantRow,
  AdminTenantViewProps,
} from '../types';
import { AdminPaginatedBlock } from '../block/AdminPaginatedBlock';
import { ResizableSplitPane } from '@shenbi/editor-ui';
import { AdminUploadBlock } from '../block/AdminUploadBlock';
import { AdminUsersBlock } from '../block/AdminUsersBlock';
import centitIcon from '../assets/centit_icon.png';
import '../styles/admin-view.css';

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
    logoPreviewUrl: pickString(value, 'logoPreviewUrl'),
    ownUser: pickString(value, 'ownUser'),
    ownerName: pickString(value, 'ownerName') || pickString(value, 'ownUserName'),
    appNumberLimit: pickNumber(value, 'appNumberLimit'),
    appCount: pickNumber(value, 'appCount'),
    serviceNumberLimit: pickNumber(value, 'serviceNumberLimit'),
    serviceCount: pickNumber(value, 'serviceCount'),
    userNumberLimit: pickNumber(value, 'userNumberLimit'),
    userCount: pickNumber(value, 'userCount'),
    unitNumberLimit: pickNumber(value, 'unitNumberLimit'),
    unitCount: pickNumber(value, 'unitCount'),
    fileSpaceLimit: pickNumber(value, 'fileSpaceLimit'),
    tenantDesc: pickString(value, 'tenantDesc'),
    remarks: pickString(value, 'remarks'),
    raw: { ...value },
  };
}

function tenantStatusTag(status: string | undefined) {
  if (status === 'T') return { text: adminText('normal'), color: 'green' };
  if (status === 'F') return { text: adminText('abnormal'), color: 'red' };
  return { text: status || '-', color: 'default' as const };
}

function formatUsage(used: number | undefined, limit: number | undefined): string {
  return `${used ?? 0} / ${limit ?? 0}`;
}

function revokeBlobUrl(url: string | undefined): void {
  if (url?.startsWith('blob:')) {
    URL.revokeObjectURL(url);
  }
}

function normalizeUploadFile(
  payload: unknown,
  fallbackName: string,
  sourceFile?: File,
): UploadFile | undefined {
  const record = unwrapPayload(payload);
  if (!isRecord(record)) return undefined;
  const fileId = pickString(record, 'fileId').trim();
  if (!fileId) return undefined;
  const previewUrl = pickString(record, 'previewUrl').trim();
  const localPreviewUrl =
    sourceFile && sourceFile.type.startsWith('image/') ? URL.createObjectURL(sourceFile) : '';
  const resolvedPreviewUrl = localPreviewUrl || previewUrl || centitIcon;
  return {
    uid: fileId,
    name: pickString(record, 'fileName').trim() || fallbackName || fileId,
    status: 'done',
    url: resolvedPreviewUrl,
    thumbUrl: resolvedPreviewUrl,
    ...(sourceFile?.type ? { type: sourceFile.type } : {}),
  };
}

function getTenantLogoPreviewUrl(logoFileId: string | undefined): string {
  const fileId = String(logoFileId ?? '').trim();
  return fileId
    ? `${resolveLocodeApiPrefix()}/file/download/preview/${encodeURIComponent(fileId)}`
    : '';
}

function resolveLocodeApiPrefix(): string {
  const env = (
    import.meta as ImportMeta & { env?: { PROD?: boolean; VITE_LOCODE_API_PREFIX?: string } }
  ).env;
  const configuredPrefix = env?.VITE_LOCODE_API_PREFIX?.trim();
  if (configuredPrefix) return configuredPrefix.replace(/\/$/, '');
  return env?.PROD ? '/locode2/api' : '/apis/locode';
}

function createLogoFile(
  tenant: AdminTenantDraft | AdminTenantRow | null,
  fallbackToDefault = false,
): UploadFile | undefined {
  const fileId = tenant?.logoFileId?.trim();
  const previewUrl = tenant?.logoPreviewUrl?.trim();
  const resolvedPreviewUrl = previewUrl || getTenantLogoPreviewUrl(fileId) || centitIcon;
  if (!fileId && !fallbackToDefault) {
    return undefined;
  }
  return {
    uid: fileId || 'tenant-default-logo',
    name: fileId || 'default-logo',
    status: 'done',
    url: resolvedPreviewUrl,
    thumbUrl: resolvedPreviewUrl,
  };
}

function createDraftTenant(): AdminTenantDraft {
  const draftId = `tenant-new-${Date.now().toString(36)}`;
  return {
    draftId,
    topUnit: '',
    tenantName: adminText('newTenant'),
    tenantStatus: 'T',
    ownUser: '',
    ownerName: '',
    appNumberLimit: 1,
    serviceNumberLimit: 1,
    userNumberLimit: 1,
    unitNumberLimit: 1,
    fileSpaceLimit: 1,
    tenantDesc: '',
    remarks: '',
    raw: {},
    isNew: true,
  };
}

function cloneTenantForEdit(tenant: AdminTenantRow): AdminTenantDraft {
  return {
    ...tenant,
    draftId: `tenant-edit-${tenant.topUnit}`,
    tenantDesc: tenant.tenantDesc || tenant.remarks || '',
    isNew: false,
  };
}

function toTenantFormValues(tenant: AdminTenantDraft | AdminTenantRow): AdminTenantFormValues {
  return {
    tenantName: tenant.tenantName,
    ownUser: tenant.ownUser,
    logoFileId: tenant.logoFileId,
    tenantDesc: tenant.tenantDesc || tenant.remarks,
    appNumberLimit: tenant.appNumberLimit,
    serviceNumberLimit: tenant.serviceNumberLimit,
    userNumberLimit: tenant.userNumberLimit,
    unitNumberLimit: tenant.unitNumberLimit,
    fileSpaceLimit: tenant.fileSpaceLimit,
  };
}

export function AdminTenantView({ pageModule, pluginContext }: AdminTenantViewProps) {
  const locale = useAdminLocale();
  const { message: messageApi } = App.useApp();
  const [draftFilters, setDraftFilters] = useState<AdminTenantFilters>(EMPTY_FILTERS);
  const [filters, setFilters] = useState<AdminTenantFilters>(EMPTY_FILTERS);
  const [pagination, setPagination] = useState<AdminListPaginationState>(INITIAL_PAGINATION);
  const [tenants, setTenants] = useState<AdminTenantRow[]>([]);
  const [total, setTotal] = useState(0);
  const [selectedId, setSelectedId] = useState('');
  const [listLoading, setListLoading] = useState(false);
  const [formSaving, setFormSaving] = useState(false);
  const [logoUploadState, setLogoUploadState] = useState<{
    fileList: UploadFile[];
    uploading: boolean;
  }>({
    fileList: [],
    uploading: false,
  });
  const [draft, setDraft] = useState<AdminTenantDraft | null>(null);
  const [detailForm] = Form.useForm<AdminTenantFormValues>();
  useLocaleFormErrors(detailForm);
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
    [locale, tenants, selectedId],
  );
  const activeTenant = draft ?? selectedTenant;
  const isEditing = Boolean(draft);
  const activeFormValues = activeTenant ? toTenantFormValues(activeTenant) : undefined;
  const activeFormSourceKey = draft ? draft.draftId : (selectedTenant?.topUnit ?? '');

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
          notifyWarning(result.reason ?? adminText('failedToLoadTenants'));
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
        setDraft(null);
        listLoadedKeyRef.current = requestKey;
      } catch (error) {
        notifyError(error instanceof Error ? error.message : adminText('failedToLoadTenants'));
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

  const loadTenantDetail = useCallback(
    async (topUnit: string) => {
      if (!topUnit) return;
      const result = await invoke('detail', { record: { topUnit } });
      if (!result.ok) {
        notifyWarning(result.reason ?? adminText('failedToLoadTenantDetails'));
        return;
      }
      const detail = normalizeTenant(unwrapPayload(result.data));
      if (!detail) return;
      setTenants((previous) =>
        previous.map((tenant) => (tenant.topUnit === topUnit ? { ...tenant, ...detail } : tenant)),
      );
    },
    [invoke, notifyWarning],
  );

  useEffect(() => {
    const previewUrls = tenants
      .map((tenant) => tenant.logoPreviewUrl)
      .filter((url): url is string => Boolean(url));
    return () => {
      previewUrls.forEach(revokeBlobUrl);
    };
  }, [tenants]);

  useEffect(() => {
    const previewUrls = logoUploadState.fileList.flatMap((file) =>
      [file.url, file.thumbUrl].filter((url): url is string => typeof url === 'string'),
    );
    return () => {
      previewUrls.forEach(revokeBlobUrl);
    };
  }, [logoUploadState.fileList]);

  useEffect(() => {
    if (!activeFormSourceKey || !activeFormValues) return;
    detailForm.setFieldsValue(activeFormValues);
    setLogoUploadState({ fileList: [], uploading: false });
  }, [activeFormSourceKey, detailForm]);

  useEffect(() => {
    if (isEditing) return;
    setLogoUploadState({ fileList: [], uploading: false });
  }, [isEditing, selectedId]);

  useEffect(() => {
    if (draft || !selectedId) return;
    void loadTenantDetail(selectedId);
  }, [draft, loadTenantDetail, selectedId]);

  const openCreate = useCallback(() => {
    setDraft(createDraftTenant());
  }, []);

  const openEdit = useCallback(() => {
    if (!selectedTenant) return;
    setDraft(cloneTenantForEdit(selectedTenant));
  }, [selectedTenant]);

  const cancelDraft = useCallback(() => {
    setDraft(null);
    if (selectedTenant) {
      detailForm.setFieldsValue(toTenantFormValues(selectedTenant));
    }
  }, [detailForm, selectedTenant]);

  const saveDraft = useCallback(async () => {
    if (!draft || formSaving) return;
    const values = await detailForm.validateFields();
    const record = {
      ...values,
      tenantName: String(values.tenantName ?? '').trim(),
      ownUser: String(values.ownUser ?? '').trim(),
      logoFileId: String(values.logoFileId ?? '').trim(),
      tenantDesc: String(values.tenantDesc ?? '').trim(),
      appNumberLimit: values.appNumberLimit,
      serviceNumberLimit: values.serviceNumberLimit,
      userNumberLimit: values.userNumberLimit,
      unitNumberLimit: values.unitNumberLimit,
      fileSpaceLimit: values.fileSpaceLimit,
      ...(draft.isNew ? {} : { topUnit: draft.topUnit }),
    };
    setFormSaving(true);
    try {
      const result = await invoke(draft.isNew ? 'create' : 'update', { record });
      if (!result.ok) {
        notifyError(
          result.reason ??
            (draft.isNew
              ? adminText('failedToCreateNewTenant')
              : adminText('failedToUpdateTheTenant')),
        );
        return;
      }
      if (!draft.isNew) {
        const quotaResult = await invoke('configTenantQuota', { record });
        if (!quotaResult.ok) {
          notifyError(quotaResult.reason ?? adminText('failedToSaveResourceQuotas'));
          return;
        }
      }
      notifySuccess(
        result.reason ?? (draft.isNew ? adminText('newTenantCreated') : adminText('updated')),
      );
      setLogoUploadState({ fileList: [], uploading: false });
      setDraft(null);
      if (!draft.isNew) {
        setSelectedId(draft.topUnit);
      }
      await loadTenants(filters, pagination, true);
    } finally {
      setFormSaving(false);
    }
  }, [
    detailForm,
    draft,
    filters,
    formSaving,
    invoke,
    loadTenants,
    notifyError,
    notifySuccess,
    pagination,
  ]);

  const uploadLogo = useCallback(
    async (file: File) => {
      setLogoUploadState((previous) => ({ ...previous, uploading: true }));
      try {
        const result = await invoke('uploadLogo', {
          file,
          fileName: file.name,
          applicationId: 'locode',
        });
        if (!result.ok) {
          throw createDisplayError(() => result.reason ?? adminText('uploadFailed'));
        }
        const nextFile = normalizeUploadFile(result.data, file.name, file);
        if (!nextFile) {
          throw createDisplayError(() => adminText('theUploadResultDoesNotContainFileInformation'));
        }
        detailForm.setFieldValue('logoFileId', nextFile.uid);
        setDraft((previous) =>
          previous
            ? {
                ...previous,
                logoFileId: nextFile.uid,
                logoPreviewUrl:
                  (typeof nextFile.thumbUrl === 'string' && nextFile.thumbUrl) ||
                  (typeof nextFile.url === 'string' && nextFile.url) ||
                  previous.logoPreviewUrl,
              }
            : previous,
        );
        setLogoUploadState({ fileList: [nextFile], uploading: false });
        notifySuccess(result.reason ?? adminText('uploaded'));
      } catch (error) {
        setLogoUploadState((previous) => ({ ...previous, uploading: false }));
        notifyError(error instanceof Error ? error.message : adminText('uploadFailed'));
        throw error;
      }
    },
    [detailForm, invoke, notifyError, notifySuccess],
  );

  const removeLogo = useCallback(() => {
    detailForm.setFieldValue('logoFileId', '');
    setDraft((previous) =>
      previous ? { ...previous, logoFileId: '', logoPreviewUrl: '' } : previous,
    );
    setLogoUploadState({ fileList: [], uploading: false });
  }, [detailForm]);

  const copyTenantCode = useCallback(async (topUnit: string) => {
    await copyAdminText({
      value: topUnit,
    });
  }, []);

  const deleteTenant = useCallback(
    async (tenant: AdminTenantRow) => {
      setListLoading(true);
      try {
        const result = await invoke('delete', {
          record: { topUnit: tenant.topUnit },
        });
        if (!result.ok) {
          notifyError(result.reason ?? adminText('deleteFailed'));
          return;
        }
        notifySuccess(result.reason ?? adminText('deleted2'));
        if (tenant.topUnit === selectedId) {
          setDraft(null);
        }
        await loadTenants(filters, pagination, true);
      } finally {
        setListLoading(false);
      }
    },
    [filters, invoke, loadTenants, notifyError, notifySuccess, pagination, selectedId],
  );

  const tableColumns = useMemo<TableColumnsType<AdminTenantRow>>(
    () => [
      {
        get title() {
          return adminText('logo');
        },
        key: 'logo',
        width: 45,
        render: (_, tenant) => (
          <img
            className="app-catalog-table__logo"
            src={tenant.logoPreviewUrl || getTenantLogoPreviewUrl(tenant.logoFileId) || centitIcon}
            alt=""
            onError={(event) => {
              if (event.currentTarget.src === centitIcon) {
                return;
              }
              event.currentTarget.src = centitIcon;
            }}
          />
        ),
      },
      {
        title: adminText('code'),
        dataIndex: 'topUnit',
        key: 'topUnit',
        width: '26%',
        ellipsis: true,
        render: (value: string) => (
          <span className="admin-list-code-cell">
            <span className="admin-list-code-text" title={value}>
              {value || '-'}
            </span>
            {value ? (
              <Tooltip title={getAdminCopyTooltip(adminText('tenantCode'))}>
                <Button
                  size="small"
                  className="admin-icon-button"
                  icon={<Copy size={12} />}
                  onClick={(event) => {
                    event.stopPropagation();
                    void copyTenantCode(value);
                  }}
                />
              </Tooltip>
            ) : null}
          </span>
        ),
      },
      {
        title: adminText('name'),
        dataIndex: 'tenantName',
        key: 'tenantName',
        ellipsis: true,
        render: (value: string) => value || '-',
      },
      {
        title: adminText('status'),
        dataIndex: 'tenantStatus',
        key: 'tenantStatus',
        width: 64,
        render: (value: string) => {
          const s = tenantStatusTag(value);
          return <Tag color={s.color}>{s.text}</Tag>;
        },
      },
      {
        title: adminText('operations'),
        key: 'actions',
        width: 50,
        className: 'admin-table__actions-cell',
        render: (_, row) => (
          <span className="admin-table__actions">
            <Tooltip title={adminText('deleteTenant')}>
              <Popconfirm
                title={adminText('deleteTenantConfirm', {
                  name: row.tenantName || row.topUnit || '',
                })}
                onConfirm={() => void deleteTenant(row)}
              >
                <Button
                  size="small"
                  danger
                  className="admin-icon-button admin-icon-button--danger"
                  onClick={(event) => event.stopPropagation()}
                >
                  <Trash2 size={14} />
                </Button>
              </Popconfirm>
            </Tooltip>
          </span>
        ),
      },
    ],
    [locale, copyTenantCode, deleteTenant],
  );

  return (
    <section className="admin-page admin-management-page">
      <ResizableSplitPane>
        <div className="admin-catalog-list">
          <div className="admin-section-title">
            <span>{adminText('tenantList')}</span>
            <div className="admin-menu-tools">
              <Tooltip title={adminText('newTenant')}>
                <Button size="small" className="admin-icon-button" onClick={openCreate}>
                  <Plus size={14} />
                </Button>
              </Tooltip>
            </div>
          </div>

          <div className="admin-params-list">
            <Input
              allowClear
              size="small"
              placeholder={adminText('enterTenantName')}
              value={draftFilters.tenantName}
              onChange={(event) => setDraftFilters({ tenantName: getAdminInputEventValue(event) })}
              onPressEnter={applyFilters}
            />
            <div className="admin-params__actions">
              <Button
                size="small"
                type="primary"
                icon={<Search size={14} />}
                onClick={applyFilters}
              >
                {adminText('search')}
              </Button>
              <Button size="small" icon={<RefreshCw size={14} />} onClick={resetFilters}>
                {adminText('reset')}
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
                locale={{ emptyText: listLoading ? adminText('loading') : adminText('noTenants') }}
                rowClassName={(record) =>
                  !draft && record.topUnit === selectedId ? 'admin-table__row--selected' : ''
                }
                onRow={(record) => ({
                  onClick: () => {
                    setSelectedId(record.topUnit);
                    setDraft(null);
                  },
                })}
              />
            )}
          </AdminPaginatedBlock>
        </div>

        <div className="admin-detail-panel">
          <div className="admin-detail-summary">
            {activeTenant ? (
              <div className="admin-detail-summary__headline">
                <span className="admin-detail-summary__title">
                  {activeTenant.tenantName || adminText('unnamedTenant')}
                </span>
                <div className="admin-detail-summary__tools">
                  {isEditing ? (
                    <>
                      <Tooltip title={adminText('save')}>
                        <Button
                          size="small"
                          className="admin-icon-button"
                          onClick={() => void saveDraft()}
                          disabled={formSaving}
                        >
                          <Check size={14} />
                        </Button>
                      </Tooltip>
                      <Tooltip title={adminText('cancelEditing')}>
                        <Button
                          size="small"
                          className="admin-icon-button admin-icon-button--danger"
                          onClick={cancelDraft}
                          disabled={formSaving}
                        >
                          <X size={14} />
                        </Button>
                      </Tooltip>
                    </>
                  ) : (
                    <>
                      <Tooltip title={adminText('editTenant')}>
                        <Button size="small" className="admin-icon-button" onClick={openEdit}>
                          <Pencil size={14} />
                        </Button>
                      </Tooltip>
                    </>
                  )}
                </div>
              </div>
            ) : (
              <span className="admin-detail-summary__empty">{adminText('noTenantSelected')}</span>
            )}
          </div>

          {activeTenant ? (
            <div className="admin-detail-content">
              <Form
                form={detailForm}
                layout="vertical"
                className={`admin-form--compact${isEditing ? '' : ' admin-form--readonly'}`}
                {...(activeFormValues ? { initialValues: activeFormValues } : {})}
                onValuesChange={(_changedValues, allValues: AdminTenantFormValues) => {
                  if (!draft) return;
                  setDraft({
                    ...draft,
                    tenantName: allValues.tenantName ?? draft.tenantName,
                    ownUser: allValues.ownUser ?? '',
                    logoFileId: allValues.logoFileId ?? '',
                    tenantDesc: allValues.tenantDesc ?? '',
                    appNumberLimit: allValues.appNumberLimit,
                    serviceNumberLimit: allValues.serviceNumberLimit,
                    userNumberLimit: allValues.userNumberLimit,
                    unitNumberLimit: allValues.unitNumberLimit,
                    fileSpaceLimit: allValues.fileSpaceLimit,
                  });
                }}
              >
                <div className="admin-form__grid">
                  {isEditing || activeTenant ? (
                    <Form.Item {...(isEditing ? { name: 'logoFileId' } : {})}>
                      <AdminUploadBlock
                        defaultFile={createLogoFile(activeTenant, !isEditing)}
                        fileList={logoUploadState.fileList}
                        uploading={isEditing ? logoUploadState.uploading : true}
                        onUpload={isEditing ? uploadLogo : async () => {}}
                        onRemove={isEditing ? removeLogo : undefined}
                        variant="image"
                        maxSizeMb={5}
                        triggerLabel={adminText('uploadLogo')}
                      />
                    </Form.Item>
                  ) : null}
                  <div className="admin-form__grid__cols__3">
                    <Form.Item label={adminText('code')}>
                      <Input
                        size="small"
                        className="admin-form__control admin-form__control--input admin-form__control--readonly"
                        value={
                          activeTenant.topUnit ||
                          (isEditing ? adminText('generatedAfterSaving') : '-')
                        }
                        readOnly
                      />
                    </Form.Item>
                    <Form.Item
                      name="tenantName"
                      label={adminText('name')}
                      rules={[{ required: true, message: adminText('enterTenantName') }]}
                    >
                      <Input
                        size="small"
                        className={`admin-form__control admin-form__control--input${isEditing ? '' : ' admin-form__control--readonly'}`}
                        placeholder={adminText('enterTenantName')}
                        readOnly={!isEditing}
                      />
                    </Form.Item>
                    {isEditing ? (
                      <Form.Item
                        name="ownUser"
                        label={adminText('owner')}
                        rules={[{ required: true, message: adminText('selectAnOwner') }]}
                      >
                        <AdminUsersBlock
                          pageModule={pageModule}
                          pluginContext={pluginContext}
                          className="admin-form__control admin-form__control--select"
                          size="small"
                        />
                      </Form.Item>
                    ) : (
                      <Form.Item label={adminText('owner')}>
                        <Input
                          size="small"
                          className="admin-form__control admin-form__control--input admin-form__control--readonly"
                          value={activeTenant.ownerName || activeTenant.ownUser || '-'}
                          readOnly
                        />
                      </Form.Item>
                    )}
                    <Form.Item
                      name="appNumberLimit"
                      label={adminText('applicationCount')}
                      rules={
                        isEditing
                          ? [{ required: true, message: adminText('enterTheApplicationLimit') }]
                          : []
                      }
                    >
                      {isEditing ? (
                        <InputNumber
                          min={1}
                          size="small"
                          className="admin-form__control admin-form__control--number"
                        />
                      ) : (
                        <Input
                          size="small"
                          className="admin-form__control admin-form__control--input admin-form__control--readonly"
                          value={formatUsage(activeTenant.appCount, activeTenant.appNumberLimit)}
                          readOnly
                        />
                      )}
                    </Form.Item>
                    <Form.Item
                      name="serviceNumberLimit"
                      label={adminText('databases')}
                      rules={
                        isEditing
                          ? [{ required: true, message: adminText('enterTheDatabaseLimit') }]
                          : []
                      }
                    >
                      {isEditing ? (
                        <InputNumber
                          min={1}
                          size="small"
                          className="admin-form__control admin-form__control--number"
                        />
                      ) : (
                        <Input
                          size="small"
                          className="admin-form__control admin-form__control--input admin-form__control--readonly"
                          value={formatUsage(
                            activeTenant.serviceCount,
                            activeTenant.serviceNumberLimit,
                          )}
                          readOnly
                        />
                      )}
                    </Form.Item>
                    <Form.Item
                      name="userNumberLimit"
                      label={adminText('userCount')}
                      rules={
                        isEditing
                          ? [{ required: true, message: adminText('enterTheUserLimit') }]
                          : []
                      }
                    >
                      {isEditing ? (
                        <InputNumber
                          min={1}
                          size="small"
                          className="admin-form__control admin-form__control--number"
                        />
                      ) : (
                        <Input
                          size="small"
                          className="admin-form__control admin-form__control--input admin-form__control--readonly"
                          value={formatUsage(activeTenant.userCount, activeTenant.userNumberLimit)}
                          readOnly
                        />
                      )}
                    </Form.Item>
                    <Form.Item
                      name="unitNumberLimit"
                      label={adminText('organizationCount')}
                      rules={
                        isEditing
                          ? [{ required: true, message: adminText('enterTheOrganizationLimit') }]
                          : []
                      }
                    >
                      {isEditing ? (
                        <InputNumber
                          min={1}
                          size="small"
                          className="admin-form__control admin-form__control--number"
                        />
                      ) : (
                        <Input
                          size="small"
                          className="admin-form__control admin-form__control--input admin-form__control--readonly"
                          value={formatUsage(activeTenant.unitCount, activeTenant.unitNumberLimit)}
                          readOnly
                        />
                      )}
                    </Form.Item>
                    <Form.Item
                      name="fileSpaceLimit"
                      label={adminText('fileStorage')}
                      rules={
                        isEditing
                          ? [{ required: true, message: adminText('enterTheFileStorageLimit') }]
                          : []
                      }
                    >
                      {isEditing ? (
                        <InputNumber
                          min={1}
                          size="small"
                          className="admin-form__control admin-form__control--number"
                        />
                      ) : (
                        <Input
                          size="small"
                          className="admin-form__control admin-form__control--input admin-form__control--readonly"
                          value={activeTenant.fileSpaceLimit ?? '-'}
                          readOnly
                        />
                      )}
                    </Form.Item>
                  </div>
                  <Form.Item name="tenantDesc" label={adminText('description')}>
                    <Input.TextArea
                      className={`admin-form__control admin-form__control--textarea${isEditing ? '' : ' admin-form__control--readonly'}`}
                      placeholder={adminText('enterADescription')}
                      rows={3}
                      readOnly={!isEditing}
                      autoSize={{ minRows: 3, maxRows: 6 }}
                    />
                  </Form.Item>
                </div>
              </Form>
            </div>
          ) : (
            <div className="admin-empty">{adminText('selectATenantOnTheLeft')}</div>
          )}
        </div>
      </ResizableSplitPane>
    </section>
  );
}
