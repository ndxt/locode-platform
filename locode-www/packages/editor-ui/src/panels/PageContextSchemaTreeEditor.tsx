import React, { useMemo, useState } from 'react';
import {
  JsonEditor,
  type JsonData,
  type NodeData,
  type ThemeInput,
  type UpdateFunction,
} from 'json-edit-react';
import type {
  ContextSchemaSource,
  ContextTypeRef,
  ContextValueSchema,
  ContextValueSchemaKind,
} from '@shenbi/schema';
import { cloneContextValueSchema } from '@shenbi/schema';
import { createContextSchemaForKind, normalizeContextFieldName } from '../context-schema-editor';
import {
  CONTEXT_SCHEMA_TYPE_OPTIONS,
  METADATA_OBJECT_TYPE_VALUE,
  ContextTypePicker,
  getHostCommandExecute,
  getSchemaTypePickerValue,
  type ContextSchemaTypeValue,
} from './ContextMetadataSchemaPicker';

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

function cloneMetadata(schema: ContextValueSchema | undefined): Partial<ContextValueSchema> {
  if (!schema) {
    return {};
  }
  return {
    ...(schema.description ? { description: schema.description } : {}),
    ...(schema.source ? { source: { ...schema.source } } : {}),
    ...(schema.typeRef ? { typeRef: cloneContextValueSchema(schema).typeRef } : {}),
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
  const metadata = cloneMetadata(previous);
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

interface SchemaPreviewRow {
  key: string;
  kind: string;
  required: boolean;
  label?: string | undefined;
}

function getContextTypeRefKindLabel(typeRef: ContextTypeRef | undefined): string {
  switch (typeRef?.kind) {
    case 'metadata-table':
      return '元数据表';
    case 'gateway-input':
      return 'Gateway 入参';
    case 'gateway-output':
      return 'Gateway 返回';
    case 'component-state':
      return '组件状态';
    case 'page-state':
      return '页面状态';
    case 'page-param':
      return '页面参数';
    case 'method-param':
      return '方法入参';
    case 'method-return':
      return '方法返回';
    case 'custom':
      return '自定义类型';
    default:
      return '全局类型';
  }
}

function getContextTypeRefDisplayLabel(schema: ContextValueSchema): string {
  return (
    schema.typeRef?.label ??
    schema.source?.label ??
    schema.typeRef?.id ??
    schema.source?.id ??
    '未命名类型'
  );
}

function collectSchemaPreviewRows(schema: ContextValueSchema): SchemaPreviewRow[] {
  if (schema.kind === 'object') {
    return Object.entries(schema.properties ?? {}).map(([key, child]) => ({
      key,
      kind: child.kind,
      required: child.required === true,
      label: child.source?.label ?? child.description,
    }));
  }
  if (schema.kind === 'array') {
    return [
      {
        key: '[]',
        kind: schema.items?.kind ?? 'any',
        required: false,
        label: schema.items?.source?.label ?? schema.items?.description,
      },
    ];
  }
  return [];
}

function GlobalTypeSchemaPreview({ schema }: { schema: ContextValueSchema }) {
  const rows = collectSchemaPreviewRows(schema);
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
      </div>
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
              {row.required ? <span className="shrink-0 text-[10px] text-danger">必填</span> : null}
            </div>
          ))
        ) : (
          <div className="px-2 py-4 text-center text-[11px] text-text-secondary/70">
            暂无字段预览
          </div>
        )}
      </div>
    </div>
  );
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
      updateSchemaAtCompactPath(safeSchema, metadataTargetPath, () =>
        cloneContextValueSchema(pendingMetadataSchema),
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

  const handleAddObjectField = (path: readonly CompactPathSegment[], rawName: string) => {
    const fieldName = normalizeContextFieldName(rawName.trim());
    if (!fieldName || fieldName !== rawName.trim()) {
      setError('Field names may only use letters, numbers, and _.');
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
            source: { type: 'manual', id: fieldName },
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
      {safeSchema.typeRef ? (
        <GlobalTypeSchemaPreview schema={safeSchema} />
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
