import { useCurrentLocale } from '@shenbi/i18n';
import { i18n } from '@shenbi/i18n/core';
import React, { useEffect, useMemo, useState } from 'react';
import {
  Ban,
  Braces,
  Brackets,
  ChevronDown,
  ChevronRight,
  Hash,
  Infinity as InfinityIcon,
  Link2,
  Lock,
  Plus,
  Table2,
  ToggleLeft,
  Trash2,
  Type,
} from 'lucide-react';
import type {
  ContextSchemaSource,
  ContextValueSchema,
  ContextValueSchemaKind,
  PageSchema,
} from '@shenbi/schema';
import { cloneContextValueSchema, getContextTypeRefKey } from '@shenbi/schema';
import { createContextSchemaForKind, normalizeContextFieldName } from '../context-schema-editor';
import {
  getContextTypeRefDisplayLabel,
  getContextTypeRefFieldCount,
  getContextTypeRefKindLabel,
  splitContextSchemaRefProperties,
} from '../context-schema-ref-utils';
import {
  getHostCommandExecute,
  isContextValueSchema,
  type HostCommandExecute,
} from './ContextMetadataSchemaPicker';
import { createMetadataObjectContextSchema } from './page-context-schema-presets';
import { SchemaTypePickerPopover } from './SchemaTypePicker';
import {
  COMPONENT_TABLE_DATA_TYPE_VALUE,
  METADATA_OBJECT_TYPE_VALUE,
  createComponentTableDataSchema,
  type ContextSchemaTypeValue,
  getSchemaTypePickerValue,
} from './schema-type-picker-utils';

type CompactSchemaValue = string | CompactSchemaObject | CompactSchemaValue[];
interface CompactSchemaObject {
  [key: string]: CompactSchemaValue;
}
type CompactPathSegment = string | number;
type TreePathSegment = string | typeof ARRAY_ITEM_SEGMENT;
type TreePath = TreePathSegment[];

interface ValidationResult {
  valid: boolean;
  message?: string | undefined;
}

interface PickerState {
  path: TreePath | null;
  title: string;
  typeValue: ContextSchemaTypeValue;
  pendingReferenceSchema: ContextValueSchema | null;
  pendingArrayItemSchema: ContextValueSchema | null;
  fallbackSource?: ContextSchemaSource | undefined;
}

const COMPACT_PRIMITIVE_KINDS = new Set<ContextValueSchemaKind>([
  'string',
  'number',
  'boolean',
  'any',
  'void',
]);
const ARRAY_ITEM_SEGMENT = '__array_item__';
const emptySchema: ContextValueSchema = { kind: 'any' };
const fieldInputClass =
  'h-[24px] min-w-0 rounded border border-border-ide bg-bg-sidebar px-2 text-[11px] leading-4 outline-none focus:border-primary';
const fieldNameInputClass =
  'h-[24px] min-w-0 rounded border border-transparent bg-transparent px-2 text-[11px] leading-4 outline-none transition-colors hover:border-border-ide hover:bg-bg-panel focus:border-primary focus:bg-bg-panel group-hover/schema-row:border-border-ide/80 group-hover/schema-row:bg-bg-panel';

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function isCompactPrimitiveKind(value: unknown): value is ContextValueSchemaKind {
  return typeof value === 'string' && COMPACT_PRIMITIVE_KINDS.has(value as ContextValueSchemaKind);
}

function cloneMetadata(
  schema: ContextValueSchema | undefined,
  options: { preserveTypeRef?: boolean } = {},
): Partial<ContextValueSchema> {
  if (!schema) {
    return {};
  }
  const preserveTypeRef = options.preserveTypeRef !== false;
  return {
    ...(schema.description ? { description: schema.description } : {}),
    ...(schema.source ? { source: { ...schema.source } } : {}),
    ...(preserveTypeRef && schema.typeRef
      ? { typeRef: cloneContextValueSchema(schema).typeRef }
      : {}),
    ...(schema.required !== undefined ? { required: schema.required } : {}),
    ...(schema.allowUnknownChildren !== undefined
      ? { allowUnknownChildren: schema.allowUnknownChildren }
      : {}),
    ...(schema.customType ? { customType: schema.customType } : {}),
    ...(schema.oneOf ? { oneOf: schema.oneOf.map((item) => cloneContextValueSchema(item)) } : {}),
    ...(schema.enum ? { enum: [...schema.enum] } : {}),
    ...(schema.nullable !== undefined ? { nullable: schema.nullable } : {}),
  };
}

function createManualSource(id: string, fallback?: ContextSchemaSource): ContextSchemaSource {
  return fallback ?? { type: 'manual', id };
}

function createSchemaForCompactKind(
  kind: ContextValueSchemaKind,
  previous: ContextValueSchema | undefined,
  source: ContextSchemaSource | undefined,
): ContextValueSchema {
  const metadata = cloneMetadata(previous, { preserveTypeRef: false });
  const schemaSource = metadata.source ?? source;
  if (kind === 'object') {
    return {
      ...metadata,
      kind,
      properties:
        previous?.kind === 'object'
          ? Object.fromEntries(
              Object.entries(previous.properties ?? {}).map(([key, value]) => [
                key,
                cloneContextValueSchema(value),
              ]),
            )
          : {},
      ...(schemaSource ? { source: schemaSource } : {}),
    };
  }
  if (kind === 'array') {
    return {
      ...metadata,
      kind,
      items:
        previous?.kind === 'array' && previous.items
          ? cloneContextValueSchema(previous.items)
          : { kind: 'any', ...(schemaSource ? { source: schemaSource } : {}) },
      ...(schemaSource ? { source: schemaSource } : {}),
    };
  }
  return {
    ...metadata,
    kind,
    ...(schemaSource ? { source: schemaSource } : {}),
  };
}

