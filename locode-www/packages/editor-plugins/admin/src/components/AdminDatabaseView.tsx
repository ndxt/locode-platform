import { useLocaleFormErrors } from '@shenbi/i18n';
import { createDisplayError } from '@shenbi/i18n/core';
import { adminText, useAdminLocale } from '../i18n';
import {
  App,
  Alert,
  Button,
  Empty,
  Form,
  Input,
  InputNumber,
  Modal,
  Popconfirm,
  Radio,
  Select,
  Switch,
  Table,
  Tag,
  Tabs,
  Tooltip,
} from 'antd';
import type { TableColumnsType } from 'antd';
import { ExpressionDialog } from '@shenbi/expression-tools';
import { MonacoContent, MonacoDialog } from '@shenbi/monaco-tools';
import type { DefaultOptionType } from 'antd/es/select';
import {
  DndContext,
  PointerSensor,
  closestCenter,
  useSensor,
  useSensors,
  type DragEndEvent,
} from '@dnd-kit/core';
import {
  SortableContext,
  arrayMove,
  useSortable,
  verticalListSortingStrategy,
} from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import {
  Check,
  Download,
  Undo2,
  CirclePlus,
  GripVertical,
  Link2,
  Pencil,
  Plus,
  CodeXml,
  RotateCcw,
  Search,
  Trash2,
  Send,
  SquarePen,
  ListRestart,
  X,
} from 'lucide-react';
import {
  cloneElement,
  isValidElement,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactElement,
} from 'react';
import { invokeAdminHostAction } from '../admin-host';
import { canEditAdminSystemResources } from '../admin-permissions';
import { getAdminInputEventValue } from '../admin-utils';
import { AdminDictsBlock } from '../block/AdminDictsBlock';
import { AdminDictListBlock } from '../block/AdminDictListBlock';
import { AdminPaginatedBlock } from '../block/AdminPaginatedBlock';
import { getAdminPageModule } from '../admin-page-modules';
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
  AdminPageModule,
  AdminValidationRuleRow,
  SortableTableRowProps,
} from '../types';
import '../styles/admin-view.css';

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
const DEFAULT_TABLE_DESIGNER_DDL_TYPE = 'MySQL';

const SERVICE_TYPE_OPTIONS = [
  {
    value: 'D',
    get label() {
      return adminText('relationalDatabase');
    },
  },
  {
    value: 'H',
    get label() {
      return adminText('restService');
    },
  },
  {
    value: 'F',
    get label() {
      return adminText('ftpService');
    },
  },
  { value: 'M', label: 'MongoDb' },
  { value: 'R', label: 'Redis' },
  { value: 'E', label: 'ES' },
  { value: 'K', label: 'Kafka' },
  {
    value: 'L',
    get label() {
      return adminText('mailService');
    },
  },
  {
    value: 'I',
    get label() {
      return adminText('imService');
    },
  },
];

const DATABASE_EXT_PROP_OPTIONS = [
  {
    value: 'schema',
    get label() {
      return adminText('databaseSchema');
    },
  },
  {
    value: 'soapNameSpace',
    get label() {
      return adminText('soapNamespace');
    },
  },
  {
    value: 'leakDetectionThreshold',
    get label() {
      return adminText('leakDetectionThreshold');
    },
  },
  {
    value: 'maxLifetime',
    get label() {
      return adminText('connectionMaxLifetime');
    },
  },
  {
    value: 'idleTimeout',
    get label() {
      return adminText('connectionIdleTimeout');
    },
  },
  {
    value: 'validationTimeout',
    get label() {
      return adminText('connectionValidationTimeout');
    },
  },
  {
    value: 'testWhileIdle',
    get label() {
      return adminText('testWhileIdle');
    },
  },
  {
    value: 'validationQuery',
    get label() {
      return adminText('validationQuery');
    },
  },
];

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
  {
    value: 'DM',
    get label() {
      return adminText('dmDatabase');
    },
    defaultPort: '5236',
    pattern: 'jdbc:dm://%s:%s/%s',
  },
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
    get label() {
      return adminText('kingbase');
    },
    defaultPort: '54321',
    pattern: 'jdbc:kingbase8://%s:%s/%s',
  },
] as const;

const TABLE_TYPE_OPTIONS = [
  {
    value: 'T',
    get label() {
      return adminText('table');
    },
  },
  {
    value: 'V',
    get label() {
      return adminText('view');
    },
  },
];

const TABLE_STATUS_OPTIONS = [
  {
    value: 'N',
    get label() {
      return adminText('new');
    },
  },
  {
    value: 'W',
    get label() {
      return adminText('pendingRelease');
    },
  },
  {
    value: 'S',
    get label() {
      return adminText('released');
    },
  },
];

const INDEX_TYPE_OPTIONS = [
  {
    value: 'NORMAL',
    get label() {
      return adminText('indexNormal');
    },
  },
  {
    value: 'UNIQUE',
    get label() {
      return adminText('indexUnique');
    },
  },
  {
    value: 'BITMAP',
    get label() {
      return adminText('indexBitmap');
    },
  },
  {
    value: 'HASH',
    get label() {
      return adminText('indexHash');
    },
  },
  {
    value: 'FULLTEXT',
    get label() {
      return adminText('indexFulltext');
    },
  },
  {
    value: 'RTREE',
    get label() {
      return adminText('indexRtree');
    },
  },
  {
    value: 'SPATIAL',
    get label() {
      return adminText('indexSpatial');
    },
  },
];

const AUTO_RULE_TYPE_OPTIONS = [
  {
    value: 'N',
    get label() {
      return adminText('none2');
    },
  },
  {
    value: 'C',
    get label() {
      return adminText('constant');
    },
  },
  {
    value: 'F',
    get label() {
      return adminText('expression');
    },
  },
  {
    value: 'U',
    get label() {
      return adminText('uuidRule');
    },
  },
  {
    value: 'S',
    get label() {
      return adminText('sequenceRule');
    },
  },
  {
    value: 'A',
    get label() {
      return adminText('autoIncrementId');
    },
  },
  {
    value: 'O',
    get label() {
      return adminText('childTableSequence');
    },
  },
  {
    value: 'W',
    get label() {
      return adminText('snowflakeAlgorithm');
    },
  },
];

const AUTO_CREATE_CONDITION_OPTIONS = [
  {
    value: 'N',
    get label() {
      return adminText('generateWhenEmpty');
    },
  },
  {
    value: 'A',
    get label() {
      return adminText('alwaysGenerate');
    },
  },
];

const SENSITIVE_TYPE_OPTIONS = [
  {
    value: 'none',
    get label() {
      return adminText('none2');
    },
  },
  {
    value: 'chineseName',
    get label() {
      return adminText('userName');
    },
  },
  {
    value: 'idCard',
    get label() {
      return adminText('nationalIdNumber');
    },
  },
  {
    value: 'phone',
    get label() {
      return adminText('telephone');
    },
  },
  {
    value: 'address',
    get label() {
      return adminText('address');
    },
  },
  {
    value: 'email',
    get label() {
      return adminText('email');
    },
  },
  {
    value: 'bankCard',
    get label() {
      return adminText('bankCardNumber');
    },
  },
  {
    value: 'account',
    get label() {
      return adminText('virtualAccountId');
    },
  },
  {
    value: 'password',
    get label() {
      return adminText('password');
    },
  },
];

const QUOTE_TYPE_OPTIONS = [
  {
    value: '0',
    get label() {
      return adminText('none2');
    },
  },
  {
    value: '1',
    get label() {
      return adminText('dictionary');
    },
  },
  {
    value: '2',
    get label() {
      return adminText('jsonExpression');
    },
  },
  {
    value: '3',
    get label() {
      return adminText('sqlStatement');
    },
  },
  {
    value: '4',
    get label() {
      return adminText('multiSelectDataDictionary');
    },
  },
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

function parseRuleParamRecord(value: unknown): Record<string, string> {
  if (!value) return {};
  if (isRecord(value)) {
    return Object.entries(value).reduce<Record<string, string>>((result, [key, nextValue]) => {
      result[key] = nextValue === undefined || nextValue === null ? '' : String(nextValue);
      return result;
    }, {});
  }
  if (typeof value !== 'string') return {};
  try {
    const parsed = JSON.parse(value) as unknown;
    return isRecord(parsed)
      ? Object.entries(parsed).reduce<Record<string, string>>((result, [key, nextValue]) => {
          result[key] = nextValue === undefined || nextValue === null ? '' : String(nextValue);
          return result;
        }, {})
      : {};
  } catch {
    return {};
  }
}

function buildEmptyRuleParams(
  ruleParamDesc: AdminValidationRuleRow['ruleParamDesc'],
): Record<string, string> {
  if (!ruleParamDesc) return {};
  try {
    const source =
      typeof ruleParamDesc === 'string'
        ? (JSON.parse(ruleParamDesc || '{}') as Record<string, unknown>)
        : ruleParamDesc;
    if (!isRecord(source)) return {};
    return Object.keys(source).reduce<Record<string, string>>((result, key) => {
      result[key] = '';
      return result;
    }, {});
  } catch {
    return {};
  }
}

function parseRuleParamDefinitions(
  ruleParamDesc: AdminValidationRuleRow['ruleParamDesc'],
): Array<{ key: string; label: string }> {
  if (!ruleParamDesc) return [];
  try {
    const source =
      typeof ruleParamDesc === 'string'
        ? (JSON.parse(ruleParamDesc || '{}') as Record<string, unknown>)
        : ruleParamDesc;
    if (!isRecord(source)) return [];
    return Object.keys(source).map((key) => ({
      key,
      label: key,
    }));
  } catch {
    return [];
  }
}

function normalizeValidationRule(value: unknown): AdminValidationRuleRow | undefined {
  if (!isRecord(value)) return undefined;
  const ruleId = pickString(value, 'ruleId').trim();
  const ruleName = pickString(value, 'ruleName').trim();
  if (!ruleId && !ruleName) return undefined;
  return {
    id: ruleId || ruleName,
    ruleId,
    ruleName,
    ruleType: pickString(value, 'ruleType'),
    ruleFormula: pickString(value, 'ruleFormula'),
    faultMessage: pickString(value, 'faultMessage'),
    ruleDesc: pickString(value, 'ruleDesc'),
    createTime: pickString(value, 'createTime') || pickString(value, 'optTime'),
    ruleParamDesc: value.ruleParamDesc as AdminValidationRuleRow['ruleParamDesc'],
    ruleParamSum: typeof value.ruleParamSum === 'number' ? value.ruleParamSum : undefined,
    topUnit: pickString(value, 'topUnit'),
    raw: { ...value },
  };
}

function getReferenceDataLanguage(referenceType: string): string {
  if (referenceType === '3') return 'sql';
  if (referenceType === '2') return 'json';
  return 'javascript';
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
  const typeValue = String(value ?? '');
  return SERVICE_TYPE_OPTIONS.find((item) => item.value === typeValue)?.label ?? typeValue ?? '-';
}

function formatTableType(value?: string): string {
  if (value === 'T') return adminText('table');
  if (value === 'V') return adminText('view');
  return value || '-';
}

function formatPublishStatus(value?: string): { text: string; color: string } {
  if (value === 'N') return { text: adminText('new'), color: 'green' };
  if (value === 'W') return { text: adminText('pendingRelease'), color: 'orange' };
  if (value === 'S') return { text: adminText('released'), color: 'blue' };
  return { text: value || adminText('unknown'), color: 'default' };
}

function buildDatabaseValues(row?: AdminDatabaseRow | null): AdminDatabaseFormValues {
  const extProps = row?.extProps ?? {};
  return {
    serviceType: row?.serviceType || 'D',
    serviceName: row?.serviceName || '',
    serviceUrl: row?.serviceUrl || '',
    username: row?.username || '',
    password: row?.password || '',
    serviceDesc: row?.serviceDesc || '',
    extProps: Object.entries(extProps).map(([key, value]) => ({
      key,
      value: String(value ?? ''),
    })),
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
  const extProps = (values.extProps ?? []).reduce<Record<string, string>>((result, item) => {
    const key = String(item.key ?? '').trim();
    if (!key) return result;
    result[key] = String(item.value ?? '').trim();
    return result;
  }, {});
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
    fieldType: pickString(value, 'fieldType') || 'string',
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
    fieldType: column.fieldType || 'string',
    maxLength: column.maxLength ?? undefined,
    scale: column.scale ?? undefined,
    mandatory: Boolean(column.mandatory),
    primaryKey: Boolean(column.primaryKey),
    columnComment: column.columnComment || '',
  }));
}

function buildFieldUpdateValues(
  column: AdminDatabaseColumnRow,
): AdminDatabaseBatchTableFieldFormValues {
  return {
    fieldLabelName: column.fieldLabelName,
    columnName: column.columnName,
    fieldType: column.fieldType || 'string',
    autoCreateRule: pickString(column.raw, 'autoCreateRule'),
    autoCreateCondition: pickString(column.raw, 'autoCreateCondition'),
    autoCreateParam: pickString(column.raw, 'autoCreateParam'),
    sensitiveType: pickString(column.raw, 'sensitiveType'),
    checkRuleId: pickString(column.raw, 'checkRuleId'),
    checkRuleParams: column.raw?.checkRuleParams as Record<string, string> | string | undefined,
    referenceType: pickString(column.raw, 'referenceType'),
    referenceData: pickString(column.raw, 'referenceData'),
    lazyFetch: Boolean(column.raw?.lazyFetch),
    mandatory: Boolean(column.mandatory),
    columnComment: column.columnComment,
  };
}

function normalizeDictionaryOptions(value: unknown): Array<{ value: string; label: string }> {
  return extractRows(value)
    .map((row) => {
      const optionValue =
        pickString(row, 'dataCode').trim() ||
        pickString(row, 'value').trim() ||
        pickString(row, 'code').trim() ||
        pickString(row, 'dictCode').trim();
      if (!optionValue) {
        return undefined;
      }
      const optionLabel =
        pickString(row, 'dataValue').trim() ||
        pickString(row, 'label').trim() ||
        pickString(row, 'name').trim() ||
        optionValue;
      return {
        value: optionValue,
        label: optionLabel,
      };
    })
    .filter((item): item is { value: string; label: string } => Boolean(item));
}

function getFieldTypeLabel(
  fieldTypeLabels: Record<string, string> | undefined,
  value?: string,
): string | undefined {
  const fieldType = value?.trim();
  if (!fieldType) {
    return undefined;
  }
  return (
    fieldTypeLabels?.[fieldType] ??
    fieldTypeLabels?.[fieldType.toLowerCase()] ??
    fieldTypeLabels?.[fieldType.toUpperCase()]
  );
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
  const entries = Object.entries(detail ?? {});
  return [
    {
      key: 'relation-map-1',
      index: 1,
      parentColumn: entries.map(([parentColumn]) => parentColumn.trim()).filter(Boolean),
      childColumn: entries.map(([, childColumn]) => String(childColumn).trim()).filter(Boolean),
    },
  ];
}

function formatRelationColumns(value: string | string[] | undefined): string {
  const rows = Array.isArray(value) ? value : String(value ?? '').split(',');
  return rows
    .map((item) => item.trim())
    .filter(Boolean)
    .join('，');
}

function buildRelationDetailPayload(rows: AdminDatabaseRelationMapRow[]): Record<string, string> {
  return rows.reduce<Record<string, string>>((result, item) => {
    const parentColumns = item.parentColumn.map((value) => value.trim()).filter(Boolean);
    const childColumns = item.childColumn.map((value) => value.trim()).filter(Boolean);
    parentColumns.forEach((parentColumn, index) => {
      const childColumn = childColumns[index];
      if (parentColumn && childColumn) {
        result[parentColumn] = childColumn;
      }
    });
    if (parentColumns.length && childColumns.length) {
      return result;
    }
    return result;
  }, {});
}

