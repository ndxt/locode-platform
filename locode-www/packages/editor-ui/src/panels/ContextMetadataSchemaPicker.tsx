import { useCurrentLocale, useDisplayMessageState } from '@shenbi/i18n';
import { i18n } from '@shenbi/i18n/core';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Database, FileInput, FileOutput, FileText, Search } from 'lucide-react';
import type {
  ContextValueSchema,
  ContextTypeRefKind,
  ContractCommandEnumOption,
  ContractCommandEnumResult,
  PageSchema,
  StateFieldDef,
} from '@shenbi/schema';
import {
  cloneContextValueSchema,
  inferContextSchemaFromType,
  inferContextValueSchemaFromValue,
} from '@shenbi/schema';
import {
  createMetadataObjectContextSchema,
  getMetadataSchemaFields,
} from './page-context-schema-presets';
import {
  CONTEXT_SCHEMA_TYPE_OPTIONS,
  METADATA_OBJECT_TYPE_VALUE,
  type ContextSchemaTypeValue,
  getSchemaTypePickerValue,
} from './schema-type-picker-utils';

export type HostCommandExecute = (commandId: string, payload?: unknown) => Promise<unknown>;

export function getHostCommandExecute(pluginContext: unknown): HostCommandExecute | undefined {
  const execute = (pluginContext as { commands?: { execute?: unknown } } | undefined)?.commands
    ?.execute;
  return typeof execute === 'function' ? (execute as HostCommandExecute) : undefined;
}

function isEnumPrimitiveValue(value: unknown): value is string | number | boolean {
  return typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean';
}

function isCommandEnumOption(value: unknown): value is ContractCommandEnumOption {
  return Boolean(
    value &&
    typeof value === 'object' &&
    'value' in value &&
    isEnumPrimitiveValue((value as { value?: unknown }).value) &&
    typeof (value as { label?: unknown }).label === 'string',
  );
}

function normalizeCommandEnumResult(value: unknown): ContractCommandEnumResult {
  if (
    !value ||
    typeof value !== 'object' ||
    !Array.isArray((value as { options?: unknown[] }).options)
  ) {
    return { options: [] };
  }
  return {
    options: (value as { options: unknown[] }).options
      .filter((option): option is ContractCommandEnumOption => isCommandEnumOption(option))
      .map((option) => ({
        value: option.value,
        label: option.label,
        ...(typeof option.groupLabel === 'string' && option.groupLabel.trim()
          ? { groupLabel: option.groupLabel.trim() }
          : {}),
        ...(option.disabled === true ? { disabled: true } : {}),
      })),
  };
}

export function isContextValueSchema(value: unknown): value is ContextValueSchema {
  return Boolean(
    value && typeof value === 'object' && typeof (value as { kind?: unknown }).kind === 'string',
  );
}

interface PluginFilesystemOption {
  rawValue?: unknown;
  value?: unknown;
  id?: unknown;
  path?: unknown;
  label?: unknown;
  name?: unknown;
  groupLabel?: unknown;
}

function getPluginFilesystem(
  pluginContext: unknown,
): { queryFileOptions?: ((type: 'api') => PluginFilesystemOption[]) | undefined } | undefined {
  return (
    pluginContext as
      | {
          filesystem?: {
            queryFileOptions?: ((type: 'api') => PluginFilesystemOption[]) | undefined;
          };
        }
      | undefined
  )?.filesystem;
}

function normalizeGatewayOptions(pluginContext: unknown): ContractCommandEnumOption[] {
  const options = getPluginFilesystem(pluginContext)?.queryFileOptions?.('api') ?? [];
  return options
    .map((option): ContractCommandEnumOption | null => {
      const value = option?.rawValue ?? option?.value ?? option?.id ?? option?.path;
      const label = option?.label ?? option?.name ?? option?.path ?? value;
      if (typeof value !== 'string' || !value.trim()) {
        return null;
      }
      return {
        value,
        label: String(label ?? value),
        ...(typeof option?.groupLabel === 'string' ? { groupLabel: option.groupLabel } : {}),
      };
    })
    .filter((option): option is ContractCommandEnumOption => Boolean(option));
}

function isGatewaySchemaResult(value: unknown): value is {
  fileId?: string | undefined;
  fileName?: string | undefined;
  inputSchema?: Record<string, ContextValueSchema> | undefined;
  outputSchema?: ContextValueSchema | undefined;
} {
  return Boolean(value && typeof value === 'object');
}

