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
  list: '列表',
  tree: '树形',
};

const STATUS_LABELS: Record<DictDetailStatus, string> = {
  enabled: '启用',
  disabled: '停用',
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
  dataCode: '数据代码',
  dataValue: '数据值',
  dataOrder: '数据排序',
  parentCode: '父级代码',
  extraCode: '附加代码',
  dataDesc: '备注',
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
    catalogName: '新建字典',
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
  const [syncResId, setSyncResId] = useState('');
  const [syncTableId, setSyncTableId] = useState('');
  const [syncResourceOptions, setSyncResourceOptions] = useState<SyncOption[]>([]);
  const [syncTableOptions, setSyncTableOptions] = useState<SyncOption[]>([]);
  const [syncFieldOptions, setSyncFieldOptions] = useState<SyncOption[]>([]);
  const [fieldDescOpen, setFieldDescOpen] = useState(false);
  const [fieldDescForm] = Form.useForm<FieldDescDraft>();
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
    [disabledCatalogIds],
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
          notifyWarning(result.reason ?? '数据字典列表读取失败。');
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
        notifyError(error instanceof Error ? error.message : '数据字典列表读取失败。');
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
          notifyWarning(result.reason ?? '字典明细读取失败。');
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
        notifyError(error instanceof Error ? error.message : '字典明细读取失败。');
      } finally {
        setDetailLoading(false);
      }
    },
    [invokeAction, notifyError, notifyWarning],
  );

  // ---------- Derived State ----------

  const selectedCatalog = useMemo(
    () => catalogs.find((catalog) => catalog.id === selectedId) ?? catalogs[0],
    [catalogs, selectedId],
  );

  const selectedCatalogView = useMemo(
    () =>
      catalogDraft && selectedCatalog && catalogDraft.id === selectedCatalog.id
        ? { ...selectedCatalog, ...catalogDraft }
        : selectedCatalog,
    [catalogDraft, selectedCatalog],
  );

  const selectedDetails = useMemo(
    () =>
      selectedCatalog ? details.filter((detail) => detail.dictionaryId === selectedCatalog.id) : [],
    [details, selectedCatalog],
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
    notifySuccess('已新增字典，请保存后写入后台。');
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
          notifyWarning(result.reason ?? '字典保存失败。');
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
        notifyError(error instanceof Error ? error.message : '字典保存失败。');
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
      notifyWarning('请输入字典名称。');
      return;
    }
    if (!catalogCode) {
      notifyWarning('请输入字典编码。');
      return;
    }
    if (
      catalogs.some(
        (catalog) => catalog.id !== selectedCatalog.id && catalog.catalogCode === catalogCode,
      )
    ) {
      notifyWarning('字典编码已存在。');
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
      notifySuccess('已保存「' + catalogName + '」。');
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
        notifySuccess('已移除「' + catalog.catalogName + '」。');
        return;
      }
      setSaving(true);
      try {
        const result = await invokeAction('delete', {
          rowId: catalog.catalogCode,
          record: catalog.raw ?? catalog,
        });
        if (!result.ok) {
          notifyWarning(result.reason ?? '字典删除失败。');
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
        notifySuccess('已删除「' + catalog.catalogName + '」。');
      } catch (error) {
        notifyError(error instanceof Error ? error.message : '字典删除失败。');
      } finally {
        setSaving(false);
      }
    },
    [invokeAction, notifyError, notifySuccess, notifyWarning],
  );

  const catalogTableColumns = useMemo<TableColumnsType<DictCatalog>>(
    () => [
      {
        title: '字典编码',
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
                placeholder="请输入字典编码"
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
                <Tooltip title={getAdminCopyTooltip('字典编码')}>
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
        title: '字典名称',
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
                placeholder="请输入字典名称"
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
        title: '类别形式',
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
        title: '字典描述',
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
                placeholder="请输入字典描述"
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
        title: '创建时间',
        dataIndex: 'createTime',
        key: 'createTime',
        ellipsis: true,
        render: (value: string | undefined) => value || '-',
      },
      ...(!isReadOnly
        ? [
            {
              title: '操作',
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
                        <Tooltip title="保存字典">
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
                        <Tooltip title="取消编辑">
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
                        <Tooltip title="编辑字典信息">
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
                          <Tooltip title={canDelete ? '删除字典' : '系统内置字典不允许删除'}>
                            <span onClick={(event) => event.stopPropagation()}>
                              <Popconfirm
                                title={`删除字典（${catalog.catalogName || catalog.catalogCode || '未命名字典'}）？`}
                                okText="删除"
                                cancelText="取消"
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
      dataValue: '新建明细',
      dataOrder: 0,
      parentCode: '',
      extraCode: '',
      dataDesc: '',
      dataStatus: 'enabled',
    };
    setDetails((previous) => [nextDetail, ...previous]);
    setDetailDrafts((previous) => ({ ...previous, [nextDetail.id]: nextDetail }));
    notifySuccess('已新增字典明细。');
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
      notifyWarning('请先保存字典信息后再导入。');
      return;
    }
    if (catalogDraft) {
      notifyWarning('请先保存字典信息。');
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
          notifyWarning(result.reason ?? '字典导入失败。');
          return;
        }
        await loadDetails(selectedCatalog);
        notifySuccess('已导入字典 Excel。');
      } catch (error) {
        notifyError(error instanceof Error ? error.message : '字典导入失败。');
      } finally {
        setSaving(false);
      }
    },
    [invokeAction, loadDetails, notifyError, notifySuccess, notifyWarning, selectedCatalog],
  );

  const exportExcel = useCallback(async () => {
    if (!selectedCatalog || Boolean(selectedCatalog.isNew)) {
      notifyWarning('请先保存字典信息后再导出。');
      return;
    }
    if (catalogDraft) {
      notifyWarning('请先保存字典信息。');
      return;
    }
    setExporting(true);
    try {
      const result = await invokeAction('export', {
        rowId: selectedCatalog.catalogCode,
        record: selectedCatalog.raw ?? selectedCatalog,
      });
      if (!result.ok) {
        notifyWarning(result.reason ?? '字典导出失败。');
        return;
      }
      const url = resolveDownloadUrl(result.data);
      if (!url) {
        notifyWarning('字典导出未返回下载地址。');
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
      notifySuccess('已导出字典 Excel。');
    } catch (error) {
      notifyError(error instanceof Error ? error.message : '字典导出失败。');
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
        notifyWarning(result.reason ?? '资源库列表读取失败。');
        setSyncResourceOptions([]);
        return;
      }
      setSyncResourceOptions(normalizeSyncResourceOptions(result.data));
    } catch (error) {
      notifyError(error instanceof Error ? error.message : '资源库列表读取失败。');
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
          notifyWarning(result.reason ?? '表列表读取失败。');
          setSyncTableOptions([]);
          return;
        }
        setSyncTableOptions(normalizeSyncTableOptions(result.data));
      } catch (error) {
        notifyError(error instanceof Error ? error.message : '表列表读取失败。');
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
          notifyWarning(result.reason ?? '字段列表读取失败。');
          setSyncFieldOptions([]);
          return;
        }
        setSyncFieldOptions(normalizeSyncFieldOptions(result.data));
      } catch (error) {
        notifyError(error instanceof Error ? error.message : '字段列表读取失败。');
      } finally {
        setSyncFieldLoading(false);
      }
    },
    [invokeAction, notifyError, notifyWarning],
  );

  const openSyncModal = useCallback(() => {
    if (!selectedCatalog || Boolean(selectedCatalog.isNew)) {
      notifyWarning('请先保存字典信息后再同步。');
      return;
    }
    if (catalogDraft) {
      notifyWarning('请先保存字典信息。');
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
        notifyWarning(result.reason ?? '同步数据读取失败。');
        return;
      }
      const nextDetails = buildSyncedDetails(
        extractCollectionRows(result.data),
        formValues,
        selectedCatalog,
      );
      if (nextDetails.length === 0) {
        notifyWarning('没有可同步的字典明细。');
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
      notifySuccess('已同步并保存字典明细。');
    } catch (error) {
      notifyError(error instanceof Error ? error.message : '同步数据读取失败。');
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
      notifyWarning('请先保存字典信息。');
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
    notifySuccess('已保存字段说明。');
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
        notifyWarning('请输入明细编码。');
        return false;
      }
      if (!draft.dataValue.trim()) {
        notifyWarning('请输入明细名称。');
        return false;
      }
      const duplicated = selectedDetails.some(
        (detail) => detail.id !== draft.id && detail.dataCode === draft.dataCode.trim(),
      );
      if (duplicated) {
        notifyWarning('明细编码已存在。');
        return false;
      }
      if (selectedCatalog?.catalogType === 'tree') {
        const parentCode = draft.parentCode.trim();
        if (parentCode === draft.dataCode.trim()) {
          notifyWarning('父级代码不能等于自身编码。');
          return false;
        }
        if (parentCode && !selectedDetails.some((detail) => detail.dataCode === parentCode)) {
          notifyWarning('父级代码不存在。');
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
        notifyWarning('请先保存字典信息。');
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
      notifySuccess('已保存「' + draft.dataValue + '」。');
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
        notifyWarning('请先保存字典信息。');
        return;
      }
      if (selectedCatalog.isNew) {
        setDetails((previous) => previous.filter((item) => item.id !== detail.id));
        setDetailDrafts((previous) => {
          const { [detail.id]: _removed, ...rest } = previous;
          return rest;
        });
        notifySuccess('已移除「' + detail.dataValue + '」。');
        return;
      }
      if (selectedDetails.some((item) => item.parentCode === detail.dataCode)) {
        notifyWarning('请先删除下级明细。');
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
      notifySuccess('已删除「' + detail.dataValue + '」。');
    },
    [catalogDraft, notifySuccess, notifyWarning, persistCatalog, selectedCatalog, selectedDetails],
  );

  const activeEditingDetailId = useMemo(() => Object.keys(detailDrafts)[0] ?? null, [detailDrafts]);

  const detailToolbarDisabled = useMemo(
    () =>
      isReadOnly ||
      detailLoading ||
      saving ||
      Boolean(catalogDraft) ||
      Boolean(selectedCatalog?.isNew) ||
      Boolean(activeEditingDetailId),
    [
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
    [detailToolbarDisabled, selectedDetails.length],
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
        notifySuccess('已更新明细顺序。');
        return;
      }

      const saved = await persistCatalog(selectedCatalog, nextDetails, 'update');
      if (saved) {
        notifySuccess('已更新明细顺序。');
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
        title: '名称',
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
        title: '编码',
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
              title: '父级代码',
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
        title: '附加代码',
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
        title: '备注',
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
        title: '启用',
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
              title: '操作',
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
                        <Tooltip title="保存明细">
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
                        <Tooltip title="取消编辑明细">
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
                        <Tooltip title="编辑明细">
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
                        <Tooltip title={hasChildren ? '请先删除下级明细' : '删除明细'}>
                          <span onClick={(event) => event.stopPropagation()}>
                            <Popconfirm
                              title={`删除明细（${detail.dataValue || detail.dataCode || '未命名明细'}）？`}
                              okText="删除"
                              cancelText="取消"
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
            <span>数据字典列表</span>
            {isReadOnly ? null : (
              <div className="admin-menu-tools">
                <Tooltip title="新建字典">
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
              placeholder="请输入字典编码"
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
              placeholder="请输入字典名称"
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
              placeholder="请选择类别形式"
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
                搜索
              </Button>
              <Button
                size="small"
                icon={<RotateCcw size={14} />}
                disabled={listLoading || saving}
                onClick={resetFilters}
              >
                重置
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
                  emptyText: listLoading ? '正在加载...' : '没有匹配的数据字典。',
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
                  {selectedCatalogView.catalogName || '未命名字典'}
                </span>
                {selectedCatalogView.catalogDesc ? (
                  <span className="admin-detail-summary__description">
                    {selectedCatalogView.catalogDesc}
                  </span>
                ) : null}
                {selectedCatalog && !isReadOnly ? (
                  <div className="admin-detail-summary__tools">
                    <Tooltip title="新增明细">
                      <Button
                        size="small"
                        className="admin-icon-button"
                        icon={<Plus size={14} />}
                        loading={saving}
                        disabled={detailToolbarDisabled}
                        onClick={createDetail}
                      />
                    </Tooltip>
                    <Tooltip title="字段说明">
                      <Button
                        size="small"
                        className="admin-icon-button"
                        icon={<FileText size={14} />}
                        disabled={detailToolbarDisabled}
                        onClick={openFieldDescModal}
                      />
                    </Tooltip>
                    <Tooltip title="导入">
                      <Button
                        size="small"
                        className="admin-icon-button"
                        icon={<Download size={14} />}
                        loading={saving}
                        disabled={detailToolbarDisabled}
                        onClick={openImportPicker}
                      />
                    </Tooltip>
                    <Tooltip title="导出">
                      <Button
                        size="small"
                        className="admin-icon-button"
                        icon={<Upload size={14} />}
                        loading={exporting}
                        disabled={detailToolbarDisabled}
                        onClick={exportExcel}
                      />
                    </Tooltip>
                    <Tooltip title="同步">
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
              <span className="admin-detail-summary__empty">暂无选中字典</span>
            )}
          </div>

          {selectedCatalog ? (
            <>
              <AdminTableTreeBlock<DictDetail>
                loading={detailLoading}
                dataSource={selectedDetails}
                columns={detailColumns}
                disabled={detailDragDisabled}
                emptyText="暂无明细"
                isTree={selectedCatalog.catalogType === 'tree'}
                getKey={(detail) => detail.id}
                getParentKey={(detail) => detail.parentCode}
                getSortValue={(detail) => detail.dataOrder}
                setParentKey={(detail, parentCode) => ({ ...detail, parentCode })}
                setSortValue={(detail, dataOrder) => ({ ...detail, dataOrder })}
                onInvalidDrop={() => notifyWarning('不能将父级明细移动到自身或下级明细中。')}
                onReorder={(nextDetails) => void reorderDetails(nextDetails)}
              />
            </>
          ) : (
            <div className="admin-empty">暂无数据字典。</div>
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
            title={'同步数据字典'}
            open={syncOpen}
            centered
            mask={{ closable: false }}
            forceRender
            okText={'同步并保存'}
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
                label={'资源库'}
                name="resId"
                rules={[{ required: true, message: '请选择资源库' }]}
              >
                <Select
                  showSearch
                  allowClear
                  popupMatchSelectWidth={false}
                  optionFilterProp="label"
                  placeholder={'请选择资源库'}
                  loading={syncResourceLoading}
                  disabled={syncLoading || saving}
                  options={syncResourceOptions}
                />
              </Form.Item>
              <Form.Item
                label={'表'}
                name="tableId"
                rules={[{ required: true, message: '请选择表' }]}
              >
                <Select
                  showSearch
                  allowClear
                  popupMatchSelectWidth={false}
                  optionFilterProp="label"
                  placeholder={'请选择数据表'}
                  loading={syncTableLoading}
                  disabled={!syncResId || syncLoading || saving}
                  options={syncTableOptions}
                />
              </Form.Item>
              <Form.Item
                label={'值字段'}
                name="valueKey"
                rules={[{ required: true, message: '请选择值字段' }]}
              >
                <Select
                  showSearch
                  allowClear
                  popupMatchSelectWidth={false}
                  optionFilterProp="label"
                  placeholder={'请选择值字段'}
                  loading={syncFieldLoading}
                  disabled={!syncTableId || syncLoading || saving}
                  options={syncFieldOptions}
                />
              </Form.Item>
              <Form.Item
                label={'标题字段'}
                name="titleKey"
                rules={[{ required: true, message: '请选择标题字段' }]}
              >
                <Select
                  showSearch
                  allowClear
                  popupMatchSelectWidth={false}
                  optionFilterProp="label"
                  placeholder={'请选择标题字段'}
                  loading={syncFieldLoading}
                  disabled={!syncTableId || syncLoading || saving}
                  options={syncFieldOptions}
                />
              </Form.Item>
              <Form.Item
                label={'排序字段'}
                name="sort"
                rules={[{ required: true, message: '请选择排序字段' }]}
              >
                <Select
                  showSearch
                  allowClear
                  popupMatchSelectWidth={false}
                  optionFilterProp="label"
                  placeholder={'请选择排序字段'}
                  loading={syncFieldLoading}
                  disabled={!syncTableId || syncLoading || saving}
                  options={syncFieldOptions}
                />
              </Form.Item>
              <Form.Item label={'顺序'} name="order">
                <Radio.Group
                  disabled={syncLoading || saving}
                  options={[
                    { label: '正序', value: 'asc' },
                    { label: '倒序', value: 'desc' },
                  ]}
                />
              </Form.Item>
              <Form.Item label={'过滤参数'} name="params">
                <Input.TextArea
                  rows={3}
                  placeholder={'输入形如：name=admin&type=tree'}
                  disabled={syncLoading || saving}
                />
              </Form.Item>
            </Form>
          </Modal>
          <Modal
            title={'字段说明'}
            open={fieldDescOpen}
            centered
            mask={{ closable: false }}
            forceRender
            okText={'保存'}
            cancelText={'取消'}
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
