import {
  App,
  Button,
  Form,
  Input,
  Modal,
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
  GripVertical,
  Pencil,
  Plus,
  RotateCcw,
  RotateCw,
  Search,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import type { ChangeEvent, DragEvent } from 'react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { invokeAdminHostAction } from '../admin-host';
import type {
  AdminDictionaryCatalog as DictCatalog,
  AdminDictionaryCatalogType as DictCatalogType,
  AdminDictionaryDetail as DictDetail,
  AdminDictionaryFieldDescDraft as FieldDescDraft,
  AdminDictionaryFieldDescKey as FieldDescKey,
  AdminDictionaryFieldDescPayload as FieldDescPayload,
  AdminDictionaryDetailDragTarget as DetailDragTarget,
  AdminDictionaryDetailDropPosition as DetailDropPosition,
  AdminDictionaryDetailRow as DetailRow,
  AdminDictionaryDetailStatus as DictDetailStatus,
  AdminDictionaryFilters as DictFilters,
  AdminDictionarySyncFormData as SyncFormData,
  AdminDictionarySyncOption as SyncOption,
  AdminDictionaryViewProps,
  AdminDictionaryVirtualDetailRow as VirtualDetailRow,
  AdminHostAction,
  AdminListPaginationState,
  AdminPageListData,
} from '../types';
import { AdminPaginatedBlock } from './AdminPaginatedBlock';
import { AdminSplitPane } from './AdminSplitPane';
import '../styles/admin-split-pane.css';
import '../styles/admin-dictionary-view.css';

// ---------- Constants ----------

const CATALOG_TYPE_LABELS: Record<DictCatalogType, string> = {
  list: '列表',
  tree: '树形',
};

const STATUS_LABELS: Record<DictDetailStatus, string> = {
  enabled: '启用',
  disabled: '停用',
};

const DETAIL_ROW_HEIGHT = 36;
const DETAIL_VIRTUAL_OVERSCAN = 8;
const DETAIL_VIEWPORT_FALLBACK_HEIGHT = 480;

const EMPTY_FILTERS: DictFilters = {
  catalogCode: '',
  catalogName: '',
  catalogType: '',
};
const DEFAULT_PAGE_SIZE = 10;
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
  const suffix = suffixKeys.map((key) => pickString(row, key).trim()).find(Boolean);
  return {
    label: suffix && suffix !== label ? label + '（' + suffix + '）' : label,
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

function getCatalogTypeOptions() {
  return [
    { value: 'list', label: CATALOG_TYPE_LABELS.list },
    { value: 'tree', label: CATALOG_TYPE_LABELS.tree },
  ];
}

function getDetailDropPosition(
  event: DragEvent<HTMLDivElement>,
  catalogType: DictCatalogType,
): DetailDropPosition {
  const rect = event.currentTarget.getBoundingClientRect();
  const height = rect.height || 1;
  const offsetY = event.clientY - rect.top;

  if (catalogType !== 'tree') {
    return offsetY < height / 2 ? 'before' : 'after';
  }
  if (offsetY < height * 0.28) {
    return 'before';
  }
  if (offsetY > height * 0.72) {
    return 'after';
  }
  return 'inside';
}

// ---------- Main Component ----------

export function AdminDictionaryView({
  viewId: _viewId,
  pageModule,
  pluginContext,
}: AdminDictionaryViewProps) {
  const { message: messageApi } = App.useApp();
  const [catalogs, setCatalogs] = useState<DictCatalog[]>([]);
  const [details, setDetails] = useState<DictDetail[]>([]);
  const [selectedId, setSelectedId] = useState('');
  const [draftFilters, setDraftFilters] = useState<DictFilters>(EMPTY_FILTERS);
  const [filters, setFilters] = useState<DictFilters>(EMPTY_FILTERS);
  const [pagination, setPagination] =
    useState<AdminListPaginationState>(INITIAL_PAGINATION);
  const [total, setTotal] = useState(0);
  const [detailDrafts, setDetailDrafts] = useState<Record<string, DictDetail>>({});
  const [catalogDraft, setCatalogDraft] = useState<DictCatalog | null>(null);
  const [pendingDeleteCatalogId, setPendingDeleteCatalogId] = useState<string | null>(null);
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
  const [draggingDetailId, setDraggingDetailId] = useState<string | null>(null);
  const [dragTarget, setDragTarget] = useState<DetailDragTarget | null>(null);
  const [detailScrollTop, setDetailScrollTop] = useState(0);
  const [detailViewportHeight, setDetailViewportHeight] = useState(DETAIL_VIEWPORT_FALLBACK_HEIGHT);
  const detailBodyRef = useRef<HTMLDivElement | null>(null);
  const importInputRef = useRef<HTMLInputElement | null>(null);
  const draggingDetailIdRef = useRef<string | null>(null);
  // Guard against duplicate catalog loads (e.g. from React Strict Mode double-mount).
  const catalogsLoadedRef = useRef(false);
  const listInFlightKeyRef = useRef('');
  const listLoadedKeyRef = useRef('');

  // Use a ref to keep messageApi stable across renders — App.useApp() may
  // return a new object reference each render, which would cascade into
  // unstable callbacks and cause the loadCatalogs effect to fire repeatedly.
  const messageApiRef = useRef(messageApi);
  messageApiRef.current = messageApi;

  // Same stabilization for pluginContext and pageModule — the parent render
  // function creates new objects each time.
  const pluginContextRef = useRef(pluginContext);
  pluginContextRef.current = pluginContext;
  const pageModuleRef = useRef(pageModule);
  pageModuleRef.current = pageModule;

  // ---------- Actions ----------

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
        const result = await invokeAdminHostAction(
          pluginContextRef.current,
          pageModuleRef.current,
          'list',
          {
            query: buildListQuery(nextFilters),
            page: {
              pageNo: nextPagination.current,
              pageSize: nextPagination.pageSize,
            },
          },
        );
        if (!result.ok) {
          notifyWarning(result.reason ?? '字典列表读取失败。');
          setCatalogs([]);
          setTotal(0);
          setSelectedId('');
          return;
        }
        const nextCatalogs = normalizeCatalogsFromListData(result.data);
        setCatalogs(nextCatalogs);
        setTotal(
          extractListTotal(result.data as AdminPageListData | Record<string, unknown>, nextCatalogs.length),
        );
        setSelectedId((previous) =>
          nextCatalogs.some((catalog) => catalog.id === previous)
            ? previous
            : getDefaultSelectedId(nextCatalogs),
        );
        listLoadedKeyRef.current = requestKey;
      } catch (error) {
        notifyError(error instanceof Error ? error.message : '字典列表读取失败。');
      } finally {
        if (listInFlightKeyRef.current === requestKey) {
          listInFlightKeyRef.current = '';
        }
        setListLoading(false);
      }
    },
    [notifyError, notifyWarning],
  );

  const loadDetails = useCallback(
    async (catalog: DictCatalog) => {
      if (catalog.isNew) {
        return;
      }
      setDetailLoading(true);
      try {
        const result = await invokeAdminHostAction(
          pluginContextRef.current,
          pageModuleRef.current,
          'detail',
          {
            rowId: catalog.catalogCode,
            record: catalog.raw ?? catalog,
          },
        );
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
    [notifyError, notifyWarning],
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

  const detailRows = useMemo<DetailRow[]>(() => {
    if (!selectedCatalog) return [];
    return selectedDetails
      .sort(
        (a, b) =>
          Number(a.dataOrder ?? 0) - Number(b.dataOrder ?? 0) ||
          a.dataCode.localeCompare(b.dataCode),
      )
      .map((detail, index) => ({
        detail,
        depth: 0,
        displayOrder: index + 1,
      }));
  }, [selectedDetails, selectedCatalog]);

  const visibleDetailRows = useMemo<VirtualDetailRow[]>(() => {
    if (detailRows.length === 0) return [];
    const startIndex = Math.max(
      0,
      Math.floor(detailScrollTop / DETAIL_ROW_HEIGHT) - DETAIL_VIRTUAL_OVERSCAN,
    );
    const visibleCount =
      Math.ceil(detailViewportHeight / DETAIL_ROW_HEIGHT) + DETAIL_VIRTUAL_OVERSCAN * 2;
    const endIndex = Math.min(detailRows.length, startIndex + visibleCount);
    return detailRows.slice(startIndex, endIndex).map((row, index) => ({
      ...row,
      virtualIndex: startIndex + index,
    }));
  }, [detailRows, detailScrollTop, detailViewportHeight]);

  const detailVirtualPaddingTop = (visibleDetailRows[0]?.virtualIndex ?? 0) * DETAIL_ROW_HEIGHT;
  const detailVirtualTotalHeight = detailRows.length * DETAIL_ROW_HEIGHT;

  // ---------- Effects ----------

  // Initial catalog load — guarded so Strict Mode double-mount doesn't trigger
  // a second API call while the first one is still in-flight.
  useEffect(() => {
    if (catalogsLoadedRef.current) return;
    catalogsLoadedRef.current = true;
    void loadCatalogs(filters, pagination);
  }, [filters, loadCatalogs, pagination]);

  useEffect(() => {
    if (selectedId && catalogs.some((catalog) => catalog.id === selectedId)) {
      return;
    }
    setSelectedId(getDefaultSelectedId(catalogs));
  }, [catalogs, selectedId]);

  useEffect(() => {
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
    setPendingDeleteCatalogId(null);
    setSyncOpen(false);
    syncForm.resetFields();
    setSyncResId('');
    setSyncTableId('');
    setSyncTableOptions([]);
    setSyncFieldOptions([]);
    setFieldDescOpen(false);
    fieldDescForm.resetFields();
    setDraggingDetailId(null);
    draggingDetailIdRef.current = null;
    setDragTarget(null);
    setDetailScrollTop(0);
    if (detailBodyRef.current) {
      detailBodyRef.current.scrollTop = 0;
    }
  }, [catalogDraft, selectedId, syncForm, fieldDescForm]);

  useEffect(() => {
    const detailBody = detailBodyRef.current;
    if (!detailBody) return;
    const syncViewportHeight = () => {
      setDetailViewportHeight(detailBody.clientHeight || DETAIL_VIEWPORT_FALLBACK_HEIGHT);
    };
    syncViewportHeight();
    if (typeof ResizeObserver !== 'undefined') {
      const resizeObserver = new ResizeObserver(syncViewportHeight);
      resizeObserver.observe(detailBody);
      return () => resizeObserver.disconnect();
    }
  }, [selectedId]);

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
    setPendingDeleteCatalogId(null);
  }, []);

  const createCatalog = useCallback(() => {
    const nextCatalog = createDraftCatalog();
    setCatalogs((previous) => [...previous, nextCatalog]);
    setSelectedId(nextCatalog.id);
    setCatalogDraft({ ...nextCatalog });
    setPendingDeleteCatalogId(null);
    notifySuccess('已新增字典，请保存后写入后台。');
  }, [notifySuccess]);

  const persistCatalog = useCallback(
    async (catalog: DictCatalog, nextDetails: DictDetail[], action: AdminHostAction) => {
      const payload = buildDictionaryPayload(catalog, nextDetails);
      setSaving(true);
      try {
        const result = await invokeAdminHostAction(pluginContext, pageModule, action, {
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
          return replaced ? nextCatalogs : [...nextCatalogs, savedCatalog];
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
    [notifyError, notifyWarning],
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

  const copyCatalogCode = useCallback(
    async (catalogCode: string) => {
      if (!catalogCode) return;
      try {
        await navigator.clipboard.writeText(catalogCode);
        notifySuccess('已复制字典编码。');
      } catch {
        notifyWarning('当前环境不支持复制。');
      }
    },
    [notifySuccess, notifyWarning],
  );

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
        setPendingDeleteCatalogId(null);
        notifySuccess('已移除「' + catalog.catalogName + '」。');
        return;
      }
      setSaving(true);
      try {
        const result = await invokeAdminHostAction(pluginContext, pageModule, 'delete', {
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
        setPendingDeleteCatalogId(null);
        setTotal((previous) => Math.max(0, previous - 1));
        notifySuccess('已删除「' + catalog.catalogName + '」。');
      } catch (error) {
        notifyError(error instanceof Error ? error.message : '字典删除失败。');
      } finally {
        setSaving(false);
      }
    },
    [notifyError, notifySuccess, notifyWarning, pageModule, pluginContext],
  );

  const catalogTableColumns = useMemo<TableColumnsType<DictCatalog>>(
    () => [
      {
        title: '字典编码',
        dataIndex: 'catalogCode',
        key: 'catalogCode',
        width: '24%',
        ellipsis: true,
        render: (value: string, catalog) => {
          const isEditing = catalogDraft?.id === catalog.id;
          if (isEditing && catalogDraft) {
            return (
              <Input
                size="small"
                value={catalogDraft.catalogCode}
                placeholder="请输入字典编码"
                onClick={(event) => event.stopPropagation()}
                onChange={(event) => updateCatalogDraft({ catalogCode: event.target.value })}
              />
            );
          }
          return (
            <span className="dictionary-catalog-table__code-cell">
              <span className="dictionary-catalog-table__code-text" title={value}>
                {value || '-'}
              </span>
              {value ? (
                <Tooltip title="复制字典编码">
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
        width: '20%',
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
                onChange={(event) => updateCatalogDraft({ catalogName: event.target.value })}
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
        width: '12%',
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
        width: '34%',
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
                onChange={(event) => updateCatalogDraft({ catalogDesc: event.target.value })}
              />
            );
          }
          return catalog.catalogDesc || '-';
        },
      },
      {
        title: '操作',
        key: 'actions',
        width: 80,
        className: 'admin-table__actions-cell',
        render: (_, catalog) => {
          const isEditing = catalogDraft?.id === catalog.id;
          const isDeleting = pendingDeleteCatalogId === catalog.id;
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
                        setCatalogDraft(null);
                      }}
                    />
                  </Tooltip>
                </>
              ) : isDeleting ? (
                <>
                  <Tooltip title="确认删除字典">
                    <Button
                      size="small"
                      className="admin-icon-button admin-icon-button--danger"
                      icon={<Check size={14} />}
                      disabled={saving}
                      onClick={(event) => {
                        event.stopPropagation();
                        void deleteCatalog(catalog);
                      }}
                    />
                  </Tooltip>
                  <Tooltip title="取消删除">
                    <Button
                      size="small"
                      className="admin-icon-button"
                      icon={<X size={14} />}
                      disabled={saving}
                      onClick={(event) => {
                        event.stopPropagation();
                        setPendingDeleteCatalogId(null);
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
                  <Tooltip title="删除字典">
                    <Button
                      size="small"
                      className="admin-icon-button admin-icon-button--danger"
                      icon={<Trash2 size={14} />}
                      disabled={rowDisabled}
                      onClick={(event) => {
                        event.stopPropagation();
                        setPendingDeleteCatalogId(catalog.id);
                        setCatalogDraft(null);
                      }}
                    />
                  </Tooltip>
                </>
              )}
            </span>
          );
        },
      },
    ],
    [
      catalogDraft,
      copyCatalogCode,
      deleteCatalog,
      pendingDeleteCatalogId,
      saving,
      saveCatalog,
      startEditCatalog,
      updateCatalogDraft,
    ],
  );

  const createDetail = useCallback(() => {
    if (!selectedCatalog) return;
    const maxOrder = selectedDetails.reduce(
      (max, detail) => Math.max(max, Number(detail.dataOrder ?? 0)),
      0,
    );
    const suffix = Date.now().toString(36).toUpperCase();
    const nextDetail: DictDetail = {
      id: createDetailId(),
      dictionaryId: selectedCatalog.id,
      dataCode: 'ITEM_' + suffix,
      dataValue: '新建明细',
      dataOrder: maxOrder + 1,
      parentCode: '',
      extraCode: '',
      dataDesc: '',
      dataStatus: 'enabled',
    };
    setDetails((previous) => [...previous, nextDetail]);
    setDetailDrafts((previous) => ({ ...previous, [nextDetail.id]: nextDetail }));
    notifySuccess('已新增字典明细。');
  }, [notifySuccess, selectedDetails, selectedCatalog]);

  const openImportPicker = useCallback(() => {
    if (!selectedCatalog || Boolean(selectedCatalog.isNew)) {
      notifyWarning('请先保存字典信息后再导入。');
      return;
    }
    if (catalogDraft) {
      notifyWarning('请先保存字典信息。');
      return;
    }
    if (importInputRef.current) {
      importInputRef.current.value = '';
      importInputRef.current.click();
    }
  }, [catalogDraft, notifyWarning, selectedCatalog]);

  const importExcel = useCallback(
    async (event: ChangeEvent<HTMLInputElement>) => {
      const input = event.currentTarget;
      const file = input.files?.[0];
      input.value = '';
      if (!file || !selectedCatalog) return;
      setSaving(true);
      try {
        const result = await invokeAdminHostAction(pluginContext, pageModule, 'import', {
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
    [
      loadDetails,
      notifyError,
      notifySuccess,
      notifyWarning,
      pageModule,
      pluginContext,
      selectedCatalog,
    ],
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
      const result = await invokeAdminHostAction(pluginContext, pageModule, 'export', {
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
  }, [
    catalogDraft,
    notifyError,
    notifySuccess,
    notifyWarning,
    pageModule,
    pluginContext,
    selectedCatalog,
  ]);

  const loadSyncResources = useCallback(async () => {
    setSyncResourceLoading(true);
    try {
      const result = await invokeAdminHostAction(pluginContext, pageModule, 'syncResources', {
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
  }, [notifyError, notifyWarning, pageModule, pluginContext]);

  const loadSyncTables = useCallback(
    async (resourceId: string) => {
      if (!resourceId) {
        setSyncTableOptions([]);
        return;
      }
      setSyncTableLoading(true);
      try {
        const result = await invokeAdminHostAction(pluginContext, pageModule, 'syncTables', {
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
    [notifyError, notifyWarning],
  );

  const loadSyncFields = useCallback(
    async (tableId: string) => {
      if (!tableId) {
        setSyncFieldOptions([]);
        return;
      }
      setSyncFieldLoading(true);
      try {
        const result = await invokeAdminHostAction(pluginContext, pageModule, 'syncFields', {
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
    [notifyError, notifyWarning],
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
      const result = await invokeAdminHostAction(pluginContext, pageModule, 'syncRows', {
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
    notifyError,
    notifySuccess,
    notifyWarning,
    pageModule,
    persistCatalog,
    pluginContext,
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

  const resetDetail = useCallback((detail: DictDetail) => {
    setDetailDrafts((previous) => {
      const { [detail.id]: _removed, ...rest } = previous;
      return rest;
    });
  }, []);

  const deleteDetail = useCallback(
    async (detail: DictDetail) => {
      if (!selectedCatalog) return;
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
    [notifySuccess, notifyWarning, persistCatalog, selectedCatalog, selectedDetails],
  );

  // ---------- Drag & Drop ----------

  const startDetailDrag = useCallback(
    (event: DragEvent<HTMLDivElement>, detail: DictDetail, isEditing: boolean) => {
      if (isEditing || saving) {
        event.preventDefault();
        return;
      }
      event.dataTransfer.effectAllowed = 'move';
      event.dataTransfer.setData('text/plain', detail.id);
      draggingDetailIdRef.current = detail.id;
      setDraggingDetailId(detail.id);
    },
    [saving],
  );

  const overDetailDrag = useCallback(
    (event: DragEvent<HTMLDivElement>, detail: DictDetail, isEditing: boolean) => {
      const sourceDetailId = draggingDetailIdRef.current ?? draggingDetailId;
      if (!sourceDetailId || isEditing || sourceDetailId === detail.id || saving) return;
      event.preventDefault();
      event.dataTransfer.dropEffect = 'move';
      setDragTarget({
        detailId: detail.id,
        position: getDetailDropPosition(event, selectedCatalog?.catalogType ?? 'list'),
      });
    },
    [draggingDetailId, saving, selectedCatalog?.catalogType],
  );

  const endDetailDrag = useCallback(() => {
    setDraggingDetailId(null);
    draggingDetailIdRef.current = null;
    setDragTarget(null);
  }, []);

  const reorderDetail = useCallback(
    async (targetDetail: DictDetail, position: DetailDropPosition) => {
      const sourceDetailId = draggingDetailIdRef.current ?? draggingDetailId;
      if (!selectedCatalog || !sourceDetailId || sourceDetailId === targetDetail.id) {
        setDraggingDetailId(null);
        draggingDetailIdRef.current = null;
        setDragTarget(null);
        return;
      }
      const sourceDetail = selectedDetails.find((detail) => detail.id === sourceDetailId);
      if (!sourceDetail) {
        setDraggingDetailId(null);
        draggingDetailIdRef.current = null;
        setDragTarget(null);
        return;
      }
      const detailsWithoutSource = selectedDetails.filter(
        (detail) => detail.id !== sourceDetail.id,
      );
      const sortedSiblings = [...detailsWithoutSource].sort(
        (a, b) => Number(a.dataOrder ?? 0) - Number(b.dataOrder ?? 0),
      );
      const targetIndex = sortedSiblings.findIndex((detail) => detail.id === targetDetail.id);
      const insertIndex =
        position === 'inside'
          ? sortedSiblings.length
          : Math.max(0, targetIndex + (position === 'after' ? 1 : 0));
      if (position !== 'inside' && targetIndex < 0) {
        setDraggingDetailId(null);
        draggingDetailIdRef.current = null;
        setDragTarget(null);
        return;
      }
      const orderedSiblings = [...sortedSiblings];
      orderedSiblings.splice(insertIndex, 0, sourceDetail);
      const nextDetails = orderedSiblings.map((detail, index) => ({
        ...detail,
        dataOrder: index + 1,
      }));
      setDraggingDetailId(null);
      draggingDetailIdRef.current = null;
      setDragTarget(null);
      const saved = await persistCatalog(
        selectedCatalog,
        nextDetails,
        selectedCatalog.isNew ? 'create' : 'update',
      );
      if (saved) {
        notifySuccess('已更新明细排序。');
      }
    },
    [draggingDetailId, notifySuccess, persistCatalog, selectedCatalog, selectedDetails],
  );

  // ---------- Render ----------

  return (
    <section className="admin-page admin-management-page">
      <AdminSplitPane>
        <div className="admin-catalog-list">
          <div className="admin-section-title">
            <span>字典列表</span>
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
          </div>

          <div className="admin-catalog-list__filters">
            <Input
              size="small"
              allowClear
              placeholder="请输入字典编码"
              value={draftFilters.catalogCode}
              onChange={(event) =>
                setDraftFilters((previous) => ({
                  ...previous,
                  catalogCode: event.target.value,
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
                  catalogName: event.target.value,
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
            <div className="admin-catalog-list__filter-actions">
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

          <AdminPaginatedBlock
            paginationState={pagination}
            total={total}
            onPageChange={(nextPagination) => {
              setPagination(nextPagination);
              void loadCatalogs(filters, nextPagination);
            }}
          >
            {(paginationConfig) => (
              <Table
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
                onRow={(record) => ({
                  onClick: () => setSelectedId(record.id),
                })}
              />
            )}
          </AdminPaginatedBlock>
        </div>

        <div className="admin-detail-panel">
          <div className="admin-detail-summary">
            {selectedCatalogView ? (
              <div className="admin-detail-summary__line">
                <span className="admin-detail-summary__name">
                  {selectedCatalogView.catalogName || '未命名字典'}
                </span>
              </div>
            ) : (
              <span className="admin-detail-summary__empty">暂无选中字典</span>
            )}
          </div>

          {selectedCatalog ? (
            <>
              <div className="dictionary-detail-toolbar">
                <Tooltip title="新增明细">
                  <Button
                    size="small"
                    className="admin-icon-button"
                    icon={<Plus size={14} />}
                    loading={saving}
                    disabled={detailLoading || Boolean(catalogDraft)}
                    onClick={createDetail}
                  />
                </Tooltip>
                <Tooltip title="导入">
                  <Button
                    size="small"
                    className="admin-icon-button"
                    icon={<Download size={14} />}
                    loading={saving}
                    disabled={
                      detailLoading || Boolean(catalogDraft) || Boolean(selectedCatalog.isNew)
                    }
                    onClick={openImportPicker}
                  />
                </Tooltip>
                <Tooltip title="导出">
                  <Button
                    size="small"
                    className="admin-icon-button"
                    icon={<Upload size={14} />}
                    loading={exporting}
                    disabled={
                      detailLoading || Boolean(catalogDraft) || Boolean(selectedCatalog.isNew)
                    }
                    onClick={exportExcel}
                  />
                </Tooltip>
                <Tooltip title="同步">
                  <Button
                    size="small"
                    className="admin-icon-button"
                    icon={<RotateCw size={14} />}
                    loading={syncLoading}
                    disabled={
                      detailLoading || Boolean(catalogDraft) || Boolean(selectedCatalog.isNew)
                    }
                    onClick={openSyncModal}
                  />
                </Tooltip>
                <Tooltip title="字段说明">
                  <Button
                    size="small"
                    className="admin-icon-button"
                    icon={<FileText size={14} />}
                    disabled={detailLoading || Boolean(catalogDraft)}
                    onClick={openFieldDescModal}
                  />
                </Tooltip>
              </div>

              <div className="dictionary-detail-table" data-testid="dictionary-detail-table">
                <div className="dictionary-detail-table__head">
                  <span>名称</span>
                  <span>编码</span>
                  <span>附加代码</span>
                  <span>备注</span>
                  <span>启用</span>
                  <span>操作</span>
                </div>
                <div
                  ref={detailBodyRef}
                  className="dictionary-detail-table__body"
                  onScroll={(event) => setDetailScrollTop(event.currentTarget.scrollTop)}
                >
                  <div
                    className="dictionary-detail-table__virtual-spacer"
                    style={{ height: detailVirtualTotalHeight }}
                  >
                    <div
                      className="dictionary-detail-table__virtual-content"
                      style={{ transform: 'translateY(' + detailVirtualPaddingTop + 'px)' }}
                    >
                      {visibleDetailRows.map(({ detail, displayOrder }) => {
                        const draft = getDetailDraft(detail);
                        const isEditing = Boolean(detailDrafts[detail.id]);
                        const rowClassName = [
                          'dictionary-detail-table__row',
                          draggingDetailId === detail.id
                            ? 'dictionary-detail-table__row--dragging'
                            : '',
                          dragTarget?.detailId === detail.id
                            ? 'dictionary-detail-table__row--drop-' + dragTarget.position
                            : '',
                        ]
                          .filter(Boolean)
                          .join(' ');
                        return (
                          <div
                            key={detail.id}
                            className={rowClassName}
                            draggable={!isEditing}
                            onDragStart={(event) => startDetailDrag(event, detail, isEditing)}
                            onDragOver={(event) => overDetailDrag(event, detail, isEditing)}
                            onDragLeave={() => {
                              if (dragTarget?.detailId === detail.id) {
                                setDragTarget(null);
                              }
                            }}
                            onDrop={(event) => {
                              event.preventDefault();
                              const position =
                                dragTarget?.detailId === detail.id
                                  ? dragTarget.position
                                  : getDetailDropPosition(event, selectedCatalog.catalogType);
                              reorderDetail(detail, position);
                            }}
                            onDragEnd={endDetailDrag}
                          >
                            <span className="dictionary-detail-table__order">
                              {!isEditing ? <GripVertical size={14} /> : null}
                              <span className="dictionary-detail-table__order-number">
                                {displayOrder}
                              </span>
                              {isEditing ? (
                                <Input
                                  size="small"
                                  value={draft.dataValue}
                                  onChange={(event) =>
                                    updateDetailDraft(detail, { dataValue: event.target.value })
                                  }
                                />
                              ) : (
                                <span className="dictionary-detail-table__name-text">
                                  {draft.dataValue}
                                </span>
                              )}
                            </span>
                            <span>
                              {isEditing ? (
                                <Input
                                  size="small"
                                  value={draft.dataCode}
                                  onChange={(event) =>
                                    updateDetailDraft(detail, { dataCode: event.target.value })
                                  }
                                />
                              ) : (
                                draft.dataCode
                              )}
                            </span>
                            <span>
                              {isEditing ? (
                                <Input
                                  size="small"
                                  value={draft.extraCode}
                                  onChange={(event) =>
                                    updateDetailDraft(detail, { extraCode: event.target.value })
                                  }
                                />
                              ) : (
                                draft.extraCode || '-'
                              )}
                            </span>
                            <span>
                              {isEditing ? (
                                <Input
                                  size="small"
                                  value={draft.dataDesc}
                                  onChange={(event) =>
                                    updateDetailDraft(detail, { dataDesc: event.target.value })
                                  }
                                />
                              ) : (
                                draft.dataDesc || '-'
                              )}
                            </span>
                            <span className="dictionary-detail-table__switch">
                              {isEditing ? (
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
                                <span
                                  className={
                                    'dictionary-status dictionary-status--' + draft.dataStatus
                                  }
                                >
                                  {STATUS_LABELS[draft.dataStatus]}
                                </span>
                              )}
                            </span>
                            <span className="admin-table__actions">
                              {isEditing ? (
                                <>
                                  <Tooltip title="保存明细">
                                    <Button
                                      size="small"
                                      className="admin-icon-button"
                                      icon={<Check size={14} />}
                                      onClick={() => saveDetail(detail)}
                                    />
                                  </Tooltip>
                                  <Tooltip title="取消编辑明细">
                                    <Button
                                      size="small"
                                      className="admin-icon-button"
                                      icon={<RotateCcw size={14} />}
                                      onClick={() => resetDetail(detail)}
                                    />
                                  </Tooltip>
                                </>
                              ) : (
                                <Tooltip title="编辑明细">
                                  <Button
                                    size="small"
                                    className="admin-icon-button"
                                    icon={<Pencil size={14} />}
                                    onClick={() =>
                                      setDetailDrafts((previous) => ({
                                        ...previous,
                                        [detail.id]: { ...detail },
                                      }))
                                    }
                                  />
                                </Tooltip>
                              )}
                              <Tooltip title="删除明细">
                                <Button
                                  size="small"
                                  danger
                                  className="admin-icon-button admin-icon-button--danger"
                                  icon={<Trash2 size={14} />}
                                  onClick={() => deleteDetail(detail)}
                                />
                              </Tooltip>
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                  {detailRows.length === 0 && (
                    <div className="dictionary-empty">当前字典还没有明细。</div>
                  )}
                </div>
              </div>
            </>
          ) : (
            <div className="admin-empty admin-empty--large">暂无数据字典。</div>
          )}
        </div>
      </AdminSplitPane>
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
        forceRender
        mask={{ closable: false }}
        okText={'同步并保存'}
        cancelText={'取消'}
        width={640}
        confirmLoading={syncLoading || saving}
        onOk={submitSyncDetails}
        onCancel={() => setSyncOpen(false)}
      >
        <Form
          form={syncForm}
          layout="vertical"
          className="dictionary-dialog-form"
          initialValues={EMPTY_SYNC_FORM}
          onValuesChange={handleSyncValuesChange}
        >
          <Form.Item
            className="dictionary-dialog-form__item"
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
            className="dictionary-dialog-form__item"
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
            className="dictionary-dialog-form__item"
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
            className="dictionary-dialog-form__item"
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
            className="dictionary-dialog-form__item"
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
          <Form.Item className="dictionary-dialog-form__item" label={'顺序'} name="order">
            <Radio.Group
              optionType="button"
              buttonStyle="solid"
              disabled={syncLoading || saving}
              options={[
                { label: '正序', value: 'asc' },
                { label: '倒序', value: 'desc' },
              ]}
            />
          </Form.Item>
          <Form.Item
            className="dictionary-dialog-form__item dictionary-dialog-form__item--wide"
            label={'过滤参数'}
            name="params"
          >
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
        forceRender
        mask={{ closable: false }}
        okText={'保存'}
        cancelText={'取消'}
        width={560}
        confirmLoading={saving}
        onOk={saveFieldDesc}
        onCancel={() => setFieldDescOpen(false)}
      >
        <Form
          form={fieldDescForm}
          layout="vertical"
          className="dictionary-dialog-form dictionary-dialog-form--field-desc"
        >
          {DEFAULT_FIELD_DESC_KEYS.map((key) => (
            <Form.Item
              key={key}
              className="dictionary-dialog-form__item"
              label={FIELD_DESC_LABELS[key]}
              name={key}
            >
              <Input placeholder={key} disabled={saving} />
            </Form.Item>
          ))}
          <p className="dictionary-dialog-form__hint">
            {'留空表示不启用自定义字段说明，保存后会随字典定义一起写回后台。'}
          </p>
        </Form>
      </Modal>
    </section>
  );
}
