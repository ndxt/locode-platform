import React from 'react';
import { ChevronDown, Clock3 } from 'lucide-react';
import type { ContextValueSchema, ContextValueSchemaKind, PageSchema } from '@shenbi/schema';
import { cloneContextValueSchema, getContextTypeRefKey } from '@shenbi/schema';
import { getContextTypeRefKindLabel } from '../context-schema-ref-utils';
import type { HostCommandExecute } from './ContextMetadataSchemaPicker';
import { ContextTypePicker } from './ContextMetadataSchemaPicker';
import {
  CONTEXT_SCHEMA_TYPE_OPTIONS,
  METADATA_OBJECT_TYPE_VALUE,
  type ContextSchemaTypeValue,
  getSchemaTypeTriggerSummary,
} from './schema-type-picker-utils';

const RECENT_SCHEMA_TYPES_STORAGE_KEY = 'shenbi.schemaTypePicker.recent.v1';
const ARRAY_ITEM_TYPE_OPTIONS: ContextValueSchemaKind[] = [
  'any',
  'string',
  'number',
  'boolean',
  'object',
];

const optionGroupMeta = {
  basic: { title: '基础类型' },
  complex: { title: '复合类型' },
  reference: { title: '引用类型' },
} as const;

function getSchemaRecentKey(schema: ContextValueSchema): string {
  if (schema.typeRef) {
    return getContextTypeRefKey(schema.typeRef);
  }
  return `kind:${schema.kind}`;
}

function readRecentSchemas(): ContextValueSchema[] {
  try {
    const raw = globalThis.localStorage?.getItem(RECENT_SCHEMA_TYPES_STORAGE_KEY);
    if (!raw) {
      return [];
    }
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) {
      return [];
    }
    return parsed
      .filter((item): item is ContextValueSchema =>
        Boolean(item && typeof item === 'object' && typeof item.kind === 'string'),
      )
      .slice(0, 6)
      .map((item) => cloneContextValueSchema(item));
  } catch {
    return [];
  }
}

function rememberRecentSchema(schema: ContextValueSchema): void {
  if (!schema.typeRef) {
    return;
  }
  try {
    const key = getSchemaRecentKey(schema);
    const next = [
      cloneContextValueSchema(schema),
      ...readRecentSchemas().filter((item) => getSchemaRecentKey(item) !== key),
    ].slice(0, 6);
    globalThis.localStorage?.setItem(RECENT_SCHEMA_TYPES_STORAGE_KEY, JSON.stringify(next));
  } catch {
    // localStorage may be unavailable in restricted browser contexts.
  }
}

function createArrayItemSchema(kind: ContextValueSchemaKind): ContextValueSchema {
  if (kind === 'object') {
    return { kind: 'object', properties: {}, source: { type: 'manual', id: 'item' } };
  }
  return { kind, source: { type: 'manual', id: 'item' } };
}

function getArrayItemLabel(schema: ContextValueSchema | null | undefined): string {
  if (!schema) {
    return 'any';
  }
  if (schema.typeRef) {
    return `Ref:${schema.typeRef.label ?? schema.typeRef.id}`;
  }
  if (schema.kind === 'object') {
    return 'Object';
  }
  return schema.kind;
}

export function SchemaTypePickerTrigger({
  value,
  schema,
  open = false,
  placeholder = '选择类型',
  onClick,
  testId,
  className,
}: {
  value: ContextSchemaTypeValue;
  schema?: ContextValueSchema | null | undefined;
  open?: boolean | undefined;
  placeholder?: string | undefined;
  onClick: () => void;
  testId?: string | undefined;
  className?: string | undefined;
}) {
  const summary = getSchemaTypeTriggerSummary(schema, value);
  const hasValue = Boolean(schema) || Boolean(value);

  return (
    <button
      type="button"
      data-testid={testId}
      onClick={onClick}
      className={[
        'flex min-h-[34px] w-full items-center justify-between gap-2 rounded border border-border-ide bg-bg-sidebar px-3 py-2 text-left transition-colors hover:border-primary/30 hover:bg-bg-sidebar/80',
        open ? 'border-primary/40 ring-1 ring-primary/10' : '',
        className ?? '',
      ].join(' ')}
    >
      <span className="min-w-0 flex-1">
        {hasValue ? (
          <>
            <span className="block truncate text-[12px] font-medium text-text-primary">
              {summary.title}
            </span>
            <span className="block truncate text-[10px] text-text-secondary">
              {summary.subtitle}
            </span>
          </>
        ) : (
          <span className="text-[11px] text-text-secondary">{placeholder}</span>
        )}
      </span>
      <ChevronDown
        size={14}
        className={`shrink-0 text-text-secondary transition-transform ${open ? 'rotate-180' : ''}`}
      />
    </button>
  );
}

