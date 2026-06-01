import { App, Button, Form, Input, Modal, Select, Tooltip, Upload, type UploadFile } from 'antd';
import { Check, Copy, Database, Link2Off, Pencil, Plus, RefreshCw, Search, X } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { invokeAdminHostAction } from '../admin-host';
import type {
  AdminApplicationFilters,
  AdminApplicationOption,
  AdminApplicationResourceRow,
  AdminApplicationRow,
  AdminApplicationViewProps,
  AdminHostAction,
  AdminPageListData,
} from '../types';
import { AdminSplitPane } from './AdminSplitPane';
import centitIcon from '../assets/centit_icon.png';
import '../styles/admin-split-pane.css';
import '../styles/admin-dictionary-view.css';
import '../styles/admin-application-view.css';

const EMPTY_FILTERS: AdminApplicationFilters = { appName: '' };

type ApplicationFormValues = {
  appName: string;
  projectManager: string;
  applicationId?: string | undefined;
  logoFileId?: string | undefined;
};

type LogoUploadState = {
  fileList: UploadFile[];
  uploading: boolean;
};

type ManagerDraft = {
  projectManager: string;
};

type PullResourceType = 'database' | 'dictionary';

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

function normalizeApplication(value: unknown): AdminApplicationRow | undefined {
  if (!isRecord(value)) return undefined;
  const applicationId = pickString(value, 'applicationId').trim();
  const appName = pickString(value, 'appName').trim();
  if (!applicationId && !appName) return undefined;
  return {
    applicationId,
    appName,
    creatorName: pickString(value, 'creatorName'),
    createTime: pickString(value, 'createTime'),
    projectManager: pickString(value, 'projectManager'),
    projectManagerName: pickString(value, 'projectManagerName') || pickString(value, 'managerName'),
    managerName: pickString(value, 'managerName'),
    topUnit: pickString(value, 'topUnit'),
    logoFileId: pickString(value, 'logoFileId'),
    logoPreviewUrl: pickString(value, 'logoPreviewUrl'),
    raw: { ...value },
  };
}

function normalizeResource(value: unknown, index: number): AdminApplicationResourceRow | undefined {
  if (!isRecord(value)) return undefined;
  const serviceId = pickString(value, 'serviceId');
  const catalogCode = pickString(value, 'catalogCode');
  const resourceId = pickString(value, 'resourceId') || serviceId || catalogCode;
  if (!resourceId) return undefined;
  return {
    id: resourceId || `resource-${index}`,
    applicationId: pickString(value, 'applicationId'),
    resourceId,
    serviceId,
    serviceName: pickString(value, 'serviceName'),
    serviceUrl: pickString(value, 'serviceUrl'),
    serviceType: pickString(value, 'serviceType'),
    catalogCode,
    catalogName: pickString(value, 'catalogName'),
    catalogDesc: pickString(value, 'catalogDesc'),
    allotTime: pickString(value, 'allotTime'),
    allotUser: pickString(value, 'allotUser'),
    raw: { ...value },
  };
}

function normalizeOptions(value: unknown, type: PullResourceType): AdminApplicationOption[] {
  return extractRows(value)
    .map((row): AdminApplicationOption | undefined => {
      const nextValue =
        type === 'database'
          ? pickString(row, 'serviceId') || pickString(row, 'resourceId')
          : pickString(row, 'catalogCode') || pickString(row, 'resourceId');
      if (!nextValue) return undefined;
      const label =
        type === 'database'
          ? pickString(row, 'serviceName') || nextValue
          : pickString(row, 'catalogName') || nextValue;
      return { value: nextValue, label, raw: row };
    })
    .filter((option): option is AdminApplicationOption => Boolean(option));
}

function normalizeUserOptions(value: unknown): AdminApplicationOption[] {
  const payload = unwrapPayload(value);
  const rows = Array.isArray(payload) ? payload.filter(isRecord) : extractRows(value);
  return rows
    .map((row): AdminApplicationOption | undefined => {
      const userCode = pickString(row, 'userCode');
      if (!userCode) return undefined;
      const userName = pickString(row, 'userName');
      const loginName = pickString(row, 'loginName');
      const primaryLabel = userName || loginName || userCode;
      const suffix = loginName || userCode;
      return {
        value: userCode,
        label: `${primaryLabel} (${suffix})`,
        raw: row,
      };
    })
    .filter((option): option is AdminApplicationOption => Boolean(option));
}

