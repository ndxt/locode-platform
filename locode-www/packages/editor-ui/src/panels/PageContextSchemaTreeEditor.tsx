import React, { useEffect, useMemo, useState } from 'react';
import {
  JsonEditor,
  type JsonData,
  type NodeData,
  type ThemeInput,
  type UpdateFunction,
} from 'json-edit-react';
import { ChevronDown, ChevronRight, Trash2 } from 'lucide-react';
import type {
  ContextSchemaSource,
  ContextValueSchema,
  ContextValueSchemaKind,
} from '@shenbi/schema';
import { cloneContextValueSchema } from '@shenbi/schema';
import { createContextSchemaForKind, normalizeContextFieldName } from '../context-schema-editor';
import {
  collectSchemaPreviewRows,
  getContextTypeRefDisplayLabel,
  getContextTypeRefKindLabel,
  splitContextSchemaRefProperties,
} from '../context-schema-ref-utils';
import {
  CONTEXT_SCHEMA_TYPE_OPTIONS,
  METADATA_OBJECT_TYPE_VALUE,
  ContextTypePicker,
  getHostCommandExecute,
  getSchemaTypePickerValue,
  type ContextSchemaTypeValue,
} from './ContextMetadataSchemaPicker';
import { createMetadataObjectContextSchema } from './page-context-schema-presets';

type CompactSchemaValue = string | CompactSchemaObject | CompactSchemaValue[];
interface CompactSchemaObject {
  [key: string]: CompactSchemaValue;
}
type CompactPathSegment = string | number;
interface JsonEditorCustomButton {
  Element: React.FC<{ nodeData: NodeData }>;
  onClick: (nodeData: NodeData, event: React.MouseEvent) => void;
}

const COMPACT_PRIMITIVE_KINDS = new Set<ContextValueSchemaKind>([
  'string',
  'number',
  'boolean',
  'any',
  'void',
]);