function createGatewayTypeSchema(
  gatewayResult: {
    fileId?: string | undefined;
    fileName?: string | undefined;
    inputSchema?: Record<string, ContextValueSchema> | undefined;
    outputSchema?: ContextValueSchema | undefined;
  },
  gatewayFileId: string,
  refKind: Extract<ContextTypeRefKind, 'gateway-input' | 'gateway-output'>,
): ContextValueSchema | null {
  const id = gatewayResult.fileId || gatewayFileId;
  const label = gatewayResult.fileName || gatewayFileId;
  if (refKind === 'gateway-input') {
    return {
      kind: 'object',
      properties: Object.fromEntries(
        Object.entries(gatewayResult.inputSchema ?? {}).map(([key, value]) => [
          key,
          cloneContextValueSchema(value),
        ]),
      ),
      source: { type: 'request', id, label },
      typeRef: { kind: 'gateway-input', id, label },
    };
  }
  if (!gatewayResult.outputSchema) {
    return null;
  }
  return {
    ...cloneContextValueSchema(gatewayResult.outputSchema),
    source: { type: 'api-return', id, label },
    typeRef: { kind: 'gateway-output', id, label },
  };
}

export function ContextSchemaTypeSelect({
  value,
  onChange,
  testId,
  className,
  onClick,
}: {
  value: ContextSchemaTypeValue;
  onChange: (value: ContextSchemaTypeValue) => void;
  testId?: string | undefined;
  className: string;
  onClick?: React.MouseEventHandler<HTMLSelectElement> | undefined;
}) {
  useCurrentLocale();
  return (
    <select
      data-testid={testId}
      value={value}
      onClick={onClick}
      onChange={(event) => onChange(event.target.value as ContextSchemaTypeValue)}
      className={className}
    >
      {CONTEXT_SCHEMA_TYPE_OPTIONS.map((option) => (
        <option key={option.value} value={option.value}>
          {option.label}
        </option>
      ))}
    </select>
  );
}