export function contextSchemaToCompactTree(
  schema: ContextValueSchema | undefined,
): CompactSchemaValue {
  const safeSchema = schema ?? { kind: 'any' };
  if (safeSchema.kind === 'object') {
    return Object.fromEntries(
      Object.entries(safeSchema.properties ?? {}).map(([key, child]) => [
        key,
        contextSchemaToCompactTree(child),
      ]),
    );
  }
  if (safeSchema.kind === 'array') {
    return [contextSchemaToCompactTree(safeSchema.items ?? { kind: 'any' })];
  }
  return safeSchema.kind;
}

export function compactTreeToContextSchema(
  compact: CompactSchemaValue,
  previous?: ContextValueSchema | undefined,
  source?: ContextSchemaSource | undefined,
): ContextValueSchema {
  if (Array.isArray(compact)) {
    const itemPrevious = previous?.kind === 'array' ? previous.items : undefined;
    const itemValue = compact[0] ?? 'any';
    return {
      ...cloneMetadata(previous),
      kind: 'array',
      items: compactTreeToContextSchema(itemValue, itemPrevious, source),
      ...(previous?.source ? { source: { ...previous.source } } : source ? { source } : {}),
    };
  }

  if (isRecord(compact)) {
    const previousProperties = previous?.kind === 'object' ? (previous.properties ?? {}) : {};
    return {
      ...cloneMetadata(previous),
      kind: 'object',
      properties: Object.fromEntries(
        Object.entries(compact).map(([key, child]) => {
          const previousChild = previousProperties[key];
          const childSource = createManualSource(key, previousChild?.source);
          return [key, compactTreeToContextSchema(child, previousChild, childSource)];
        }),
      ),
      ...(previous?.source ? { source: { ...previous.source } } : source ? { source } : {}),
    };
  }

  if (isCompactPrimitiveKind(compact)) {
    return createSchemaForCompactKind(compact, previous, previous?.source ?? source);
  }

  return createSchemaForCompactKind('any', previous, previous?.source ?? source);
}

export function validateCompactSchemaTree(value: unknown): ValidationResult {
  return validateCompactSchemaValue(value, []);
}

function validateCompactSchemaValue(value: unknown, path: CompactPathSegment[]): ValidationResult {
  if (Array.isArray(value)) {
    if (value.length !== 1) {
      return {
        valid: false,
        get message() {
          return i18n.t('contextUi.errors.singleArrayItem', { ns: 'editorUi' });
        },
      };
    }
    return validateCompactSchemaValue(value[0], [...path, 0]);
  }

  if (isRecord(value)) {
    for (const [key, child] of Object.entries(value)) {
      if (!/^[a-zA-Z_][a-zA-Z0-9_]*$/.test(key)) {
        return {
          valid: false,
          get message() {
            return i18n.t('contextUi.errors.fieldName', { ns: 'editorUi', name: key });
          },
        };
      }
      const result = validateCompactSchemaValue(child, [...path, key]);
      if (!result.valid) {
        return result;
      }
    }
    return { valid: true };
  }

  if (isCompactPrimitiveKind(value)) {
    return { valid: true };
  }

  return {
    valid: false,
    get message() {
      return i18n.t('contextUi.errors.fieldType', { ns: 'editorUi' });
    },
  };
}

function pathToDomId(path: readonly TreePathSegment[]): string {
  if (path.length === 0) {
    return 'root';
  }
  return path
    .map((segment) => (segment === ARRAY_ITEM_SEGMENT ? 'item' : segment))
    .map((segment) => segment.replace(/[^a-zA-Z0-9_]/g, '_'))
    .join('__');
}

function getSchemaKindLabel(schema: ContextValueSchema): string {
  if (schema.typeRef) {
    return `Ref:${schema.typeRef.label ?? schema.typeRef.id}`;
  }
  if (schema.customType === COMPONENT_TABLE_DATA_TYPE_VALUE) {
    return i18n.t('contextUi.types.tableData', { ns: 'editorUi' });
  }
  switch (schema.kind) {
    case 'string':
      return 'string';
    case 'number':
      return 'number';
    case 'boolean':
      return 'boolean';
    case 'object':
      return schema.typeRef
        ? i18n.t('contextUi.types.localExtendedObject', { ns: 'editorUi' })
        : i18n.t('contextUi.types.localObject', { ns: 'editorUi' });
    case 'array':
      return `Array<${schema.items ? getSchemaKindLabel(schema.items) : 'any'}>`;
    case 'void':
      return 'null';
    default:
      return 'any';
  }
}

function getSchemaIconTone(schema: ContextValueSchema): string {
  if (schema.typeRef) {
    return 'text-primary';
  }
  if (schema.customType === COMPONENT_TABLE_DATA_TYPE_VALUE) {
    return 'text-cyan-600 dark:text-cyan-400';
  }
  switch (schema.kind) {
    case 'string':
      return 'text-slate-500 dark:text-slate-300';
    case 'number':
      return 'text-blue-500';
    case 'boolean':
      return 'text-blue-500';
    case 'object':
      return 'text-emerald-600 dark:text-emerald-400';
    case 'array':
      return 'text-violet-500';
    case 'void':
      return 'text-text-secondary';
    default:
      return 'text-orange-500';
  }
}

