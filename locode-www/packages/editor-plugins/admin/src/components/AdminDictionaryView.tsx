import { App, Button, Input, Modal, Radio, Select, Switch } from 'antd';
import {
  Check,
  Copy,
  GripVertical,
  Pencil,
  Plus,
  RotateCcw,
  Search,
  Trash2,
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
  AdminPageListData,
} from '../types';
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
  dataCode: '\u6570\u636e\u4ee3\u7801',
  dataValue: '\u6570\u636e\u503c',
  dataOrder: '\u6570\u636e\u6392\u5e8f',
  parentCode: '\u7236\u7ea7\u4ee3\u7801',
  extraCode: '\u9644\u52a0\u4ee3\u7801',
  dataDesc: '\u5907\u6ce8',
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

function createEmptyFieldDescDraft(): FieldDescDraft {
  return DEFAULT_FIELD_DESC_KEYS.reduce<FieldDescDraft>((result, key) => {
    result[key] = '';
    return result;
  }, {} as FieldDescDraft);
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
    label: suffix && suffix !== label ? label + '\uff08' + suffix + '\uff09' : label,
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

function matchesText(source: string, keyword: string): boolean {
  const normalizedKeyword = keyword.trim().toLowerCase();
  return !normalizedKeyword || source.trim().toLowerCase().includes(normalizedKeyword);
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
  const [syncForm, setSyncForm] = useState<SyncFormData>(EMPTY_SYNC_FORM);
  const [syncResourceOptions, setSyncResourceOptions] = useState<SyncOption[]>([]);
  const [syncTableOptions, setSyncTableOptions] = useState<SyncOption[]>([]);
  const [syncFieldOptions, setSyncFieldOptions] = useState<SyncOption[]>([]);
  const [fieldDescOpen, setFieldDescOpen] = useState(false);
  const [fieldDescDraft, setFieldDescDraft] = useState<FieldDescDraft>(() =>
    createEmptyFieldDescDraft(),
  );
  const [draggingDetailId, setDraggingDetailId] = useState<string | null>(null);
  const [dragTarget, setDragTarget] = useState<DetailDragTarget | null>(null);
  const [detailScrollTop, setDetailScrollTop] = useState(0);
  const [detailViewportHeight, setDetailViewportHeight] = useState(DETAIL_VIEWPORT_FALLBACK_HEIGHT);
  const detailBodyRef = useRef<HTMLDivElement | null>(null);
  const importInputRef = useRef<HTMLInputElement | null>(null);
  const draggingDetailIdRef = useRef<string | null>(null);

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
    async (nextFilters: DictFilters) => {
      setListLoading(true);
      try {
        const result = await invokeAdminHostAction(
          pluginContextRef.current,
          pageModuleRef.current,
          'list',
          { query: buildListQuery(nextFilters) },
        );
        if (!result.ok) {
          notifyWarning(result.reason ?? '字典列表读取失败。');
          setCatalogs([]);
          setSelectedId('');
          return;
        }
        const nextCatalogs = normalizeCatalogsFromListData(result.data);
        setCatalogs(nextCatalogs);
        setSelectedId((previous) =>
          nextCatalogs.some((catalog) => catalog.id === previous)
            ? previous
            : getDefaultSelectedId(nextCatalogs),
        );
      } catch (error) {
        notifyError(error instanceof Error ? error.message : '字典列表读取失败。');
      } finally {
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

  const filteredCatalogs = useMemo(
    () =>
      catalogs.filter(
        (catalog) =>
          matchesText(catalog.catalogCode, filters.catalogCode) &&
          matchesText(catalog.catalogName, filters.catalogName) &&
          (!filters.catalogType || catalog.catalogType === filters.catalogType),
      ),
    [catalogs, filters],
  );

  const selectedCatalog = useMemo(
    () => catalogs.find((catalog) => catalog.id === selectedId) ?? catalogs[0],
    [catalogs, selectedId],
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

  useEffect(() => {
    void loadCatalogs(filters);
  }, [filters, loadCatalogs]);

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
    setCatalogDraft(null);
    setPendingDeleteCatalogId(null);
    setSyncOpen(false);
    setSyncForm(EMPTY_SYNC_FORM);
    setSyncTableOptions([]);
    setSyncFieldOptions([]);
    setFieldDescOpen(false);
    setFieldDescDraft(createEmptyFieldDescDraft());
    setDraggingDetailId(null);
    draggingDetailIdRef.current = null;
    setDragTarget(null);
    setDetailScrollTop(0);
    if (detailBodyRef.current) {
      detailBodyRef.current.scrollTop = 0;
    }
  }, [selectedId]);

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

  const resetFilters = () => {
    setDraftFilters(EMPTY_FILTERS);
    setFilters(EMPTY_FILTERS);
  };

  const updateCatalogDraft = useCallback((patch: Partial<DictCatalog>) => {
    setCatalogDraft((previous) => (previous ? { ...previous, ...patch } : previous));
  }, []);

  const startEditCatalog = useCallback(() => {
    if (!selectedCatalog) return;
    setCatalogDraft({ ...selectedCatalog });
    setPendingDeleteCatalogId(null);
  }, [selectedCatalog]);

  const createCatalog = useCallback(() => {
    const nextCatalog = createDraftCatalog();
    setCatalogs((previous) => [...previous, nextCatalog]);
    setSelectedId(nextCatalog.id);
    setCatalogDraft({ ...nextCatalog });
    setPendingDeleteCatalogId(null);
    notifySuccess(
      '\u5df2\u65b0\u589e\u5b57\u5178\uff0c\u8bf7\u4fdd\u5b58\u540e\u5199\u5165\u540e\u53f0\u3002',
    );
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
          notifyWarning(result.reason ?? '\u5b57\u5178\u4fdd\u5b58\u5931\u8d25\u3002');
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
        setSelectedId(nextId);
        setCatalogDraft(null);
        return true;
      } catch (error) {
        notifyError(
          error instanceof Error ? error.message : '\u5b57\u5178\u4fdd\u5b58\u5931\u8d25\u3002',
        );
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
      notifyWarning('\u8bf7\u8f93\u5165\u5b57\u5178\u540d\u79f0\u3002');
      return;
    }
    if (!catalogCode) {
      notifyWarning('\u8bf7\u8f93\u5165\u5b57\u5178\u7f16\u7801\u3002');
      return;
    }
    if (
      catalogs.some(
        (catalog) => catalog.id !== selectedCatalog.id && catalog.catalogCode === catalogCode,
      )
    ) {
      notifyWarning('\u5b57\u5178\u7f16\u7801\u5df2\u5b58\u5728\u3002');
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
      notifySuccess('\u5df2\u4fdd\u5b58\u300c' + catalogName + '\u300d\u3002');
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

  const copyCatalogCode = useCallback(() => {
    if (!selectedCatalog) return;
    void navigator.clipboard?.writeText(selectedCatalog.catalogCode);
    notifySuccess('\u5df2\u590d\u5236\u5b57\u5178\u7f16\u7801\u3002');
  }, [notifySuccess, selectedCatalog]);

  const deleteCatalog = useCallback(
    async (catalog: DictCatalog) => {
      if (catalog.isNew) {
        setCatalogs((previous) => previous.filter((item) => item.id !== catalog.id));
        setDetails((previous) => previous.filter((detail) => detail.dictionaryId !== catalog.id));
        setCatalogDraft(null);
        setPendingDeleteCatalogId(null);
        notifySuccess('\u5df2\u79fb\u9664\u300c' + catalog.catalogName + '\u300d\u3002');
        return;
      }
      setSaving(true);
      try {
        const result = await invokeAdminHostAction(pluginContext, pageModule, 'delete', {
          rowId: catalog.catalogCode,
          record: catalog.raw ?? catalog,
        });
        if (!result.ok) {
          notifyWarning(result.reason ?? '\u5b57\u5178\u5220\u9664\u5931\u8d25\u3002');
          return;
        }
        setCatalogs((previous) => previous.filter((item) => item.id !== catalog.id));
        setDetails((previous) => previous.filter((detail) => detail.dictionaryId !== catalog.id));
        setDetailDrafts((previous) => {
          const rest = { ...previous };
          for (const detail of selectedDetails) {
            delete rest[detail.id];
          }
          return rest;
        });
        setCatalogDraft(null);
        setPendingDeleteCatalogId(null);
        notifySuccess('\u5df2\u5220\u9664\u300c' + catalog.catalogName + '\u300d\u3002');
      } catch (error) {
        notifyError(
          error instanceof Error ? error.message : '\u5b57\u5178\u5220\u9664\u5931\u8d25\u3002',
        );
      } finally {
        setSaving(false);
      }
    },
    [notifyError, notifySuccess, notifyWarning, pageModule, pluginContext, selectedDetails],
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
      dataValue: '\u65b0\u5efa\u660e\u7ec6',
      dataOrder: maxOrder + 1,
      parentCode: '',
      extraCode: '',
      dataDesc: '',
      dataStatus: 'enabled',
    };
    setDetails((previous) => [...previous, nextDetail]);
    setDetailDrafts((previous) => ({ ...previous, [nextDetail.id]: nextDetail }));
    notifySuccess('\u5df2\u65b0\u589e\u5b57\u5178\u660e\u7ec6\u3002');
  }, [notifySuccess, selectedDetails, selectedCatalog]);

  const openImportPicker = useCallback(() => {
    if (!selectedCatalog || Boolean(selectedCatalog.isNew)) {
      notifyWarning(
        '\u8bf7\u5148\u4fdd\u5b58\u5b57\u5178\u4fe1\u606f\u540e\u518d\u5bfc\u5165\u3002',
      );
      return;
    }
    if (catalogDraft) {
      notifyWarning('\u8bf7\u5148\u4fdd\u5b58\u5b57\u5178\u4fe1\u606f\u3002');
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
          notifyWarning(result.reason ?? '\u5b57\u5178\u5bfc\u5165\u5931\u8d25\u3002');
          return;
        }
        await loadDetails(selectedCatalog);
        notifySuccess('\u5df2\u5bfc\u5165\u5b57\u5178 Excel\u3002');
      } catch (error) {
        notifyError(
          error instanceof Error ? error.message : '\u5b57\u5178\u5bfc\u5165\u5931\u8d25\u3002',
        );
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
      notifyWarning(
        '\u8bf7\u5148\u4fdd\u5b58\u5b57\u5178\u4fe1\u606f\u540e\u518d\u5bfc\u51fa\u3002',
      );
      return;
    }
    if (catalogDraft) {
      notifyWarning('\u8bf7\u5148\u4fdd\u5b58\u5b57\u5178\u4fe1\u606f\u3002');
      return;
    }
    setExporting(true);
    try {
      const result = await invokeAdminHostAction(pluginContext, pageModule, 'export', {
        rowId: selectedCatalog.catalogCode,
        record: selectedCatalog.raw ?? selectedCatalog,
      });
      if (!result.ok) {
        notifyWarning(result.reason ?? '\u5b57\u5178\u5bfc\u51fa\u5931\u8d25\u3002');
        return;
      }
      const url = resolveDownloadUrl(result.data);
      if (!url) {
        notifyWarning('\u5b57\u5178\u5bfc\u51fa\u672a\u8fd4\u56de\u4e0b\u8f7d\u5730\u5740\u3002');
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
      notifySuccess('\u5df2\u5bfc\u51fa\u5b57\u5178 Excel\u3002');
    } catch (error) {
      notifyError(
        error instanceof Error ? error.message : '\u5b57\u5178\u5bfc\u51fa\u5931\u8d25\u3002',
      );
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
        notifyWarning(
          result.reason ?? '\u8d44\u6e90\u5e93\u5217\u8868\u8bfb\u53d6\u5931\u8d25\u3002',
        );
        setSyncResourceOptions([]);
        return;
      }
      setSyncResourceOptions(normalizeSyncResourceOptions(result.data));
    } catch (error) {
      notifyError(
        error instanceof Error
          ? error.message
          : '\u8d44\u6e90\u5e93\u5217\u8868\u8bfb\u53d6\u5931\u8d25\u3002',
      );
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
          notifyWarning(result.reason ?? '\u8868\u5217\u8868\u8bfb\u53d6\u5931\u8d25\u3002');
          setSyncTableOptions([]);
          return;
        }
        setSyncTableOptions(normalizeSyncTableOptions(result.data));
      } catch (error) {
        notifyError(
          error instanceof Error
            ? error.message
            : '\u8868\u5217\u8868\u8bfb\u53d6\u5931\u8d25\u3002',
        );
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
          notifyWarning(result.reason ?? '\u5b57\u6bb5\u5217\u8868\u8bfb\u53d6\u5931\u8d25\u3002');
          setSyncFieldOptions([]);
          return;
        }
        setSyncFieldOptions(normalizeSyncFieldOptions(result.data));
      } catch (error) {
        notifyError(
          error instanceof Error
            ? error.message
            : '\u5b57\u6bb5\u5217\u8868\u8bfb\u53d6\u5931\u8d25\u3002',
        );
      } finally {
        setSyncFieldLoading(false);
      }
    },
    [notifyError, notifyWarning],
  );

  const openSyncModal = useCallback(() => {
    if (!selectedCatalog || Boolean(selectedCatalog.isNew)) {
      notifyWarning(
        '\u8bf7\u5148\u4fdd\u5b58\u5b57\u5178\u4fe1\u606f\u540e\u518d\u540c\u6b65\u3002',
      );
      return;
    }
    if (catalogDraft) {
      notifyWarning('\u8bf7\u5148\u4fdd\u5b58\u5b57\u5178\u4fe1\u606f\u3002');
      return;
    }
    setSyncForm(EMPTY_SYNC_FORM);
    setSyncTableOptions([]);
    setSyncFieldOptions([]);
    setSyncOpen(true);
    void loadSyncResources();
  }, [catalogDraft, loadSyncResources, notifyWarning, selectedCatalog]);

  const changeSyncResource = useCallback(
    (value?: string) => {
      const resId = value ?? '';
      setSyncForm({ ...EMPTY_SYNC_FORM, ...(resId ? { resId } : {}) });
      setSyncTableOptions([]);
      setSyncFieldOptions([]);
      void loadSyncTables(resId);
    },
    [loadSyncTables],
  );

  const changeSyncTable = useCallback(
    (value?: string) => {
      const tableId = value ?? '';
      setSyncForm((previous) => ({
        ...previous,
        ...(tableId ? { tableId } : { tableId: undefined }),
        valueKey: undefined,
        titleKey: undefined,
        sort: undefined,
      }));
      setSyncFieldOptions([]);
      void loadSyncFields(tableId);
    },
    [loadSyncFields],
  );

  const submitSyncDetails = useCallback(async () => {
    if (!selectedCatalog) return;
    if (!syncForm.resId || !syncForm.tableId || !syncForm.valueKey || !syncForm.titleKey) {
      notifyWarning(
        '\u8bf7\u5b8c\u6574\u9009\u62e9\u8d44\u6e90\u5e93\u3001\u8868\u548c\u5b57\u6bb5\u3002',
      );
      return;
    }
    setSyncLoading(true);
    try {
      const result = await invokeAdminHostAction(pluginContext, pageModule, 'syncRows', {
        record: syncForm,
      });
      if (!result.ok) {
        notifyWarning(result.reason ?? '\u540c\u6b65\u6570\u636e\u8bfb\u53d6\u5931\u8d25\u3002');
        return;
      }
      const nextDetails = buildSyncedDetails(
        extractCollectionRows(result.data),
        syncForm,
        selectedCatalog,
      );
      if (nextDetails.length === 0) {
        notifyWarning('\u6ca1\u6709\u53ef\u540c\u6b65\u7684\u5b57\u5178\u660e\u7ec6\u3002');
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
      notifySuccess('\u5df2\u540c\u6b65\u5e76\u4fdd\u5b58\u5b57\u5178\u660e\u7ec6\u3002');
    } catch (error) {
      notifyError(
        error instanceof Error
          ? error.message
          : '\u540c\u6b65\u6570\u636e\u8bfb\u53d6\u5931\u8d25\u3002',
      );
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
      notifyWarning('\u8bf7\u5148\u4fdd\u5b58\u5b57\u5178\u4fe1\u606f\u3002');
      return;
    }
    setFieldDescDraft(normalizeFieldDescDraft(selectedCatalog.raw?.fieldDesc));
    setFieldDescOpen(true);
  }, [catalogDraft, notifyWarning, selectedCatalog]);

  const updateFieldDescDraft = useCallback((key: FieldDescKey, value: string) => {
    setFieldDescDraft((previous) => ({ ...previous, [key]: value }));
  }, []);

  const saveFieldDesc = useCallback(async () => {
    if (!selectedCatalog) return;
    const nextCatalog: DictCatalog = {
      ...selectedCatalog,
      raw: {
        ...(selectedCatalog.raw ?? {}),
        fieldDesc: buildFieldDescPayload(fieldDescDraft),
      },
    };
    const saved = await persistCatalog(
      nextCatalog,
      selectedDetails,
      selectedCatalog.isNew ? 'create' : 'update',
    );
    if (!saved) return;
    setFieldDescOpen(false);
    notifySuccess('\u5df2\u4fdd\u5b58\u5b57\u6bb5\u8bf4\u660e\u3002');
  }, [fieldDescDraft, notifySuccess, persistCatalog, selectedCatalog, selectedDetails]);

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
        notifyWarning('\u8bf7\u8f93\u5165\u660e\u7ec6\u7f16\u7801\u3002');
        return false;
      }
      if (!draft.dataValue.trim()) {
        notifyWarning('\u8bf7\u8f93\u5165\u660e\u7ec6\u540d\u79f0\u3002');
        return false;
      }
      const duplicated = selectedDetails.some(
        (detail) => detail.id !== draft.id && detail.dataCode === draft.dataCode.trim(),
      );
      if (duplicated) {
        notifyWarning('\u660e\u7ec6\u7f16\u7801\u5df2\u5b58\u5728\u3002');
        return false;
      }
      if (selectedCatalog?.catalogType === 'tree') {
        const parentCode = draft.parentCode.trim();
        if (parentCode === draft.dataCode.trim()) {
          notifyWarning(
            '\u7236\u7ea7\u4ee3\u7801\u4e0d\u80fd\u7b49\u4e8e\u81ea\u8eab\u7f16\u7801\u3002',
          );
          return false;
        }
        if (parentCode && !selectedDetails.some((detail) => detail.dataCode === parentCode)) {
          notifyWarning('\u7236\u7ea7\u4ee3\u7801\u4e0d\u5b58\u5728\u3002');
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
        notifyWarning('\u8bf7\u5148\u4fdd\u5b58\u5b57\u5178\u4fe1\u606f\u3002');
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
      notifySuccess('\u5df2\u4fdd\u5b58\u300c' + draft.dataValue + '\u300d\u3002');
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
        notifyWarning('\u8bf7\u5148\u5220\u9664\u4e0b\u7ea7\u660e\u7ec6\u3002');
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
      notifySuccess('\u5df2\u5220\u9664\u300c' + detail.dataValue + '\u300d\u3002');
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
        notifySuccess('\u5df2\u66f4\u65b0\u660e\u7ec6\u6392\u5e8f\u3002');
      }
    },
    [draggingDetailId, notifySuccess, persistCatalog, selectedCatalog, selectedDetails],
  );

  // ---------- Render ----------  // ---------- Render ----------

  return (
    <section className="dictionary-page dictionary-management-page">
      <AdminSplitPane
        defaultLeftWidth={420}
        minLeftWidth={340}
        minRightWidth={620}
        resizerLabel="调整字典列表宽度"
      >
        {/* Left: Catalog List */}
        <div className="dictionary-catalog-list">
          <div className="dictionary-section-title">
            <span>字典列表</span>
            <div className="dictionary-menu-tools">
              <Button
                size="small"
                type="text"
                icon={<Plus size={14} />}
                disabled={saving}
                onClick={createCatalog}
              />
            </div>
          </div>

          <div className="dictionary-catalog-list__filters">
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
            <div className="dictionary-catalog-list__filter-actions">
              <Button
                size="small"
                type="primary"
                icon={<Search size={13} />}
                loading={listLoading}
                disabled={saving}
                onClick={() => setFilters(draftFilters)}
              >
                搜索
              </Button>
              <Button
                size="small"
                icon={<RotateCcw size={13} />}
                disabled={listLoading || saving}
                onClick={resetFilters}
              >
                重置
              </Button>
            </div>
          </div>

          <div className="dictionary-catalog-table">
            <div className="dictionary-catalog-table__head">
              <span>字典名称</span>
              <span>类别形式</span>
            </div>
            <div className="dictionary-catalog-table__body">
              {filteredCatalogs.map((catalog) => {
                const selected = selectedCatalog?.id === catalog.id;
                return (
                  <div
                    key={catalog.id}
                    role="button"
                    tabIndex={0}
                    className={`dictionary-catalog-table__row ${
                      selected ? 'dictionary-catalog-table__row--selected' : ''
                    }`}
                    onClick={() => setSelectedId(catalog.id)}
                    onKeyDown={(event) => {
                      if (event.key === 'Enter' || event.key === ' ') {
                        event.preventDefault();
                        setSelectedId(catalog.id);
                      }
                    }}
                  >
                    <span className="dictionary-catalog-table__name">
                      <span>{catalog.catalogName}</span>
                    </span>
                    <span>{CATALOG_TYPE_LABELS[catalog.catalogType]}</span>
                  </div>
                );
              })}
              {filteredCatalogs.length === 0 && (
                <div className="dictionary-empty">没有匹配的数据字典。</div>
              )}
            </div>
          </div>
        </div>

        {/* Right: Detail Panel */}
        <div className="dictionary-detail-panel">
          <div className="dictionary-detail-summary">
            {selectedCatalog ? (
              <div className="dictionary-detail-summary__line">
                {catalogDraft ? (
                  <>
                    <Input
                      size="small"
                      className="dictionary-detail-summary__name-input"
                      value={catalogDraft.catalogName}
                      onChange={(event) => updateCatalogDraft({ catalogName: event.target.value })}
                    />
                    <button
                      type="button"
                      title="保存字典"
                      className="dictionary-icon-button"
                      onClick={saveCatalog}
                    >
                      <Check size={13} />
                    </button>
                    <button
                      type="button"
                      title="取消编辑"
                      className="dictionary-icon-button"
                      onClick={() => setCatalogDraft(null)}
                    >
                      <X size={13} />
                    </button>
                    <Input
                      size="small"
                      className="dictionary-detail-summary__id-input"
                      value={catalogDraft.catalogCode}
                      onChange={(event) => updateCatalogDraft({ catalogCode: event.target.value })}
                    />
                    <button
                      type="button"
                      title="复制字典编码"
                      className="dictionary-icon-button"
                      onClick={copyCatalogCode}
                    >
                      <Copy size={13} />
                    </button>
                    <Input
                      size="small"
                      className="dictionary-detail-summary__desc-input"
                      value={catalogDraft.catalogDesc}
                      onChange={(event) => updateCatalogDraft({ catalogDesc: event.target.value })}
                    />
                    <span className="dictionary-detail-summary__category">
                      类别：
                      <Select
                        size="small"
                        value={catalogDraft.catalogType}
                        options={getCatalogTypeOptions()}
                        onChange={(value) =>
                          updateCatalogDraft({ catalogType: value as DictCatalogType })
                        }
                      />
                    </span>
                  </>
                ) : (
                  <>
                    <span className="dictionary-detail-summary__name">
                      {selectedCatalog.catalogName}
                    </span>
                    <button
                      type="button"
                      title="编辑字典信息"
                      className="dictionary-icon-button"
                      onClick={startEditCatalog}
                    >
                      <Pencil size={13} />
                    </button>
                    {pendingDeleteCatalogId === selectedCatalog.id ? (
                      <>
                        <button
                          type="button"
                          title="确认删除字典"
                          className="dictionary-icon-button dictionary-icon-button--danger"
                          onClick={() => deleteCatalog(selectedCatalog)}
                        >
                          <Check size={13} />
                        </button>
                        <button
                          type="button"
                          title="取消删除"
                          className="dictionary-icon-button"
                          onClick={() => setPendingDeleteCatalogId(null)}
                        >
                          <X size={13} />
                        </button>
                      </>
                    ) : (
                      <button
                        type="button"
                        title="删除字典"
                        className="dictionary-icon-button dictionary-icon-button--danger"
                        onClick={() => {
                          setPendingDeleteCatalogId(selectedCatalog.id);
                          setCatalogDraft(null);
                        }}
                      >
                        <Trash2 size={13} />
                      </button>
                    )}
                    <span className="dictionary-detail-summary__id">
                      {selectedCatalog.catalogCode}
                    </span>
                    <button
                      type="button"
                      title="复制字典编码"
                      className="dictionary-icon-button"
                      onClick={copyCatalogCode}
                    >
                      <Copy size={13} />
                    </button>
                    <span className="dictionary-detail-summary__desc">
                      · {selectedCatalog.catalogDesc || '暂无描述'}
                    </span>
                    <span className="dictionary-detail-summary__category">
                      类别：{CATALOG_TYPE_LABELS[selectedCatalog.catalogType]}
                    </span>
                  </>
                )}
              </div>
            ) : (
              <span className="dictionary-detail-summary__empty">暂无选中字典</span>
            )}
          </div>

          {selectedCatalog ? (
            <>
              <div className="dictionary-detail-toolbar">
                <Button
                  size="small"
                  type="primary"
                  icon={<Plus size={13} />}
                  loading={saving}
                  disabled={detailLoading || Boolean(catalogDraft)}
                  onClick={createDetail}
                >
                  {'\u65b0\u589e\u660e\u7ec6'}
                </Button>
                <Button
                  size="small"
                  loading={saving}
                  disabled={
                    detailLoading || Boolean(catalogDraft) || Boolean(selectedCatalog.isNew)
                  }
                  onClick={openImportPicker}
                >
                  {'\u5bfc\u5165'}
                </Button>
                <Button
                  size="small"
                  loading={exporting}
                  disabled={
                    detailLoading || Boolean(catalogDraft) || Boolean(selectedCatalog.isNew)
                  }
                  onClick={exportExcel}
                >
                  {'\u5bfc\u51fa'}
                </Button>
                <Button
                  size="small"
                  loading={syncLoading}
                  disabled={
                    detailLoading || Boolean(catalogDraft) || Boolean(selectedCatalog.isNew)
                  }
                  onClick={openSyncModal}
                >
                  {'\u540c\u6b65'}
                </Button>
                <Button
                  size="small"
                  disabled={detailLoading || Boolean(catalogDraft)}
                  onClick={openFieldDescModal}
                >
                  {'\u5b57\u6bb5\u8bf4\u660e'}
                </Button>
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
                      style={{ transform: `translateY(${detailVirtualPaddingTop}px)` }}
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
                            ? `dictionary-detail-table__row--drop-${dragTarget.position}`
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
                              {!isEditing ? <GripVertical size={13} /> : null}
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
                                  className={`dictionary-status dictionary-status--${draft.dataStatus}`}
                                >
                                  {STATUS_LABELS[draft.dataStatus]}
                                </span>
                              )}
                            </span>
                            <span className="dictionary-row-actions">
                              {isEditing ? (
                                <>
                                  <button
                                    type="button"
                                    title="保存明细"
                                    className="dictionary-icon-button"
                                    onClick={() => saveDetail(detail)}
                                  >
                                    <Check size={13} />
                                  </button>
                                  <button
                                    type="button"
                                    title="取消编辑明细"
                                    className="dictionary-icon-button"
                                    onClick={() => resetDetail(detail)}
                                  >
                                    <RotateCcw size={13} />
                                  </button>
                                </>
                              ) : (
                                <button
                                  type="button"
                                  title="编辑明细"
                                  className="dictionary-icon-button"
                                  onClick={() =>
                                    setDetailDrafts((previous) => ({
                                      ...previous,
                                      [detail.id]: { ...detail },
                                    }))
                                  }
                                >
                                  <Pencil size={13} />
                                </button>
                              )}
                              <button
                                type="button"
                                title="删除明细"
                                className="dictionary-icon-button dictionary-icon-button--danger"
                                onClick={() => deleteDetail(detail)}
                              >
                                <Trash2 size={13} />
                              </button>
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
            <div className="dictionary-empty dictionary-empty--large">暂无数据字典。</div>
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
        title={'\u540c\u6b65\u6570\u636e\u5b57\u5178'}
        open={syncOpen}
        okText={'\u540c\u6b65\u5e76\u4fdd\u5b58'}
        cancelText={'\u53d6\u6d88'}
        width={640}
        confirmLoading={syncLoading || saving}
        onOk={submitSyncDetails}
        onCancel={() => setSyncOpen(false)}
      >
        <div className="dictionary-dialog-form">
          <label className="dictionary-dialog-form__item">
            <span>{'\u8d44\u6e90\u5e93'}</span>
            <Select
              showSearch
              allowClear
              optionFilterProp="label"
              placeholder={'\u8bf7\u9009\u62e9\u8d44\u6e90\u5e93'}
              loading={syncResourceLoading}
              disabled={syncLoading || saving}
              options={syncResourceOptions}
              value={syncForm.resId}
              onChange={changeSyncResource}
            />
          </label>
          <label className="dictionary-dialog-form__item">
            <span>{'\u8868'}</span>
            <Select
              showSearch
              allowClear
              optionFilterProp="label"
              placeholder={'\u8bf7\u9009\u62e9\u6570\u636e\u8868'}
              loading={syncTableLoading}
              disabled={!syncForm.resId || syncLoading || saving}
              options={syncTableOptions}
              value={syncForm.tableId}
              onChange={changeSyncTable}
            />
          </label>
          <label className="dictionary-dialog-form__item">
            <span>{'\u503c\u5b57\u6bb5'}</span>
            <Select
              showSearch
              allowClear
              optionFilterProp="label"
              placeholder={'\u8bf7\u9009\u62e9\u503c\u5b57\u6bb5'}
              loading={syncFieldLoading}
              disabled={!syncForm.tableId || syncLoading || saving}
              options={syncFieldOptions}
              value={syncForm.valueKey}
              onChange={(value) => setSyncForm((previous) => ({ ...previous, valueKey: value }))}
            />
          </label>
          <label className="dictionary-dialog-form__item">
            <span>{'\u6807\u9898\u5b57\u6bb5'}</span>
            <Select
              showSearch
              allowClear
              optionFilterProp="label"
              placeholder={'\u8bf7\u9009\u62e9\u6807\u9898\u5b57\u6bb5'}
              loading={syncFieldLoading}
              disabled={!syncForm.tableId || syncLoading || saving}
              options={syncFieldOptions}
              value={syncForm.titleKey}
              onChange={(value) => setSyncForm((previous) => ({ ...previous, titleKey: value }))}
            />
          </label>
          <label className="dictionary-dialog-form__item">
            <span>{'\u6392\u5e8f\u5b57\u6bb5'}</span>
            <Select
              showSearch
              allowClear
              optionFilterProp="label"
              placeholder={'\u8bf7\u9009\u62e9\u6392\u5e8f\u5b57\u6bb5'}
              loading={syncFieldLoading}
              disabled={!syncForm.tableId || syncLoading || saving}
              options={syncFieldOptions}
              value={syncForm.sort}
              onChange={(value) => setSyncForm((previous) => ({ ...previous, sort: value }))}
            />
          </label>
          <label className="dictionary-dialog-form__item">
            <span>{'\u987a\u5e8f'}</span>
            <Radio.Group
              optionType="button"
              buttonStyle="solid"
              value={syncForm.order}
              disabled={syncLoading || saving}
              options={[
                { label: '\u6b63\u5e8f', value: 'asc' },
                { label: '\u5012\u5e8f', value: 'desc' },
              ]}
              onChange={(event) =>
                setSyncForm((previous) => ({
                  ...previous,
                  order: event.target.value as SyncFormData['order'],
                }))
              }
            />
          </label>
          <label className="dictionary-dialog-form__item dictionary-dialog-form__item--wide">
            <span>{'\u8fc7\u6ee4\u53c2\u6570'}</span>
            <Input.TextArea
              rows={3}
              placeholder={'\u8f93\u5165\u5f62\u5982\uff1aname=admin&type=tree'}
              value={syncForm.params}
              disabled={syncLoading || saving}
              onChange={(event) =>
                setSyncForm((previous) => ({ ...previous, params: event.target.value }))
              }
            />
          </label>
        </div>
      </Modal>
      <Modal
        title={'\u5b57\u6bb5\u8bf4\u660e'}
        open={fieldDescOpen}
        okText={'\u4fdd\u5b58'}
        cancelText={'\u53d6\u6d88'}
        width={560}
        confirmLoading={saving}
        onOk={saveFieldDesc}
        onCancel={() => setFieldDescOpen(false)}
      >
        <div className="dictionary-dialog-form dictionary-dialog-form--field-desc">
          {DEFAULT_FIELD_DESC_KEYS.map((key) => (
            <label key={key} className="dictionary-dialog-form__item">
              <span>{FIELD_DESC_LABELS[key]}</span>
              <Input
                placeholder={key}
                value={fieldDescDraft[key]}
                disabled={saving}
                onChange={(event) => updateFieldDescDraft(key, event.target.value)}
              />
            </label>
          ))}
          <p className="dictionary-dialog-form__hint">
            {
              '\u7559\u7a7a\u8868\u793a\u4e0d\u542f\u7528\u81ea\u5b9a\u4e49\u5b57\u6bb5\u8bf4\u660e\uff0c\u4fdd\u5b58\u540e\u4f1a\u968f\u5b57\u5178\u5b9a\u4e49\u4e00\u8d77\u5199\u56de\u540e\u53f0\u3002'
            }
          </p>
        </div>
      </Modal>
    </section>
  );
}
