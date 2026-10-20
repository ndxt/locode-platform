import { useLocaleFormErrors } from '@shenbi/i18n';
import { adminText, useAdminLocale } from '../i18n';
import {
  App,
  Button,
  Form,
  Input,
  Modal,
  Popconfirm,
  Radio,
  Select,
  Tooltip,
  Switch,
  Table,
  type TableColumnsType,
} from 'antd';
import {
  Check,
  Copy,
  Download,
  FileText,
  Pencil,
  Plus,
  RotateCcw,
  Search,
  Trash2,
  Upload,
  RefreshCw,
  X,
} from 'lucide-react';
import type { ChangeEvent } from 'react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { invokeAdminHostAction } from '../admin-host';
import { canEditAdminSystemResources } from '../admin-permissions';
import {
  copyAdminText,
  getAdminCopyTooltip,
  getAdminInputEventValue,
  resetAdminFileInputValue,
  resetAndOpenAdminFileInput,
} from '../admin-utils';
import type {
  AdminDictionaryCatalog as DictCatalog,
  AdminDictionaryCatalogType as DictCatalogType,
  AdminDictionaryDetail as DictDetail,
  AdminDictionaryFieldDescDraft as FieldDescDraft,
  AdminDictionaryFieldDescKey as FieldDescKey,
  AdminDictionaryFieldDescPayload as FieldDescPayload,
  AdminDictionaryDetailStatus as DictDetailStatus,
  AdminDictionaryFilters as DictFilters,
  AdminDictionarySyncFormData as SyncFormData,
  AdminDictionarySyncOption as SyncOption,
  AdminDictionaryViewProps,
  AdminHostAction,
  AdminListPaginationState,
  AdminPageListData,
} from '../types';
import { AdminPaginatedBlock } from '../block/AdminPaginatedBlock';
import { ResizableSplitPane } from '@shenbi/editor-ui';
import {
  AdminTableTreeBlock,
  AdminTableTreeDragHandle,
  AdminTableTreeIndent,
} from '../block/AdminTableTreeBlock';
import type { AdminTableTreeColumn } from '../types';
import '../styles/admin-view.css';

// ---------- Constants ----------

const CATALOG_TYPE_LABELS: Record<DictCatalogType, string> = {
  get list() {
    return adminText('list');
  },
  get tree() {
    return adminText('treeForm');
  },
};

const STATUS_LABELS: Record<DictDetailStatus, string> = {
  get enabled() {
    return adminText('enabled');
  },
  get disabled() {
    return adminText('disabled');
  },
};

const EMPTY_FILTERS: DictFilters = {
  catalogCode: '',
  catalogName: '',
  catalogType: '',
};
const DEFAULT_PAGE_SIZE = 20;
const INITIAL_PAGINATION: AdminListPaginationState = {
  current: 1,
  pageSize: DEFAULT_PAGE_SIZE,
};

// ---------- Helpers ----------

const DEFAULT_FIELD_DESC_KEYS: FieldDescKey[] = [
  'dataCode',
  'dataValue',
  'dataOrder',
  'parentCode',
  'extraCode',
  'dataDesc',
];

const FIELD_DESC_LABELS: Record<FieldDescKey, string> = {
  get dataCode() {
    return adminText('dataCode');
  },
  get dataValue() {
    return adminText('dataValue');
  },
  get dataOrder() {
    return adminText('dataOrder');
  },
  get parentCode() {
    return adminText('parentCode');
  },
  get extraCode() {
    return adminText('extraCode');
  },
  get dataDesc() {
    return adminText('notes');
  },
};

const EMPTY_SYNC_FORM: SyncFormData = {
  order: 'asc',
};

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

function pickNumber(
  record: Record<string, unknown> | undefined,
  key: string,
  fallback: number,
): number {
  const value = record?.[key];
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value === 'string' && value.trim()) {
    const parsed = Number(value);
    if (Number.isFinite(parsed)) return parsed;
  }
  return fallback;
}

function createCatalogId(): string {
  return `dict-new-${Date.now().toString(36)}`;
}

function createDetailId(): string {
  return `detail-new-${Date.now().toString(36)}`;
}

function isDraftCatalog(catalog: DictCatalog): boolean {
  return catalog.id.startsWith('dict-new-') || Boolean(catalog.isNew);
}

function isDraftDetail(detail: DictDetail): boolean {
  return detail.id.startsWith('detail-new-');
}

function getDefaultSelectedId(catalogs: DictCatalog[]): string {
  return catalogs[0]?.id ?? '';
}

function normalizeCatalogType(value: unknown): DictCatalogType {
  if (value === 'T' || value === 'tree' || value === '树型' || value === '树形') return 'tree';
  return 'list';
}

function serializeCatalogType(value: DictCatalogType): 'L' | 'T' {
  return value === 'tree' ? 'T' : 'L';
}

function normalizeDetailStatus(value: unknown): DictDetailStatus {
  return value === 'F' || value === false || value === 'disabled' || value === '停用'
    ? 'disabled'
    : 'enabled';
}

function serializeDetailStatus(value: DictDetailStatus): 'T' | 'F' {
  return value === 'enabled' ? 'T' : 'F';
}

function unwrapResponsePayload(value: unknown): unknown {
  if (
    isRecord(value) &&
    isRecord(value.data) &&
    Object.prototype.hasOwnProperty.call(value, 'code')
  ) {
    return value.data;
  }
  return value;
}

function isAdminPageListData(value: unknown): value is AdminPageListData {
  return isRecord(value) && Array.isArray(value.rows) && typeof value.total === 'number';
}

function normalizeCatalog(value: unknown): DictCatalog | undefined {
  if (!isRecord(value)) return undefined;
  const catalogCode = pickString(value, 'catalogCode').trim();
  const catalogName = pickString(value, 'catalogName').trim();
  if (!catalogCode && !catalogName) return undefined;
  return {
    id: catalogCode || catalogName,
    catalogCode,
    catalogName,
    catalogType: normalizeCatalogType(value.catalogType),
    catalogStyle: pickString(value, 'catalogStyle') || 'D',
    catalogDesc: pickString(value, 'catalogDesc'),
    createTime: pickString(value, 'createTime') || pickString(value, 'optTime'),
    raw: { ...value },
  };
}

function normalizeCatalogsFromListData(value: unknown): DictCatalog[] {
  if (!isAdminPageListData(value)) return [];
  return value.rows
    .map(normalizeCatalog)
    .filter((catalog): catalog is DictCatalog => Boolean(catalog));
}

function extractListTotal(value: unknown, fallback: number): number {
  if (!isRecord(value)) return fallback;
  if (typeof value.total === 'number') return value.total;
  const pageDesc = isRecord(value.pageDesc) ? value.pageDesc : undefined;
  const total = pageDesc?.totalRows ?? pageDesc?.total ?? value.totalRows ?? value.rowCount;
  return typeof total === 'number' && Number.isFinite(total) ? total : fallback;
}

function extractDetailRows(value: unknown): unknown[] {
  const payload = unwrapResponsePayload(value);
  if (Array.isArray(payload)) return payload;
  if (!isRecord(payload)) return [];
  for (const key of ['dataDictionaries', 'details', 'objList', 'list', 'records', 'rows']) {
    const rows = payload[key];
    if (Array.isArray(rows)) return rows;
  }
  return [];
}

function normalizeDetail(
  value: unknown,
  dictionaryId: string,
  index: number,
): DictDetail | undefined {
  if (!isRecord(value)) return undefined;
  const dataCode = pickString(value, 'dataCode').trim();
  const dataValue = pickString(value, 'dataValue').trim();
  if (!dataCode && !dataValue) return undefined;
  return {
    id: dataCode || `${dictionaryId}-${index}`,
    dictionaryId,
    dataCode,
    dataValue,
    dataOrder: pickNumber(value, 'dataOrder', index + 1),
    parentCode: pickString(value, 'parentCode'),
    extraCode: pickString(value, 'extraCode'),
    dataDesc: pickString(value, 'dataDesc'),
    dataStatus: normalizeDetailStatus(value.dataStatus),
    raw: { ...value },
  };
}

function normalizeDetails(value: unknown, dictionaryId: string): DictDetail[] {
  return extractDetailRows(value)
    .map((item, index) => normalizeDetail(item, dictionaryId, index))
    .filter((detail): detail is DictDetail => Boolean(detail));
}

function normalizeDetailCatalog(value: unknown, fallback: DictCatalog): DictCatalog {
  const payload = unwrapResponsePayload(value);
  const catalog = normalizeCatalog(isRecord(payload) ? payload : fallback.raw);
  return catalog ? { ...fallback, ...catalog, id: fallback.id, isNew: false } : fallback;
}

function createDraftCatalog(): DictCatalog {
  const suffix = Date.now().toString(36).toUpperCase();
  return {
    id: createCatalogId(),
    catalogCode: `DICT_${suffix}`,
    catalogName: adminText('newDictionary'),
    catalogType: 'list',
    catalogStyle: 'D',
    catalogDesc: '新增的数据字典。',
    isNew: true,
    raw: {
      catalogStyle: 'D',
      catalogType: 'L',
    },
  };
}

function createDefaultFieldDesc(): FieldDescPayload {
  return DEFAULT_FIELD_DESC_KEYS.reduce<FieldDescPayload>((result, key) => {
    result[key] = { isUse: 'F', value: '' };
    return result;
  }, {} as FieldDescPayload);
}

function normalizeFieldDescDraft(value: unknown): FieldDescDraft {
  const source = isRecord(value) ? value : {};
  return DEFAULT_FIELD_DESC_KEYS.reduce<FieldDescDraft>((result, key) => {
    const rawValue = source[key];
    result[key] = isRecord(rawValue)
      ? pickString(rawValue, 'value')
      : typeof rawValue === 'string'
        ? rawValue
        : '';
    return result;
  }, {} as FieldDescDraft);
}