function buildListQuery(filters: AdminApplicationFilters): Record<string, string> {
  return filters.appName.trim() ? { appName: filters.appName.trim() } : {};
}

function normalizeUploadFile(payload: unknown, fallbackName: string): UploadFile | undefined {
  const record = unwrapPayload(payload);
  if (!isRecord(record)) return undefined;
  const fileId = pickString(record, 'fileId').trim();
  if (!fileId) return undefined;
  const previewUrl = pickString(record, 'previewUrl').trim();
  return {
    uid: fileId,
    name: pickString(record, 'fileName').trim() || fallbackName || fileId,
    status: 'done',
    url: previewUrl || centitIcon,
    thumbUrl: previewUrl || centitIcon,
  };
}

export function AdminApplicationView({ pageModule, pluginContext }: AdminApplicationViewProps) {
  const { message: messageApi } = App.useApp();
  const [draftFilters, setDraftFilters] = useState<AdminApplicationFilters>(EMPTY_FILTERS);
  const [filters, setFilters] = useState<AdminApplicationFilters>(EMPTY_FILTERS);
  const [applications, setApplications] = useState<AdminApplicationRow[]>([]);
  const [total, setTotal] = useState(0);
  const [selectedId, setSelectedId] = useState('');
  const [listLoading, setListLoading] = useState(false);
  const [resourceLoading, setResourceLoading] = useState(false);
  const [resourceSaving, setResourceSaving] = useState(false);
  const [createOpen, setCreateOpen] = useState(false);
  const [createSaving, setCreateSaving] = useState(false);
  const [pullType, setPullType] = useState<PullResourceType>('database');
  const [pullOpen, setPullOpen] = useState(false);
  const [pullOptions, setPullOptions] = useState<AdminApplicationOption[]>([]);
  const [pullValue, setPullValue] = useState<string>();
  const [managerOptions, setManagerOptions] = useState<AdminApplicationOption[]>([]);
  const [managerOptionsLoading, setManagerOptionsLoading] = useState(false);
  const [serviceRows, setServiceRows] = useState<AdminApplicationResourceRow[]>([]);
  const [dictionaryRows, setDictionaryRows] = useState<AdminApplicationResourceRow[]>([]);
  const [managerDraft, setManagerDraft] = useState<ManagerDraft | null>(null);
  const [logoUploadState, setLogoUploadState] = useState<LogoUploadState>({
    fileList: [],
    uploading: false,
  });
  const [createForm] = Form.useForm<ApplicationFormValues>();
  const applicationsLoadedRef = useRef(false);
  const pageModuleRef = useRef(pageModule);
  const pluginContextRef = useRef(pluginContext);
  const messageApiRef = useRef(messageApi);
  pageModuleRef.current = pageModule;
  pluginContextRef.current = pluginContext;
  messageApiRef.current = messageApi;

  const selectedApp = useMemo(
    () => applications.find((item) => item.applicationId === selectedId) ?? null,
    [applications, selectedId],
  );

  const invoke = useCallback(async (action: AdminHostAction, params?: Record<string, unknown>) => {
    return await invokeAdminHostAction(
      pluginContextRef.current,
      pageModuleRef.current,
      action,
      params,
    );
  }, []);

  const notifySuccess = useCallback((message: string) => {
    void messageApiRef.current.success(message);
  }, []);

  const notifyWarning = useCallback((message: string) => {
    void messageApiRef.current.warning(message);
  }, []);

  const notifyError = useCallback((message: string) => {
    void messageApiRef.current.error(message);
  }, []);

  const loadResources = useCallback(
    async (app: AdminApplicationRow) => {
      setResourceLoading(true);
      try {
        const [services, dictionaries, manager] = await Promise.all([
          invoke('listServices', { applicationId: app.applicationId }),
          invoke('listDictionaries', { applicationId: app.applicationId }),
          invoke('detail', { applicationId: app.applicationId, record: app.raw ?? app }),
        ]);

        if (!services.ok) notifyWarning(services.reason ?? '资源配置读取失败。');
        if (!dictionaries.ok) notifyWarning(dictionaries.reason ?? '字典配置读取失败。');

        setServiceRows(
          extractRows(services.data)
            .map(normalizeResource)
            .filter((row): row is AdminApplicationResourceRow => Boolean(row)),
        );
        setDictionaryRows(
          extractRows(dictionaries.data)
            .map(normalizeResource)
            .filter((row): row is AdminApplicationResourceRow => Boolean(row)),
        );

        const managerData = unwrapPayload(manager.data);
        const managerRecord = isRecord(managerData) ? managerData : {};
        const nextManagerCode =
          pickString(managerRecord, 'userCode') ||
          app.projectManager ||
          pickString(app.raw, 'projectManager');
        const nextManagerName =
          pickString(managerRecord, 'userName') ||
          app.projectManagerName ||
          app.managerName ||
          pickString(app.raw, 'managerName');
        setManagerDraft({
          projectManager: nextManagerCode,
        });
        setManagerOptions((previous) => {
          if (!nextManagerCode) return previous;
          if (previous.some((item) => item.value === nextManagerCode)) return previous;
          return [
            {
              value: nextManagerCode,
              label: `${nextManagerName || nextManagerCode} (${nextManagerCode})`,
            },
            ...previous,
          ];
        });
      } catch (error) {
        notifyError(error instanceof Error ? error.message : '资源分配读取失败。');
      } finally {
        setResourceLoading(false);
      }
    },
    [invoke, notifyError, notifyWarning],
  );

  const loadApplications = useCallback(
    async (nextFilters: AdminApplicationFilters) => {
      setListLoading(true);
      try {
        const result = await invoke('list', { query: buildListQuery(nextFilters) });
        if (!result.ok) {
          notifyWarning(result.reason ?? '应用列表读取失败。');
          setApplications([]);
          setTotal(0);
          setSelectedId('');
          setServiceRows([]);
          setDictionaryRows([]);
          setManagerDraft(null);
          return;
        }
        const rows = extractListDataRows(result.data)
          .map(normalizeApplication)
          .filter((row): row is AdminApplicationRow => Boolean(row));
        setApplications(rows);
        setTotal(
          extractListTotal(result.data as AdminPageListData | Record<string, unknown>, rows.length),
        );
        setSelectedId((previous) => {
          if (rows.some((item) => item.applicationId === previous)) return previous;
          return rows[0]?.applicationId ?? '';
        });
      } catch (error) {
        notifyError(error instanceof Error ? error.message : '应用列表读取失败。');
      } finally {
        setListLoading(false);
      }
    },
    [invoke, notifyError, notifyWarning],
  );

  useEffect(() => {
    if (applicationsLoadedRef.current) return;
    applicationsLoadedRef.current = true;
    void loadApplications(filters);
  }, [filters, loadApplications]);

  useEffect(() => {
    if (!selectedApp) {
      setServiceRows([]);
      setDictionaryRows([]);
      setManagerDraft(null);
      return;
    }
    void loadResources(selectedApp);
  }, [loadResources, selectedApp]);

  const resetCreateModal = useCallback(() => {
    setCreateOpen(false);
    createForm.resetFields();
    setLogoUploadState({ fileList: [], uploading: false });
  }, [createForm]);

  const submitCreate = useCallback(async () => {
    const values = await createForm.validateFields();
    setCreateSaving(true);
    try {
      const result = await invoke('create', { record: values });
      if (!result.ok) {
        notifyError(result.reason ?? '新建应用失败。');
        return;
      }
      notifySuccess(result.reason ?? '新建应用成功。');
      resetCreateModal();
      await loadApplications(filters);
    } finally {
      setCreateSaving(false);
    }
  }, [filters, invoke, loadApplications, notifyError, notifySuccess, resetCreateModal]);

  const copyApplicationId = useCallback(async () => {
    if (!selectedApp?.applicationId) return;
    try {
      await navigator.clipboard.writeText(selectedApp.applicationId);
      notifySuccess('应用 ID 已复制。');
    } catch {
      notifyWarning('当前环境不支持复制。');
    }
  }, [notifySuccess, notifyWarning, selectedApp?.applicationId]);

  const saveManager = useCallback(async () => {
    if (!selectedApp || !managerDraft?.projectManager.trim()) {
      notifyWarning('请输入项目经理用户代码。');
      return;
    }
    setResourceSaving(true);
    try {
      const result = await invoke('changeManager', {
        applicationId: selectedApp.applicationId,
        newManagerId: managerDraft.projectManager.trim(),
      });
      if (!result.ok) {
        notifyError(result.reason ?? '更换项目经理失败。');
        return;
      }
      notifySuccess(result.reason ?? '更换成功。');
      await loadApplications(filters);
    } finally {
      setResourceSaving(false);
    }
  }, [
    filters,
    invoke,
    loadApplications,
    managerDraft,
    notifyError,
    notifySuccess,
    notifyWarning,
    selectedApp,
  ]);

  const loadManagerOptions = useCallback(
    async (keyword = '') => {
      const result = await invoke('listUserOptions', { keyword });
      if (!result.ok) {
        notifyWarning(result.reason ?? '用户列表读取失败。');
        return;
      }
      const options = normalizeUserOptions(result.data);
      setManagerOptions((previous) => {
        const preserved = previous.filter(
          (item) =>
            item.value === managerDraft?.projectManager &&
            !options.some((option) => option.value === item.value),
        );
        return [...preserved, ...options];
      });
    },
    [invoke, managerDraft?.projectManager, notifyWarning],
  );

  const handleManagerSearch = useCallback(
    async (keyword: string) => {
      setManagerOptionsLoading(true);
      try {
        await loadManagerOptions(keyword);
      } finally {
        setManagerOptionsLoading(false);
      }
    },
    [loadManagerOptions],
  );

  const mergeManagerOption = useCallback((value: string) => {
    const nextValue = value.trim();
    if (!nextValue) return;
    setManagerOptions((previous) => {
      if (previous.some((item) => item.value === nextValue)) return previous;
      return [{ value: nextValue, label: nextValue }, ...previous];
    });
  }, []);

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
          throw new Error(result.reason ?? '上传失败。');
        }
        const nextFile = normalizeUploadFile(result.data, file.name);
        if (!nextFile) {
          throw new Error('上传结果缺少文件信息。');
        }
        createForm.setFieldValue('logoFileId', nextFile.uid);
        setLogoUploadState({ fileList: [nextFile], uploading: false });
        notifySuccess(result.reason ?? '上传成功。');
      } catch (error) {
        setLogoUploadState((previous) => ({ ...previous, uploading: false }));
        notifyError(error instanceof Error ? error.message : '上传失败。');
        throw error;
      }
    },
    [createForm, invoke, notifyError, notifySuccess],
  );

  const openPull = useCallback(
    async (type: PullResourceType) => {
      if (!selectedApp) {
        notifyWarning('请先选择应用。');
        return;
      }
      setPullType(type);
      setPullValue(undefined);
      setPullOpen(true);
      const action = type === 'database' ? 'listResourceOptions' : 'listDictionaryOptions';
      const result = await invoke(action, {
        applicationId: selectedApp.applicationId,
        resourceType: type === 'database' ? '1' : '2',
      });
      if (!result.ok) {
        notifyWarning(result.reason ?? '可引入资源读取失败。');
        setPullOptions([]);
        return;
      }
      const used = new Set(
        (type === 'database' ? serviceRows : dictionaryRows).map((row) => row.resourceId),
      );
      setPullOptions(
        normalizeOptions(result.data, type).filter((option) => !used.has(option.value)),
      );
    },
    [dictionaryRows, invoke, notifyWarning, selectedApp, serviceRows],
  );

  const submitPull = useCallback(async () => {
    if (!selectedApp || !pullValue) return;
    setResourceSaving(true);
    try {
      const result = await invoke('addDispense', {
        applicationId: selectedApp.applicationId,
        resourceId: pullValue,
        resourceType: pullType === 'database' ? '1' : '2',
        associationType: 'W',
      });
      if (!result.ok) {
        notifyError(result.reason ?? '引入失败。');
        return;
      }
      notifySuccess(result.reason ?? '引入成功。');
      setPullOpen(false);
      await loadResources(selectedApp);
    } finally {
      setResourceSaving(false);
    }
  }, [invoke, loadResources, notifyError, notifySuccess, pullType, pullValue, selectedApp]);

  const removeDispense = useCallback(
    async (row: AdminApplicationResourceRow) => {
      if (!selectedApp) return;
      setResourceSaving(true);
      try {
        const result = await invoke('removeDispense', {
          applicationId: selectedApp.applicationId,
          resourceId: row.resourceId,
          record: row.raw ?? row,
        });
        if (!result.ok) {
          notifyError(result.reason ?? '解除关联失败。');
          return;
        }
        notifySuccess(result.reason ?? '解除成功。');
        await loadResources(selectedApp);
      } finally {
        setResourceSaving(false);
      }
    },
    [invoke, loadResources, notifyError, notifySuccess, selectedApp],
  );

  return (
    <section className="dictionary-page dictionary-management-page app-management-page">
      <AdminSplitPane defaultLeftWidth={420} minLeftWidth={360} minRightWidth={760}>
        <div className="dictionary-catalog-list app-catalog-list">
          <div className="dictionary-section-title">
            <span>应用列表</span>
            <div className="dictionary-menu-tools">
              <button
                type="button"
                className="dictionary-icon-button"
                onClick={() => {
                  createForm.resetFields();
                  setLogoUploadState({ fileList: [], uploading: false });
                  setCreateOpen(true);
                }}
              >
                <Plus size={13} />
              </button>
            </div>
          </div>

          <div className="dictionary-catalog-list__filters">
            <Input
              allowClear
              size="small"
              placeholder="请输入应用名称"
              value={draftFilters.appName}
              onChange={(event) => setDraftFilters({ appName: event.target.value })}
              onPressEnter={() => {
                setFilters(draftFilters);
                void loadApplications(draftFilters);
              }}
            />
            <div className="dictionary-catalog-list__filter-actions">
              <Button
                size="small"
                type="primary"
                icon={<Search size={14} />}
                onClick={() => {
                  setFilters(draftFilters);
                  void loadApplications(draftFilters);
                }}
              >
                搜索
              </Button>
              <Button
                size="small"
                icon={<RefreshCw size={14} />}
                onClick={() => {
                  setDraftFilters(EMPTY_FILTERS);
                  setFilters(EMPTY_FILTERS);
                  void loadApplications(EMPTY_FILTERS);
                }}
              >
                重置
              </Button>
            </div>
          </div>

          <div className="dictionary-catalog-table app-catalog-table">
            <div className="dictionary-catalog-table__head">
              <span>Logo</span>
              <span>应用名称</span>
              <span>项目经理</span>
            </div>
            <div className="dictionary-catalog-table__body">
              {applications.map((application) => {
                const selected = application.applicationId === selectedId;
                return (
                  <button
                    key={application.applicationId}
                    type="button"
                    className={`dictionary-catalog-table__row ${
                      selected ? 'dictionary-catalog-table__row--selected' : ''
                    }`}
                    onClick={() => setSelectedId(application.applicationId)}
                  >
                    <img
                      className="app-catalog-table__logo"
                      src={application.logoPreviewUrl || centitIcon}
                      alt=""
                      onError={(event) => {
                        if (event.currentTarget.src === centitIcon) {
                          return;
                        }
                        event.currentTarget.src = centitIcon;
                      }}
                    />
                    <span className="dictionary-catalog-table__name app-catalog-table__name">
                      <span>{application.appName || application.applicationId}</span>
                    </span>
                    <span>{application.projectManagerName || '-'}</span>
                  </button>
                );
              })}
              {!listLoading && applications.length === 0 ? (
                <div className="dictionary-empty">没有匹配的应用。</div>
              ) : null}
            </div>
          </div>
          <div className="app-catalog-list__footer">共 {total} 个应用</div>
        </div>

        <div className="dictionary-detail-panel app-detail-panel">
          <div className="dictionary-detail-summary">
            {selectedApp ? (
              <div className="dictionary-detail-summary__line">
                <span className="dictionary-detail-summary__name">{selectedApp.appName}</span>
                <span className="dictionary-detail-summary__id">{selectedApp.applicationId}</span>
                <button
                  type="button"
                  className="dictionary-icon-button"
                  onClick={() => void copyApplicationId()}
                >
                  <Copy size={13} />
                </button>
                <span className="dictionary-detail-summary__desc">
                  · 创建人：{selectedApp.creatorName || '-'}
                </span>
                <span className="dictionary-detail-summary__category">
                  创建时间：{selectedApp.createTime || '-'}
                </span>
              </div>
            ) : (
              <span className="dictionary-detail-summary__empty">暂无选中应用</span>
            )}
          </div>

          {selectedApp ? (
            <>
              <div className="dictionary-detail-toolbar app-detail-toolbar">
                <Select
                  size="small"
                  showSearch
                  allowClear={false}
                  className="app-detail-toolbar__manager"
                  placeholder="请选择项目经理"
                  optionFilterProp="label"
                  filterOption={false}
                  popupMatchSelectWidth={360}
                  value={managerDraft?.projectManager ?? ''}
                  options={managerOptions}
                  disabled={resourceLoading}
                  loading={managerOptionsLoading}
                  onOpenChange={(open) => {
                    if (open && managerOptions.length === 0) {
                      void handleManagerSearch('');
                    }
                  }}
                  onSearch={(value) => {
                    void handleManagerSearch(value);
                  }}
                  onChange={(value) =>
                    setManagerDraft((previous) => ({
                      projectManager: String(value ?? ''),
                      ...(previous ?? {}),
                    }))
                  }
                />
                <Button
                  size="small"
                  icon={<Pencil size={13} />}
                  loading={resourceSaving}
                  disabled={resourceLoading}
                  onClick={() => void saveManager()}
                >
                  更换项目经理
                </Button>
                <span className="app-detail-toolbar__current">
                  当前：{selectedApp.projectManagerName || selectedApp.managerName || '-'}
                </span>
              </div>

              <div className="app-resource-section">
                <div className="app-resource-section__header">
                  <span>资源配置</span>
                  <Button
                    size="small"
                    icon={<Plus size={13} />}
                    loading={resourceSaving}
                    disabled={resourceLoading}
                    onClick={() => void openPull('database')}
                  >
                    引入资源
                  </Button>
                </div>
                <div className="dictionary-detail-table app-resource-table">
                  <div className="dictionary-detail-table__head app-resource-table__head app-resource-table__head--service">
                    <span>名称</span>
                    <span>URL</span>
                    <span>类型</span>
                    <span>关联时间</span>
                    <span>分配人</span>
                    <span>操作</span>
                  </div>
                  <div className="dictionary-detail-table__body">
                    {serviceRows.map((row) => (
                      <div
                        key={row.id}
                        className="dictionary-detail-table__row app-resource-table__row app-resource-table__row--service"
                      >
                        <span>{row.serviceName || '-'}</span>
                        <span>{row.serviceUrl || '-'}</span>
                        <span>{row.serviceType || '-'}</span>
                        <span>{row.allotTime || '-'}</span>
                        <span>{row.allotUser || '-'}</span>
                        <span className="dictionary-row-actions">
                          <button
                            type="button"
                            title="解除关联"
                            className="dictionary-icon-button dictionary-icon-button--danger"
                            onClick={() => void removeDispense(row)}
                          >
                            <Link2Off size={13} />
                          </button>
                        </span>
                      </div>
                    ))}
                    {!resourceLoading && serviceRows.length === 0 ? (
                      <div className="dictionary-empty">当前应用还没有关联资源。</div>
                    ) : null}
                  </div>
                </div>
              </div>

              <div className="app-resource-section">
                <div className="app-resource-section__header">
                  <span>字典配置</span>
                  <Button
                    size="small"
                    icon={<Database size={13} />}
                    loading={resourceSaving}
                    disabled={resourceLoading}
                    onClick={() => void openPull('dictionary')}
                  >
                    引入字典
                  </Button>
                </div>
                <div className="dictionary-detail-table app-resource-table">
                  <div className="dictionary-detail-table__head app-resource-table__head app-resource-table__head--dictionary">
                    <span>编码</span>
                    <span>名称</span>
                    <span>描述</span>
                    <span>操作</span>
                  </div>
                  <div className="dictionary-detail-table__body">
                    {dictionaryRows.map((row) => (
                      <div
                        key={row.id}
                        className="dictionary-detail-table__row app-resource-table__row app-resource-table__row--dictionary"
                      >
                        <span>{row.catalogCode || '-'}</span>
                        <span>{row.catalogName || '-'}</span>
                        <span>{row.catalogDesc || '-'}</span>
                        <span className="dictionary-row-actions">
                          <button
                            type="button"
                            title="解除关联"
                            className="dictionary-icon-button dictionary-icon-button--danger"
                            onClick={() => void removeDispense(row)}
                          >
                            <Link2Off size={13} />
                          </button>
                        </span>
                      </div>
                    ))}
                    {!resourceLoading && dictionaryRows.length === 0 ? (
                      <div className="dictionary-empty">当前应用还没有关联字典。</div>
                    ) : null}
                  </div>
                </div>
              </div>
            </>
          ) : (
            <div className="dictionary-empty dictionary-empty--large">请选择左侧应用。</div>
          )}
        </div>
      </AdminSplitPane>

      <Modal
        title="新建应用"
        open={createOpen}
        centered
        destroyOnHidden
        closeIcon={<X size={18} />}
        okText="确定"
        cancelText="取消"
        confirmLoading={createSaving}
        onOk={() => void submitCreate()}
        onCancel={() => {
          resetCreateModal();
        }}
      >
        <Form
          form={createForm}
          layout="horizontal"
          labelCol={{ span: 5 }}
          wrapperCol={{ span: 19 }}
          className="app-create-form"
        >
          <Form.Item
            label="应用名称"
            name="appName"
            rules={[{ required: true, message: '请输入应用名称' }]}
            className="app-create-form__item"
          >
            <Input />
          </Form.Item>
          <Form.Item
            label="项目经理"
            name="projectManager"
            rules={[{ required: true, message: '请输入项目经理用户代码' }]}
            className="app-create-form__item"
          >
            <Select
              showSearch
              allowClear={false}
              placeholder="用户代码"
              optionFilterProp="label"
              filterOption={false}
              popupMatchSelectWidth={360}
              options={managerOptions}
              loading={managerOptionsLoading}
              onOpenChange={(open) => {
                if (open && managerOptions.length === 0) {
                  void handleManagerSearch('');
                }
              }}
              onSearch={(value) => {
                void handleManagerSearch(value);
              }}
              onChange={(value) => {
                mergeManagerOption(String(value ?? ''));
              }}
            />
          </Form.Item>
          <Form.Item label="指定应用 ID:" name="applicationId" className="app-create-form__item">
            <Input />
          </Form.Item>
          <Form.Item label="Logo:" name="logoFileId" className="app-create-form__item">
            <Upload
              accept=".jpg,.jpeg,.png"
              listType="picture-card"
              maxCount={1}
              fileList={logoUploadState.fileList}
              showUploadList={{ showPreviewIcon: false }}
              beforeUpload={(file) => {
                const isImage = ['image/jpeg', 'image/jpg', 'image/png'].includes(file.type);
                if (!isImage) {
                  notifyWarning('请上传 jpg、jpeg、png 图片。');
                  return Upload.LIST_IGNORE;
                }
                const isValidSize = file.size / 1024 / 1024 <= 120;
                if (!isValidSize) {
                  notifyWarning('文件大小不能超过 120MB。');
                  return Upload.LIST_IGNORE;
                }
                return true;
              }}
              customRequest={({ file, onError, onSuccess }) => {
                void uploadLogo(file as File)
                  .then(() => {
                    onSuccess?.({});
                  })
                  .catch((error) => {
                    onError?.(error as Error);
                  });
              }}
              onRemove={() => {
                createForm.setFieldValue('logoFileId', '');
                setLogoUploadState({ fileList: [], uploading: false });
                return true;
              }}
            >
              {logoUploadState.fileList.length === 0 ? (
                <div className="app-create-form__upload-trigger">上传</div>
              ) : null}
            </Upload>
          </Form.Item>
        </Form>
      </Modal>

      <Modal
        title={pullType === 'database' ? '引入资源' : '引入字典'}
        open={pullOpen}
        okText="引入"
        cancelText="取消"
        confirmLoading={resourceSaving}
        onOk={() => void submitPull()}
        onCancel={() => setPullOpen(false)}
      >
        <Select
          showSearch
          allowClear
          className="app-pull-select"
          placeholder={pullType === 'database' ? '请选择资源' : '请选择字典'}
          optionFilterProp="label"
          value={pullValue}
          options={pullOptions}
          onChange={setPullValue}
        />
      </Modal>
    </section>
  );
}