function ensureEditableRelationMapRows(
  rows: AdminDatabaseRelationMapRow[],
): AdminDatabaseRelationMapRow[] {
  const firstRow = rows[0];
  return [
    {
      key: 'relation-map-1',
      index: 1,
      parentColumn: Array.isArray(firstRow?.parentColumn)
        ? firstRow.parentColumn.filter(Boolean)
        : [],
      childColumn: Array.isArray(firstRow?.childColumn) ? firstRow.childColumn.filter(Boolean) : [],
    },
  ];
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

function SortableColumnRow({ children, ...props }: SortableTableRowProps) {
  const locale = useAdminLocale();
  const rowKey = props['data-row-key'];
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: rowKey,
  });
  const style = {
    ...props.style,
    transform: CSS.Transform.toString(transform),
    transition,
  };

  return (
    <tr
      {...props}
      ref={setNodeRef}
      style={style}
      className={[props.className, isDragging ? 'admin-table__sortable-row--dragging' : '']
        .filter(Boolean)
        .join(' ')}
    >
      {Array.isArray(children)
        ? children.map((child, index) =>
            index === 0 && isValidElement(child)
              ? cloneElement(child as ReactElement<{ children?: unknown }>, {
                  children: (
                    <span className="admin-table__drag-handle" {...attributes} {...listeners}>
                      <GripVertical size={14} />
                    </span>
                  ),
                })
              : child,
          )
        : children}
    </tr>
  );
}

