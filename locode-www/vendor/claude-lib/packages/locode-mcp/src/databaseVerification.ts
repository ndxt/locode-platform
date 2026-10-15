import type { LocodeBackendClient } from './client.js';
import { isRecord, parseOptionalJsonObject } from './utils.js';

export type DatabaseVerificationLayer = 'draft' | 'metadata' | 'physical';
export interface DatabaseVerificationTarget {
  resourceId: string;
  tableId: string;
  layer: DatabaseVerificationLayer;
}

export function databaseVerificationTarget(input: DatabaseVerificationTarget): string {
  return `locode-db://${input.layer}/${encodeURIComponent(input.resourceId)}/${encodeURIComponent(input.tableId)}`;
}

export function parseDatabaseVerificationTarget(path: string): DatabaseVerificationTarget {
  const parts = /^locode-db:\/\/(draft|metadata|physical)\/([^/]+)\/([^/]+)$/.exec(path);
  if (!parts) throw new Error('Invalid database verification target.');
  const resourceId = decodeURIComponent(parts[2]!);
  const tableId = decodeURIComponent(parts[3]!);
  if (!resourceId.trim() || !tableId.trim()) throw new Error('Database identity is required.');
  const target = { layer: parts[1] as DatabaseVerificationLayer, resourceId, tableId };
  if (databaseVerificationTarget(target) !== path)
    throw new Error('Database target must use canonical encoded identity.');
  return target;
}

const columnFields = [
  'columnName',
  'fieldLabelName',
  'fieldType',
  'columnType',
  'maxLength',
  'columnLength',
  'scale',
  'primaryKey',
  'mandatory',
  'defaultValue',
  'columnComment',
  'columnOrder',
  'index',
  'propertyName',
  'accessType',
  'lazyFetch',
  'referenceType',
  'referenceData',
  'checkRuleId',
  'checkRuleParams',
  'autoCreateRule',
  'autoCreateParam',
  'autoCreateCondition',
  'sensitiveType',
  'jdbcType',
  'defaultDefinition',
  'autoIncrement',
  'generatedColumn',
];
const relationFields = [
  'relationId',
  'relationName',
  'parentTableId',
  'childTableId',
  'relationDetail',
  'relationComment',
];
const tableBehaviorFields = [
  'accessType',
  'fulltextSearch',
  'writeOptLog',
  'objectTitle',
  'deleteTagField',
  'checkVersionField',
];

function pick(record: Record<string, unknown>, keys: string[]) {
  return Object.fromEntries(
    keys.filter((key) => Object.hasOwn(record, key)).map((key) => [key, record[key]]),
  );
}

function matchesPhysicalIdentity(physical: Record<string, unknown>, requested: string) {
  const rule = physical.unquotedIdentifierCase;
  if (
    physical.requestedTableName !== requested ||
    !['upper', 'lower', 'preserved'].includes(String(rule))
  )
    return false;
  if (physical.identityResolution === 'exact') return physical.tableName === requested;
  if (physical.identityResolution !== 'unquoted-case-fold' || rule === 'preserved') return false;
  const normalized = rule === 'upper' ? requested.toUpperCase() : requested.toLowerCase();
  return normalized !== requested && physical.tableName === normalized;
}

function records(value: unknown, label: string): Record<string, unknown>[] {
  if (!Array.isArray(value) || !value.every(isRecord))
    throw new Error(`${label} readback is incomplete.`);
  return value;
}

function identifiedRows(rows: Record<string, unknown>[], key: string, label: string) {
  const ids = new Set<string>();
  for (const row of rows) {
    if (typeof row[key] !== 'string' || !row[key].trim() || ids.has(row[key]))
      throw new Error(`${label} has missing or duplicate ${key}.`);
    ids.add(row[key]);
  }
  return rows.sort((a, b) =>
    String(a[key]) < String(b[key]) ? -1 : String(a[key]) > String(b[key]) ? 1 : 0,
  );
}

/** Bounded, complete pages only: malformed, overlapping or changing totals never become an empty list. */
export async function readCompleteDatabaseRows(
  client: LocodeBackendClient,
  path: string,
  key: string,
  signal?: AbortSignal,
  fixedQuery: Record<string, unknown> = {},
) {
  const result: Record<string, unknown>[] = [];
  const pageSize = 500;
  let expectedTotal: number | undefined;
  for (let pageNo = 1; pageNo <= 100; pageNo++) {
    signal?.throwIfAborted();
    const payload = await client.request<unknown>(path, {
      query: { ...fixedQuery, pageNo, pageSize },
    });
    signal?.throwIfAborted();
    const rows = records(
      Array.isArray(payload) ? payload : isRecord(payload) ? payload.objList : undefined,
      path,
    );
    const page = isRecord(payload) && isRecord(payload.pageDesc) ? payload.pageDesc : undefined;
    const total = page?.totalRows;
    if (total !== undefined) {
      if (
        !Number.isSafeInteger(total) ||
        (total as number) < 0 ||
        (expectedTotal !== undefined && expectedTotal !== total)
      )
        throw new Error(`${path} total changed or is invalid.`);
      expectedTotal = total as number;
    }
    result.push(...rows);
    identifiedRows(result, key, path);
    if (expectedTotal !== undefined && result.length > expectedTotal)
      throw new Error(`${path} exceeds its declared total.`);
    if (rows.length < pageSize || result.length === expectedTotal) {
      if (expectedTotal !== undefined && result.length !== expectedTotal)
        throw new Error(`${path} is truncated.`);
      return result;
    }
  }
  throw new Error(
    `${path} exceeded the bounded verification page budget; completeness is unknown.`,
  );
}

