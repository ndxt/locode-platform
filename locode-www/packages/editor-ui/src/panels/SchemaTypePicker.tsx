import { useCurrentLocale } from '@shenbi/i18n';
import { i18n } from '@shenbi/i18n/core';
import React from 'react';
import {
  Ban,
  Braces,
  Brackets,
  Check,
  ChevronDown,
  Clock3,
  Hash,
  Infinity as InfinityIcon,
  Link2,
  Table2,
  ToggleLeft,
  Type,
} from 'lucide-react';
import type { ContextValueSchema, ContextValueSchemaKind, PageSchema } from '@shenbi/schema';
import { cloneContextValueSchema, getContextTypeRefKey } from '@shenbi/schema';
import { getContextTypeRefKindLabel } from '../context-schema-ref-utils';
import type { HostCommandExecute } from './ContextMetadataSchemaPicker';
import {
  CONTEXT_TYPE_PICKER_CATEGORIES,
  ContextTypePicker,
  type ContextTypePickerCategory,
} from './ContextMetadataSchemaPicker';
import {
  CONTEXT_SCHEMA_TYPE_OPTIONS,
  COMPONENT_TABLE_DATA_TYPE_VALUE,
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

const optionGroupMeta: Record<
  SchemaTypeCatalogGroup,
  {
    title: string;
    description: string;
  }
> = {
  basic: {
    get title() {
      return i18n.t('contextUi.groups.basic', { ns: 'editorUi' });
    },
    get description() {
      return i18n.t('contextUi.groups.basicDescription', { ns: 'editorUi' });
    },
  },
  complex: {
    get title() {
      return i18n.t('contextUi.groups.complex', { ns: 'editorUi' });
    },
    get description() {
      return i18n.t('contextUi.groups.complexDescription', { ns: 'editorUi' });
    },
  },
  reference: {
    get title() {
      return i18n.t('contextUi.groups.reference', { ns: 'editorUi' });
    },
    get description() {
      return i18n.t('contextUi.groups.referenceDescription', { ns: 'editorUi' });
    },
  },
  component: {
    get title() {
      return i18n.t('contextUi.groups.component', { ns: 'editorUi' });
    },
    get description() {
      return i18n.t('contextUi.groups.componentDescription', { ns: 'editorUi' });
    },
  },
} as const;

type SchemaTypeCatalogGroup = 'basic' | 'complex' | 'component' | 'reference';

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

function getTypeGroup(value: ContextSchemaTypeValue): SchemaTypeCatalogGroup {
  if (value === METADATA_OBJECT_TYPE_VALUE) {
    return 'reference';
  }
  if (value === COMPONENT_TABLE_DATA_TYPE_VALUE) {
    return 'component';
  }
  if (value === 'object' || value === 'array') {
    return 'complex';
  }
  return 'basic';
}

function getReferenceCategoryForSchema(schema: ContextValueSchema): ContextTypePickerCategory {
  switch (schema.typeRef?.kind) {
    case 'gateway-input':
      return 'gateway-input';
    case 'gateway-output':
      return 'gateway-output';
    case 'page-param':
    case 'page-state':
    case 'method-param':
    case 'method-return':
      return 'page-type';
    default:
      return 'metadata-table';
  }
}

function getTypeIcon(value: ContextSchemaTypeValue, className = 'h-3.5 w-3.5') {
  switch (value) {
    case 'string':
      return <Type className={`${className} text-slate-500 dark:text-slate-300`} />;
    case 'number':
      return <Hash className={`${className} text-blue-500`} />;
    case 'boolean':
      return <ToggleLeft className={`${className} text-blue-500`} />;
    case 'object':
      return <Braces className={`${className} text-emerald-600 dark:text-emerald-400`} />;
    case 'array':
      return <Brackets className={`${className} text-violet-500`} />;
    case 'void':
      return <Ban className={`${className} text-text-secondary`} />;
    case METADATA_OBJECT_TYPE_VALUE:
      return <Link2 className={`${className} text-primary`} />;
    case COMPONENT_TABLE_DATA_TYPE_VALUE:
      return <Table2 className={`${className} text-cyan-600 dark:text-cyan-400`} />;
    default:
      return <InfinityIcon className={`${className} text-orange-500`} />;
  }
}

function TableDataStructurePreview() {
  useCurrentLocale();
  return (
    <div className="mt-3 border-t border-border-ide/60 pt-3">
      <div className="mb-2 text-[10px] font-medium text-text-secondary">
        {i18n.t('contextUi.types.structure', { ns: 'editorUi' })}
      </div>
      <div className="space-y-1.5 font-mono text-[10px] leading-4">
        <div className="flex items-center gap-2">
          <ToggleLeft className="h-3 w-3 text-primary" />
          <span className="text-text-primary">loading</span>
          <span className="rounded bg-text-primary/5 px-1.5 py-0.5 text-text-secondary">
            boolean
          </span>
        </div>
        <div className="flex items-center gap-2">
          <Brackets className="h-3 w-3 text-violet-500" />
          <span className="text-text-primary">objList</span>
          <span className="rounded bg-primary/8 px-1.5 py-0.5 text-primary">
            Array&lt;Object&gt;
          </span>
        </div>
        <div className="flex items-center gap-2">
          <Braces className="h-3 w-3 text-emerald-600 dark:text-emerald-400" />
          <span className="text-text-primary">pageDesc</span>
          <span className="rounded bg-text-primary/5 px-1.5 py-0.5 text-text-secondary">
            Object
          </span>
        </div>
        <div className="ml-5 grid grid-cols-[minmax(0,1fr)_auto] gap-x-2 gap-y-1 border-l border-border-ide/70 pl-3">
          <span className="text-text-secondary">pageNo</span>
          <span className="rounded bg-text-primary/5 px-1.5 py-0.5 text-text-secondary">
            number
          </span>
          <span className="text-text-secondary">pageSize</span>
          <span className="rounded bg-text-primary/5 px-1.5 py-0.5 text-text-secondary">
            number
          </span>
          <span className="text-text-secondary">totalRows</span>
          <span className="rounded bg-text-primary/5 px-1.5 py-0.5 text-text-secondary">
            number
          </span>
        </div>
        <div className="flex items-center gap-2">
          <Brackets className="h-3 w-3 text-violet-500" />
          <span className="text-text-primary">selectedKeys</span>
          <span className="rounded bg-primary/8 px-1.5 py-0.5 text-primary">
            Array&lt;string&gt;
          </span>
        </div>
      </div>
      <div className="mt-2 rounded bg-bg-panel px-2 py-1 text-[10px] text-text-secondary">
        {i18n.t('contextUi.help.tableDefault', { ns: 'editorUi' })}
      </div>
    </div>
  );
}

export function SchemaTypePickerTrigger({
  value,
  schema,
  open = false,
  placeholder = i18n.t('contextUi.select.type', { ns: 'editorUi' }),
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
  useCurrentLocale();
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
  applyLabel = i18n.t('contextUi.actions.apply', { ns: 'editorUi' }),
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
  useCurrentLocale();
  const [recentSchemas, setRecentSchemas] = React.useState<ContextValueSchema[]>(() =>
    readRecentSchemas(),
  );
  const [activeGroup, setActiveGroup] = React.useState<SchemaTypeCatalogGroup>(() =>
    getTypeGroup(typeValue),
  );
  const [referenceCategory, setReferenceCategory] =
    React.useState<ContextTypePickerCategory>('metadata-table');
  React.useEffect(() => {
    setActiveGroup(getTypeGroup(typeValue));
  }, [typeValue]);
  const groupedOptions = {
    basic: CONTEXT_SCHEMA_TYPE_OPTIONS.filter((option) => option.group === 'basic'),
    complex: CONTEXT_SCHEMA_TYPE_OPTIONS.filter((option) => option.group === 'complex'),
    component: CONTEXT_SCHEMA_TYPE_OPTIONS.filter((option) => option.group === 'component'),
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
  const handleSelectType = (nextTypeValue: ContextSchemaTypeValue) => {
    onTypeValueChange(nextTypeValue);
    setActiveGroup(getTypeGroup(nextTypeValue));
    if (nextTypeValue !== METADATA_OBJECT_TYPE_VALUE) {
      onReferenceSchemaChange(null);
    }
  };
  const selectedOption =
    CONTEXT_SCHEMA_TYPE_OPTIONS.find((option) => option.value === typeValue) ??
    CONTEXT_SCHEMA_TYPE_OPTIONS[0];
  const selectedReferenceCategory = CONTEXT_TYPE_PICKER_CATEGORIES.find(
    (item) => item.value === referenceCategory,
  );
  const selectedGroupMeta = optionGroupMeta[activeGroup];

  return (
    <div
      data-testid={`${testIdPrefix}-panel`}
      className={[
        'z-20 flex min-h-[360px] w-full min-w-0 flex-col overflow-hidden rounded-lg border border-border-ide bg-bg-panel shadow-[0_12px_36px_rgba(15,23,42,0.14)]',
        className ?? '',
      ].join(' ')}
    >
      <div className="flex items-start justify-between gap-3 border-b border-border-ide/70 px-3 py-3">
        <div className="min-w-0">
          <div className="truncate text-[12px] font-medium text-text-primary">{title}</div>
          <div className="mt-0.5 text-[10px] text-text-secondary">
            {i18n.t('contextUi.select.beforeApply', { ns: 'editorUi' })}
          </div>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="rounded px-1.5 py-0.5 text-[10px] text-text-secondary hover:bg-text-primary/5"
        >
          {i18n.t('cancel', { ns: 'common' })}
        </button>
      </div>

      <div className="flex min-h-0 flex-1 overflow-hidden">
        <div className="scrollbar-hide w-[154px] shrink-0 overflow-y-auto border-r border-border-ide/70 bg-bg-sidebar/40 p-2">
          {(['basic', 'complex', 'component', 'reference'] as const).map((groupKey) => (
            <div key={groupKey} className="mb-2 last:mb-0">
              <div className="mb-1 px-1 text-[10px] font-medium text-text-secondary">
                {optionGroupMeta[groupKey].title}
              </div>
              <div className="flex flex-col gap-1">
                {groupedOptions[groupKey].map((option) => {
                  if (option.value === METADATA_OBJECT_TYPE_VALUE) {
                    return CONTEXT_TYPE_PICKER_CATEGORIES.map((item) => {
                      const sourceSelected =
                        typeValue === METADATA_OBJECT_TYPE_VALUE &&
                        referenceCategory === item.value;
                      return (
                        <button
                          key={item.value}
                          type="button"
                          data-testid={
                            item.value === 'metadata-table'
                              ? `${testIdPrefix}-type-${METADATA_OBJECT_TYPE_VALUE}`
                              : `${testIdPrefix}-source-${item.value}`
                          }
                          onClick={() => {
                            handleSelectType(METADATA_OBJECT_TYPE_VALUE);
                            setReferenceCategory(item.value);
                            onReferenceSchemaChange(null);
                          }}
                          className={[
                            'group flex items-center gap-2 rounded border px-2 py-1.5 text-left transition-colors',
                            sourceSelected
                              ? 'border-primary/35 bg-primary/10 text-primary'
                              : 'border-transparent text-text-secondary hover:border-border-ide/80 hover:bg-bg-panel hover:text-text-primary',
                          ].join(' ')}
                        >
                          <span className="shrink-0">{item.icon}</span>
                          <span className="min-w-0 flex-1 truncate text-[11px] font-medium">
                            {item.label}
                          </span>
                          {sourceSelected ? <Check className="h-3 w-3 shrink-0" /> : null}
                        </button>
                      );
                    });
                  }
                  const selected = option.value === typeValue;
                  return (
                    <button
                      key={option.value}
                      type="button"
                      data-testid={`${testIdPrefix}-type-${option.value}`}
                      onClick={() => handleSelectType(option.value)}
                      className={[
                        'group flex items-center gap-2 rounded border px-2 py-1.5 text-left transition-colors',
                        selected
                          ? 'border-primary/35 bg-primary/10 text-primary'
                          : 'border-transparent text-text-secondary hover:border-border-ide/80 hover:bg-bg-panel hover:text-text-primary',
                      ].join(' ')}
                    >
                      {getTypeIcon(option.value, 'h-3 w-3')}
                      <span className="min-w-0 flex-1 truncate text-[11px] font-medium">
                        {option.label}
                      </span>
                      {selected ? <Check className="h-3 w-3 shrink-0" /> : null}
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
        </div>

        <div className="scrollbar-hide min-w-0 flex-1 overflow-y-auto p-3">
          <div className="mb-3 flex items-start gap-2">
            <div className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded bg-primary/8">
              {getTypeIcon(typeValue)}
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2">
                <span className="truncate text-[12px] font-semibold text-text-primary">
                  {typeValue === METADATA_OBJECT_TYPE_VALUE
                    ? (selectedReferenceCategory?.label ?? selectedOption?.label)
                    : (selectedOption?.label ?? selectedGroupMeta.title)}
                </span>
                <span className="rounded bg-bg-sidebar px-1.5 py-0.5 text-[10px] text-text-secondary">
                  {selectedGroupMeta.title}
                </span>
              </div>
              <div className="mt-1 text-[10px] leading-4 text-text-secondary">
                {typeValue === METADATA_OBJECT_TYPE_VALUE
                  ? (selectedReferenceCategory?.description ?? selectedOption?.description)
                  : (selectedOption?.description ?? selectedGroupMeta.description)}
              </div>
            </div>
          </div>

          {recentSchemas.length > 0 ? (
            <div className="mb-3 flex flex-col gap-1.5 rounded border border-border-ide/60 bg-bg-sidebar/30 px-2 py-2">
              <div className="flex items-center gap-1.5 text-[10px] font-medium text-text-secondary">
                <Clock3 size={11} />
                {i18n.t('contextUi.select.recent', { ns: 'editorUi' })}
              </div>
              <div className="flex flex-wrap gap-1.5">
                {recentSchemas.map((recent, index) => (
                  <button
                    key={getSchemaRecentKey(recent)}
                    type="button"
                    data-testid={`${testIdPrefix}-recent-${index}`}
                    onClick={() => {
                      onTypeValueChange(METADATA_OBJECT_TYPE_VALUE);
                      setActiveGroup('reference');
                      setReferenceCategory(getReferenceCategoryForSchema(recent));
                      onReferenceSchemaChange(cloneContextValueSchema(recent));
                    }}
                    className="rounded border border-border-ide bg-bg-panel px-2 py-1 text-[10px] text-primary hover:border-primary/40 hover:bg-primary/10"
                  >
                    {recent.typeRef?.label ?? recent.typeRef?.id ?? recent.kind}
                  </button>
                ))}
              </div>
            </div>
          ) : null}

          {typeValue === METADATA_OBJECT_TYPE_VALUE ? (
            <div className="flex min-h-0 flex-col gap-2">
              <ContextTypePicker
                executeCommand={executeCommand}
                pluginContext={pluginContext}
                pageSchema={pageSchema}
                onSchemaChange={onReferenceSchemaChange}
                testIdPrefix={testIdPrefix}
                fieldListClassName="max-h-[260px] min-h-[140px]"
                layout="rail"
                category={referenceCategory}
                onCategoryChange={setReferenceCategory}
                hideCategoryNav
                compact
              />
              {pendingReferenceSchema?.typeRef ? (
                <div className="rounded bg-bg-panel/80 px-2 py-1 text-[10px] text-text-secondary">
                  {i18n.t('contextUi.select.currentSource', { ns: 'editorUi' })}
                  {getContextTypeRefKindLabel(pendingReferenceSchema.typeRef)} ·{' '}
                  {pendingReferenceSchema.typeRef.label ?? pendingReferenceSchema.typeRef.id}
                </div>
              ) : null}
            </div>
          ) : (
            <div className="rounded border border-border-ide/70 bg-bg-sidebar/25 p-3">
              <div className="text-[10px] font-medium text-text-secondary">
                {i18n.t('contextUi.select.currentType', { ns: 'editorUi' })}
              </div>
              <div className="mt-2 flex items-center gap-2">
                {getTypeIcon(typeValue, 'h-4 w-4')}
                <span className="text-[12px] font-medium text-text-primary">
                  {selectedOption?.label}
                </span>
                <span className="text-[10px] text-text-secondary">{selectedOption?.value}</span>
              </div>
              <div className="mt-2 text-[10px] leading-4 text-text-secondary">
                {selectedOption?.description}
              </div>
              {typeValue === COMPONENT_TABLE_DATA_TYPE_VALUE ? <TableDataStructurePreview /> : null}
            </div>
          )}

          {typeValue === 'array' ? (
            <div className="mt-3 rounded border border-border-ide/70 bg-bg-sidebar/30 p-2">
              <div className="mb-2 text-[10px] font-medium text-text-secondary">
                {i18n.t('contextUi.select.arrayItemType', { ns: 'editorUi' })}
              </div>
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
                        'flex items-center gap-1.5 rounded border px-2 py-1.5 text-left text-[11px]',
                        selected
                          ? 'border-primary/40 bg-primary/10 text-primary'
                          : 'border-border-ide bg-bg-panel text-text-secondary hover:bg-bg-sidebar',
                      ].join(' ')}
                    >
                      {getTypeIcon(kind)}
                      <span>Array&lt;{kind === 'object' ? 'Object' : kind}&gt;</span>
                    </button>
                  );
                })}
              </div>
              <div className="mt-2 text-[10px] text-text-secondary">
                {i18n.t('contextUi.select.currentItem', { ns: 'editorUi' })}
                {getArrayItemLabel(pendingArrayItemSchema)}
              </div>
            </div>
          ) : null}

          {typeValue === 'object' ? (
            <div className="mt-3 rounded border border-emerald-500/20 bg-emerald-500/5 px-2 py-2 text-[10px] leading-4 text-text-secondary">
              {i18n.t('contextUi.help.objectEditing', { ns: 'editorUi' })}
            </div>
          ) : null}
        </div>
      </div>

      <div className="flex items-center justify-end gap-2 border-t border-border-ide/70 bg-bg-sidebar/40 px-3 py-2">
        <button
          type="button"
          onClick={onClose}
          className="min-w-[88px] rounded border border-border-ide bg-bg-panel px-3 py-1.5 text-[11px] text-text-secondary hover:bg-bg-sidebar hover:text-text-primary"
        >
          {i18n.t('cancel', { ns: 'common' })}
        </button>
        <button
          type="button"
          data-testid={`${testIdPrefix}-apply`}
          onClick={handleApply}
          disabled={applyDisabled}
          className="min-w-[96px] rounded bg-primary px-3 py-1.5 text-[11px] font-medium text-white disabled:cursor-not-allowed disabled:opacity-50"
        >
          {applyLabel}
        </button>
      </div>
    </div>
  );
}