function SchemaKindIcon({
  schema,
  className = '',
}: {
  schema: ContextValueSchema;
  className?: string | undefined;
}) {
  useCurrentLocale();
  const iconClassName = `h-3 w-3 shrink-0 ${getSchemaIconTone(schema)} ${className}`;
  if (schema.typeRef) {
    return <Link2 className={iconClassName} strokeWidth={1.9} />;
  }
  if (schema.customType === COMPONENT_TABLE_DATA_TYPE_VALUE) {
    return <Table2 className={iconClassName} strokeWidth={1.9} />;
  }
  switch (schema.kind) {
    case 'string':
      return <Type className={iconClassName} strokeWidth={1.9} />;
    case 'number':
      return <Hash className={iconClassName} strokeWidth={1.9} />;
    case 'boolean':
      return <ToggleLeft className={iconClassName} strokeWidth={1.9} />;
    case 'object':
      return <Braces className={iconClassName} strokeWidth={1.9} />;
    case 'array':
      return <Brackets className={iconClassName} strokeWidth={1.9} />;
    case 'void':
      return <Ban className={iconClassName} strokeWidth={1.9} />;
    default:
      return <InfinityIcon className={iconClassName} strokeWidth={1.9} />;
  }
}

function isExpandableSchema(
  schema: ContextValueSchema,
  resolvedSchema?: ContextValueSchema,
): boolean {
  const effectiveSchema = schema.typeRef && resolvedSchema ? resolvedSchema : schema;
  if (schema.typeRef && schema.kind === 'object') {
    return true;
  }
  return effectiveSchema.kind === 'object' || effectiveSchema.kind === 'array';
}

function getSchemaAtPath(
  schema: ContextValueSchema,
  path: readonly TreePathSegment[],
): ContextValueSchema | undefined {
  let current: ContextValueSchema | undefined = schema;
  for (const segment of path) {
    if (!current) {
      return undefined;
    }
    if (segment === ARRAY_ITEM_SEGMENT) {
      current = current.kind === 'array' ? current.items : undefined;
      continue;
    }
    current = current.kind === 'object' ? current.properties?.[segment] : undefined;
  }
  return current;
}

function updateSchemaAtPath(
  schema: ContextValueSchema | undefined,
  path: readonly TreePathSegment[],
  updater: (current: ContextValueSchema | undefined) => ContextValueSchema,
): ContextValueSchema {
  if (path.length === 0) {
    return updater(schema);
  }
  const [head, ...tail] = path;
  if (head === undefined) {
    return schema ?? updater(undefined);
  }
  if (!schema) {
    if (head === ARRAY_ITEM_SEGMENT) {
      return {
        kind: 'array',
        items: updateSchemaAtPath(undefined, tail, updater),
      };
    }
    return {
      kind: 'object',
      properties: {
        [head]: updateSchemaAtPath(undefined, tail, updater),
      },
    };
  }
  if (head === ARRAY_ITEM_SEGMENT) {
    if (schema.kind !== 'array') {
      return schema;
    }
    return {
      ...schema,
      items: updateSchemaAtPath(schema.items ?? { kind: 'any' }, tail, updater),
    };
  }
  if (schema.kind !== 'object') {
    return schema;
  }
  return {
    ...schema,
    properties: {
      ...(schema.properties ?? {}),
      [head]: updateSchemaAtPath(schema.properties?.[head], tail, updater),
    },
  };
}

function deleteSchemaAtPath(
  schema: ContextValueSchema,
  path: readonly TreePathSegment[],
): ContextValueSchema {
  if (path.length === 0) {
    return schema;
  }
  const [head, ...tail] = path;
  if (head === undefined) {
    return schema;
  }
  if (head === ARRAY_ITEM_SEGMENT) {
    if (schema.kind !== 'array') {
      return schema;
    }
    if (tail.length === 0) {
      return {
        ...schema,
        items: { kind: 'any', ...(schema.source ? { source: { ...schema.source } } : {}) },
      };
    }
    return {
      ...schema,
      items: deleteSchemaAtPath(schema.items ?? { kind: 'any' }, tail),
    };
  }
  if (schema.kind !== 'object') {
    return schema;
  }
  if (tail.length === 0) {
    const properties = { ...(schema.properties ?? {}) };
    delete properties[head];
    return {
      ...schema,
      properties,
    };
  }
  return {
    ...schema,
    properties: {
      ...(schema.properties ?? {}),
      [head]: deleteSchemaAtPath(schema.properties?.[head] ?? emptySchema, tail),
    },
  };
}

function renameObjectPropertyAtPath(
  schema: ContextValueSchema,
  path: readonly TreePathSegment[],
  nextName: string,
): ContextValueSchema {
  if (path.length === 0) {
    return schema;
  }
  const parentPath = path.slice(0, -1);
  const currentKey = path[path.length - 1];
  if (currentKey === undefined) {
    return schema;
  }
  if (currentKey === ARRAY_ITEM_SEGMENT) {
    return schema;
  }
  const parentSchema = getSchemaAtPath(schema, parentPath);
  if (parentSchema?.kind !== 'object') {
    return schema;
  }
  const normalized = normalizeContextFieldName(nextName);
  if (!normalized || normalized === currentKey || parentSchema.properties?.[normalized]) {
    return schema;
  }
  const properties = { ...(parentSchema.properties ?? {}) };
  const currentValue = properties[currentKey];
  delete properties[currentKey];
  if (currentValue) {
    properties[normalized] = currentValue;
  }
  return updateSchemaAtPath(schema, parentPath, () => ({
    ...parentSchema,
    properties,
  }));
}

