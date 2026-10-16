import { DATABASE_FIELD_TYPES } from '@shenbi/schema';
import type { LocodeBackendClient } from './client.js';
import {
  databaseVerificationTarget,
  readDatabaseVerificationSnapshot,
} from './databaseVerification.js';
import { sha256Hex } from './sha256.js';
import { isRecord, canonicalJson as canonical } from './utils.js';

export interface DatabaseComparisonInput {
  resourceId: string;
  tableId: string;
  draftTableId: string;
}

type Snapshot = Awaited<ReturnType<typeof readDatabaseVerificationSnapshot>>;
type Row = Record<string, unknown>;
type Observation = { pair: string; column?: string; field: string; left: unknown; right: unknown };
const structuralFields = [
  'fieldType',
  'maxLength',
  'scale',
  'mandatory',
  'primaryKey',
  'defaultValue',
];
const behaviorFields = [
  'fieldLabelName',
  'columnComment',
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
];

// These semantic codes cannot be recovered from a JDBC storage type alone.
// Candidate logical aliases are uncertain, not an assertion of equivalent DDL.
const semanticTypeAliases = new Map<string, readonly string[]>([
  ['money', ['decimal']],
  ['fileid', ['string']],
  ['enum', ['string']],
  ['object', ['string', 'text']],
  ['file', ['bytes']],
  ['identity', ['integer', 'long']],
  ['boolean', ['string']],
  ['float', ['double']],
  ['datetime', ['timestamp']],
  ['text', ['string']],
]);
const knownFieldTypes = new Set<string>(DATABASE_FIELD_TYPES.map((type) => type.toLowerCase()));

function requiresTypeMappingEvidence(left: unknown, right: unknown, physical: boolean) {
  const a = String(left).toLowerCase();
  const b = String(right).toLowerCase();
  if (physical && !knownFieldTypes.has(b)) return true;
  if (left === right) return false;
  if (physical) return semanticTypeAliases.has(a) || semanticTypeAliases.has(b);
  return semanticTypeAliases.get(a)?.includes(b) || semanticTypeAliases.get(b)?.includes(a);
}

function field(row: Row, key: string) {
  return Object.hasOwn(row, key) ? { present: true, value: row[key] } : { present: false };
}

function defaultDefinition(row: Row): unknown {
  if (!Object.hasOwn(row, 'defaultValue')) return undefined;
  const value = row.defaultValue;
  // GeneralDDLOperations emits DEFAULT only for non-blank strings; raw states remain in the digest.
  if (value === null || (typeof value === 'string' && !value.trim())) return { present: false };
  return typeof value === 'string' ? { present: true, expression: value.trim() } : undefined;
}