function ContextGatewaySchemaPicker({
  executeCommand,
  pluginContext,
  mode,
  onSchemaChange,
  testIdPrefix,
}: {
  executeCommand?: HostCommandExecute | undefined;
  pluginContext?: unknown;
  mode: 'gateway-input' | 'gateway-output';
  onSchemaChange: (schema: ContextValueSchema | null) => void;
  testIdPrefix: string;
}) {
  useCurrentLocale();
  const [selectedGatewayId, setSelectedGatewayId] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useDisplayMessageState();
  const gatewayOptions = useMemo(() => normalizeGatewayOptions(pluginContext), [pluginContext]);

  useEffect(() => {
    if (!selectedGatewayId) {
      setError('');
      onSchemaChange(null);
      return undefined;
    }
    if (!executeCommand) {
      setError(() => i18n.t('contextUi.errors.commandsUnavailable', { ns: 'editorUi' }));
      onSchemaChange(null);
      return undefined;
    }

    let cancelled = false;
    setLoading(true);
    setError('');
    void Promise.resolve(
      executeCommand('locode.schema.resolveGatewaySchema', { fileId: selectedGatewayId }),
    )
      .then((result) => {
        if (cancelled) return;
        if (!isGatewaySchemaResult(result)) {
          setError(() => i18n.t('contextUi.errors.apiSchemaInvalid', { ns: 'editorUi' }));
          onSchemaChange(null);
          return;
        }
        const nextSchema = createGatewayTypeSchema(result, selectedGatewayId, mode);
        if (!nextSchema) {
          setError(() => i18n.t('contextUi.errors.apiResponseMissing', { ns: 'editorUi' }));
          onSchemaChange(null);
          return;
        }
        onSchemaChange(nextSchema);
      })
      .catch(() => {
        if (cancelled) return;
        setError(() => i18n.t('contextUi.errors.apiSchemaLoad', { ns: 'editorUi' }));
        onSchemaChange(null);
      })
      .finally(() => {
        if (!cancelled) {
          setLoading(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [executeCommand, mode, onSchemaChange, selectedGatewayId]);

  return (
    <div className="flex min-h-0 flex-col gap-2">
      <select
        data-testid={`${testIdPrefix}-gateway`}
        value={selectedGatewayId}
        onChange={(event) => setSelectedGatewayId(event.target.value)}
        className="h-[28px] w-full rounded border border-border-ide bg-bg-sidebar px-2 py-1 text-[11px] leading-4 outline-none focus:border-primary"
      >
        <option value="">
          {loading
            ? i18n.t('contextUi.loading.apiSchema', { ns: 'editorUi' })
            : i18n.t('contextUi.select.api', { ns: 'editorUi' })}
        </option>
        {gatewayOptions.map((option) => (
          <option
            key={String(option.value)}
            value={String(option.value)}
            disabled={option.disabled}
          >
            {option.groupLabel ? `${option.groupLabel} / ${option.label}` : option.label}
          </option>
        ))}
      </select>
      {!loading && gatewayOptions.length === 0 ? (
        <div className="rounded border border-border-ide/60 bg-bg-sidebar/40 px-2 py-4 text-center text-[11px] text-text-secondary/70">
          {i18n.t('contextUi.empty.apis', { ns: 'editorUi' })}
        </div>
      ) : null}
      {error ? <div className="text-[10px] text-danger">{error}</div> : null}
    </div>
  );
}

interface PageTypeOption {
  id: string;
  label: string;
  group: string;
  summary: string;
  schema: ContextValueSchema;
}

function cloneSchemaWithPageTypeRef(
  schema: ContextValueSchema,
  kind: Exclude<
    ContextTypeRefKind,
    'metadata-table' | 'gateway-input' | 'gateway-output' | 'component-state' | 'custom'
  >,
  id: string,
  label: string,
): ContextValueSchema {
  return {
    ...cloneContextValueSchema(schema),
    typeRef: { kind, id, label },
  };
}

function buildPageTypeOptions(pageSchema: PageSchema | undefined): PageTypeOption[] {
  if (!pageSchema) {
    return [];
  }
  const options: PageTypeOption[] = [];

  for (const [name, value] of Object.entries(pageSchema.params ?? {})) {
    const declared = pageSchema.paramsSchema?.[name];
    const inferred = inferContextValueSchemaFromValue(value, { type: 'default-value', id: name });
    const schema = cloneSchemaWithPageTypeRef(declared ?? inferred, 'page-param', name, name);
    options.push({
      id: `page-param:${name}`,
      label: name,
      get group() {
        return i18n.t('contextUi.sources.params', { ns: 'editorUi' });
      },
      summary: schema.kind,
      schema,
    });
  }

  for (const [name, def] of Object.entries(pageSchema.state ?? {})) {
    const stateDef = def as StateFieldDef;
    const sourceSchema =
      stateDef.schema ?? inferContextSchemaFromType(stateDef.type, stateDef.default);
    const schema = cloneSchemaWithPageTypeRef(sourceSchema, 'page-state', name, name);
    options.push({
      id: `page-state:${name}`,
      label: name,
      get group() {
        return i18n.t('contextUi.sources.state', { ns: 'editorUi' });
      },
      summary: schema.kind,
      schema,
    });
  }

  for (const [methodName, method] of Object.entries(pageSchema.methods ?? {})) {
    for (const [paramName, paramSchema] of Object.entries(method.paramSchema ?? {})) {
      const label = `${methodName}.${paramName}`;
      const schema = cloneSchemaWithPageTypeRef(paramSchema, 'method-param', label, label);
      options.push({
        id: `method-param:${label}`,
        label,
        get group() {
          return i18n.t('contextUi.sources.methodInput', { ns: 'editorUi' });
        },
        summary: schema.kind,
        schema,
      });
    }
    if (method.returnSchema) {
      const label = `${methodName}.return`;
      const schema = cloneSchemaWithPageTypeRef(method.returnSchema, 'method-return', label, label);
      options.push({
        id: `method-return:${label}`,
        label,
        get group() {
          return i18n.t('contextUi.sources.methodReturn', { ns: 'editorUi' });
        },
        summary: schema.kind,
        schema,
      });
    }
  }

  return options.sort((a, b) => `${a.group}:${a.label}`.localeCompare(`${b.group}:${b.label}`));
}

function ContextPageSchemaPicker({
  pageSchema,
  onSchemaChange,
  testIdPrefix,
  fieldListClassName,
  compact = false,
}: {
  pageSchema?: PageSchema | undefined;
  onSchemaChange: (schema: ContextValueSchema | null) => void;
  testIdPrefix: string;
  fieldListClassName: string;
  compact?: boolean | undefined;
}) {
  useCurrentLocale();
  const [query, setQuery] = useState('');
  const [selectedId, setSelectedId] = useState('');
  const locale = useCurrentLocale();
  const pageTypeOptions = useMemo(() => buildPageTypeOptions(pageSchema), [pageSchema]);
  const visibleOptions = useMemo(() => {
    const lowered = query.trim().toLowerCase();
    if (!lowered) {
      return pageTypeOptions;
    }
    return pageTypeOptions.filter(
      (option) =>
        option.label.toLowerCase().includes(lowered) ||
        option.group.toLowerCase().includes(lowered),
    );
  }, [pageTypeOptions, query, locale]);

  useEffect(() => {
    const option = pageTypeOptions.find((item) => item.id === selectedId);
    onSchemaChange(option ? cloneContextValueSchema(option.schema) : null);
  }, [onSchemaChange, pageTypeOptions, selectedId]);

  return (
    <div className="flex min-h-0 flex-col gap-2">
      <div className="flex items-center gap-1.5 rounded border border-border-ide bg-bg-panel px-2 py-1">
        <Search size={12} className="shrink-0 text-text-secondary" />
        <input
          data-testid={`${testIdPrefix}-page-type-search`}
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder={i18n.t('contextUi.search.pageType', { ns: 'editorUi' })}
          className="h-[24px] min-w-0 flex-1 bg-transparent text-[11px] outline-none placeholder:text-text-muted"
        />
      </div>
      <div
        className={[
          fieldListClassName,
          compact
            ? 'scrollbar-hide overflow-y-auto rounded bg-bg-panel p-1'
            : 'scrollbar-hide overflow-y-auto rounded border border-border-ide/60 bg-bg-panel p-1',
        ].join(' ')}
      >
        {visibleOptions.length > 0 ? (
          visibleOptions.map((option) => (
            <button
              key={option.id}
              type="button"
              data-testid={`${testIdPrefix}-page-type-${option.id.replace(/[^a-zA-Z0-9_-]/g, '_')}`}
              onClick={() => setSelectedId(option.id)}
              className={[
                'mb-1 flex w-full items-center gap-2 rounded border px-2 py-1.5 text-left last:mb-0',
                selectedId === option.id
                  ? 'border-primary/40 bg-primary/10'
                  : 'border-border-ide/60 bg-bg-sidebar/30 hover:bg-bg-sidebar',
              ].join(' ')}
            >
              <span className="min-w-0 flex-1">
                <span className="block truncate font-mono text-[11px] text-primary">
                  {option.label}
                </span>
                <span className="block truncate text-[10px] text-text-secondary">
                  {option.group}
                </span>
              </span>
              <span className="shrink-0 rounded bg-text-primary/5 px-1.5 py-0.5 text-[10px] text-text-secondary">
                {option.summary}
              </span>
            </button>
          ))
        ) : (
          <div className="px-2 py-4 text-center text-[11px] text-text-secondary/70">
            {i18n.t('contextUi.empty.pageTypes', { ns: 'editorUi' })}
          </div>
        )}
      </div>
    </div>
  );
}

export type ContextTypePickerCategory =
  | 'metadata-table'
  | 'gateway-input'
  | 'gateway-output'
  | 'page-type';

export const CONTEXT_TYPE_PICKER_CATEGORIES: Array<{
  value: ContextTypePickerCategory;
  label: string;
  description: string;
  icon: React.ReactNode;
}> = [
  {
    value: 'metadata-table',
    get label() {
      return i18n.t('contextUi.sources.metadata', { ns: 'editorUi' });
    },
    get description() {
      return i18n.t('contextUi.sources.database', { ns: 'editorUi' });
    },
    icon: <Database size={12} />,
  },
  {
    value: 'gateway-input',
    get label() {
      return i18n.t('contextUi.sources.apiInput', { ns: 'editorUi' });
    },
    get description() {
      return i18n.t('contextUi.sources.gatewayRequest', { ns: 'editorUi' });
    },
    icon: <FileInput size={12} />,
  },
  {
    value: 'gateway-output',
    get label() {
      return i18n.t('contextUi.sources.apiReturn', { ns: 'editorUi' });
    },
    get description() {
      return i18n.t('contextUi.sources.gatewayResponse', { ns: 'editorUi' });
    },
    icon: <FileOutput size={12} />,
  },
  {
    value: 'page-type',
    get label() {
      return i18n.t('contextUi.sources.pageType', { ns: 'editorUi' });
    },
    get description() {
      return i18n.t('contextUi.sources.currentPage', { ns: 'editorUi' });
    },
    icon: <FileText size={12} />,
  },
];

export function ContextTypePicker({
  executeCommand,
  pluginContext,
  pageSchema,
  onSchemaChange,
  testIdPrefix = 'context-type',
  fieldListClassName = 'max-h-[260px] min-h-[120px]',
  layout = 'tabs',
  category: controlledCategory,
  onCategoryChange,
  hideCategoryNav = false,
  compact = false,
}: {
  executeCommand?: HostCommandExecute | undefined;
  pluginContext?: unknown;
  pageSchema?: PageSchema | undefined;
  onSchemaChange: (schema: ContextValueSchema | null) => void;
  testIdPrefix?: string | undefined;
  fieldListClassName?: string | undefined;
  layout?: 'tabs' | 'rail' | undefined;
  category?: ContextTypePickerCategory | undefined;
  onCategoryChange?: ((category: ContextTypePickerCategory) => void) | undefined;
  hideCategoryNav?: boolean | undefined;
  compact?: boolean | undefined;
}) {
  useCurrentLocale();
  const [category, setCategory] = useState<ContextTypePickerCategory>('metadata-table');
  const selectedCategory = controlledCategory ?? category;
  const hasMountedRef = useRef(false);

  useEffect(() => {
    if (hasMountedRef.current) {
      onSchemaChange(null);
      return;
    }
    hasMountedRef.current = true;
  }, [onSchemaChange, selectedCategory]);

  const setCategoryValue = (nextCategory: ContextTypePickerCategory) => {
    setCategory(nextCategory);
    onCategoryChange?.(nextCategory);
  };

  const categorySelect = (
    <select
      data-testid={`${testIdPrefix}-category`}
      value={selectedCategory}
      onChange={(event) => setCategoryValue(event.target.value as ContextTypePickerCategory)}
      className="sr-only"
      aria-hidden="true"
      tabIndex={-1}
    >
      {CONTEXT_TYPE_PICKER_CATEGORIES.map((item) => (
        <option key={item.value} value={item.value}>
          {item.label}
        </option>
      ))}
    </select>
  );

  const categoryButtons = (
    <div
      className={
        layout === 'rail'
          ? 'scrollbar-hide flex w-[116px] shrink-0 flex-col gap-1 overflow-y-auto border-r border-border-ide/60 bg-bg-sidebar/40 p-1.5'
          : 'flex flex-wrap gap-1'
      }
    >
      {CONTEXT_TYPE_PICKER_CATEGORIES.map((item) => {
        const selected = selectedCategory === item.value;
        return (
          <button
            key={item.value}
            type="button"
            data-testid={`${testIdPrefix}-category-${item.value}`}
            onClick={() => setCategoryValue(item.value)}
            className={[
              'flex items-center gap-1.5 rounded border px-2 py-1.5 text-left transition-colors',
              layout === 'rail' ? 'w-full' : '',
              selected
                ? 'border-primary/35 bg-primary/10 text-primary'
                : 'border-transparent text-text-secondary hover:border-border-ide/70 hover:bg-bg-panel hover:text-text-primary',
            ].join(' ')}
          >
            <span className="shrink-0">{item.icon}</span>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-[11px] font-medium">{item.label}</span>
              {layout === 'rail' ? (
                <span className="block truncate text-[9px] text-text-secondary">
                  {item.description}
                </span>
              ) : null}
            </span>
          </button>
        );
      })}
    </div>
  );

  const pickerContent =
    selectedCategory === 'metadata-table' ? (
      <ContextMetadataSchemaPicker
        executeCommand={executeCommand}
        onSchemaChange={onSchemaChange}
        testIdPrefix={testIdPrefix}
        fieldListClassName={fieldListClassName}
        compact={compact}
      />
    ) : selectedCategory === 'page-type' ? (
      <ContextPageSchemaPicker
        pageSchema={pageSchema}
        onSchemaChange={onSchemaChange}
        testIdPrefix={testIdPrefix}
        fieldListClassName={fieldListClassName}
        compact={compact}
      />
    ) : (
      <ContextGatewaySchemaPicker
        executeCommand={executeCommand}
        pluginContext={pluginContext}
        mode={selectedCategory}
        onSchemaChange={onSchemaChange}
        testIdPrefix={testIdPrefix}
      />
    );

  if (layout === 'rail') {
    return (
      <div
        className={
          compact
            ? 'flex min-h-0 overflow-hidden'
            : 'flex min-h-0 overflow-hidden rounded border border-border-ide/60 bg-bg-panel'
        }
      >
        {categorySelect}
        {hideCategoryNav ? null : categoryButtons}
        <div className={compact ? 'min-w-0 flex-1' : 'min-w-0 flex-1 p-2'}>{pickerContent}</div>
      </div>
    );
  }

  return (
    <div className="flex min-h-0 flex-col gap-2">
      {categorySelect}
      {hideCategoryNav ? null : categoryButtons}
      {pickerContent}
    </div>
  );
}

export function ContextSchemaTypeDialog({
  title,
  typeValue,
  onTypeValueChange,
  executeCommand,
  pluginContext,
  pendingMetadataSchema,
  onMetadataSchemaChange,
  onClose,
  onApply,
  testIdPrefix = 'context-type-dialog',
  applyLabel = i18n.t('contextUi.actions.apply', { ns: 'editorUi' }),
  variant = 'overlay',
}: {
  title: string;
  typeValue: ContextSchemaTypeValue;
  onTypeValueChange: (value: ContextSchemaTypeValue) => void;
  executeCommand?: HostCommandExecute | undefined;
  pluginContext?: unknown;
  pendingMetadataSchema?: ContextValueSchema | null | undefined;
  onMetadataSchemaChange: (schema: ContextValueSchema | null) => void;
  onClose: () => void;
  onApply: () => void;
  testIdPrefix?: string | undefined;
  applyLabel?: string | undefined;
  variant?: 'overlay' | 'inline' | undefined;
}) {
  useCurrentLocale();
  const applyDisabled = typeValue === METADATA_OBJECT_TYPE_VALUE && !pendingMetadataSchema;
  const overlay = variant === 'overlay';

  return (
    <div
      data-testid={`${testIdPrefix}-dialog`}
      className={
        overlay
          ? 'absolute inset-0 z-20 flex items-start justify-center bg-bg-panel/70 p-3 backdrop-blur-[1px]'
          : 'flex min-h-0 w-full flex-col'
      }
    >
      <div
        className={
          overlay
            ? 'flex w-full max-w-[440px] min-h-0 flex-col gap-3 rounded border border-border-ide bg-bg-panel p-3 shadow-lg'
            : 'flex min-h-0 w-full flex-col gap-3 px-1 py-1'
        }
      >
        <div className="flex items-center justify-between gap-2">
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
        <div className="flex min-h-0 flex-col gap-1.5">
          <label className="text-[10px] font-medium text-text-secondary">
            {i18n.t('contextUi.fields.category', { ns: 'editorUi' })}
          </label>
          <ContextSchemaTypeSelect
            testId={`${testIdPrefix}-type`}
            value={typeValue}
            onChange={onTypeValueChange}
            className="h-[28px] w-full rounded border border-border-ide bg-bg-sidebar px-2 py-1 text-[11px] leading-4 outline-none focus:border-primary"
          />
        </div>
        {typeValue === METADATA_OBJECT_TYPE_VALUE ? (
          <ContextTypePicker
            executeCommand={executeCommand}
            pluginContext={pluginContext}
            onSchemaChange={onMetadataSchemaChange}
            testIdPrefix={testIdPrefix}
            fieldListClassName="max-h-[220px] min-h-[120px]"
          />
        ) : (
          <div
            className={
              overlay
                ? 'rounded border border-border-ide/60 bg-bg-sidebar/30 px-2 py-3 text-[11px] text-text-secondary'
                : 'rounded bg-bg-sidebar/30 px-2 py-3 text-[11px] text-text-secondary'
            }
          >
            {i18n.t('contextUi.select.setCurrent', { ns: 'editorUi' })}{' '}
            {CONTEXT_SCHEMA_TYPE_OPTIONS.find((option) => option.value === typeValue)?.label}
          </div>
        )}
        <div
          className={
            overlay
              ? 'flex items-center justify-end gap-1 border-t border-border-ide pt-2'
              : 'flex items-center justify-end gap-1 pt-1'
          }
        >
          <button
            type="button"
            onClick={onClose}
            className="rounded px-2 py-1 text-[11px] text-text-secondary hover:bg-text-primary/5"
          >
            {i18n.t('cancel', { ns: 'common' })}
          </button>
          <button
            type="button"
            data-testid={`${testIdPrefix}-apply`}
            onClick={onApply}
            disabled={applyDisabled}
            className="rounded bg-primary/10 px-2 py-1 text-[11px] text-primary disabled:opacity-50"
          >
            {applyLabel}
          </button>
        </div>
      </div>
    </div>
  );
}

export { CONTEXT_SCHEMA_TYPE_OPTIONS, METADATA_OBJECT_TYPE_VALUE, getSchemaTypePickerValue };
export type { ContextSchemaTypeValue };

export function ContextMetadataSchemaPicker({
  executeCommand,
  onSchemaChange,
  testIdPrefix = 'page-context-metadata',
  fieldListClassName = 'max-h-[260px] min-h-[120px]',
  compact = false,
}: {
  executeCommand?: HostCommandExecute | undefined;
  onSchemaChange: (schema: ContextValueSchema | null) => void;
  testIdPrefix?: string | undefined;
  fieldListClassName?: string | undefined;
  compact?: boolean | undefined;
}) {
  useCurrentLocale();
  const [tableOptions, setTableOptions] = useState<ContractCommandEnumOption[]>([]);
  const [tableOptionsLoading, setTableOptionsLoading] = useState(false);
  const [tableOptionsError, setTableOptionsError] = useDisplayMessageState();
  const [selectedTableId, setSelectedTableId] = useState('');
  const [metadataSchema, setMetadataSchema] = useState<ContextValueSchema | null>(null);
  const [metadataSchemaLoading, setMetadataSchemaLoading] = useState(false);
  const [metadataSchemaError, setMetadataSchemaError] = useDisplayMessageState();
  const [selectedFieldKeys, setSelectedFieldKeys] = useState<Set<string>>(() => new Set());
  const [fieldSearch, setFieldSearch] = useState('');

  const metadataFields = useMemo(
    () => getMetadataSchemaFields(metadataSchema ?? undefined),
    [metadataSchema],
  );
  const visibleMetadataFields = useMemo(() => {
    const query = fieldSearch.trim().toLowerCase();
    if (!query) {
      return metadataFields;
    }
    return metadataFields.filter((field) => {
      return (
        field.key.toLowerCase().includes(query) ||
        (field.label ?? '').toLowerCase().includes(query) ||
        (field.description ?? '').toLowerCase().includes(query)
      );
    });
  }, [fieldSearch, metadataFields]);
  const selectedSchema = useMemo(() => {
    if (!metadataSchema || selectedFieldKeys.size === 0) {
      return null;
    }
    return createMetadataObjectContextSchema(metadataSchema, selectedFieldKeys);
  }, [metadataSchema, selectedFieldKeys]);

  useEffect(() => {
    onSchemaChange(selectedSchema);
  }, [onSchemaChange, selectedSchema]);

  useEffect(() => {
    if (!executeCommand) {
      setTableOptions([]);
      setTableOptionsError(() =>
        i18n.t('contextUi.errors.commandsUnavailable', { ns: 'editorUi' }),
      );
      onSchemaChange(null);
      return undefined;
    }

    let cancelled = false;
    setTableOptionsLoading(true);
    setTableOptionsError('');
    void Promise.resolve(executeCommand('locode.database.listMetadataTableOptions', undefined))
      .then((result) => {
        if (cancelled) return;
        setTableOptions(normalizeCommandEnumResult(result).options);
      })
      .catch(() => {
        if (cancelled) return;
        setTableOptions([]);
        setTableOptionsError(() => i18n.t('contextUi.errors.tableLoad', { ns: 'editorUi' }));
      })
      .finally(() => {
        if (!cancelled) {
          setTableOptionsLoading(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [executeCommand, onSchemaChange]);

  useEffect(() => {
    if (!selectedTableId) {
      setMetadataSchema(null);
      setMetadataSchemaError('');
      setSelectedFieldKeys(new Set());
      onSchemaChange(null);
      return undefined;
    }
    if (!executeCommand) {
      setMetadataSchema(null);
      setMetadataSchemaError(() =>
        i18n.t('contextUi.errors.commandsUnavailable', { ns: 'editorUi' }),
      );
      setSelectedFieldKeys(new Set());
      onSchemaChange(null);
      return undefined;
    }

    let cancelled = false;
    setMetadataSchemaLoading(true);
    setMetadataSchemaError('');
    setMetadataSchema(null);
    setSelectedFieldKeys(new Set());
    onSchemaChange(null);
    void Promise.resolve(
      executeCommand('locode.database.getMetadataTableSchema', { tableId: selectedTableId }),
    )
      .then((result) => {
        if (cancelled) return;
        if (isContextValueSchema(result)) {
          const fields = getMetadataSchemaFields(result);
          const nextSelectedFieldKeys = new Set(fields.map((field) => field.key));
          const nextSelectedSchema = createMetadataObjectContextSchema(
            result,
            nextSelectedFieldKeys,
          );
          setMetadataSchema(result);
          setSelectedFieldKeys(nextSelectedFieldKeys);
          onSchemaChange(nextSelectedSchema);
        } else {
          setMetadataSchema(null);
          setSelectedFieldKeys(new Set());
          setMetadataSchemaError(() =>
            i18n.t('contextUi.errors.tableSchemaInvalid', { ns: 'editorUi' }),
          );
          onSchemaChange(null);
        }
      })
      .catch(() => {
        if (cancelled) return;
        setMetadataSchema(null);
        setSelectedFieldKeys(new Set());
        setMetadataSchemaError(() => i18n.t('contextUi.errors.fieldLoad', { ns: 'editorUi' }));
        onSchemaChange(null);
      })
      .finally(() => {
        if (!cancelled) {
          setMetadataSchemaLoading(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [executeCommand, onSchemaChange, selectedTableId]);

  return (
    <div className="flex min-h-0 flex-col gap-2">
      <select
        data-testid={`${testIdPrefix}-table`}
        value={selectedTableId}
        onChange={(event) => setSelectedTableId(event.target.value)}
        className="h-[28px] w-full rounded border border-border-ide bg-bg-sidebar px-2 py-1 text-[11px] leading-4 outline-none focus:border-primary"
      >
        <option value="">
          {tableOptionsLoading
            ? i18n.t('contextUi.loading.tables', { ns: 'editorUi' })
            : i18n.t('contextUi.select.table', { ns: 'editorUi' })}
        </option>
        {tableOptions.map((option) => (
          <option
            key={String(option.value)}
            value={String(option.value)}
            disabled={option.disabled}
          >
            {option.groupLabel ? `${option.groupLabel} / ${option.label}` : option.label}
          </option>
        ))}
      </select>
      {tableOptionsError ? (
        <div className="text-[10px] text-danger">{tableOptionsError}</div>
      ) : null}
      {!tableOptionsLoading && !tableOptionsError && tableOptions.length === 0 ? (
        <div className="rounded border border-border-ide/60 bg-bg-sidebar/40 px-2 py-4 text-center text-[11px] text-text-secondary/70">
          {i18n.t('contextUi.empty.tables', { ns: 'editorUi' })}
        </div>
      ) : null}
      {metadataSchemaError ? (
        <div className="text-[10px] text-danger">{metadataSchemaError}</div>
      ) : null}

      {selectedTableId ? (
        <div
          className={
            compact
              ? 'flex min-h-0 flex-col gap-2'
              : 'flex min-h-0 flex-col gap-2 rounded border border-border-ide/60 bg-bg-sidebar/30 p-2'
          }
        >
          <div className="flex items-center gap-1.5">
            <Search size={12} className="shrink-0 text-text-secondary" />
            <input
              data-testid={`${testIdPrefix}-search`}
              value={fieldSearch}
              onChange={(event) => setFieldSearch(event.target.value)}
              placeholder={i18n.t('contextUi.search.fields', { ns: 'editorUi' })}
              className="h-[24px] min-w-0 flex-1 rounded border border-border-ide bg-bg-sidebar px-1.5 text-[10px] outline-none focus:border-primary"
            />
            <button
              type="button"
              data-testid={`${testIdPrefix}-select-all`}
              onClick={() =>
                setSelectedFieldKeys(new Set(metadataFields.map((field) => field.key)))
              }
              className="h-[24px] rounded px-1.5 text-[10px] text-primary hover:bg-primary/10"
            >
              {i18n.t('contextUi.actions.selectAll', { ns: 'editorUi' })}
            </button>
            <button
              type="button"
              data-testid={`${testIdPrefix}-clear`}
              onClick={() => setSelectedFieldKeys(new Set())}
              className="h-[24px] rounded px-1.5 text-[10px] text-text-secondary hover:bg-text-primary/5"
            >
              {i18n.t('contextUi.actions.clear', { ns: 'editorUi' })}
            </button>
          </div>
          <div className="text-[10px] text-text-secondary/70">
            {i18n.t('contextUi.select.selected', { ns: 'editorUi' })}
            {selectedFieldKeys.size} / {metadataFields.length}
          </div>
          <div
            className={[
              fieldListClassName,
              compact
                ? 'scrollbar-hide overflow-y-auto rounded bg-bg-panel'
                : 'scrollbar-hide overflow-y-auto rounded border border-border-ide/50 bg-bg-panel',
            ].join(' ')}
          >
            {metadataSchemaLoading ? (
              <div className="px-2 py-4 text-center text-[11px] text-text-secondary/70">
                {i18n.t('contextUi.loading.fields', { ns: 'editorUi' })}
              </div>
            ) : visibleMetadataFields.length > 0 ? (
              visibleMetadataFields.map((field) => (
                <label
                  key={field.key}
                  className="flex cursor-pointer items-start gap-2 border-b border-border-ide/40 px-2 py-1.5 last:border-b-0 hover:bg-text-primary/[0.03]"
                >
                  <input
                    type="checkbox"
                    data-testid={`${testIdPrefix}-field-${field.key}`}
                    checked={selectedFieldKeys.has(field.key)}
                    onChange={(event) => {
                      setSelectedFieldKeys((current) => {
                        const next = new Set(current);
                        if (event.target.checked) {
                          next.add(field.key);
                        } else {
                          next.delete(field.key);
                        }
                        return next;
                      });
                    }}
                    className="mt-0.5"
                  />
                  <span className="min-w-0 flex-1">
                    <span className="flex min-w-0 items-center gap-1.5">
                      <span className="truncate font-mono text-[11px] text-primary">
                        {field.key}
                      </span>
                      <span className="shrink-0 rounded bg-text-primary/5 px-1 text-[10px] text-text-secondary">
                        {field.schema.kind}
                      </span>
                      {field.required ? (
                        <span className="shrink-0 text-[10px] text-danger">
                          {i18n.t('contextUi.fields.required', { ns: 'editorUi' })}
                        </span>
                      ) : null}
                    </span>
                    {field.label || field.description ? (
                      <span className="mt-0.5 block truncate text-[10px] text-text-secondary/70">
                        {field.label ?? field.description}
                      </span>
                    ) : null}
                  </span>
                </label>
              ))
            ) : (
              <div className="px-2 py-4 text-center text-[11px] text-text-secondary/70">
                {i18n.t('contextUi.empty.selectableFields', { ns: 'editorUi' })}
              </div>
            )}
          </div>
        </div>
      ) : null}
    </div>
  );
}