function addObjectPropertyAtPath(
  schema: ContextValueSchema,
  path: readonly TreePathSegment[],
  key: string,
  value: ContextValueSchema,
): ContextValueSchema {
  const parentSchema = getSchemaAtPath(schema, path);
  if (parentSchema?.kind !== 'object') {
    return schema;
  }
  return updateSchemaAtPath(schema, path, () => ({
    ...parentSchema,
    properties: {
      ...(parentSchema.properties ?? {}),
      [key]: value,
    },
  }));
}

function getEditableSource(
  currentSchema: ContextValueSchema | undefined,
  fallbackSource?: ContextSchemaSource,
): ContextSchemaSource | undefined {
  if (currentSchema?.source?.type === 'manual') {
    return { ...currentSchema.source };
  }
  if (fallbackSource) {
    return { ...fallbackSource };
  }
  return undefined;
}

function coerceSchemaKind(
  currentSchema: ContextValueSchema | undefined,
  kind: ContextValueSchemaKind,
  fallbackSource?: ContextSchemaSource,
): ContextValueSchema {
  const nextSchema = createContextSchemaForKind(
    kind,
    getEditableSource(currentSchema, fallbackSource),
  );
  return {
    ...nextSchema,
    ...(currentSchema?.required !== undefined ? { required: currentSchema.required } : {}),
    ...(currentSchema?.description ? { description: currentSchema.description } : {}),
    ...(currentSchema?.nullable !== undefined ? { nullable: currentSchema.nullable } : {}),
  };
}

function mergeLocalObjectExtensions(
  currentSchema: ContextValueSchema | undefined,
  nextSchema: ContextValueSchema,
): ContextValueSchema {
  if (currentSchema?.kind !== 'object' || nextSchema.kind !== 'object') {
    return nextSchema;
  }
  const nextProperties = { ...(nextSchema.properties ?? {}) };
  for (const [key, child] of Object.entries(currentSchema.properties ?? {})) {
    if (!(key in nextProperties)) {
      nextProperties[key] = cloneContextValueSchema(child);
    }
  }
  return {
    ...nextSchema,
    properties: nextProperties,
  };
}

function applyPickedSchema(
  currentSchema: ContextValueSchema | undefined,
  pickerState: PickerState,
): ContextValueSchema {
  if (pickerState.typeValue === COMPONENT_TABLE_DATA_TYPE_VALUE) {
    return {
      ...createComponentTableDataSchema(pickerState.fallbackSource?.id ?? 'tableData'),
      ...(pickerState.fallbackSource ? { source: { ...pickerState.fallbackSource } } : {}),
      ...(currentSchema?.required !== undefined ? { required: currentSchema.required } : {}),
      ...(currentSchema?.description ? { description: currentSchema.description } : {}),
    };
  }

  if (pickerState.typeValue !== METADATA_OBJECT_TYPE_VALUE) {
    const nextSchema = coerceSchemaKind(
      currentSchema,
      pickerState.typeValue as ContextValueSchemaKind,
      pickerState.fallbackSource,
    );
    if (pickerState.typeValue === 'array') {
      return {
        ...nextSchema,
        kind: 'array',
        items:
          pickerState.pendingArrayItemSchema ??
          (currentSchema?.kind === 'array' && currentSchema.items
            ? cloneContextValueSchema(currentSchema.items)
            : { kind: 'any', source: pickerState.fallbackSource }),
      };
    }
    return nextSchema;
  }
  if (!pickerState.pendingReferenceSchema) {
    return currentSchema ? cloneContextValueSchema(currentSchema) : { kind: 'any' };
  }
  const nextSchema = mergeLocalObjectExtensions(
    currentSchema,
    cloneContextValueSchema(pickerState.pendingReferenceSchema),
  );
  const editableSource = getEditableSource(currentSchema, pickerState.fallbackSource);
  return {
    ...nextSchema,
    ...(editableSource ? { source: editableSource } : {}),
    ...(currentSchema?.required !== undefined ? { required: currentSchema.required } : {}),
  };
}

async function resolveLatestTypeRefSchema(
  schema: ContextValueSchema,
  executeCommand: HostCommandExecute | undefined,
): Promise<ContextValueSchema | null> {
  if (!schema.typeRef || !executeCommand) {
    return null;
  }
  if (schema.typeRef.kind === 'metadata-table') {
    const result = await executeCommand('locode.database.getMetadataTableSchema', {
      tableId: schema.typeRef.id,
    });
    if (!isContextValueSchema(result)) {
      return null;
    }
    if (schema.typeRef.fields?.length) {
      return createMetadataObjectContextSchema(result, schema.typeRef.fields);
    }
    return {
      ...cloneContextValueSchema(result),
      ...(schema.source ? { source: { ...schema.source } } : {}),
      typeRef: { ...schema.typeRef },
    };
  }
  if (schema.typeRef.kind === 'gateway-input' || schema.typeRef.kind === 'gateway-output') {
    const result = await executeCommand('locode.schema.resolveGatewaySchema', {
      fileId: schema.typeRef.id,
    });
    if (!result || typeof result !== 'object') {
      return null;
    }
    const gatewayResult = result as {
      fileId?: string | undefined;
      fileName?: string | undefined;
      inputSchema?: Record<string, ContextValueSchema> | undefined;
      outputSchema?: ContextValueSchema | undefined;
    };
    if (schema.typeRef.kind === 'gateway-input') {
      return {
        kind: 'object',
        properties: Object.fromEntries(
          Object.entries(gatewayResult.inputSchema ?? {}).map(([key, value]) => [
            key,
            cloneContextValueSchema(value),
          ]),
        ),
        ...(schema.source ? { source: { ...schema.source } } : {}),
        typeRef: { ...schema.typeRef },
      };
    }
    if (gatewayResult.outputSchema) {
      return {
        ...cloneContextValueSchema(gatewayResult.outputSchema),
        ...(schema.source ? { source: { ...schema.source } } : {}),
        typeRef: { ...schema.typeRef },
      };
    }
  }
  return null;
}

