import {
  App,
  Button,
  Checkbox,
  Empty,
  Form,
  Input,
  InputNumber,
  Modal,
  Popconfirm,
  Select,
  Switch,
  Table,
  Tag,
  Tabs,
  Tooltip,
} from 'antd';
import type { TableColumnsType } from 'antd';
import { ExpressionDialog } from '@shenbi/expression-tools';
import {
  CheckCircle2,
  Check,
  Database,
  Download,
  HardDrive,
  Link2,
  Pencil,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { invokeAdminHostAction } from '../admin-host';
import { AdminDictsBlock } from '../block/AdminDictsBlock';
import { AdminPaginatedBlock } from '../block/AdminPaginatedBlock';
import { ResizableSplitPane } from '@shenbi/editor-ui';
import type {
  AdminDatabaseBatchTableAttrFormValues,
  AdminDatabaseBatchTableFieldFormValues,
  AdminDatabaseColumnRow,
  AdminDatabaseFilters,
  AdminDatabaseFormValues,
  AdminDatabaseIndexRow,
  AdminDatabaseRelationMapRow,
  AdminDatabaseRelationRow,
  AdminDatabaseReverseTableOption,
  AdminDatabaseRollbackFormValues,
  AdminDatabaseRow,
  AdminDatabaseTableFilters,
  AdminDatabaseTableFormValues,
  AdminDatabaseTableRow,
  AdminDatabaseViewProps,
  AdminHostAction,
  AdminListPaginationState,
} from '../types';
import '../styles/admin-database-view.css';

const DEFAULT_PAGE_SIZE = 20;
const TABLE_PAGE_SIZE = 20;
const NEW_DATABASE_KEY = '__new_database__';
const EMPTY_FILTERS: AdminDatabaseFilters = {
  serviceName: '',
  serviceType: '',
};
const EMPTY_TABLE_FILTERS: AdminDatabaseTableFilters = {
  likeTableNameOrLabel: '',
  tableType: '',
  publishStatus: '',
};

const SERVICE_TYPE_LABELS: Record<string, string> = {
  D: '关系型数据库',
  H: 'Restful服务',
  F: 'FTP服务',
  M: 'MongoDB',
  R: 'Redis',
  E: 'ES',
  K: 'Kafka',
  L: '邮件服务',
  I: 'IM服务',
  A: '全部',
};

const SERVICE_TYPE_OPTIONS = [
  { value: 'D', label: '关系型数据库' },
  { value: 'H', label: 'Restful服务' },
  { value: 'F', label: 'FTP服务' },
  { value: 'M', label: 'MongoDb' },
  { value: 'R', label: 'Redis' },
  { value: 'E', label: 'ES' },
  { value: 'K', label: 'Kafka' },
  { value: 'L', label: '邮件服务' },
  { value: 'I', label: 'IM服务' },
];

const SERVICE_TYPE_FILTER_OPTIONS = [{ value: 'A', label: '全部' }, ...SERVICE_TYPE_OPTIONS];

const URL_RESOURCE_TYPE_OPTIONS = [
  {
    value: 'MySQL',
    label: 'MySQL',
    defaultPort: '3306',
    pattern:
      'jdbc:mysql://%s:%s/%s?characterEncoding=UTF-8&useSSL=false&useUnicode=true&serverTimezone=UTC',
  },
  {
    value: 'PostgreSQL',
    label: 'PostgreSQL',
    defaultPort: '5432',
    pattern: 'jdbc:postgresql://%s:%s/%s',
  },
  { value: 'ORACLE', label: 'ORACLE', defaultPort: '1521', pattern: 'jdbc:oracle:thin:@%s:%s:%s' },
  { value: 'DM', label: '达梦', defaultPort: '5236', pattern: 'jdbc:dm://%s:%s/%s' },
  {
    value: 'SQLServer',
    label: 'SQLServer',
    defaultPort: '1433',
    pattern: 'jdbc:sqlserver://%s:%s;DatabaseName=%s',
  },
  {
    value: 'ClickHouse',
    label: 'ClickHouse',
    defaultPort: '8123',
    pattern: 'jdbc:clickhouse://%s:%s/%s',
  },
  {
    value: 'DB2',
    label: 'DB2',
    defaultPort: '5000',
    pattern: 'jdbc:db2://%s:%s/%s:progressiveStreaming=2',
  },
  {
    value: 'kingbase',
    label: '人大金仓',
    defaultPort: '54321',
    pattern: 'jdbc:kingbase8://%s:%s/%s',
  },
] as const;

const TABLE_TYPE_OPTIONS = [
  { value: 'T', label: '表' },
  { value: 'V', label: '视图' },
];

const TABLE_STATUS_OPTIONS = [
  { value: 'N', label: '新建' },
  { value: 'W', label: '待发布' },
  { value: 'S', label: '已发布' },
];

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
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

function extractTotal(value: unknown, fallback: number): number {
  const payload = unwrapPayload(value);
  if (!isRecord(payload)) return fallback;
  const pageDesc = isRecord(payload.pageDesc) ? payload.pageDesc : undefined;
  for (const candidate of [
    payload.total,
    payload.totalRows,
    payload.rowCount,
    pageDesc?.total,
    pageDesc?.totalRows,
    pageDesc?.rowCount,
  ]) {
    if (typeof candidate === 'number' && Number.isFinite(candidate)) return candidate;
  }
  return fallback;
}

function pickString(record: Record<string, unknown> | undefined, key: string): string {
  const value = record?.[key];
  return typeof value === 'string'
    ? value
    : value === undefined || value === null
      ? ''
      : String(value);
}

function normalizeExtProps(value: unknown): Record<string, string> {
  if (!isRecord(value)) return {};
  return Object.entries(value).reduce<Record<string, string>>((result, [key, nextValue]) => {
    result[key] = nextValue === undefined || nextValue === null ? '' : String(nextValue);
    return result;
  }, {});
}

function normalizeDatabase(value: unknown): AdminDatabaseRow | undefined {
  if (!isRecord(value)) return undefined;
  const serviceId = pickString(value, 'serviceId').trim();
  const serviceName = pickString(value, 'serviceName').trim();
  if (!serviceId && !serviceName) return undefined;
  const key = serviceId || serviceName;
  const extProps = normalizeExtProps(value.extProps);
  return {
    id: key,
    key,
    serviceId,
    serviceName,
    serviceUrl: pickString(value, 'serviceUrl'),
    serviceType: pickString(value, 'serviceType'),
    username: pickString(value, 'username'),
    password: pickString(value, 'password'),
    serviceDesc: pickString(value, 'serviceDesc'),
    creator: pickString(value, 'creator'),
    createTime: pickString(value, 'createTime'),
    extProps,
    raw: { ...value, extProps },
  };
}

function normalizeDatabases(value: unknown): AdminDatabaseRow[] {
  return extractRows(value)
    .map((row) => normalizeDatabase(row))
    .filter((row): row is AdminDatabaseRow => Boolean(row));
}

function normalizeTable(value: unknown): AdminDatabaseTableRow | undefined {
  if (!isRecord(value)) return undefined;
  const tableId = pickString(value, 'tableId').trim();
  const tableName = pickString(value, 'tableName').trim();
  const tableLabelName = pickString(value, 'tableLabelName').trim();
  if (!tableId && !tableName && !tableLabelName) return undefined;
  const key = tableId || tableName || tableLabelName;
  return {
    id: key,
    key,
    tableId,
    serviceId: pickString(value, 'serviceId'),
    tableName,
    tableLabelName,
    tableType: pickString(value, 'tableType') || 'T',
    publishStatus: pickString(value, 'publishStatus'),
    tableComment: pickString(value, 'tableComment'),
    viewSql: pickString(value, 'viewSql'),
    lastUpdateTime: pickString(value, 'lastUpdateTime'),
    lastUpdator: pickString(value, 'lastUpdator'),
    raw: { ...value },
  };
}

function normalizeTables(value: unknown): AdminDatabaseTableRow[] {
  return extractRows(value)
    .map((row) => normalizeTable(row))
    .filter((row): row is AdminDatabaseTableRow => Boolean(row));
}

function normalizeReverseTableOptions(value: unknown): AdminDatabaseReverseTableOption[] {
  const result: AdminDatabaseReverseTableOption[] = [];
  extractRows(value).forEach((row) => {
    const tableName = pickString(row, 'tableName').trim();
    if (!tableName) return;
    const tableLabelName = pickString(row, 'tableLabelName').trim();
    result.push({
      value: tableName,
      label: tableLabelName ? `${tableName}（${tableLabelName}）` : tableName,
      tableName,
      tableLabelName,
      tableType: pickString(row, 'tableType') || 'T',
      raw: { ...row },
    });
  });
  return result;
}

function formatServiceType(value?: string): string {
  return SERVICE_TYPE_LABELS[String(value ?? '')] ?? (String(value ?? '') || '-');
}

function formatTableType(value?: string): string {
  if (value === 'T') return '表';
  if (value === 'V') return '视图';
  return value || '-';
}

function formatPublishStatus(value?: string): { text: string; color: string } {
  if (value === 'N') return { text: '新建', color: 'green' };
  if (value === 'W') return { text: '待发布', color: 'orange' };
  if (value === 'S') return { text: '已发布', color: 'blue' };
  return { text: value || '未知', color: 'default' };
}

function buildDatabaseValues(row?: AdminDatabaseRow | null): AdminDatabaseFormValues {
  return {
    serviceType: row?.serviceType || 'D',
    serviceName: row?.serviceName || '',
    serviceUrl: row?.serviceUrl || '',
    username: row?.username || '',
    password: row?.password || '',
    serviceDesc: row?.serviceDesc || '',
    driverClassName: row?.extProps?.driverClassName || '',
    schema: row?.extProps?.schema || '',
    soapNameSpace: row?.extProps?.soapNameSpace || '',
  };
}

function createEmptyDatabaseRow(): AdminDatabaseRow {
  return {
    id: NEW_DATABASE_KEY,
    key: NEW_DATABASE_KEY,
    serviceId: '',
    serviceName: '',
    serviceUrl: '',
    serviceType: 'D',
    username: '',
    password: '',
    serviceDesc: '',
    creator: '',
    createTime: '',
    extProps: {},
    raw: {},
  };
}

function buildDatabasePayload(
  values: AdminDatabaseFormValues,
  base?: AdminDatabaseRow | null,
): Record<string, unknown> {
  const extProps = {
    ...(base?.extProps ?? {}),
    ...(values.driverClassName ? { driverClassName: values.driverClassName } : {}),
    ...(values.schema ? { schema: values.schema } : {}),
    ...(values.soapNameSpace ? { soapNameSpace: values.soapNameSpace } : {}),
  };
  return {
    ...(base?.raw ?? {}),
    ...(base?.serviceId ? { serviceId: base.serviceId } : {}),
    serviceType: values.serviceType,
    serviceName: values.serviceName.trim(),
    serviceUrl: values.serviceUrl.trim(),
    username: values.username || '',
    password: values.password || '',
    serviceDesc: values.serviceDesc || '',
    extProps,
  };
}

function buildTableValues(row?: AdminDatabaseTableRow | null): AdminDatabaseTableFormValues {
  return {
    tableName: row?.tableName || '',
    tableLabelName: row?.tableLabelName || '',
    tableType: row?.tableType || 'T',
    tableComment: row?.tableComment || '',
    viewSql: row?.viewSql || '',
    fulltextSearch: Boolean(row?.raw?.fulltextSearch),
    writeOptLog: Boolean(row?.raw?.writeOptLog),
    deleteTagField: pickString(row?.raw, 'deleteTagField'),
    checkVersionField: pickString(row?.raw, 'checkVersionField'),
  };
}

function buildTablePayload(
  serviceId: string,
  values: AdminDatabaseTableFormValues,
  base?: AdminDatabaseTableRow | null,
): Record<string, unknown> {
  return {
    ...(base?.raw ?? {}),
    ...(base?.tableId ? { tableId: base.tableId } : {}),
    serviceId,
    tableName: values.tableName.trim(),
    tableLabelName: values.tableLabelName.trim(),
    tableType: values.tableType || 'T',
    tableComment: values.tableComment || '',
    viewSql: values.viewSql || '',
    fulltextSearch: Boolean(values.fulltextSearch),
    writeOptLog: Boolean(values.writeOptLog),
    deleteTagField: values.deleteTagField || '',
    checkVersionField: values.checkVersionField || '',
  };
}

function normalizeIndex(value: unknown, index: number): AdminDatabaseIndexRow | undefined {
  if (!isRecord(value)) return undefined;
  const indexName = pickString(value, 'indexName').trim();
  const indexFields = pickString(value, 'indexFields').trim();
  if (!indexName && !indexFields) return undefined;
  return {
    key: `${indexName || 'index'}-${index + 1}`,
    index: typeof value.index === 'number' ? value.index : index + 1,
    indexName,
    indexFields,
    indexType: pickString(value, 'indexType') || 'NORMAL',
    indexComment: pickString(value, 'indexComment'),
    raw: { ...value },
  };
}

function normalizeIndexes(value: unknown): AdminDatabaseIndexRow[] {
  if (!Array.isArray(value)) return [];
  return value
    .map((item, index) => normalizeIndex(item, index))
    .filter((item): item is AdminDatabaseIndexRow => Boolean(item));
}

function buildIndexPayload(indexes: AdminDatabaseIndexRow[]): Record<string, unknown>[] {
  return indexes.map((item, index) => ({
    ...(item.raw ?? {}),
    index: index + 1,
    indexName: item.indexName.trim(),
    indexFields: item.indexFields,
    indexType: item.indexType || 'NORMAL',
    indexComment: item.indexComment || '',
  }));
}

function normalizeColumn(value: unknown, index: number): AdminDatabaseColumnRow | undefined {
  if (!isRecord(value)) return undefined;
  const columnName = pickString(value, 'columnName').trim();
  const fieldLabelName = pickString(value, 'fieldLabelName').trim();
  if (!columnName && !fieldLabelName) return undefined;
  const maxLengthValue = value.maxLength ?? value.columnLength;
  const scaleValue = value.scale;
  return {
    key: `${columnName || fieldLabelName || 'column'}-${index + 1}`,
    index: typeof value.index === 'number' ? value.index : index + 1,
    columnName,
    fieldLabelName,
    fieldType: pickString(value, 'fieldType') || 'S',
    maxLength:
      typeof maxLengthValue === 'number'
        ? maxLengthValue
        : Number.isFinite(Number(maxLengthValue))
          ? Number(maxLengthValue)
          : undefined,
    scale:
      typeof scaleValue === 'number'
        ? scaleValue
        : Number.isFinite(Number(scaleValue))
          ? Number(scaleValue)
          : undefined,
    mandatory: Boolean(value.mandatory),
    primaryKey: Boolean(value.primaryKey),
    columnComment: pickString(value, 'columnComment'),
    raw: { ...value },
  };
}

function normalizeColumns(value: unknown): AdminDatabaseColumnRow[] {
  if (!Array.isArray(value)) return [];
  return value
    .map((item, index) => normalizeColumn(item, index))
    .filter((item): item is AdminDatabaseColumnRow => Boolean(item));
}

function buildColumnPayload(columns: AdminDatabaseColumnRow[]): Record<string, unknown>[] {
  return columns.map((column, index) => ({
    ...(column.raw ?? {}),
    index: index + 1,
    columnName: column.columnName.trim(),
    fieldLabelName: column.fieldLabelName.trim(),
    fieldType: column.fieldType || 'S',
    maxLength: column.maxLength ?? undefined,
    scale: column.scale ?? undefined,
    mandatory: Boolean(column.mandatory),
    primaryKey: Boolean(column.primaryKey),
    columnComment: column.columnComment || '',
  }));
}

function buildSelectedTableIds(rows: AdminDatabaseTableRow[]): string[] {
  return rows.map((item) => item.tableId).filter(Boolean);
}

function normalizeRelationRow(value: unknown): AdminDatabaseRelationRow | undefined {
  if (!isRecord(value)) return undefined;
  const relationId = pickString(value, 'relationId').trim();
  const relationName = pickString(value, 'relationName').trim();
  if (!relationId && !relationName) return undefined;
  const relationDetail = isRecord(value.relationDetail)
    ? Object.entries(value.relationDetail).reduce<Record<string, string>>((result, [key, item]) => {
        result[key] = item === undefined || item === null ? '' : String(item);
        return result;
      }, {})
    : {};
  return {
    key: relationId || relationName,
    relationId,
    relationName,
    parentTableId: pickString(value, 'parentTableId'),
    parentTable: pickString(value, 'parentTable'),
    childTableId: pickString(value, 'childTableId'),
    childTable: pickString(value, 'childTable'),
    relationComment: pickString(value, 'relationComment'),
    relationDetail,
    raw: { ...value },
  };
}

function normalizeRelationRows(value: unknown): AdminDatabaseRelationRow[] {
  return extractRows(value)
    .map((row) => normalizeRelationRow(row))
    .filter((row): row is AdminDatabaseRelationRow => Boolean(row));
}

function buildRelationMapRows(detail?: Record<string, string>): AdminDatabaseRelationMapRow[] {
  return Object.entries(detail ?? {}).map(([parentColumn, childColumn], index) => ({
    key: `${parentColumn}-${index + 1}`,
    index: index + 1,
    parentColumn,
    childColumn,
  }));
}

function openDownloadUrl(value: unknown): void {
  const payload = unwrapPayload(value);
  const url =
    typeof payload === 'string' ? payload : isRecord(payload) ? pickString(payload, 'url') : '';
  if (!url) return;
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = '';
  anchor.rel = 'noreferrer';
  anchor.click();
}

export function AdminDatabaseView({
  pageModule,
  pluginContext,
  selectionMode = false,
  selectedServiceIds = [],
  disabledServiceIds = [],
  onSelectionChange,
}: AdminDatabaseViewProps) {
  const { message } = App.useApp();
  const [rows, setRows] = useState<AdminDatabaseRow[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(false);
  const [filtersDraft, setFiltersDraft] = useState<AdminDatabaseFilters>(EMPTY_FILTERS);
  const [filters, setFilters] = useState<AdminDatabaseFilters>(EMPTY_FILTERS);
  const [pagination, setPagination] = useState<AdminListPaginationState>({
    current: 1,
    pageSize: DEFAULT_PAGE_SIZE,
  });
  const [editingKey, setEditingKey] = useState('');
  const [activeDatabase, setActiveDatabase] = useState<AdminDatabaseRow | null>(null);
  const [soapConfigOpen, setSoapConfigOpen] = useState(false);
  const [tableRows, setTableRows] = useState<AdminDatabaseTableRow[]>([]);
  const [selectedTableRows, setSelectedTableRows] = useState<AdminDatabaseTableRow[]>([]);
  const [tableTotal, setTableTotal] = useState(0);
  const [tableLoading, setTableLoading] = useState(false);
  const [tableFiltersDraft, setTableFiltersDraft] =
    useState<AdminDatabaseTableFilters>(EMPTY_TABLE_FILTERS);
  const [tableFilters, setTableFilters] = useState<AdminDatabaseTableFilters>(EMPTY_TABLE_FILTERS);
  const [tablePagination, setTablePagination] = useState<AdminListPaginationState>({
    current: 1,
    pageSize: TABLE_PAGE_SIZE,
  });
  const [publishPreviewOpen, setPublishPreviewOpen] = useState(false);
  const [publishingTable, setPublishingTable] = useState<AdminDatabaseTableRow | null>(null);
  const [publishSql, setPublishSql] = useState('');
  const [publishSqlLoading, setPublishSqlLoading] = useState(false);
  const [rollbackOpen, setRollbackOpen] = useState(false);
  const [rollbackSubmitting, setRollbackSubmitting] = useState(false);
  const [rollbackTableOptions, setRollbackTableOptions] = useState<
    AdminDatabaseReverseTableOption[]
  >([]);
  const [rollbackLoading, setRollbackLoading] = useState(false);
  const [tableDesignerOpen, setTableDesignerOpen] = useState(false);
  const [tableDesignerLoading, setTableDesignerLoading] = useState(false);
  const [tableDesignerSubmitting, setTableDesignerSubmitting] = useState(false);
  const [tableDesignerSource, setTableDesignerSource] = useState<AdminDatabaseTableRow | null>(
    null,
  );
  const [tableDesignerColumns, setTableDesignerColumns] = useState<AdminDatabaseColumnRow[]>([]);
  const [tableDesignerIndexes, setTableDesignerIndexes] = useState<AdminDatabaseIndexRow[]>([]);
  const [tableDesignerTab, setTableDesignerTab] = useState('fields');
  const [tableDesignerSqlType, setTableDesignerSqlType] = useState('MySQL');
  const [tableDesignerSqlPreview, setTableDesignerSqlPreview] = useState('');
  const [tableDesignerSqlLoading, setTableDesignerSqlLoading] = useState(false);
  const [tableSqlImportOpen, setTableSqlImportOpen] = useState(false);
  const [tableSqlImportLoading, setTableSqlImportLoading] = useState(false);
  const [tableSqlValue, setTableSqlValue] = useState('');
  const [batchAttrOpen, setBatchAttrOpen] = useState(false);
  const [batchFieldCreateOpen, setBatchFieldCreateOpen] = useState(false);
  const [batchFieldUpdateOpen, setBatchFieldUpdateOpen] = useState(false);
  const [batchFieldRemoveOpen, setBatchFieldRemoveOpen] = useState(false);
  const [batchSubmitting, setBatchSubmitting] = useState(false);
  const [relationOpen, setRelationOpen] = useState(false);
  const [relationLoading, setRelationLoading] = useState(false);
  const [relationTable, setRelationTable] = useState<AdminDatabaseTableRow | null>(null);
  const [relationRows, setRelationRows] = useState<AdminDatabaseRelationRow[]>([]);
  const [relationEditorOpen, setRelationEditorOpen] = useState(false);
  const [relationEditorLoading, setRelationEditorLoading] = useState(false);
  const [relationEditorSubmitting, setRelationEditorSubmitting] = useState(false);
  const [relationEditorSource, setRelationEditorSource] = useState<AdminDatabaseRelationRow | null>(
    null,
  );
  const [relationMapRows, setRelationMapRows] = useState<AdminDatabaseRelationMapRow[]>([]);
  const [relationParentFieldOptions, setRelationParentFieldOptions] = useState<
    { label: string; value: string }[]
  >([]);
  const [relationChildFieldOptions, setRelationChildFieldOptions] = useState<
    { label: string; value: string }[]
  >([]);
  const [databaseForm] = Form.useForm<Record<string, AdminDatabaseFormValues>>();
  const [rollbackForm] = Form.useForm<AdminDatabaseRollbackFormValues>();
  const [tableDesignerForm] = Form.useForm<AdminDatabaseTableFormValues>();
  const [batchAttrForm] = Form.useForm<AdminDatabaseBatchTableAttrFormValues>();
  const [batchFieldCreateForm] = Form.useForm<AdminDatabaseBatchTableFieldFormValues>();
  const [batchFieldUpdateForm] = Form.useForm<AdminDatabaseBatchTableFieldFormValues>();
  const [batchFieldRemoveForm] = Form.useForm<{ columnName: string }>();
  const [relationEditorForm] = Form.useForm<{
    relationName: string;
    childTableId: string;
    relationComment?: string;
  }>();
  const [urlBuilderOpen, setUrlBuilderOpen] = useState(false);
  const [urlBuilderRowKey, setUrlBuilderRowKey] = useState('');
  const [urlBuilderForm] = Form.useForm<{
    resourceType: string;
    name: string;
    address: string;
    port: string;
  }>();
  const pageModuleRef = useRef(pageModule);
  const pluginContextRef = useRef(pluginContext);
  const listInFlightKeyRef = useRef('');
  const tableInFlightKeyRef = useRef('');
  const initializedListViewKeyRef = useRef('');
  pageModuleRef.current = pageModule;
  pluginContextRef.current = pluginContext;

  const invoke = useCallback(async (action: AdminHostAction, params?: Record<string, unknown>) => {
    return await invokeAdminHostAction(
      pluginContextRef.current,
      pageModuleRef.current,
      action,
      params,
    );
  }, []);

  const rollbackType = Form.useWatch('tableType', rollbackForm) ?? 'T';

  const filteredRollbackTableOptions = useMemo(
    () => rollbackTableOptions.filter((item) => item.tableType === rollbackType),
    [rollbackTableOptions, rollbackType],
  );

  const selectedTableIds = useMemo(
    () => buildSelectedTableIds(selectedTableRows),
    [selectedTableRows],
  );
  const disabledServiceIdSet = useMemo(
    () => new Set(disabledServiceIds.filter(Boolean)),
    [disabledServiceIds],
  );

  const batchAutoCreateRule = Form.useWatch('autoCreateRule', batchFieldUpdateForm) ?? '';

  const relationChildTableOptions = useMemo(
    () =>
      tableRows
        .filter((item) => item.tableId && item.tableId !== relationTable?.tableId)
        .map((item) => ({
          value: item.tableId,
          label: item.tableName
            ? `${item.tableName}（${item.tableLabelName || item.tableName}）`
            : item.tableLabelName || item.tableId,
        })),
    [relationTable?.tableId, tableRows],
  );

  const loadList = useCallback(
    async (nextFilters = filters, nextPagination = pagination, force = false) => {
      const requestKey = JSON.stringify({ nextFilters, nextPagination });
      if (!force && listInFlightKeyRef.current === requestKey) return;
      listInFlightKeyRef.current = requestKey;
      setLoading(true);
      try {
        const result = await invoke('list', {
          query: nextFilters,
          page: {
            pageNo: nextPagination.current,
            pageSize: nextPagination.pageSize,
          },
        });
        if (!result.ok) {
          setRows([]);
          setTotal(0);
          void message.warning(result.reason ?? '数据与服务读取失败。');
          return;
        }
        const nextRows = normalizeDatabases(result.data);
        setRows(nextRows);
        setTotal(extractTotal(result.data, nextRows.length));
      } finally {
        listInFlightKeyRef.current = '';
        setLoading(false);
      }
    },
    [filters, invoke, message, pagination],
  );

  const loadTables = useCallback(
    async (
      database = activeDatabase,
      nextFilters = tableFilters,
      nextPagination = tablePagination,
      force = false,
    ) => {
      if (!database?.serviceId) return;
      const requestKey = JSON.stringify({
        serviceId: database.serviceId,
        nextFilters,
        nextPagination,
      });
      if (!force && tableInFlightKeyRef.current === requestKey) return;
      tableInFlightKeyRef.current = requestKey;
      setTableLoading(true);
      try {
        const result = await invoke('list', {
          scope: 'tables',
          record: { serviceId: database.serviceId, databaseId: database.serviceId },
          query: nextFilters,
          page: {
            pageNo: nextPagination.current,
            pageSize: nextPagination.pageSize,
          },
        });
        if (!result.ok) {
          setTableRows([]);
          setTableTotal(0);
          void message.warning(result.reason ?? '元数据表读取失败。');
          return;
        }
        const nextRows = normalizeTables(result.data);
        setTableRows(nextRows);
        setTableTotal(extractTotal(result.data, nextRows.length));
      } finally {
        tableInFlightKeyRef.current = '';
        setTableLoading(false);
      }
    },
    [activeDatabase, invoke, message, tableFilters, tablePagination],
  );

  const applyFilters = useCallback(() => {
    const nextPagination = { current: 1, pageSize: pagination.pageSize };
    setFilters(filtersDraft);
    setPagination(nextPagination);
    void loadList(filtersDraft, nextPagination, true);
  }, [filtersDraft, loadList, pagination.pageSize]);

  const resetFilters = useCallback(() => {
    const nextPagination = { current: 1, pageSize: pagination.pageSize };
    setFiltersDraft(EMPTY_FILTERS);
    setFilters(EMPTY_FILTERS);
    setPagination(nextPagination);
    void loadList(EMPTY_FILTERS, nextPagination, true);
  }, [loadList, pagination.pageSize]);

  const startCreateDatabase = useCallback(() => {
    setEditingKey(NEW_DATABASE_KEY);
    databaseForm.setFieldsValue({ [NEW_DATABASE_KEY]: buildDatabaseValues(null) });
  }, [databaseForm]);

  const startEditDatabase = useCallback(
    async (row: AdminDatabaseRow) => {
      let detail = row;
      const result = await invoke('detail', { record: row });
      if (result.ok) {
        detail = normalizeDatabase(unwrapPayload(result.data)) ?? row;
      }
      setActiveDatabase(detail);
      setEditingKey(row.key);
      databaseForm.setFieldsValue({ [row.key]: buildDatabaseValues(detail) });
    },
    [databaseForm, invoke],
  );

  const cancelDatabaseEdit = useCallback(() => {
    setEditingKey('');
    databaseForm.resetFields();
  }, [databaseForm]);

  const saveDatabase = useCallback(
    async (row: AdminDatabaseRow) => {
      const values = (await databaseForm.validateFields())[row.key];
      if (!values) return;
      const isNew = row.key === NEW_DATABASE_KEY;
      const result = await invoke(isNew ? 'create' : 'update', {
        record: buildDatabasePayload(values, isNew ? null : row),
      });
      if (!result.ok) {
        void message.error(result.reason ?? '资源库保存失败。');
        return;
      }
      void message.success(result.reason ?? '保存成功');
      const savedRow = normalizeDatabase(unwrapPayload(result.data)) ?? row;
      cancelDatabaseEdit();
      setActiveDatabase(savedRow);
      await loadList(filters, pagination, true);
    },
    [cancelDatabaseEdit, databaseForm, filters, invoke, loadList, message, pagination],
  );

  const deleteDatabase = useCallback(
    async (row: AdminDatabaseRow) => {
      const result = await invoke('delete', { record: row });
      if (!result.ok) {
        void message.error(result.reason ?? '删除失败。');
        return;
      }
      void message.success(result.reason ?? '删除成功');
      if (activeDatabase?.key === row.key) {
        setActiveDatabase(null);
      }
      await loadList(filters, pagination, true);
    },
    [activeDatabase?.key, filters, invoke, loadList, message, pagination],
  );

  const testDatabase = useCallback(
    async (row: AdminDatabaseRow) => {
      const values = editingKey === row.key ? (await databaseForm.validateFields())[row.key] : null;
      const record = values
        ? buildDatabasePayload(values, row.key === NEW_DATABASE_KEY ? null : row)
        : row;
      const result = await invoke('testConnection', { record });
      if (!result.ok) {
        void message.error(result.reason ?? '测试失败。');
        return;
      }
      void message.success(result.reason ?? '测试成功');
    },
    [databaseForm, editingKey, invoke, message],
  );

  const fetchSoapNamespace = useCallback(
    async (row: AdminDatabaseRow) => {
      const values = (await databaseForm.validateFields([[row.key, 'serviceUrl']]))[row.key];
      const serviceUrl = values?.serviceUrl || row.serviceUrl || '';
      const result = await invoke('getSoapNamespace', { record: { serviceUrl, url: serviceUrl } });
      if (!result.ok) {
        void message.error(result.reason ?? '获取 SOAP 命名空间失败。');
        return;
      }
      const namespace = String(unwrapPayload(result.data) ?? '');
      databaseForm.setFieldValue([row.key, 'soapNameSpace'], namespace);
      void message.success('SOAP 命名空间已写入扩展属性');
    },
    [databaseForm, invoke, message],
  );

  const openUrlBuilder = useCallback(
    (row: AdminDatabaseRow) => {
      setUrlBuilderRowKey(row.key);
      urlBuilderForm.setFieldsValue({
        resourceType: 'MySQL',
        name: '',
        address: '',
        port: '3306',
      });
      setUrlBuilderOpen(true);
    },
    [urlBuilderForm],
  );

  const openSoapConfig = useCallback(() => {
    setSoapConfigOpen(true);
  }, []);

  const submitUrlBuilder = useCallback(async () => {
    const values = await urlBuilderForm.validateFields();
    const resourceConfig = URL_RESOURCE_TYPE_OPTIONS.find(
      (item) => item.value === values.resourceType,
    );
    const pattern = resourceConfig?.pattern ?? '%s:%s/%s';
    const url = pattern
      .replace(/%s/, String(values.address ?? ''))
      .replace(/%s/, String(values.port ?? ''))
      .replace(/%s/, String(values.name ?? ''));
    databaseForm.setFieldValue([urlBuilderRowKey, 'serviceUrl'], url);
    setUrlBuilderOpen(false);
  }, [databaseForm, urlBuilderForm, urlBuilderRowKey]);

  const openDatabase = useCallback(
    (row: AdminDatabaseRow) => {
      if (editingKey) {
        void message.warning('请先保存或取消当前编辑。');
        return;
      }
      setActiveDatabase(row);
      setSelectedTableRows([]);
      setTableFiltersDraft(EMPTY_TABLE_FILTERS);
      setTableFilters(EMPTY_TABLE_FILTERS);
      const nextPagination = { current: 1, pageSize: TABLE_PAGE_SIZE };
      setTablePagination(nextPagination);
      databaseForm.setFieldsValue({ [row.key]: buildDatabaseValues(row) });
      void loadTables(row, EMPTY_TABLE_FILTERS, nextPagination, true);
    },
    [databaseForm, editingKey, loadTables, message],
  );

  const selectedDatabase = useMemo(() => {
    if (!activeDatabase) return null;
    return rows.find((row) => row.key === activeDatabase.key) ?? activeDatabase;
  }, [activeDatabase, rows]);

  const isCreatingDatabase = editingKey === NEW_DATABASE_KEY;
  const currentDatabase = isCreatingDatabase ? createEmptyDatabaseRow() : selectedDatabase;
  const currentDatabaseKey = currentDatabase?.key || NEW_DATABASE_KEY;
  const currentDatabaseType = Form.useWatch([currentDatabaseKey, 'serviceType'], databaseForm) as
    | string
    | undefined;
  const metadataDatabase = isCreatingDatabase ? null : selectedDatabase;

  const exportDatabase = useCallback(
    async (row: AdminDatabaseRow) => {
      const result = await invoke('export', { record: row });
      if (!result.ok) {
        void message.error(result.reason ?? '导出失败。');
        return;
      }
      openDownloadUrl(result.data);
    },
    [invoke, message],
  );

  const applyTableFilters = useCallback(() => {
    const nextPagination = { current: 1, pageSize: tablePagination.pageSize };
    setTableFilters(tableFiltersDraft);
    setTablePagination(nextPagination);
    void loadTables(activeDatabase, tableFiltersDraft, nextPagination, true);
  }, [activeDatabase, loadTables, tableFiltersDraft, tablePagination.pageSize]);

  const resetTableFilters = useCallback(() => {
    const nextPagination = { current: 1, pageSize: tablePagination.pageSize };
    setTableFiltersDraft(EMPTY_TABLE_FILTERS);
    setTableFilters(EMPTY_TABLE_FILTERS);
    setTablePagination(nextPagination);
    void loadTables(activeDatabase, EMPTY_TABLE_FILTERS, nextPagination, true);
  }, [activeDatabase, loadTables, tablePagination.pageSize]);

  const openTableDesigner = useCallback(
    async (row?: AdminDatabaseTableRow | null) => {
      if (!activeDatabase?.serviceId) return;
      setTableDesignerOpen(true);
      setTableDesignerLoading(true);
      setTableDesignerSource(row ?? null);
      setTableDesignerTab('fields');
      setTableDesignerSqlPreview('');
      setTableDesignerSqlType('MySQL');
      try {
        if (!row?.tableId) {
          tableDesignerForm.setFieldsValue(buildTableValues(null));
          setTableDesignerColumns([]);
          setTableDesignerIndexes([]);
          return;
        }
        const result = await invoke('detail', {
          scope: 'tables',
          record: { tableId: row.tableId },
        });
        if (!result.ok) {
          void message.error(result.reason ?? '表详情读取失败。');
          return;
        }
        const detail = isRecord(unwrapPayload(result.data))
          ? (unwrapPayload(result.data) as Record<string, unknown>)
          : {};
        tableDesignerForm.setFieldsValue(
          buildTableValues({
            ...row,
            tableComment: pickString(detail, 'tableComment') || row.tableComment,
            viewSql: pickString(detail, 'viewSql') || row.viewSql,
          }),
        );
        const metadataJson = isRecord(detail.metadataJson) ? detail.metadataJson : undefined;
        setTableDesignerColumns(normalizeColumns(metadataJson?.columns));
        setTableDesignerIndexes(normalizeIndexes(metadataJson?.indexes));
      } finally {
        setTableDesignerLoading(false);
      }
    },
    [activeDatabase?.serviceId, invoke, message, tableDesignerForm],
  );

  const startEditTable = useCallback(
    async (row: AdminDatabaseTableRow) => {
      await openTableDesigner(row);
    },
    [openTableDesigner],
  );

  const startCreateTable = useCallback(async () => {
    await openTableDesigner(null);
  }, [openTableDesigner]);

  const addDesignerColumn = useCallback(() => {
    setTableDesignerColumns((previous) => [
      ...previous,
      {
        key: `column-${previous.length + 1}`,
        index: previous.length + 1,
        columnName: '',
        fieldLabelName: '',
        fieldType: 'S',
        mandatory: false,
        primaryKey: false,
        columnComment: '',
      },
    ]);
  }, []);

  const addDesignerIndex = useCallback(() => {
    setTableDesignerIndexes((previous) => [
      ...previous,
      {
        key: `index-${previous.length + 1}`,
        index: previous.length + 1,
        indexName: '',
        indexFields: '',
        indexType: 'NORMAL',
        indexComment: '',
      },
    ]);
  }, []);

  const updateDesignerColumn = useCallback(
    (key: string, patch: Partial<AdminDatabaseColumnRow>) => {
      setTableDesignerColumns((previous) =>
        previous.map((item) =>
          item.key === key
            ? {
                ...item,
                ...patch,
                mandatory: patch.primaryKey ? true : (patch.mandatory ?? item.mandatory),
              }
            : item,
        ),
      );
    },
    [],
  );

  const removeDesignerColumn = useCallback((key: string) => {
    setTableDesignerColumns((previous) =>
      previous
        .filter((item) => item.key !== key)
        .map((item, index) => ({ ...item, index: index + 1 })),
    );
  }, []);

  const updateDesignerIndex = useCallback((key: string, patch: Partial<AdminDatabaseIndexRow>) => {
    setTableDesignerIndexes((previous) =>
      previous.map((item) => (item.key === key ? { ...item, ...patch } : item)),
    );
  }, []);

  const removeDesignerIndex = useCallback((key: string) => {
    setTableDesignerIndexes((previous) =>
      previous
        .filter((item) => item.key !== key)
        .map((item, index) => ({ ...item, index: index + 1 })),
    );
  }, []);

  const importDesignerColumnsFromSql = useCallback(async () => {
    if (!activeDatabase?.serviceId) return;
    if (!tableSqlValue.trim()) {
      void message.error('请输入 SQL。');
      return;
    }
    setTableSqlImportLoading(true);
    try {
      const result = await invoke('updateTableColumnsFromSql', {
        record: {
          serviceId: activeDatabase.serviceId,
          metadataJson: {
            createSql: tableSqlValue,
            columns: buildColumnPayload(tableDesignerColumns),
          },
        },
      });
      if (!result.ok) {
        void message.error(result.reason ?? 'SQL 导入失败。');
        return;
      }
      const payload = unwrapPayload(result.data);
      const metadataJson =
        isRecord(payload) && isRecord(payload.metadataJson) ? payload.metadataJson : undefined;
      setTableDesignerColumns(normalizeColumns(metadataJson?.columns));
      setTableDesignerIndexes(normalizeIndexes(metadataJson?.indexes));
      setTableSqlImportOpen(false);
      setTableSqlValue('');
      void message.success(result.reason ?? '导入成功');
    } finally {
      setTableSqlImportLoading(false);
    }
  }, [activeDatabase?.serviceId, invoke, message, tableDesignerColumns, tableSqlValue]);

  const loadDesignerSqlPreview = useCallback(
    async (dbtype = tableDesignerSqlType) => {
      if (!tableDesignerSource?.tableId) {
        setTableDesignerSqlPreview('');
        return;
      }
      setTableDesignerSqlLoading(true);
      try {
        const result = await invoke('previewTableSql', {
          record: {
            tableId: tableDesignerSource.tableId,
            dbtype,
          },
        });
        if (!result.ok) {
          void message.error(result.reason ?? 'DDL 预览读取失败。');
          return;
        }
        setTableDesignerSqlPreview(String(unwrapPayload(result.data) ?? ''));
      } finally {
        setTableDesignerSqlLoading(false);
      }
    },
    [invoke, message, tableDesignerSource?.tableId, tableDesignerSqlType],
  );

  const submitTableDesigner = useCallback(async () => {
    if (!activeDatabase?.serviceId) return;
    const values = await tableDesignerForm.validateFields();
    const validColumns = tableDesignerColumns.filter(
      (item) => item.columnName.trim() && item.fieldLabelName.trim(),
    );
    if (!validColumns.length) {
      void message.error('表字段不能为空。');
      return;
    }
    setTableDesignerSubmitting(true);
    try {
      const result = await invoke(tableDesignerSource?.tableId ? 'update' : 'create', {
        scope: 'tables',
        record: {
          ...buildTablePayload(activeDatabase.serviceId, values, tableDesignerSource),
          metadataJson: {
            columns: buildColumnPayload(validColumns),
            indexes: buildIndexPayload(tableDesignerIndexes),
          },
        },
      });
      if (!result.ok) {
        void message.error(result.reason ?? '表保存失败。');
        return;
      }
      void message.success(result.reason ?? '保存成功');
      setTableDesignerOpen(false);
      setTableDesignerSource(null);
      setTableDesignerColumns([]);
      setTableDesignerIndexes([]);
      tableDesignerForm.resetFields();
      await loadTables(activeDatabase, tableFilters, tablePagination, true);
    } finally {
      setTableDesignerSubmitting(false);
    }
  }, [
    activeDatabase,
    invoke,
    loadTables,
    message,
    tableDesignerColumns,
    tableDesignerIndexes,
    tableDesignerForm,
    tableDesignerSource,
    tableFilters,
    tablePagination,
  ]);

  const buildBatchFilter = useCallback(() => {
    if (!activeDatabase?.serviceId) return null;
    return {
      databaseId: activeDatabase.serviceId,
      filterType: selectedTableIds.length ? 'select' : 'database',
      tableIds: selectedTableIds,
    };
  }, [activeDatabase?.serviceId, selectedTableIds]);

  const submitBatchTableAttrs = useCallback(async () => {
    const filter = buildBatchFilter();
    if (!filter) return;
    const values = await batchAttrForm.validateFields();
    if (!values.deleteTagField && !values.checkVersionField) {
      void message.error('请至少输入一项。');
      return;
    }
    setBatchSubmitting(true);
    try {
      const result = await invoke('batchUpdateTableAttrs', {
        record: {
          filter,
          props: values,
        },
      });
      if (!result.ok) {
        void message.error(result.reason ?? '批量修改表属性失败。');
        return;
      }
      void message.success(result.reason ?? '保存成功');
      setBatchAttrOpen(false);
      batchAttrForm.resetFields();
      await loadTables(activeDatabase, tableFilters, tablePagination, true);
    } finally {
      setBatchSubmitting(false);
    }
  }, [
    activeDatabase,
    batchAttrForm,
    buildBatchFilter,
    invoke,
    loadTables,
    message,
    tableFilters,
    tablePagination,
  ]);

  const submitBatchCreateField = useCallback(async () => {
    const filter = buildBatchFilter();
    if (!filter) return;
    const values = await batchFieldCreateForm.validateFields();
    setBatchSubmitting(true);
    try {
      const result = await invoke('batchCreateTableColumn', {
        record: {
          filter,
          props: values,
        },
      });
      if (!result.ok) {
        void message.error(result.reason ?? '批量新增字段失败。');
        return;
      }
      void message.success(result.reason ?? '保存成功');
      setBatchFieldCreateOpen(false);
      batchFieldCreateForm.resetFields();
      await loadTables(activeDatabase, tableFilters, tablePagination, true);
    } finally {
      setBatchSubmitting(false);
    }
  }, [
    activeDatabase,
    batchFieldCreateForm,
    buildBatchFilter,
    invoke,
    loadTables,
    message,
    tableFilters,
    tablePagination,
  ]);

  const submitBatchUpdateField = useCallback(async () => {
    const filter = buildBatchFilter();
    if (!filter) return;
    const values = await batchFieldUpdateForm.validateFields();
    setBatchSubmitting(true);
    try {
      const result = await invoke('batchUpdateTableField', {
        record: {
          filter,
          props: values,
        },
      });
      if (!result.ok) {
        void message.error(result.reason ?? '批量修改字段失败。');
        return;
      }
      void message.success(result.reason ?? '保存成功');
      setBatchFieldUpdateOpen(false);
      batchFieldUpdateForm.resetFields();
      await loadTables(activeDatabase, tableFilters, tablePagination, true);
    } finally {
      setBatchSubmitting(false);
    }
  }, [
    activeDatabase,
    batchFieldUpdateForm,
    buildBatchFilter,
    invoke,
    loadTables,
    message,
    tableFilters,
    tablePagination,
  ]);

  const submitBatchRemoveField = useCallback(async () => {
    const filter = buildBatchFilter();
    if (!filter) return;
    const values = await batchFieldRemoveForm.validateFields();
    setBatchSubmitting(true);
    try {
      const result = await invoke('batchRemoveTableField', {
        record: {
          filter,
          props: values,
        },
      });
      if (!result.ok) {
        void message.error(result.reason ?? '批量删除字段失败。');
        return;
      }
      void message.success(result.reason ?? '删除成功');
      setBatchFieldRemoveOpen(false);
      batchFieldRemoveForm.resetFields();
      await loadTables(activeDatabase, tableFilters, tablePagination, true);
    } finally {
      setBatchSubmitting(false);
    }
  }, [
    activeDatabase,
    batchFieldRemoveForm,
    buildBatchFilter,
    invoke,
    loadTables,
    message,
    tableFilters,
    tablePagination,
  ]);

  const loadTableFieldOptions = useCallback(
    async (tableId: string) => {
      if (!tableId) return [];
      const result = await invoke('listTableFields', { record: { tableId } });
      if (!result.ok) {
        throw new Error(result.reason ?? '字段读取失败。');
      }
      return extractRows(result.data)
        .map((row) => {
          const columnName = pickString(row, 'columnName').trim();
          if (!columnName) return undefined;
          const fieldLabelName = pickString(row, 'fieldLabelName').trim();
          return {
            value: columnName,
            label: fieldLabelName ? `${columnName}（${fieldLabelName}）` : columnName,
          };
        })
        .filter((item): item is { value: string; label: string } => Boolean(item));
    },
    [invoke],
  );

  const openRelationManager = useCallback(
    async (row: AdminDatabaseTableRow) => {
      if (!row.tableId) return;
      setRelationOpen(true);
      setRelationLoading(true);
      setRelationTable(row);
      try {
        const [relationResult, parentFieldOptions] = await Promise.all([
          invoke('listTableRelations', { record: { tableId: row.tableId } }),
          loadTableFieldOptions(row.tableId),
        ]);
        if (!relationResult.ok) {
          setRelationRows([]);
          void message.error(relationResult.reason ?? '关联关系读取失败。');
          return;
        }
        setRelationRows(normalizeRelationRows(relationResult.data));
        setRelationParentFieldOptions(parentFieldOptions);
      } catch (error) {
        setRelationRows([]);
        void message.error(error instanceof Error ? error.message : '关联关系读取失败。');
      } finally {
        setRelationLoading(false);
      }
    },
    [invoke, loadTableFieldOptions, message],
  );

  const openRelationEditor = useCallback(
    async (row?: AdminDatabaseRelationRow | null) => {
      if (!relationTable?.tableId) return;
      setRelationEditorOpen(true);
      setRelationEditorLoading(true);
      setRelationEditorSource(row ?? null);
      relationEditorForm.setFieldsValue({
        relationName: row?.relationName || '',
        childTableId: row?.childTableId || '',
        relationComment: row?.relationComment || '',
      });
      setRelationMapRows(buildRelationMapRows(row?.relationDetail));
      try {
        const childTableId = row?.childTableId || '';
        if (childTableId) {
          setRelationChildFieldOptions(await loadTableFieldOptions(childTableId));
        } else {
          setRelationChildFieldOptions([]);
        }
      } catch (error) {
        setRelationChildFieldOptions([]);
        void message.error(error instanceof Error ? error.message : '子表字段读取失败。');
      } finally {
        setRelationEditorLoading(false);
      }
    },
    [loadTableFieldOptions, message, relationEditorForm, relationTable?.tableId],
  );

  const changeRelationChildTable = useCallback(
    async (tableId: string) => {
      relationEditorForm.setFieldValue('childTableId', tableId);
      setRelationChildFieldOptions([]);
      setRelationMapRows([]);
      if (!tableId) return;
      try {
        setRelationChildFieldOptions(await loadTableFieldOptions(tableId));
      } catch (error) {
        void message.error(error instanceof Error ? error.message : '子表字段读取失败。');
      }
    },
    [loadTableFieldOptions, message, relationEditorForm],
  );

  const addRelationMapRow = useCallback(() => {
    setRelationMapRows((previous) => [
      ...previous,
      {
        key: `relation-map-${previous.length + 1}`,
        index: previous.length + 1,
        parentColumn: '',
        childColumn: '',
      },
    ]);
  }, []);

  const updateRelationMapRow = useCallback(
    (key: string, patch: Partial<AdminDatabaseRelationMapRow>) => {
      setRelationMapRows((previous) =>
        previous.map((item) => (item.key === key ? { ...item, ...patch } : item)),
      );
    },
    [],
  );

  const removeRelationMapRow = useCallback((key: string) => {
    setRelationMapRows((previous) =>
      previous
        .filter((item) => item.key !== key)
        .map((item, index) => ({ ...item, index: index + 1 })),
    );
  }, []);

  const submitRelationEditor = useCallback(async () => {
    if (!relationTable?.tableId) return;
    const values = await relationEditorForm.validateFields();
    if (!relationMapRows.length) {
      void message.error('请至少配置一条字段映射。');
      return;
    }
    const hasInvalidRow = relationMapRows.some((item) => !item.parentColumn || !item.childColumn);
    if (hasInvalidRow) {
      void message.error('字段映射存在未填写项。');
      return;
    }
    const duplicateKeys = new Set<string>();
    const hasDuplicate = relationMapRows.some((item) => {
      const nextKey = `${item.parentColumn}__${item.childColumn}`;
      if (duplicateKeys.has(nextKey)) return true;
      duplicateKeys.add(nextKey);
      return false;
    });
    if (hasDuplicate) {
      void message.error('字段映射存在重复项。');
      return;
    }
    const relationDetail = relationMapRows.reduce<Record<string, string>>((result, item) => {
      result[item.parentColumn] = item.childColumn;
      return result;
    }, {});
    setRelationEditorSubmitting(true);
    try {
      const action = relationEditorSource?.relationId
        ? 'updateTableRelation'
        : 'createTableRelation';
      const childTableLabel =
        relationChildTableOptions.find((item) => item.value === values.childTableId)?.label || '';
      const result = await invoke(action, {
        record: {
          ...(relationEditorSource?.raw ?? {}),
          ...(relationEditorSource?.relationId
            ? { relationId: relationEditorSource.relationId }
            : {}),
          serviceId: relationTable.serviceId,
          parentTableId: relationTable.tableId,
          parentTable: relationTable.tableName,
          relationName: values.relationName,
          childTableId: values.childTableId,
          childTable: childTableLabel,
          relationComment: values.relationComment || '',
          relationDetail,
        },
      });
      if (!result.ok) {
        void message.error(result.reason ?? '保存失败。');
        return;
      }
      void message.success(result.reason ?? '保存成功');
      setRelationEditorOpen(false);
      if (relationTable) {
        await openRelationManager(relationTable);
      }
    } finally {
      setRelationEditorSubmitting(false);
    }
  }, [
    invoke,
    message,
    openRelationManager,
    relationChildTableOptions,
    relationEditorForm,
    relationEditorSource,
    relationMapRows,
    relationTable,
  ]);

  const deleteRelation = useCallback(
    async (row: AdminDatabaseRelationRow) => {
      const result = await invoke('deleteTableRelation', {
        record: { relationId: row.relationId },
      });
      if (!result.ok) {
        void message.error(result.reason ?? '删除失败。');
        return;
      }
      void message.success(result.reason ?? '删除成功');
      if (relationTable) {
        await openRelationManager(relationTable);
      }
    },
    [invoke, message, openRelationManager, relationTable],
  );

  const deleteTable = useCallback(
    async (row: AdminDatabaseTableRow) => {
      if (!activeDatabase) return;
      const result = await invoke('delete', { scope: 'tables', record: row });
      if (!result.ok) {
        void message.error(result.reason ?? '删除失败。');
        return;
      }
      void message.success(result.reason ?? '删除成功');
      await loadTables(activeDatabase, tableFilters, tablePagination, true);
    },
    [activeDatabase, invoke, loadTables, message, tableFilters, tablePagination],
  );

  const publishTable = useCallback(
    async (row: AdminDatabaseTableRow) => {
      if (!activeDatabase) return;
      const result = await invoke('previewTableSql', {
        record: {
          ...row,
          dbtype: activeDatabase.serviceType,
          serviceType: activeDatabase.serviceType,
        },
      });
      if (!result.ok) {
        void message.error(result.reason ?? 'SQL 预览读取失败。');
        return;
      }
      setPublishingTable(row);
      setPublishSql(String(unwrapPayload(result.data) ?? ''));
      setPublishPreviewOpen(true);
    },
    [activeDatabase, invoke, message],
  );

  const confirmPublishTable = useCallback(
    async (row: AdminDatabaseTableRow) => {
      if (!activeDatabase) return;
      const result = await invoke('publishTable', { record: row });
      if (!result.ok) {
        void message.error(result.reason ?? '发布失败。');
        return;
      }
      void message.success(result.reason ?? '发布成功');
      setPublishPreviewOpen(false);
      setPublishingTable(null);
      await loadTables(activeDatabase, tableFilters, tablePagination, true);
    },
    [activeDatabase, invoke, loadTables, message, tableFilters, tablePagination],
  );

  const openRollback = useCallback(async () => {
    if (!activeDatabase?.serviceId) return;
    setRollbackOpen(true);
    setRollbackLoading(true);
    rollbackForm.setFieldsValue({
      tableMode: '1',
      tableType: 'T',
      tableNames: [],
    });
    try {
      const result = await invoke('queryMetaTables', {
        record: {
          serviceId: activeDatabase.serviceId,
          databaseId: activeDatabase.serviceId,
        },
      });
      if (!result.ok) {
        setRollbackTableOptions([]);
        void message.error(result.reason ?? '库表读取失败。');
        return;
      }
      setRollbackTableOptions(normalizeReverseTableOptions(result.data));
    } finally {
      setRollbackLoading(false);
    }
  }, [activeDatabase?.serviceId, invoke, message, rollbackForm]);

  const submitRollback = useCallback(async () => {
    if (!activeDatabase?.serviceId) return;
    const values = await rollbackForm.validateFields();
    const tableNames =
      values.tableMode === '1'
        ? ''
        : Array.isArray(values.tableNames)
          ? values.tableNames.join(',')
          : '';
    setRollbackSubmitting(true);
    try {
      const result = await invoke('reverseSyncDatabase', {
        record: {
          serviceId: activeDatabase.serviceId,
          databaseId: activeDatabase.serviceId,
          tableMode: values.tableMode,
          tableType: values.tableType,
          tableNames,
        },
      });
      if (!result.ok) {
        void message.error(result.reason ?? '同步失败。');
        return;
      }
      void message.success(result.reason ?? '同步成功');
      setRollbackOpen(false);
      await loadTables(activeDatabase, tableFilters, tablePagination, true);
    } finally {
      setRollbackSubmitting(false);
    }
  }, [activeDatabase, invoke, loadTables, message, rollbackForm, tableFilters, tablePagination]);

  const publishDatabase = useCallback(async () => {
    if (!activeDatabase?.serviceId) return;
    const result = await invoke('publishDatabase', {
      record: { serviceId: activeDatabase.serviceId, databaseId: activeDatabase.serviceId },
    });
    if (!result.ok) {
      void message.error(result.reason ?? '发布失败。');
      return;
    }
    void message.success(result.reason ?? '发布成功');
    await loadTables(activeDatabase, tableFilters, tablePagination, true);
  }, [activeDatabase, invoke, loadTables, message, tableFilters, tablePagination]);

  const databaseColumns = useMemo<TableColumnsType<AdminDatabaseRow>>(
    () => [
      {
        title: '名称',
        dataIndex: 'serviceName',
        render: (value) => value || '-',
      },
      {
        title: '类型',
        dataIndex: 'serviceType',
        render: (value) => formatServiceType(String(value || '')),
      },
      {
        title: '时间',
        dataIndex: 'createTime',
        render: (value) => value || '-',
      },
      {
        title: '操作',
        key: 'operation',
        className: 'admin-table__actions-cell',
        render: (_, row) => (
          <span className="admin-table__actions">
            <Tooltip title="导出">
              <Button
                size="small"
                className="admin-icon-button"
                icon={<Download size={14} />}
                onClick={() => void exportDatabase(row)}
              />
            </Tooltip>
            <Tooltip title="删除资源库">
              <Popconfirm
                title={`删除资源库（${row.serviceName || row.serviceId}）？`}
                onConfirm={() => void deleteDatabase(row)}
              >
                <Button
                  size="small"
                  danger
                  className="admin-icon-button admin-icon-button--danger"
                  icon={<Trash2 size={14} />}
                />
              </Popconfirm>
            </Tooltip>
          </span>
        ),
      },
    ],
    [deleteDatabase, exportDatabase],
  );

  const metadataColumns = useMemo<TableColumnsType<AdminDatabaseTableRow>>(
    () => [
      { title: '表名', dataIndex: 'tableName', render: (value) => value || '-' },
      { title: '中文名', dataIndex: 'tableLabelName', render: (value) => value || '-' },
      {
        title: '类型',
        dataIndex: 'tableType',
        render: (value) => formatTableType(String(value || '')),
      },
      {
        title: '状态',
        dataIndex: 'publishStatus',
        render: (value) => {
          const status = formatPublishStatus(String(value || ''));
          return <Tag color={status.color}>{status.text}</Tag>;
        },
      },
      { title: '描述', dataIndex: 'tableComment', render: (value) => value || '-' },
      { title: '修改日期', dataIndex: 'lastUpdateTime', render: (value) => value || '-' },
      { title: '修改人', dataIndex: 'lastUpdator', render: (value) => value || '-' },
      {
        title: '操作',
        key: 'operation',
        fixed: 'right',
        className: 'admin-table__actions-cell',
        render: (_, row) => (
          <span className="admin-table__actions">
            <Tooltip title="修改表">
              <Button
                size="small"
                className="admin-icon-button"
                icon={<Pencil size={14} />}
                onClick={() => void startEditTable(row)}
              />
            </Tooltip>
            <Tooltip title="关联关系">
              <Button
                size="small"
                className="admin-icon-button"
                icon={<Link2 size={14} />}
                disabled={!row.tableId}
                onClick={() => void openRelationManager(row)}
              />
            </Tooltip>
            <Tooltip title="发布表">
              <Button
                size="small"
                className="admin-icon-button"
                icon={<Database size={14} />}
                disabled={!['N', 'W'].includes(String(row.publishStatus || ''))}
                onClick={() => void publishTable(row)}
              />
            </Tooltip>
            <Tooltip title="删除表">
              <Popconfirm
                title={`删除表（${row.tableLabelName || row.tableName}）？`}
                onConfirm={() => void deleteTable(row)}
              >
                <Button
                  size="small"
                  danger
                  className="admin-icon-button admin-icon-button--danger"
                  icon={<Trash2 size={14} />}
                  disabled={row.publishStatus !== 'N'}
                />
              </Popconfirm>
            </Tooltip>
          </span>
        ),
      },
    ],
    [deleteTable, openRelationManager, publishTable, startEditTable],
  );

  const designerColumnColumns = useMemo<TableColumnsType<AdminDatabaseColumnRow>>(
    () => [
      {
        title: '#',
        dataIndex: 'index',
        render: (_, __, index) => index + 1,
      },
      {
        title: '中文名',
        dataIndex: 'fieldLabelName',
        render: (value, row) => (
          <Input
            size="small"
            value={value}
            onChange={(event) =>
              updateDesignerColumn(row.key, { fieldLabelName: event.target.value })
            }
          />
        ),
      },
      {
        title: '字段名',
        dataIndex: 'columnName',
        render: (value, row) => (
          <Input
            size="small"
            value={value}
            onChange={(event) => updateDesignerColumn(row.key, { columnName: event.target.value })}
          />
        ),
      },
      {
        title: '类型',
        dataIndex: 'fieldType',
        render: (value, row) => (
          <AdminDictsBlock
            pluginContext={pluginContext}
            catalogCode="fieldType"
            size="small"
            value={value}
            onChange={(nextValue) => updateDesignerColumn(row.key, { fieldType: nextValue })}
          />
        ),
      },
      {
        title: '长度',
        dataIndex: 'maxLength',
        render: (value, row) => (
          <InputNumber
            size="small"
            min={0}
            value={value}
            style={{ width: '100%' }}
            onChange={(nextValue) =>
              updateDesignerColumn(row.key, { maxLength: Number(nextValue ?? 0) || undefined })
            }
          />
        ),
      },
      {
        title: '小数位',
        dataIndex: 'scale',
        render: (value, row) => (
          <InputNumber
            size="small"
            min={0}
            value={value}
            style={{ width: '100%' }}
            onChange={(nextValue) =>
              updateDesignerColumn(row.key, { scale: Number(nextValue ?? 0) || undefined })
            }
          />
        ),
      },
      {
        title: '必填',
        dataIndex: 'mandatory',
        align: 'center',
        render: (value, row) => (
          <Switch
            size="small"
            checked={Boolean(value)}
            disabled={Boolean(row.primaryKey)}
            onChange={(checked) => updateDesignerColumn(row.key, { mandatory: checked })}
          />
        ),
      },
      {
        title: '主键',
        dataIndex: 'primaryKey',
        align: 'center',
        render: (value, row) => (
          <Switch
            size="small"
            checked={Boolean(value)}
            onChange={(checked) =>
              updateDesignerColumn(row.key, {
                primaryKey: checked,
                mandatory: checked ? true : row.mandatory,
              })
            }
          />
        ),
      },
      {
        title: '描述',
        dataIndex: 'columnComment',
        render: (value, row) => (
          <Input
            size="small"
            value={value}
            onChange={(event) =>
              updateDesignerColumn(row.key, { columnComment: event.target.value })
            }
          />
        ),
      },
      {
        title: '操作',
        key: 'operation',
        className: 'admin-table__actions-cell',
        render: (_, row) => (
          <Tooltip title="删除字段">
            <Button
              size="small"
              danger
              className="admin-icon-button admin-icon-button--danger"
              icon={<Trash2 size={14} />}
              onClick={() => removeDesignerColumn(row.key)}
            />
          </Tooltip>
        ),
      },
    ],
    [pluginContext, removeDesignerColumn, updateDesignerColumn],
  );

  const relationColumns = useMemo<TableColumnsType<AdminDatabaseRelationRow>>(
    () => [
      { title: '名称', dataIndex: 'relationName', render: (value) => value || '-' },
      {
        title: '父表',
        dataIndex: 'parentTable',
        render: (value, row) => value || row.parentTableId || '-',
      },
      {
        title: '子表',
        dataIndex: 'childTable',
        render: (value, row) => value || row.childTableId || '-',
      },
      {
        title: '映射',
        dataIndex: 'relationDetail',
        render: (value) =>
          isRecord(value)
            ? Object.entries(value)
                .map(([key, nextValue]) => `${key} -> ${String(nextValue)}`)
                .join('；')
            : '-',
      },
      { title: '描述', dataIndex: 'relationComment', render: (value) => value || '-' },
      {
        title: '操作',
        key: 'operation',
        className: 'admin-table__actions-cell',
        render: (_, row) => (
          <span className="admin-table__actions">
            <Tooltip title="修改关系">
              <Button
                size="small"
                className="admin-icon-button"
                icon={<Pencil size={14} />}
                onClick={() => void openRelationEditor(row)}
              />
            </Tooltip>
            <Tooltip title="删除关系">
              <Popconfirm
                title={`删除关系（${row.relationName || row.relationId}）？`}
                onConfirm={() => void deleteRelation(row)}
              >
                <Button
                  size="small"
                  danger
                  className="admin-icon-button admin-icon-button--danger"
                  icon={<Trash2 size={14} />}
                />
              </Popconfirm>
            </Tooltip>
          </span>
        ),
      },
    ],
    [deleteRelation, openRelationEditor],
  );

  const relationMapColumns = useMemo<TableColumnsType<AdminDatabaseRelationMapRow>>(
    () => [
      {
        title: '父表字段',
        dataIndex: 'parentColumn',
        render: (value, row) => (
          <Select
            size="small"
            value={value || undefined}
            options={relationParentFieldOptions}
            popupMatchSelectWidth={false}
            onChange={(nextValue) =>
              updateRelationMapRow(row.key, { parentColumn: String(nextValue ?? '') })
            }
          />
        ),
      },
      {
        title: '子表字段',
        dataIndex: 'childColumn',
        render: (value, row) => (
          <Select
            size="small"
            value={value || undefined}
            options={relationChildFieldOptions}
            popupMatchSelectWidth={false}
            onChange={(nextValue) =>
              updateRelationMapRow(row.key, { childColumn: String(nextValue ?? '') })
            }
          />
        ),
      },
      {
        title: '操作',
        key: 'operation',
        className: 'admin-table__actions-cell',
        render: (_, row) => (
          <Tooltip title="删除映射">
            <Button
              size="small"
              danger
              className="admin-icon-button admin-icon-button--danger"
              icon={<Trash2 size={14} />}
              onClick={() => removeRelationMapRow(row.key)}
            />
          </Tooltip>
        ),
      },
    ],
    [
      relationChildFieldOptions,
      relationParentFieldOptions,
      removeRelationMapRow,
      updateRelationMapRow,
    ],
  );

  const designerIndexColumns = useMemo<TableColumnsType<AdminDatabaseIndexRow>>(
    () => [
      { title: '#', dataIndex: 'index', render: (_, __, index) => index + 1 },
      {
        title: '索引名',
        dataIndex: 'indexName',
        render: (value, row) => (
          <Input
            size="small"
            value={value}
            onChange={(event) => updateDesignerIndex(row.key, { indexName: event.target.value })}
          />
        ),
      },
      {
        title: '索引字段',
        dataIndex: 'indexFields',
        render: (value, row) => (
          <Select
            size="small"
            value={value || undefined}
            options={tableDesignerColumns
              .filter((item) => item.columnName)
              .map((item) => ({
                value: item.columnName,
                label: item.fieldLabelName
                  ? `${item.columnName}（${item.fieldLabelName}）`
                  : item.columnName,
              }))}
            popupMatchSelectWidth={false}
            onChange={(nextValue) =>
              updateDesignerIndex(row.key, { indexFields: String(nextValue ?? '') })
            }
          />
        ),
      },
      {
        title: '类型',
        dataIndex: 'indexType',
        render: (value, row) => (
          <AdminDictsBlock
            pluginContext={pluginContext}
            catalogCode="INDEX_TYPE"
            size="small"
            value={value}
            onChange={(nextValue) => updateDesignerIndex(row.key, { indexType: nextValue })}
          />
        ),
      },
      {
        title: '描述',
        dataIndex: 'indexComment',
        render: (value, row) => (
          <Input
            size="small"
            value={value}
            onChange={(event) => updateDesignerIndex(row.key, { indexComment: event.target.value })}
          />
        ),
      },
      {
        title: '操作',
        key: 'operation',
        className: 'admin-table__actions-cell',
        render: (_, row) => (
          <Tooltip title="删除索引">
            <Button
              size="small"
              danger
              className="admin-icon-button admin-icon-button--danger"
              icon={<Trash2 size={14} />}
              onClick={() => removeDesignerIndex(row.key)}
            />
          </Tooltip>
        ),
      },
    ],
    [pluginContext, removeDesignerIndex, tableDesignerColumns, updateDesignerIndex],
  );

  useEffect(() => {
    const viewKey = `${pageModule.hostNamespace}:${pageModule.viewId}`;
    if (initializedListViewKeyRef.current === viewKey) return;
    initializedListViewKeyRef.current = viewKey;
    void loadList(filters, pagination);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pageModule.hostNamespace, pageModule.viewId]);

  useEffect(() => {
    if (!rows.length) {
      if (!editingKey) {
        setActiveDatabase(null);
      }
      return;
    }
    if (editingKey) {
      return;
    }
    if (!selectedDatabase || !rows.some((row) => row.key === selectedDatabase.key)) {
      const firstDatabase = rows[0];
      if (firstDatabase) {
        void openDatabase(firstDatabase);
      }
    }
  }, [editingKey, openDatabase, rows, selectedDatabase]);

  useEffect(() => {
    if (!selectedDatabase || editingKey) {
      return;
    }
    databaseForm.setFieldsValue({ [selectedDatabase.key]: buildDatabaseValues(selectedDatabase) });
  }, [databaseForm, editingKey, selectedDatabase]);

  return (
    <section className="admin-page admin-management-page admin-database-page">
      <ResizableSplitPane defaultLeftWidth={520}>
        <div className="admin-catalog-list">
          <div className="admin-section-title">
            <span>数据与服务</span>
            <div className="admin-menu-tools">
              <Tooltip title="新增资源库">
                <Button
                  size="small"
                  className="admin-icon-button"
                  icon={<Plus size={14} />}
                  disabled={Boolean(editingKey)}
                  onClick={startCreateDatabase}
                />
              </Tooltip>
            </div>
          </div>
          <div className="admin-params-list admin-database-page__filters">
            <Input
              allowClear
              size="small"
              placeholder="按名称搜索"
              value={filtersDraft.serviceName}
              onChange={(event) =>
                setFiltersDraft((previous) => ({ ...previous, serviceName: event.target.value }))
              }
              onPressEnter={applyFilters}
            />
            <Select
              allowClear
              size="small"
              placeholder="类型"
              options={SERVICE_TYPE_FILTER_OPTIONS}
              value={filtersDraft.serviceType || undefined}
              popupMatchSelectWidth={false}
              onChange={(value) =>
                setFiltersDraft((previous) => ({ ...previous, serviceType: String(value ?? '') }))
              }
            />
            <div className="admin-params__actions">
              <Tooltip title="搜索">
                <Button
                  size="small"
                  type="primary"
                  className="admin-icon-button"
                  icon={<Search size={14} />}
                  onClick={applyFilters}
                />
              </Tooltip>
              <Tooltip title="重置">
                <Button
                  size="small"
                  className="admin-icon-button"
                  icon={<RotateCcw size={14} />}
                  onClick={resetFilters}
                />
              </Tooltip>
            </div>
          </div>

          <AdminPaginatedBlock
            paginationState={pagination}
            total={total}
            onPageChange={(nextPagination) => {
              setPagination(nextPagination);
              void loadList(filters, nextPagination, true);
            }}
          >
            {(paginationConfig) => (
              <Table<AdminDatabaseRow>
                className="admin-table--compact admin-database-page__table"
                size="small"
                rowKey="key"
                rowClassName={(row) =>
                  !isCreatingDatabase && row.key === selectedDatabase?.key
                    ? 'admin-database-page__table-row--active'
                    : ''
                }
                onRow={(row) => ({
                  onClick: () => {
                    void openDatabase(row);
                  },
                })}
                {...(selectionMode
                  ? {
                      rowSelection: {
                        type: 'checkbox',
                        selectedRowKeys: selectedServiceIds,
                        getCheckboxProps: (row) => ({
                          disabled: disabledServiceIdSet.has(row.serviceId),
                        }),
                        onChange: (_, selectedRows) => {
                          onSelectionChange?.(selectedRows);
                        },
                      },
                    }
                  : {})}
                columns={databaseColumns}
                dataSource={rows}
                loading={loading}
                pagination={paginationConfig}
                scroll={{ y: 'calc(100vh - 220px)' }}
                locale={{ emptyText: loading ? '正在加载...' : '暂无数据与服务。' }}
              />
            )}
          </AdminPaginatedBlock>
        </div>

        <section className="admin-detail-panel admin-database-page__right">
          <div className="admin-database-page__summary-bar">
            {currentDatabase ? (
              <div className="admin-database-page__summary-line">
                <span className="admin-database-page__summary-title">
                  {currentDatabase.serviceName ||
                    (isCreatingDatabase
                      ? '新建资源库'
                      : currentDatabase.serviceId || '未命名资源库')}
                </span>
                <span className="admin-database-page__summary-type">
                  {formatServiceType(currentDatabase.serviceType)}
                </span>
              </div>
            ) : (
              <span className="admin-database-page__summary-empty">请选择左侧资源库。</span>
            )}
            <div className="admin-database-page__summary-tools">
              {editingKey ? (
                <>
                  <Tooltip title="保存">
                    <Button
                      size="small"
                      className="admin-icon-button"
                      icon={<Check size={14} />}
                      onClick={() => void saveDatabase(currentDatabase ?? createEmptyDatabaseRow())}
                    />
                  </Tooltip>
                  <Tooltip title="取消">
                    <Button
                      size="small"
                      className="admin-icon-button admin-icon-button--danger"
                      icon={<X size={14} />}
                      onClick={cancelDatabaseEdit}
                    />
                  </Tooltip>
                </>
              ) : (
                <>
                  <Tooltip title="编辑">
                    <Button
                      size="small"
                      className="admin-icon-button"
                      icon={<Pencil size={14} />}
                      disabled={!selectedDatabase}
                      onClick={() => selectedDatabase && void startEditDatabase(selectedDatabase)}
                    />
                  </Tooltip>
                  <Tooltip title="连接测试">
                    <Button
                      size="small"
                      className="admin-icon-button"
                      icon={<CheckCircle2 size={14} />}
                      disabled={!selectedDatabase}
                      onClick={() => selectedDatabase && void testDatabase(selectedDatabase)}
                    />
                  </Tooltip>
                </>
              )}
            </div>
          </div>

          {selectedDatabase || isCreatingDatabase ? (
            <Form
              form={databaseForm}
              layout="vertical"
              className={`admin-database-page__form${editingKey ? '' : ' admin-database-page__form--readonly'}`}
            >
              <div className="admin-database-page__form-grid">
                <Form.Item
                  name={[currentDatabaseKey, 'serviceName']}
                  label="名称"
                  rules={[{ required: true, message: '请输入名称' }]}
                >
                  <Input
                    size="small"
                    className={`admin-database-page__control${editingKey ? '' : ' admin-database-page__control--readonly'}`}
                    readOnly={!editingKey}
                  />
                </Form.Item>
                {editingKey ? (
                  <Form.Item
                    name={[currentDatabaseKey, 'serviceType']}
                    label="类型"
                    rules={[{ required: true, message: '请选择类型' }]}
                  >
                    <Select
                      size="small"
                      options={SERVICE_TYPE_OPTIONS}
                      popupMatchSelectWidth={false}
                      className="admin-database-page__control"
                    />
                  </Form.Item>
                ) : (
                  <Form.Item label="类型">
                    <Input
                      size="small"
                      className="admin-database-page__control admin-database-page__control--readonly"
                      value={formatServiceType(currentDatabase?.serviceType)}
                      readOnly
                    />
                  </Form.Item>
                )}
                <Form.Item
                  name={[currentDatabaseKey, 'serviceUrl']}
                  label="URL"
                  rules={[{ required: true, message: '请输入 URL' }]}
                  className="admin-database-page__form-item--wide"
                >
                  <Input
                    size="small"
                    className={`admin-database-page__control${editingKey ? '' : ' admin-database-page__control--readonly'}`}
                    readOnly={!editingKey}
                    suffix={
                      editingKey && currentDatabaseType === 'D' ? (
                        <Tooltip title="配置 URL">
                          <Button
                            size="small"
                            className="admin-icon-button"
                            icon={<HardDrive size={14} />}
                            onClick={() =>
                              openUrlBuilder(currentDatabase ?? createEmptyDatabaseRow())
                            }
                          />
                        </Tooltip>
                      ) : editingKey && currentDatabaseType === 'H' ? (
                        <Tooltip title="设置为soap服务">
                          <Button
                            size="small"
                            className="admin-icon-button"
                            icon={<RefreshCw size={14} />}
                            onClick={openSoapConfig}
                          />
                        </Tooltip>
                      ) : null
                    }
                  />
                </Form.Item>
                <Form.Item name={[currentDatabaseKey, 'username']} label="用户">
                  <Input
                    size="small"
                    className={`admin-database-page__control${editingKey ? '' : ' admin-database-page__control--readonly'}`}
                    readOnly={!editingKey}
                  />
                </Form.Item>
                <Form.Item name={[currentDatabaseKey, 'password']} label="密码">
                  <Input.Password
                    size="small"
                    className={`admin-database-page__control${editingKey ? '' : ' admin-database-page__control--readonly'}`}
                    readOnly={!editingKey}
                  />
                </Form.Item>
                <Form.Item name={[currentDatabaseKey, 'driverClassName']} label="驱动">
                  <Input
                    size="small"
                    className={`admin-database-page__control${editingKey ? '' : ' admin-database-page__control--readonly'}`}
                    readOnly={!editingKey}
                  />
                </Form.Item>
                <Form.Item name={[currentDatabaseKey, 'schema']} label="Schema">
                  <Input
                    size="small"
                    className={`admin-database-page__control${editingKey ? '' : ' admin-database-page__control--readonly'}`}
                    readOnly={!editingKey}
                  />
                </Form.Item>
                <Form.Item name={[currentDatabaseKey, 'soapNameSpace']} label="SOAP">
                  <Input
                    size="small"
                    className={`admin-database-page__control${editingKey ? '' : ' admin-database-page__control--readonly'}`}
                    readOnly={!editingKey}
                  />
                </Form.Item>
                <Form.Item
                  name={[currentDatabaseKey, 'serviceDesc']}
                  label="描述"
                  className="admin-database-page__form-item--wide"
                >
                  <Input.TextArea
                    rows={2}
                    className={`admin-database-page__control admin-database-page__control--textarea${editingKey ? '' : ' admin-database-page__control--readonly'}`}
                    readOnly={!editingKey}
                  />
                </Form.Item>
              </div>
            </Form>
          ) : (
            <Empty description="暂无资源库" />
          )}

          <div className="admin-database-page__content">
            <div className="admin-section-title admin-database-page__metadata-title">
              <span>表清单</span>
              <div className="admin-menu-tools">
                <Tooltip title="新建表">
                  <Button
                    size="small"
                    className="admin-icon-button"
                    icon={<Plus size={14} />}
                    disabled={!metadataDatabase}
                    onClick={startCreateTable}
                  />
                </Tooltip>
                <Tooltip title="批量修改表属性">
                  <Button
                    size="small"
                    className="admin-icon-button"
                    icon={<HardDrive size={14} />}
                    disabled={!metadataDatabase}
                    onClick={() => setBatchAttrOpen(true)}
                  />
                </Tooltip>
                <Tooltip title="批量新增字段">
                  <Button
                    size="small"
                    className="admin-icon-button"
                    icon={<Plus size={14} />}
                    disabled={!metadataDatabase}
                    onClick={() => setBatchFieldCreateOpen(true)}
                  />
                </Tooltip>
                <Tooltip title="批量修改字段">
                  <Button
                    size="small"
                    className="admin-icon-button"
                    icon={<Pencil size={14} />}
                    disabled={!metadataDatabase}
                    onClick={() => setBatchFieldUpdateOpen(true)}
                  />
                </Tooltip>
                <Tooltip title="批量删除字段">
                  <Button
                    size="small"
                    danger
                    className="admin-icon-button admin-icon-button--danger"
                    icon={<Trash2 size={14} />}
                    disabled={!metadataDatabase}
                    onClick={() => setBatchFieldRemoveOpen(true)}
                  />
                </Tooltip>
                <Tooltip title="反向工程">
                  <Button
                    size="small"
                    className="admin-icon-button"
                    icon={<RefreshCw size={14} />}
                    disabled={!metadataDatabase}
                    onClick={() => void openRollback()}
                  />
                </Tooltip>
                <Tooltip title="批量发布全部表">
                  <Popconfirm title="批量发布全部表？" onConfirm={() => void publishDatabase()}>
                    <Button
                      size="small"
                      className="admin-icon-button"
                      icon={<Database size={14} />}
                      disabled={!metadataDatabase}
                    />
                  </Popconfirm>
                </Tooltip>
              </div>
            </div>
            <div className="admin-params-list">
              <Input
                allowClear
                size="small"
                placeholder="按表名或中文名搜索"
                value={tableFiltersDraft.likeTableNameOrLabel}
                onChange={(event) =>
                  setTableFiltersDraft((previous) => ({
                    ...previous,
                    likeTableNameOrLabel: event.target.value,
                  }))
                }
                onPressEnter={applyTableFilters}
              />
              <Select
                allowClear
                size="small"
                placeholder="类型"
                options={TABLE_TYPE_OPTIONS}
                value={tableFiltersDraft.tableType || undefined}
                onChange={(value) =>
                  setTableFiltersDraft((previous) => ({ ...previous, tableType: value ?? '' }))
                }
              />
              <Select
                allowClear
                size="small"
                placeholder="状态"
                options={TABLE_STATUS_OPTIONS}
                value={tableFiltersDraft.publishStatus || undefined}
                onChange={(value) =>
                  setTableFiltersDraft((previous) => ({ ...previous, publishStatus: value ?? '' }))
                }
              />
              <div className="admin-params__actions">
                <Tooltip title="搜索">
                  <Button
                    size="small"
                    type="primary"
                    className="admin-icon-button"
                    icon={<Search size={14} />}
                    onClick={applyTableFilters}
                  />
                </Tooltip>
                <Tooltip title="重置">
                  <Button
                    size="small"
                    className="admin-icon-button"
                    icon={<RotateCcw size={14} />}
                    onClick={resetTableFilters}
                  />
                </Tooltip>
              </div>
            </div>
            <AdminPaginatedBlock
              paginationState={tablePagination}
              total={tableTotal}
              onPageChange={(nextPagination) => {
                setTablePagination(nextPagination);
                void loadTables(metadataDatabase ?? undefined, tableFilters, nextPagination, true);
              }}
            >
              {(paginationConfig) =>
                metadataDatabase ? (
                  <>
                    <div className="admin-database-page__selection-hint">
                      {selectedTableRows.length
                        ? `已选 ${selectedTableRows.length} 张表`
                        : '未勾选时批量操作默认作用于当前资源库全部表'}
                    </div>
                    <Table<AdminDatabaseTableRow>
                      className="admin-table--compact"
                      size="small"
                      rowKey="key"
                      rowSelection={{
                        selectedRowKeys: selectedTableRows.map((item) => item.key),
                        onChange: (_keys, nextRows) => setSelectedTableRows(nextRows),
                      }}
                      columns={metadataColumns}
                      dataSource={tableRows}
                      loading={tableLoading}
                      pagination={paginationConfig}
                      scroll={{ y: 'calc(100vh - 360px)' }}
                      locale={{ emptyText: tableLoading ? '正在加载...' : '暂无元数据表。' }}
                    />
                  </>
                ) : (
                  <Empty description="请先选择资源库" />
                )
              }
            </AdminPaginatedBlock>
          </div>
        </section>
      </ResizableSplitPane>

      <Modal
        title={`${tableDesignerSource?.tableId ? '修改' : '新建'}表`}
        open={tableDesignerOpen}
        centered
        width="calc(100vw - 120px)"
        okText="保存"
        cancelText="取消"
        confirmLoading={tableDesignerSubmitting}
        className="admin-database-page__designer-modal"
        onOk={() => void submitTableDesigner()}
        onCancel={() => {
          setTableDesignerOpen(false);
          setTableDesignerSource(null);
          setTableDesignerColumns([]);
          setTableDesignerIndexes([]);
          tableDesignerForm.resetFields();
          setTableSqlImportOpen(false);
          setTableSqlValue('');
        }}
      >
        <div className="admin-database-page__designer">
          <Form
            form={tableDesignerForm}
            layout="vertical"
            className="admin-database-page__designer-form"
          >
            <div className="admin-database-page__designer-grid">
              <Form.Item
                name="tableName"
                label="表名"
                rules={[{ required: true, message: '请输入表名' }]}
              >
                <Input size="small" disabled={Boolean(tableDesignerSource?.tableId)} />
              </Form.Item>
              <Form.Item
                name="tableLabelName"
                label="中文名"
                rules={[{ required: true, message: '请输入中文名' }]}
              >
                <Input size="small" />
              </Form.Item>
              <Form.Item
                name="tableType"
                label="类型"
                rules={[{ required: true, message: '请选择类型' }]}
              >
                <Select size="small" options={TABLE_TYPE_OPTIONS} />
              </Form.Item>
              <Form.Item name="tableComment" label="描述">
                <Input size="small" />
              </Form.Item>
              <Form.Item name="deleteTagField" label="逻辑删除标识">
                <Input size="small" />
              </Form.Item>
              <Form.Item name="checkVersionField" label="更新版本标识">
                <Input size="small" />
              </Form.Item>
            </div>
            <div className="admin-database-page__batch-switches">
              <Form.Item name="fulltextSearch" label="全文检索" valuePropName="checked">
                <Switch size="small" />
              </Form.Item>
              <Form.Item name="writeOptLog" label="操作日志" valuePropName="checked">
                <Switch size="small" />
              </Form.Item>
            </div>
            <Form.Item noStyle shouldUpdate>
              {() =>
                tableDesignerForm.getFieldValue('tableType') === 'V' ? (
                  <Form.Item name="viewSql" label="视图 SQL">
                    <Input.TextArea rows={4} />
                  </Form.Item>
                ) : null
              }
            </Form.Item>
          </Form>
          <Tabs
            activeKey={tableDesignerTab}
            onChange={(key) => {
              setTableDesignerTab(key);
              if (key === 'ddl') {
                void loadDesignerSqlPreview();
              }
            }}
            items={[
              {
                key: 'fields',
                label: '字段明细',
                children: (
                  <>
                    <div className="admin-section-title">
                      <span>表字段</span>
                      <div className="admin-menu-tools">
                        <Tooltip title="新增字段">
                          <Button
                            size="small"
                            className="admin-icon-button"
                            icon={<Plus size={14} />}
                            onClick={addDesignerColumn}
                          />
                        </Tooltip>
                        <Tooltip title="从 SQL 导入字段">
                          <Button
                            size="small"
                            className="admin-icon-button"
                            icon={<RefreshCw size={14} />}
                            onClick={() => setTableSqlImportOpen(true)}
                          />
                        </Tooltip>
                      </div>
                    </div>
                    <Table<AdminDatabaseColumnRow>
                      className="admin-table--compact"
                      size="small"
                      rowKey="key"
                      columns={designerColumnColumns}
                      dataSource={tableDesignerColumns}
                      loading={tableDesignerLoading}
                      pagination={false}
                      scroll={{ y: 'calc(100vh - 480px)' }}
                      locale={{ emptyText: tableDesignerLoading ? '正在加载...' : '暂无字段。' }}
                    />
                  </>
                ),
              },
              {
                key: 'indexes',
                label: '索引',
                children: (
                  <>
                    <div className="admin-section-title">
                      <span>索引列表</span>
                      <div className="admin-menu-tools">
                        <Tooltip title="新增索引">
                          <Button
                            size="small"
                            className="admin-icon-button"
                            icon={<Plus size={14} />}
                            onClick={addDesignerIndex}
                          />
                        </Tooltip>
                      </div>
                    </div>
                    <Table<AdminDatabaseIndexRow>
                      className="admin-table--compact"
                      size="small"
                      rowKey="key"
                      columns={designerIndexColumns}
                      dataSource={tableDesignerIndexes}
                      pagination={false}
                      scroll={{ y: 'calc(100vh - 480px)' }}
                      locale={{ emptyText: '暂无索引。' }}
                    />
                  </>
                ),
              },
              {
                key: 'ddl',
                label: 'DDL',
                disabled: !tableDesignerSource?.tableId,
                children: (
                  <>
                    <div className="admin-section-title">
                      <span>DDL 预览</span>
                      <div className="admin-menu-tools">
                        <AdminDictsBlock
                          pluginContext={pluginContext}
                          catalogCode="databaseType"
                          size="small"
                          value={tableDesignerSqlType}
                          onChange={(value) => {
                            setTableDesignerSqlType(value);
                            void loadDesignerSqlPreview(value);
                          }}
                          style={{ width: 160 }}
                        />
                      </div>
                    </div>
                    <Input.TextArea
                      value={tableDesignerSqlPreview}
                      rows={18}
                      readOnly
                      placeholder={tableDesignerSqlLoading ? '正在加载...' : '暂无 DDL 预览'}
                    />
                  </>
                ),
              },
            ]}
          />
        </div>
      </Modal>

      <Modal
        title="从 SQL 导入字段"
        open={tableSqlImportOpen}
        centered
        width={860}
        okText="导入"
        cancelText="取消"
        confirmLoading={tableSqlImportLoading}
        onOk={() => void importDesignerColumnsFromSql()}
        onCancel={() => {
          setTableSqlImportOpen(false);
          setTableSqlValue('');
        }}
      >
        <Input.TextArea
          value={tableSqlValue}
          rows={14}
          placeholder="请输入建表 SQL"
          onChange={(event) => setTableSqlValue(event.target.value)}
        />
      </Modal>

      <Modal
        title="批量修改表属性"
        open={batchAttrOpen}
        centered
        width={520}
        okText="保存"
        cancelText="取消"
        confirmLoading={batchSubmitting}
        onOk={() => void submitBatchTableAttrs()}
        onCancel={() => {
          setBatchAttrOpen(false);
          batchAttrForm.resetFields();
        }}
      >
        <div className="admin-database-page__batch-target">
          {selectedTableRows.length
            ? `已选表：${selectedTableRows.map((item) => item.tableName || item.tableLabelName).join('、')}`
            : '目标范围：当前资源库全部表'}
        </div>
        <Form form={batchAttrForm} layout="vertical">
          <Form.Item name="deleteTagField" label="逻辑删除标识">
            <Input size="small" />
          </Form.Item>
          <Form.Item name="checkVersionField" label="更新版本标识">
            <Input size="small" />
          </Form.Item>
        </Form>
      </Modal>

      <Modal
        title="批量新增表字段"
        open={batchFieldCreateOpen}
        centered
        width={620}
        okText="保存"
        cancelText="取消"
        confirmLoading={batchSubmitting}
        onOk={() => void submitBatchCreateField()}
        onCancel={() => {
          setBatchFieldCreateOpen(false);
          batchFieldCreateForm.resetFields();
        }}
      >
        <div className="admin-database-page__batch-target">
          {selectedTableRows.length
            ? `已选表：${selectedTableRows.map((item) => item.tableName || item.tableLabelName).join('、')}`
            : '目标范围：当前资源库全部表'}
        </div>
        <Form
          form={batchFieldCreateForm}
          layout="vertical"
          initialValues={{ fieldType: 'S', mandatory: false, primaryKey: false }}
        >
          <div className="admin-database-page__designer-grid">
            <Form.Item
              name="fieldLabelName"
              label="名称"
              rules={[{ required: true, message: '请输入名称' }]}
            >
              <Input size="small" />
            </Form.Item>
            <Form.Item
              name="columnName"
              label="代码"
              rules={[{ required: true, message: '请输入代码' }]}
            >
              <Input size="small" />
            </Form.Item>
            <Form.Item
              name="fieldType"
              label="类型"
              rules={[{ required: true, message: '请选择类型' }]}
            >
              <AdminDictsBlock pluginContext={pluginContext} catalogCode="fieldType" size="small" />
            </Form.Item>
            <Form.Item name="columnLength" label="长度">
              <InputNumber size="small" min={1} style={{ width: '100%' }} />
            </Form.Item>
            <Form.Item name="scale" label="精度">
              <InputNumber size="small" min={1} style={{ width: '100%' }} />
            </Form.Item>
            <Form.Item name="columnOrder" label="排序">
              <InputNumber size="small" min={1} style={{ width: '100%' }} />
            </Form.Item>
          </div>
          <div className="admin-database-page__batch-switches">
            <Form.Item name="mandatory" label="必填" valuePropName="checked">
              <Switch size="small" />
            </Form.Item>
            <Form.Item name="primaryKey" label="主键" valuePropName="checked">
              <Switch size="small" />
            </Form.Item>
          </div>
          <Form.Item name="columnComment" label="描述">
            <Input.TextArea rows={3} />
          </Form.Item>
        </Form>
      </Modal>

      <Modal
        title="批量修改表字段"
        open={batchFieldUpdateOpen}
        centered
        width={720}
        okText="保存"
        cancelText="取消"
        confirmLoading={batchSubmitting}
        onOk={() => void submitBatchUpdateField()}
        onCancel={() => {
          setBatchFieldUpdateOpen(false);
          batchFieldUpdateForm.resetFields();
        }}
      >
        <div className="admin-database-page__batch-target">
          {selectedTableRows.length
            ? `已选表：${selectedTableRows.map((item) => item.tableName || item.tableLabelName).join('、')}`
            : '目标范围：当前资源库全部表'}
        </div>
        <Form form={batchFieldUpdateForm} layout="vertical">
          <Form.Item
            name="columnName"
            label="代码"
            rules={[{ required: true, message: '请输入代码' }]}
          >
            <Input size="small" />
          </Form.Item>
          <div className="admin-database-page__designer-grid">
            <Form.Item name="autoCreateRule" label="生成规则">
              <AdminDictsBlock
                pluginContext={pluginContext}
                catalogCode="AUTO_RULE_TYPE"
                size="small"
              />
            </Form.Item>
            <Form.Item name="autoCreateParam" label="生成参数">
              {batchAutoCreateRule === 'F' ? (
                <ExpressionDialog
                  value={String(batchFieldUpdateForm.getFieldValue('autoCreateParam') ?? '')}
                  trigger={({ value, openDialog }) => (
                    <Input.TextArea value={value} rows={3} readOnly onClick={openDialog} />
                  )}
                  onConfirm={(formula) =>
                    batchFieldUpdateForm.setFieldValue('autoCreateParam', formula)
                  }
                />
              ) : (
                <Input size="small" />
              )}
            </Form.Item>
            <Form.Item name="sensitiveType" label="脱敏操作">
              <AdminDictsBlock
                pluginContext={pluginContext}
                catalogCode="SENSITIVE_TYPE"
                size="small"
              />
            </Form.Item>
            <Form.Item name="checkRuleId" label="校验规则">
              <Input size="small" />
            </Form.Item>
            <Form.Item name="referenceType" label="引用类型">
              <AdminDictsBlock
                pluginContext={pluginContext}
                catalogCode="QUOTE_TYPE"
                size="small"
              />
            </Form.Item>
            <Form.Item name="referenceData" label="引用数据">
              <Input size="small" />
            </Form.Item>
          </div>
          <div className="admin-database-page__batch-switches">
            <Form.Item name="lazyFetch" label="延迟加载" valuePropName="checked">
              <Switch size="small" />
            </Form.Item>
            <Form.Item name="mandatory" label="必填" valuePropName="checked">
              <Switch size="small" />
            </Form.Item>
          </div>
          <Form.Item name="columnComment" label="描述">
            <Input.TextArea rows={3} />
          </Form.Item>
        </Form>
      </Modal>

      <Modal
        title="批量删除表字段"
        open={batchFieldRemoveOpen}
        centered
        width={520}
        okText="删除"
        cancelText="取消"
        okButtonProps={{ danger: true }}
        confirmLoading={batchSubmitting}
        onOk={() => void submitBatchRemoveField()}
        onCancel={() => {
          setBatchFieldRemoveOpen(false);
          batchFieldRemoveForm.resetFields();
        }}
      >
        <div className="admin-database-page__batch-target">
          {selectedTableRows.length
            ? `已选表：${selectedTableRows.map((item) => item.tableName || item.tableLabelName).join('、')}`
            : '目标范围：当前资源库全部表'}
        </div>
        <Form form={batchFieldRemoveForm} layout="vertical">
          <Form.Item
            name="columnName"
            label="代码"
            rules={[{ required: true, message: '请输入字段代码' }]}
          >
            <Input size="small" />
          </Form.Item>
        </Form>
      </Modal>

      <Modal
        title="配置 URL"
        open={urlBuilderOpen}
        centered
        width={420}
        okText="写入"
        cancelText="取消"
        onOk={() => void submitUrlBuilder()}
        onCancel={() => {
          setUrlBuilderOpen(false);
          urlBuilderForm.resetFields();
        }}
      >
        <Form form={urlBuilderForm} layout="vertical">
          <Form.Item
            name="resourceType"
            label="类型"
            rules={[{ required: true, message: '请选择类型' }]}
          >
            <Select
              size="small"
              options={URL_RESOURCE_TYPE_OPTIONS.map((item) => ({
                value: item.value,
                label: item.label,
              }))}
              popupMatchSelectWidth={false}
              showSearch
              optionFilterProp="label"
              onChange={(value) => {
                const resourceConfig = URL_RESOURCE_TYPE_OPTIONS.find(
                  (item) => item.value === value,
                );
                urlBuilderForm.setFieldValue('port', resourceConfig?.defaultPort ?? '');
              }}
            />
          </Form.Item>
          <Form.Item name="name" label="名称" rules={[{ required: true, message: '请输入名称' }]}>
            <Input size="small" />
          </Form.Item>
          <Form.Item
            name="address"
            label="地址"
            rules={[{ required: true, message: '请输入地址' }]}
          >
            <Input size="small" />
          </Form.Item>
          <Form.Item name="port" label="端口" rules={[{ required: true, message: '请输入端口' }]}>
            <Input size="small" />
          </Form.Item>
        </Form>
      </Modal>

      <Modal
        title="设置为 soap 服务"
        open={soapConfigOpen}
        centered
        width={420}
        okText="写入"
        cancelText="取消"
        onOk={() => {
          setSoapConfigOpen(false);
          if (currentDatabase) {
            void fetchSoapNamespace(currentDatabase);
          }
        }}
        onCancel={() => {
          setSoapConfigOpen(false);
        }}
      >
        <div className="admin-database-page__soap-modal">
          <div className="admin-database-page__soap-modal-text">
            点击写入后会根据当前 URL 获取 SOAP 命名空间，并写入扩展属性。
          </div>
          <div className="admin-database-page__soap-modal-url">
            {currentDatabase?.serviceUrl || '-'}
          </div>
        </div>
      </Modal>

      <Modal
        title={`关联关系（${relationTable?.tableName || relationTable?.tableLabelName || '-'}）`}
        open={relationOpen}
        centered
        width="calc(100vw - 180px)"
        footer={null}
        className="admin-database-page__relation-modal"
        onCancel={() => {
          setRelationOpen(false);
          setRelationTable(null);
          setRelationRows([]);
        }}
      >
        <div className="admin-database-page__relation-panel">
          <div className="admin-section-title">
            <span>关系清单</span>
            <div className="admin-menu-tools">
              <Tooltip title="新增关系">
                <Button
                  size="small"
                  className="admin-icon-button"
                  icon={<Plus size={14} />}
                  onClick={() => void openRelationEditor(null)}
                />
              </Tooltip>
            </div>
          </div>
          <Table<AdminDatabaseRelationRow>
            className="admin-table--compact"
            size="small"
            rowKey="key"
            columns={relationColumns}
            dataSource={relationRows}
            loading={relationLoading}
            pagination={false}
            scroll={{ y: 'calc(100vh - 300px)' }}
            locale={{ emptyText: relationLoading ? '正在加载...' : '暂无关联关系。' }}
          />
        </div>
      </Modal>

      <Modal
        title={`${relationEditorSource?.relationId ? '修改' : '新建'}引用关系`}
        open={relationEditorOpen}
        centered
        width={980}
        okText="保存"
        cancelText="取消"
        confirmLoading={relationEditorSubmitting}
        onOk={() => void submitRelationEditor()}
        onCancel={() => {
          setRelationEditorOpen(false);
          setRelationEditorSource(null);
          setRelationMapRows([]);
          setRelationChildFieldOptions([]);
          relationEditorForm.resetFields();
        }}
      >
        <div className="admin-database-page__relation-editor">
          <Form form={relationEditorForm} layout="vertical">
            <div className="admin-database-page__designer-grid">
              <Form.Item
                name="relationName"
                label="名称"
                rules={[{ required: true, message: '请输入关系名称' }]}
              >
                <Input size="small" />
              </Form.Item>
              <Form.Item
                name="childTableId"
                label="子表"
                rules={[{ required: true, message: '请选择子表' }]}
              >
                <Select
                  size="small"
                  options={relationChildTableOptions}
                  popupMatchSelectWidth={false}
                  onChange={(value) => void changeRelationChildTable(String(value ?? ''))}
                />
              </Form.Item>
            </div>
            <Form.Item name="relationComment" label="描述">
              <Input size="small" />
            </Form.Item>
          </Form>
          <div className="admin-section-title">
            <span>字段映射</span>
            <div className="admin-menu-tools">
              <Tooltip title="新增映射">
                <Button
                  size="small"
                  className="admin-icon-button"
                  icon={<Plus size={14} />}
                  onClick={addRelationMapRow}
                />
              </Tooltip>
            </div>
          </div>
          <Table<AdminDatabaseRelationMapRow>
            className="admin-table--compact"
            size="small"
            rowKey="key"
            columns={relationMapColumns}
            dataSource={relationMapRows}
            loading={relationEditorLoading}
            pagination={false}
            scroll={{ y: 300 }}
            locale={{ emptyText: relationEditorLoading ? '正在加载...' : '暂无字段映射。' }}
          />
        </div>
      </Modal>

      <Modal
        title={`发布表 ${publishingTable?.tableName || ''}（${publishingTable?.tableLabelName || ''}）`}
        open={publishPreviewOpen}
        width={800}
        centered
        okText="发布"
        cancelText="取消"
        confirmLoading={publishSqlLoading}
        onOk={() => {
          if (!publishingTable) return;
          setPublishSqlLoading(true);
          void confirmPublishTable(publishingTable).finally(() => setPublishSqlLoading(false));
        }}
        onCancel={() => {
          setPublishPreviewOpen(false);
          setPublishingTable(null);
          setPublishSql('');
        }}
      >
        <Input.TextArea
          value={publishSql}
          autoSize={{ minRows: 10, maxRows: 24 }}
          onChange={(event) => setPublishSql(event.target.value)}
        />
      </Modal>

      <Modal
        title="反向工程"
        open={rollbackOpen}
        width={620}
        centered
        okText="同步"
        cancelText="取消"
        confirmLoading={rollbackSubmitting}
        onOk={() => void submitRollback()}
        onCancel={() => {
          setRollbackOpen(false);
          setRollbackTableOptions([]);
          rollbackForm.resetFields();
        }}
      >
        <Form<AdminDatabaseRollbackFormValues>
          form={rollbackForm}
          layout="vertical"
          initialValues={{
            tableMode: '1',
            tableType: 'T',
            tableNames: [],
          }}
          className="admin-database-page__rollback-form"
        >
          <Form.Item
            name="tableMode"
            label="同步范围"
            rules={[{ required: true, message: '请选择同步范围' }]}
          >
            <Select
              size="small"
              options={[
                { value: '1', label: '全部表' },
                { value: '2', label: '指定表' },
              ]}
            />
          </Form.Item>
          <Form.Item noStyle shouldUpdate={(prev, next) => prev.tableMode !== next.tableMode}>
            {({ getFieldValue }) =>
              getFieldValue('tableMode') === '2' ? (
                <>
                  <Form.Item
                    name="tableType"
                    label="表类型"
                    rules={[{ required: true, message: '请选择表类型' }]}
                  >
                    <Select size="small" options={TABLE_TYPE_OPTIONS} />
                  </Form.Item>
                  <Form.Item
                    name="tableNames"
                    label="数据表"
                    rules={[
                      {
                        validator: async (_, value) => {
                          if (Array.isArray(value) && value.length > 0) return;
                          throw new Error('请选择至少一个数据表');
                        },
                      },
                    ]}
                  >
                    <Checkbox.Group
                      className="admin-database-page__rollback-options"
                      options={filteredRollbackTableOptions.map((item) => ({
                        label: item.label,
                        value: item.value,
                      }))}
                    />
                  </Form.Item>
                </>
              ) : null
            }
          </Form.Item>
        </Form>
        {rollbackLoading ? (
          <div className="admin-database-page__rollback-loading">正在读取库表...</div>
        ) : null}
      </Modal>
    </section>
  );
}
