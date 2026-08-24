export const METADATA_COLUMN_AUTO_CREATE_RULES = ['N', 'C', 'F', 'U', 'S', 'A', 'O', 'W'] as const;

export type MetadataColumnAutoCreateRule = (typeof METADATA_COLUMN_AUTO_CREATE_RULES)[number];

export const METADATA_COLUMN_AUTO_CREATE_CONDITIONS = ['N', 'A'] as const;

export type MetadataColumnAutoCreateCondition =
  (typeof METADATA_COLUMN_AUTO_CREATE_CONDITIONS)[number];

export const METADATA_COLUMN_REFERENCE_TYPES = ['0', '1', '2', '3', '4'] as const;

export type MetadataColumnReferenceType = (typeof METADATA_COLUMN_REFERENCE_TYPES)[number];

export type MetadataColumnReferenceKind =
  | 'none'
  | 'dictionary'
  | 'user'
  | 'unit'
  | 'json'
  | 'sql'
  | 'compound-dictionary';

export interface MetadataColumnReferenceBehavior {
  /** Normalized business meaning derived from referenceType/referenceData. */
  kind: MetadataColumnReferenceKind;
  /** Original persisted reference type code. */
  type: MetadataColumnReferenceType;
  /** Dictionary key, including the special userCode and unitCode keys. */
  catalogCode?: string | undefined;
  /** Read-only display property returned by metadata queries. */
  displayPropertyName?: string | undefined;
}

export interface MetadataColumnBehavior {
  autoCreateRule?: MetadataColumnAutoCreateRule | undefined;
  autoCreateCondition?: MetadataColumnAutoCreateCondition | undefined;
  autoCreateParam?: string | undefined;
  referenceType?: MetadataColumnReferenceType | undefined;
  referenceData?: string | undefined;
  reference: MetadataColumnReferenceBehavior;
}

export interface MetadataColumnBehaviorIdentity {
  propertyName?: string | undefined;
  columnName?: string | undefined;
}

export const METADATA_COLUMN_BEHAVIOR_PERSISTENCE_KEYS = [
  'autoCreateRule',
  'autoCreateCondition',
  'autoCreateParam',
  'referenceType',
  'referenceData',
  'sensitiveType',
  'checkRuleId',
  'checkRuleParams',
  'lazyFetch',
  'mandatory',
  'columnComment',
  'fieldLabelName',
] as const;

export type MetadataColumnBehaviorPersistenceKey =
  (typeof METADATA_COLUMN_BEHAVIOR_PERSISTENCE_KEYS)[number];

export type MetadataColumnBehaviorPersistenceFields = Partial<{
  autoCreateRule: MetadataColumnAutoCreateRule;
  autoCreateCondition: MetadataColumnAutoCreateCondition;
  autoCreateParam: string | null;
  referenceType: MetadataColumnReferenceType;
  referenceData: string | null;
  sensitiveType: string | null;
  checkRuleId: string | null;
  checkRuleParams: Record<string, unknown> | null;
  lazyFetch: boolean;
  mandatory: boolean;
  columnComment: string | null;
  fieldLabelName: string | null;
}>;

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function readString(value: Record<string, unknown>, key: string): string | undefined {
  const candidate = value[key];
  if (typeof candidate !== 'string') {
    return undefined;
  }
  const trimmed = candidate.trim();
  return trimmed || undefined;
}

function readCode<T extends string>(
  value: Record<string, unknown>,
  key: string,
  allowed: readonly T[],
): T | undefined {
  const candidate = readString(value, key);
  return candidate && allowed.includes(candidate as T) ? (candidate as T) : undefined;
}

