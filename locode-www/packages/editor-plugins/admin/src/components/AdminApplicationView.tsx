import { useLocaleFormErrors } from '@shenbi/i18n';
import { createDisplayError } from '@shenbi/i18n/core';
import { adminText, useAdminLocale } from '../i18n';
import {
  App,
  Button,
  Checkbox,
  Form,
  Input,
  Modal,
  Pagination,
  Popconfirm,
  Segmented,
  Spin,
  Table,
  Tooltip,
  type TableColumnsType,
  type UploadFile,
} from 'antd';
import {
  BookA,
  FileText,
  Copy,
  ExternalLink,
  LayoutGrid,
  Link2Off,
  List,
  Play,
  Plus,
  RefreshCw,
  Trash2,
  UserRoundPen,
  Search,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { projectWriteHeaders } from '@shenbi/editor-plugin-api';
import { DEFAULT_LOGIN_PAGE_REFERENCE, DEFAULT_FRAMEWORK_PAGE_REFERENCE } from '@shenbi/schema';
import { invokeAdminHostAction } from '../admin-host';
import { getAdminPageModule } from '../admin-page-modules';
import { canDeleteAdminApplication, canViewAdminApplicationDetail } from '../admin-permissions';
import { copyAdminText, getAdminCopyTooltip, getAdminInputEventValue } from '../admin-utils';
import type {
  AdminApplicationFilters,
  AdminApplicationDeletionPreview,
  AdminApplicationFormValues,
  AdminApplicationLogoUploadState,
  AdminApplicationManagerDraft,
  AdminApplicationPullResourceType,
  AdminApplicationResourceRow,
  AdminApplicationRow,
  AdminApplicationViewProps,
  AdminDatabaseRow,
  AdminDictionaryCatalog,
  AdminHostAction,
  AdminPageListData,
  AdminListPaginationState,
} from '../types';
import { AdminDatabaseView } from './AdminDatabaseView';
import { AdminDictionaryView } from './AdminDictionaryView';
import {
  ApplicationResourcesSection,
  normalizeApplicationResource,
} from './ApplicationResourcesSection';
import { AdminUsersBlock } from '../block/AdminUsersBlock';
import { AdminPaginatedBlock } from '../block/AdminPaginatedBlock';
import { AdminUploadBlock } from '../block/AdminUploadBlock';
import { ResizableSplitPane } from '@shenbi/editor-ui';
import centitIcon from '../assets/centit_icon.png';
import '../styles/admin-view.css';

const EMPTY_FILTERS: AdminApplicationFilters = { appName: '', involved: true };
const DEFAULT_PAGE_SIZE = 20;
const INITIAL_PAGINATION: AdminListPaginationState = {
  current: 1,
  pageSize: DEFAULT_PAGE_SIZE,
};

const APPLICATION_VIEW_MODE_STORAGE_KEY = 'shenbi:admin:application-list-view-mode:v1';
const APPLICATION_DETAIL_PANE_WIDTH_STORAGE_KEY = 'shenbi:admin:application-detail-pane-width:v1';
const APPLICATION_NAME_COLLATOR = new Intl.Collator('zh-CN', {
  numeric: true,
  sensitivity: 'base',
});

type AdminApplicationViewMode = 'list' | 'card';

function compareApplicationsByName(left: AdminApplicationRow, right: AdminApplicationRow) {
  const leftName = left.appName.trim() || left.applicationId;
  const rightName = right.appName.trim() || right.applicationId;
  const nameOrder = APPLICATION_NAME_COLLATOR.compare(leftName, rightName);
  return nameOrder || APPLICATION_NAME_COLLATOR.compare(left.applicationId, right.applicationId);
}

function readStoredViewMode(): AdminApplicationViewMode {
  if (typeof window === 'undefined') {
    return 'list';
  }
  try {
    const storedValue = window.localStorage.getItem(APPLICATION_VIEW_MODE_STORAGE_KEY);
    return storedValue === 'card' || storedValue === 'list' ? storedValue : 'list';
  } catch {
    return 'list';
  }
}

const APPLICATION_VIEW_MODE_OPTIONS = [
  {
    value: 'list',
    get icon() {
      return (
        <Tooltip title={adminText('listView')}>
          <List size={14} />
        </Tooltip>
      );
    },
  },
  {
    value: 'card',
    get icon() {
      return (
        <Tooltip title={adminText('cardView')}>
          <LayoutGrid size={14} />
        </Tooltip>
      );
    },
  },
];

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

function pickNumber(record: Record<string, unknown> | undefined, key: string): number {
  const value = record?.[key];
  const parsed = typeof value === 'number' ? value : Number(value);
  return Number.isFinite(parsed) ? parsed : 0;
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

function resolveLocodeApiPrefix(): string {
  const env = (import.meta as ImportMeta & { env?: { PROD?: boolean } }).env;
  return env?.PROD ? '/locode2/api' : '/apis/locode';
}

function normalizeApplication(value: unknown): AdminApplicationRow | undefined {
  if (!isRecord(value)) return undefined;
  const applicationId = pickString(value, 'applicationId').trim();
  const appName = pickString(value, 'appName').trim();
  if (!applicationId && !appName) return undefined;
  const logoFileId = pickString(value, 'logoFileId');
  const logoPreviewUrl =
    pickString(value, 'logoPreviewUrl') ||
    (logoFileId
      ? `${resolveLocodeApiPrefix()}/file/download/preview/${encodeURIComponent(logoFileId)}`
      : '');
  return {
    applicationId,
    appName,
    applicationDesc: pickString(value, 'applicationDesc'),
    creatorName: pickString(value, 'creatorName'),
    createTime: pickString(value, 'createTime'),
    projectManager: pickString(value, 'projectManager'),
    projectManagerName: pickString(value, 'projectManagerName') || pickString(value, 'managerName'),
    managerName: pickString(value, 'managerName'),
    topUnit: pickString(value, 'topUnit'),
    logoFileId,
    logoPreviewUrl,
    raw: { ...value },
  };
}

function getApplicationResourceId(
  row: AdminApplicationResourceRow,
  type: AdminApplicationPullResourceType,
): string {
  return (
    type === 'database'
      ? row.serviceId || row.resourceId || row.catalogCode
      : row.catalogCode || row.resourceId || row.serviceId
  ).trim();
}

function buildListQuery(filters: AdminApplicationFilters): Record<string, string> {
  const query: Record<string, string> = { involved: String(filters.involved) };
  if (filters.appName.trim()) {
    query.appName = filters.appName.trim();
  }
  return query;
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

function resolveCreatedApplicationId(
  payload: unknown,
  fallbackApplicationId: string | undefined,
): string {
  const value = unwrapPayload(payload);
  const record = isRecord(value) ? value : undefined;
  return (
    pickString(record, 'applicationId').trim() ||
    pickString(record, 'id').trim() ||
    fallbackApplicationId?.trim() ||
    ''
  );
}

function normalizeApplicationDeletionPreview(
  value: unknown,
  application: AdminApplicationRow,
): AdminApplicationDeletionPreview | undefined {
  const payload = unwrapPayload(value);
  if (!isRecord(payload)) return undefined;
  const applicationId = pickString(payload, 'applicationId') || application.applicationId;
  const appName = pickString(payload, 'appName') || application.appName;
  if (!applicationId || !appName) return undefined;
  return {
    applicationId,
    appName,
    topUnit: pickString(payload, 'topUnit') || application.topUnit,
    moduleCount: pickNumber(payload, 'moduleCount'),
    pageCount: pickNumber(payload, 'pageCount'),
    apiCount: pickNumber(payload, 'apiCount'),
    flowCount: pickNumber(payload, 'flowCount'),
  };
}

export function AdminApplicationView({
  pageModule,
  pluginContext,
  runtimeContext,
}: AdminApplicationViewProps) {
  const locale = useAdminLocale();
  const { message: messageApi } = App.useApp();
  const [draftFilters, setDraftFilters] = useState<AdminApplicationFilters>(EMPTY_FILTERS);
  const [filters, setFilters] = useState<AdminApplicationFilters>(EMPTY_FILTERS);
  const [pagination, setPagination] = useState<AdminListPaginationState>(INITIAL_PAGINATION);
  const [applications, setApplications] = useState<AdminApplicationRow[]>([]);
  const [total, setTotal] = useState(0);
  const [selectedId, setSelectedId] = useState('');
  const [viewMode, setViewMode] = useState<AdminApplicationViewMode>(readStoredViewMode);
  const [listLoading, setListLoading] = useState(false);
  const [resourceLoading, setResourceLoading] = useState(false);
  const [resourceSaving, setResourceSaving] = useState(false);
  const [resourceBaseline, setResourceBaseline] = useState<{
    applicationId: string;
    generation: string;
  }>();
  const [localDatabaseCreating, setLocalDatabaseCreating] = useState(false);
  const [createOpen, setCreateOpen] = useState(false);
  const [createSaving, setCreateSaving] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deletePreviewLoading, setDeletePreviewLoading] = useState(false);
  const [deleteSaving, setDeleteSaving] = useState(false);
  const [deletePreview, setDeletePreview] = useState<AdminApplicationDeletionPreview | null>(null);
  const [deleteConfirmApplicationId, setDeleteConfirmApplicationId] = useState('');
  const [deleteConfirmAppName, setDeleteConfirmAppName] = useState('');
  const [deleteRiskAccepted, setDeleteRiskAccepted] = useState(false);
  const [pullType, setPullType] = useState<AdminApplicationPullResourceType>('database');
  const [pullOpen, setPullOpen] = useState(false);
  const [selectedPullDatabases, setSelectedPullDatabases] = useState<AdminDatabaseRow[]>([]);
  const [selectedPullDictionary, setSelectedPullDictionary] = useState<AdminDictionaryCatalog[]>(
    [],
  );
  const [serviceRows, setServiceRows] = useState<AdminApplicationResourceRow[]>([]);
  const [dictionaryRows, setDictionaryRows] = useState<AdminApplicationResourceRow[]>([]);
  const [managerDraft, setManagerDraft] = useState<AdminApplicationManagerDraft | null>(null);
  const [logoUploadState, setLogoUploadState] = useState<AdminApplicationLogoUploadState>({
    fileList: [],
    uploading: false,
  });
  const [createForm] = Form.useForm<AdminApplicationFormValues>();
  useLocaleFormErrors(createForm);
  const applicationsLoadedRef = useRef(false);
  const pageModuleRef = useRef(pageModule);
  const pluginContextRef = useRef(pluginContext);
  const messageApiRef = useRef(messageApi);
  const listInFlightKeyRef = useRef('');
  const listLoadedKeyRef = useRef('');
  pageModuleRef.current = pageModule;
  pluginContextRef.current = pluginContext;
  messageApiRef.current = messageApi;

  const selectedApp = useMemo(
    () => applications.find((item) => item.applicationId === selectedId) ?? null,
    [locale, applications, selectedId],
  );
  const selectedAppName = selectedApp?.appName || selectedApp?.applicationId || '';
  const canViewApplicationDetails = useMemo(
    () => canViewAdminApplicationDetail(runtimeContext?.tenantRole, runtimeContext?.isSystemAdmin),
    [locale, runtimeContext?.isSystemAdmin, runtimeContext?.tenantRole],
  );
  const canDeleteApplication = useMemo(
    () => canDeleteAdminApplication(runtimeContext?.tenantRole, runtimeContext?.isSystemAdmin),
    [locale, runtimeContext?.isSystemAdmin, runtimeContext?.tenantRole],
  );
  const databasePageModule = useMemo(() => getAdminPageModule('admin.resource.database'), [locale]);
  const dictionaryPageModule = useMemo(
    () => getAdminPageModule('admin.resource.dictionary'),
    [locale],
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
        const [services, dictionaries, manager, state] = await Promise.all([
          invoke('listServices', { applicationId: app.applicationId }),
          invoke('listDictionaries', { applicationId: app.applicationId }),
          invoke('detail', { applicationId: app.applicationId, record: app.raw ?? app }),
          invoke('resourceState', { applicationId: app.applicationId }),
        ]);
        const version = unwrapPayload(state.data);
        if (!state.ok || !isRecord(version) || version.applicationId !== app.applicationId)
          throw createDisplayError(() => adminText('failedToLoadTheProjectResourceVersionContext'));
        projectWriteHeaders(version.generation);
        setResourceBaseline({
          applicationId: app.applicationId,
          generation: String(version.generation),
        });

        if (!services.ok)
          notifyWarning(services.reason ?? adminText('failedToLoadResourceConfiguration'));
        if (!dictionaries.ok)
          notifyWarning(dictionaries.reason ?? adminText('failedToLoadDictionaryConfiguration'));

        setServiceRows(
          extractRows(services.data)
            .map(normalizeApplicationResource)
            .filter((row): row is AdminApplicationResourceRow => Boolean(row)),
        );
        setDictionaryRows(
          extractRows(dictionaries.data)
            .map(normalizeApplicationResource)
            .filter((row): row is AdminApplicationResourceRow => Boolean(row)),
        );

        const managerData = unwrapPayload(manager.data);
        const managerRecord = isRecord(managerData) ? managerData : {};
        const nextManagerCode =
          pickString(managerRecord, 'userCode') ||
          app.projectManager ||
          pickString(app.raw, 'projectManager');
        setManagerDraft({
          projectManager: nextManagerCode,
        });
      } catch (error) {
        notifyError(
          error instanceof Error ? error.message : adminText('failedToLoadResourceAssignments'),
        );
      } finally {
        setResourceLoading(false);
      }
    },
    [invoke, notifyError, notifyWarning],
  );

  const loadApplications = useCallback(
    async (
      nextFilters: AdminApplicationFilters,
      nextPagination: AdminListPaginationState = INITIAL_PAGINATION,
      force = false,
    ) => {
      const requestKey = JSON.stringify({
        filters: nextFilters,
        pagination: nextPagination,
      });
      if (
        !force &&
        (listInFlightKeyRef.current === requestKey || listLoadedKeyRef.current === requestKey)
      ) {
        return;
      }
      listInFlightKeyRef.current = requestKey;
      setListLoading(true);
      try {
        const result = await invoke('list', {
          query: buildListQuery(nextFilters),
          page: {
            pageNo: nextPagination.current,
            pageSize: nextPagination.pageSize,
          },
        });
        if (!result.ok) {
          notifyWarning(result.reason ?? adminText('failedToLoadApplications'));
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
          .filter((row): row is AdminApplicationRow => Boolean(row))
          .sort(compareApplicationsByName);
        setApplications(rows);
        setTotal(
          extractListTotal(result.data as AdminPageListData | Record<string, unknown>, rows.length),
        );
        setSelectedId((previous) => {
          if (rows.some((item) => item.applicationId === previous)) return previous;
          return rows[0]?.applicationId ?? '';
        });
        listLoadedKeyRef.current = requestKey;
      } catch (error) {
        notifyError(error instanceof Error ? error.message : adminText('failedToLoadApplications'));
      } finally {
        if (listInFlightKeyRef.current === requestKey) {
          listInFlightKeyRef.current = '';
        }
        setListLoading(false);
      }
    },
    [invoke, notifyError, notifyWarning],
  );

  useEffect(() => {
    if (applicationsLoadedRef.current) return;
    applicationsLoadedRef.current = true;
    void loadApplications(filters, pagination);
  }, [filters, loadApplications, pagination]);

  useEffect(() => {
    setResourceBaseline(undefined);
    if (!canViewApplicationDetails || !selectedApp) {
      setServiceRows([]);
      setDictionaryRows([]);
      setManagerDraft(null);
      return;
    }
    void loadResources(selectedApp);
  }, [canViewApplicationDetails, loadResources, selectedApp]);

  useEffect(() => {
    try {
      window.localStorage.setItem(APPLICATION_VIEW_MODE_STORAGE_KEY, viewMode);
    } catch {
      // Ignore storage failures; the view toggle still works for the current session.
    }
  }, [viewMode]);

  const resetCreateModal = useCallback(() => {
    setCreateOpen(false);
    createForm.resetFields();
    setLogoUploadState({ fileList: [], uploading: false });
  }, [createForm]);

  const resetDeleteModal = useCallback(() => {
    setDeleteOpen(false);
    setDeletePreviewLoading(false);
    setDeletePreview(null);
    setDeleteConfirmApplicationId('');
    setDeleteConfirmAppName('');
    setDeleteRiskAccepted(false);
  }, []);

  const openDeleteModal = useCallback(async () => {
    if (!selectedApp || !canDeleteApplication) return;
    setDeleteOpen(true);
    setDeletePreview(null);
    setDeleteConfirmApplicationId('');
    setDeleteConfirmAppName('');
    setDeleteRiskAccepted(false);
    setDeletePreviewLoading(true);
    try {
      const result = await invoke('deletePreview', {
        applicationId: selectedApp.applicationId,
      });
      if (!result.ok) {
        notifyError(result.reason ?? adminText('failedToLoadDeletionImpact'));
        return;
      }
      const preview = normalizeApplicationDeletionPreview(result.data, selectedApp);
      if (!preview || preview.applicationId !== selectedApp.applicationId) {
        notifyError(adminText('deletionImpactIsIncompleteRefreshAndTryAgain'));
        return;
      }
      setDeletePreview(preview);
    } catch (error) {
      notifyError(error instanceof Error ? error.message : adminText('failedToLoadDeletionImpact'));
    } finally {
      setDeletePreviewLoading(false);
    }
  }, [canDeleteApplication, invoke, notifyError, selectedApp]);

  const deleteConfirmationMatches = Boolean(
    deletePreview &&
    deleteConfirmApplicationId === deletePreview.applicationId &&
    deleteConfirmAppName === deletePreview.appName &&
    deleteRiskAccepted,
  );

  const submitDelete = useCallback(async () => {
    if (!deletePreview || !deleteConfirmationMatches) return;
    setDeleteSaving(true);
    try {
      const result = await invoke('delete', {
        applicationId: deletePreview.applicationId,
        confirmApplicationId: deleteConfirmApplicationId,
        confirmAppName: deleteConfirmAppName,
      });
      if (!result.ok) {
        notifyError(result.reason ?? adminText('failedToDeleteTheApplication'));
        return;
      }
      notifySuccess(result.reason ?? adminText('applicationDeleted'));
      resetDeleteModal();
      setSelectedId('');
      setServiceRows([]);
      setDictionaryRows([]);
      setManagerDraft(null);
      await loadApplications(filters, pagination, true);
    } catch (error) {
      notifyError(
        error instanceof Error ? error.message : adminText('failedToDeleteTheApplication'),
      );
    } finally {
      setDeleteSaving(false);
    }
  }, [
    deleteConfirmAppName,
    deleteConfirmApplicationId,
    deleteConfirmationMatches,
    deletePreview,
    filters,
    invoke,
    loadApplications,
    notifyError,
    notifySuccess,
    pagination,
    resetDeleteModal,
  ]);

  const submitCreate = useCallback(async () => {
    let values: AdminApplicationFormValues;
    try {
      values = await createForm.validateFields();
    } catch {
      return;
    }
    const { createLocalDatabase, ...record } = values;
    setCreateSaving(true);
    try {
      const result = await invoke('create', {
        record: {
          ...record,
          appSetUp: {
            loginPage: DEFAULT_LOGIN_PAGE_REFERENCE,
            frameworkPage: DEFAULT_FRAMEWORK_PAGE_REFERENCE,
          },
        },
      });
      if (!result.ok) {
        notifyError(result.reason ?? adminText('failedToCreateTheApplication'));
        return;
      }
      if (createLocalDatabase) {
        const applicationId = resolveCreatedApplicationId(result.data, record.applicationId);
        // This is a newly created project's first resource task, not an old edit being refreshed.
        const state = applicationId ? await invoke('resourceState', { applicationId }) : undefined;
        const version = unwrapPayload(state?.data);
        const localDatabaseResult = applicationId
          ? await invoke('createLocalDatabase', {
              applicationId,
              expectedGeneration: isRecord(version) ? version.generation : undefined,
            })
          : { ok: false, reason: adminText('applicationIdIsMissing') };
        if (!localDatabaseResult.ok) {
          resetCreateModal();
          await loadApplications(filters, pagination, true);
          notifyWarning(
            adminText('applicationDatabaseSetupFailed', {
              reason: localDatabaseResult.reason ?? adminText('unknownError'),
            }),
          );
          return;
        }
      }
      notifySuccess(result.reason ?? adminText('applicationCreated'));
      resetCreateModal();
      await loadApplications(filters, pagination, true);
    } finally {
      setCreateSaving(false);
    }
  }, [
    createForm,
    filters,
    invoke,
    loadApplications,
    notifyError,
    notifySuccess,
    notifyWarning,
    pagination,
    resetCreateModal,
  ]);

  const copyApplicationId = useCallback(async (applicationId: string) => {
    await copyAdminText({
      value: applicationId,
    });
  }, []);

  const openApplicationUrl = useCallback(
    async (action: 'preview' | 'openIde' | 'openDocuments', application: AdminApplicationRow) => {
      const result = await invoke(action, {
        applicationId: application.applicationId,
        topUnit: application.topUnit,
        record: application.raw ?? application,
      });
      if (!result.ok) {
        const actionLabel =
          action === 'preview'
            ? adminText('applicationUrl')
            : action === 'openIde'
              ? adminText('ideUrl')
              : adminText('helpUrl');
        notifyWarning(result.reason ?? adminText('failedToGetLabel', { label: actionLabel }));
        return;
      }
      const payload = unwrapPayload(result.data);
      const url = isRecord(payload) ? pickString(payload, 'url') : String(payload ?? '');
      if (!url) {
        const actionLabel =
          action === 'preview'
            ? adminText('applicationUrl')
            : action === 'openIde'
              ? adminText('ideUrl')
              : adminText('helpUrl');
        notifyWarning(adminText('emptyLabel', { label: actionLabel }));
        return;
      }
      window.open(url, '_blank');
    },
    [invoke, notifyWarning],
  );

  const applyFilters = useCallback(() => {
    const nextPagination = { current: 1, pageSize: pagination.pageSize };
    setFilters(draftFilters);
    setPagination(nextPagination);
    void loadApplications(draftFilters, nextPagination);
  }, [draftFilters, loadApplications, pagination.pageSize]);

  const resetFilters = useCallback(() => {
    setDraftFilters(EMPTY_FILTERS);
    setFilters(EMPTY_FILTERS);
    setPagination(INITIAL_PAGINATION);
    void loadApplications(EMPTY_FILTERS, INITIAL_PAGINATION);
  }, [loadApplications]);

  // 勾选/取消"我参与的"立即生效：回到第一页并重新加载列表
  const toggleInvolved = useCallback(
    (involved: boolean) => {
      const nextFilters: AdminApplicationFilters = { ...draftFilters, involved };
      const nextPagination = { current: 1, pageSize: pagination.pageSize };
      setDraftFilters(nextFilters);
      setFilters(nextFilters);
      setPagination(nextPagination);
      void loadApplications(nextFilters, nextPagination);
    },
    [draftFilters, loadApplications, pagination.pageSize],
  );

  const applicationTableColumns = useMemo<TableColumnsType<AdminApplicationRow>>(
    () => [
      {
        get title() {
          return adminText('logo');
        },
        key: 'logo',
        width: 50,
        render: (_, application) => (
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
        ),
      },
      {
        title: adminText('applicationId'),
        dataIndex: 'applicationId',
        key: 'applicationId',
        ellipsis: true,
        render: (value: string) => (
          <span className="admin-list-code-cell">
            <span className="admin-list-code-text" title={value}>
              {value || '-'}
            </span>
            {value ? (
              <Tooltip title={getAdminCopyTooltip(adminText('applicationId'))}>
                <Button
                  size="small"
                  className="admin-icon-button"
                  onClick={(event) => {
                    event.stopPropagation();
                    void copyApplicationId(value);
                  }}
                >
                  <Copy size={12} />
                </Button>
              </Tooltip>
            ) : null}
          </span>
        ),
      },
      {
        title: adminText('applicationName'),
        dataIndex: 'appName',
        key: 'appName',
        width: 260,
        ellipsis: true,
        sorter: compareApplicationsByName,
        defaultSortOrder: 'ascend',
        render: (_, application) => {
          const name = application.appName || application.applicationId || '-';
          return (
            <Tooltip title={adminText('run')}>
              <Button
                type="link"
                size="small"
                onClick={(event) => {
                  event.stopPropagation();
                  void openApplicationUrl('preview', application);
                }}
              >
                {name}
              </Button>
            </Tooltip>
          );
        },
      },
      {
        title: adminText('projectManager'),
        key: 'projectManagerName',
        ellipsis: true,
        render: (_, application) =>
          application.projectManagerName || application.managerName || '-',
      },
      {
        title: adminText('createdBy'),
        dataIndex: 'creatorName',
        key: 'creatorName',
        ellipsis: true,
        render: (value: string) => value || '-',
      },
      {
        title: adminText('createdAt'),
        dataIndex: 'createTime',
        key: 'createTime',
        ellipsis: true,
        render: (value: string) => value || '-',
      },
      {
        title: adminText('operations'),
        key: 'actions',
        width: 70,
        className: 'admin-table__actions-cell',
        render: (_, application) => (
          <span className="admin-table__actions">
            <Tooltip title={adminText('openIde')}>
              <Button
                size="small"
                className="admin-icon-button"
                onClick={(event) => {
                  event.stopPropagation();
                  void openApplicationUrl('openIde', application);
                }}
              >
                <ExternalLink size={14} />
              </Button>
            </Tooltip>
            <Tooltip title={adminText('help')}>
              <Button
                size="small"
                className="admin-icon-button"
                onClick={(event) => {
                  event.stopPropagation();
                  void openApplicationUrl('openDocuments', application);
                }}
              >
                <FileText size={14} />
              </Button>
            </Tooltip>
          </span>
        ),
      },
    ],
    [locale, copyApplicationId, openApplicationUrl],
  );

  const saveManager = useCallback(async () => {
    if (!selectedApp || !managerDraft?.projectManager.trim()) {
      notifyWarning(adminText('selectAProjectManager'));
      return;
    }
    setResourceSaving(true);
    try {
      const result = await invoke('changeManager', {
        applicationId: selectedApp.applicationId,
        newManagerId: managerDraft.projectManager.trim(),
      });
      if (!result.ok) {
        notifyError(result.reason ?? adminText('failedToChangeTheProjectManager'));
        return;
      }
      notifySuccess(result.reason ?? adminText('changed'));
      await loadApplications(filters, pagination, true);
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
    pagination,
    selectedApp,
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
        const nextFile = normalizeUploadFile(result.data, file.name);
        if (!nextFile) {
          throw createDisplayError(() => adminText('theUploadResultDoesNotContainFileInformation'));
        }
        createForm.setFieldValue('logoFileId', nextFile.uid);
        setLogoUploadState({ fileList: [nextFile], uploading: false });
        notifySuccess(result.reason ?? adminText('uploaded'));
      } catch (error) {
        setLogoUploadState((previous) => ({ ...previous, uploading: false }));
        notifyError(error instanceof Error ? error.message : adminText('uploadFailed'));
        throw error;
      }
    },
    [createForm, invoke, notifyError, notifySuccess],
  );

  const openPull = useCallback(
    (type: AdminApplicationPullResourceType) => {
      if (!selectedApp) {
        notifyWarning(adminText('selectAnApplicationFirst'));
        return;
      }
      setPullType(type);
      setSelectedPullDatabases([]);
      setSelectedPullDictionary([]);
      setPullOpen(true);
    },
    [notifyWarning, selectedApp],
  );

  const createLocalDatabaseForSelectedApp = useCallback(async () => {
    if (!selectedApp) {
      notifyWarning(adminText('selectAnApplicationFirst'));
      return;
    }
    setLocalDatabaseCreating(true);
    try {
      const result = await invoke('createLocalDatabase', {
        applicationId: selectedApp.applicationId,
        expectedGeneration:
          resourceBaseline?.applicationId === selectedApp.applicationId
            ? resourceBaseline.generation
            : undefined,
      });
      if (!result.ok) {
        notifyError(result.reason ?? adminText('failedToCreateTheApplicationDatabase'));
        return;
      }
      notifySuccess(result.reason ?? adminText('applicationDatabaseCreated'));
      if (canViewApplicationDetails) {
        await loadResources(selectedApp);
      }
    } finally {
      setLocalDatabaseCreating(false);
    }
  }, [
    invoke,
    loadResources,
    notifyError,
    notifySuccess,
    notifyWarning,
    selectedApp,
    resourceBaseline,
  ]);

  const submitPull = useCallback(async () => {
    if (!selectedApp) return;
    const resourceIds =
      pullType === 'database'
        ? selectedPullDatabases.map((item) => item.serviceId).filter(Boolean)
        : selectedPullDictionary.map((item) => item.catalogCode).filter(Boolean);
    if (resourceIds.length === 0) {
      notifyWarning(
        pullType === 'database' ? adminText('selectResources2') : adminText('selectDictionaries2'),
      );
      return;
    }
    setResourceSaving(true);
    try {
      for (const resourceId of resourceIds) {
        const result = await invoke('addDispense', {
          applicationId: selectedApp.applicationId,
          resourceId,
          resourceType: pullType === 'database' ? '1' : '2',
          associationType: 'W',
          expectedGeneration:
            resourceBaseline?.applicationId === selectedApp.applicationId
              ? resourceBaseline.generation
              : undefined,
        });
        if (!result.ok) {
          notifyError(result.reason ?? adminText('failedToAddTheAssociation'));
          return;
        }
      }
      notifySuccess(adminText('resourcesAssociated', { count: resourceIds.length }));
      setPullOpen(false);
      setSelectedPullDatabases([]);
      setSelectedPullDictionary([]);
      if (canViewApplicationDetails) {
        await loadResources(selectedApp);
      }
    } finally {
      setResourceSaving(false);
    }
  }, [
    invoke,
    loadResources,
    notifyError,
    notifySuccess,
    notifyWarning,
    pullType,
    selectedApp,
    selectedPullDatabases,
    selectedPullDictionary,
    resourceBaseline,
  ]);

  const removeDispense = useCallback(
    async (row: AdminApplicationResourceRow, type: AdminApplicationPullResourceType) => {
      if (!selectedApp) return;
      const resourceId = getApplicationResourceId(row, type);
      if (!selectedApp.applicationId || !resourceId) {
        notifyWarning(adminText('resourceAssociationInformationIsMissing'));
        return;
      }
      setResourceSaving(true);
      try {
        const result = await invoke('removeDispense', {
          applicationId: selectedApp.applicationId,
          resourceId,
          expectedGeneration:
            resourceBaseline?.applicationId === selectedApp.applicationId
              ? resourceBaseline.generation
              : undefined,
          record: {
            ...(row.raw ?? row),
            applicationId: selectedApp.applicationId,
            resourceId,
          },
        });
        if (!result.ok) {
          notifyError(result.reason ?? adminText('failedToRemoveTheAssociation'));
          return;
        }
        notifySuccess(result.reason ?? adminText('associationRemoved'));
        if (canViewApplicationDetails) {
          await loadResources(selectedApp);
        }
      } finally {
        setResourceSaving(false);
      }
    },
    [
      invoke,
      loadResources,
      notifyError,
      notifySuccess,
      notifyWarning,
      selectedApp,
      resourceBaseline,
    ],
  );

  const dictionaryTableColumns = useMemo<TableColumnsType<AdminApplicationResourceRow>>(
    () => [
      {
        title: adminText('code'),
        dataIndex: 'catalogCode',
        key: 'catalogCode',
        ellipsis: true,
        render: (value: string) => value || '-',
      },
      {
        title: adminText('name'),
        dataIndex: 'catalogName',
        key: 'catalogName',
        ellipsis: true,
        render: (value: string) => value || '-',
      },
      {
        title: adminText('description'),
        dataIndex: 'catalogDesc',
        key: 'catalogDesc',
        ellipsis: true,
        render: (value: string) => value || '-',
      },
      {
        title: adminText('operations'),
        key: 'actions',
        width: 84,
        className: 'admin-table__actions-cell',
        render: (_, row) => (
          <span className="admin-table__actions">
            <Tooltip title={adminText('removeAssociation')}>
              <span
                onClick={(event) => {
                  event.stopPropagation();
                }}
              >
                <Popconfirm
                  title={adminText('removeDictionaryAssociationWithDetails', {
                    name: row.catalogName || row.catalogCode || row.resourceId || '-',
                  })}
                  okText={adminText('remove')}
                  cancelText={adminText('cancel')}
                  onConfirm={(event) => {
                    event?.stopPropagation();
                    void removeDispense(row, 'dictionary');
                  }}
                >
                  <Button
                    size="small"
                    danger
                    aria-label={adminText('removeDictionaryAssociation')}
                    className="admin-icon-button admin-icon-button--danger"
                  >
                    <Link2Off size={14} />
                  </Button>
                </Popconfirm>
              </span>
            </Tooltip>
          </span>
        ),
      },
    ],
    [locale, removeDispense],
  );

  const listPanel = (
    <div className="admin-catalog-list">
      <div className="admin-section-title">
        <div className="admin-section-title__main">
          <span>{adminText('applicationList')}</span>
          <Checkbox
            checked={filters.involved}
            onChange={(event) => toggleInvolved(event.target.checked)}
          >
            {adminText('myParticipation')}
          </Checkbox>
        </div>
        <div className="admin-menu-tools">
          <Tooltip title={adminText('newApplication')}>
            <Button
              size="small"
              aria-label={adminText('newApplication')}
              className="admin-icon-button"
              onClick={() => {
                createForm.resetFields();
                setLogoUploadState({ fileList: [], uploading: false });
                setCreateOpen(true);
              }}
            >
              <Plus size={14} />
            </Button>
          </Tooltip>
        </div>
      </div>

      <div className="admin-params-list">
        <Input
          allowClear
          size="small"
          placeholder={adminText('enterApplicationName')}
          value={draftFilters.appName}
          onChange={(event) =>
            setDraftFilters((previous) => ({
              ...previous,
              appName: getAdminInputEventValue(event),
            }))
          }
          onPressEnter={applyFilters}
        />
        <div className="admin-params__actions">
          <Button size="small" type="primary" icon={<Search size={14} />} onClick={applyFilters}>
            {adminText('search')}
          </Button>
          <Button size="small" icon={<RefreshCw size={14} />} onClick={resetFilters}>
            {adminText('reset')}
          </Button>
          <Segmented
            size="small"
            className="admin-view-mode-segmented"
            value={viewMode}
            options={APPLICATION_VIEW_MODE_OPTIONS.map((option) => ({ ...option }))}
            onChange={(value) => setViewMode(value === 'card' ? 'card' : 'list')}
          />
        </div>
      </div>

      <AdminPaginatedBlock
        paginationState={pagination}
        total={total}
        onPageChange={(nextPagination) => {
          setPagination(nextPagination);
          void loadApplications(filters, nextPagination);
        }}
      >
        {(paginationConfig) =>
          viewMode === 'card' ? (
            <div className="admin-app-card-view">
              <Spin spinning={listLoading}>
                {applications.length > 0 ? (
                  <div className="admin-app-card-grid">
                    {applications.map((application) => (
                      <div
                        key={application.applicationId || application.appName}
                        className={`admin-app-card${
                          application.applicationId === selectedId
                            ? ' admin-app-card--selected'
                            : ''
                        }`}
                        onClick={() => setSelectedId(application.applicationId)}
                      >
                        <Tooltip title={application.applicationDesc || adminText('noDescription')}>
                          <div className="admin-app-card__main">
                            <div
                              className={`admin-app-card__banner${
                                application.logoPreviewUrl
                                  ? ''
                                  : ' admin-app-card__banner--fallback'
                              }`}
                            >
                              <img
                                className="admin-app-card__logo"
                                src={application.logoPreviewUrl || centitIcon}
                                alt=""
                                onError={(event) => {
                                  if (event.currentTarget.src === centitIcon) {
                                    return;
                                  }
                                  event.currentTarget.src = centitIcon;
                                  event.currentTarget
                                    .closest('.admin-app-card__banner')
                                    ?.classList.add('admin-app-card__banner--fallback');
                                }}
                              />
                              <span className="admin-app-card__name">
                                {application.appName || application.applicationId || '-'}
                              </span>
                            </div>
                          </div>
                        </Tooltip>
                        <div className="admin-app-card__actions">
                          <Tooltip title={adminText('previewApplication')}>
                            <Button
                              size="small"
                              aria-label={adminText('previewApplication')}
                              className="admin-icon-button"
                              onClick={(event) => {
                                event.stopPropagation();
                                void openApplicationUrl('preview', application);
                              }}
                            >
                              <Play size={14} />
                            </Button>
                          </Tooltip>
                          <Tooltip title={adminText('openIde')}>
                            <Button
                              size="small"
                              aria-label={adminText('openIde')}
                              className="admin-icon-button"
                              onClick={(event) => {
                                event.stopPropagation();
                                void openApplicationUrl('openIde', application);
                              }}
                            >
                              <ExternalLink size={14} />
                            </Button>
                          </Tooltip>
                        </div>
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="admin-app-card-view__empty">
                    {listLoading ? adminText('loading') : adminText('noMatchingApplications')}
                  </div>
                )}
              </Spin>
              <Pagination size="small" {...paginationConfig} />
            </div>
          ) : (
            <Table
              className="admin-table--compact"
              size="small"
              rowKey="applicationId"
              columns={applicationTableColumns}
              dataSource={applications}
              loading={listLoading}
              pagination={paginationConfig}
              tableLayout="fixed"
              scroll={{ y: '100%' }}
              locale={{
                emptyText: listLoading ? adminText('loading') : adminText('noMatchingApplications'),
              }}
              rowClassName={(record) =>
                record.applicationId === selectedId ? 'admin-table__row--selected' : ''
              }
              onRow={(record) => ({
                onClick: () => setSelectedId(record.applicationId),
              })}
            />
          )
        }
      </AdminPaginatedBlock>
    </div>
  );

  const detailPanel = (
    <div className="admin-detail-panel">
      <div className="admin-detail-summary">
        {selectedApp ? (
          <div className="admin-detail-summary__line">
            <span className="admin-detail-summary__title">
              {selectedAppName || adminText('unnamedApplication')}
            </span>
            <div className="admin-detail-summary__actions">
              <AdminUsersBlock
                size="small"
                className="admin-detail-summary__manager"
                placeholder={adminText('selectAProjectManager2')}
                allowClear={false}
                popupMatchSelectWidth={false}
                value={managerDraft?.projectManager ?? ''}
                pageModule={pageModule}
                pluginContext={pluginContext}
                topUnit={runtimeContext?.topUnit}
                disabled={resourceLoading}
                onChange={(nextValue) =>
                  setManagerDraft((previous) => ({
                    ...(previous ?? {}),
                    projectManager: String(nextValue ?? ''),
                  }))
                }
              />
              <Tooltip title={adminText('changeProjectManager')}>
                <Button
                  size="small"
                  className="admin-icon-button"
                  disabled={resourceSaving || resourceLoading}
                  onClick={() => void saveManager()}
                >
                  <UserRoundPen size={14} />
                </Button>
              </Tooltip>
            </div>
          </div>
        ) : (
          <span className="admin-detail-summary__empty">{adminText('noApplicationSelected')}</span>
        )}
      </div>

      {selectedApp ? (
        <div
          className={`app-resource-stack${canDeleteApplication ? ' app-resource-stack--with-danger' : ''}`}
        >
          <ApplicationResourcesSection
            applicationId={selectedApp.applicationId}
            rows={serviceRows}
            loading={resourceLoading}
            saving={resourceSaving}
            creating={localDatabaseCreating}
            onCreate={createLocalDatabaseForSelectedApp}
            onRemove={(row) => removeDispense(row, 'database')}
            onReference={() => openPull('database')}
          />

          <div className="app-resource-section">
            <div className="app-resource-section__header">
              <span>{adminText('dictionaryConfiguration')}</span>
              <div className="app-resource-section__actions">
                <Tooltip title={adminText('addDictionaryAssociation')}>
                  <Button
                    size="small"
                    aria-label={adminText('addDictionaryAssociation')}
                    className="admin-icon-button"
                    disabled={resourceSaving || resourceLoading}
                    onClick={() => void openPull('dictionary')}
                  >
                    <BookA size={14} />
                  </Button>
                </Tooltip>
              </div>
            </div>
            <Table
              className="admin-table--compact"
              size="small"
              rowKey="id"
              columns={dictionaryTableColumns}
              dataSource={dictionaryRows}
              loading={resourceLoading}
              pagination={false}
              tableLayout="fixed"
              scroll={{ y: '100%' }}
              locale={{
                emptyText: resourceLoading
                  ? adminText('loading')
                  : adminText('thisApplicationHasNoAssociatedDictionaries'),
              }}
            />
          </div>

          {canDeleteApplication ? (
            <div className="app-resource-danger-zone">
              <div className="app-resource-danger-zone__description">
                <strong>{adminText('dangerousOperations')}</strong>
                <span>
                  {adminText(
                    'deletingThisApplicationDisablesItAndRemovesItsRolesAndUserAuthorizations',
                  )}
                </span>
              </div>
              <Button
                danger
                size="small"
                icon={<Trash2 size={14} />}
                disabled={resourceLoading || deletePreviewLoading || deleteSaving}
                onClick={() => void openDeleteModal()}
              >
                {adminText('deleteApplication')}
              </Button>
            </div>
          ) : null}
        </div>
      ) : (
        <div className="admin-empty">{adminText('selectAnApplicationOnTheLeft')}</div>
      )}
    </div>
  );

  return (
    <section className="admin-page admin-management-page">
      {canViewApplicationDetails ? (
        <ResizableSplitPane
          storageKey={APPLICATION_DETAIL_PANE_WIDTH_STORAGE_KEY}
          defaultRightWidth={500}
        >
          {listPanel}
          {detailPanel}
        </ResizableSplitPane>
      ) : (
        listPanel
      )}

      <Modal
        title={adminText('newApplication')}
        open={createOpen}
        centered
        mask={{ closable: false }}
        destroyOnHidden
        confirmLoading={createSaving}
        onOk={() => void submitCreate()}
        onCancel={() => {
          resetCreateModal();
        }}
      >
        <Form form={createForm} labelCol={{ span: 5 }} className="admin-modal-form">
          <Form.Item
            label={adminText('applicationName')}
            name="appName"
            rules={[{ required: true, message: adminText('enterApplicationName') }]}
          >
            <Input />
          </Form.Item>
          <Form.Item
            label={adminText('projectManager')}
            name="projectManager"
            rules={[{ required: true, message: adminText('selectAProjectManager2') }]}
          >
            <AdminUsersBlock
              pageModule={pageModule}
              pluginContext={pluginContext}
              topUnit={runtimeContext?.topUnit}
              allowClear={false}
              popupMatchSelectWidth={false}
            />
          </Form.Item>
          <Form.Item label={adminText('applicationId2')} name="applicationId" rules={[{ max: 16 }]}>
            <Input maxLength={16} />
          </Form.Item>
          <Form.Item
            name="createLocalDatabase"
            valuePropName="checked"
            initialValue={false}
            wrapperCol={{ offset: 5 }}
          >
            <Checkbox>{adminText('alsoCreateAnApplicationDatabase')}</Checkbox>
          </Form.Item>
          <Form.Item
            label={adminText('logoCaption')}
            name="logoFileId"
            className="admin-modal-form__upload"
          >
            <AdminUploadBlock
              fileList={logoUploadState.fileList}
              uploading={logoUploadState.uploading}
              onUpload={uploadLogo}
              onRemove={() => {
                createForm.setFieldValue('logoFileId', '');
                setLogoUploadState({ fileList: [], uploading: false });
              }}
              variant="image"
              accept=".jpg,.jpeg,.png"
            />
          </Form.Item>
        </Form>
      </Modal>

      <Modal
        title={adminText('deleteApplicationTitle', {
          suffix: deletePreview?.appName ? `：${deletePreview.appName}` : '',
        })}
        open={deleteOpen}
        centered
        mask={{ closable: false }}
        destroyOnHidden
        okText={adminText('confirmApplicationDeletion')}
        okButtonProps={{ danger: true, disabled: !deleteConfirmationMatches }}
        confirmLoading={deleteSaving}
        cancelButtonProps={{ disabled: deleteSaving }}
        onOk={() => void submitDelete()}
        onCancel={() => {
          if (!deleteSaving) resetDeleteModal();
        }}
      >
        <div className="app-delete-confirmation">
          {deletePreviewLoading ? (
            <div className="admin-empty">{adminText('loadingDeletionImpact')}</div>
          ) : deletePreview ? (
            <>
              <div className="app-delete-confirmation__warning">
                <strong>{adminText('thisActionCannotBeUndoneFromThisPage')}</strong>
                <span>
                  {adminText(
                    'theApplicationWillBeDisabledInListsAndRuntimeEntriesItsRolesRolePermissionsAndUserRol',
                  )}
                </span>
              </div>

              <div className="app-delete-confirmation__identity">
                <span>
                  {adminText('applicationIdLabel')}
                  {deletePreview.applicationId}
                </span>
                <span>
                  {adminText('applicationName2')}
                  {deletePreview.appName}
                </span>
                <span>
                  {adminText('tenant2')}
                  {deletePreview.topUnit || '-'}
                </span>
              </div>

              <div className="app-delete-confirmation__statistics">
                <span>{adminText('moduleCountLabel', { count: deletePreview.moduleCount })}</span>
                <span>{adminText('pageCountLabel', { count: deletePreview.pageCount })}</span>
                <span>API {deletePreview.apiCount}</span>
                <span>{adminText('workflowCountLabel', { count: deletePreview.flowCount })}</span>
              </div>

              <label className="app-delete-confirmation__field">
                <span>
                  {adminText('enterApplicationId')}
                  {deletePreview.applicationId}”
                </span>
                <Input
                  value={deleteConfirmApplicationId}
                  {...(deleteConfirmApplicationId &&
                  deleteConfirmApplicationId !== deletePreview.applicationId
                    ? { status: 'error' as const }
                    : {})}
                  onChange={(event) => setDeleteConfirmApplicationId(event.target.value)}
                />
              </label>

              <label className="app-delete-confirmation__field">
                <span>
                  {adminText('enterApplicationName2')}
                  {deletePreview.appName}”
                </span>
                <Input
                  value={deleteConfirmAppName}
                  {...(deleteConfirmAppName && deleteConfirmAppName !== deletePreview.appName
                    ? { status: 'error' as const }
                    : {})}
                  onChange={(event) => setDeleteConfirmAppName(event.target.value)}
                />
              </label>

              <Checkbox
                checked={deleteRiskAccepted}
                onChange={(event) => setDeleteRiskAccepted(event.target.checked)}
              >
                {adminText('iHaveReviewedTheImpactAndConfirmDeletionOfThisApplication')}
              </Checkbox>
            </>
          ) : (
            <div className="admin-empty">
              {adminText('failedToLoadDeletionImpactCloseAndTryAgain')}
            </div>
          )}
        </div>
      </Modal>

      <Modal
        centered
        title={`${pullType === 'database' ? adminText('associateResource') : adminText('addDictionaryAssociation')}${selectedAppName ? `：${selectedAppName}` : ''}`}
        open={pullOpen}
        mask={{ closable: false }}
        width="90vw"
        styles={{ body: { height: '72vh', padding: 0 } }}
        footer={null}
        onCancel={() => {
          setPullOpen(false);
          setSelectedPullDatabases([]);
          setSelectedPullDictionary([]);
        }}
      >
        <div className="app-pull-modal">
          {pullType === 'database'
            ? databasePageModule && (
                <AdminDatabaseView
                  viewId="admin.resource.database"
                  pageModule={databasePageModule}
                  pluginContext={pluginContext}
                  runtimeContext={runtimeContext}
                  selectionMode
                  selectionAction={
                    <Button
                      size="small"
                      type="primary"
                      disabled={resourceSaving || selectedPullDatabases.length === 0}
                      loading={resourceSaving}
                      onClick={() => void submitPull()}
                      style={{ width: 80 }}
                    >
                      {adminText('addAssociation')}
                    </Button>
                  }
                  selectedServiceIds={selectedPullDatabases.map((item) => item.serviceId)}
                  disabledServiceIds={serviceRows.map((row) =>
                    getApplicationResourceId(row, 'database'),
                  )}
                  onSelectionChange={setSelectedPullDatabases}
                />
              )
            : dictionaryPageModule && (
                <AdminDictionaryView
                  viewId="admin.resource.dictionary"
                  pageModule={dictionaryPageModule}
                  pluginContext={pluginContext}
                  runtimeContext={runtimeContext}
                  selectionMode
                  selectionAction={
                    <Button
                      size="small"
                      type="primary"
                      disabled={resourceSaving || selectedPullDictionary.length === 0}
                      loading={resourceSaving}
                      onClick={() => void submitPull()}
                      style={{ width: 80 }}
                    >
                      {adminText('addAssociation')}
                    </Button>
                  }
                  selectedCatalogIds={selectedPullDictionary.map((item) => item.catalogCode)}
                  disabledCatalogIds={dictionaryRows.map((row) =>
                    getApplicationResourceId(row, 'dictionary'),
                  )}
                  onSelectionChange={setSelectedPullDictionary}
                />
              )}
        </div>
      </Modal>
    </section>
  );
}