function useResolvedTypeRefSchema(
  schema: ContextValueSchema,
  executeCommand: HostCommandExecute | undefined,
): {
  resolvedSchema?: ContextValueSchema | undefined;
  previewStatus: 'live' | 'snapshot';
} {
  const [resolvedSchema, setResolvedSchema] = useState<ContextValueSchema | undefined>(undefined);
  const [previewStatus, setPreviewStatus] = useState<'live' | 'snapshot'>('snapshot');
  const typeRefKey = schema.typeRef ? getContextTypeRefKey(schema.typeRef) : '';

  useEffect(() => {
    if (!schema.typeRef) {
      setResolvedSchema(undefined);
      setPreviewStatus('live');
      return undefined;
    }

    let cancelled = false;
    setPreviewStatus('snapshot');
    setResolvedSchema(undefined);
    void resolveLatestTypeRefSchema(schema, executeCommand)
      .then((resolved) => {
        if (cancelled) {
          return;
        }
        if (resolved) {
          setResolvedSchema(resolved);
          setPreviewStatus('live');
        } else {
          setPreviewStatus('snapshot');
        }
      })
      .catch(() => {
        if (!cancelled) {
          setPreviewStatus('snapshot');
        }
      });

    return () => {
      cancelled = true;
    };
  }, [executeCommand, schema.kind, typeRefKey]);

  return { resolvedSchema, previewStatus };
}

function buildPickerTitle(options: {
  isRoot: boolean;
  label: string;
  isArrayItem?: boolean | undefined;
}): string {
  if (options.isRoot) {
    return i18n.t('contextUi.select.objectType', { ns: 'editorUi' });
  }
  if (options.isArrayItem) {
    return i18n.t('contextUi.select.fieldItemType', { ns: 'editorUi', name: options.label });
  }
  return i18n.t('contextUi.select.fieldType', { ns: 'editorUi', name: options.label });
}

function TreeTypeButton({
  schema,
  disabled,
  onClick,
  testId,
  previewStatus,
}: {
  schema: ContextValueSchema;
  disabled?: boolean | undefined;
  onClick?: (() => void) | undefined;
  testId?: string | undefined;
  previewStatus?: 'live' | 'snapshot' | undefined;
}) {
  useCurrentLocale();
  if (schema.typeRef) {
    return (
      <button
        type="button"
        data-testid={testId}
        disabled={disabled}
        onClick={onClick}
        className={[
          'inline-flex max-w-full items-center gap-1 rounded border px-2 py-0.5 text-[10px] leading-4',
          disabled
            ? 'cursor-default border-border-ide/60 bg-bg-sidebar/30 text-text-secondary'
            : 'border-primary/20 bg-primary/8 text-primary hover:bg-primary/12',
        ].join(' ')}
      >
        <SchemaKindIcon schema={schema} />
        <span className="shrink-0 rounded bg-primary/12 px-1 text-[10px]">
          {i18n.t('contextUi.types.global', { ns: 'editorUi' })}
        </span>
        <span className="truncate">{getContextTypeRefDisplayLabel(schema)}</span>
        {previewStatus === 'snapshot' ? (
          <span className="shrink-0 text-text-secondary">
            {i18n.t('contextUi.types.snapshot', { ns: 'editorUi' })}
          </span>
        ) : null}
      </button>
    );
  }

  return (
    <button
      type="button"
      data-testid={testId}
      disabled={disabled}
      onClick={onClick}
      className={[
        'inline-flex items-center gap-1 rounded px-2 py-0.5 text-[10px] leading-4',
        disabled
          ? 'cursor-default bg-text-primary/5 text-text-secondary'
          : 'bg-primary/8 text-primary hover:bg-primary/12 hover:text-primary',
      ].join(' ')}
    >
      <SchemaKindIcon schema={schema} />
      {getSchemaKindLabel(schema)}
    </button>
  );
}