export function AdminDatabaseView({
  pageModule,
  pluginContext,
  runtimeContext,
  selectionMode = false,
  selectionAction,
  selectedServiceIds = [],
  disabledServiceIds = [],
  onSelectionChange,
}: AdminDatabaseViewProps) {
  const locale = useAdminLocale();
  const { message, modal } = App.useApp();
  const [rows, setRows] = useState<AdminDatabaseRow[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(false);
  const [listError, setListError] = useState('');
  const [filtersDraft, setFiltersDraft] = useState<AdminDatabaseFilters>(EMPTY_FILTERS);
  const [filters, setFilters] = useState<AdminDatabaseFilters>(EMPTY_FILTERS);
  const [pagination, setPagination] = useState<AdminListPaginationState>({
    current: 1,
    pageSize: DEFAULT_PAGE_SIZE,
  });
  const [editingKey, setEditingKey] = useState('');
  const [activeDatabase, setActiveDatabase] = useState<AdminDatabaseRow | null>(null);
  const [tableRows, setTableRows] = useState<AdminDatabaseTableRow[]>([]);
  const [selectedTableRows, setSelectedTableRows] = useState<AdminDatabaseTableRow[]>([]);
  const [tableTotal, setTableTotal] = useState(0);
  const [tableLoading, setTableLoading] = useState(false);
  const [metadataReady, setMetadataReady] = useState(false);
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
  const [publishFingerprint, setPublishFingerprint] = useState('');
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
  const [tableDesignerMode, setTableDesignerMode] = useState<'create' | 'rebuild' | 'edit'>(
    'create',
  );
  const [tableDesignerSource, setTableDesignerSource] = useState<AdminDatabaseTableRow | null>(
    null,
  );
  const [tableDesignerColumns, setTableDesignerColumns] = useState<AdminDatabaseColumnRow[]>([]);
  const [tableDesignerIndexes, setTableDesignerIndexes] = useState<AdminDatabaseIndexRow[]>([]);
  const [tableDesignerTab, setTableDesignerTab] = useState('fields');
  const [tableDesignerDdlType, setTableDesignerDdlType] = useState(DEFAULT_TABLE_DESIGNER_DDL_TYPE);
  const [tableDesignerDdlPreview, setTableDesignerDdlPreview] = useState<string | null>(null);
  const [tableDesignerDdlError, setTableDesignerDdlError] = useState('');
  const [tableDesignerDdlLoading, setTableDesignerDdlLoading] = useState(false);
  const [tableSqlImportOpen, setTableSqlImportOpen] = useState(false);
  const [tableSqlImportLoading, setTableSqlImportLoading] = useState(false);
  const [tableSqlValue, setTableSqlValue] = useState('');
  const [fieldTypeLabels, setFieldTypeLabels] = useState<Record<string, string>>({});
  const [batchAttrOpen, setBatchAttrOpen] = useState(false);
  const [batchFieldCreateOpen, setBatchFieldCreateOpen] = useState(false);
  const [batchFieldUpdateOpen, setBatchFieldUpdateOpen] = useState(false);
  const [fieldUpdateSource, setFieldUpdateSource] = useState<AdminDatabaseColumnRow | null>(null);
  const [batchFieldRemoveOpen, setBatchFieldRemoveOpen] = useState(false);
  const [batchSubmitting, setBatchSubmitting] = useState(false);
  const [relationOpen, setRelationOpen] = useState(false);
  const [relationLoading, setRelationLoading] = useState(false);
  const [relationTable, setRelationTable] = useState<AdminDatabaseTableRow | null>(null);
  const [relationRows, setRelationRows] = useState<AdminDatabaseRelationRow[]>([]);
  const [relationEditorLoading, setRelationEditorLoading] = useState(false);
  const [relationEditorSubmitting, setRelationEditorSubmitting] = useState(false);
  const [relationMapRows, setRelationMapRows] = useState<AdminDatabaseRelationMapRow[]>([]);
  const [relationEditingKey, setRelationEditingKey] = useState('');
  const [relationEditingSnapshot, setRelationEditingSnapshot] = useState<{
    row: AdminDatabaseRelationRow | null;
    relationMapRows: AdminDatabaseRelationMapRow[];
  } | null>(null);
  const [relationParentFieldOptions, setRelationParentFieldOptions] = useState<
    { label: string; value: string }[]
  >([]);
  const [relationChildFieldOptions, setRelationChildFieldOptions] = useState<
    { label: string; value: string }[]
  >([]);
  const [databaseForm] = Form.useForm<Record<string, AdminDatabaseFormValues>>();
  useLocaleFormErrors(databaseForm);
  const [rollbackForm] = Form.useForm<AdminDatabaseRollbackFormValues>();
  useLocaleFormErrors(rollbackForm);
  const [tableDesignerForm] = Form.useForm<AdminDatabaseTableFormValues>();
  useLocaleFormErrors(tableDesignerForm);
  const [batchAttrForm] = Form.useForm<AdminDatabaseBatchTableAttrFormValues>();
  useLocaleFormErrors(batchAttrForm);
  const [batchFieldCreateForm] = Form.useForm<AdminDatabaseBatchTableFieldFormValues>();
  useLocaleFormErrors(batchFieldCreateForm);
  const [batchFieldUpdateForm] = Form.useForm<AdminDatabaseBatchTableFieldFormValues>();
  useLocaleFormErrors(batchFieldUpdateForm);
  const [batchFieldRemoveForm] = Form.useForm<{ columnName: string }>();
  useLocaleFormErrors(batchFieldRemoveForm);
  const [validationRuleOptions, setValidationRuleOptions] = useState<DefaultOptionType[]>([]);
  const [validationRules, setValidationRules] = useState<AdminValidationRuleRow[]>([]);
  const [urlBuilderOpen, setUrlBuilderOpen] = useState(false);
  const [urlBuilderRowKey, setUrlBuilderRowKey] = useState('');
  const [urlBuilderForm] = Form.useForm<{
    resourceType: string;
    name: string;
    address: string;
    port: string;
  }>();
  useLocaleFormErrors(urlBuilderForm);
  const pageModuleRef = useRef(pageModule);
  const pluginContextRef = useRef(pluginContext);
  const listInFlightKeyRef = useRef('');
  const listRequestIdRef = useRef(0);
  const listScopeKey = JSON.stringify([
    pageModule.hostNamespace,
    pageModule.viewId,
    runtimeContext?.topUnit ?? pluginContext.backend?.topUnit,
    runtimeContext?.userCode ?? pluginContext.backend?.userCode,
  ]);
  const listScopeRef = useRef({ key: listScopeKey, active: true });
  if (listScopeRef.current.key !== listScopeKey) {
    listScopeRef.current = { key: listScopeKey, active: true };
    listInFlightKeyRef.current = '';
  }
  useEffect(() => {
    const scope = listScopeRef.current;
    scope.active = true;
    return () => {
      scope.active = false;
    };
  }, [listScopeKey]);
  const tableInFlightKeyRef = useRef('');
  const tableRequestIdRef = useRef(0);
  const initializedListViewKeyRef = useRef('');
  const tableDesignerDdlRequestIdRef = useRef(0);
  pageModuleRef.current = pageModule;
  pluginContextRef.current = pluginContext;
  const isReadOnly = !canEditAdminSystemResources(runtimeContext?.tenantRole);

  const invoke = useCallback(async (action: AdminHostAction, params?: Record<string, unknown>) => {
    return await invokeAdminHostAction(
      pluginContextRef.current,
      pageModuleRef.current,
      action,
      params,
    );
  }, []);

  const validationRulePageModule = useMemo(
    () => getAdminPageModule('admin.resource.validationRule') as AdminPageModule | undefined,
    [locale],
  );
  const dictionaryPageModule = useMemo(
    () => getAdminPageModule('admin.resource.dictionary') as AdminPageModule | undefined,
    [locale],
  );

  const loadValidationRules = useCallback(async () => {
    if (!validationRulePageModule) return;
    const result = await invokeAdminHostAction(
      pluginContextRef.current,
      validationRulePageModule,
      'listAll',
      {
        record: {},
      },
    );
    if (!result.ok) {
      void message.warning(result.reason ?? adminText('failedToLoadValidationRules'));
      return;
    }
    const rows = extractRows(result.data)
      .map(normalizeValidationRule)
      .filter((row): row is AdminValidationRuleRow => Boolean(row));
    setValidationRules(rows);
    setValidationRuleOptions(
      rows.map((item) => ({
        value: item.ruleId,
        label: item.ruleName || item.ruleId,
      })),
    );
  }, [message, validationRulePageModule]);

  const loadFieldTypeLabels = useCallback(async () => {
    if (!dictionaryPageModule) return;
    const result = await invokeAdminHostAction(
      pluginContextRef.current,
      dictionaryPageModule,
      'detail',
      {
        catalogCode: 'fieldType',
      },
    );
    if (!result.ok) {
      setFieldTypeLabels({});
      void message.warning(result.reason ?? adminText('failedToLoadFieldTypes'));
      return;
    }
    const labels = normalizeDictionaryOptions(result.data).reduce<Record<string, string>>(
      (resultMap, item) => {
        resultMap[item.value] = item.label;
        resultMap[item.value.toLowerCase()] = item.label;
        resultMap[item.value.toUpperCase()] = item.label;
        return resultMap;
      },
      {},
    );
    setFieldTypeLabels(labels);
  }, [dictionaryPageModule, message]);

  const handleBatchRuleChange = useCallback(
    (nextValue: string) => {
      const prevRuleParams = parseRuleParamRecord(
        batchFieldUpdateForm.getFieldValue('checkRuleParams'),
      );
      const rule = validationRules.find((item) => item.ruleId === nextValue);
      const nextRuleParams = buildEmptyRuleParams(rule?.ruleParamDesc);
      const nextValues: Record<string, unknown> = {
        checkRuleId: nextValue,
        checkRuleParams: nextRuleParams,
      };
      Object.keys(prevRuleParams).forEach((key) => {
        nextValues[key] = undefined;
      });
      Object.keys(nextRuleParams).forEach((key) => {
        nextValues[key] = nextRuleParams[key];
      });
      batchFieldUpdateForm.setFieldsValue(nextValues);
    },
    [batchFieldUpdateForm, validationRules],
  );

  const rollbackType = Form.useWatch('tableType', rollbackForm) ?? 'T';

  const filteredRollbackTableOptions = useMemo(
    () => rollbackTableOptions.filter((item) => item.tableType === rollbackType),
    [locale, rollbackTableOptions, rollbackType],
  );

  const selectedTableIds = useMemo(
    () => buildSelectedTableIds(selectedTableRows),
    [locale, selectedTableRows],
  );
  const disabledServiceIdSet = useMemo(
    () => new Set(disabledServiceIds.filter(Boolean)),
    [locale, disabledServiceIds],
  );

  const batchAutoCreateRule = Form.useWatch('autoCreateRule', batchFieldUpdateForm) ?? '';
  const batchReferenceType = Form.useWatch('referenceType', batchFieldUpdateForm) ?? '';
  const batchCheckRuleId = Form.useWatch('checkRuleId', batchFieldUpdateForm) ?? '';
  const batchCreatePrimaryKey = Form.useWatch('primaryKey', batchFieldCreateForm) ?? false;
  const columnDragSensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
  );

  const selectedBatchRule = useMemo(
    () => validationRules.find((item) => item.ruleId === batchCheckRuleId),
    [locale, batchCheckRuleId, validationRules],
  );
  const batchRuleParams = useMemo(
    () => parseRuleParamDefinitions(selectedBatchRule?.ruleParamDesc),
    [locale, selectedBatchRule?.ruleParamDesc],
  );
  const tableDesignerDdlTypeOptions = useMemo(
    () =>
      URL_RESOURCE_TYPE_OPTIONS.map((item) => ({
        value: item.value,
        label: item.label,
      })),
    [locale],
  );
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
    [locale, relationTable?.tableId, tableRows],
  );

  const resetTableDesignerDdlPreview = useCallback(() => {
    tableDesignerDdlRequestIdRef.current += 1;
    setTableDesignerDdlPreview(null);
    setTableDesignerDdlError('');
    setTableDesignerDdlLoading(false);
  }, []);

  const reloadTableDesignerDdlPreview = useCallback(async () => {
    const tableId = tableDesignerSource?.tableId;
    if (!tableId) {
      resetTableDesignerDdlPreview();
      return;
    }
    const requestId = tableDesignerDdlRequestIdRef.current + 1;
    tableDesignerDdlRequestIdRef.current = requestId;
    setTableDesignerDdlLoading(true);
    setTableDesignerDdlPreview(null);
    setTableDesignerDdlError('');
    const result = await invoke('previewTableSql', {
      record: {
        tableId,
        dbtype: tableDesignerDdlType,
        serviceType: tableDesignerDdlType,
      },
    });
    if (tableDesignerDdlRequestIdRef.current !== requestId) {
      return;
    }
    if (!result.ok) {
      setTableDesignerDdlPreview(null);
      setTableDesignerDdlLoading(false);
      setTableDesignerDdlError(result.reason ?? adminText('failedToLoadDdlPreview'));
      void message.error(result.reason ?? adminText('failedToLoadDdlPreview'));
      return;
    }
    setTableDesignerDdlPreview(String(unwrapPayload(result.data) ?? ''));
    setTableDesignerDdlLoading(false);
  }, [
    invoke,
    message,
    resetTableDesignerDdlPreview,
    tableDesignerDdlType,
    tableDesignerSource?.tableId,
  ]);

  useEffect(() => {
    if (isReadOnly) {
      setValidationRules([]);
      setValidationRuleOptions([]);
      return;
    }
    void loadValidationRules();
  }, [isReadOnly, loadValidationRules]);

  useEffect(() => {
    if (isReadOnly) {
      setFieldTypeLabels({});
      return;
    }
    void loadFieldTypeLabels();
  }, [isReadOnly, loadFieldTypeLabels]);

  useEffect(() => {
    if (!tableDesignerOpen || tableDesignerMode === 'create') {
      resetTableDesignerDdlPreview();
      return;
    }
    if (tableDesignerTab !== 'ddl') {
      return;
    }
    void reloadTableDesignerDdlPreview();
  }, [
    reloadTableDesignerDdlPreview,
    resetTableDesignerDdlPreview,
    tableDesignerMode,
    tableDesignerOpen,
    tableDesignerTab,
  ]);

  useEffect(() => {
    if (!batchCreatePrimaryKey) {
      return;
    }
    if (!batchFieldCreateForm.getFieldValue('mandatory')) {
      batchFieldCreateForm.setFieldValue('mandatory', true);
    }
  }, [batchCreatePrimaryKey, batchFieldCreateForm]);

  const loadList = useCallback(
    async (nextFilters = filters, nextPagination = pagination, force = false) => {
      const scope = listScopeRef.current;
      const requestKey = JSON.stringify({ scope: scope.key, nextFilters, nextPagination });
      if (!force && listInFlightKeyRef.current === requestKey) return;
      const requestId = ++listRequestIdRef.current;
      const isCurrent = () =>
        scope.active && scope === listScopeRef.current && requestId === listRequestIdRef.current;
      listInFlightKeyRef.current = requestKey;
      setLoading(true);
      setListError('');
      try {
        const result = await invoke('list', {
          query: nextFilters,
          page: { pageNo: nextPagination.current, pageSize: nextPagination.pageSize },
        });
        if (!isCurrent()) return;
        if (!result.ok) throw new Error(result.reason ?? adminText('failedToLoadDataAndServices'));
        const nextRows = normalizeDatabases(result.data);
        setRows(nextRows);
        setTotal(extractTotal(result.data, nextRows.length));
      } catch (error) {
        if (!isCurrent()) return;
        const reason =
          error instanceof Error ? error.message : adminText('failedToLoadDataAndServices');
        setListError(reason);
        void message.warning(reason);
      } finally {
        if (isCurrent()) {
          listInFlightKeyRef.current = '';
          setLoading(false);
        }
      }
    },
    [filters, invoke, message, pagination],
  );

  const loadTables = useCallback(
    async (
      database: AdminDatabaseRow | null | undefined,
      nextFilters: AdminDatabaseTableFilters,
      nextPagination: AdminListPaginationState,
      force = false,
    ) => {
      if (!database?.serviceId || database.serviceType !== 'D') return;
      const requestKey = JSON.stringify({
        serviceId: database.serviceId,
        nextFilters,
        nextPagination,
      });
      if (!force && tableInFlightKeyRef.current === requestKey) return;
      const requestId = ++tableRequestIdRef.current;
      tableInFlightKeyRef.current = requestKey;
      setTableLoading(true);
      setMetadataReady(false);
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
        if (requestId !== tableRequestIdRef.current) return;
        if (!result.ok) {
          setTableRows([]);
          setTableTotal(0);
          void message.warning(result.reason ?? adminText('failedToLoadMetadataTables'));
          return;
        }
        const nextRows = normalizeTables(result.data);
        setMetadataReady(true);
        setTableRows(nextRows);
        setTableTotal(extractTotal(result.data, nextRows.length));
      } finally {
        if (requestId === tableRequestIdRef.current) {
          tableInFlightKeyRef.current = '';
          setTableLoading(false);
        }
      }
    },
    [invoke, message],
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
      const scope = listScopeRef.current;
      let detail = row;
      const result = await invoke('detail', { record: row });
      if (!scope.active || scope !== listScopeRef.current) return;
      if (!result.ok) {
        void message.warning(result.reason ?? adminText('failedToLoadDataAndServices'));
        return;
      }
      detail = normalizeDatabase(unwrapPayload(result.data)) ?? row;
      setActiveDatabase(detail);
      setEditingKey(row.key);
      databaseForm.setFieldsValue({ [row.key]: buildDatabaseValues(detail) });
    },
    [databaseForm, invoke, message],
  );

  const cancelDatabaseEdit = useCallback(() => {
    setEditingKey('');
    databaseForm.resetFields();
    if (activeDatabase && editingKey !== NEW_DATABASE_KEY) {
      databaseForm.setFieldsValue({ [activeDatabase.key]: buildDatabaseValues(activeDatabase) });
    }
  }, [activeDatabase, databaseForm, editingKey]);

  const saveDatabase = useCallback(
    async (row: AdminDatabaseRow) => {
      const scope = listScopeRef.current;
      const values = (await databaseForm.validateFields())[row.key];
      if (!values || !scope.active || scope !== listScopeRef.current) return;
      const isNew = row.key === NEW_DATABASE_KEY;
      const record = buildDatabasePayload(values, isNew ? null : row);
      const result = await invoke(isNew ? 'create' : 'update', {
        record,
      });
      if (!scope.active || scope !== listScopeRef.current) return;
      if (!result.ok) {
        void message.error(result.reason ?? adminText('failedToSaveTheResource'));
        return;
      }
      void message.success(result.reason ?? adminText('saved'));
      const savedRow =
        normalizeDatabase(unwrapPayload(result.data)) ?? normalizeDatabase(record) ?? row;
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
        void message.error(result.reason ?? adminText('deleteFailed'));
        return;
      }
      void message.success(result.reason ?? adminText('deleted'));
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
        void message.error(result.reason ?? adminText('testFailed'));
        return;
      }
      void message.success(result.reason ?? adminText('testPassed'));
    },
    [databaseForm, editingKey, invoke, message],
  );

  const fetchSoapNamespace = useCallback(
    async (row: AdminDatabaseRow) => {
      const values = (await databaseForm.validateFields([[row.key, 'serviceUrl']]))[row.key];
      const serviceUrl = values?.serviceUrl || row.serviceUrl || '';
      const result = await invoke('getSoapNamespace', { record: { serviceUrl, url: serviceUrl } });
      if (!result.ok) {
        void message.error(result.reason ?? adminText('failedToGetTheSoapNamespace'));
        return;
      }
      const namespace = String(unwrapPayload(result.data) ?? '');
      const extProps = (databaseForm.getFieldValue([row.key, 'extProps']) ??
        []) as AdminDatabaseFormValues['extProps'];
      const exists = extProps.some((item) => item.key === 'soapNameSpace');
      databaseForm.setFieldValue(
        [row.key, 'extProps'],
        exists
          ? extProps.map((item) =>
              item.key === 'soapNameSpace' ? { ...item, value: namespace } : item,
            )
          : [...extProps, { key: 'soapNameSpace', value: namespace }],
      );
      void message.success(adminText('soapNamespaceAddedToExtendedProperties'));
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
      setActiveDatabase(row);
      if (isReadOnly) {
        return;
      }
      databaseForm.setFieldsValue({ [row.key]: buildDatabaseValues(row) });
    },
    [databaseForm, isReadOnly],
  );

  const selectedDatabase = useMemo(() => {
    if (!activeDatabase) return null;
    return rows.find((row) => row.key === activeDatabase.key) ?? activeDatabase;
  }, [locale, activeDatabase, rows]);

  const isCreatingDatabase = editingKey === NEW_DATABASE_KEY;
  const currentDatabase = isCreatingDatabase
    ? createEmptyDatabaseRow()
    : selectedDatabase && editingKey === selectedDatabase.key
      ? selectedDatabase
      : null;
  const currentDatabaseKey = currentDatabase?.key || NEW_DATABASE_KEY;
  const currentDatabaseType = Form.useWatch([currentDatabaseKey, 'serviceType'], databaseForm) as
    | string
    | undefined;
  const metadataDatabase =
    !selectionMode && selectedDatabase?.serviceType === 'D' ? selectedDatabase : null;
  const metadataActionDisabled = !metadataDatabase || !metadataReady;
  const metadataDatabaseName =
    metadataDatabase?.serviceName ||
    metadataDatabase?.serviceId ||
    activeDatabase?.serviceName ||
    activeDatabase?.serviceId ||
    '-';
  const buildMetadataModalTitle = useCallback(
    (title: string) => `${title}：${metadataDatabaseName}`,
    [metadataDatabaseName],
  );

  useEffect(() => {
    setTableRows([]);
    setSelectedTableRows([]);
    setTableTotal(0);
    setTableLoading(false);
    setTableFiltersDraft(EMPTY_TABLE_FILTERS);
    setTableFilters(EMPTY_TABLE_FILTERS);
    const nextPagination = { current: 1, pageSize: TABLE_PAGE_SIZE };
    setTablePagination(nextPagination);
    if (metadataDatabase && !isReadOnly) {
      void loadTables(metadataDatabase, EMPTY_TABLE_FILTERS, nextPagination, true);
    }
    return () => {
      tableRequestIdRef.current += 1;
      tableInFlightKeyRef.current = '';
    };
  }, [isReadOnly, loadTables, metadataDatabase]);

  const exportDatabase = useCallback(
    async (row: AdminDatabaseRow) => {
      const result = await invoke('export', { record: row });
      if (!result.ok) {
        void message.error(result.reason ?? adminText('exportFailed'));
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
    async (mode: 'create' | 'rebuild' | 'edit', row?: AdminDatabaseTableRow | null) => {
      if (!activeDatabase?.serviceId) return;
      resetTableDesignerDdlPreview();
      setTableDesignerOpen(true);
      setTableDesignerLoading(true);
      setTableDesignerMode(mode);
      setTableDesignerSource(row ?? null);
      setTableDesignerTab('fields');
      setTableDesignerDdlType(DEFAULT_TABLE_DESIGNER_DDL_TYPE);
      try {
        if (!row?.tableId) {
          tableDesignerForm.setFieldsValue(buildTableValues(null));
          setTableDesignerColumns([]);
          setTableDesignerIndexes([]);
          return;
        }
        if (mode === 'edit') {
          const [detailResult, fieldResult] = await Promise.all([
            invoke('getMetaTable', {
              record: {
                tableId: row.tableId,
                draftTableId: row.tableId,
                databaseId: activeDatabase.serviceId,
              },
            }),
            invoke('listTableFields', {
              record: {
                tableId: row.tableId,
                draftTableId: row.tableId,
                databaseId: activeDatabase.serviceId,
              },
            }),
          ]);
          if (!detailResult.ok) {
            void message.error(detailResult.reason ?? adminText('failedToLoadTableDetails'));
            return;
          }
          if (!fieldResult.ok) {
            void message.error(fieldResult.reason ?? adminText('failedToLoadFields'));
            return;
          }
          const detail = isRecord(unwrapPayload(detailResult.data))
            ? (unwrapPayload(detailResult.data) as Record<string, unknown>)
            : {};
          tableDesignerForm.setFieldsValue(
            buildTableValues(
              normalizeTable({
                ...(row.raw ?? {}),
                ...row,
                ...detail,
              }) ?? row,
            ),
          );
          setTableDesignerColumns(normalizeColumns(unwrapPayload(fieldResult.data)));
          setTableDesignerIndexes([]);
          return;
        }
        const result = await invoke('detail', {
          scope: 'tables',
          record: { tableId: row.tableId },
        });
        if (!result.ok) {
          void message.error(result.reason ?? adminText('failedToLoadTableDetails'));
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
    [activeDatabase?.serviceId, invoke, message, resetTableDesignerDdlPreview, tableDesignerForm],
  );

  const startEditTable = useCallback(
    async (row: AdminDatabaseTableRow) => {
      await openTableDesigner('edit', row);
    },
    [openTableDesigner],
  );

  const startCreateTable = useCallback(async () => {
    await openTableDesigner('create', null);
  }, [openTableDesigner]);

  const startRebuildTable = useCallback(
    async (row: AdminDatabaseTableRow) => {
      await openTableDesigner('rebuild', row);
    },
    [openTableDesigner],
  );

  const addDesignerColumn = useCallback(() => {
    setTableDesignerColumns((previous) =>
      [
        {
          key: `column-${previous.length + 1}`,
          index: 1,
          columnName: '',
          fieldLabelName: '',
          fieldType: 'string',
          mandatory: false,
          primaryKey: false,
          columnComment: '',
        },
        ...previous,
      ].map((item, index) => ({
        ...item,
        index: index + 1,
      })),
    );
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

  const renderSelectedTableNote = useCallback((rows: AdminDatabaseTableRow[]) => {
    if (!rows.length) {
      return (
        <div className="admin-database-page-form__note">
          {adminText('targetAllTablesInTheCurrentResource')}
        </div>
      );
    }
    return (
      <div className="admin-database-page-form__note">
        <label>{adminText('selectedTables')}</label>
        <div>
          {rows.map((item) => {
            const tableName = item.tableName || item.tableLabelName || '-';
            const tableLabelName = item.tableLabelName?.trim();
            const displayName =
              tableLabelName && tableLabelName !== tableName
                ? `${tableName}（${tableLabelName}）`
                : tableName;
            return (
              <span key={item.key || item.tableId || `${item.tableName}-${item.tableLabelName}`}>
                {`「${displayName}」`}
              </span>
            );
          })}
        </div>
      </div>
    );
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

  const handleDesignerColumnDragEnd = useCallback((event: DragEndEvent) => {
    const { active, over } = event;
    if (!over || active.id === over.id) return;
    setTableDesignerColumns((previous) => {
      const oldIndex = previous.findIndex((item) => item.key === active.id);
      const newIndex = previous.findIndex((item) => item.key === over.id);
      if (oldIndex < 0 || newIndex < 0) return previous;
      return arrayMove(previous, oldIndex, newIndex).map((item, index) => ({
        ...item,
        index: index + 1,
      }));
    });
  }, []);

  const openSingleFieldUpdate = useCallback(
    (column: AdminDatabaseColumnRow) => {
      setFieldUpdateSource(column);
      const values = buildFieldUpdateValues(column);
      const ruleParams = parseRuleParamRecord(values.checkRuleParams);
      batchFieldUpdateForm.resetFields();
      batchFieldUpdateForm.setFieldsValue({ ...values, ...ruleParams });
      setBatchFieldUpdateOpen(true);
    },
    [batchFieldUpdateForm],
  );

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

  const importDesignerColumnsFromSql = useCallback(
    async (sqlValue?: string) => {
      if (!activeDatabase?.serviceId) return;
      const nextSqlValue = String(sqlValue ?? tableSqlValue);
      if (!nextSqlValue.trim()) {
        void message.error(adminText('enterSql'));
        return;
      }
      setTableSqlImportLoading(true);
      try {
        const result = await invoke('updateTableColumnsFromSql', {
          record: {
            serviceId: activeDatabase.serviceId,
            metadataJson: {
              createSql: nextSqlValue,
              columns: buildColumnPayload(tableDesignerColumns),
            },
          },
        });
        if (!result.ok) {
          void message.error(result.reason ?? adminText('sqlImportFailed'));
          return;
        }
        const payload = unwrapPayload(result.data);
        const metadataJson =
          isRecord(payload) && isRecord(payload.metadataJson) ? payload.metadataJson : undefined;
        setTableDesignerColumns(normalizeColumns(metadataJson?.columns));
        setTableDesignerIndexes(normalizeIndexes(metadataJson?.indexes));
        setTableSqlImportOpen(false);
        setTableSqlValue('');
        void message.success(result.reason ?? adminText('imported'));
      } finally {
        setTableSqlImportLoading(false);
      }
    },
    [activeDatabase?.serviceId, invoke, message, tableDesignerColumns, tableSqlValue],
  );

  const submitTableDesigner = useCallback(async () => {
    if (!activeDatabase?.serviceId) return;
    const values = await tableDesignerForm.validateFields();
    const isEditing = tableDesignerMode === 'edit';
    const isRebuild = tableDesignerMode === 'rebuild';
    const validColumns = tableDesignerColumns.filter(
      (item) => item.columnName.trim() && item.fieldLabelName.trim(),
    );
    if (!isEditing && !validColumns.length) {
      void message.error(adminText('tableFieldsCannotBeEmpty'));
      return;
    }
    setTableDesignerSubmitting(true);
    try {
      if (isEditing) {
        const result = await invoke('setMetaTable', {
          record: {
            ...buildTablePayload(activeDatabase.serviceId, values, tableDesignerSource),
            draftTableId: tableDesignerSource?.tableId,
          },
        });
        if (!result.ok) {
          void message.error(result.reason ?? adminText('failedToSaveTheTable'));
          return;
        }
        void message.success(result.reason ?? adminText('saved'));
        setTableDesignerOpen(false);
        setTableDesignerMode('create');
        setTableDesignerSource(null);
        setTableDesignerColumns([]);
        setTableDesignerIndexes([]);
        resetTableDesignerDdlPreview();
        tableDesignerForm.resetFields();
        await loadTables(activeDatabase, tableFilters, tablePagination, true);
        return;
      }
      const result = await invoke(isEditing || isRebuild ? 'update' : 'create', {
        scope: 'tables',
        record: {
          ...buildTablePayload(activeDatabase.serviceId, values, tableDesignerSource),
          metadataJson: {
            columns: buildColumnPayload(isEditing ? tableDesignerColumns : validColumns),
            indexes: buildIndexPayload(tableDesignerIndexes),
          },
        },
      });
      if (!result.ok) {
        void message.error(result.reason ?? adminText('failedToSaveTheTable'));
        return;
      }
      void message.success(result.reason ?? adminText('saved'));
      setTableDesignerOpen(false);
      setTableDesignerMode('create');
      setTableDesignerSource(null);
      setTableDesignerColumns([]);
      setTableDesignerIndexes([]);
      resetTableDesignerDdlPreview();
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
    tableDesignerMode,
    resetTableDesignerDdlPreview,
    tableDesignerSource,
    tableFilters,
    tablePagination,
  ]);

  const buildBatchFilter = useCallback(() => {
    if (!activeDatabase?.serviceId) return null;
    if (!selectedTableIds.length) {
      void message.warning(adminText('selectTheTablesToUpdateFirst'));
      return null;
    }
    return {
      databaseId: activeDatabase.serviceId,
      filterType: 'select',
      tableIds: selectedTableIds,
    };
  }, [activeDatabase?.serviceId, selectedTableIds]);

  const submitBatchTableAttrs = useCallback(async () => {
    const filter = buildBatchFilter();
    if (!filter) return;
    const values = await batchAttrForm.validateFields();
    const props = Object.fromEntries(
      Object.entries(values)
        .filter(([key]) =>
          batchAttrForm.isFieldTouched(key as keyof AdminDatabaseBatchTableAttrFormValues),
        )
        .map(([key, value]) => [key, value === '' || value === undefined ? null : value]),
    );
    if (!Object.keys(props).length) {
      void message.error(adminText('enterAtLeastOneValue'));
      return;
    }
    setBatchSubmitting(true);
    try {
      const result = await invoke('batchUpdateTableAttrs', {
        record: {
          ...filter,
          props,
        },
      });
      if (!result.ok) {
        void message.error(result.reason ?? adminText('failedToUpdateTablePropertiesInBulk'));
        return;
      }
      void message.success(result.reason ?? adminText('saved'));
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
          ...filter,
          props: values,
        },
      });
      if (!result.ok) {
        void message.error(result.reason ?? adminText('failedToAddFieldsInBulk'));
        return;
      }
      void message.success(result.reason ?? adminText('saved'));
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
    const filter =
      fieldUpdateSource && tableDesignerSource?.tableId && activeDatabase?.serviceId
        ? {
            databaseId: activeDatabase.serviceId,
            filterType: 'select',
            tableIds: [tableDesignerSource.tableId],
          }
        : buildBatchFilter();
    if (!filter) return;
    const values = await batchFieldUpdateForm.validateFields();
    const nextValues: Record<string, unknown> = { ...values };
    const checkRuleParams = parseRuleParamRecord(values.checkRuleParams);
    Object.keys(checkRuleParams).forEach((key) => {
      checkRuleParams[key] =
        nextValues[key] === undefined || nextValues[key] === null ? '' : String(nextValues[key]);
      delete nextValues[key];
    });
    nextValues.checkRuleParams = checkRuleParams;
    if (!fieldUpdateSource) {
      for (const key of Object.keys(nextValues)) {
        if (
          key !== 'columnName' &&
          !batchFieldUpdateForm.isFieldTouched(key as keyof AdminDatabaseBatchTableFieldFormValues)
        )
          delete nextValues[key];
        else if (nextValues[key] === '' || nextValues[key] === undefined) nextValues[key] = null;
      }
    }
    setBatchSubmitting(true);
    try {
      const result =
        fieldUpdateSource && tableDesignerSource?.tableId && activeDatabase?.serviceId
          ? await invoke('setTableField', {
              record: {
                ...(fieldUpdateSource.raw ?? {}),
                ...nextValues,
                serviceId: activeDatabase.serviceId,
                tableId: tableDesignerSource.tableId,
                draftTableId: tableDesignerSource.tableId,
                columnName: String(nextValues.columnName ?? fieldUpdateSource.columnName ?? ''),
              },
            })
          : await invoke('batchUpdateTableField', {
              record: {
                ...filter,
                props: nextValues,
              },
            });
      if (!result.ok) {
        void message.error(
          result.reason ??
            (fieldUpdateSource
              ? adminText('failedToUpdateTheField')
              : adminText('failedToUpdateFieldsInBulk')),
        );
        return;
      }
      void message.success(result.reason ?? adminText('saved'));
      setBatchFieldUpdateOpen(false);
      setFieldUpdateSource(null);
      batchFieldUpdateForm.resetFields();
      if (fieldUpdateSource && tableDesignerSource) {
        const nextColumns = tableDesignerColumns.map((item) =>
          item.key === fieldUpdateSource.key
            ? {
                ...(normalizeColumn({ ...(item.raw ?? {}), ...nextValues }, item.index - 1) ??
                  item),
                key: item.key,
              }
            : item,
        );
        setTableDesignerColumns(nextColumns);
      }
      await loadTables(activeDatabase, tableFilters, tablePagination, true);
    } finally {
      setBatchSubmitting(false);
    }
  }, [
    activeDatabase,
    batchFieldUpdateForm,
    buildBatchFilter,
    fieldUpdateSource,
    invoke,
    loadTables,
    message,
    tableDesignerColumns,
    tableDesignerSource,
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
          ...filter,
          props: values,
        },
      });
      if (!result.ok) {
        void message.error(result.reason ?? adminText('failedToDeleteFieldsInBulk'));
        return;
      }
      void message.success(result.reason ?? adminText('deleted'));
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
        throw createDisplayError(() => result.reason ?? adminText('failedToLoadFields'));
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
          invoke('listTableRelations', {
            record: {
              tableId: row.tableId,
              draftTableId: row.tableId,
              databaseId: activeDatabase?.serviceId,
            },
          }),
          loadTableFieldOptions(row.tableId),
        ]);
        if (!relationResult.ok) {
          setRelationRows([]);
          void message.error(relationResult.reason ?? adminText('failedToLoadTableRelations'));
          return;
        }
        setRelationRows(normalizeRelationRows(relationResult.data));
        setRelationParentFieldOptions(parentFieldOptions);
      } catch (error) {
        setRelationRows([]);
        void message.error(
          error instanceof Error ? error.message : adminText('failedToLoadTableRelations'),
        );
      } finally {
        setRelationLoading(false);
      }
    },
    [invoke, loadTableFieldOptions, message],
  );

  const startCreateRelation = useCallback(async () => {
    if (!relationTable?.tableId) return;
    if (relationEditingKey) {
      void message.warning(adminText('saveOrCancelTheRelationYouAreEditingFirst'));
      return;
    }
    const key = '__new_relation__';
    const nextRow: AdminDatabaseRelationRow = {
      key,
      relationName: '',
      parentTableId: relationTable.tableId,
      parentTable: relationTable.tableName || relationTable.tableLabelName || '',
      childTableId: '',
      childTable: '',
      relationComment: '',
      relationDetail: {},
      raw: {},
    };
    setRelationRows((previous) => [nextRow, ...previous]);
    setRelationEditingKey(key);
    setRelationEditingSnapshot({
      row: null,
      relationMapRows: ensureEditableRelationMapRows([]),
    });
    setRelationMapRows(ensureEditableRelationMapRows([]));
    setRelationChildFieldOptions([]);
  }, [message, relationEditingKey, relationTable]);

  const startEditRelation = useCallback(
    async (row: AdminDatabaseRelationRow) => {
      if (relationEditingKey && relationEditingKey !== row.key) {
        void message.warning(adminText('saveOrCancelTheRelationYouAreEditingFirst'));
        return;
      }
      setRelationEditingKey(row.key);
      const nextMapRows = buildRelationMapRows(row.relationDetail);
      setRelationEditingSnapshot({
        row: {
          ...row,
          relationDetail: { ...(row.relationDetail ?? {}) },
          raw: { ...(row.raw ?? {}) },
        },
        relationMapRows: nextMapRows.map((item) => ({
          ...item,
          parentColumn: [...item.parentColumn],
          childColumn: [...item.childColumn],
        })),
      });
      setRelationMapRows(ensureEditableRelationMapRows(nextMapRows));
      setRelationEditorLoading(true);
      try {
        if (row.childTableId) {
          setRelationChildFieldOptions(await loadTableFieldOptions(row.childTableId));
        } else {
          setRelationChildFieldOptions([]);
        }
      } catch (error) {
        setRelationChildFieldOptions([]);
        void message.error(
          error instanceof Error ? error.message : adminText('failedToLoadChildTableFields'),
        );
      } finally {
        setRelationEditorLoading(false);
      }
    },
    [loadTableFieldOptions, message, relationEditingKey],
  );

  const changeRelationChildTable = useCallback(
    async (rowKey: string, tableId: string) => {
      setRelationRows((previous) =>
        previous.map((item) =>
          item.key === rowKey
            ? {
                ...item,
                childTableId: tableId,
                childTable:
                  relationChildTableOptions.find((option) => option.value === tableId)?.label || '',
                relationDetail: {},
              }
            : item,
        ),
      );
      setRelationChildFieldOptions([]);
      setRelationMapRows(ensureEditableRelationMapRows([]));
      if (!tableId) return;
      try {
        setRelationChildFieldOptions(await loadTableFieldOptions(tableId));
      } catch (error) {
        void message.error(
          error instanceof Error ? error.message : adminText('failedToLoadChildTableFields'),
        );
      }
    },
    [loadTableFieldOptions, message, relationChildTableOptions],
  );

  const updateRelationMapRow = useCallback(
    (key: string, patch: Partial<AdminDatabaseRelationMapRow>) => {
      setRelationMapRows((previous) =>
        ensureEditableRelationMapRows(
          previous.map((item) => (item.key === key ? { ...item, ...patch } : item)),
        ),
      );
    },
    [],
  );

  const cancelRelationEdit = useCallback(() => {
    const editingKey = relationEditingKey;
    if (!editingKey) return;
    if (!relationEditingSnapshot?.row) {
      setRelationRows((previous) => previous.filter((item) => item.key !== editingKey));
    } else {
      setRelationRows((previous) =>
        previous.map((item) => (item.key === editingKey ? relationEditingSnapshot.row! : item)),
      );
    }
    setRelationMapRows([]);
    setRelationChildFieldOptions([]);
    setRelationEditingKey('');
    setRelationEditingSnapshot(null);
  }, [relationEditingKey, relationEditingSnapshot]);

  const submitRelationEditor = useCallback(async () => {
    if (!relationTable?.tableId || !relationEditingKey) return;
    const currentRow = relationRows.find((item) => item.key === relationEditingKey);
    if (!currentRow?.relationName.trim()) {
      void message.error(adminText('enterARelationName'));
      return;
    }
    if (!currentRow.childTableId) {
      void message.error(adminText('selectAChildTable'));
      return;
    }
    const validRelationMapRows = relationMapRows.filter(
      (item) => item.parentColumn.length > 0 || item.childColumn.length > 0,
    );
    if (!validRelationMapRows.length) {
      void message.error(adminText('configureAtLeastOneFieldMapping'));
      return;
    }
    const hasInvalidRow = validRelationMapRows.some(
      (item) => item.parentColumn.length === 0 || item.childColumn.length === 0,
    );
    if (hasInvalidRow) {
      void message.error(adminText('someFieldMappingsAreIncomplete'));
      return;
    }
    const hasUnmatchedCount = validRelationMapRows.some(
      (item) => item.parentColumn.length !== item.childColumn.length,
    );
    if (hasUnmatchedCount) {
      void message.error(adminText('parentAndChildFieldsMustHaveAOneToOneMapping'));
      return;
    }
    const duplicateKeys = new Set<string>();
    const hasDuplicate = validRelationMapRows.some((item) => {
      const nextKey = `${item.parentColumn.join(',')}__${item.childColumn.join(',')}`;
      if (duplicateKeys.has(nextKey)) return true;
      duplicateKeys.add(nextKey);
      return false;
    });
    if (hasDuplicate) {
      void message.error(adminText('fieldMappingsContainDuplicates'));
      return;
    }
    const relationDetail = buildRelationDetailPayload(validRelationMapRows);
    setRelationEditorSubmitting(true);
    try {
      const action = currentRow.relationId ? 'updateTableRelation' : 'createTableRelation';
      const childTableLabel =
        relationChildTableOptions.find((item) => item.value === currentRow.childTableId)?.label ||
        currentRow.childTable ||
        '';
      const result = await invoke(action, {
        record: {
          ...(currentRow.raw ?? {}),
          ...(currentRow.relationId ? { relationId: currentRow.relationId } : {}),
          serviceId: relationTable.serviceId,
          parentTableId: relationTable.tableId,
          parentTable: relationTable.tableName,
          relationName: currentRow.relationName,
          childTableId: currentRow.childTableId,
          childTable: childTableLabel,
          relationComment: currentRow.relationComment || '',
          relationDetail,
        },
      });
      if (!result.ok) {
        void message.error(result.reason ?? adminText('saveFailed'));
        return;
      }
      void message.success(result.reason ?? adminText('saved'));
      setRelationEditingKey('');
      setRelationEditingSnapshot(null);
      setRelationMapRows([]);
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
    relationEditingKey,
    relationMapRows,
    relationRows,
    relationTable,
  ]);

  const deleteRelation = useCallback(
    async (row: AdminDatabaseRelationRow) => {
      const result = await invoke('deleteTableRelation', {
        record: { relationId: row.relationId },
      });
      if (!result.ok) {
        void message.error(result.reason ?? adminText('deleteFailed'));
        return;
      }
      void message.success(result.reason ?? adminText('deleted'));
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
        void message.error(result.reason ?? adminText('deleteFailed'));
        return;
      }
      void message.success(result.reason ?? adminText('deleted'));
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
          intent: 'publish',
          dbtype: activeDatabase.serviceType,
          serviceType: activeDatabase.serviceType,
        },
      });
      if (!result.ok) {
        void message.error(result.reason ?? adminText('failedToLoadSqlPreview'));
        return;
      }
      setPublishingTable(row);
      const preview = unwrapPayload(result.data) as {
        fingerprint?: string;
        sql?: string[];
        metadataBefore?: unknown;
        metadataAfter?: unknown;
      };
      if (!preview?.fingerprint || !Array.isArray(preview.sql)) {
        void message.error(adminText('theReleasePreviewIsIncompleteRefreshAndTryAgain'));
        return;
      }
      setPublishFingerprint(preview.fingerprint);
      setPublishSql(
        preview.sql.join('\n') +
          '\n\n元数据变更：\n' +
          JSON.stringify({ before: preview.metadataBefore, after: preview.metadataAfter }, null, 2),
      );
      setPublishPreviewOpen(true);
    },
    [activeDatabase, invoke, message],
  );

  const confirmPublishTable = useCallback(
    async (row: AdminDatabaseTableRow) => {
      if (!activeDatabase) return;
      const result = await invoke('publishTable', {
        record: { ...row, fingerprint: publishFingerprint },
      });
      if (!result.ok) {
        void message.error(result.reason ?? adminText('releaseFailed'));
        return;
      }
      void message.success(result.reason ?? adminText('releasedSuccessfully'));
      setPublishPreviewOpen(false);
      setPublishingTable(null);
      await loadTables(activeDatabase, tableFilters, tablePagination, true);
    },
    [
      activeDatabase,
      invoke,
      loadTables,
      message,
      tableFilters,
      tablePagination,
      publishFingerprint,
    ],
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
        void message.error(result.reason ?? adminText('failedToLoadDatabaseTables'));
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
        void message.error(result.reason ?? adminText('synchronizationFailed'));
        return;
      }
      void message.success(result.reason ?? adminText('synchronized'));
      setRollbackOpen(false);
      await loadTables(activeDatabase, tableFilters, tablePagination, true);
    } finally {
      setRollbackSubmitting(false);
    }
  }, [activeDatabase, invoke, loadTables, message, rollbackForm, tableFilters, tablePagination]);

  const revertSelectedTables = useCallback(async () => {
    if (!activeDatabase?.serviceId || !selectedTableIds.length || selectedTableIds.length > 100) {
      void message.warning(adminText('select1To100Tables'));
      return;
    }
    const result = await invoke('revertTables', {
      record: {
        targets: selectedTableIds.map((draftTableId) => ({
          resourceId: activeDatabase.serviceId,
          draftTableId,
        })),
      },
    });
    if (!result.ok) {
      void message.error(result.reason ?? adminText('failedToPreviewDraftRestoration'));
      return;
    }
    const preview = unwrapPayload(result.data) as Array<{
      canRevert: boolean;
      fingerprint?: string;
    }>;
    if (!Array.isArray(preview)) {
      void message.error(adminText('draftRestorationPreviewIsIncomplete'));
      return;
    }
    const targets = preview.filter((target) => target.canRevert && target.fingerprint);
    modal.confirm({
      title: adminText('restoreTableDraftsTitle', {
        count: targets.length,
        skipped: preview.length - targets.length,
      }),
      width: 800,
      content: (
        <>
          <p>
            {adminText(
              'onlyRestoreDraftsDoNotRunDdlTablesWithoutAReleasedBaselineAndNewDraftOnlyTablesAreKep',
            )}
          </p>
          <pre style={{ maxHeight: 400, overflow: 'auto', whiteSpace: 'pre-wrap' }}>
            {JSON.stringify(preview, null, 2)}
          </pre>
        </>
      ),
      okButtonProps: { disabled: !targets.length },
      onOk: async () => {
        const written = await invoke('revertTables', { record: { targets, execute: true } });
        if (!written.ok) {
          void message.error(written.reason ?? adminText('draftRestorationFailed'));
          throw new Error(written.reason);
        }
        void message.success(adminText('draftsRestored'));
        await loadTables(activeDatabase, tableFilters, tablePagination, true);
      },
    });
  }, [
    activeDatabase,
    selectedTableIds,
    invoke,
    message,
    modal,
    loadTables,
    tableFilters,
    tablePagination,
  ]);

  const publishDatabase = useCallback(async () => {
    if (!activeDatabase?.serviceId || !selectedTableIds.length) {
      void message.warning(adminText('selectTheTablesToReleaseFirst'));
      return;
    }
    if (selectedTableIds.length > 100) {
      void message.warning(adminText('eachBatchSupportsUpTo100Tables'));
      return;
    }
    const targets: Array<{ draftTableId: string; fingerprint: string }> = [];
    const previews: unknown[] = [];
    for (const tableId of selectedTableIds) {
      const result = await invoke('previewTableSql', { record: { tableId, intent: 'publish' } });
      const preview = unwrapPayload(result.data) as { fingerprint?: string; sql?: string[] };
      if (!result.ok || !preview?.fingerprint) {
        void message.error(result.reason ?? adminText('failedToPreviewTheRelease'));
        return;
      }
      targets.push({ draftTableId: tableId, fingerprint: preview.fingerprint });
      previews.push(preview);
    }
    modal.confirm({
      title: adminText('publishSelectedTablesConfirm', { count: targets.length }),
      width: 800,
      content: (
        <pre style={{ maxHeight: 420, overflow: 'auto', whiteSpace: 'pre-wrap' }}>
          {JSON.stringify(previews, null, 2)}
        </pre>
      ),
      onOk: async () => {
        const result = await invoke('publishDatabase', {
          record: { serviceId: activeDatabase.serviceId, targets },
        });
        if (!result.ok) {
          void message.error(result.reason ?? adminText('theReleaseIsIncompleteCheckTheResults'));
          throw new Error(result.reason);
        }
        void message.success(adminText('releaseCompleted'));
        await loadTables(activeDatabase, tableFilters, tablePagination, true);
      },
    });
  }, [
    activeDatabase,
    invoke,
    loadTables,
    message,
    modal,
    selectedTableIds,
    tableFilters,
    tablePagination,
  ]);

  const databaseColumns = useMemo<TableColumnsType<AdminDatabaseRow>>(
    () => [
      {
        title: adminText('name'),
        dataIndex: 'serviceName',
        ellipsis: true,
        render: (value) => value || '-',
      },
      {
        title: adminText('type'),
        dataIndex: 'serviceType',
        ellipsis: true,
        render: (value) => formatServiceType(String(value || '')),
      },
      {
        title: adminText('time'),
        dataIndex: 'createTime',
        ellipsis: true,
        render: (value) => value || '-',
      },
      ...(!isReadOnly
        ? [
            {
              title: adminText('operations'),
              key: 'operation',
              width: 90,
              className: 'admin-table__actions-cell',
              render: (_: unknown, row: AdminDatabaseRow) => (
                <span className="admin-table__actions">
                  <Tooltip title={adminText('editResource')}>
                    <Button
                      size="small"
                      className="admin-icon-button"
                      icon={<Pencil size={14} />}
                      onClick={(event) => {
                        event.stopPropagation();
                        void startEditDatabase(row);
                      }}
                    />
                  </Tooltip>
                  <Tooltip title={adminText('export')}>
                    <Button
                      size="small"
                      className="admin-icon-button"
                      icon={<Download size={14} />}
                      onClick={(event) => {
                        event.stopPropagation();
                        void exportDatabase(row);
                      }}
                    />
                  </Tooltip>
                  <Tooltip title={adminText('deleteResource')}>
                    <span onClick={(event) => event.stopPropagation()}>
                      <Popconfirm
                        title={adminText('deleteDatabaseConfirm', {
                          name: row.serviceName || row.serviceId,
                        })}
                        onConfirm={() => void deleteDatabase(row)}
                      >
                        <Button
                          size="small"
                          danger
                          className="admin-icon-button admin-icon-button--danger"
                          icon={<Trash2 size={14} />}
                        />
                      </Popconfirm>
                    </span>
                  </Tooltip>
                </span>
              ),
            } satisfies TableColumnsType<AdminDatabaseRow>[number],
          ]
        : []),
    ],
    [locale, deleteDatabase, exportDatabase, isReadOnly, startEditDatabase],
  );

  const metadataColumns = useMemo<TableColumnsType<AdminDatabaseTableRow>>(
    () => [
      {
        title: adminText('tableName'),
        dataIndex: 'tableName',
        ellipsis: true,
        render: (value) => value || '-',
      },
      {
        title: adminText('chineseName'),
        dataIndex: 'tableLabelName',
        ellipsis: true,
        render: (value) => value || '-',
      },
      {
        title: adminText('type'),
        dataIndex: 'tableType',
        ellipsis: true,
        render: (value) => formatTableType(String(value || '')),
      },
      {
        title: adminText('status'),
        dataIndex: 'publishStatus',
        ellipsis: true,
        render: (value) => {
          const status = formatPublishStatus(String(value || ''));
          return <Tag color={status.color}>{status.text}</Tag>;
        },
      },
      {
        title: adminText('description'),
        dataIndex: 'tableComment',
        ellipsis: true,
        render: (value) => value || '-',
      },
      {
        title: adminText('modifiedAt'),
        dataIndex: 'lastUpdateTime',
        ellipsis: true,
        render: (value) => value || '-',
      },
      {
        title: adminText('modifiedBy'),
        dataIndex: 'lastUpdator',
        ellipsis: true,
        render: (value) => value || '-',
      },
      {
        title: adminText('operations'),
        key: 'operation',
        fixed: 'right',
        ellipsis: true,
        width: 150,
        className: 'admin-table__actions-cell',
        render: (_, row) => (
          <span className="admin-table__actions">
            <Tooltip title={adminText('editTable')}>
              <Button
                size="small"
                className="admin-icon-button"
                icon={<Pencil size={14} />}
                disabled={metadataActionDisabled}
                onClick={() => void startEditTable(row)}
              />
            </Tooltip>
            <Tooltip title={adminText('refactorTable')}>
              <Button
                size="small"
                className="admin-icon-button"
                icon={<ListRestart size={14} />}
                disabled={metadataActionDisabled}
                onClick={() => void startRebuildTable(row)}
              />
            </Tooltip>
            <Tooltip title={adminText('tableRelations')}>
              <Button
                size="small"
                className="admin-icon-button"
                icon={<Link2 size={14} />}
                disabled={metadataActionDisabled || !row.tableId}
                onClick={() => void openRelationManager(row)}
              />
            </Tooltip>
            <Tooltip title={adminText('publishTable')}>
              <Button
                size="small"
                className="admin-icon-button"
                icon={<Send size={14} />}
                disabled={
                  metadataActionDisabled || !['N', 'W'].includes(String(row.publishStatus || ''))
                }
                onClick={() => void publishTable(row)}
              />
            </Tooltip>
            <Tooltip title={adminText('deleteTable')}>
              <Popconfirm
                title={adminText('deleteTableConfirm', {
                  name: row.tableLabelName || row.tableName,
                })}
                onConfirm={() => void deleteTable(row)}
              >
                <Button
                  size="small"
                  danger
                  className="admin-icon-button admin-icon-button--danger"
                  icon={<Trash2 size={14} />}
                  disabled={metadataActionDisabled || row.publishStatus !== 'N'}
                />
              </Popconfirm>
            </Tooltip>
          </span>
        ),
      },
    ],
    [
      locale,
      deleteTable,
      metadataActionDisabled,
      openRelationManager,
      publishTable,
      startEditTable,
      startRebuildTable,
    ],
  );

  const newTableColumnColumns = useMemo<TableColumnsType<AdminDatabaseColumnRow>>(
    () => [
      {
        title: '',
        key: 'sort',
        width: 36,
        className: 'admin-table__drag-cell',
        render: () => null,
      },
      {
        title: adminText('chineseName'),
        dataIndex: 'fieldLabelName',
        ellipsis: true,
        render: (value, row) => (
          <Input
            size="small"
            value={value}
            onChange={(event) =>
              updateDesignerColumn(row.key, { fieldLabelName: getAdminInputEventValue(event) })
            }
          />
        ),
      },
      {
        title: adminText('fieldName'),
        dataIndex: 'columnName',
        ellipsis: true,
        render: (value, row) => (
          <Input
            size="small"
            value={value}
            onChange={(event) =>
              updateDesignerColumn(row.key, { columnName: getAdminInputEventValue(event) })
            }
          />
        ),
      },
      {
        title: adminText('type'),
        dataIndex: 'fieldType',
        ellipsis: true,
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
        title: adminText('length'),
        dataIndex: 'maxLength',
        ellipsis: true,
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
        title: adminText('precision'),
        dataIndex: 'scale',
        ellipsis: true,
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
        title: adminText('required'),
        dataIndex: 'mandatory',
        ellipsis: true,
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
        title: adminText('primaryKey'),
        dataIndex: 'primaryKey',
        ellipsis: true,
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
        title: adminText('description'),
        dataIndex: 'columnComment',
        ellipsis: true,
        render: (value, row) => (
          <Input
            size="small"
            value={value}
            onChange={(event) =>
              updateDesignerColumn(row.key, { columnComment: getAdminInputEventValue(event) })
            }
          />
        ),
      },
      {
        title: adminText('operations'),
        key: 'operation',
        ellipsis: true,
        width: 50,
        className: 'admin-table__actions-cell',
        render: (_, row) => (
          <Tooltip title={adminText('deleteField')}>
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
    [locale, pluginContext, removeDesignerColumn, updateDesignerColumn],
  );

  const editTableColumnColumns = useMemo<TableColumnsType<AdminDatabaseColumnRow>>(
    () => [
      {
        title: adminText('fieldName'),
        dataIndex: 'columnName',
        ellipsis: true,
        render: (value) => value || '-',
      },
      {
        title: adminText('chineseName'),
        dataIndex: 'fieldLabelName',
        ellipsis: true,
        render: (value) => value || '-',
      },
      {
        title: adminText('type'),
        dataIndex: 'fieldType',
        ellipsis: true,
        render: (value) => getFieldTypeLabel(fieldTypeLabels, value) ?? value ?? '-',
      },
      {
        title: adminText('length'),
        dataIndex: 'maxLength',
        ellipsis: true,
        render: (value) => value ?? '-',
      },
      {
        title: adminText('precision'),
        dataIndex: 'scale',
        ellipsis: true,
        render: (value) => value ?? '-',
      },
      {
        title: adminText('required'),
        dataIndex: 'mandatory',
        ellipsis: true,
        align: 'center',
        render: (value) =>
          value ? (
            <span className="admin-dictionary-detail-table__status-value">
              <Check size={14} />
            </span>
          ) : (
            '-'
          ),
      },
      {
        title: adminText('primaryKey'),
        dataIndex: 'primaryKey',
        ellipsis: true,
        align: 'center',
        render: (value) =>
          value ? (
            <span className="admin-dictionary-detail-table__status-value">
              <Check size={14} />
            </span>
          ) : (
            '-'
          ),
      },
      {
        title: adminText('description'),
        dataIndex: 'columnComment',
        ellipsis: true,
        render: (value) => value || '-',
      },
      {
        title: adminText('operations'),
        key: 'operation',
        ellipsis: true,
        width: 50,
        className: 'admin-table__actions-cell',
        render: (_: unknown, row: AdminDatabaseColumnRow) => (
          <Tooltip title={adminText('editField')}>
            <Button
              size="small"
              className="admin-icon-button"
              icon={<Pencil size={14} />}
              onClick={() => openSingleFieldUpdate(row)}
            />
          </Tooltip>
        ),
      } satisfies TableColumnsType<AdminDatabaseColumnRow>[number],
    ],
    [locale, fieldTypeLabels, openSingleFieldUpdate],
  );

  const relationColumns = useMemo<TableColumnsType<AdminDatabaseRelationRow>>(
    () => [
      {
        title: adminText('name'),
        dataIndex: 'relationName',
        ellipsis: true,
        render: (value, row) => {
          const isEditing = row.key === relationEditingKey;
          if (isEditing) {
            return (
              <Input
                size="small"
                value={value}
                onClick={(event) => event.stopPropagation()}
                onChange={(event) =>
                  setRelationRows((previous) =>
                    previous.map((item) =>
                      item.key === row.key
                        ? { ...item, relationName: getAdminInputEventValue(event) }
                        : item,
                    ),
                  )
                }
              />
            );
          }
          return value || '-';
        },
      },
      {
        title: adminText('parentChildTable'),
        dataIndex: 'childTable',
        ellipsis: true,
        render: (value, row) => {
          const isEditing = row.key === relationEditingKey;
          if (isEditing) {
            return (
              <div
                onClick={(event) => event.stopPropagation()}
                style={{ display: 'flex', flexDirection: 'column', gap: 4 }}
              >
                <div>
                  {adminText('parentTableLabel', {
                    name: row.parentTable || row.parentTableId || '-',
                  })}
                </div>
                <div style={{ display: 'flex', alignItems: 'center' }}>
                  <span>{adminText('childTable')}</span>
                  <Select
                    size="small"
                    value={row.childTableId || undefined}
                    options={relationChildTableOptions}
                    popupMatchSelectWidth={false}
                    showSearch
                    optionFilterProp="label"
                    style={{ flex: 1, minWidth: 0 }}
                    onChange={(nextValue) =>
                      void changeRelationChildTable(row.key, String(nextValue ?? ''))
                    }
                  />
                </div>
              </div>
            );
          }
          return (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
              <div>
                {adminText('parentTableLabel', {
                  name: row.parentTable || row.parentTableId || '-',
                })}
              </div>
              <div>{adminText('childTableLabel', { name: value || row.childTableId || '-' })}</div>
            </div>
          );
        },
      },
      {
        title: adminText('mapping'),
        dataIndex: 'relationDetail',
        ellipsis: true,
        render: (value, row) => {
          const isEditing = row.key === relationEditingKey;
          if (isEditing) {
            return (
              <div
                style={{ display: 'flex', flexDirection: 'column', gap: 4 }}
                onClick={(event) => event.stopPropagation()}
              >
                <Select
                  mode="multiple"
                  size="small"
                  value={relationMapRows[0]?.parentColumn ?? []}
                  options={relationParentFieldOptions}
                  popupMatchSelectWidth={false}
                  style={{ height: '100%' }}
                  onChange={(nextValue) =>
                    updateRelationMapRow('relation-map-1', {
                      parentColumn: Array.isArray(nextValue) ? nextValue.map(String) : [],
                    })
                  }
                />
                <Select
                  mode="multiple"
                  size="small"
                  value={relationMapRows[0]?.childColumn ?? []}
                  options={relationChildFieldOptions}
                  popupMatchSelectWidth={false}
                  style={{ height: '100%' }}
                  onChange={(nextValue) =>
                    updateRelationMapRow('relation-map-1', {
                      childColumn: Array.isArray(nextValue) ? nextValue.map(String) : [],
                    })
                  }
                />
              </div>
            );
          }
          return isRecord(value)
            ? Object.entries(value)
                .map(
                  ([key, nextValue]) =>
                    `${formatRelationColumns(key)} > ${formatRelationColumns(String(nextValue))}`,
                )
                .join('；')
            : '-';
        },
      },
      {
        title: adminText('description'),
        dataIndex: 'relationComment',
        ellipsis: true,
        render: (value, row) => {
          const isEditing = row.key === relationEditingKey;
          if (isEditing) {
            return (
              <Input
                size="small"
                value={value}
                onClick={(event) => event.stopPropagation()}
                onChange={(event) =>
                  setRelationRows((previous) =>
                    previous.map((item) =>
                      item.key === row.key
                        ? { ...item, relationComment: getAdminInputEventValue(event) }
                        : item,
                    ),
                  )
                }
              />
            );
          }
          return value || '-';
        },
      },
      {
        title: adminText('operations'),
        key: 'operation',
        ellipsis: true,
        width: 70,
        className: 'admin-table__actions-cell',
        render: (_: unknown, row: AdminDatabaseRelationRow) => {
          const isEditing = row.key === relationEditingKey;
          const rowDisabled =
            relationEditorSubmitting || (Boolean(relationEditingKey) && !isEditing);
          return (
            <span className="admin-table__actions">
              {isEditing ? (
                <>
                  <Tooltip title={adminText('saveRelation')}>
                    <Button
                      size="small"
                      className="admin-icon-button"
                      icon={<Check size={14} />}
                      disabled={relationEditorSubmitting}
                      onClick={(event) => {
                        event.stopPropagation();
                        void submitRelationEditor();
                      }}
                    />
                  </Tooltip>
                  <Tooltip title={adminText('cancelEditing')}>
                    <Button
                      size="small"
                      className="admin-icon-button admin-icon-button--danger"
                      icon={<X size={14} />}
                      disabled={relationEditorSubmitting}
                      onClick={(event) => {
                        event.stopPropagation();
                        cancelRelationEdit();
                      }}
                    />
                  </Tooltip>
                </>
              ) : (
                <>
                  <Tooltip title={adminText('editRelationship')}>
                    <Button
                      size="small"
                      className="admin-icon-button"
                      icon={<Pencil size={14} />}
                      disabled={rowDisabled}
                      onClick={(event) => {
                        event.stopPropagation();
                        void startEditRelation(row);
                      }}
                    />
                  </Tooltip>
                  <Tooltip title={adminText('deleteRelationship')}>
                    <Popconfirm
                      title={adminText('deleteRelationshipConfirm', {
                        name: row.relationName || row.relationId,
                      })}
                      onConfirm={() => void deleteRelation(row)}
                    >
                      <Button
                        size="small"
                        danger
                        className="admin-icon-button admin-icon-button--danger"
                        icon={<Trash2 size={14} />}
                        disabled={rowDisabled}
                      />
                    </Popconfirm>
                  </Tooltip>
                </>
              )}
            </span>
          );
        },
      } satisfies TableColumnsType<AdminDatabaseRelationRow>[number],
    ],
    [
      locale,
      cancelRelationEdit,
      changeRelationChildTable,
      deleteRelation,
      relationChildFieldOptions,
      relationChildTableOptions,
      relationEditingKey,
      relationMapRows,
      relationParentFieldOptions,
      setRelationRows,
      startEditRelation,
      submitRelationEditor,
      updateRelationMapRow,
    ],
  );

  const designerIndexColumns = useMemo<TableColumnsType<AdminDatabaseIndexRow>>(
    () => [
      {
        title: adminText('indexName'),
        dataIndex: 'indexName',
        ellipsis: true,
        render: (value, row) => (
          <Input
            size="small"
            value={value}
            onChange={(event) =>
              updateDesignerIndex(row.key, { indexName: getAdminInputEventValue(event) })
            }
          />
        ),
      },
      {
        title: adminText('indexFields'),
        dataIndex: 'indexFields',
        ellipsis: true,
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
        title: adminText('type'),
        dataIndex: 'indexType',
        ellipsis: true,
        render: (value, row) => (
          <Select
            size="small"
            value={value}
            options={INDEX_TYPE_OPTIONS.map((option) => ({ ...option }))}
            popupMatchSelectWidth={false}
            showSearch
            optionFilterProp="label"
            onChange={(nextValue) => updateDesignerIndex(row.key, { indexType: nextValue })}
          />
        ),
      },
      {
        title: adminText('description'),
        dataIndex: 'indexComment',
        ellipsis: true,
        render: (value, row) => (
          <Input
            size="small"
            value={value}
            onChange={(event) =>
              updateDesignerIndex(row.key, { indexComment: getAdminInputEventValue(event) })
            }
          />
        ),
      },
      {
        title: adminText('operations'),
        key: 'operation',
        ellipsis: true,
        width: 50,
        className: 'admin-table__actions-cell',
        render: (_, row) => (
          <Tooltip title={adminText('deleteIndex')}>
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
    [locale, removeDesignerIndex, tableDesignerColumns, updateDesignerIndex],
  );

  useEffect(() => {
    const viewKey = listScopeKey;
    if (initializedListViewKeyRef.current === viewKey) return;
    initializedListViewKeyRef.current = viewKey;
    setRows([]);
    setTotal(0);
    setListError('');
    setActiveDatabase(null);
    setMetadataReady(false);
    setEditingKey('');
    setTableRows([]);
    setSelectedTableRows([]);
    tableRequestIdRef.current += 1;
    void loadList(filters, pagination);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [listScopeKey]);

  useEffect(() => {
    if (isReadOnly) {
      setTableRows([]);
      setSelectedTableRows([]);
      setTableTotal(0);
      return;
    }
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
  }, [editingKey, isReadOnly, openDatabase, rows, selectedDatabase]);

  useEffect(() => {
    if (isReadOnly) {
      return;
    }
    if (!selectedDatabase || editingKey) {
      return;
    }
    databaseForm.setFieldsValue({ [selectedDatabase.key]: buildDatabaseValues(selectedDatabase) });
  }, [databaseForm, editingKey, isReadOnly, selectedDatabase]);

  const listPanel = (
    <div className="admin-catalog-list">
      <div className="admin-section-title">
        <span>{adminText('database')}</span>
        {isReadOnly ? null : (
          <div className="admin-menu-tools">
            <Tooltip title={adminText('addResource')}>
              <Button
                size="small"
                className="admin-icon-button"
                icon={<Plus size={14} />}
                onClick={startCreateDatabase}
              />
            </Tooltip>
          </div>
        )}
      </div>
      <div className="admin-params-list">
        <Input
          allowClear
          size="small"
          placeholder={adminText('searchName')}
          value={filtersDraft.serviceName}
          onChange={(event) =>
            setFiltersDraft((previous) => ({
              ...previous,
              serviceName: getAdminInputEventValue(event),
            }))
          }
          onPressEnter={applyFilters}
        />
        <Select
          allowClear
          size="small"
          placeholder={adminText('type')}
          options={SERVICE_TYPE_OPTIONS.map((option) => ({ ...option }))}
          value={filtersDraft.serviceType || undefined}
          popupMatchSelectWidth={false}
          onChange={(value) =>
            setFiltersDraft((previous) => ({ ...previous, serviceType: String(value ?? '') }))
          }
        />
        <div className="admin-params__actions">
          <Button
            size="small"
            type="primary"
            className="admin-icon-button"
            icon={<Search size={14} />}
            onClick={applyFilters}
          >
            {adminText('search')}
          </Button>
          <Button
            size="small"
            className="admin-icon-button"
            icon={<RotateCcw size={14} />}
            onClick={resetFilters}
          >
            {adminText('reset')}
          </Button>
        </div>
      </div>

      {selectionMode && selectionAction ? (
        <div style={{ padding: '0 10px 8px', flexShrink: 0 }}>{selectionAction}</div>
      ) : null}

      {listError && <Alert type="error" showIcon title={listError} />}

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
            className="admin-table--compact"
            size="small"
            rowKey="key"
            rowClassName={(row) =>
              !isCreatingDatabase && row.key === selectedDatabase?.key
                ? 'admin-table__row--selected'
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
            locale={{
              emptyText: loading
                ? adminText('loading')
                : listError || adminText('noDataOrServices'),
            }}
          />
        )}
      </AdminPaginatedBlock>
    </div>
  );

  return (
    <section className="admin-page admin-management-page">
      {isReadOnly || !metadataDatabase ? (
        listPanel
      ) : (
        <ResizableSplitPane defaultLeftWidth={600}>
          {listPanel}
          <section className="admin-detail-panel">
            <div className="admin-detail-summary">
              {selectedDatabase ? (
                <div className="admin-detail-summary__line">
                  <span className="admin-detail-summary__title">
                    {adminText('metadata')}
                    {selectedDatabase.serviceName ||
                      selectedDatabase.serviceId ||
                      adminText('unnamedResource')}
                  </span>
                  {selectedDatabase.serviceDesc ? (
                    <span className="admin-detail-summary__description">
                      {selectedDatabase.serviceDesc}
                    </span>
                  ) : null}
                  <div className="admin-detail-summary__tools">
                    <Tooltip title={adminText('newTable')}>
                      <Button
                        size="small"
                        className="admin-icon-button"
                        icon={<Plus size={14} />}
                        disabled={metadataActionDisabled}
                        onClick={startCreateTable}
                      />
                    </Tooltip>
                    <Tooltip title={adminText('addFieldsInBulk')}>
                      <Button
                        size="small"
                        className="admin-icon-button"
                        icon={<CirclePlus size={14} />}
                        disabled={metadataActionDisabled}
                        onClick={() => setBatchFieldCreateOpen(true)}
                      />
                    </Tooltip>
                    <Tooltip title={adminText('editFieldsInBulk')}>
                      <Button
                        size="small"
                        className="admin-icon-button"
                        icon={<SquarePen size={14} />}
                        disabled={metadataActionDisabled}
                        onClick={() => {
                          setFieldUpdateSource(null);
                          batchFieldUpdateForm.resetFields();
                          setBatchFieldUpdateOpen(true);
                        }}
                      />
                    </Tooltip>
                    <Tooltip title={adminText('editTablePropertiesInBulk')}>
                      <Button
                        size="small"
                        className="admin-icon-button"
                        icon={<Pencil size={14} />}
                        disabled={metadataActionDisabled}
                        onClick={() => setBatchAttrOpen(true)}
                      />
                    </Tooltip>
                    <Button
                      size="small"
                      disabled={metadataActionDisabled || !selectedTableIds.length}
                      onClick={() => void revertSelectedTables()}
                    >
                      {adminText('revertChanges')}
                    </Button>
                    <Tooltip title={adminText('previewAndReleaseSelectedTables')}>
                      <Button
                        size="small"
                        className="admin-icon-button"
                        icon={<Send size={14} />}
                        onClick={() => void publishDatabase()}
                        disabled={metadataActionDisabled || !selectedTableIds.length}
                      />
                    </Tooltip>
                    <Tooltip title={adminText('reverseEngineer')}>
                      <Button
                        size="small"
                        className="admin-icon-button"
                        icon={<Undo2 size={14} />}
                        disabled={metadataActionDisabled}
                        onClick={() => void openRollback()}
                      />
                    </Tooltip>
                    <Tooltip title={adminText('deleteFieldsInBulk')}>
                      <Button
                        size="small"
                        danger
                        className="admin-icon-button admin-icon-button--danger"
                        icon={<Trash2 size={14} />}
                        disabled={metadataActionDisabled}
                        onClick={() => setBatchFieldRemoveOpen(true)}
                      />
                    </Tooltip>
                  </div>
                </div>
              ) : (
                <span className="admin-detail-summary__empty">
                  {adminText('selectAResourceOnTheLeft')}
                </span>
              )}
            </div>

            {selectedDatabase ? (
              <div className="admin-detail-content" style={{ padding: 0, gap: 0 }}>
                <div className="admin-params-list">
                  <Input
                    allowClear
                    size="small"
                    placeholder={adminText('searchByTableNameOrChineseName')}
                    value={tableFiltersDraft.likeTableNameOrLabel}
                    disabled={!metadataDatabase}
                    onChange={(event) =>
                      setTableFiltersDraft((previous) => ({
                        ...previous,
                        likeTableNameOrLabel: getAdminInputEventValue(event),
                      }))
                    }
                    onPressEnter={applyTableFilters}
                  />
                  <Select
                    allowClear
                    size="small"
                    placeholder={adminText('type')}
                    options={TABLE_TYPE_OPTIONS.map((option) => ({ ...option }))}
                    value={tableFiltersDraft.tableType || undefined}
                    disabled={!metadataDatabase}
                    onChange={(value) =>
                      setTableFiltersDraft((previous) => ({ ...previous, tableType: value ?? '' }))
                    }
                  />
                  <Select
                    allowClear
                    size="small"
                    placeholder={adminText('status')}
                    options={TABLE_STATUS_OPTIONS.map((option) => ({ ...option }))}
                    value={tableFiltersDraft.publishStatus || undefined}
                    disabled={!metadataDatabase}
                    onChange={(value) =>
                      setTableFiltersDraft((previous) => ({
                        ...previous,
                        publishStatus: value ?? '',
                      }))
                    }
                  />
                  <div className="admin-params__actions">
                    <Button
                      size="small"
                      type="primary"
                      className="admin-icon-button"
                      icon={<Search size={14} />}
                      disabled={!metadataDatabase}
                      onClick={applyTableFilters}
                    >
                      {adminText('search')}
                    </Button>
                    <Button
                      size="small"
                      className="admin-icon-button"
                      icon={<RotateCcw size={14} />}
                      disabled={!metadataDatabase}
                      onClick={resetTableFilters}
                    >
                      {adminText('reset')}
                    </Button>
                  </div>
                </div>
                <AdminPaginatedBlock
                  paginationState={tablePagination}
                  total={tableTotal}
                  onPageChange={(nextPagination) => {
                    if (metadataActionDisabled) {
                      void message.warning(adminText('saveOrCancelTheCurrentEditFirst'));
                      return;
                    }
                    setTablePagination(nextPagination);
                    void loadTables(
                      metadataDatabase ?? undefined,
                      tableFilters,
                      nextPagination,
                      true,
                    );
                  }}
                >
                  {(paginationConfig) =>
                    metadataDatabase ? (
                      <Table<AdminDatabaseTableRow>
                        className="admin-table--compact"
                        size="small"
                        rowKey="key"
                        rowSelection={{
                          selectedRowKeys: selectedTableRows.map((item) => item.key),
                          getCheckboxProps: () => ({ disabled: metadataActionDisabled }),
                          onChange: (_keys: React.Key[], nextRows: AdminDatabaseTableRow[]) => {
                            if (metadataActionDisabled) return;
                            setSelectedTableRows(nextRows);
                          },
                        }}
                        columns={metadataColumns}
                        dataSource={tableRows}
                        loading={tableLoading}
                        pagination={paginationConfig}
                        tableLayout="fixed"
                        scroll={{ y: '100%' }}
                        locale={{
                          emptyText: tableLoading
                            ? adminText('loading')
                            : adminText('noMetadataTables'),
                        }}
                      />
                    ) : (
                      <Empty description={adminText('selectAResourceFirst')} />
                    )
                  }
                </AdminPaginatedBlock>
              </div>
            ) : (
              <div className="admin-empty">{adminText('noResources')}</div>
            )}
          </section>
        </ResizableSplitPane>
      )}

      <Modal
        title={isCreatingDatabase ? adminText('newResource') : adminText('editResource')}
        open={Boolean(editingKey)}
        centered
        width={700}
        mask={{ closable: false }}
        destroyOnHidden
        onCancel={cancelDatabaseEdit}
        footer={[
          ...((currentDatabaseType ?? currentDatabase?.serviceType) === 'D'
            ? [
                <Button
                  key="test"
                  disabled={!currentDatabase}
                  onClick={() => currentDatabase && void testDatabase(currentDatabase)}
                >
                  {adminText('testConnection')}
                </Button>,
              ]
            : []),
          <Button key="cancel" onClick={cancelDatabaseEdit}>
            {adminText('cancel')}
          </Button>,
          <Button
            key="submit"
            type="primary"
            onClick={() => currentDatabase && void saveDatabase(currentDatabase)}
          >
            {adminText('confirm')}
          </Button>,
        ]}
      >
        {currentDatabase ? (
          <Form
            form={databaseForm}
            className="admin-modal-form admin-modal-form--two-column"
            labelCol={{ span: 4 }}
          >
            <Form.Item
              name={[currentDatabaseKey, 'serviceType']}
              label={adminText('type')}
              rules={[{ required: true, message: adminText('selectAType') }]}
            >
              <Select
                className="admin-form__control admin-form__control--select"
                options={SERVICE_TYPE_OPTIONS.map((option) => ({ ...option }))}
                popupMatchSelectWidth={false}
                placeholder={adminText('selectAType')}
              />
            </Form.Item>
            <Form.Item
              name={[currentDatabaseKey, 'serviceName']}
              label={adminText('name')}
              rules={[{ required: true, message: adminText('enterAName') }]}
            >
              <Input
                className="admin-form__control admin-form__control--input"
                placeholder={adminText('enterAName')}
              />
            </Form.Item>
            <Form.Item
              name={[currentDatabaseKey, 'serviceUrl']}
              label="URL"
              labelCol={{ span: 2 }}
              className="admin-modal-form__span-2"
              rules={[{ required: true, message: adminText('enterAUrl') }]}
            >
              <Input
                className="admin-form__control admin-form__control--input"
                placeholder={adminText('enterAUrl')}
                suffix={
                  currentDatabaseType === 'D' ? (
                    <Button
                      type="link"
                      size="small"
                      onClick={() => openUrlBuilder(currentDatabase)}
                    >
                      {adminText('configureUrl')}
                    </Button>
                  ) : currentDatabaseType === 'H' ? (
                    <Button
                      type="link"
                      size="small"
                      onClick={() => currentDatabase && void fetchSoapNamespace(currentDatabase)}
                    >
                      {adminText('useAsASoapService')}
                    </Button>
                  ) : null
                }
              />
            </Form.Item>
            <Form.Item name={[currentDatabaseKey, 'username']} label={adminText('user')}>
              <Input
                className="admin-form__control admin-form__control--input"
                placeholder={adminText('enterAUser')}
              />
            </Form.Item>
            <Form.Item name={[currentDatabaseKey, 'password']} label={adminText('password')}>
              <Input.Password
                className="admin-form__control admin-form__control--input"
                placeholder={adminText('enterAPassword')}
              />
            </Form.Item>
            <Form.Item
              name={[currentDatabaseKey, 'serviceDesc']}
              label={adminText('description')}
              labelCol={{ span: 2 }}
              className="admin-modal-form__span-2"
            >
              <Input.TextArea
                className="admin-form__control admin-form__control--textarea"
                rows={3}
                placeholder={adminText('enterADescription')}
              />
            </Form.Item>
            <div className="admin-form__params admin-modal-form__span-2">
              <Form.List name={[currentDatabaseKey, 'extProps']}>
                {(fields, { add, remove }) => (
                  <>
                    <div className="admin-form__params-header">
                      <span>{adminText('extendedProperties')}</span>
                      <Button
                        size="small"
                        type="text"
                        className="admin-icon-button"
                        icon={<Plus size={14} />}
                        onClick={() => add({ key: undefined, value: '' })}
                      />
                    </div>
                    <div className="admin-form__param-form">
                      {fields.map((field) => (
                        <div key={field.key} className="admin-form__param-row">
                          <Form.Item name={[field.name, 'key']} noStyle>
                            <Select
                              className="admin-form__control admin-form__control--select"
                              allowClear
                              options={DATABASE_EXT_PROP_OPTIONS.map((option) => ({ ...option }))}
                              popupMatchSelectWidth={false}
                              placeholder={adminText('selectAProperty')}
                            />
                          </Form.Item>
                          <Form.Item name={[field.name, 'value']} noStyle>
                            <Input
                              className="admin-form__control admin-form__control--input"
                              placeholder={adminText('enterAPropertyValue')}
                            />
                          </Form.Item>
                          <Button
                            size="small"
                            danger
                            type="text"
                            icon={<Trash2 size={14} />}
                            onClick={() => remove(field.name)}
                          />
                        </div>
                      ))}
                    </div>
                  </>
                )}
              </Form.List>
            </div>
          </Form>
        ) : null}
      </Modal>

      <Modal
        title={buildMetadataModalTitle(
          tableDesignerMode === 'rebuild' ? adminText('refactorTable') : adminText('newTable'),
        )}
        open={tableDesignerOpen && tableDesignerMode !== 'edit'}
        centered
        width="90vw"
        mask={{ closable: false }}
        confirmLoading={tableDesignerSubmitting}
        onOk={() => void submitTableDesigner()}
        onCancel={() => {
          setTableDesignerOpen(false);
          setTableDesignerMode('create');
          setTableDesignerSource(null);
          setTableDesignerColumns([]);
          setTableDesignerIndexes([]);
          resetTableDesignerDdlPreview();
          tableDesignerForm.resetFields();
          setTableSqlImportOpen(false);
          setTableSqlValue('');
        }}
      >
        <ResizableSplitPane defaultLeftWidth={400}>
          <Form form={tableDesignerForm} labelCol={{ span: 4 }} className="admin-modal-form">
            <Form.Item name="tableType" hidden>
              <Input />
            </Form.Item>
            <Form.Item name="viewSql" hidden>
              <Input />
            </Form.Item>
            <Form.Item
              name="tableLabelName"
              label={adminText('chineseName')}
              rules={[{ required: true, message: adminText('enterAChineseName') }]}
            >
              <Input />
            </Form.Item>
            <Form.Item
              name="tableName"
              label={adminText('tableName')}
              rules={[{ required: true, message: adminText('enterATableName') }]}
            >
              <Input />
            </Form.Item>
            <Form.Item name="tableComment" label={adminText('description')}>
              <Input.TextArea rows={5} />
            </Form.Item>
          </Form>
          <Tabs
            activeKey={tableDesignerTab}
            tabBarExtraContent={
              tableDesignerTab === 'fields' ? (
                <div className="admin-menu-tools">
                  <Tooltip title={adminText('addField')}>
                    <Button
                      size="small"
                      className="admin-icon-button"
                      icon={<Plus size={14} />}
                      onClick={addDesignerColumn}
                    />
                  </Tooltip>
                  <MonacoDialog
                    open={tableSqlImportOpen}
                    onOpenChange={(open) => {
                      setTableSqlImportOpen(open);
                      if (!open) {
                        setTableSqlValue('');
                      }
                    }}
                    title={adminText('importFieldsFromSql')}
                    value={tableSqlValue}
                    language="sql"
                    onChange={setTableSqlValue}
                    onConfirm={async (value) => {
                      await importDesignerColumnsFromSql(value);
                    }}
                    trigger={({ openDialog }) => (
                      <Tooltip title={adminText('importFieldsFromSql')}>
                        <Button
                          size="small"
                          className="admin-icon-button"
                          icon={<CodeXml size={14} />}
                          loading={tableSqlImportLoading}
                          onClick={openDialog}
                        />
                      </Tooltip>
                    )}
                  />
                </div>
              ) : tableDesignerTab === 'indexes' ? (
                <div className="admin-menu-tools">
                  <Tooltip title={adminText('addIndex')}>
                    <Button
                      size="small"
                      className="admin-icon-button"
                      icon={<Plus size={14} />}
                      onClick={addDesignerIndex}
                    />
                  </Tooltip>
                </div>
              ) : null
            }
            onChange={setTableDesignerTab}
            items={[
              {
                key: 'fields',
                label: adminText('fieldDetails'),
                children: (
                  <DndContext
                    sensors={columnDragSensors}
                    collisionDetection={closestCenter}
                    onDragEnd={handleDesignerColumnDragEnd}
                  >
                    <SortableContext
                      items={tableDesignerColumns.map((item) => item.key)}
                      strategy={verticalListSortingStrategy}
                    >
                      <Table<AdminDatabaseColumnRow>
                        className="admin-table--compact"
                        size="small"
                        rowKey="key"
                        columns={newTableColumnColumns}
                        dataSource={tableDesignerColumns}
                        loading={tableDesignerLoading}
                        pagination={false}
                        tableLayout="fixed"
                        components={{ body: { row: SortableColumnRow } }}
                        locale={{
                          emptyText: tableDesignerLoading
                            ? adminText('loading')
                            : adminText('noFields'),
                        }}
                      />
                    </SortableContext>
                  </DndContext>
                ),
              },
              {
                key: 'indexes',
                label: adminText('indexes'),
                children: (
                  <Table<AdminDatabaseIndexRow>
                    className="admin-table--compact"
                    size="small"
                    rowKey="key"
                    columns={designerIndexColumns}
                    dataSource={tableDesignerIndexes}
                    pagination={false}
                    tableLayout="fixed"
                    locale={{ emptyText: adminText('noIndexes') }}
                  />
                ),
              },
              {
                key: 'ddl',
                label: 'DDL',
                disabled: tableDesignerMode === 'create',
                children: (
                  <>
                    <Alert
                      type="info"
                      message={adminText('sqlPreviewUsesSavedDraftsAndExcludesUnsavedChanges')}
                      style={{ marginBottom: 10 }}
                    />
                    <Radio.Group
                      value={tableDesignerDdlType}
                      style={{ marginBottom: 10 }}
                      options={tableDesignerDdlTypeOptions}
                      disabled={tableDesignerDdlLoading}
                      onChange={(event) => setTableDesignerDdlType(getAdminInputEventValue(event))}
                    />
                    {tableDesignerDdlLoading ? (
                      <Alert type="info" message={adminText('loadingSqlPreview')} />
                    ) : tableDesignerDdlError ? (
                      <Alert type="error" message={tableDesignerDdlError} />
                    ) : tableDesignerDdlPreview === '' ? (
                      <Alert
                        type="info"
                        message={adminText('noSqlIsPendingReleaseThereAreNoStructuralChanges')}
                      />
                    ) : tableDesignerDdlPreview !== null ? (
                      <MonacoContent
                        value={tableDesignerDdlPreview}
                        language="sql"
                        height={420}
                        readOnly
                      />
                    ) : null}
                  </>
                ),
              },
            ]}
          />
        </ResizableSplitPane>
      </Modal>

      <Modal
        title={buildMetadataModalTitle(adminText('editTableLabel'))}
        open={tableDesignerOpen && tableDesignerMode === 'edit'}
        centered
        width="90vw"
        mask={{ closable: false }}
        confirmLoading={tableDesignerSubmitting}
        onOk={() => void submitTableDesigner()}
        onCancel={() => {
          setTableDesignerOpen(false);
          setTableDesignerMode('create');
          setTableDesignerSource(null);
          setTableDesignerColumns([]);
          setTableDesignerIndexes([]);
          resetTableDesignerDdlPreview();
          tableDesignerForm.resetFields();
          setTableSqlImportOpen(false);
          setTableSqlValue('');
        }}
      >
        <ResizableSplitPane defaultLeftWidth={400}>
          <Form form={tableDesignerForm} labelCol={{ span: 6 }} className="admin-modal-form">
            <Form.Item name="tableType" hidden>
              <Input />
            </Form.Item>
            <Form.Item name="viewSql" hidden>
              <Input />
            </Form.Item>
            <Form.Item
              name="tableName"
              label={adminText('tableName')}
              rules={[{ required: true, message: adminText('enterATableName') }]}
            >
              <Input readOnly />
            </Form.Item>
            <Form.Item
              name="tableLabelName"
              label={adminText('chineseName')}
              rules={[{ required: true, message: adminText('enterAChineseName') }]}
            >
              <Input />
            </Form.Item>
            <Form.Item name="deleteTagField" label={adminText('softDeleteMarker')}>
              <Input />
            </Form.Item>
            <Form.Item name="checkVersionField" label={adminText('versionUpdateMarker')}>
              <Input />
            </Form.Item>
            <Form.Item
              name="fulltextSearch"
              label={adminText('fullTextSearch')}
              valuePropName="checked"
            >
              <Switch />
            </Form.Item>
            <Form.Item
              name="writeOptLog"
              label={adminText('operationLogs')}
              valuePropName="checked"
            >
              <Switch />
            </Form.Item>
            <Form.Item name="tableComment" label={adminText('description')}>
              <Input.TextArea rows={3} />
            </Form.Item>
          </Form>
          <Table<AdminDatabaseColumnRow>
            className="admin-table--compact"
            size="small"
            rowKey="key"
            columns={editTableColumnColumns}
            dataSource={tableDesignerColumns}
            loading={tableDesignerLoading}
            pagination={false}
            tableLayout="fixed"
            locale={{
              emptyText: tableDesignerLoading ? adminText('loading') : adminText('noFields'),
            }}
          />
        </ResizableSplitPane>
      </Modal>

      <Modal
        title={buildMetadataModalTitle(adminText('editTablePropertiesInBulk'))}
        open={batchAttrOpen}
        centered
        mask={{ closable: false }}
        confirmLoading={batchSubmitting}
        onOk={() => void submitBatchTableAttrs()}
        onCancel={() => {
          setBatchAttrOpen(false);
          batchAttrForm.resetFields();
        }}
      >
        {renderSelectedTableNote(selectedTableRows)}
        <Form form={batchAttrForm} labelCol={{ span: 5 }} className="admin-modal-form">
          <Form.Item name="deleteTagField" label={adminText('softDeleteMarker')}>
            <Input className="admin-form__control admin-form__control--input" />
          </Form.Item>
          <Form.Item name="checkVersionField" label={adminText('versionUpdateMarker')}>
            <Input className="admin-form__control admin-form__control--input" />
          </Form.Item>
        </Form>
      </Modal>

      <Modal
        title={buildMetadataModalTitle(adminText('addTableFieldsInBulk'))}
        open={batchFieldCreateOpen}
        centered
        width={600}
        mask={{ closable: false }}
        confirmLoading={batchSubmitting}
        onOk={() => void submitBatchCreateField()}
        onCancel={() => {
          setBatchFieldCreateOpen(false);
          batchFieldCreateForm.resetFields();
        }}
      >
        {renderSelectedTableNote(selectedTableRows)}
        <Form
          form={batchFieldCreateForm}
          className="admin-modal-form admin-modal-form--two-column"
          labelCol={{ span: 5 }}
          initialValues={{ fieldType: 'string', mandatory: false, primaryKey: false }}
        >
          <Form.Item
            name="fieldLabelName"
            label={adminText('name')}
            rules={[{ required: true, message: adminText('enterAName') }]}
          >
            <Input className="admin-form__control admin-form__control--input" />
          </Form.Item>
          <Form.Item
            name="columnName"
            label={adminText('codeLabel')}
            rules={[{ required: true, message: adminText('enterACode') }]}
          >
            <Input className="admin-form__control admin-form__control--input" />
          </Form.Item>
          <Form.Item
            name="fieldType"
            label={adminText('type')}
            rules={[{ required: true, message: adminText('selectAType') }]}
          >
            <AdminDictsBlock pluginContext={pluginContext} catalogCode="fieldType" />
          </Form.Item>
          <Form.Item name="columnLength" label={adminText('length')}>
            <InputNumber
              className="admin-form__control admin-form__control--number"
              min={1}
              style={{ width: '100%' }}
            />
          </Form.Item>
          <Form.Item name="scale" label={adminText('precision')}>
            <InputNumber
              className="admin-form__control admin-form__control--number"
              min={1}
              style={{ width: '100%' }}
            />
          </Form.Item>
          <Form.Item name="columnOrder" label={adminText('order')}>
            <InputNumber
              className="admin-form__control admin-form__control--number"
              min={1}
              style={{ width: '100%' }}
            />
          </Form.Item>
          <Form.Item name="mandatory" label={adminText('required')} valuePropName="checked">
            <Switch disabled={batchCreatePrimaryKey} />
          </Form.Item>
          <Form.Item name="primaryKey" label={adminText('primaryKey')} valuePropName="checked">
            <Switch />
          </Form.Item>
          <Form.Item
            name="columnComment"
            label={adminText('description')}
            labelCol={{ span: 2 }}
            className="admin-modal-form__span-2"
          >
            <Input.TextArea
              className="admin-form__control admin-form__control--textarea"
              rows={3}
            />
          </Form.Item>
        </Form>
      </Modal>

      <Modal
        title={buildMetadataModalTitle(
          fieldUpdateSource ? adminText('editTableField') : adminText('editTableFieldsInBulk'),
        )}
        open={batchFieldUpdateOpen}
        centered
        width={700}
        mask={{ closable: false }}
        confirmLoading={batchSubmitting}
        onOk={() => void submitBatchUpdateField()}
        onCancel={() => {
          setBatchFieldUpdateOpen(false);
          setFieldUpdateSource(null);
          batchFieldUpdateForm.resetFields();
        }}
      >
        {fieldUpdateSource ? null : renderSelectedTableNote(selectedTableRows)}
        <Form
          form={batchFieldUpdateForm}
          className="admin-modal-form admin-modal-form--two-column"
          labelCol={{ span: 6 }}
        >
          <Form.Item
            name="columnName"
            label={adminText('codeLabel')}
            rules={[{ required: true, message: adminText('enterACode') }]}
          >
            <Input
              className="admin-form__control admin-form__control--input"
              readOnly={Boolean(fieldUpdateSource)}
            />
          </Form.Item>
          {fieldUpdateSource ? (
            <>
              <Form.Item
                name="fieldLabelName"
                label={adminText('chineseName')}
                rules={[{ required: true, message: adminText('enterAChineseName') }]}
              >
                <Input className="admin-form__control admin-form__control--input" />
              </Form.Item>
              <Form.Item
                name="fieldType"
                label={adminText('type')}
                rules={[{ required: true, message: adminText('selectAType') }]}
              >
                <AdminDictsBlock pluginContext={pluginContext} catalogCode="fieldType" />
              </Form.Item>
            </>
          ) : null}
          <Form.Item name="autoCreateRule" label={adminText('generationRule')}>
            <Select
              className="admin-form__control admin-form__control--select"
              options={AUTO_RULE_TYPE_OPTIONS.map((option) => ({ ...option }))}
              allowClear
              showSearch
              optionFilterProp="label"
              onChange={(value) => {
                batchFieldUpdateForm.setFieldsValue({
                  autoCreateRule: String(value ?? ''),
                  autoCreateParam: '',
                });
              }}
            />
          </Form.Item>
          <Form.Item name="autoCreateCondition" label={adminText('generationCondition')}>
            <Select
              className="admin-form__control admin-form__control--select"
              options={AUTO_CREATE_CONDITION_OPTIONS.map((option) => ({ ...option }))}
              allowClear
              showSearch
              optionFilterProp="label"
            />
          </Form.Item>
          <Form.Item name="autoCreateParam" label={adminText('generationParameters')}>
            {batchAutoCreateRule === 'F' ? (
              <ExpressionDialog
                value={String(batchFieldUpdateForm.getFieldValue('autoCreateParam') ?? '')}
                trigger={({ value, openDialog }) => (
                  <Input.TextArea
                    className="admin-form__control admin-form__control--textarea"
                    value={value}
                    rows={3}
                    onClick={openDialog}
                  />
                )}
                onConfirm={(formula) =>
                  batchFieldUpdateForm.setFieldValue('autoCreateParam', formula)
                }
              />
            ) : (
              <Input className="admin-form__control admin-form__control--input" />
            )}
          </Form.Item>
          <Form.Item name="sensitiveType" label={adminText('maskingOperation')}>
            <Select
              className="admin-form__control admin-form__control--select"
              options={SENSITIVE_TYPE_OPTIONS.map((option) => ({ ...option }))}
              allowClear
              showSearch
              optionFilterProp="label"
            />
          </Form.Item>
          <Form.Item name="checkRuleId" label={adminText('validationRule')}>
            <Select
              className="admin-form__control admin-form__control--select"
              options={validationRuleOptions}
              allowClear
              showSearch
              optionFilterProp="label"
              onChange={(value) => handleBatchRuleChange(String(value ?? ''))}
            />
          </Form.Item>
          {batchRuleParams.map((item) => (
            <Form.Item key={item.key} name={item.key} label={item.label}>
              <Input className="admin-form__control admin-form__control--input" />
            </Form.Item>
          ))}
          <Form.Item name="referenceType" label={adminText('referenceType')}>
            <Select
              className="admin-form__control admin-form__control--select"
              options={QUOTE_TYPE_OPTIONS.map((option) => ({ ...option }))}
              allowClear
              showSearch
              optionFilterProp="label"
            />
          </Form.Item>
          <Form.Item
            name="referenceData"
            label={
              batchReferenceType === '1' ? adminText('relatedData') : adminText('referenceData')
            }
          >
            {batchReferenceType === '1' ? (
              <AdminDictListBlock pluginContext={pluginContext} />
            ) : (
              <MonacoDialog
                value={String(batchFieldUpdateForm.getFieldValue('referenceData') ?? '')}
                language={getReferenceDataLanguage(batchReferenceType)}
                title={adminText('referenceData')}
                onConfirm={(value) => {
                  batchFieldUpdateForm.setFieldValue('referenceData', value);
                }}
                trigger={({ value, openDialog }) => (
                  <Input.TextArea
                    className="admin-form__control admin-form__control--textarea"
                    value={value}
                    rows={3}
                    onClick={openDialog}
                  />
                )}
              />
            )}
          </Form.Item>
          <Form.Item name="lazyFetch" label={adminText('lazyLoading')} valuePropName="checked">
            <Switch />
          </Form.Item>
          <Form.Item name="mandatory" label={adminText('required')} valuePropName="checked">
            <Switch />
          </Form.Item>
          <Form.Item
            name="columnComment"
            label={adminText('description')}
            labelCol={{ span: 3 }}
            className="admin-modal-form__span-2"
          >
            <Input.TextArea
              className="admin-form__control admin-form__control--textarea"
              rows={3}
            />
          </Form.Item>
        </Form>
      </Modal>

      <Modal
        title={buildMetadataModalTitle(adminText('deleteTableFieldsInBulk'))}
        open={batchFieldRemoveOpen}
        centered
        mask={{ closable: false }}
        okButtonProps={{ danger: true }}
        confirmLoading={batchSubmitting}
        onOk={() => void submitBatchRemoveField()}
        onCancel={() => {
          setBatchFieldRemoveOpen(false);
          batchFieldRemoveForm.resetFields();
        }}
      >
        {renderSelectedTableNote(selectedTableRows)}
        <Form form={batchFieldRemoveForm} className="admin-modal-form">
          <Form.Item
            name="columnName"
            label={adminText('codeLabel')}
            rules={[{ required: true, message: adminText('enterAFieldCode') }]}
          >
            <Input className="admin-form__control admin-form__control--input" />
          </Form.Item>
        </Form>
      </Modal>

      <Modal
        title={adminText('configureUrl')}
        open={urlBuilderOpen}
        centered
        width={400}
        mask={{ closable: false }}
        okText={adminText('write')}
        cancelText={adminText('cancel')}
        onOk={() => void submitUrlBuilder()}
        onCancel={() => {
          setUrlBuilderOpen(false);
          urlBuilderForm.resetFields();
        }}
      >
        <Form form={urlBuilderForm} className="admin-modal-form">
          <Form.Item
            name="resourceType"
            label={adminText('type')}
            rules={[{ required: true, message: adminText('selectAType') }]}
          >
            <Select
              className="admin-form__control admin-form__control--select"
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
          <Form.Item
            name="name"
            label={adminText('name')}
            rules={[{ required: true, message: adminText('enterAName') }]}
          >
            <Input className="admin-form__control admin-form__control--input" />
          </Form.Item>
          <Form.Item
            name="address"
            label={adminText('address')}
            rules={[{ required: true, message: adminText('enterAnAddress') }]}
          >
            <Input className="admin-form__control admin-form__control--input" />
          </Form.Item>
          <Form.Item
            name="port"
            label={adminText('port')}
            rules={[{ required: true, message: adminText('enterAPort') }]}
          >
            <Input className="admin-form__control admin-form__control--input" />
          </Form.Item>
        </Form>
      </Modal>

      <Modal
        title={`${buildMetadataModalTitle(adminText('tableRelations'))}（${relationTable?.tableName || relationTable?.tableLabelName || '-'}）`}
        open={relationOpen}
        centered
        width={1300}
        mask={{ closable: false }}
        footer={null}
        onCancel={() => {
          setRelationOpen(false);
          setRelationTable(null);
          setRelationRows([]);
          setRelationEditingKey('');
          setRelationEditingSnapshot(null);
          setRelationMapRows([]);
          setRelationChildFieldOptions([]);
          setRelationEditorLoading(false);
          setRelationEditorSubmitting(false);
        }}
      >
        <div className="admin-section-title">
          <span></span>
          <div className="admin-menu-tools">
            <Tooltip title={adminText('addRelationship')}>
              <Button
                size="small"
                className="admin-icon-button"
                icon={<Plus size={14} />}
                disabled={relationEditorSubmitting || Boolean(relationEditingKey)}
                onClick={() => void startCreateRelation()}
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
          tableLayout="fixed"
          locale={{
            emptyText: relationLoading ? adminText('loading') : adminText('noTableRelations'),
          }}
        />
      </Modal>

      <Modal
        title={adminText('publishTableTitle', {
          name: publishingTable?.tableName || '',
          label: publishingTable?.tableLabelName || '',
        })}
        open={publishPreviewOpen}
        width={800}
        centered
        mask={{ closable: false }}
        okText={adminText('release')}
        cancelText={adminText('cancel')}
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
          onChange={(event) => setPublishSql(getAdminInputEventValue(event))}
        />
      </Modal>

      <Modal
        title={buildMetadataModalTitle(adminText('reverseEngineer'))}
        open={rollbackOpen}
        centered
        mask={{ closable: false }}
        okText={adminText('synchronize')}
        cancelText={adminText('cancel')}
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
          labelCol={{ span: 4 }}
          initialValues={{
            tableMode: '1',
            tableType: 'T',
            tableNames: [],
          }}
          className="admin-modal-form"
        >
          <Form.Item
            name="tableMode"
            label={adminText('synchronizationScope')}
            rules={[{ required: true, message: adminText('selectSynchronizationScope') }]}
          >
            <Radio.Group
              options={[
                { value: '1', label: adminText('allTables') },
                { value: '2', label: adminText('selectedTables2') },
              ]}
            />
          </Form.Item>
          <Form.Item noStyle shouldUpdate={(prev, next) => prev.tableMode !== next.tableMode}>
            {({ getFieldValue }) =>
              getFieldValue('tableMode') === '2' ? (
                <>
                  <Form.Item
                    name="tableType"
                    label={adminText('tableType')}
                    rules={[{ required: true, message: adminText('selectTableType') }]}
                  >
                    <Radio.Group options={TABLE_TYPE_OPTIONS.map((option) => ({ ...option }))} />
                  </Form.Item>
                  <Form.Item
                    name="tableNames"
                    label={adminText('dataTable')}
                    rules={[
                      {
                        required: true,
                        message: adminText('selectAtLeastOneDataTable'),
                      },
                    ]}
                  >
                    <Select
                      mode="multiple"
                      allowClear
                      showSearch
                      optionFilterProp="label"
                      className="admin-form__control admin-form__control--select"
                      options={filteredRollbackTableOptions.map((item) => ({
                        value: item.value,
                        label: item.label,
                      }))}
                      placeholder={adminText('selectDataTables')}
                    />
                  </Form.Item>
                </>
              ) : null
            }
          </Form.Item>
        </Form>
        {rollbackLoading ? (
          <div className="admin-database-page-form__note">{adminText('loadingDatabaseTables')}</div>
        ) : null}
      </Modal>
    </section>
  );
}