function toLowerCamelIdentifier(value: string): string {
  const trimmed = value.trim();
  if (!trimmed) {
    return '';
  }
  if (/^[a-z$][a-zA-Z0-9$]*$/.test(trimmed)) {
    return trimmed;
  }
  const parts = trimmed.split(/[^a-zA-Z0-9]+/).filter(Boolean);
  const [first = '', ...rest] = parts;
  return [
    first.toLowerCase(),
    ...rest.map((part) => `${part.slice(0, 1).toUpperCase()}${part.slice(1).toLowerCase()}`),
  ].join('');
}

function resolveReferenceKind(
  referenceType: MetadataColumnReferenceType,
  referenceData: string | undefined,
): MetadataColumnReferenceKind {
  if (referenceType === '1') {
    if (referenceData && isJsonReferenceData(referenceData)) return 'json';
    if (referenceData === 'userCode') return 'user';
    if (referenceData === 'unitCode') return 'unit';
    return referenceData ? 'dictionary' : 'none';
  }
  if (referenceType === '4') {
    return referenceData ? 'compound-dictionary' : 'none';
  }
  if (referenceType === '2') return 'json';
  if (referenceType === '3') return 'sql';
  return 'none';
}

function isJsonReferenceData(value: string): boolean {
  const trimmed = value.trim();
  if (!trimmed.startsWith('{') && !trimmed.startsWith('[')) return false;
  try {
    JSON.parse(trimmed);
    return true;
  } catch {
    return false;
  }
}

export function normalizeMetadataColumnBehavior(
  value: unknown,
  identity: MetadataColumnBehaviorIdentity = {},
): MetadataColumnBehavior {
  const record = isRecord(value) ? value : {};
  const autoCreateRule = readCode(record, 'autoCreateRule', METADATA_COLUMN_AUTO_CREATE_RULES);
  const autoCreateCondition = readCode(
    record,
    'autoCreateCondition',
    METADATA_COLUMN_AUTO_CREATE_CONDITIONS,
  );
  const autoCreateParam = readString(record, 'autoCreateParam');
  const referenceType = readCode(record, 'referenceType', METADATA_COLUMN_REFERENCE_TYPES) ?? '0';
  const referenceData = readString(record, 'referenceData');
  const kind = resolveReferenceKind(referenceType, referenceData);
  const propertyName =
    identity.propertyName?.trim() || toLowerCamelIdentifier(identity.columnName ?? '');
  const hasSimpleCatalogReference =
    Boolean(referenceData) &&
    !isJsonReferenceData(referenceData ?? '') &&
    (referenceType === '1' || referenceType === '4');
  const hasDisplayProperty =
    ['dictionary', 'user', 'unit', 'sql'].includes(kind) ||
    referenceType === '2' ||
    (referenceType === '4' && hasSimpleCatalogReference);

  return {
    ...(autoCreateRule ? { autoCreateRule } : {}),
    ...(autoCreateCondition ? { autoCreateCondition } : {}),
    ...(autoCreateParam ? { autoCreateParam } : {}),
    referenceType,
    ...(referenceData ? { referenceData } : {}),
    reference: {
      kind,
      type: referenceType,
      ...(referenceData && hasSimpleCatalogReference ? { catalogCode: referenceData } : {}),
      ...(hasDisplayProperty && propertyName ? { displayPropertyName: `${propertyName}Desc` } : {}),
    },
  };
}

/**
 * Select only the persisted metadata-column behavior fields from an existing backend row.
 * Callers can merge the result with explicit identity/basic-field values without spreading raw data.
 */
export function pickMetadataColumnBehaviorPersistenceFields(
  value: unknown,
): Partial<Record<MetadataColumnBehaviorPersistenceKey, unknown>> {
  const record = isRecord(value) ? value : {};
  return METADATA_COLUMN_BEHAVIOR_PERSISTENCE_KEYS.reduce(
    (result, key) => {
      if (Object.prototype.hasOwnProperty.call(record, key)) {
        result[key] = record[key];
      }
      return result;
    },
    {} as Partial<Record<MetadataColumnBehaviorPersistenceKey, unknown>>,
  );
}