export async function readDatabaseVerificationSnapshot(
  client: LocodeBackendClient,
  target: DatabaseVerificationTarget,
  signal?: AbortSignal,
) {
  signal?.throwIfAborted();
  const { layer, resourceId, tableId } = target;
  const tablePath =
    layer === 'draft'
      ? `/res/table/${encodeURIComponent(tableId)}`
      : `/res/meta/table/${encodeURIComponent(tableId)}`;
  const table = await client.request<unknown>(tablePath);
  signal?.throwIfAborted();
  if (
    !isRecord(table) ||
    table.tableId !== tableId ||
    table.serviceId !== resourceId ||
    typeof table.tableName !== 'string' ||
    !table.tableName.trim()
  ) {
    throw new Error(
      'Database table readback did not confirm the requested resource and native identity.',
    );
  }
  let source: Record<string, unknown> = table;
  let columns: Record<string, unknown>[];
  let relations: Record<string, unknown>[] | undefined;
  let physicalConstraints: Record<string, Record<string, unknown>[]> | undefined;
  let physicalUnverified: string[] | undefined;
  if (layer === 'draft') {
    source = parseOptionalJsonObject(table.metadataJson) ?? {};
    columns = records(source.columns, 'Draft columns');
  } else if (layer === 'metadata') {
    columns = await readCompleteDatabaseRows(
      client,
      `/res/meta/columns/${encodeURIComponent(tableId)}`,
      'columnName',
      signal,
    );
    relations = await readCompleteDatabaseRows(
      client,
      `/res/meta/relations/${encodeURIComponent(tableId)}`,
      'relationId',
      signal,
    );
    if (
      columns.some((column) => column.tableId !== tableId) ||
      relations.some(
        (relation) => relation.parentTableId !== tableId && relation.childTableId !== tableId,
      )
    )
      throw new Error('Database columns or relations belong to a different table.');
  } else {
    const physical = await client.request<unknown>(
      `/res/meta/database/${encodeURIComponent(resourceId)}/${encodeURIComponent(table.tableName)}/verification`,
    );
    signal?.throwIfAborted();
    if (
      !isRecord(physical) ||
      !matchesPhysicalIdentity(physical, table.tableName) ||
      physical.source !== 'jdbc-verification'
    )
      throw new Error('Physical table readback is absent or has a different identity.');
    source = physical;
    columns = records(source.columns, 'Physical columns');
    physicalConstraints = Object.fromEntries(
      ['primaryKeys', 'indexes', 'importedKeys', 'exportedKeys'].map((key) => [
        key,
        records(source[key], `Physical ${key}`),
      ]),
    );
    if (
      !Array.isArray(source.unverified) ||
      source.unverified.some((value) => typeof value !== 'string')
    )
      throw new Error('Physical verification coverage is missing.');
    physicalUnverified = source.unverified as string[];
  }
  if (
    columns.length === 0 ||
    columns.some((column) => typeof column.fieldType !== 'string' || !column.fieldType)
  )
    throw new Error('Database column types are missing; structure verification is incomplete.');
  const normalizedColumns = identifiedRows(
    columns.map((column) => pick(column, columnFields)),
    'columnName',
    'Database columns',
  );
  const normalizedRelations = relations?.map((relation) => {
    const detail = parseOptionalJsonObject(relation.relationDetail);
    if (
      !detail ||
      Object.keys(detail).length === 0 ||
      Object.values(detail).some((value) => typeof value !== 'string' || !value)
    )
      throw new Error('Metadata relation column mapping is incomplete.');
    return { ...pick(relation, relationFields), relationDetail: detail };
  });
  return {
    target: databaseVerificationTarget(target),
    ...target,
    tableName: table.tableName,
    ...(layer !== 'physical'
      ? {
          tableProperties: {
            ...pick(table, ['tableLabelName', 'tableComment', 'tableType']),
            ...pick(
              layer === 'draft' ? (parseOptionalJsonObject(source.orm) ?? {}) : table,
              tableBehaviorFields,
            ),
          },
        }
      : {}),
    ...(layer === 'physical'
      ? {
          physicalIdentity: pick(source, [
            'catalog',
            'schema',
            'tableName',
            'tableType',
            'requestedTableName',
            'identityResolution',
            'unquotedIdentifierCase',
          ]),
        }
      : {}),
    columns: normalizedColumns,
    ...(normalizedRelations ? { relations: normalizedRelations } : {}),
    ...(physicalConstraints ??
      (Object.hasOwn(source, 'indexes') ? { indexes: records(source.indexes, 'Indexes') } : {})),
    unverified:
      layer === 'physical'
        ? [
            ...physicalUnverified!,
            'runtime constraints and business behavior',
            'concurrent DDL snapshot isolation',
          ]
        : ['physical structure and constraints', 'runtime behavior'],
  };
}