function TreeNodeRow({
  depth,
  label,
  schema,
  schemaId,
  expanded,
  expandable,
  onToggle,
  editableName,
  onNameChange,
  readOnlySource,
  isRoot,
  previewStatus,
  onTypeClick,
  onRequiredToggle,
  onDelete,
  onAddField,
}: {
  depth: number;
  label: string;
  schema: ContextValueSchema;
  schemaId: string;
  expanded: boolean;
  expandable: boolean;
  onToggle: (() => void) | undefined;
  editableName: boolean;
  onNameChange: ((value: string) => void) | undefined;
  readOnlySource: boolean;
  isRoot: boolean;
  previewStatus?: 'live' | 'snapshot' | undefined;
  onTypeClick: (() => void) | undefined;
  onRequiredToggle: (() => void) | undefined;
  onDelete: (() => void) | undefined;
  onAddField: (() => void) | undefined;
}) {
  useCurrentLocale();
  return (
    <div
      className="group/schema-row relative flex min-h-[30px] items-center gap-1.5 rounded-sm px-2 py-1 transition-colors hover:bg-primary/8"
      style={{ paddingLeft: `${depth * 16 + 6}px` }}
    >
      {depth > 0 ? (
        <span
          className="pointer-events-none absolute bottom-0 top-0 border-l border-border-ide/60"
          style={{ left: `${depth * 16 + 14}px` }}
        />
      ) : null}
      {expandable ? (
        <button
          type="button"
          onClick={onToggle}
          className="relative z-10 shrink-0 rounded bg-bg-panel p-0.5 text-text-secondary hover:bg-text-primary/5"
          aria-label={
            expanded
              ? i18n.t('contextUi.actions.collapse', { ns: 'editorUi' })
              : i18n.t('contextUi.actions.expand', { ns: 'editorUi' })
          }
        >
          {expanded ? <ChevronDown size={12} /> : <ChevronRight size={12} />}
        </button>
      ) : (
        <span className="relative z-10 w-[17px] shrink-0" />
      )}

      <SchemaKindIcon schema={schema} className="relative z-10" />

      {editableName ? (
        <input
          data-testid={`page-schema-field-name-${schemaId}`}
          value={label}
          onChange={(event) => onNameChange?.(event.target.value)}
          className={`${fieldNameInputClass} relative z-10 flex-1 font-mono`}
        />
      ) : (
        <span
          className={`min-w-0 flex-1 truncate font-mono text-[11px] ${
            isRoot ? 'font-medium text-text-primary' : 'text-text-primary'
          }`}
          title={label}
        >
          {label}
        </span>
      )}

      {readOnlySource ? (
        <span className="shrink-0 rounded bg-text-primary/5 px-1.5 py-0.5 text-[10px] text-text-secondary">
          <span className="inline-flex items-center gap-1">
            <Lock size={10} />
            {i18n.t('contextUi.fields.sourceReadOnly', { ns: 'editorUi' })}
          </span>
        </span>
      ) : null}

      <TreeTypeButton
        schema={schema}
        disabled={!onTypeClick}
        onClick={onTypeClick}
        testId={`page-schema-type-${schemaId}`}
        previewStatus={previewStatus}
      />

      {!isRoot && onRequiredToggle ? (
        <button
          type="button"
          data-testid={`page-schema-required-${schemaId}`}
          onClick={onRequiredToggle}
          className={[
            'shrink-0 rounded border px-1.5 py-0.5 text-[10px] leading-4',
            schema.required
              ? 'border-danger/20 bg-danger/8 text-danger'
              : 'border-border-ide/70 bg-bg-sidebar/40 text-text-secondary',
          ].join(' ')}
        >
          {i18n.t('contextUi.fields.required', { ns: 'editorUi' })}
        </button>
      ) : schema.required ? (
        <span className="shrink-0 rounded border border-danger/20 bg-danger/8 px-1.5 py-0.5 text-[10px] text-danger">
          {i18n.t('contextUi.fields.required', { ns: 'editorUi' })}
        </span>
      ) : null}

      {onAddField ? (
        <button
          type="button"
          title={i18n.t('contextUi.actions.addField', { ns: 'editorUi' })}
          data-testid={`page-schema-add-field-${schemaId}`}
          onClick={onAddField}
          className="shrink-0 rounded p-1 text-text-secondary opacity-0 transition-opacity hover:bg-text-primary/5 hover:text-text-primary group-hover/schema-row:opacity-100"
        >
          <Plus size={12} />
        </button>
      ) : null}

      {onDelete ? (
        <button
          type="button"
          data-testid={`page-schema-delete-${schemaId}`}
          onClick={onDelete}
          className="shrink-0 rounded p-1 text-text-secondary opacity-0 transition-opacity hover:bg-danger/8 hover:text-danger group-hover/schema-row:opacity-100"
        >
          <Trash2 size={12} />
        </button>
      ) : null}
    </div>
  );
}