export function SchemaTypePickerPopover({
  title,
  typeValue,
  onTypeValueChange,
  executeCommand,
  pluginContext,
  pendingReferenceSchema,
  onReferenceSchemaChange,
  pendingArrayItemSchema,
  onArrayItemSchemaChange,
  pageSchema,
  onClose,
  onApply,
  testIdPrefix = 'schema-type-picker',
  applyLabel = '应用',
  className,
}: {
  title: string;
  typeValue: ContextSchemaTypeValue;
  onTypeValueChange: (value: ContextSchemaTypeValue) => void;
  executeCommand?: HostCommandExecute | undefined;
  pluginContext?: unknown;
  pendingReferenceSchema?: ContextValueSchema | null | undefined;
  onReferenceSchemaChange: (schema: ContextValueSchema | null) => void;
  pendingArrayItemSchema?: ContextValueSchema | null | undefined;
  onArrayItemSchemaChange?: ((schema: ContextValueSchema | null) => void) | undefined;
  pageSchema?: PageSchema | undefined;
  onClose: () => void;
  onApply: () => void;
  testIdPrefix?: string | undefined;
  applyLabel?: string | undefined;
  className?: string | undefined;
}) {
  const [recentSchemas, setRecentSchemas] = React.useState<ContextValueSchema[]>(() =>
    readRecentSchemas(),
  );
  const groupedOptions = {
    basic: CONTEXT_SCHEMA_TYPE_OPTIONS.filter((option) => option.group === 'basic'),
    complex: CONTEXT_SCHEMA_TYPE_OPTIONS.filter((option) => option.group === 'complex'),
    reference: CONTEXT_SCHEMA_TYPE_OPTIONS.filter((option) => option.group === 'reference'),
  };
  const applyDisabled = typeValue === METADATA_OBJECT_TYPE_VALUE && !pendingReferenceSchema;
  const handleApply = () => {
    if (typeValue === METADATA_OBJECT_TYPE_VALUE && pendingReferenceSchema) {
      rememberRecentSchema(pendingReferenceSchema);
      setRecentSchemas(readRecentSchemas());
    }
    onApply();
  };

  return (
    <div
      data-testid={`${testIdPrefix}-panel`}
      className={[
        'z-20 flex min-h-0 w-full flex-col gap-3 rounded-lg border border-border-ide bg-bg-panel p-3 shadow-[0_10px_32px_rgba(15,23,42,0.12)]',
        className ?? '',
      ].join(' ')}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="truncate text-[12px] font-medium text-text-primary">{title}</div>
          <div className="mt-0.5 text-[10px] text-text-secondary">选择类型后再应用到当前节点</div>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="rounded px-1.5 py-0.5 text-[10px] text-text-secondary hover:bg-text-primary/5"
        >
          取消
        </button>
      </div>

      {recentSchemas.length > 0 ? (
        <div className="flex flex-col gap-1.5">
          <div className="flex items-center gap-1.5 text-[10px] font-medium text-text-secondary">
            <Clock3 size={11} />
            最近使用
          </div>
          <div className="flex flex-wrap gap-1.5">
            {recentSchemas.map((recent, index) => (
              <button
                key={getSchemaRecentKey(recent)}
                type="button"
                data-testid={`${testIdPrefix}-recent-${index}`}
                onClick={() => {
                  onTypeValueChange(METADATA_OBJECT_TYPE_VALUE);
                  onReferenceSchemaChange(cloneContextValueSchema(recent));
                }}
                className="rounded border border-border-ide bg-bg-sidebar/50 px-2 py-1 text-[10px] text-primary hover:border-primary/40 hover:bg-primary/10"
              >
                {recent.typeRef?.label ?? recent.typeRef?.id ?? recent.kind}
              </button>
            ))}
          </div>
        </div>
      ) : null}

      <div className="flex flex-col gap-3">
        {(['basic', 'complex', 'reference'] as const).map((groupKey) => (
          <div key={groupKey} className="flex flex-col gap-1.5">
            <div className="text-[10px] font-medium text-text-secondary">
              {optionGroupMeta[groupKey].title}
            </div>
            <div className="grid grid-cols-1 gap-1">
              {groupedOptions[groupKey].map((option) => {
                const selected = option.value === typeValue;
                return (
                  <button
                    key={option.value}
                    type="button"
                    data-testid={`${testIdPrefix}-type-${option.value}`}
                    onClick={() => onTypeValueChange(option.value)}
                    className={[
                      'flex items-start gap-2 rounded border px-2.5 py-2 text-left transition-colors',
                      selected
                        ? 'border-primary/40 bg-primary/8 text-primary'
                        : 'border-border-ide/70 bg-bg-sidebar/40 text-text-primary hover:border-primary/25 hover:bg-bg-sidebar/70',
                    ].join(' ')}
                  >
                    <span className="min-w-0 flex-1">
                      <span className="block text-[11px] font-medium">{option.label}</span>
                      <span
                        className={[
                          'mt-0.5 block text-[10px]',
                          selected ? 'text-primary/80' : 'text-text-secondary',
                        ].join(' ')}
                      >
                        {option.description}
                      </span>
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        ))}
      </div>

      {typeValue === METADATA_OBJECT_TYPE_VALUE ? (
        <div className="flex min-h-0 flex-col gap-2 rounded border border-border-ide/70 bg-bg-sidebar/30 p-2">
          <div className="text-[10px] font-medium text-text-secondary">引用来源</div>
          <ContextTypePicker
            executeCommand={executeCommand}
            pluginContext={pluginContext}
            pageSchema={pageSchema}
            onSchemaChange={onReferenceSchemaChange}
            testIdPrefix={testIdPrefix}
            fieldListClassName="max-h-[220px] min-h-[120px]"
          />
          {pendingReferenceSchema?.typeRef ? (
            <div className="rounded bg-bg-panel/70 px-2 py-1 text-[10px] text-text-secondary">
              当前来源：{getContextTypeRefKindLabel(pendingReferenceSchema.typeRef)} ·{' '}
              {pendingReferenceSchema.typeRef.label ?? pendingReferenceSchema.typeRef.id}
            </div>
          ) : null}
        </div>
      ) : null}

      {typeValue === 'array' ? (
        <div className="rounded border border-border-ide/70 bg-bg-sidebar/30 p-2">
          <div className="mb-2 text-[10px] font-medium text-text-secondary">配置数组项类型</div>
          <div className="grid grid-cols-2 gap-1.5">
            {ARRAY_ITEM_TYPE_OPTIONS.map((kind) => {
              const selected = (pendingArrayItemSchema?.kind ?? 'any') === kind;
              return (
                <button
                  key={kind}
                  type="button"
                  data-testid={`${testIdPrefix}-array-item-${kind}`}
                  onClick={() => onArrayItemSchemaChange?.(createArrayItemSchema(kind))}
                  className={[
                    'rounded border px-2 py-1.5 text-left text-[11px]',
                    selected
                      ? 'border-primary/40 bg-primary/10 text-primary'
                      : 'border-border-ide bg-bg-panel text-text-secondary hover:bg-bg-sidebar',
                  ].join(' ')}
                >
                  Array&lt;{kind === 'object' ? 'Object' : kind}&gt;
                </button>
              );
            })}
          </div>
          <div className="mt-2 text-[10px] text-text-secondary">
            当前数组项：{getArrayItemLabel(pendingArrayItemSchema)}
          </div>
        </div>
      ) : null}

      <div className="flex items-center justify-end gap-1 border-t border-border-ide pt-2">
        <button
          type="button"
          onClick={onClose}
          className="rounded px-2 py-1 text-[11px] text-text-secondary hover:bg-text-primary/5"
        >
          取消
        </button>
        <button
          type="button"
          data-testid={`${testIdPrefix}-apply`}
          onClick={handleApply}
          disabled={applyDisabled}
          className="rounded bg-primary/10 px-2 py-1 text-[11px] text-primary disabled:opacity-50"
        >
          {applyLabel}
        </button>
      </div>
    </div>
  );
}