function buildFieldDescPayload(fieldDesc: FieldDescDraft): FieldDescPayload {
  return DEFAULT_FIELD_DESC_KEYS.reduce<FieldDescPayload>((result, key) => {
    const value = fieldDesc[key].trim();
    result[key] = {
      isUse: value ? 'T' : 'F',
      value,
    };
    return result;
  }, {} as FieldDescPayload);
}

function extractCollectionRows(value: unknown): Record<string, unknown>[] {
  const payload = unwrapResponsePayload(value);
  if (Array.isArray(payload)) {
    return payload.filter(isRecord);
  }
  if (!isRecord(payload)) {
    return [];
  }
  for (const key of ['objList', 'list', 'records', 'rows', 'dataDictionaries', 'details']) {
    const rows = payload[key];
    if (Array.isArray(rows)) {
      return rows.filter(isRecord);
    }
  }
  return [];
}

function createSyncOption(
  row: Record<string, unknown>,
  valueKeys: string[],
  labelKeys: string[],
  suffixKeys: string[] = [],
): SyncOption | undefined {
  const value = valueKeys.map((key) => pickString(row, key).trim()).find(Boolean);
  if (!value) return undefined;
  const label = labelKeys.map((key) => pickString(row, key).trim()).find(Boolean) ?? value;
  return {
    label,
    value,
    raw: row,
  };
}

function normalizeSyncResourceOptions(value: unknown): SyncOption[] {
  return extractCollectionRows(value)
    .map((row) =>
      createSyncOption(
        row,
        ['serviceId', 'resId', 'resourceId', 'id'],
        ['serviceName', 'resName', 'resourceName', 'databaseName', 'name'],
        ['serviceType', 'databaseType'],
      ),
    )
    .filter((option): option is SyncOption => Boolean(option));
}

function normalizeSyncTableOptions(value: unknown): SyncOption[] {
  return extractCollectionRows(value)
    .map((row) =>
      createSyncOption(
        row,
        ['tableId', 'tableName', 'id'],
        ['tableName', 'tableLabelName', 'name'],
        ['tableLabelName', 'tableComment'],
      ),
    )
    .filter((option): option is SyncOption => Boolean(option));
}

function normalizeSyncFieldOptions(value: unknown): SyncOption[] {
  return extractCollectionRows(value)
    .map((row) =>
      createSyncOption(
        row,
        ['columnName', 'fieldName', 'name', 'id'],
        ['columnName', 'fieldName', 'name'],
        ['fieldLabelName', 'columnLabelName', 'label'],
      ),
    )
    .filter((option): option is SyncOption => Boolean(option));
}

function resolveDownloadUrl(value: unknown): string {
  if (typeof value === 'string') return value;
  if (!isRecord(value)) return '';
  return (
    pickString(value, 'url') ||
    pickString(value, 'href') ||
    pickString(value, 'downloadUrl')
  ).trim();
}

function buildSyncedDetails(
  rows: Record<string, unknown>[],
  formData: SyncFormData,
  catalog: DictCatalog,
): DictDetail[] {
  const valueKey = formData.valueKey ?? '';
  const titleKey = formData.titleKey ?? '';
  return rows
    .map((row, index): DictDetail | undefined => {
      const dataCode = pickString(row, valueKey).trim();
      const dataValue = pickString(row, titleKey).trim();
      if (!dataCode && !dataValue) return undefined;
      return {
        id: dataCode || catalog.id + '-sync-' + (index + 1),
        dictionaryId: catalog.id,
        dataCode,
        dataValue,
        dataOrder: index + 1,
        parentCode: '',
        extraCode: '',
        dataDesc: '',
        dataStatus: 'enabled',
        raw: {
          ...row,
          dataTag: 'T',
          ...(catalog.catalogCode && dataCode
            ? { id: { catalogCode: catalog.catalogCode, dataCode } }
            : {}),
        },
      };
    })
    .filter((detail): detail is DictDetail => Boolean(detail));
}

function buildDictionaryPayload(
  catalog: DictCatalog,
  details: DictDetail[],
): Record<string, unknown> {
  const raw = catalog.raw ?? {};
  const fieldDesc = isRecord(raw.fieldDesc)
    ? buildFieldDescPayload(normalizeFieldDescDraft(raw.fieldDesc))
    : createDefaultFieldDesc();
  return {
    ...raw,
    catalogCode: catalog.catalogCode.trim(),
    catalogName: catalog.catalogName.trim(),
    catalogType: serializeCatalogType(catalog.catalogType),
    catalogStyle: catalog.catalogStyle || pickString(raw, 'catalogStyle') || 'D',
    catalogDesc: catalog.catalogDesc.trim(),
    fieldDesc,
    dataDictionaries: details.map((detail, index) => ({
      ...(detail.raw ?? {}),
      dataCode: detail.dataCode.trim(),
      dataValue: detail.dataValue.trim(),
      dataOrder: Number(detail.dataOrder || index + 1),
      parentCode: detail.parentCode.trim(),
      extraCode: detail.extraCode.trim(),
      dataDesc: detail.dataDesc.trim(),
      dataStatus: serializeDetailStatus(detail.dataStatus),
    })),
  };
}

function buildListQuery(filters: DictFilters): Record<string, string> {
  return {
    ...(filters.catalogCode.trim() ? { catalogCode: filters.catalogCode.trim() } : {}),
    ...(filters.catalogName.trim() ? { catalogName: filters.catalogName.trim() } : {}),
    ...(filters.catalogType ? { catalogType: serializeCatalogType(filters.catalogType) } : {}),
  };
}

function canDeleteCatalog(catalog: DictCatalog): boolean {
  return catalog.catalogStyle !== 'F';
}

function getCatalogTypeOptions() {
  return [
    { value: 'list', label: CATALOG_TYPE_LABELS.list },
    { value: 'tree', label: CATALOG_TYPE_LABELS.tree },
  ];
}

// ---------- Main Component ----------