const compactTreeTheme: ThemeInput = {
  styles: {
    container: {
      backgroundColor: 'transparent',
      color: 'inherit',
      fontFamily:
        'ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, "Liberation Mono", monospace',
      fontSize: '11px',
      lineHeight: 1.45,
      padding: '4px 4px 4px 18px',
      minWidth: '0',
      width: '100%',
    },
    collection: {},
    collectionInner: {},
    collectionElement: {},
    dropZone: { borderColor: 'transparent' },
    property: { color: '#0f62fe', fontWeight: 500 },
    bracket: { color: '#64748b', fontWeight: 600 },
    itemCount: { color: '#94a3b8', fontSize: '10px' },
    string: { color: '#2563eb' },
    number: { color: '#7c3aed' },
    boolean: { color: '#047857' },
    null: { color: '#dc2626' },
    input: {
      backgroundColor: 'var(--color-bg-sidebar, #fff)',
      border: '1px solid var(--color-border-ide, #d8dee9)',
      borderRadius: 4,
      color: 'inherit',
      fontSize: '11px',
    },
    inputHighlight: { backgroundColor: 'rgba(15, 98, 254, 0.12)' },
    error: { color: '#dc2626', fontSize: '10px', fontWeight: 500 },
    iconCollection: { color: '#64748b' },
    iconEdit: { color: '#64748b' },
    iconDelete: { color: '#dc2626' },
    iconAdd: { color: '#0f62fe' },
    iconCopy: { color: '#64748b' },
    iconOk: { color: '#047857' },
    iconCancel: { color: '#dc2626' },
  },
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function isCompactPrimitiveKind(value: unknown): value is ContextValueSchemaKind {
  return typeof value === 'string' && COMPACT_PRIMITIVE_KINDS.has(value as ContextValueSchemaKind);
}

function pathToId(path: readonly CompactPathSegment[]): string {
  if (path.length === 0) {
    return 'root';
  }
  return path.map((segment) => String(segment).replace(/[^a-zA-Z0-9_]/g, '_')).join('__');
}

function formatCompactPath(path: readonly CompactPathSegment[]): string {
  if (path.length === 0) {
    return 'root';
  }
  return path.map((segment) => (typeof segment === 'number' ? 'item' : segment)).join('.');
}

function createManualSource(id: string, fallback?: ContextSchemaSource): ContextSchemaSource {
  return fallback ?? { type: 'manual', id };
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

interface ValidationResult {
  valid: boolean;
  message?: string | undefined;
}

export function validateCompactSchemaTree(value: JsonData): ValidationResult {
  return validateCompactSchemaValue(value, []);
}

function validateCompactSchemaValue(value: unknown, path: CompactPathSegment[]): ValidationResult {
  if (Array.isArray(value)) {
    if (value.length !== 1) {
      return { valid: false, message: 'Array schema must keep exactly one item descriptor.' };
    }
    return validateCompactSchemaValue(value[0], [...path, 0]);
  }

  if (isRecord(value)) {
    const seen = new Set<string>();
    for (const [key, child] of Object.entries(value)) {
      const normalized = normalizeContextFieldName(key);
      if (!normalized || normalized !== key) {
        return { valid: false, message: 'Field names may only use letters, numbers, and _.' };
      }
      if (seen.has(normalized)) {
        return { valid: false, message: `Duplicate field name: ${normalized}` };
      }
      seen.add(normalized);
      const childResult = validateCompactSchemaValue(child, [...path, key]);
      if (!childResult.valid) {
        return childResult;
      }
    }
    return { valid: true };
  }

  if (!isCompactPrimitiveKind(value)) {
    return {
      valid: false,
      message: 'Primitive schema values must be string, number, boolean, any, or void.',
    };
  }

  return { valid: true };
}

function isArrayDescriptorPath(path: readonly CompactPathSegment[]): boolean {
  return typeof path[path.length - 1] === 'number';
}

function isFieldPath(path: readonly CompactPathSegment[]): boolean {
  const last = path[path.length - 1];
  return path.length > 0 && typeof last === 'string';
}

function getSchemaAtCompactPath(
  schema: ContextValueSchema | undefined,
  path: readonly CompactPathSegment[],
): ContextValueSchema | undefined {
  let current = schema;
  for (const segment of path) {
    if (!current) {
      return undefined;
    }
    if (typeof segment === 'number') {
      current = current.kind === 'array' ? current.items : undefined;
    } else {
      current = current.kind === 'object' ? current.properties?.[segment] : undefined;
    }
  }
  return current;
}

function updateSchemaAtCompactPath(
  schema: ContextValueSchema,
  path: readonly CompactPathSegment[],
  updater: (current: ContextValueSchema | undefined) => ContextValueSchema,
): ContextValueSchema {
  if (path.length === 0) {
    return updater(schema);
  }

  const head = path[0]!;
  const tail = path.slice(1);
  if (typeof head === 'number') {
    const arraySchema =
      schema.kind === 'array'
        ? cloneContextValueSchema(schema)
        : createContextSchemaForKind('array');
    return {
      ...arraySchema,
      kind: 'array',
      items: updateSchemaAtCompactPath(arraySchema.items ?? { kind: 'any' }, tail, updater),
    };
  }

  const objectSchema =
    schema.kind === 'object'
      ? cloneContextValueSchema(schema)
      : createContextSchemaForKind('object');
  return {
    ...objectSchema,
    kind: 'object',
    properties: {
      ...(objectSchema.properties ?? {}),
      [head]: updateSchemaAtCompactPath(
        objectSchema.properties?.[head] ?? { kind: 'any' },
        tail,
        updater,
      ),
    },
  };
}

function isContextValueSchema(value: unknown): value is ContextValueSchema {
  return Boolean(
    value && typeof value === 'object' && typeof (value as { kind?: unknown }).kind === 'string',
  );
}

function hasAnyTypeRef(schema: ContextValueSchema | undefined): boolean {
  if (!schema) {
    return false;
  }
  if (schema.typeRef) {
    return true;
  }
  if (schema.kind === 'object') {
    return Object.values(schema.properties ?? {}).some((child) => hasAnyTypeRef(child));
  }
  if (schema.kind === 'array') {
    return hasAnyTypeRef(schema.items);
  }
  return (schema.oneOf ?? []).some((child) => hasAnyTypeRef(child));
}

function isExpandableSchema(schema: ContextValueSchema): boolean {
  return Boolean(schema.typeRef || schema.kind === 'object' || schema.kind === 'array');
}

function getManualSourceForPath(path: readonly CompactPathSegment[]): ContextSchemaSource {
  const id = formatCompactPath(path);
  return { type: 'manual', id };
}

function setSchemaSourceForRootExtension(
  rootSchema: ContextValueSchema,
  path: readonly CompactPathSegment[],
  schema: ContextValueSchema,
): ContextValueSchema {
  if (!rootSchema.typeRef || path.length === 0 || typeof path[path.length - 1] !== 'string') {
    return schema;
  }
  return {
    ...schema,
    source: getManualSourceForPath(path),
  };
}

async function resolveLatestTypeRefSchema(
  schema: ContextValueSchema,
  executeCommand: ((commandId: string, payload?: unknown) => Promise<unknown>) | undefined,
  pluginContext: unknown,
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
  void pluginContext;
  return null;
}

function useResolvedTypeRefSchema(
  schema: ContextValueSchema,
  executeCommand: ((commandId: string, payload?: unknown) => Promise<unknown>) | undefined,
  pluginContext: unknown,
): { resolvedSchema?: ContextValueSchema | undefined; previewStatus: 'live' | 'snapshot' } {
  const [resolvedSchema, setResolvedSchema] = useState<ContextValueSchema | undefined>(undefined);
  const [previewStatus, setPreviewStatus] = useState<'live' | 'snapshot'>('snapshot');

  useEffect(() => {
    let cancelled = false;
    setResolvedSchema(undefined);
    setPreviewStatus('snapshot');
    void resolveLatestTypeRefSchema(schema, executeCommand, pluginContext)
      .then((resolved) => {
        if (cancelled) {
          return;
        }
        if (resolved) {
          setResolvedSchema(resolved);
          setPreviewStatus('live');
        }
      })
      .catch(() => {
        if (!cancelled) {
          setResolvedSchema(undefined);
          setPreviewStatus('snapshot');
        }
      });
    return () => {
      cancelled = true;
    };
  }, [executeCommand, pluginContext, schema]);

  return { resolvedSchema, previewStatus };
}

interface RefAwareTreeHandlers {
  onKindChange: (path: readonly CompactPathSegment[], kind: ContextSchemaTypeValue) => void;
  onRequiredToggle: (path: readonly CompactPathSegment[]) => void;
  onAddObjectField: (
    path: readonly CompactPathSegment[],
    rawName: string,
    reservedFieldKeys?: ReadonlySet<string>,
  ) => boolean;
  onRenameObjectField: (
    path: readonly CompactPathSegment[],
    fromKey: string,
    rawName: string,
    reservedFieldKeys?: ReadonlySet<string>,
  ) => boolean;
  onDeleteObjectField: (path: readonly CompactPathSegment[], key: string) => void;
}

interface RefAwareSchemaNodeProps {
  schema: ContextValueSchema;
  path: CompactPathSegment[];
  editable: boolean;
  source?: ContextSchemaSource | undefined;
  executeCommand?: ((commandId: string, payload?: unknown) => Promise<unknown>) | undefined;
  pluginContext?: unknown;
  handlers: RefAwareTreeHandlers;
}

function GlobalTypeSchemaPreview({
  schema,
  resolvedSchema,
  previewStatus,
}: {
  schema: ContextValueSchema;
  resolvedSchema?: ContextValueSchema | undefined;
  previewStatus: 'live' | 'snapshot';
}) {
  const [fieldsOpen, setFieldsOpen] = useState(false);
  const rows = collectSchemaPreviewRows(schema, resolvedSchema);
  const displayLabel = getContextTypeRefDisplayLabel(schema);

  return (
    <div
      data-testid="page-context-schema-type-ref-preview"
      className="flex min-w-0 flex-col gap-2 rounded border border-primary/20 bg-primary/[0.03] p-2"
    >
      <div className="flex min-w-0 items-center gap-1.5">
        <span className="shrink-0 rounded bg-primary/10 px-1.5 py-0.5 text-[10px] font-medium text-primary">
          全局类型
        </span>
        <span className="shrink-0 text-[10px] text-text-secondary">
          {getContextTypeRefKindLabel(schema.typeRef)}
        </span>
        <span className="min-w-0 truncate text-[11px] font-medium" title={displayLabel}>
          {displayLabel}
        </span>
        <span className="ml-auto shrink-0 text-[10px] text-text-secondary/70">
          {rows.length} fields
        </span>
      </div>
      <div className="flex min-w-0 items-center justify-between gap-2 text-[10px] text-text-secondary/70">
        <span>{previewStatus === 'live' ? '最新字段预览' : '快照字段预览'}</span>
        <button
          type="button"
          data-testid="page-context-schema-type-ref-toggle-fields"
          onClick={() => setFieldsOpen((current) => !current)}
          className="rounded px-1.5 py-0.5 text-primary hover:bg-primary/10"
        >
          {fieldsOpen ? '收起字段预览' : '查看字段预览'}
        </button>
      </div>
      {fieldsOpen ? (
        <div
          data-testid="page-context-schema-type-ref-fields"
          className="max-h-[260px] overflow-y-auto rounded border border-border-ide/60 bg-bg-panel"
        >
          {rows.length > 0 ? (
            rows.map((row) => (
              <div
                key={row.key}
                className="flex min-w-0 items-center gap-2 border-b border-border-ide/40 px-2 py-1.5 last:border-b-0"
              >
                <span className="min-w-0 flex-1 truncate font-mono text-[11px] text-primary">
                  {row.key}
                </span>
                {row.label ? (
                  <span className="min-w-0 flex-1 truncate text-[10px] text-text-secondary/70">
                    {row.label}
                  </span>
                ) : null}
                <span className="shrink-0 rounded bg-text-primary/5 px-1 text-[10px] text-text-secondary">
                  {row.kind}
                </span>
                {row.required ? (
                  <span className="shrink-0 text-[10px] text-danger">必填</span>
                ) : null}
              </div>
            ))
          ) : (
            <div className="px-2 py-4 text-center text-[11px] text-text-secondary/70">
              暂无字段预览
            </div>
          )}
        </div>
      ) : null}
    </div>
  );
}

function SchemaFieldRow({
  fieldKey,
  child,
  parentPath,
  editable,
  source,
  executeCommand,
  pluginContext,
  handlers,
  reservedFieldKeys,
}: {
  fieldKey: string;
  child: ContextValueSchema;
  parentPath: CompactPathSegment[];
  editable: boolean;
  source?: ContextSchemaSource | undefined;
  executeCommand?: ((commandId: string, payload?: unknown) => Promise<unknown>) | undefined;
  pluginContext?: unknown;
  handlers: RefAwareTreeHandlers;
  reservedFieldKeys?: ReadonlySet<string> | undefined;
}) {
  const childPath = [...parentPath, fieldKey];
  const expandable = isExpandableSchema(child);
  const [expanded, setExpanded] = useState(() => !editable && expandable);
  const [nameDraft, setNameDraft] = useState(fieldKey);
  const label = child.typeRef ? getContextTypeRefDisplayLabel(child) : child.kind;

  useEffect(() => {
    setNameDraft(fieldKey);
  }, [fieldKey]);

  return (
    <div className="border-b border-border-ide/40 last:border-b-0">
      <div className="flex min-h-[30px] min-w-0 items-center gap-1.5 px-2 py-1">
        {expandable ? (
          <button
            type="button"
            onClick={() => setExpanded((current) => !current)}
            className="shrink-0 rounded p-0.5 text-text-secondary hover:bg-text-primary/5"
            aria-label={expanded ? '折叠字段' : '展开字段'}
          >
            {expanded ? <ChevronDown size={12} /> : <ChevronRight size={12} />}
          </button>
        ) : (
          <span className="w-[17px] shrink-0" />
        )}
        {editable ? (
          <input
            value={nameDraft}
            onChange={(event) => setNameDraft(event.target.value)}
            onBlur={() => {
              if (!handlers.onRenameObjectField(parentPath, fieldKey, nameDraft, reservedFieldKeys)) {
                setNameDraft(fieldKey);
              }
            }}
            className="h-[24px] min-w-0 flex-1 rounded border border-border-ide bg-bg-sidebar px-1.5 font-mono text-[11px] text-primary outline-none focus:border-primary"
          />
        ) : (
          <span className="min-w-0 flex-1 truncate font-mono text-[11px] text-primary">
            {fieldKey}
          </span>
        )}
        {editable ? (
          <select
            aria-label="Schema type"
            data-testid={`page-schema-type-${pathToId(childPath)}`}
            value={getSchemaTypePickerValue(child)}
            onChange={(event) =>
              handlers.onKindChange(childPath, event.target.value as ContextSchemaTypeValue)
            }
            className="h-[24px] w-[92px] shrink-0 rounded border border-border-ide bg-bg-sidebar px-1 text-[10px] leading-4 text-text-secondary outline-none focus:border-primary"
          >
            {CONTEXT_SCHEMA_TYPE_OPTIONS.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
        ) : (
          <span className="max-w-[110px] shrink-0 truncate text-[10px] text-text-secondary">
            {label}
          </span>
        )}
        {editable ? (
          <button
            type="button"
            data-testid={`page-schema-required-${pathToId(childPath)}`}
            title={child.required ? '取消必填' : '设为必填'}
            onClick={() => handlers.onRequiredToggle(childPath)}
            className={[
              'h-[24px] shrink-0 rounded border px-1 text-[10px] leading-4',
              child.required
                ? 'border-primary/40 bg-primary/10 text-primary'
                : 'border-border-ide bg-bg-sidebar text-text-secondary',
            ].join(' ')}
          >
            req
          </button>
        ) : child.required ? (
          <span className="shrink-0 text-[10px] text-danger">必填</span>
        ) : null}
        {editable ? (
          <button
            type="button"
            title="删除字段"
            onClick={() => handlers.onDeleteObjectField(parentPath, fieldKey)}
            className="flex h-[24px] w-[24px] shrink-0 items-center justify-center rounded text-text-secondary hover:bg-danger/10 hover:text-danger"
          >
            <Trash2 size={12} />
          </button>
        ) : null}
      </div>
      {expanded && expandable ? (
        <div className="ml-4 border-l border-border-ide/60 py-1 pl-2 pr-2">
          <RefAwareSchemaNode
            schema={child}
            path={childPath}
            editable={editable}
            source={source}
            executeCommand={executeCommand}
            pluginContext={pluginContext}
            handlers={handlers}
          />
        </div>
      ) : null}
    </div>
  );
}

function ObjectSchemaFields({
  schema,
  path,
  editable,
  source,
  executeCommand,
  pluginContext,
  handlers,
  entries,
  reservedFieldKeys,
  title = 'Object Fields',
  emptyText = '暂无字段',
}: RefAwareSchemaNodeProps & {
  entries?: Array<[string, ContextValueSchema]> | undefined;
  reservedFieldKeys?: ReadonlySet<string> | undefined;
  title?: string | undefined;
  emptyText?: string | undefined;
}) {
  const [newFieldName, setNewFieldName] = useState('');
  const fieldEntries = entries ?? Object.entries(schema.properties ?? {});

  return (
    <div className="rounded border border-border-ide/60 bg-bg-sidebar/40">
      <div className="flex min-w-0 items-center justify-between border-b border-border-ide/50 px-2 py-1.5">
        <span className="text-[11px] font-medium text-text-secondary">{title}</span>
        <span className="text-[10px] text-text-secondary/70">{fieldEntries.length} fields</span>
      </div>
      {fieldEntries.length > 0 ? (
        fieldEntries.map(([key, child]) => (
          <SchemaFieldRow
            key={key}
            fieldKey={key}
            child={child}
            parentPath={path}
            editable={editable}
            source={source}
            executeCommand={executeCommand}
            pluginContext={pluginContext}
            handlers={handlers}
            reservedFieldKeys={reservedFieldKeys}
          />
        ))
      ) : (
        <div className="px-2 py-3 text-center text-[11px] text-text-secondary/70">
          {emptyText}
        </div>
      )}
      {editable ? (
        <form
          className="flex min-w-0 items-center gap-1 border-t border-border-ide/50 px-2 py-1.5"
          onSubmit={(event) => {
            event.preventDefault();
            if (handlers.onAddObjectField(path, newFieldName, reservedFieldKeys)) {
              setNewFieldName('');
            }
          }}
        >
          <input
            value={newFieldName}
            onChange={(event) => setNewFieldName(event.target.value)}
            placeholder="字段名"
            className="h-[24px] min-w-0 flex-1 rounded border border-border-ide bg-bg-sidebar px-1.5 text-[10px] leading-4 outline-none placeholder:text-text-secondary/50 focus:border-primary"
          />
          <button
            type="submit"
            title="添加字段"
            disabled={!newFieldName.trim()}
            className="h-[24px] rounded bg-primary/10 px-1.5 text-[10px] text-primary disabled:opacity-40"
          >
            添加字段
          </button>
        </form>
      ) : null}
    </div>
  );
}

function ArraySchemaNode({
  schema,
  path,
  editable,
  source,
  executeCommand,
  pluginContext,
  handlers,
}: RefAwareSchemaNodeProps) {
  const itemSchema = schema.items ?? { kind: 'any' as const };
  const itemPath = [...path, 0];
  return (
    <div className="flex min-w-0 flex-col gap-1.5 rounded border border-border-ide/60 bg-bg-sidebar/40 p-2">
      <div className="flex min-w-0 items-center gap-1.5">
        <span className="text-[10px] text-text-secondary">Item Type</span>
        {editable ? (
          <select
            data-testid={path.length === 0 ? 'page-schema-array-item-type' : undefined}
            value={getSchemaTypePickerValue(itemSchema)}
            onChange={(event) =>
              handlers.onKindChange(itemPath, event.target.value as ContextSchemaTypeValue)
            }
            className="h-[24px] rounded border border-border-ide bg-bg-sidebar px-1.5 text-[10px] leading-4 text-text-secondary outline-none focus:border-primary"
          >
            {CONTEXT_SCHEMA_TYPE_OPTIONS.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
        ) : (
          <span className="rounded bg-text-primary/5 px-1.5 py-0.5 text-[10px] text-text-secondary">
            {itemSchema.typeRef ? getContextTypeRefDisplayLabel(itemSchema) : itemSchema.kind}
          </span>
        )}
      </div>
      {isExpandableSchema(itemSchema) ? (
        <RefAwareSchemaNode
          schema={itemSchema}
          path={itemPath}
          editable={editable}
          source={source}
          executeCommand={executeCommand}
          pluginContext={pluginContext}
          handlers={handlers}
        />
      ) : (
        <div className="rounded border border-border-ide/50 bg-bg-panel px-2 py-1.5 text-[11px] text-text-secondary">
          当前类型没有子字段。
        </div>
      )}
    </div>
  );
}

function GlobalTypeSchemaNode({
  schema,
  path,
  editable,
  source,
  executeCommand,
  pluginContext,
  handlers,
}: RefAwareSchemaNodeProps) {
  const { resolvedSchema, previewStatus } = useResolvedTypeRefSchema(
    schema,
    executeCommand,
    pluginContext,
  );
  const { extensionEntries, refFieldKeys } = splitContextSchemaRefProperties(
    schema,
    resolvedSchema,
  );

  return (
    <div className="flex min-w-0 flex-col gap-2">
      <GlobalTypeSchemaPreview
        schema={schema}
        resolvedSchema={resolvedSchema}
        previewStatus={previewStatus}
      />
      {schema.kind === 'object' ? (
        <ObjectSchemaFields
          schema={schema}
          path={path}
          editable={editable}
          source={source}
          executeCommand={executeCommand}
          pluginContext={pluginContext}
          handlers={handlers}
          entries={extensionEntries}
          reservedFieldKeys={refFieldKeys}
          title="扩展字段"
          emptyText="暂无扩展字段"
        />
      ) : null}
    </div>
  );
}

function RefAwareSchemaNode(props: RefAwareSchemaNodeProps) {
  const { schema } = props;
  if (schema.typeRef) {
    return <GlobalTypeSchemaNode {...props} />;
  }
  if (schema.kind === 'object') {
    return <ObjectSchemaFields {...props} />;
  }
  if (schema.kind === 'array') {
    return <ArraySchemaNode {...props} />;
  }
  return (
    <div className="rounded border border-border-ide/50 bg-bg-sidebar/60 px-2 py-1.5 text-[11px] text-text-secondary">
      当前类型没有子字段。
    </div>
  );
}

export interface PageContextSchemaTreeEditorProps {
  value?: ContextValueSchema | undefined;
  onChange: (schema: ContextValueSchema) => void;
  source?: ContextSchemaSource | undefined;
  mode?: 'readonly' | 'edit';
  pluginContext?: any | undefined;
}

export function PageContextSchemaTreeEditor({
  value,
  onChange,
  source,
  mode = 'edit',
  pluginContext,
}: PageContextSchemaTreeEditorProps) {
  const safeSchema = value ?? { kind: 'any' };
  const editable = mode === 'edit';
  const [error, setError] = useState<string | null>(null);
  const [arrayItemFieldName, setArrayItemFieldName] = useState('');
  const [metadataTargetPath, setMetadataTargetPath] = useState<CompactPathSegment[] | null>(null);
  const [pendingMetadataSchema, setPendingMetadataSchema] = useState<ContextValueSchema | null>(
    null,
  );
  const executeCommand = getHostCommandExecute(pluginContext);
  const compactTree = useMemo(() => contextSchemaToCompactTree(safeSchema), [safeSchema]);
  const useRefAwareEditor = useMemo(() => hasAnyTypeRef(safeSchema), [safeSchema]);

  const applyCompactTree = (nextData: JsonData): boolean | string => {
    const validation = validateCompactSchemaTree(nextData);
    if (!validation.valid) {
      const message = validation.message ?? 'Invalid schema tree.';
      setError(message);
      return message;
    }
    setError(null);
    onChange(compactTreeToContextSchema(nextData as CompactSchemaValue, safeSchema, source));
    return true;
  };

  const handleUpdate: UpdateFunction = ({ newData }) => applyCompactTree(newData);

  const handleSetData = (nextData: JsonData) => {
    applyCompactTree(nextData);
  };

  const handleOpenMetadataPicker = (path: readonly CompactPathSegment[]) => {
    setError(null);
    setPendingMetadataSchema(null);
    setMetadataTargetPath([...path]);
  };

  const handleKindChange = (path: readonly CompactPathSegment[], kind: ContextSchemaTypeValue) => {
    if (kind === METADATA_OBJECT_TYPE_VALUE) {
      handleOpenMetadataPicker(path);
      return;
    }
    setError(null);
    setMetadataTargetPath(null);
    setPendingMetadataSchema(null);
    onChange(
      updateSchemaAtCompactPath(safeSchema, path, (current) =>
        createSchemaForCompactKind(kind, current, current?.source ?? source),
      ),
    );
  };

  const handleApplyMetadataSchema = () => {
    if (!metadataTargetPath || !pendingMetadataSchema) {
      return;
    }
    setError(null);
    onChange(
      updateSchemaAtCompactPath(safeSchema, metadataTargetPath, (current) =>
        setSchemaSourceForRootExtension(
          safeSchema,
          metadataTargetPath,
          safeSchema.typeRef && current?.source?.type === 'manual'
            ? {
                ...cloneContextValueSchema(pendingMetadataSchema),
                source: { ...current.source },
              }
            : cloneContextValueSchema(pendingMetadataSchema),
        ),
      ),
    );
    setMetadataTargetPath(null);
    setPendingMetadataSchema(null);
  };

  const handleRequiredToggle = (path: readonly CompactPathSegment[]) => {
    setError(null);
    onChange(
      updateSchemaAtCompactPath(safeSchema, path, (current) => ({
        ...(current ? cloneContextValueSchema(current) : { kind: 'any' as const }),
        required: !current?.required,
      })),
    );
  };

  const handleAddObjectField = (
    path: readonly CompactPathSegment[],
    rawName: string,
    reservedFieldKeys?: ReadonlySet<string>,
  ) => {
    const fieldName = normalizeContextFieldName(rawName.trim());
    if (!fieldName || fieldName !== rawName.trim()) {
      setError('Field names may only use letters, numbers, and _.');
      return false;
    }
    if (reservedFieldKeys?.has(fieldName)) {
      setError(`Duplicate field name: ${fieldName}`);
      return false;
    }
    let added = false;
    const nextSchema = updateSchemaAtCompactPath(safeSchema, path, (current) => {
      const objectSchema =
        current?.kind === 'object'
          ? cloneContextValueSchema(current)
          : createContextSchemaForKind('object', current?.source ?? source);
      if (objectSchema.properties?.[fieldName]) {
        return objectSchema;
      }
      added = true;
      return {
        ...objectSchema,
        kind: 'object',
        properties: {
          ...(objectSchema.properties ?? {}),
          [fieldName]: {
            kind: 'any',
            source: getManualSourceForPath([...path, fieldName]),
          },
        },
      };
    });
    if (!added) {
      setError(`Duplicate field name: ${fieldName}`);
      return false;
    }
    setError(null);
    onChange(nextSchema);
    return true;
  };

  const handleRenameObjectField = (
    path: readonly CompactPathSegment[],
    fromKey: string,
    rawName: string,
    reservedFieldKeys?: ReadonlySet<string>,
  ) => {
    const fieldName = normalizeContextFieldName(rawName.trim());
    if (!fieldName || fieldName !== rawName.trim()) {
      setError('Field names may only use letters, numbers, and _.');
      return false;
    }
    if (fieldName === fromKey) {
      setError(null);
      return true;
    }
    if (reservedFieldKeys?.has(fieldName)) {
      setError(`Duplicate field name: ${fieldName}`);
      return false;
    }
    let renamed = false;
    const nextSchema = updateSchemaAtCompactPath(safeSchema, path, (current) => {
      const objectSchema =
        current?.kind === 'object'
          ? cloneContextValueSchema(current)
          : createContextSchemaForKind('object', current?.source ?? source);
      const properties = { ...(objectSchema.properties ?? {}) };
      if (!properties[fromKey] || properties[fieldName]) {
        return objectSchema;
      }
      const currentField = properties[fromKey]!;
      delete properties[fromKey];
      properties[fieldName] = {
        ...currentField,
        ...(currentField.source?.type === 'manual'
          ? { source: getManualSourceForPath([...path, fieldName]) }
          : {}),
      };
      renamed = true;
      return {
        ...objectSchema,
        properties,
      };
    });
    if (!renamed) {
      setError(`Duplicate field name: ${fieldName}`);
      return false;
    }
    setError(null);
    onChange(nextSchema);
    return true;
  };

  const handleDeleteObjectField = (path: readonly CompactPathSegment[], key: string) => {
    setError(null);
    onChange(
      updateSchemaAtCompactPath(safeSchema, path, (current) => {
        const objectSchema =
          current?.kind === 'object'
            ? cloneContextValueSchema(current)
            : createContextSchemaForKind('object', current?.source ?? source);
        const properties = { ...(objectSchema.properties ?? {}) };
        delete properties[key];
        return {
          ...objectSchema,
          properties,
        };
      }),
    );
  };

  const refAwareHandlers: RefAwareTreeHandlers = {
    onKindChange: handleKindChange,
    onRequiredToggle: handleRequiredToggle,
    onAddObjectField: handleAddObjectField,
    onRenameObjectField: handleRenameObjectField,
    onDeleteObjectField: handleDeleteObjectField,
  };

  const customButtons = useMemo<JsonEditorCustomButton[]>(() => {
    if (!editable) {
      return [];
    }

    const TypeButton: React.FC<{ nodeData: NodeData }> = ({ nodeData }) => {
      if (nodeData.path.length === 0) {
        return null;
      }
      const path = nodeData.path as CompactPathSegment[];
      if (safeSchema.kind === 'array' && isArrayDescriptorPath(path)) {
        return null;
      }
      const schemaAtPath = getSchemaAtCompactPath(safeSchema, path);
      const kind =
        schemaAtPath?.kind ??
        (Array.isArray(nodeData.value)
          ? 'array'
          : isRecord(nodeData.value)
            ? 'object'
            : isCompactPrimitiveKind(nodeData.value)
              ? nodeData.value
              : 'any');
      const pickerValue = schemaAtPath
        ? getSchemaTypePickerValue(schemaAtPath)
        : kind === 'void'
          ? 'any'
          : kind;
      return (
        <select
          aria-label="Schema type"
          data-testid={`page-schema-type-${pathToId(path)}`}
          value={pickerValue}
          onClick={(event) => event.stopPropagation()}
          onChange={(event) => {
            event.stopPropagation();
            handleKindChange(path, event.target.value as ContextSchemaTypeValue);
          }}
          className="h-[22px] rounded border border-border-ide bg-bg-sidebar px-1 text-[10px] leading-4 text-text-secondary outline-none focus:border-primary"
        >
          {CONTEXT_SCHEMA_TYPE_OPTIONS.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>
      );
    };

    const RequiredButton: React.FC<{ nodeData: NodeData }> = ({ nodeData }) => {
      const path = nodeData.path as CompactPathSegment[];
      if (!isFieldPath(path)) {
        return null;
      }
      const required = Boolean(getSchemaAtCompactPath(safeSchema, path)?.required);
      return (
        <button
          type="button"
          data-testid={`page-schema-required-${pathToId(path)}`}
          title={required ? '取消必填' : '设为必填'}
          onClick={(event) => {
            event.stopPropagation();
            handleRequiredToggle(path);
          }}
          className={[
            'h-[22px] rounded border px-1 text-[10px] leading-4',
            required
              ? 'border-primary/40 bg-primary/10 text-primary'
              : 'border-border-ide bg-bg-sidebar text-text-secondary',
          ].join(' ')}
        >
          req
        </button>
      );
    };

    return [
      {
        Element: TypeButton,
        onClick: (_nodeData, event) => event.stopPropagation(),
      },
      {
        Element: RequiredButton,
        onClick: (_nodeData, event) => event.stopPropagation(),
      },
    ];
  }, [editable, safeSchema, source, onChange]);

  return (
    <div data-testid="page-context-schema-tree-editor" className="min-w-0 text-[11px]">
      <style>
        {`
          .page-context-schema-json-tree,
          .page-context-schema-json-tree .jer-editor-container {
            overflow: hidden;
          }
          .page-context-schema-json-tree .jer-collection-header-row,
          .page-context-schema-json-tree .jer-value-main-row {
            max-width: 100%;
            min-width: 0;
          }
          .page-context-schema-json-tree .jer-value-and-buttons {
            min-width: 0;
            padding-left: 4px;
          }
          .page-context-schema-json-tree .jer-edit-buttons,
          .page-context-schema-json-tree .jer-confirm-buttons {
            flex: 0 0 auto;
            gap: 2px;
            height: 18px;
            margin-left: 4px;
            font-size: 11px;
          }
          .page-context-schema-json-tree .jer-collection-input-button-row {
            width: auto;
            max-width: 100%;
            justify-content: flex-start;
            font-size: 11px;
          }
          .page-context-schema-json-tree .jer-icon {
            width: 14px !important;
            height: 14px !important;
          }
          .page-context-schema-json-tree .jer-input-new-key {
            width: min(150px, calc(100% - 72px));
            min-width: 0;
            height: 22px;
            font-size: 10px;
          }
          .page-context-schema-json-tree select[data-testid^="page-schema-type-"] {
            max-width: 86px;
          }
        `}
      </style>
      {useRefAwareEditor ? (
        <>
          {editable && metadataTargetPath ? (
            <div
              data-testid="page-schema-metadata-panel"
              className="mb-2 flex min-h-0 flex-col gap-2 rounded border border-primary/20 bg-primary/[0.03] p-2"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="min-w-0 truncate text-[11px] font-medium text-text-secondary">
                  全局类型 · {formatCompactPath(metadataTargetPath)}
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setMetadataTargetPath(null);
                    setPendingMetadataSchema(null);
                  }}
                  className="rounded px-1.5 py-0.5 text-[10px] text-text-secondary hover:bg-text-primary/5"
                >
                  取消
                </button>
              </div>
              <ContextTypePicker
                executeCommand={executeCommand}
                pluginContext={pluginContext}
                onSchemaChange={setPendingMetadataSchema}
                testIdPrefix="page-schema-metadata"
                fieldListClassName="max-h-[180px] min-h-[96px]"
              />
              <div className="flex justify-end">
                <button
                  type="button"
                  data-testid="page-schema-metadata-apply"
                  onClick={handleApplyMetadataSchema}
                  disabled={!pendingMetadataSchema}
                  className="rounded bg-primary/10 px-2 py-1 text-[11px] text-primary disabled:opacity-50"
                >
                  应用到节点
                </button>
              </div>
            </div>
          ) : null}
          <RefAwareSchemaNode
            schema={safeSchema}
            path={[]}
            editable={editable}
            source={source}
            executeCommand={executeCommand}
            pluginContext={pluginContext}
            handlers={refAwareHandlers}
          />
        </>
      ) : (
        <>
          {editable && safeSchema.kind === 'array' ? (
            <div className="mb-1.5 flex min-w-0 flex-wrap items-center gap-1.5 rounded border border-border-ide/60 bg-bg-sidebar/40 px-2 py-1">
              <span className="text-[10px] text-text-secondary">Item Type</span>
              <select
                data-testid="page-schema-array-item-type"
                value={safeSchema.items ? getSchemaTypePickerValue(safeSchema.items) : 'any'}
                onChange={(event) => {
                  handleKindChange([0], event.target.value as ContextSchemaTypeValue);
                }}
                className="h-[24px] rounded border border-border-ide bg-bg-sidebar px-1.5 text-[10px] leading-4 text-text-secondary outline-none focus:border-primary"
              >
                {CONTEXT_SCHEMA_TYPE_OPTIONS.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
              {safeSchema.items?.kind === 'object' ? (
                <form
                  className="ml-auto flex min-w-0 flex-1 items-center gap-1"
                  onSubmit={(event) => {
                    event.preventDefault();
                    if (handleAddObjectField([0], arrayItemFieldName)) {
                      setArrayItemFieldName('');
                    }
                  }}
                >
                  <input
                    value={arrayItemFieldName}
                    onChange={(event) => setArrayItemFieldName(event.target.value)}
                    placeholder="字段名"
                    className="h-[24px] min-w-0 flex-1 rounded border border-border-ide bg-bg-sidebar px-1.5 text-[10px] leading-4 outline-none placeholder:text-text-secondary/50 focus:border-primary"
                  />
                  <button
                    type="submit"
                    data-testid="page-schema-array-item-add-field"
                    disabled={!arrayItemFieldName.trim()}
                    className="h-[24px] rounded bg-primary/10 px-1.5 text-[10px] text-primary disabled:opacity-40"
                  >
                    添加字段
                  </button>
                </form>
              ) : null}
            </div>
          ) : null}
          {editable && metadataTargetPath ? (
            <div
              data-testid="page-schema-metadata-panel"
              className="mb-2 flex min-h-0 flex-col gap-2 rounded border border-primary/20 bg-primary/[0.03] p-2"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="min-w-0 truncate text-[11px] font-medium text-text-secondary">
                  全局类型 · {formatCompactPath(metadataTargetPath)}
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setMetadataTargetPath(null);
                    setPendingMetadataSchema(null);
                  }}
                  className="rounded px-1.5 py-0.5 text-[10px] text-text-secondary hover:bg-text-primary/5"
                >
                  取消
                </button>
              </div>
              <ContextTypePicker
                executeCommand={executeCommand}
                pluginContext={pluginContext}
                onSchemaChange={setPendingMetadataSchema}
                testIdPrefix="page-schema-metadata"
                fieldListClassName="max-h-[180px] min-h-[96px]"
              />
              <div className="flex justify-end">
                <button
                  type="button"
                  data-testid="page-schema-metadata-apply"
                  onClick={handleApplyMetadataSchema}
                  disabled={!pendingMetadataSchema}
                  className="rounded bg-primary/10 px-2 py-1 text-[11px] text-primary disabled:opacity-50"
                >
                  应用到节点
                </button>
              </div>
            </div>
          ) : null}
          <JsonEditor
            data={compactTree}
            {...(editable ? { setData: handleSetData } : {})}
            rootName=""
            viewOnly={!editable}
            onUpdate={handleUpdate}
            onEdit={handleUpdate}
            onAdd={handleUpdate}
            onDelete={handleUpdate}
            showErrorMessages
            enableClipboard={false}
            theme={compactTreeTheme}
            indent={2}
            collapse={false}
            collapseAnimationTime={120}
            showCollectionCount={false}
            showArrayIndices={false}
            showStringQuotes
            showIconTooltips
            restrictTypeSelection
            restrictDrag
            restrictEdit={(nodeData) =>
              !editable || Array.isArray(nodeData.value) || isRecord(nodeData.value)
            }
            restrictAdd={(nodeData) => !editable || Array.isArray(nodeData.value)}
            restrictDelete={(nodeData) => !editable || isArrayDescriptorPath(nodeData.path)}
            defaultValue="any"
            minWidth="0"
            maxWidth="100%"
            rootFontSize="11px"
            customButtons={customButtons}
            translations={{
              KEY_NEW: '字段名',
              TOOLTIP_ADD: '添加字段',
              TOOLTIP_EDIT: '编辑',
              TOOLTIP_DELETE: '删除',
              TOOLTIP_COPY: '复制',
              ERROR_UPDATE: 'Schema 更新失败',
              ERROR_DELETE: 'Schema 删除失败',
              ERROR_ADD: 'Schema 添加失败',
            }}
            className="page-context-schema-json-tree"
          />
        </>
      )}
      {error ? (
        <div className="mt-1 rounded border border-danger/20 bg-danger/5 px-2 py-1 text-[10px] text-danger">
          {error}
        </div>
      ) : null}
    </div>
  );
}