function SchemaTreeNode({
  rootSchema,
  schema,
  label,
  depth,
  path,
  fallbackSource,
  executeCommand,
  pluginContext,
  pageSchema,
  onChange,
  onOpenPicker,
  readOnlySource = false,
  parentLabelForArrayItem,
}: {
  rootSchema: ContextValueSchema;
  schema: ContextValueSchema;
  label: string;
  depth: number;
  path: TreePath;
  fallbackSource?: ContextSchemaSource | undefined;
  executeCommand?: HostCommandExecute | undefined;
  pluginContext?: unknown;
  pageSchema?: PageSchema | undefined;
  onChange: (nextSchema: ContextValueSchema) => void;
  onOpenPicker: (
    path: TreePath,
    currentSchema: ContextValueSchema,
    title: string,
    fallbackSource?: ContextSchemaSource | undefined,
  ) => void;
  readOnlySource?: boolean | undefined;
  parentLabelForArrayItem?: string | undefined;
}) {
  useCurrentLocale();
  const { resolvedSchema, previewStatus } = useResolvedTypeRefSchema(schema, executeCommand);
  const schemaId = pathToDomId(path);
  const isRoot = path.length === 0;
  const [expanded, setExpanded] = useState(
    () => isRoot || (schema.kind === 'object' && !schema.typeRef),
  );
  const [newFieldName, setNewFieldName] = useState('');

  useEffect(() => {
    if (!isExpandableSchema(schema, resolvedSchema)) {
      return;
    }
    if (schema.typeRef && !isRoot) {
      return;
    }
    setExpanded(true);
  }, [isRoot, resolvedSchema, schema.kind, schema.typeRef]);

  const childRows = useMemo(() => {
    if (schema.typeRef && schema.kind === 'object') {
      const { refEntries, extensionEntries } = splitContextSchemaRefProperties(
        schema,
        resolvedSchema,
      );
      return [
        ...refEntries.map(([key, child]) => ({
          key,
          schema: child,
          path: [...path, key] as TreePath,
          readOnlySource: true,
        })),
        ...extensionEntries.map(([key, child]) => ({
          key,
          schema: child,
          path: [...path, key] as TreePath,
          readOnlySource: false,
        })),
      ];
    }
    if (schema.kind === 'object') {
      return Object.entries(schema.properties ?? {}).map(([key, child]) => ({
        key,
        schema: child,
        path: [...path, key] as TreePath,
        readOnlySource: false,
      }));
    }
    if (schema.kind === 'array') {
      return [
        {
          get key() {
            return i18n.t('contextUi.types.arrayItem', { ns: 'editorUi' });
          },
          schema: schema.items ?? { kind: 'any' as const },
          path: [...path, ARRAY_ITEM_SEGMENT] as TreePath,
          readOnlySource: false,
        },
      ];
    }
    return [];
  }, [path, resolvedSchema, schema]);

  const expandable = isExpandableSchema(schema, resolvedSchema) && childRows.length > 0;
  const canAddField = !readOnlySource && schema.kind === 'object';
  const addFieldDisabled =
    !newFieldName.trim() ||
    Boolean(schema.properties?.[normalizeContextFieldName(newFieldName.trim())]);

  const handleTypeClick = readOnlySource
    ? undefined
    : () =>
        onOpenPicker(
          path,
          schema,
          buildPickerTitle({
            isRoot,
            label: parentLabelForArrayItem ?? label,
            isArrayItem: path[path.length - 1] === ARRAY_ITEM_SEGMENT,
          }),
          fallbackSource,
        );

  const handleRename = readOnlySource
    ? undefined
    : (nextName: string) => {
        const normalized = normalizeContextFieldName(nextName);
        if (!normalized || normalized === label) {
          return;
        }
        onChange(renameObjectPropertyAtPath(rootSchema, path, normalized));
      };

  const handleRequiredToggle =
    readOnlySource || isRoot
      ? undefined
      : () => {
          onChange(
            updateSchemaAtPath(rootSchema, path, (current) => ({
              ...(current ? cloneContextValueSchema(current) : { kind: 'any' as const }),
              required: !current?.required,
            })),
          );
        };

  const handleDelete =
    readOnlySource || isRoot ? undefined : () => onChange(deleteSchemaAtPath(rootSchema, path));
  const handleAddFieldButton = canAddField ? () => setExpanded(true) : undefined;
  const handleAddField = () => {
    const key = normalizeContextFieldName(newFieldName.trim());
    if (!key || schema.properties?.[key]) {
      return;
    }
    onChange(
      addObjectPropertyAtPath(
        rootSchema,
        path,
        key,
        createContextSchemaForKind('any', createManualSource(key)),
      ),
    );
    setNewFieldName('');
    setExpanded(true);
  };

  return (
    <div className="flex flex-col">
      <TreeNodeRow
        depth={depth}
        label={label}
        schema={schema}
        schemaId={schemaId}
        expanded={expanded}
        expandable={expandable}
        onToggle={expandable ? () => setExpanded((current) => !current) : undefined}
        editableName={!isRoot && !readOnlySource && path[path.length - 1] !== ARRAY_ITEM_SEGMENT}
        onNameChange={handleRename}
        readOnlySource={readOnlySource}
        isRoot={isRoot}
        previewStatus={schema.typeRef ? previewStatus : undefined}
        onTypeClick={handleTypeClick}
        onRequiredToggle={handleRequiredToggle}
        onDelete={handleDelete}
        onAddField={handleAddFieldButton}
      />

      {schema.typeRef ? (
        <div
          className="pb-1 text-[10px] text-text-secondary"
          style={{ paddingLeft: `${depth * 16 + 31}px` }}
        >
          <span className="inline-flex items-center gap-1">
            <Link2 size={10} />
            <span>{getContextTypeRefKindLabel(schema.typeRef)}</span>
            <span>·</span>
            <span>{getContextTypeRefDisplayLabel(schema)}</span>
            <span>·</span>
            <span>
              {getContextTypeRefFieldCount(schema, resolvedSchema)}{' '}
              {i18n.t('contextUi.fields.countSuffix', { ns: 'editorUi' })}
            </span>
            {previewStatus === 'snapshot' ? (
              <span>{i18n.t('contextUi.types.snapshotSuffix', { ns: 'editorUi' })}</span>
            ) : null}
          </span>
        </div>
      ) : null}

      {expanded ? (
        <div className="flex flex-col">
          {childRows.map((child) => (
            <SchemaTreeNode
              key={`${schemaId}-${child.key}-${child.readOnlySource ? 'source' : 'local'}`}
              rootSchema={rootSchema}
              schema={child.schema}
              label={child.key}
              depth={depth + 1}
              path={child.path}
              fallbackSource={createManualSource(
                child.path[child.path.length - 1] === ARRAY_ITEM_SEGMENT ? label : child.key,
                child.schema.source,
              )}
              executeCommand={executeCommand}
              pluginContext={pluginContext}
              pageSchema={pageSchema}
              onChange={onChange}
              onOpenPicker={onOpenPicker}
              readOnlySource={child.readOnlySource}
              parentLabelForArrayItem={
                child.key === i18n.t('contextUi.types.arrayItem', { ns: 'editorUi' })
                  ? label
                  : undefined
              }
            />
          ))}

          {canAddField && !readOnlySource ? (
            <div
              className="flex items-center gap-1.5 py-1 pr-2"
              style={{ paddingLeft: `${(depth + 1) * 16 + 23}px` }}
            >
              <input
                data-testid={`page-schema-new-field-${schemaId}`}
                value={newFieldName}
                onChange={(event) => setNewFieldName(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === 'Enter') {
                    handleAddField();
                  }
                }}
                placeholder={i18n.t('contextUi.fields.name', { ns: 'editorUi' })}
                className={`${fieldInputClass} flex-1`}
              />
              <button
                type="button"
                data-testid={`page-schema-confirm-add-field-${schemaId}`}
                onClick={handleAddField}
                disabled={addFieldDisabled}
                className="rounded bg-primary/10 px-2 py-1 text-[11px] text-primary disabled:opacity-50"
              >
                {i18n.t('contextUi.actions.addField', { ns: 'editorUi' })}
              </button>
            </div>
          ) : null}

          {expandable && childRows.length === 0 ? (
            <div
              className="py-1 text-[10px] text-text-secondary"
              style={{ paddingLeft: `${(depth + 1) * 16 + 23}px` }}
            >
              {i18n.t('contextUi.empty.childFields', { ns: 'editorUi' })}
            </div>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

export interface PageContextSchemaTreeEditorProps {
  value?: ContextValueSchema | undefined;
  onChange: (schema: ContextValueSchema) => void;
  source?: ContextSchemaSource | undefined;
  pluginContext?: unknown;
  pageSchema?: PageSchema | undefined;
  rootLabel?: string | undefined;
}

export function PageContextSchemaTreeEditor({
  value,
  onChange,
  source,
  pluginContext,
  pageSchema,
  rootLabel = 'schema',
}: PageContextSchemaTreeEditorProps) {
  useCurrentLocale();
  const safeSchema = value ? cloneContextValueSchema(value) : { kind: 'any' as const };
  const executeCommand = getHostCommandExecute(pluginContext);
  const [pickerState, setPickerState] = useState<PickerState | null>(null);

  const handleOpenPicker = (
    path: TreePath,
    currentSchema: ContextValueSchema,
    title: string,
    fallbackSource?: ContextSchemaSource,
  ) => {
    setPickerState({
      path: [...path],
      title,
      typeValue: getSchemaTypePickerValue(currentSchema),
      pendingReferenceSchema: currentSchema.typeRef ? cloneContextValueSchema(currentSchema) : null,
      pendingArrayItemSchema:
        currentSchema.kind === 'array' && currentSchema.items
          ? cloneContextValueSchema(currentSchema.items)
          : { kind: 'any' },
      fallbackSource,
    });
  };

  const handleApplyPicker = () => {
    if (!pickerState?.path) {
      return;
    }
    const currentSchema = getSchemaAtPath(safeSchema, pickerState.path);
    const nextSchema = applyPickedSchema(currentSchema, pickerState);
    onChange(updateSchemaAtPath(safeSchema, pickerState.path, () => nextSchema));
    setPickerState(null);
  };

  const handlePickerTypeValueChange = React.useCallback((nextTypeValue: ContextSchemaTypeValue) => {
    setPickerState((current) =>
      current
        ? {
            ...current,
            typeValue: nextTypeValue,
            pendingReferenceSchema:
              nextTypeValue === METADATA_OBJECT_TYPE_VALUE ? current.pendingReferenceSchema : null,
            pendingArrayItemSchema:
              nextTypeValue === 'array'
                ? (current.pendingArrayItemSchema ?? { kind: 'any' })
                : current.pendingArrayItemSchema,
          }
        : current,
    );
  }, []);

  const handlePickerReferenceSchemaChange = React.useCallback(
    (nextSchema: ContextValueSchema | null) => {
      setPickerState((current) =>
        current ? { ...current, pendingReferenceSchema: nextSchema } : current,
      );
    },
    [],
  );

  const handlePickerArrayItemSchemaChange = React.useCallback(
    (nextSchema: ContextValueSchema | null) => {
      setPickerState((current) =>
        current ? { ...current, pendingArrayItemSchema: nextSchema } : current,
      );
    },
    [],
  );
  const pickerSchemaId = pickerState?.path ? pathToDomId(pickerState.path) : 'root';

  return (
    <div
      data-testid="page-context-schema-tree-editor"
      className="relative flex min-h-0 flex-col rounded border border-border-ide/60 bg-bg-sidebar/30 py-1"
    >
      <SchemaTreeNode
        rootSchema={safeSchema}
        schema={safeSchema}
        label={rootLabel}
        depth={0}
        path={[]}
        fallbackSource={source}
        executeCommand={executeCommand}
        pluginContext={pluginContext}
        pageSchema={pageSchema}
        onChange={onChange}
        onOpenPicker={handleOpenPicker}
      />
      {pickerState ? (
        <div className="absolute left-2 right-2 top-8 z-50">
          <SchemaTypePickerPopover
            title={pickerState.title}
            typeValue={pickerState.typeValue}
            onTypeValueChange={handlePickerTypeValueChange}
            executeCommand={executeCommand}
            pluginContext={pluginContext}
            pageSchema={pageSchema}
            pendingReferenceSchema={pickerState.pendingReferenceSchema}
            onReferenceSchemaChange={handlePickerReferenceSchemaChange}
            pendingArrayItemSchema={pickerState.pendingArrayItemSchema}
            onArrayItemSchemaChange={(nextSchema) => handlePickerArrayItemSchemaChange(nextSchema)}
            onClose={() => setPickerState(null)}
            onApply={handleApplyPicker}
            testIdPrefix={`page-schema-picker-${pickerSchemaId}`}
            className="h-[520px] max-h-[calc(100vh-260px)]"
          />
        </div>
      ) : null}
      <div className="border-t border-border-ide/50 px-3 py-2 text-[10px] text-text-secondary">
        {i18n.t('contextUi.help.fieldEditing', { ns: 'editorUi' })}
      </div>
    </div>
  );
}