export function AdminDictionaryView({
  viewId: _viewId,
  pageModule,
  pluginContext,
  refreshKey,
  focusCatalogCode,
  disableListDelete = false,
  invokeHostAction,
  selectionMode = false,
  selectionAction,
  selectedCatalogIds = [],
  disabledCatalogIds = [],
  onSelectionChange,
  runtimeContext,
}: AdminDictionaryViewProps) {
  const locale = useAdminLocale();
  const { message: messageApi } = App.useApp();
  const [catalogs, setCatalogs] = useState<DictCatalog[]>([]);
  const [details, setDetails] = useState<DictDetail[]>([]);
  const [selectedId, setSelectedId] = useState('');
  const [draftFilters, setDraftFilters] = useState<DictFilters>(EMPTY_FILTERS);
  const [filters, setFilters] = useState<DictFilters>(EMPTY_FILTERS);
  const [pagination, setPagination] = useState<AdminListPaginationState>(INITIAL_PAGINATION);
  const [total, setTotal] = useState(0);
  const [detailDrafts, setDetailDrafts] = useState<Record<string, DictDetail>>({});
  const [catalogDraft, setCatalogDraft] = useState<DictCatalog | null>(null);
  const [listLoading, setListLoading] = useState(false);
  const [detailLoading, setDetailLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [syncOpen, setSyncOpen] = useState(false);
  const [syncLoading, setSyncLoading] = useState(false);
  const [syncResourceLoading, setSyncResourceLoading] = useState(false);
  const [syncTableLoading, setSyncTableLoading] = useState(false);
  const [syncFieldLoading, setSyncFieldLoading] = useState(false);
  const [syncForm] = Form.useForm<SyncFormData>();
  useLocaleFormErrors(syncForm);
  const [syncResId, setSyncResId] = useState('');
  const [syncTableId, setSyncTableId] = useState('');
  const [syncResourceOptions, setSyncResourceOptions] = useState<SyncOption[]>([]);
  const [syncTableOptions, setSyncTableOptions] = useState<SyncOption[]>([]);
  const [syncFieldOptions, setSyncFieldOptions] = useState<SyncOption[]>([]);
  const [fieldDescOpen, setFieldDescOpen] = useState(false);
  const [fieldDescForm] = Form.useForm<FieldDescDraft>();
  useLocaleFormErrors(fieldDescForm);
  const importInputRef = useRef<HTMLInputElement | null>(null);
  // Guard against duplicate catalog loads (e.g. from React Strict Mode double-mount).
  const catalogsLoadedRef = useRef(false);
  const listInFlightKeyRef = useRef('');
  const listLoadedKeyRef = useRef('');
  const externalRefreshInFlightRef = useRef(false);
  const externalRefreshGenerationRef = useRef(0);
  const lastRefreshKeyRef = useRef(String(refreshKey ?? ''));

  // Use a ref to keep messageApi stable across renders — App.useApp() may
  // return a new object reference each render, which would cascade into
  // unstable callbacks and cause the loadCatalogs effect to fire repeatedly.
  const messageApiRef = useRef(messageApi);
  messageApiRef.current = messageApi;
  const disabledCatalogIdSet = useMemo(
    () => new Set(disabledCatalogIds.filter(Boolean)),
    [locale, disabledCatalogIds],
  );

  // Same stabilization for pluginContext and pageModule — the parent render
  // function creates new objects each time.
  const pluginContextRef = useRef(pluginContext);
  pluginContextRef.current = pluginContext;
  const pageModuleRef = useRef(pageModule);
  pageModuleRef.current = pageModule;
  const invokeHostActionRef = useRef(invokeHostAction);
  invokeHostActionRef.current = invokeHostAction;
  const isReadOnly = !canEditAdminSystemResources(runtimeContext?.tenantRole);

  // ---------- Actions ----------

  const invokeAction = useCallback(
    async (action: AdminHostAction, params?: Record<string, unknown>) => {
      if (invokeHostActionRef.current) {
        return await invokeHostActionRef.current(action, params);
      }
      return await invokeAdminHostAction(
        pluginContextRef.current,
        pageModuleRef.current,
        action,
        params,
      );
    },
    [],
  );

  const notifySuccess = useCallback((message: string) => {
    void messageApiRef.current.success(message);
  }, []);

  const notifyWarning = useCallback((message: string) => {
    void messageApiRef.current.warning(message);
  }, []);

  const notifyError = useCallback((message: string) => {
    void messageApiRef.current.error(message);
  }, []);

  const loadCatalogs = useCallback(
    async (
      nextFilters: DictFilters,
      nextPagination: AdminListPaginationState = INITIAL_PAGINATION,
      force = false,
      preferredCatalogCode?: string,
    ): Promise<DictCatalog[]> => {
      const requestKey = JSON.stringify({
        filters: nextFilters,
        pagination: nextPagination,
      });
      if (
        !force &&
        (listInFlightKeyRef.current === requestKey || listLoadedKeyRef.current === requestKey)
      ) {
        return [];
      }
      listInFlightKeyRef.current = requestKey;
      setListLoading(true);
      try {
        const result = await invokeAction('list', {
          query: buildListQuery(nextFilters),
          page: {
            pageNo: nextPagination.current,
            pageSize: nextPagination.pageSize,
          },
        });
        if (!result.ok) {
          notifyWarning(result.reason ?? adminText('failedToLoadDataDictionaries'));
          setCatalogs([]);
          setTotal(0);
          setSelectedId('');
          return [];
        }
        const nextCatalogs = normalizeCatalogsFromListData(result.data);
        setCatalogs(nextCatalogs);
        setTotal(
          extractListTotal(
            result.data as AdminPageListData | Record<string, unknown>,
            nextCatalogs.length,
          ),
        );
        setSelectedId((previous) => {
          if (nextCatalogs.some((catalog) => catalog.id === previous)) {
            return previous;
          }
          const preferred = preferredCatalogCode?.trim();
          if (preferred) {
            const focusedCatalog = nextCatalogs.find(
              (catalog) => catalog.catalogCode === preferred,
            );
            if (focusedCatalog) return focusedCatalog.id;
          }
          return getDefaultSelectedId(nextCatalogs);
        });
        listLoadedKeyRef.current = requestKey;
        return nextCatalogs;
      } catch (error) {
        notifyError(
          error instanceof Error ? error.message : adminText('failedToLoadDataDictionaries'),
        );
        return [];
      } finally {
        if (listInFlightKeyRef.current === requestKey) {
          listInFlightKeyRef.current = '';
        }
        setListLoading(false);
      }
    },
    [invokeAction, notifyError, notifyWarning],
  );

  const loadDetails = useCallback(
    async (catalog: DictCatalog) => {
      if (catalog.isNew) {
        return;
      }
      setDetailLoading(true);
      try {
        const result = await invokeAction('detail', {
          rowId: catalog.catalogCode,
          record: catalog.raw ?? catalog,
        });
        if (!result.ok) {
          notifyWarning(result.reason ?? adminText('failedToLoadDictionaryEntries'));
          setDetails((previous) => previous.filter((detail) => detail.dictionaryId !== catalog.id));
          return;
        }
        const nextCatalog = normalizeDetailCatalog(result.data, catalog);
        const nextDetails = normalizeDetails(result.data, catalog.id);
        setCatalogs((previous) =>
          previous.map((item) =>
            item.id === catalog.id ? { ...nextCatalog, id: catalog.id } : item,
          ),
        );
        setDetails((previous) => [
          ...previous.filter((detail) => detail.dictionaryId !== catalog.id),
          ...nextDetails,
        ]);
      } catch (error) {
        notifyError(
          error instanceof Error ? error.message : adminText('failedToLoadDictionaryEntries'),
        );
      } finally {
        setDetailLoading(false);
      }
    },
    [invokeAction, notifyError, notifyWarning],
  );

  // ---------- Derived State ----------

  const selectedCatalog = useMemo(
    () => catalogs.find((catalog) => catalog.id === selectedId) ?? catalogs[0],
    [locale, catalogs, selectedId],
  );

  const selectedCatalogView = useMemo(
    () =>
      catalogDraft && selectedCatalog && catalogDraft.id === selectedCatalog.id
        ? { ...selectedCatalog, ...catalogDraft }
        : selectedCatalog,
    [locale, catalogDraft, selectedCatalog],
  );

  const selectedDetails = useMemo(
    () =>
      selectedCatalog ? details.filter((detail) => detail.dictionaryId === selectedCatalog.id) : [],
    [locale, details, selectedCatalog],
  );

  // ---------- Effects ----------

  // Initial catalog load — guarded so Strict Mode double-mount doesn't trigger
  // a second API call while the first one is still in-flight.
  useEffect(() => {
    if (catalogsLoadedRef.current) return;
    catalogsLoadedRef.current = true;
    const requestedCatalogCode = focusCatalogCode?.trim();
    void loadCatalogs(filters, pagination, false, requestedCatalogCode);
  }, [filters, focusCatalogCode, loadCatalogs, pagination]);

  useEffect(() => {
    if (selectedId && catalogs.some((catalog) => catalog.id === selectedId)) {
      return;
    }
    setSelectedId(getDefaultSelectedId(catalogs));
  }, [catalogs, selectedId]);

  useEffect(() => {
    const nextRefreshKey = String(refreshKey ?? '');
    if (!nextRefreshKey || nextRefreshKey === lastRefreshKeyRef.current) return;
    lastRefreshKeyRef.current = nextRefreshKey;

    const generation = ++externalRefreshGenerationRef.current;
    externalRefreshInFlightRef.current = true;
    const requestedCatalogCode = focusCatalogCode?.trim();

    void (async () => {
      const nextCatalogs = await loadCatalogs(filters, pagination, true, requestedCatalogCode);
      if (generation !== externalRefreshGenerationRef.current) return;
      const catalog =
        nextCatalogs.find((item) => item.id === selectedId) ??
        (requestedCatalogCode
          ? nextCatalogs.find((item) => item.catalogCode === requestedCatalogCode)
          : undefined) ??
        nextCatalogs[0];
      if (catalog) {
        await loadDetails(catalog);
      }
    })().finally(() => {
      if (generation === externalRefreshGenerationRef.current) {
        externalRefreshInFlightRef.current = false;
      }
    });
  }, [filters, focusCatalogCode, loadCatalogs, loadDetails, pagination, refreshKey, selectedId]);

  useEffect(() => {
    if (externalRefreshInFlightRef.current) return;
    const catalog = catalogs.find((item) => item.id === selectedId);
    if (!catalog) {
      setDetails([]);
      return;
    }
    void loadDetails(catalog);
  }, [selectedId, loadDetails]);

  useEffect(() => {
    if (!catalogDraft || catalogDraft.id !== selectedId) {
      setCatalogDraft(null);
    }
    setSyncOpen(false);
    syncForm.resetFields();
    setSyncResId('');
    setSyncTableId('');
    setSyncTableOptions([]);
    setSyncFieldOptions([]);
    setFieldDescOpen(false);
    fieldDescForm.resetFields();
  }, [catalogDraft, selectedId, syncForm, fieldDescForm]);

  const applyFilters = useCallback(() => {
    const nextPagination = { ...INITIAL_PAGINATION, pageSize: pagination.pageSize };
    setFilters(draftFilters);
    setPagination(nextPagination);
    void loadCatalogs(draftFilters, nextPagination);
  }, [draftFilters, loadCatalogs, pagination.pageSize]);

  const resetFilters = useCallback(() => {
    setDraftFilters(EMPTY_FILTERS);
    setFilters(EMPTY_FILTERS);
    setPagination(INITIAL_PAGINATION);
    void loadCatalogs(EMPTY_FILTERS, INITIAL_PAGINATION);
  }, [loadCatalogs]);

  const updateCatalogDraft = useCallback((patch: Partial<DictCatalog>) => {
    setCatalogDraft((previous) => (previous ? { ...previous, ...patch } : previous));
  }, []);

  const startEditCatalog = useCallback((catalog: DictCatalog) => {
    setSelectedId(catalog.id);
    setCatalogDraft({ ...catalog });
  }, []);

  const createCatalog = useCallback(() => {
    if (pagination.current !== 1) {
      setPagination({
        ...INITIAL_PAGINATION,
        pageSize: pagination.pageSize,
      });
    }
    const nextCatalog = createDraftCatalog();
    setCatalogs((previous) => [nextCatalog, ...previous]);
    setSelectedId(nextCatalog.id);
    setCatalogDraft({ ...nextCatalog });
    notifySuccess(adminText('dictionaryAddedSaveItToWriteItToTheServer'));
  }, [notifySuccess, pagination.current, pagination.pageSize]);

  const cancelCatalogEdit = useCallback((catalog: DictCatalog) => {
    if (isDraftCatalog(catalog)) {
      setCatalogs((previous) => {
        const nextCatalogs = previous.filter((item) => item.id !== catalog.id);
        setSelectedId((current) =>
          current === catalog.id ? getDefaultSelectedId(nextCatalogs) : current,
        );
        return nextCatalogs;
      });
      setDetails((previous) => previous.filter((detail) => detail.dictionaryId !== catalog.id));
      setDetailDrafts((previous) => {
        const rest = { ...previous };
        for (const [detailId, detail] of Object.entries(previous)) {
          if (detail.dictionaryId === catalog.id) {
            delete rest[detailId];
          }
        }
        return rest;
      });
    }
    setCatalogDraft(null);
  }, []);

  const persistCatalog = useCallback(
    async (catalog: DictCatalog, nextDetails: DictDetail[], action: AdminHostAction) => {
      const payload = buildDictionaryPayload(catalog, nextDetails);
      setSaving(true);
      try {
        const result = await invokeAction(action, {
          rowId: catalog.catalogCode,
          record: payload,
        });
        if (!result.ok) {
          if (
            result.data &&
            typeof result.data === 'object' &&
            'resourceCreated' in result.data &&
            result.data.resourceCreated === true
          ) {
            setCatalogDraft(null);
            setCatalogs((previous) => previous.filter((item) => item.id !== catalog.id));
            setSelectedId('');
          }
          notifyWarning(result.reason ?? adminText('failedToSaveTheDictionary'));
          return false;
        }

        const fallbackCatalog = { ...catalog, raw: payload, isNew: false };
        const normalizedCatalog = normalizeDetailCatalog(result.data ?? payload, fallbackCatalog);
        const nextId = normalizedCatalog.catalogCode || catalog.catalogCode || catalog.id;
        const savedCatalog: DictCatalog = {
          ...normalizedCatalog,
          id: nextId,
          isNew: false,
          raw: {
            ...payload,
            ...(normalizedCatalog.raw ?? {}),
          },
        };
        const responseDetails = normalizeDetails(result.data, nextId);
        const savedDetails = (responseDetails.length > 0 ? responseDetails : nextDetails).map(
          (detail, index) => ({
            ...detail,
            id: detail.dataCode || detail.id,
            dictionaryId: nextId,
            dataOrder: Number(detail.dataOrder || index + 1),
          }),
        );

        setCatalogs((previous) => {
          let replaced = false;
          const nextCatalogs = previous.map((item) => {
            if (item.id === catalog.id || item.id === nextId) {
              replaced = true;
              return savedCatalog;
            }
            return item;
          });
          return replaced ? nextCatalogs : [savedCatalog, ...nextCatalogs];
        });
        setDetails((previous) => [
          ...previous.filter(
            (detail) => detail.dictionaryId !== catalog.id && detail.dictionaryId !== nextId,
          ),
          ...savedDetails,
        ]);
        if (action === 'create') {
          setTotal((previous) => previous + 1);
        }
        setSelectedId(nextId);
        setCatalogDraft(null);
        return true;
      } catch (error) {
        notifyError(
          error instanceof Error ? error.message : adminText('failedToSaveTheDictionary'),
        );
        return false;
      } finally {
        setSaving(false);
      }
    },
    [invokeAction, notifyError, notifyWarning],
  );

  const saveCatalog = useCallback(async () => {
    if (!selectedCatalog || !catalogDraft) return;
    const catalogName = catalogDraft.catalogName.trim();
    const catalogCode = catalogDraft.catalogCode.trim();
    if (!catalogName) {
      notifyWarning(adminText('enterADictionaryName'));
      return;
    }
    if (!catalogCode) {
      notifyWarning(adminText('enterADictionaryCode'));
      return;
    }
    if (
      catalogs.some(
        (catalog) => catalog.id !== selectedCatalog.id && catalog.catalogCode === catalogCode,
      )
    ) {
      notifyWarning(adminText('dictionaryCodeAlreadyExists'));
      return;
    }

    const nextCatalog: DictCatalog = {
      ...selectedCatalog,
      ...catalogDraft,
      catalogName,
      catalogCode,
      catalogDesc: catalogDraft.catalogDesc.trim(),
      raw: {
        ...(selectedCatalog.raw ?? {}),
        ...(catalogDraft.raw ?? {}),
      },
    };
    const action: AdminHostAction = selectedCatalog.isNew ? 'create' : 'update';
    const saved = await persistCatalog(nextCatalog, selectedDetails, action);
    if (saved) {
      notifySuccess(adminText('saved3') + catalogName + '」。');
    }
  }, [
    catalogDraft,
    catalogs,
    notifySuccess,
    notifyWarning,
    persistCatalog,
    selectedCatalog,
    selectedDetails,
  ]);

  const copyCatalogCode = useCallback(async (catalogCode: string) => {
    await copyAdminText({
      value: catalogCode,
    });
  }, []);

  const deleteCatalog = useCallback(
    async (catalog: DictCatalog) => {
      if (catalog.isNew) {
        setCatalogs((previous) => previous.filter((item) => item.id !== catalog.id));
        setDetails((previous) => previous.filter((detail) => detail.dictionaryId !== catalog.id));
        setDetailDrafts((previous) => {
          const rest = { ...previous };
          for (const [detailId, detail] of Object.entries(previous)) {
            if (detail.dictionaryId === catalog.id) {
              delete rest[detailId];
            }
          }
          return rest;
        });
        setCatalogDraft(null);
        notifySuccess(adminText('removed') + catalog.catalogName + '」。');
        return;
      }
      setSaving(true);
      try {
        const result = await invokeAction('delete', {
          rowId: catalog.catalogCode,
          record: catalog.raw ?? catalog,
        });
        if (!result.ok) {
          notifyWarning(result.reason ?? adminText('failedToDeleteTheDictionary'));
          return;
        }
        setCatalogs((previous) => previous.filter((item) => item.id !== catalog.id));
        setDetails((previous) => previous.filter((detail) => detail.dictionaryId !== catalog.id));
        setDetailDrafts((previous) => {
          const rest = { ...previous };
          for (const [detailId, detail] of Object.entries(previous)) {
            if (detail.dictionaryId === catalog.id) {
              delete rest[detailId];
            }
          }
          return rest;
        });
        setCatalogDraft(null);
        setTotal((previous) => Math.max(0, previous - 1));
        notifySuccess(adminText('deleted3') + catalog.catalogName + '」。');
      } catch (error) {
        notifyError(
          error instanceof Error ? error.message : adminText('failedToDeleteTheDictionary'),
        );
      } finally {
        setSaving(false);
      }
    },
    [invokeAction, notifyError, notifySuccess, notifyWarning],
  );

  const catalogTableColumns = useMemo<TableColumnsType<DictCatalog>>(
    () => [
      {
        title: adminText('dictionaryCode'),
        dataIndex: 'catalogCode',
        key: 'catalogCode',
        ellipsis: true,
        render: (value: string, catalog) => {
          const isEditing = catalogDraft?.id === catalog.id;
          if (isEditing && catalogDraft) {
            return (
              <Input
                size="small"
                value={catalogDraft.catalogCode}
                readOnly={!catalog.isNew}
                placeholder={adminText('enterDictionaryCode')}
                onClick={(event) => event.stopPropagation()}
                onChange={(event) =>
                  updateCatalogDraft({ catalogCode: getAdminInputEventValue(event) })
                }
              />
            );
          }
          return (
            <span className="admin-list-code-cell">
              <span className="admin-list-code-text" title={value}>
                {value || '-'}
              </span>
              {value ? (
                <Tooltip title={getAdminCopyTooltip(adminText('dictionaryCode'))}>
                  <Button
                    size="small"
                    className="admin-icon-button"
                    icon={<Copy size={12} />}
                    onClick={(event) => {
                      event.stopPropagation();
                      void copyCatalogCode(value);
                    }}
                  />
                </Tooltip>
              ) : null}
            </span>
          );
        },
      },
      {
        title: adminText('dictionaryName'),
        dataIndex: 'catalogName',
        key: 'catalogName',
        ellipsis: true,
        render: (_value: string, catalog) => {
          const isEditing = catalogDraft?.id === catalog.id;
          if (isEditing && catalogDraft) {
            return (
              <Input
                size="small"
                value={catalogDraft.catalogName}
                placeholder={adminText('enterDictionaryName')}
                onClick={(event) => event.stopPropagation()}
                onChange={(event) =>
                  updateCatalogDraft({ catalogName: getAdminInputEventValue(event) })
                }
              />
            );
          }
          return catalog.catalogName || '-';
        },
      },
      {
        title: adminText('dictionaryStructure'),
        dataIndex: 'catalogType',
        key: 'catalogType',
        ellipsis: true,
        render: (value: DictCatalogType, catalog) => {
          const isEditing = catalogDraft?.id === catalog.id;
          if (isEditing && catalogDraft) {
            return (
              <div onClick={(event) => event.stopPropagation()}>
                <Select
                  size="small"
                  value={catalogDraft.catalogType}
                  popupMatchSelectWidth={false}
                  options={getCatalogTypeOptions()}
                  onChange={(nextValue) =>
                    updateCatalogDraft({ catalogType: nextValue as DictCatalogType })
                  }
                />
              </div>
            );
          }
          return CATALOG_TYPE_LABELS[value];
        },
      },
      {
        title: adminText('dictionaryDescription2'),
        dataIndex: 'catalogDesc',
        key: 'catalogDesc',
        ellipsis: true,
        render: (_value: string, catalog) => {
          const isEditing = catalogDraft?.id === catalog.id;
          if (isEditing && catalogDraft) {
            return (
              <Input
                size="small"
                value={catalogDraft.catalogDesc}
                placeholder={adminText('enterDictionaryDescription')}
                onClick={(event) => event.stopPropagation()}
                onChange={(event) =>
                  updateCatalogDraft({ catalogDesc: getAdminInputEventValue(event) })
                }
              />
            );
          }
          return catalog.catalogDesc || '-';
        },
      },
      {
        title: adminText('createdAt'),
        dataIndex: 'createTime',
        key: 'createTime',
        ellipsis: true,
        render: (value: string | undefined) => value || '-',
      },
      ...(!isReadOnly
        ? [
            {
              title: adminText('operations'),
              key: 'actions',
              width: 70,
              className: 'admin-table__actions-cell',
              render: (_: unknown, catalog: DictCatalog) => {
                const isEditing = catalogDraft?.id === catalog.id;
                const canDelete = canDeleteCatalog(catalog);
                const rowDisabled = saving || (Boolean(catalogDraft) && !isEditing);
                return (
                  <span className="admin-table__actions">
                    {isEditing ? (
                      <>
                        <Tooltip title={adminText('saveDictionary')}>
                          <Button
                            size="small"
                            className="admin-icon-button"
                            icon={<Check size={14} />}
                            disabled={saving}
                            onClick={(event) => {
                              event.stopPropagation();
                              void saveCatalog();
                            }}
                          />
                        </Tooltip>
                        <Tooltip title={adminText('cancelEditing')}>
                          <Button
                            size="small"
                            className="admin-icon-button admin-icon-button--danger"
                            icon={<X size={14} />}
                            disabled={saving}
                            onClick={(event) => {
                              event.stopPropagation();
                              if (catalogDraft) {
                                cancelCatalogEdit(catalogDraft);
                              }
                            }}
                          />
                        </Tooltip>
                      </>
                    ) : (
                      <>
                        <Tooltip title={adminText('editDictionaryInformation')}>
                          <Button
                            size="small"
                            className="admin-icon-button"
                            icon={<Pencil size={14} />}
                            disabled={rowDisabled}
                            onClick={(event) => {
                              event.stopPropagation();
                              startEditCatalog(catalog);
                            }}
                          />
                        </Tooltip>
                        {!disableListDelete ? (
                          <Tooltip
                            title={
                              canDelete
                                ? adminText('deleteDictionary')
                                : adminText('builtInSystemDictionariesCannotBeDeleted')
                            }
                          >
                            <span onClick={(event) => event.stopPropagation()}>
                              <Popconfirm
                                title={adminText('deleteDictionaryConfirm', {
                                  name:
                                    catalog.catalogName ||
                                    catalog.catalogCode ||
                                    adminText('unnamedDictionary'),
                                })}
                                okText={adminText('delete')}
                                cancelText={adminText('cancel')}
                                disabled={rowDisabled || !canDelete}
                                onConfirm={(event) => {
                                  event?.stopPropagation();
                                  void deleteCatalog(catalog);
                                }}
                              >
                                <Button
                                  size="small"
                                  className="admin-icon-button admin-icon-button--danger"
                                  icon={<Trash2 size={14} />}
                                  disabled={rowDisabled || !canDelete}
                                />
                              </Popconfirm>
                            </span>
                          </Tooltip>
                        ) : null}
                      </>
                    )}
                  </span>
                );
              },
            } satisfies TableColumnsType<DictCatalog>[number],
          ]
        : []),
    ],
    [
      locale,
      catalogDraft,
      cancelCatalogEdit,
      copyCatalogCode,
      deleteCatalog,
      isReadOnly,
      saving,
      saveCatalog,
      startEditCatalog,
      updateCatalogDraft,
      disableListDelete,
    ],
  );

  const createDetail = useCallback(() => {
    if (!selectedCatalog) return;
    const suffix = Date.now().toString(36).toUpperCase();
    const nextDetail: DictDetail = {
      id: createDetailId(),
      dictionaryId: selectedCatalog.id,
      dataCode: 'ITEM_' + suffix,
      dataValue: adminText('newEntry'),
      dataOrder: 0,
      parentCode: '',
      extraCode: '',
      dataDesc: '',
      dataStatus: 'enabled',
    };
    setDetails((previous) => [nextDetail, ...previous]);
    setDetailDrafts((previous) => ({ ...previous, [nextDetail.id]: nextDetail }));
    notifySuccess(adminText('dictionaryEntryAdded'));
  }, [notifySuccess, selectedDetails, selectedCatalog]);

  const cancelDetailEdit = useCallback((detail: DictDetail) => {
    if (isDraftDetail(detail)) {
      setDetails((previous) => previous.filter((item) => item.id !== detail.id));
      setDetailDrafts((previous) => {
        const { [detail.id]: _removed, ...rest } = previous;
        return rest;
      });
      return;
    }
    setDetailDrafts((previous) => {
      const { [detail.id]: _removed, ...rest } = previous;
      return rest;
    });
  }, []);

  const openImportPicker = useCallback(() => {
    if (!selectedCatalog || Boolean(selectedCatalog.isNew)) {
      notifyWarning(adminText('saveDictionaryInformationBeforeImporting'));
      return;
    }
    if (catalogDraft) {
      notifyWarning(adminText('saveDictionaryInformationFirst'));
      return;
    }
    resetAndOpenAdminFileInput(importInputRef.current);
  }, [catalogDraft, notifyWarning, selectedCatalog]);

  const importExcel = useCallback(
    async (event: ChangeEvent<HTMLInputElement>) => {
      const input = event.currentTarget;
      const file = input.files?.[0];
      resetAdminFileInputValue(input);
      if (!file || !selectedCatalog) return;
      setSaving(true);
      try {
        const result = await invokeAction('import', {
          rowId: selectedCatalog.catalogCode,
          record: selectedCatalog.raw ?? selectedCatalog,
          file,
        });
        if (!result.ok) {
          notifyWarning(result.reason ?? adminText('dictionaryImportFailed'));
          return;
        }
        await loadDetails(selectedCatalog);
        notifySuccess(adminText('dictionaryExcelImported'));
      } catch (error) {
        notifyError(error instanceof Error ? error.message : adminText('dictionaryImportFailed'));
      } finally {
        setSaving(false);
      }
    },
    [invokeAction, loadDetails, notifyError, notifySuccess, notifyWarning, selectedCatalog],
  );

  const exportExcel = useCallback(async () => {
    if (!selectedCatalog || Boolean(selectedCatalog.isNew)) {
      notifyWarning(adminText('saveDictionaryInformationBeforeExporting'));
      return;
    }
    if (catalogDraft) {
      notifyWarning(adminText('saveDictionaryInformationFirst'));
      return;
    }
    setExporting(true);
    try {
      const result = await invokeAction('export', {
        rowId: selectedCatalog.catalogCode,
        record: selectedCatalog.raw ?? selectedCatalog,
      });
      if (!result.ok) {
        notifyWarning(result.reason ?? adminText('dictionaryExportFailed'));
        return;
      }
      const url = resolveDownloadUrl(result.data);
      if (!url) {
        notifyWarning(adminText('dictionaryExportDidNotReturnADownloadUrl'));
        return;
      }
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = (selectedCatalog.catalogCode || 'dictionary') + '.xlsx';
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      if (url.startsWith('blob:')) {
        window.setTimeout(() => URL.revokeObjectURL(url), 30000);
      }
      notifySuccess(adminText('dictionaryExcelExported'));
    } catch (error) {
      notifyError(error instanceof Error ? error.message : adminText('dictionaryExportFailed'));
    } finally {
      setExporting(false);
    }
  }, [catalogDraft, invokeAction, notifyError, notifySuccess, notifyWarning, selectedCatalog]);

  const loadSyncResources = useCallback(async () => {
    setSyncResourceLoading(true);
    try {
      const result = await invokeAction('syncResources', {
        record: { serviceType: 'D' },
      });
      if (!result.ok) {
        notifyWarning(result.reason ?? adminText('failedToLoadDatabaseList'));
        setSyncResourceOptions([]);
        return;
      }
      setSyncResourceOptions(normalizeSyncResourceOptions(result.data));
    } catch (error) {
      notifyError(error instanceof Error ? error.message : adminText('failedToLoadDatabaseList'));
    } finally {
      setSyncResourceLoading(false);
    }
  }, [invokeAction, notifyError, notifyWarning]);

  const loadSyncTables = useCallback(
    async (resourceId: string) => {
      if (!resourceId) {
        setSyncTableOptions([]);
        return;
      }
      setSyncTableLoading(true);
      try {
        const result = await invokeAction('syncTables', {
          record: { resId: resourceId, serviceId: resourceId, resourceId },
        });
        if (!result.ok) {
          notifyWarning(result.reason ?? adminText('failedToLoadTables'));
          setSyncTableOptions([]);
          return;
        }
        setSyncTableOptions(normalizeSyncTableOptions(result.data));
      } catch (error) {
        notifyError(error instanceof Error ? error.message : adminText('failedToLoadTables'));
      } finally {
        setSyncTableLoading(false);
      }
    },
    [invokeAction, notifyError, notifyWarning],
  );

  const loadSyncFields = useCallback(
    async (tableId: string) => {
      if (!tableId) {
        setSyncFieldOptions([]);
        return;
      }
      setSyncFieldLoading(true);
      try {
        const result = await invokeAction('syncFields', {
          record: { tableId },
        });
        if (!result.ok) {
          notifyWarning(result.reason ?? adminText('failedToLoadFieldList'));
          setSyncFieldOptions([]);
          return;
        }
        setSyncFieldOptions(normalizeSyncFieldOptions(result.data));
      } catch (error) {
        notifyError(error instanceof Error ? error.message : adminText('failedToLoadFieldList'));
      } finally {
        setSyncFieldLoading(false);
      }
    },
    [invokeAction, notifyError, notifyWarning],
  );

  const openSyncModal = useCallback(() => {
    if (!selectedCatalog || Boolean(selectedCatalog.isNew)) {
      notifyWarning(adminText('saveDictionaryInformationBeforeSynchronizing'));
      return;
    }
    if (catalogDraft) {
      notifyWarning(adminText('saveDictionaryInformationFirst'));
      return;
    }
    syncForm.resetFields();
    setSyncResId('');
    setSyncTableId('');
    setSyncTableOptions([]);
    setSyncFieldOptions([]);
    setSyncOpen(true);
    void loadSyncResources();
  }, [catalogDraft, loadSyncResources, notifyWarning, selectedCatalog, syncForm]);

  const handleSyncValuesChange = useCallback(
    (changed: Partial<SyncFormData>) => {
      if ('resId' in changed) {
        const resId = changed.resId ?? '';
        setSyncResId(resId);
        setSyncTableId('');
        syncForm.setFieldsValue({
          tableId: undefined,
          valueKey: undefined,
          titleKey: undefined,
          sort: undefined,
        });
        setSyncTableOptions([]);
        setSyncFieldOptions([]);
        void loadSyncTables(resId);
      } else if ('tableId' in changed) {
        const tableId = changed.tableId ?? '';
        setSyncTableId(tableId);
        syncForm.setFieldsValue({
          valueKey: undefined,
          titleKey: undefined,
          sort: undefined,
        });
        setSyncFieldOptions([]);
        void loadSyncFields(tableId);
      }
    },
    [loadSyncTables, loadSyncFields, syncForm],
  );

  const submitSyncDetails = useCallback(async () => {
    if (!selectedCatalog) return;
    let formValues: SyncFormData;
    try {
      formValues = await syncForm.validateFields();
    } catch {
      return;
    }
    setSyncLoading(true);
    try {
      const result = await invokeAction('syncRows', {
        record: formValues,
      });
      if (!result.ok) {
        notifyWarning(result.reason ?? adminText('failedToLoadSynchronizationData'));
        return;
      }
      const nextDetails = buildSyncedDetails(
        extractCollectionRows(result.data),
        formValues,
        selectedCatalog,
      );
      if (nextDetails.length === 0) {
        notifyWarning(adminText('noDictionaryEntriesToSynchronize'));
        return;
      }
      const saved = await persistCatalog(
        selectedCatalog,
        nextDetails,
        selectedCatalog.isNew ? 'create' : 'update',
      );
      if (!saved) return;
      setDetailDrafts({});
      setSyncOpen(false);
      notifySuccess(adminText('dictionaryEntriesSynchronizedAndSaved'));
    } catch (error) {
      notifyError(
        error instanceof Error ? error.message : adminText('failedToLoadSynchronizationData'),
      );
    } finally {
      setSyncLoading(false);
    }
  }, [
    invokeAction,
    notifyError,
    notifySuccess,
    notifyWarning,
    persistCatalog,
    selectedCatalog,
    syncForm,
  ]);

  const openFieldDescModal = useCallback(() => {
    if (!selectedCatalog) return;
    if (catalogDraft) {
      notifyWarning(adminText('saveDictionaryInformationFirst'));
      return;
    }
    fieldDescForm.setFieldsValue(normalizeFieldDescDraft(selectedCatalog.raw?.fieldDesc));
    setFieldDescOpen(true);
  }, [catalogDraft, fieldDescForm, notifyWarning, selectedCatalog]);

  const saveFieldDesc = useCallback(async () => {
    if (!selectedCatalog) return;
    const draft = fieldDescForm.getFieldsValue(true) as FieldDescDraft;
    const nextCatalog: DictCatalog = {
      ...selectedCatalog,
      raw: {
        ...(selectedCatalog.raw ?? {}),
        fieldDesc: buildFieldDescPayload(draft),
      },
    };
    const saved = await persistCatalog(
      nextCatalog,
      selectedDetails,
      selectedCatalog.isNew ? 'create' : 'update',
    );
    if (!saved) return;
    setFieldDescOpen(false);
    notifySuccess(adminText('fieldDescriptionsSaved'));
  }, [fieldDescForm, notifySuccess, persistCatalog, selectedCatalog, selectedDetails]);

  const getDetailDraft = useCallback(
    (detail: DictDetail) => detailDrafts[detail.id] ?? detail,
    [detailDrafts],
  );

  const updateDetailDraft = useCallback(
    (detail: DictDetail, patch: Partial<DictDetail>) => {
      setDetailDrafts((previous) => ({
        ...previous,
        [detail.id]: {
          ...getDetailDraft(detail),
          ...patch,
        },
      }));
    },
    [getDetailDraft],
  );

  const validateDetail = useCallback(
    (draft: DictDetail): boolean => {
      if (!draft.dataCode.trim()) {
        notifyWarning(adminText('enterAnEntryCode'));
        return false;
      }
      if (!draft.dataValue.trim()) {
        notifyWarning(adminText('enterAnEntryName'));
        return false;
      }
      const duplicated = selectedDetails.some(
        (detail) => detail.id !== draft.id && detail.dataCode === draft.dataCode.trim(),
      );
      if (duplicated) {
        notifyWarning(adminText('entryCodeAlreadyExists'));
        return false;
      }
      if (selectedCatalog?.catalogType === 'tree') {
        const parentCode = draft.parentCode.trim();
        if (parentCode === draft.dataCode.trim()) {
          notifyWarning(adminText('parentCodeCannotBeTheSameAsTheEntryCode'));
          return false;
        }
        if (parentCode && !selectedDetails.some((detail) => detail.dataCode === parentCode)) {
          notifyWarning(adminText('parentCodeDoesNotExist'));
          return false;
        }
      }
      return true;
    },
    [notifyWarning, selectedCatalog?.catalogType, selectedDetails],
  );

  const saveDetail = useCallback(
    async (detail: DictDetail) => {
      if (!selectedCatalog) return;
      if (catalogDraft) {
        notifyWarning(adminText('saveDictionaryInformationFirst'));
        return;
      }
      const currentDraft = getDetailDraft(detail);
      const draft = {
        ...currentDraft,
        dataCode: currentDraft.dataCode.trim(),
        dataValue: currentDraft.dataValue.trim(),
        parentCode: currentDraft.parentCode.trim(),
        extraCode: currentDraft.extraCode.trim(),
        dataDesc: currentDraft.dataDesc.trim(),
      };
      if (!validateDetail(draft)) return;
      const nextDetails = selectedDetails.map((item) => (item.id === detail.id ? draft : item));
      const saved = await persistCatalog(
        selectedCatalog,
        nextDetails,
        selectedCatalog.isNew ? 'create' : 'update',
      );
      if (!saved) return;
      setDetailDrafts((previous) => {
        const { [detail.id]: _removed, ...rest } = previous;
        return rest;
      });
      notifySuccess(adminText('saved3') + draft.dataValue + '」。');
    },
    [
      catalogDraft,
      getDetailDraft,
      notifySuccess,
      notifyWarning,
      persistCatalog,
      selectedCatalog,
      selectedDetails,
      validateDetail,
    ],
  );

  const deleteDetail = useCallback(
    async (detail: DictDetail) => {
      if (!selectedCatalog) return;
      if (catalogDraft) {
        notifyWarning(adminText('saveDictionaryInformationFirst'));
        return;
      }
      if (selectedCatalog.isNew) {
        setDetails((previous) => previous.filter((item) => item.id !== detail.id));
        setDetailDrafts((previous) => {
          const { [detail.id]: _removed, ...rest } = previous;
          return rest;
        });
        notifySuccess(adminText('removed') + detail.dataValue + '」。');
        return;
      }
      if (selectedDetails.some((item) => item.parentCode === detail.dataCode)) {
        notifyWarning(adminText('deleteChildEntriesFirst'));
        return;
      }
      const nextDetails = selectedDetails
        .filter((item) => item.id !== detail.id)
        .map((item, index) => ({ ...item, dataOrder: index + 1 }));
      const saved = await persistCatalog(
        selectedCatalog,
        nextDetails,
        selectedCatalog.isNew ? 'create' : 'update',
      );
      if (!saved) return;
      setDetailDrafts((previous) => {
        const { [detail.id]: _removed, ...rest } = previous;
        return rest;
      });
      notifySuccess(adminText('deleted3') + detail.dataValue + '」。');
    },
    [catalogDraft, notifySuccess, notifyWarning, persistCatalog, selectedCatalog, selectedDetails],
  );

  const activeEditingDetailId = useMemo(
    () => Object.keys(detailDrafts)[0] ?? null,
    [locale, detailDrafts],
  );

  const detailToolbarDisabled = useMemo(
    () =>
      isReadOnly ||
      detailLoading ||
      saving ||
      Boolean(catalogDraft) ||
      Boolean(selectedCatalog?.isNew) ||
      Boolean(activeEditingDetailId),
    [
      locale,
      activeEditingDetailId,
      catalogDraft,
      detailLoading,
      isReadOnly,
      saving,
      selectedCatalog?.isNew,
    ],
  );

  const detailDragDisabled = useMemo(
    () => detailToolbarDisabled || selectedDetails.length < 2,
    [locale, detailToolbarDisabled, selectedDetails.length],
  );

  const reorderDetails = useCallback(
    async (reorderedDetails: DictDetail[]) => {
      if (!selectedCatalog) return;
      const nextDetails = reorderedDetails.map((detail) => ({
        ...detail,
        raw: {
          ...(detail.raw ?? {}),
          dataOrder: detail.dataOrder,
          parentCode: detail.parentCode,
        },
      }));

      if (selectedCatalog.isNew) {
        setDetails((previous) => [
          ...previous.filter((detail) => detail.dictionaryId !== selectedCatalog.id),
          ...nextDetails,
        ]);
        notifySuccess(adminText('entryOrderUpdated'));
        return;
      }

      const saved = await persistCatalog(selectedCatalog, nextDetails, 'update');
      if (saved) {
        notifySuccess(adminText('entryOrderUpdated'));
      }
    },
    [notifySuccess, persistCatalog, selectedCatalog],
  );

  const detailColumns = useMemo<AdminTableTreeColumn<DictDetail>[]>(
    () => [
      ...(!isReadOnly
        ? [
            {
              title: '',
              key: 'sort',
              width: 'auto',
              className: 'admin-table__drag-cell',
              render: () => <AdminTableTreeDragHandle depth={0} />,
            } satisfies AdminTableTreeColumn<DictDetail>,
          ]
        : []),
      {
        title: adminText('name'),
        dataIndex: 'dataValue',
        key: 'dataValue',
        ellipsis: true,
        render: (_value, row) => {
          const detail = row.record;
          const draft = getDetailDraft(detail);
          const isEditing = Boolean(detailDrafts[detail.id]);
          const content = isEditing ? (
            <Input
              size="small"
              value={draft.dataValue}
              onChange={(event) =>
                updateDetailDraft(detail, { dataValue: getAdminInputEventValue(event) })
              }
            />
          ) : (
            draft.dataValue || '-'
          );
          return selectedCatalog?.catalogType === 'tree' ? (
            <AdminTableTreeIndent depth={row.depth}>{content}</AdminTableTreeIndent>
          ) : (
            content
          );
        },
      },
      {
        title: adminText('code'),
        dataIndex: 'dataCode',
        key: 'dataCode',
        ellipsis: true,
        render: (_value, row) => {
          const detail = row.record;
          const draft = getDetailDraft(detail);
          const isEditing = Boolean(detailDrafts[detail.id]);
          return isEditing ? (
            <Input
              size="small"
              value={draft.dataCode}
              onChange={(event) =>
                updateDetailDraft(detail, { dataCode: getAdminInputEventValue(event) })
              }
            />
          ) : (
            draft.dataCode || '-'
          );
        },
      },
      ...(selectedCatalog?.catalogType === 'tree'
        ? [
            {
              title: adminText('parentCode'),
              dataIndex: 'parentCode',
              key: 'parentCode',
              ellipsis: true,
              render: (_value, row) => {
                const detail = row.record;
                const draft = getDetailDraft(detail);
                const isEditing = Boolean(detailDrafts[detail.id]);
                return isEditing ? (
                  <Input
                    size="small"
                    value={draft.parentCode}
                    onChange={(event) =>
                      updateDetailDraft(detail, { parentCode: getAdminInputEventValue(event) })
                    }
                  />
                ) : (
                  draft.parentCode || '-'
                );
              },
            } satisfies AdminTableTreeColumn<DictDetail>,
          ]
        : []),
      {
        title: adminText('extraCode'),
        dataIndex: 'extraCode',
        key: 'extraCode',
        ellipsis: true,
        render: (_value, row) => {
          const detail = row.record;
          const draft = getDetailDraft(detail);
          const isEditing = Boolean(detailDrafts[detail.id]);
          return isEditing ? (
            <Input
              size="small"
              value={draft.extraCode}
              onChange={(event) =>
                updateDetailDraft(detail, { extraCode: getAdminInputEventValue(event) })
              }
            />
          ) : (
            draft.extraCode || '-'
          );
        },
      },
      {
        title: adminText('notes'),
        dataIndex: 'dataDesc',
        key: 'dataDesc',
        ellipsis: true,
        render: (_value, row) => {
          const detail = row.record;
          const draft = getDetailDraft(detail);
          const isEditing = Boolean(detailDrafts[detail.id]);
          return isEditing ? (
            <Input
              size="small"
              value={draft.dataDesc}
              onChange={(event) =>
                updateDetailDraft(detail, { dataDesc: getAdminInputEventValue(event) })
              }
            />
          ) : (
            draft.dataDesc || '-'
          );
        },
      },
      {
        title: adminText('enabled'),
        dataIndex: 'dataStatus',
        key: 'dataStatus',
        align: 'center',
        className: 'admin-dictionary-detail-table__status-cell',
        render: (_value, row) => {
          const detail = row.record;
          const draft = getDetailDraft(detail);
          const isEditing = Boolean(detailDrafts[detail.id]);
          return isEditing ? (
            <Switch
              size="small"
              checked={draft.dataStatus === 'enabled'}
              checkedChildren={STATUS_LABELS.enabled}
              unCheckedChildren={STATUS_LABELS.disabled}
              onChange={(checked) =>
                updateDetailDraft(detail, {
                  dataStatus: checked ? 'enabled' : 'disabled',
                })
              }
            />
          ) : (
            <span className="admin-dictionary-detail-table__status-value">
              {draft.dataStatus === 'enabled' ? <Check size={14} /> : '-'}
            </span>
          );
        },
      },
      ...(!isReadOnly
        ? [
            {
              title: adminText('operations'),
              key: 'actions',
              width: 70,
              className: 'admin-table__actions-cell',
              render: (_value: unknown, row: { record: DictDetail }) => {
                const detail = row.record;
                const isEditing = Boolean(detailDrafts[detail.id]);
                const hasChildren = selectedDetails.some(
                  (item) => item.parentCode === detail.dataCode,
                );
                const rowDisabled =
                  saving ||
                  Boolean(catalogDraft) ||
                  Boolean(selectedCatalog?.isNew) ||
                  (Boolean(activeEditingDetailId) && !isEditing);
                return (
                  <span className="admin-table__actions">
                    {isEditing ? (
                      <>
                        <Tooltip title={adminText('saveEntry')}>
                          <Button
                            size="small"
                            className="admin-icon-button"
                            icon={<Check size={14} />}
                            disabled={saving}
                            onClick={(event) => {
                              event.stopPropagation();
                              void saveDetail(detail);
                            }}
                          />
                        </Tooltip>
                        <Tooltip title={adminText('cancelEntryEditing')}>
                          <Button
                            size="small"
                            className="admin-icon-button admin-icon-button--danger"
                            icon={<X size={14} />}
                            disabled={saving}
                            onClick={(event) => {
                              event.stopPropagation();
                              cancelDetailEdit(detail);
                            }}
                          />
                        </Tooltip>
                      </>
                    ) : (
                      <>
                        <Tooltip title={adminText('editEntry')}>
                          <Button
                            size="small"
                            className="admin-icon-button"
                            icon={<Pencil size={14} />}
                            disabled={rowDisabled}
                            onClick={(event) => {
                              event.stopPropagation();
                              setDetailDrafts((previous) => ({
                                ...previous,
                                [detail.id]: { ...detail },
                              }));
                            }}
                          />
                        </Tooltip>
                        <Tooltip
                          title={
                            hasChildren
                              ? adminText('deleteChildEntriesFirst2')
                              : adminText('deleteEntry')
                          }
                        >
                          <span onClick={(event) => event.stopPropagation()}>
                            <Popconfirm
                              title={adminText('deleteDictionaryEntryConfirm', {
                                name:
                                  detail.dataValue || detail.dataCode || adminText('unnamedEntry'),
                              })}
                              okText={adminText('delete')}
                              cancelText={adminText('cancel')}
                              disabled={rowDisabled || hasChildren}
                              onConfirm={(event) => {
                                event?.stopPropagation();
                                void deleteDetail(detail);
                              }}
                            >
                              <Button
                                size="small"
                                danger
                                className="admin-icon-button admin-icon-button--danger"
                                icon={<Trash2 size={14} />}
                                disabled={rowDisabled || hasChildren}
                              />
                            </Popconfirm>
                          </span>
                        </Tooltip>
                      </>
                    )}
                  </span>
                );
              },
            } satisfies AdminTableTreeColumn<DictDetail>,
          ]
        : []),
    ],
    [
      locale,
      activeEditingDetailId,
      catalogDraft,
      cancelDetailEdit,
      deleteDetail,
      detailDrafts,
      getDetailDraft,
      isReadOnly,
      saveDetail,
      saving,
      selectedCatalog?.catalogType,
      selectedCatalog?.isNew,
      selectedDetails,
      updateDetailDraft,
    ],
  );

  return (
    <section className="admin-page admin-management-page">
      <ResizableSplitPane defaultLeftWidth={800}>
        <div className="admin-catalog-list">
          <div className="admin-section-title">
            <span>{adminText('dataDictionaries')}</span>
            {isReadOnly ? null : (
              <div className="admin-menu-tools">
                <Tooltip title={adminText('newDictionary')}>
                  <Button
                    size="small"
                    className="admin-icon-button"
                    icon={<Plus size={14} />}
                    disabled={saving}
                    onClick={createCatalog}
                  />
                </Tooltip>
              </div>
            )}
          </div>

          <div className="admin-params-list">
            <Input
              size="small"
              allowClear
              placeholder={adminText('enterDictionaryCode')}
              value={draftFilters.catalogCode}
              onChange={(event) =>
                setDraftFilters((previous) => ({
                  ...previous,
                  catalogCode: getAdminInputEventValue(event),
                }))
              }
            />
            <Input
              size="small"
              allowClear
              placeholder={adminText('enterDictionaryName')}
              value={draftFilters.catalogName}
              onChange={(event) =>
                setDraftFilters((previous) => ({
                  ...previous,
                  catalogName: getAdminInputEventValue(event),
                }))
              }
            />
            <Select
              size="small"
              allowClear
              popupMatchSelectWidth={false}
              placeholder={adminText('selectDictionaryStructure')}
              value={draftFilters.catalogType || undefined}
              options={getCatalogTypeOptions()}
              onChange={(value) =>
                setDraftFilters((previous) => ({
                  ...previous,
                  catalogType: (value ?? '') as DictFilters['catalogType'],
                }))
              }
            />
            <div className="admin-params__actions">
              <Button
                size="small"
                type="primary"
                icon={<Search size={14} />}
                loading={listLoading}
                disabled={saving}
                onClick={applyFilters}
              >
                {adminText('search')}
              </Button>
              <Button
                size="small"
                icon={<RotateCcw size={14} />}
                disabled={listLoading || saving}
                onClick={resetFilters}
              >
                {adminText('reset')}
              </Button>
            </div>
          </div>

          {selectionMode && selectionAction ? (
            <div style={{ padding: '0 10px 8px', flexShrink: 0 }}>{selectionAction}</div>
          ) : null}

          <AdminPaginatedBlock
            paginationState={pagination}
            total={total}
            onPageChange={(nextPagination) => {
              setPagination(nextPagination);
              void loadCatalogs(filters, nextPagination);
            }}
          >
            {(paginationConfig) => (
              <Table<DictCatalog>
                className="admin-table--compact"
                size="small"
                rowKey="id"
                columns={catalogTableColumns}
                dataSource={catalogs}
                loading={listLoading}
                pagination={paginationConfig}
                tableLayout="fixed"
                scroll={{ y: '100%' }}
                locale={{
                  emptyText: listLoading
                    ? adminText('loading')
                    : adminText('noMatchingDataDictionaries'),
                }}
                rowClassName={(record) =>
                  record.id === selectedId ? 'admin-table__row--selected' : ''
                }
                {...(selectionMode
                  ? {
                      rowSelection: {
                        type: 'checkbox',
                        selectedRowKeys: selectedCatalogIds,
                        getCheckboxProps: (record) => ({
                          disabled: disabledCatalogIdSet.has(record.catalogCode),
                        }),
                        onChange: (_, selectedRows) => {
                          onSelectionChange?.(selectedRows);
                        },
                      },
                    }
                  : {})}
                onRow={(record) => ({
                  onClick: () => {
                    setSelectedId(record.id);
                  },
                })}
              />
            )}
          </AdminPaginatedBlock>
        </div>

        <div className="admin-detail-panel">
          <div className="admin-detail-summary">
            {selectedCatalogView ? (
              <div className="admin-detail-summary__headline">
                <span className="admin-detail-summary__title">
                  {selectedCatalogView.catalogName || adminText('unnamedDictionary')}
                </span>
                {selectedCatalogView.catalogDesc ? (
                  <span className="admin-detail-summary__description">
                    {selectedCatalogView.catalogDesc}
                  </span>
                ) : null}
                {selectedCatalog && !isReadOnly ? (
                  <div className="admin-detail-summary__tools">
                    <Tooltip title={adminText('addEntry')}>
                      <Button
                        size="small"
                        className="admin-icon-button"
                        icon={<Plus size={14} />}
                        loading={saving}
                        disabled={detailToolbarDisabled}
                        onClick={createDetail}
                      />
                    </Tooltip>
                    <Tooltip title={adminText('fieldDescriptions')}>
                      <Button
                        size="small"
                        className="admin-icon-button"
                        icon={<FileText size={14} />}
                        disabled={detailToolbarDisabled}
                        onClick={openFieldDescModal}
                      />
                    </Tooltip>
                    <Tooltip title={adminText('import')}>
                      <Button
                        size="small"
                        className="admin-icon-button"
                        icon={<Download size={14} />}
                        loading={saving}
                        disabled={detailToolbarDisabled}
                        onClick={openImportPicker}
                      />
                    </Tooltip>
                    <Tooltip title={adminText('export')}>
                      <Button
                        size="small"
                        className="admin-icon-button"
                        icon={<Upload size={14} />}
                        loading={exporting}
                        disabled={detailToolbarDisabled}
                        onClick={exportExcel}
                      />
                    </Tooltip>
                    <Tooltip title={adminText('synchronize')}>
                      <Button
                        size="small"
                        className="admin-icon-button"
                        icon={<RefreshCw size={14} />}
                        loading={syncLoading}
                        disabled={detailToolbarDisabled}
                        onClick={openSyncModal}
                      />
                    </Tooltip>
                  </div>
                ) : null}
              </div>
            ) : (
              <span className="admin-detail-summary__empty">
                {adminText('noDictionarySelected')}
              </span>
            )}
          </div>

          {selectedCatalog ? (
            <>
              <AdminTableTreeBlock<DictDetail>
                loading={detailLoading}
                dataSource={selectedDetails}
                columns={detailColumns}
                disabled={detailDragDisabled}
                emptyText={adminText('noEntries')}
                isTree={selectedCatalog.catalogType === 'tree'}
                getKey={(detail) => detail.id}
                getParentKey={(detail) => detail.parentCode}
                getSortValue={(detail) => detail.dataOrder}
                setParentKey={(detail, parentCode) => ({ ...detail, parentCode })}
                setSortValue={(detail, dataOrder) => ({ ...detail, dataOrder })}
                onInvalidDrop={() =>
                  notifyWarning(adminText('aParentEntryCannotBeMovedIntoItselfOrItsDescendants'))
                }
                onReorder={(nextDetails) => void reorderDetails(nextDetails)}
              />
            </>
          ) : (
            <div className="admin-empty">{adminText('noDataDictionaries')}</div>
          )}
        </div>
      </ResizableSplitPane>
      {isReadOnly ? null : (
        <>
          <input
            ref={importInputRef}
            className="dictionary-hidden-file-input"
            type="file"
            accept=".xls,.xlsx"
            onChange={importExcel}
          />
          <Modal
            title={adminText('synchronizeDataDictionary')}
            open={syncOpen}
            centered
            mask={{ closable: false }}
            forceRender
            okText={adminText('synchronizeAndSave')}
            confirmLoading={syncLoading || saving}
            onOk={submitSyncDetails}
            onCancel={() => setSyncOpen(false)}
          >
            <Form
              form={syncForm}
              labelCol={{ span: 5 }}
              className="admin-modal-form"
              initialValues={EMPTY_SYNC_FORM}
              onValuesChange={handleSyncValuesChange}
            >
              <Form.Item
                label={adminText('resource')}
                name="resId"
                rules={[{ required: true, message: adminText('selectAResource') }]}
              >
                <Select
                  showSearch
                  allowClear
                  popupMatchSelectWidth={false}
                  optionFilterProp="label"
                  placeholder={adminText('selectAResource')}
                  loading={syncResourceLoading}
                  disabled={syncLoading || saving}
                  options={syncResourceOptions}
                />
              </Form.Item>
              <Form.Item
                label={adminText('table')}
                name="tableId"
                rules={[{ required: true, message: adminText('selectATable') }]}
              >
                <Select
                  showSearch
                  allowClear
                  popupMatchSelectWidth={false}
                  optionFilterProp="label"
                  placeholder={adminText('selectDataTables')}
                  loading={syncTableLoading}
                  disabled={!syncResId || syncLoading || saving}
                  options={syncTableOptions}
                />
              </Form.Item>
              <Form.Item
                label={adminText('valueField')}
                name="valueKey"
                rules={[{ required: true, message: adminText('selectAValueField') }]}
              >
                <Select
                  showSearch
                  allowClear
                  popupMatchSelectWidth={false}
                  optionFilterProp="label"
                  placeholder={adminText('selectAValueField')}
                  loading={syncFieldLoading}
                  disabled={!syncTableId || syncLoading || saving}
                  options={syncFieldOptions}
                />
              </Form.Item>
              <Form.Item
                label={adminText('titleField')}
                name="titleKey"
                rules={[{ required: true, message: adminText('selectATitleField') }]}
              >
                <Select
                  showSearch
                  allowClear
                  popupMatchSelectWidth={false}
                  optionFilterProp="label"
                  placeholder={adminText('selectATitleField')}
                  loading={syncFieldLoading}
                  disabled={!syncTableId || syncLoading || saving}
                  options={syncFieldOptions}
                />
              </Form.Item>
              <Form.Item
                label={adminText('sortField')}
                name="sort"
                rules={[{ required: true, message: adminText('selectASortField') }]}
              >
                <Select
                  showSearch
                  allowClear
                  popupMatchSelectWidth={false}
                  optionFilterProp="label"
                  placeholder={adminText('selectASortField')}
                  loading={syncFieldLoading}
                  disabled={!syncTableId || syncLoading || saving}
                  options={syncFieldOptions}
                />
              </Form.Item>
              <Form.Item label={adminText('sequence')} name="order">
                <Radio.Group
                  disabled={syncLoading || saving}
                  options={[
                    { label: adminText('ascending'), value: 'asc' },
                    { label: adminText('descending'), value: 'desc' },
                  ]}
                />
              </Form.Item>
              <Form.Item label={adminText('filterParameters')} name="params">
                <Input.TextArea
                  rows={3}
                  placeholder={adminText('forExampleNameAdminTypeTree')}
                  disabled={syncLoading || saving}
                />
              </Form.Item>
            </Form>
          </Modal>
          <Modal
            title={adminText('fieldDescriptions')}
            open={fieldDescOpen}
            centered
            mask={{ closable: false }}
            forceRender
            okText={adminText('save')}
            cancelText={adminText('cancel')}
            width={560}
            confirmLoading={saving}
            onOk={saveFieldDesc}
            onCancel={() => setFieldDescOpen(false)}
          >
            <Form form={fieldDescForm} labelCol={{ span: 4 }} className="admin-modal-form">
              {DEFAULT_FIELD_DESC_KEYS.map((key) => (
                <Form.Item key={key} label={FIELD_DESC_LABELS[key]} name={key}>
                  <Input placeholder={key} disabled={saving} />
                </Form.Item>
              ))}
            </Form>
          </Modal>
        </>
      )}
    </section>
  );
}