/** Read-only diagnostics. Equality within these checks is not a requirements or runtime verdict. */
export async function readDatabaseLayerComparison(
  client: LocodeBackendClient,
  input: DatabaseComparisonInput,
  signal?: AbortSignal,
) {
  if (
    [input.resourceId, input.tableId, input.draftTableId].some(
      (v) => typeof v !== 'string' || !v.trim(),
    )
  )
    throw new Error('Layer comparison requires resourceId, metadata tableId and draftTableId.');
  const targets = [
    { layer: 'draft' as const, resourceId: input.resourceId, tableId: input.draftTableId },
    { layer: 'metadata' as const, resourceId: input.resourceId, tableId: input.tableId },
    { layer: 'physical' as const, resourceId: input.resourceId, tableId: input.tableId },
  ];
  const reads = await Promise.allSettled(
    targets.map((target) => readDatabaseVerificationSnapshot(client, target, signal)),
  );
  signal?.throwIfAborted();
  const snapshots = reads.map((result) =>
    result.status === 'fulfilled' ? result.value : undefined,
  );
  const [draft, metadata, physical] = snapshots;
  const differences: Observation[] = [];
  const unresolved: { pair: string; column?: string; field: string; reason: string }[] = [];
  const coverage: {
    pair: string;
    leftColumns: number;
    rightColumns: number;
    matchedColumns: number;
    comparedValues: number;
  }[] = [];
  const caseRule = physical?.physicalIdentity?.unquotedIdentifierCase;
  const fold = (name: string) =>
    caseRule === 'upper' ? name.toUpperCase() : caseRule === 'lower' ? name.toLowerCase() : name;
  const nativeNames = new Set(physical?.columns.map((column) => String(column.columnName)) ?? []);
  const nativeTableName = physical?.physicalIdentity?.tableName;
  const pairColumns = (left: Snapshot, right: Snapshot) => {
    const pair = `${left.layer}:${right.layer}`;
    const scope = {
      pair,
      leftColumns: left.columns.length,
      rightColumns: right.columns.length,
      matchedColumns: 0,
      comparedValues: 0,
    };
    coverage.push(scope);
    // Binding both native IDs to the same table is required before comparing their columns.
    const mapsToNativeTable = (name: string) =>
      name === nativeTableName || fold(name) === nativeTableName;
    if (
      left.tableName !== right.tableName &&
      !(physical && mapsToNativeTable(left.tableName) && mapsToNativeTable(right.tableName))
    ) {
      differences.push({ pair, field: 'tableName', left: left.tableName, right: right.tableName });
      return;
    }
    const index = (columns: Row[], native: boolean) => {
      const result = new Map<string, Row>();
      for (const column of columns) {
        const raw = String(column.columnName);
        const folded = fold(raw);
        if (!native && raw !== folded && nativeNames.has(raw) && nativeNames.has(folded)) {
          unresolved.push({
            pair,
            column: raw,
            field: 'columnName',
            reason: 'Both exact and folded native columns exist.',
          });
          return undefined;
        }
        const name = native || nativeNames.has(raw) ? raw : folded;
        if (result.has(name)) {
          unresolved.push({
            pair,
            column: name,
            field: 'columnName',
            reason: 'Ambiguous driver-normalized column identity.',
          });
          return undefined;
        }
        result.set(name, column);
      }
      return result;
    };
    const leftRows = index(left.columns, left.layer === 'physical');
    const rightRows = index(right.columns, right.layer === 'physical');
    if (!leftRows || !rightRows) return;
    const compare = (column: string | undefined, key: string, a: unknown, b: unknown) => {
      scope.comparedValues++;
      if (canonical(a) !== canonical(b))
        differences.push({
          pair,
          ...(column !== undefined ? { column } : {}),
          field: key,
          left: a,
          right: b,
        });
    };
    for (const name of [...new Set([...leftRows.keys(), ...rightRows.keys()])].sort()) {
      const a = leftRows.get(name),
        b = rightRows.get(name);
      if (!a || !b) {
        differences.push({
          pair,
          column: name,
          field: 'columnName',
          left: a?.columnName ?? null,
          right: b?.columnName ?? null,
        });
        continue;
      }
      scope.matchedColumns++;
      const physicalPair = right.layer === 'physical';
      for (const key of structuralFields) {
        if (
          key === 'fieldType' &&
          requiresTypeMappingEvidence(a.fieldType, b.fieldType, physicalPair)
        ) {
          unresolved.push({
            pair,
            column: name,
            field: key,
            reason: 'Logical field type requires explicit storage mapping evidence.',
          });
          continue;
        }
        // JDBC length/scale of dates and integer storage are not the design's declared precision.
        if (
          physicalPair &&
          ['maxLength', 'scale'].includes(key) &&
          !['string', 'decimal'].includes(String(a.fieldType))
        ) {
          unresolved.push({
            pair,
            column: name,
            field: key,
            reason: 'Requires a database-type-specific storage mapping.',
          });
          continue;
        }
        const expected = physicalPair && key === 'defaultValue' ? defaultDefinition(a) : a[key];
        const actual = physicalPair && key === 'defaultValue' ? b.defaultDefinition : b[key];
        if (expected === undefined || actual === undefined) {
          unresolved.push({
            pair,
            column: name,
            field: key,
            reason: 'Missing value; absence is not null, zero or false.',
          });
          continue;
        }
        compare(name, key, expected, actual);
      }
      if (!physicalPair) {
        for (const key of behaviorFields.filter((key) => Object.hasOwn(a, key)))
          compare(name, key, field(a, key), field(b, key));
      }
    }
    if (right.layer !== 'physical') {
      const a = left.tableProperties ?? {},
        b = right.tableProperties ?? {};
      for (const key of Object.keys(a))
        compare(undefined, `tableProperties.${key}`, field(a, key), field(b, key));
    }
  };
  if (draft && metadata) pairColumns(draft, metadata);
  if (metadata && physical) pairColumns(metadata, physical);
  const limit = 100;
  return {
    kind: 'database-layer-comparison',
    completionEvidence: false,
    status:
      reads.some((r) => r.status === 'rejected') || unresolved.length > 0
        ? 'incomplete'
        : differences.length > 0
          ? 'differences'
          : 'aligned-within-coverage',
    layers: targets.map((target, i) => {
      const snapshot = snapshots[i],
        read = reads[i]!;
      return snapshot
        ? {
            target: snapshot.target,
            status: 'read',
            contentSha256: sha256Hex(canonical(snapshot)),
            tableName: snapshot.tableName,
            physicalIdentity: snapshot.physicalIdentity,
            columnCount: snapshot.columns.length,
            relationCount: snapshot.relations?.length ?? null,
            unverified: snapshot.unverified,
          }
        : {
            target: databaseVerificationTarget(target),
            status: 'unavailable',
            contentSha256: null,
            columnCount: null,
            relationCount: null,
            error:
              read.status === 'rejected'
                ? String(read.reason instanceof Error ? read.reason.message : read.reason)
                : 'Unavailable',
          };
    }),
    coverage,
    differenceCount: differences.length,
    differences: differences.slice(0, limit),
    unresolvedCount: unresolved.length,
    unresolved: unresolved.slice(0, limit),
    truncated: differences.length > limit || unresolved.length > limit,
    unverified: [
      'requirements completeness and business runtime behavior',
      'metadata relations are not physical foreign keys; verify each against its own intended contract',
      'index/check/trigger semantics, driver type aliases and non-identical SQL default expressions',
      'cross-layer atomicity; content digests identify reads, not a transactional database revision',
    ],
    next: 'Use each native layer target and complete intended checks for acceptance; read that layer for remaining differences when truncated.',
  };
}
