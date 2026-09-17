import React from 'react';
import { getFileOptionRuntimeId } from '@shenbi/editor-plugin-api';
import {
  ArrowLeft,
  BrainCircuit,
  Check,
  ChevronDown,
  ClipboardList,
  LayoutTemplate,
  Search,
  Table2,
} from 'lucide-react';
import type {
  ComponentContract,
  ContextValueSchema,
  ContractCommandEnumOption,
  ContractCommandEnumResult,
  PageSchema,
} from '@shenbi/schema';
import { useTranslation } from '@shenbi/i18n';
import { getHostCommandExecute, isContextValueSchema } from './ContextMetadataSchemaPicker';
import { PalettePanel } from './PalettePanel';
import { buildPagePaletteAssets } from './page-palette-assets';
import {
  buildPaletteGroupsFromAssetGroups,
  type PaletteGroup,
  type PaletteItem,
} from './palette-model';
import {
  COMPONENT_USAGE_CHANGED_EVENT,
  readComponentUsageStats,
  type ComponentUsageStats,
} from './component-usage';
import {
  createTableQuickInsertPreview,
  type TableQuickInsertPreview,
} from '../component-presets/table-quick-insert';
import {
  createFormQuickInsertPreview,
  type FormQuickInsertPreview,
} from '../component-presets/form-quick-insert';
import {
  createModelQuickInsertPreview,
  type ModelQuickInsertPreview,
} from '../component-presets/model-quick-insert';
import {
  getComponentQuickInsertPresetPanelMode,
  type ComponentQuickInsertPresetPanelMode,
  type ComponentQuickInsertPresetRequest,
} from '../component-presets/quick-insert-presets';
import { hasComponentQuickInsertPostAction } from '../component-presets/quick-insert-smart-actions';
import {
  getDefaultMetadataFormFieldKeys,
  getDefaultMetadataTableFieldKeys,
  getMetadataSchemaFields,
  type MetadataSchemaField,
} from './page-context-schema-presets';

export interface ComponentQuickInsertPanelProps {
  contracts?: ComponentContract[] | undefined;
  pageSchema?: PageSchema | undefined;
  pluginContext?: unknown;
  onInsert?: ((componentType: string) => void) | undefined;
  onInsertPreset?: ((request: ComponentQuickInsertPresetRequest) => void) | undefined;
  onClose: () => void;
}

type PanelMode = 'search' | ComponentQuickInsertPresetPanelMode;

const FREQUENT_GROUP_ID = 'quick-insert-frequent';
const FREQUENT_COMPONENT_LIMIT = 10;

interface QuickInsertSelectOption {
  value: string;
  label: string;
  disabled?: boolean | undefined;
}

function QuickInsertSelect({
  value,
  options,
  placeholder,
  emptyOptionLabel,
  disabled,
  testId,
  onChange,
}: {
  value: string;
  options: QuickInsertSelectOption[];
  placeholder: string;
  emptyOptionLabel?: string | undefined;
  disabled?: boolean | undefined;
  testId: string;
  onChange: (value: string) => void;
}) {
  const [open, setOpen] = React.useState(false);
  const rootRef = React.useRef<HTMLDivElement | null>(null);
  const listboxId = React.useId();
  const selectedOption = options.find((option) => option.value === value);
  const listOptions = emptyOptionLabel
    ? [{ value: '', label: emptyOptionLabel }, ...options]
    : options;
  const canOpen = !disabled && listOptions.some((option) => !option.disabled);

  React.useEffect(() => {
    if (!open) {
      return undefined;
    }

    const handlePointerDown = (event: MouseEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) {
        setOpen(false);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setOpen(false);
      }
    };

    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [open]);

  const commitValue = (nextValue: string) => {
    onChange(nextValue);
    setOpen(false);
  };

  return (
    <div ref={rootRef} className="relative min-w-0">
      <button
        type="button"
        data-testid={testId}
        role="combobox"
        aria-expanded={open}
        aria-controls={listboxId}
        aria-haspopup="listbox"
        disabled={disabled}
        onClick={() => {
          if (canOpen) {
            setOpen((current) => !current);
          }
        }}
        onKeyDown={(event) => {
          if (
            (event.key === 'ArrowDown' || event.key === 'Enter' || event.key === ' ') &&
            canOpen
          ) {
            event.preventDefault();
            setOpen(true);
          }
        }}
        className="flex h-7 w-full min-w-0 items-center justify-between gap-2 rounded border border-border-ide bg-bg-panel px-2 text-left text-[11px] leading-[14px] text-text-primary outline-none hover:border-border-ide/80 focus:border-primary focus:ring-1 focus:ring-primary/20 disabled:cursor-not-allowed disabled:text-text-muted"
      >
        <span className={selectedOption ? 'min-w-0 truncate' : 'min-w-0 truncate text-text-muted'}>
          {selectedOption?.label ?? placeholder}
        </span>
        <ChevronDown
          size={13}
          className={`shrink-0 text-text-secondary transition-transform ${open ? 'rotate-180' : ''}`}
        />
      </button>
      {open ? (
        <div
          id={listboxId}
          role="listbox"
          className="absolute left-0 right-0 top-full z-50 mt-1 max-h-[132px] overflow-y-auto rounded border border-border-ide bg-bg-panel py-0.5 text-[11px] leading-[14px] text-text-primary shadow-xl"
        >
          {listOptions.map((option) => {
            const selected = option.value === value;
            return (
              <button
                key={option.value || '__empty__'}
                type="button"
                role="option"
                aria-selected={selected}
                disabled={option.disabled}
                onClick={() => commitValue(option.value)}
                className={`flex min-h-6 w-full items-center justify-between gap-2 px-2 py-1 text-left outline-none ${
                  selected ? 'bg-primary text-white' : 'hover:bg-text-primary/[0.06]'
                } disabled:cursor-not-allowed disabled:text-text-muted`}
              >
                <span className="min-w-0 truncate">{option.label}</span>
                {selected ? <Check size={12} className="shrink-0" /> : null}
              </button>
            );
          })}
        </div>
      ) : null}
    </div>
  );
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

function getPreferredRowKey(fields: readonly MetadataSchemaField[]): string {
  const exact = fields.find((field) => ['id', 'key', 'code'].includes(field.key.toLowerCase()));
  if (exact) {
    return exact.key;
  }
  const fuzzy = fields.find((field) => /(^|_|\b)(id|key|code)($|_|\b)/i.test(field.key));
  return fuzzy?.key ?? fields[0]?.key ?? '';
}

function getOptionLabel(options: readonly ContractCommandEnumOption[], value: string): string {
  const option = options.find((item) => String(item.value) === value);
  if (!option) {
    return value;
  }
  return option.groupLabel ? `${option.groupLabel} / ${option.label}` : option.label;
}

function enrichMetadataSchema(
  schema: ContextValueSchema,
  tableId: string,
  tableLabel: string,
): ContextValueSchema {
  return {
    ...schema,
    source: {
      ...(schema.source ?? { type: 'metadata-table' as const }),
      type: schema.source?.type ?? 'metadata-table',
      id: schema.source?.id ?? tableId,
      label: schema.source?.label ?? tableLabel,
    },
  };
}

function formatTypeLabel(schema: ContextValueSchema | undefined): string {
  if (!schema) {
    return 'any';
  }
  if (schema.typeRef?.label) {
    return `Ref:${schema.typeRef.label}`;
  }
  return schema.kind;
}

interface PluginFilesystemOption {
  runtimeId?: unknown;
  status?: unknown;
  remoteId?: unknown;
  rawValue?: unknown;
  value?: unknown;
  id?: unknown;
  path?: unknown;
  label?: unknown;
  name?: unknown;
  groupLabel?: unknown;
}

function getPluginFilesystem(pluginContext: unknown):
  | {
      queryFileOptions?: ((type: 'page') => PluginFilesystemOption[]) | undefined;
      readFile?: ((fileId: string) => Promise<Record<string, unknown>>) | undefined;
    }
  | undefined {
  return (
    pluginContext as
      | {
          filesystem?: {
            queryFileOptions?: ((type: 'page') => PluginFilesystemOption[]) | undefined;
            readFile?: ((fileId: string) => Promise<Record<string, unknown>>) | undefined;
          };
        }
      | undefined
  )?.filesystem;
}

function isPageSchema(value: unknown): value is PageSchema {
  return Boolean(value && typeof value === 'object' && 'body' in value);
}

function getCurrentPageIdentitySet(pageSchema: PageSchema): Set<string> {
  return new Set(
    [pageSchema.id, pageSchema.name, pageSchema.id ? `page.${pageSchema.id}` : undefined]
      .filter((value): value is string => Boolean(value && value.trim()))
      .map((value) => value.trim()),
  );
}

function normalizePageFileOptions(
  pluginContext: unknown,
  pageSchema: PageSchema,
): ContractCommandEnumOption[] {
  const currentIdentities = getCurrentPageIdentitySet(pageSchema);
  const options = getPluginFilesystem(pluginContext)?.queryFileOptions?.('page') ?? [];
  return options
    .map((option): ContractCommandEnumOption | null => {
      const value = getFileOptionRuntimeId(option);
      const label = option.label ?? option.name ?? option.path ?? value;
      const path = typeof option.path === 'string' ? option.path : undefined;
      if (typeof value !== 'string' || !value.trim()) {
        return null;
      }
      if (
        currentIdentities.has(value.trim()) ||
        (typeof option.rawValue === 'string' && currentIdentities.has(option.rawValue.trim())) ||
        (path && currentIdentities.has(path.trim())) ||
        (typeof label === 'string' && currentIdentities.has(label.trim()))
      ) {
        return null;
      }
      return {
        value,
        label: String(label ?? value),
        ...(typeof option.groupLabel === 'string' && option.groupLabel.trim()
          ? { groupLabel: option.groupLabel.trim() }
          : {}),
      };
    })
    .filter((option): option is ContractCommandEnumOption => Boolean(option));
}

function TableQuickInsertConfig({
  pageSchema,
  pluginContext,
  onBack,
  onClose,
  onApplyPreset,
}: {
  pageSchema: PageSchema;
  pluginContext?: unknown;
  onBack: () => void;
  onClose: () => void;
  onApplyPreset: (request: ComponentQuickInsertPresetRequest) => void;
}) {
  const { t } = useTranslation('editorUi');
  const executeCommand = React.useMemo(() => getHostCommandExecute(pluginContext), [pluginContext]);
  const [tableOptions, setTableOptions] = React.useState<ContractCommandEnumOption[]>([]);
  const [tableOptionsLoading, setTableOptionsLoading] = React.useState(false);
  const [tableOptionsError, setTableOptionsError] = React.useState<string | null>(null);
  const [selectedTableId, setSelectedTableId] = React.useState('');
  const [metadataSchema, setMetadataSchema] = React.useState<ContextValueSchema | null>(null);
  const [metadataSchemaLoading, setMetadataSchemaLoading] = React.useState(false);
  const [metadataSchemaError, setMetadataSchemaError] = React.useState<string | null>(null);
  const [selectedFieldKeys, setSelectedFieldKeys] = React.useState<Set<string>>(() => new Set());
  const [fieldSearch, setFieldSearch] = React.useState('');
  const [rowKey, setRowKey] = React.useState('');

  const metadataFields = React.useMemo(
    () => getMetadataSchemaFields(metadataSchema ?? undefined),
    [metadataSchema],
  );
  const selectedFieldKeyList = React.useMemo(
    () =>
      metadataFields.filter((field) => selectedFieldKeys.has(field.key)).map((field) => field.key),
    [metadataFields, selectedFieldKeys],
  );
  const visibleMetadataFields = React.useMemo(() => {
    const query = fieldSearch.trim().toLowerCase();
    if (!query) {
      return metadataFields;
    }
    return metadataFields.filter(
      (field) =>
        field.key.toLowerCase().includes(query) ||
        (field.label ?? '').toLowerCase().includes(query) ||
        (field.description ?? '').toLowerCase().includes(query),
    );
  }, [fieldSearch, metadataFields]);
  const preview = React.useMemo<TableQuickInsertPreview | null>(() => {
    if (!metadataSchema || selectedFieldKeyList.length === 0) {
      return null;
    }
    return createTableQuickInsertPreview(pageSchema, {
      metadataSchema,
      selectedFieldKeys: selectedFieldKeyList,
      rowKey,
    });
  }, [metadataSchema, pageSchema, rowKey, selectedFieldKeyList]);

  React.useEffect(() => {
    if (!executeCommand) {
      setTableOptions([]);
      setTableOptionsError(String(t('quickInsert.tableConfig.metadataUnavailable')));
      return undefined;
    }

    let cancelled = false;
    setTableOptionsLoading(true);
    setTableOptionsError(null);
    void Promise.resolve(executeCommand('locode.database.listMetadataTableOptions', undefined))
      .then((result) => {
        if (cancelled) return;
        setTableOptions(normalizeCommandEnumResult(result).options);
      })
      .catch(() => {
        if (cancelled) return;
        setTableOptions([]);
        setTableOptionsError(String(t('quickInsert.tableConfig.metadataLoadFailed')));
      })
      .finally(() => {
        if (!cancelled) {
          setTableOptionsLoading(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [executeCommand, t]);

  React.useEffect(() => {
    if (!selectedTableId) {
      setMetadataSchema(null);
      setMetadataSchemaError(null);
      setSelectedFieldKeys(new Set());
      setFieldSearch('');
      setRowKey('');
      return undefined;
    }
    if (!executeCommand) {
      setMetadataSchema(null);
      setMetadataSchemaError(String(t('quickInsert.tableConfig.metadataUnavailable')));
      setSelectedFieldKeys(new Set());
      setRowKey('');
      return undefined;
    }

    let cancelled = false;
    setMetadataSchemaLoading(true);
    setMetadataSchemaError(null);
    setMetadataSchema(null);
    setSelectedFieldKeys(new Set());
    setRowKey('');
    void Promise.resolve(
      executeCommand('locode.database.getMetadataTableSchema', { tableId: selectedTableId }),
    )
      .then((result) => {
        if (cancelled) return;
        if (!isContextValueSchema(result)) {
          setMetadataSchemaError(String(t('quickInsert.tableConfig.invalidMetadataSchema')));
          return;
        }
        const nextSchema = enrichMetadataSchema(
          result,
          selectedTableId,
          getOptionLabel(tableOptions, selectedTableId),
        );
        const fields = getMetadataSchemaFields(nextSchema);
        const nextSelected = new Set(getDefaultMetadataTableFieldKeys(fields));
        setMetadataSchema(nextSchema);
        setSelectedFieldKeys(nextSelected);
        setRowKey(getPreferredRowKey(fields));
      })
      .catch(() => {
        if (cancelled) return;
        setMetadataSchema(null);
        setSelectedFieldKeys(new Set());
        setRowKey('');
        setMetadataSchemaError(String(t('quickInsert.tableConfig.fieldLoadFailed')));
      })
      .finally(() => {
        if (!cancelled) {
          setMetadataSchemaLoading(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [executeCommand, selectedTableId, t, tableOptions]);

  React.useEffect(() => {
    if (selectedFieldKeyList.length === 0) {
      setRowKey('');
      return;
    }
    if (!rowKey || !selectedFieldKeys.has(rowKey)) {
      setRowKey(
        getPreferredRowKey(metadataFields.filter((field) => selectedFieldKeys.has(field.key))),
      );
    }
  }, [metadataFields, rowKey, selectedFieldKeyList.length, selectedFieldKeys]);

  const applyDisabled = !metadataSchema || selectedFieldKeyList.length === 0 || !preview;

  return (
    <div
      data-testid="table-quick-insert-config"
      className="flex h-full min-h-0 flex-col overflow-hidden rounded-xl border border-border-ide bg-bg-sidebar text-text-primary shadow-2xl"
    >
      <div className="flex shrink-0 items-center justify-between border-b border-border-ide px-5 py-4">
        <div className="flex min-w-0 items-center gap-3">
          <button
            type="button"
            data-testid="table-quick-insert-back"
            onClick={onBack}
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded border border-border-ide text-text-secondary hover:bg-text-primary/5 hover:text-text-primary"
            aria-label={String(t('quickInsert.tableConfig.back'))}
          >
            <ArrowLeft size={15} />
          </button>
          <div className="min-w-0">
            <div className="truncate text-[14px] font-semibold">
              {t('quickInsert.tableConfig.title')}
            </div>
            <div className="mt-0.5 truncate text-[11px] text-text-secondary">
              {t('quickInsert.tableConfig.subtitle')}
            </div>
          </div>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="rounded px-2 py-1 text-[12px] text-text-secondary hover:bg-text-primary/5 hover:text-text-primary"
        >
          {t('quickInsert.tableConfig.close')}
        </button>
      </div>

      <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-hidden px-5 py-4">
        <label className="flex shrink-0 flex-col gap-1.5">
          <span className="text-[11px] font-medium text-text-secondary">
            {t('quickInsert.tableConfig.metadata')}
          </span>
          <QuickInsertSelect
            value={selectedTableId}
            onChange={setSelectedTableId}
            testId="table-quick-insert-metadata"
            disabled={tableOptionsLoading}
            placeholder={String(
              tableOptionsLoading
                ? t('quickInsert.tableConfig.loadingMetadata')
                : t('quickInsert.tableConfig.metadataPlaceholder'),
            )}
            emptyOptionLabel={String(t('quickInsert.tableConfig.metadataPlaceholder'))}
            options={tableOptions.map((option) => ({
              value: String(option.value),
              label: option.groupLabel ? `${option.groupLabel} / ${option.label}` : option.label,
              ...(option.disabled ? { disabled: true } : {}),
            }))}
          />
        </label>

        {tableOptionsError ? (
          <div className="shrink-0 rounded border border-danger/30 bg-danger/5 px-3 py-2 text-[11px] text-danger">
            {tableOptionsError}
          </div>
        ) : null}
        {!tableOptionsLoading && !tableOptionsError && tableOptions.length === 0 ? (
          <div className="shrink-0 rounded border border-border-ide bg-bg-panel px-3 py-5 text-center text-[12px] text-text-secondary">
            {t('quickInsert.tableConfig.emptyMetadata')}
          </div>
        ) : null}
        {metadataSchemaError ? (
          <div className="shrink-0 rounded border border-danger/30 bg-danger/5 px-3 py-2 text-[11px] text-danger">
            {metadataSchemaError}
          </div>
        ) : null}

        <div className="flex min-h-0 flex-1 gap-3 overflow-hidden">
          <div className="flex min-h-0 flex-[1.1] flex-col rounded border border-border-ide bg-bg-panel">
            <div className="flex shrink-0 items-center justify-between border-b border-border-ide px-3 py-2">
              <div>
                <div className="text-[12px] font-semibold">
                  {t('quickInsert.tableConfig.fields')}
                </div>
                <div className="mt-0.5 text-[10px] text-text-secondary">
                  {t('quickInsert.tableConfig.selectedCount', {
                    selected: selectedFieldKeys.size,
                    total: metadataFields.length,
                  })}
                </div>
              </div>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  data-testid="table-quick-insert-select-all"
                  onClick={() =>
                    setSelectedFieldKeys(new Set(metadataFields.map((field) => field.key)))
                  }
                  disabled={metadataFields.length === 0}
                  className="rounded px-2 py-1 text-[11px] text-primary hover:bg-primary/10 disabled:text-text-muted disabled:hover:bg-transparent"
                >
                  {t('quickInsert.tableConfig.selectAll')}
                </button>
                <button
                  type="button"
                  data-testid="table-quick-insert-clear"
                  onClick={() => setSelectedFieldKeys(new Set())}
                  disabled={metadataFields.length === 0}
                  className="rounded px-2 py-1 text-[11px] text-text-secondary hover:bg-text-primary/5 disabled:text-text-muted disabled:hover:bg-transparent"
                >
                  {t('quickInsert.tableConfig.clear')}
                </button>
              </div>
            </div>
            <div className="relative shrink-0 border-b border-border-ide p-2">
              <Search
                size={13}
                className="absolute left-4 top-1/2 -translate-y-1/2 text-text-secondary"
              />
              <input
                data-testid="table-quick-insert-field-search"
                value={fieldSearch}
                onChange={(event) => setFieldSearch(event.target.value)}
                placeholder={String(t('quickInsert.tableConfig.searchFields'))}
                className="h-7 w-full rounded border border-border-ide bg-bg-sidebar pl-8 pr-2 text-[11px] outline-none focus:border-primary"
              />
            </div>
            <div className="scrollbar-hide min-h-0 flex-1 overflow-y-auto p-1.5">
              {metadataSchemaLoading ? (
                <div className="px-2 py-8 text-center text-[12px] text-text-secondary">
                  {t('quickInsert.tableConfig.loadingFields')}
                </div>
              ) : visibleMetadataFields.length > 0 ? (
                visibleMetadataFields.map((field) => (
                  <label
                    key={field.key}
                    className="flex cursor-pointer items-start gap-2 rounded px-2 py-2 hover:bg-text-primary/[0.04]"
                  >
                    <input
                      type="checkbox"
                      data-testid={`table-quick-insert-field-${field.key}`}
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
                      className="mt-[3px]"
                    />
                    <span className="min-w-0 flex-1">
                      <span className="flex min-w-0 items-center gap-1.5">
                        <span className="truncate font-mono text-[12px] text-primary">
                          {field.key}
                        </span>
                        <span className="shrink-0 rounded bg-text-primary/5 px-1.5 py-0.5 text-[10px] text-text-secondary">
                          {formatTypeLabel(field.schema)}
                        </span>
                        {field.required ? (
                          <span className="shrink-0 rounded border border-danger/30 px-1 py-0.5 text-[10px] text-danger">
                            {t('quickInsert.tableConfig.required')}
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
                <div className="px-2 py-8 text-center text-[12px] text-text-secondary">
                  {t('quickInsert.tableConfig.emptyFields')}
                </div>
              )}
            </div>
          </div>

          <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-hidden">
            <label className="flex shrink-0 flex-col gap-1.5">
              <span className="text-[11px] font-medium text-text-secondary">
                {t('quickInsert.tableConfig.rowKey')}
              </span>
              <QuickInsertSelect
                value={preview?.rowKey ?? rowKey}
                onChange={setRowKey}
                disabled={selectedFieldKeyList.length === 0}
                testId="table-quick-insert-row-key"
                placeholder={String(t('quickInsert.tableConfig.rowKey'))}
                options={metadataFields
                  .filter((field) => selectedFieldKeys.has(field.key))
                  .map((field) => ({
                    value: field.key,
                    label: field.key,
                  }))}
              />
            </label>
            <div className="min-h-0 flex-1 rounded border border-border-ide bg-bg-panel p-3">
              <div className="mb-3 flex items-center gap-2">
                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded bg-primary/10 text-primary">
                  <Table2 size={15} />
                </span>
                <div className="min-w-0">
                  <div className="text-[12px] font-semibold">
                    {t('quickInsert.tableConfig.preview')}
                  </div>
                  <div className="truncate text-[10px] text-text-secondary">
                    {preview?.tableLabel ?? t('quickInsert.tableConfig.previewEmpty')}
                  </div>
                </div>
              </div>
              {preview ? (
                <div className="flex flex-col gap-2 text-[11px]">
                  <PreviewRow
                    label={String(t('quickInsert.tableConfig.columns'))}
                    value={String(
                      t('quickInsert.tableConfig.columnsValue', {
                        count: preview.selectedFields.length,
                      }),
                    )}
                  />
                  <PreviewRow
                    label={String(t('quickInsert.tableConfig.rowKey'))}
                    value={preview.rowKey}
                  />
                  <PreviewRow
                    label={String(t('quickInsert.tableConfig.stateName'))}
                    value={preview.stateName}
                  />
                  <PreviewRow
                    label={String(t('quickInsert.tableConfig.queryMethod'))}
                    value={preview.queryMethodName}
                  />
                  <div className="mt-1 rounded border border-border-ide/70 bg-bg-sidebar/60 p-2 text-[10px] leading-5 text-text-secondary">
                    <div className="font-medium text-text-primary">
                      {t('quickInsert.tableConfig.dataShape')}
                    </div>
                    <div className="font-mono">loading: boolean</div>
                    <div className="font-mono">objList: Array&lt;Object&gt;</div>
                    <div className="font-mono">pageDesc: pageNo, pageSize, totalRows</div>
                    <div className="font-mono">selectedKeys: Array&lt;string&gt;</div>
                  </div>
                  <div className="rounded border border-primary/20 bg-primary/5 px-2 py-1.5 text-[10px] leading-4 text-text-secondary">
                    {t('quickInsert.tableConfig.gatewayHint')}
                  </div>
                </div>
              ) : (
                <div className="flex h-[160px] items-center justify-center rounded border border-dashed border-border-ide text-[12px] text-text-secondary">
                  {t('quickInsert.tableConfig.previewEmpty')}
                </div>
              )}
            </div>
          </div>
        </div>
      </div>

      <div className="flex shrink-0 items-center justify-end gap-2 border-t border-border-ide px-5 py-3">
        <button
          type="button"
          onClick={onBack}
          className="h-9 min-w-[96px] rounded border border-border-ide bg-bg-panel px-4 text-[13px] text-text-primary hover:bg-text-primary/5"
        >
          {t('quickInsert.tableConfig.cancel')}
        </button>
        <button
          type="button"
          data-testid="table-quick-insert-apply"
          onClick={() => {
            if (!metadataSchema || !preview || selectedFieldKeyList.length === 0) {
              return;
            }
            onApplyPreset({
              componentType: 'Table',
              table: {
                metadataSchema,
                selectedFieldKeys: selectedFieldKeyList,
                rowKey: preview.rowKey,
              },
            });
          }}
          disabled={applyDisabled}
          className="h-9 min-w-[112px] rounded bg-primary px-4 text-[13px] font-medium text-white hover:bg-primary/90 disabled:bg-primary/45 disabled:text-white/70"
        >
          {t('quickInsert.tableConfig.apply')}
        </button>
      </div>
    </div>
  );
}

function FormQuickInsertConfig({
  pageSchema,
  pluginContext,
  onBack,
  onClose,
  onApplyPreset,
}: {
  pageSchema: PageSchema;
  pluginContext?: unknown;
  onBack: () => void;
  onClose: () => void;
  onApplyPreset: (request: ComponentQuickInsertPresetRequest) => void;
}) {
  const { t } = useTranslation('editorUi');
  const executeCommand = React.useMemo(() => getHostCommandExecute(pluginContext), [pluginContext]);
  const [tableOptions, setTableOptions] = React.useState<ContractCommandEnumOption[]>([]);
  const [tableOptionsLoading, setTableOptionsLoading] = React.useState(false);
  const [tableOptionsError, setTableOptionsError] = React.useState<string | null>(null);
  const [selectedTableId, setSelectedTableId] = React.useState('');
  const [metadataSchema, setMetadataSchema] = React.useState<ContextValueSchema | null>(null);
  const [metadataSchemaLoading, setMetadataSchemaLoading] = React.useState(false);
  const [metadataSchemaError, setMetadataSchemaError] = React.useState<string | null>(null);
  const [selectedFieldKeys, setSelectedFieldKeys] = React.useState<Set<string>>(() => new Set());
  const [fieldSearch, setFieldSearch] = React.useState('');

  const metadataFields = React.useMemo(
    () => getMetadataSchemaFields(metadataSchema ?? undefined),
    [metadataSchema],
  );
  const selectedFieldKeyList = React.useMemo(
    () =>
      metadataFields.filter((field) => selectedFieldKeys.has(field.key)).map((field) => field.key),
    [metadataFields, selectedFieldKeys],
  );
  const visibleMetadataFields = React.useMemo(() => {
    const query = fieldSearch.trim().toLowerCase();
    if (!query) {
      return metadataFields;
    }
    return metadataFields.filter(
      (field) =>
        field.key.toLowerCase().includes(query) ||
        (field.label ?? '').toLowerCase().includes(query) ||
        (field.description ?? '').toLowerCase().includes(query),
    );
  }, [fieldSearch, metadataFields]);
  const preview = React.useMemo<FormQuickInsertPreview | null>(() => {
    if (!metadataSchema || selectedFieldKeyList.length === 0) {
      return null;
    }
    return createFormQuickInsertPreview(pageSchema, {
      metadataSchema,
      selectedFieldKeys: selectedFieldKeyList,
    });
  }, [metadataSchema, pageSchema, selectedFieldKeyList]);

  React.useEffect(() => {
    if (!executeCommand) {
      setTableOptions([]);
      setTableOptionsError(String(t('quickInsert.formConfig.metadataUnavailable')));
      return undefined;
    }

    let cancelled = false;
    setTableOptionsLoading(true);
    setTableOptionsError(null);
    void Promise.resolve(executeCommand('locode.database.listMetadataTableOptions', undefined))
      .then((result) => {
        if (cancelled) return;
        setTableOptions(normalizeCommandEnumResult(result).options);
      })
      .catch(() => {
        if (cancelled) return;
        setTableOptions([]);
        setTableOptionsError(String(t('quickInsert.formConfig.metadataLoadFailed')));
      })
      .finally(() => {
        if (!cancelled) {
          setTableOptionsLoading(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [executeCommand, t]);

  React.useEffect(() => {
    if (!selectedTableId) {
      setMetadataSchema(null);
      setMetadataSchemaError(null);
      setSelectedFieldKeys(new Set());
      setFieldSearch('');
      return undefined;
    }
    if (!executeCommand) {
      setMetadataSchema(null);
      setMetadataSchemaError(String(t('quickInsert.formConfig.metadataUnavailable')));
      setSelectedFieldKeys(new Set());
      return undefined;
    }

    let cancelled = false;
    setMetadataSchemaLoading(true);
    setMetadataSchemaError(null);
    setMetadataSchema(null);
    setSelectedFieldKeys(new Set());
    void Promise.resolve(
      executeCommand('locode.database.getMetadataTableSchema', { tableId: selectedTableId }),
    )
      .then((result) => {
        if (cancelled) return;
        if (!isContextValueSchema(result)) {
          setMetadataSchemaError(String(t('quickInsert.formConfig.invalidMetadataSchema')));
          return;
        }
        const nextSchema = enrichMetadataSchema(
          result,
          selectedTableId,
          getOptionLabel(tableOptions, selectedTableId),
        );
        const fields = getMetadataSchemaFields(nextSchema);
        setMetadataSchema(nextSchema);
        setSelectedFieldKeys(new Set(getDefaultMetadataFormFieldKeys(fields)));
      })
      .catch(() => {
        if (cancelled) return;
        setMetadataSchema(null);
        setSelectedFieldKeys(new Set());
        setMetadataSchemaError(String(t('quickInsert.formConfig.fieldLoadFailed')));
      })
      .finally(() => {
        if (!cancelled) {
          setMetadataSchemaLoading(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [executeCommand, selectedTableId, t, tableOptions]);

  const applyDisabled = !metadataSchema || selectedFieldKeyList.length === 0 || !preview;

  return (
    <div
      data-testid="form-quick-insert-config"
      className="flex h-full min-h-0 flex-col overflow-hidden rounded-xl border border-border-ide bg-bg-sidebar text-text-primary shadow-2xl"
    >
      <div className="flex shrink-0 items-center justify-between border-b border-border-ide px-5 py-4">
        <div className="flex min-w-0 items-center gap-3">
          <button
            type="button"
            data-testid="form-quick-insert-back"
            onClick={onBack}
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded border border-border-ide text-text-secondary hover:bg-text-primary/5 hover:text-text-primary"
            aria-label={String(t('quickInsert.formConfig.back'))}
          >
            <ArrowLeft size={15} />
          </button>
          <div className="min-w-0">
            <div className="truncate text-[14px] font-semibold">
              {t('quickInsert.formConfig.title')}
            </div>
            <div className="mt-0.5 truncate text-[11px] text-text-secondary">
              {t('quickInsert.formConfig.subtitle')}
            </div>
          </div>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="rounded px-2 py-1 text-[12px] text-text-secondary hover:bg-text-primary/5 hover:text-text-primary"
        >
          {t('quickInsert.formConfig.close')}
        </button>
      </div>

      <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-hidden px-5 py-4">
        <label className="flex shrink-0 flex-col gap-1.5">
          <span className="text-[11px] font-medium text-text-secondary">
            {t('quickInsert.formConfig.metadata')}
          </span>
          <QuickInsertSelect
            value={selectedTableId}
            onChange={setSelectedTableId}
            testId="form-quick-insert-metadata"
            disabled={tableOptionsLoading}
            placeholder={String(
              tableOptionsLoading
                ? t('quickInsert.formConfig.loadingMetadata')
                : t('quickInsert.formConfig.metadataPlaceholder'),
            )}
            emptyOptionLabel={String(t('quickInsert.formConfig.metadataPlaceholder'))}
            options={tableOptions.map((option) => ({
              value: String(option.value),
              label: option.groupLabel ? `${option.groupLabel} / ${option.label}` : option.label,
              ...(option.disabled ? { disabled: true } : {}),
            }))}
          />
        </label>

        {tableOptionsError ? (
          <div className="shrink-0 rounded border border-danger/30 bg-danger/5 px-3 py-2 text-[11px] text-danger">
            {tableOptionsError}
          </div>
        ) : null}
        {!tableOptionsLoading && !tableOptionsError && tableOptions.length === 0 ? (
          <div className="shrink-0 rounded border border-border-ide bg-bg-panel px-3 py-5 text-center text-[12px] text-text-secondary">
            {t('quickInsert.formConfig.emptyMetadata')}
          </div>
        ) : null}
        {metadataSchemaError ? (
          <div className="shrink-0 rounded border border-danger/30 bg-danger/5 px-3 py-2 text-[11px] text-danger">
            {metadataSchemaError}
          </div>
        ) : null}

        <div className="flex min-h-0 flex-1 gap-3 overflow-hidden">
          <div className="flex min-h-0 flex-[1.1] flex-col rounded border border-border-ide bg-bg-panel">
            <div className="flex shrink-0 items-center justify-between border-b border-border-ide px-3 py-2">
              <div>
                <div className="text-[12px] font-semibold">
                  {t('quickInsert.formConfig.fields')}
                </div>
                <div className="mt-0.5 text-[10px] text-text-secondary">
                  {t('quickInsert.formConfig.selectedCount', {
                    selected: selectedFieldKeys.size,
                    total: metadataFields.length,
                  })}
                </div>
              </div>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  data-testid="form-quick-insert-select-all"
                  onClick={() =>
                    setSelectedFieldKeys(new Set(metadataFields.map((field) => field.key)))
                  }
                  disabled={metadataFields.length === 0}
                  className="rounded px-2 py-1 text-[11px] text-primary hover:bg-primary/10 disabled:text-text-muted disabled:hover:bg-transparent"
                >
                  {t('quickInsert.formConfig.selectAll')}
                </button>
                <button
                  type="button"
                  data-testid="form-quick-insert-clear"
                  onClick={() => setSelectedFieldKeys(new Set())}
                  disabled={metadataFields.length === 0}
                  className="rounded px-2 py-1 text-[11px] text-text-secondary hover:bg-text-primary/5 disabled:text-text-muted disabled:hover:bg-transparent"
                >
                  {t('quickInsert.formConfig.clear')}
                </button>
              </div>
            </div>
            <div className="relative shrink-0 border-b border-border-ide p-2">
              <Search
                size={13}
                className="absolute left-4 top-1/2 -translate-y-1/2 text-text-secondary"
              />
              <input
                data-testid="form-quick-insert-field-search"
                value={fieldSearch}
                onChange={(event) => setFieldSearch(event.target.value)}
                placeholder={String(t('quickInsert.formConfig.searchFields'))}
                className="h-7 w-full rounded border border-border-ide bg-bg-sidebar pl-8 pr-2 text-[11px] outline-none focus:border-primary"
              />
            </div>
            <div className="scrollbar-hide min-h-0 flex-1 overflow-y-auto p-1.5">
              {metadataSchemaLoading ? (
                <div className="px-2 py-8 text-center text-[12px] text-text-secondary">
                  {t('quickInsert.formConfig.loadingFields')}
                </div>
              ) : visibleMetadataFields.length > 0 ? (
                visibleMetadataFields.map((field) => (
                  <label
                    key={field.key}
                    className="flex cursor-pointer items-start gap-2 rounded px-2 py-2 hover:bg-text-primary/[0.04]"
                  >
                    <input
                      type="checkbox"
                      data-testid={`form-quick-insert-field-${field.key}`}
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
                      className="mt-[3px]"
                    />
                    <span className="min-w-0 flex-1">
                      <span className="flex min-w-0 items-center gap-1.5">
                        <span className="truncate font-mono text-[12px] text-primary">
                          {field.key}
                        </span>
                        <span className="shrink-0 rounded bg-text-primary/5 px-1.5 py-0.5 text-[10px] text-text-secondary">
                          {formatTypeLabel(field.schema)}
                        </span>
                        {field.required ? (
                          <span className="shrink-0 rounded border border-danger/30 px-1 py-0.5 text-[10px] text-danger">
                            {t('quickInsert.formConfig.required')}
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
                <div className="px-2 py-8 text-center text-[12px] text-text-secondary">
                  {t('quickInsert.formConfig.emptyFields')}
                </div>
              )}
            </div>
          </div>

          <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-hidden">
            <div className="min-h-0 flex-1 rounded border border-border-ide bg-bg-panel p-3">
              <div className="mb-3 flex items-center gap-2">
                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded bg-primary/10 text-primary">
                  <ClipboardList size={15} />
                </span>
                <div className="min-w-0">
                  <div className="text-[12px] font-semibold">
                    {t('quickInsert.formConfig.preview')}
                  </div>
                  <div className="truncate text-[10px] text-text-secondary">
                    {preview?.formLabel ?? t('quickInsert.formConfig.previewEmpty')}
                  </div>
                </div>
              </div>
              {preview ? (
                <div className="flex flex-col gap-2 text-[11px]">
                  <PreviewRow
                    label={String(t('quickInsert.formConfig.items'))}
                    value={String(
                      t('quickInsert.formConfig.itemsValue', {
                        count: preview.selectedFields.length,
                      }),
                    )}
                  />
                  <PreviewRow
                    label={String(t('quickInsert.formConfig.formName'))}
                    value={preview.formBaseName}
                  />
                  <PreviewRow
                    label={String(t('quickInsert.formConfig.dataState'))}
                    value={preview.formDataStateName}
                  />
                  <PreviewRow
                    label={String(t('quickInsert.formConfig.loadMethod'))}
                    value={preview.loadMethodName}
                  />
                  <PreviewRow
                    label={String(t('quickInsert.formConfig.submitMethod'))}
                    value={preview.submitMethodName}
                  />
                  <div className="mt-1 rounded border border-border-ide/70 bg-bg-sidebar/60 p-2 text-[10px] leading-5 text-text-secondary">
                    <div className="font-medium text-text-primary">
                      {t('quickInsert.formConfig.dataShape')}
                    </div>
                    {preview.selectedFields.slice(0, 6).map((field) => (
                      <div key={field.key} className="truncate font-mono">
                        {field.key}: {formatTypeLabel(field.schema)}
                      </div>
                    ))}
                  </div>
                  <div className="rounded border border-primary/20 bg-primary/5 px-2 py-1.5 text-[10px] leading-4 text-text-secondary">
                    {t('quickInsert.formConfig.gatewayHint')}
                  </div>
                </div>
              ) : (
                <div className="flex h-[160px] items-center justify-center rounded border border-dashed border-border-ide text-[12px] text-text-secondary">
                  {t('quickInsert.formConfig.previewEmpty')}
                </div>
              )}
            </div>
          </div>
        </div>
      </div>

      <div className="flex shrink-0 items-center justify-end gap-2 border-t border-border-ide px-5 py-3">
        <button
          type="button"
          onClick={onBack}
          className="h-9 min-w-[96px] rounded border border-border-ide bg-bg-panel px-4 text-[13px] text-text-primary hover:bg-text-primary/5"
        >
          {t('quickInsert.formConfig.cancel')}
        </button>
        <button
          type="button"
          data-testid="form-quick-insert-apply"
          onClick={() => {
            if (!metadataSchema || !preview || selectedFieldKeyList.length === 0) {
              return;
            }
            onApplyPreset({
              componentType: 'Form',
              form: {
                metadataSchema,
                selectedFieldKeys: selectedFieldKeyList,
              },
            });
          }}
          disabled={applyDisabled}
          className="h-9 min-w-[112px] rounded bg-primary px-4 text-[13px] font-medium text-white hover:bg-primary/90 disabled:bg-primary/45 disabled:text-white/70"
        >
          {t('quickInsert.formConfig.apply')}
        </button>
      </div>
    </div>
  );
}

function ModelQuickInsertConfig({
  pageSchema,
  pluginContext,
  onBack,
  onClose,
  onApplyPreset,
}: {
  pageSchema: PageSchema;
  pluginContext?: unknown;
  onBack: () => void;
  onClose: () => void;
  onApplyPreset: (request: ComponentQuickInsertPresetRequest) => void;
}) {
  const { t } = useTranslation('editorUi');
  const filesystem = React.useMemo(() => getPluginFilesystem(pluginContext), [pluginContext]);
  const [pageOptions, setPageOptions] = React.useState<ContractCommandEnumOption[]>([]);
  const [pageOptionsError, setPageOptionsError] = React.useState<string | null>(null);
  const [selectedFileId, setSelectedFileId] = React.useState('');
  const [targetPageSchema, setTargetPageSchema] = React.useState<PageSchema | null>(null);
  const [targetPageLoading, setTargetPageLoading] = React.useState(false);
  const [targetPageError, setTargetPageError] = React.useState<string | null>(null);

  React.useEffect(() => {
    if (!filesystem?.queryFileOptions || !filesystem.readFile) {
      setPageOptions([]);
      setPageOptionsError(String(t('quickInsert.modelConfig.filesystemUnavailable')));
      return;
    }
    setPageOptions(normalizePageFileOptions(pluginContext, pageSchema));
    setPageOptionsError(null);
  }, [filesystem, pageSchema, pluginContext, t]);

  React.useEffect(() => {
    if (!selectedFileId) {
      setTargetPageSchema(null);
      setTargetPageError(null);
      return undefined;
    }
    if (!filesystem?.readFile) {
      setTargetPageSchema(null);
      setTargetPageError(String(t('quickInsert.modelConfig.filesystemUnavailable')));
      return undefined;
    }

    let cancelled = false;
    setTargetPageLoading(true);
    setTargetPageError(null);
    setTargetPageSchema(null);
    void Promise.resolve(filesystem.readFile(selectedFileId))
      .then((content) => {
        if (cancelled) return;
        if (!isPageSchema(content)) {
          setTargetPageError(String(t('quickInsert.modelConfig.invalidPageSchema')));
          return;
        }
        setTargetPageSchema(content);
      })
      .catch(() => {
        if (cancelled) return;
        setTargetPageError(String(t('quickInsert.modelConfig.pageLoadFailed')));
      })
      .finally(() => {
        if (!cancelled) {
          setTargetPageLoading(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [filesystem, selectedFileId, t]);

  const selectedPageLabel = selectedFileId
    ? getOptionLabel(pageOptions, selectedFileId)
    : undefined;
  const preview = React.useMemo<ModelQuickInsertPreview | null>(() => {
    if (!selectedFileId || !targetPageSchema) {
      return null;
    }
    return createModelQuickInsertPreview(pageSchema, {
      fileId: selectedFileId,
      pageLabel: selectedPageLabel,
      targetPageSchema,
    });
  }, [pageSchema, selectedFileId, selectedPageLabel, targetPageSchema]);
  const applyDisabled = !preview || targetPageLoading;

  return (
    <div
      data-testid="model-quick-insert-config"
      className="flex h-full min-h-0 flex-col overflow-hidden rounded-xl border border-border-ide bg-bg-sidebar text-text-primary shadow-2xl"
    >
      <div className="flex shrink-0 items-center justify-between border-b border-border-ide px-5 py-4">
        <div className="flex min-w-0 items-center gap-3">
          <button
            type="button"
            data-testid="model-quick-insert-back"
            onClick={onBack}
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded border border-border-ide text-text-secondary hover:bg-text-primary/5 hover:text-text-primary"
            aria-label={String(t('quickInsert.modelConfig.back'))}
          >
            <ArrowLeft size={15} />
          </button>
          <div className="min-w-0">
            <div className="truncate text-[14px] font-semibold">
              {t('quickInsert.modelConfig.title')}
            </div>
            <div className="mt-0.5 truncate text-[11px] text-text-secondary">
              {t('quickInsert.modelConfig.subtitle')}
            </div>
          </div>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="rounded px-2 py-1 text-[12px] text-text-secondary hover:bg-text-primary/5 hover:text-text-primary"
        >
          {t('quickInsert.modelConfig.close')}
        </button>
      </div>

      <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-hidden px-5 py-4">
        <label className="flex shrink-0 flex-col gap-1.5">
          <span className="text-[11px] font-medium text-text-secondary">
            {t('quickInsert.modelConfig.page')}
          </span>
          <QuickInsertSelect
            value={selectedFileId}
            onChange={setSelectedFileId}
            testId="model-quick-insert-page"
            placeholder={String(t('quickInsert.modelConfig.pagePlaceholder'))}
            emptyOptionLabel={String(t('quickInsert.modelConfig.pagePlaceholder'))}
            options={pageOptions.map((option) => ({
              value: String(option.value),
              label: option.groupLabel ? `${option.groupLabel} / ${option.label}` : option.label,
              ...(option.disabled ? { disabled: true } : {}),
            }))}
          />
        </label>

        {pageOptionsError ? (
          <div className="shrink-0 rounded border border-danger/30 bg-danger/5 px-3 py-2 text-[11px] text-danger">
            {pageOptionsError}
          </div>
        ) : null}
        {!pageOptionsError && pageOptions.length === 0 ? (
          <div className="shrink-0 rounded border border-border-ide bg-bg-panel px-3 py-5 text-center text-[12px] text-text-secondary">
            {t('quickInsert.modelConfig.emptyPages')}
          </div>
        ) : null}
        {targetPageError ? (
          <div className="shrink-0 rounded border border-danger/30 bg-danger/5 px-3 py-2 text-[11px] text-danger">
            {targetPageError}
          </div>
        ) : null}

        <div className="min-h-0 flex-1 rounded border border-border-ide bg-bg-panel p-3">
          <div className="mb-3 flex items-center gap-2">
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded bg-primary/10 text-primary">
              <LayoutTemplate size={15} />
            </span>
            <div className="min-w-0">
              <div className="text-[12px] font-semibold">
                {t('quickInsert.modelConfig.preview')}
              </div>
              <div className="truncate text-[10px] text-text-secondary">
                {preview?.pageLabel ??
                  (targetPageLoading
                    ? t('quickInsert.modelConfig.loadingPage')
                    : t('quickInsert.modelConfig.previewEmpty'))}
              </div>
            </div>
          </div>
          {preview ? (
            <div className="flex flex-col gap-2 text-[11px]">
              <PreviewRow
                label={String(t('quickInsert.modelConfig.fileId'))}
                value={preview.fileId}
              />
              <PreviewRow
                label={String(t('quickInsert.modelConfig.params'))}
                value={String(
                  t('quickInsert.modelConfig.paramsValue', {
                    count: preview.params.length,
                  }),
                )}
              />
              <div className="mt-1 rounded border border-border-ide/70 bg-bg-sidebar/60 p-2 text-[10px] leading-5 text-text-secondary">
                <div className="font-medium text-text-primary">
                  {t('quickInsert.modelConfig.paramBindings')}
                </div>
                {preview.params.length > 0 ? (
                  preview.params.map((param) => (
                    <div key={param.key} className="flex min-w-0 items-center gap-2">
                      <span className="min-w-[80px] truncate font-mono text-primary">
                        {param.key}
                      </span>
                      <span className="min-w-0 truncate font-mono">{String(param.value)}</span>
                    </div>
                  ))
                ) : (
                  <div>{t('quickInsert.modelConfig.emptyParams')}</div>
                )}
              </div>
              <div className="rounded border border-primary/20 bg-primary/5 px-2 py-1.5 text-[10px] leading-4 text-text-secondary">
                {t('quickInsert.modelConfig.hint')}
              </div>
            </div>
          ) : (
            <div className="flex h-[220px] items-center justify-center rounded border border-dashed border-border-ide text-[12px] text-text-secondary">
              {targetPageLoading
                ? t('quickInsert.modelConfig.loadingPage')
                : t('quickInsert.modelConfig.previewEmpty')}
            </div>
          )}
        </div>
      </div>

      <div className="flex shrink-0 items-center justify-end gap-2 border-t border-border-ide px-5 py-3">
        <button
          type="button"
          onClick={onBack}
          className="h-9 min-w-[96px] rounded border border-border-ide bg-bg-panel px-4 text-[13px] text-text-primary hover:bg-text-primary/5"
        >
          {t('quickInsert.modelConfig.cancel')}
        </button>
        <button
          type="button"
          data-testid="model-quick-insert-apply"
          onClick={() => {
            if (!preview || !targetPageSchema) {
              return;
            }
            onApplyPreset({
              componentType: 'Model',
              model: {
                fileId: selectedFileId,
                pageLabel: selectedPageLabel,
                targetPageSchema,
              },
            });
          }}
          disabled={applyDisabled}
          className="h-9 min-w-[112px] rounded bg-primary px-4 text-[13px] font-medium text-white hover:bg-primary/90 disabled:bg-primary/45 disabled:text-white/70"
        >
          {t('quickInsert.modelConfig.apply')}
        </button>
      </div>
    </div>
  );
}

function PreviewRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-center justify-between gap-3 rounded bg-bg-sidebar/60 px-2 py-1.5">
      <span className="shrink-0 text-text-secondary">{label}</span>
      <span className="min-w-0 truncate font-mono text-primary">{value}</span>
    </div>
  );
}

function flattenPaletteItems(groups: PaletteGroup[]): PaletteItem[] {
  const itemMap = new Map<string, PaletteItem>();
  const visitItem = (item: PaletteItem) => {
    if (!itemMap.has(item.type)) {
      itemMap.set(item.type, item);
    }
    item.children?.forEach(visitItem);
  };
  groups.forEach((group) => group.items.forEach(visitItem));
  return Array.from(itemMap.values());
}

function getFrequentItems(items: PaletteItem[], stats: ComponentUsageStats): PaletteItem[] {
  const itemByType = new Map(items.map((item) => [item.type, item]));
  return Object.entries(stats)
    .map(([componentType, usage]) => {
      const item = itemByType.get(componentType);
      return item ? { item, usage } : undefined;
    })
    .filter((entry): entry is { item: PaletteItem; usage: { count: number; lastUsedAt: number } } =>
      Boolean(entry),
    )
    .sort((left, right) => {
      if (right.usage.count !== left.usage.count) {
        return right.usage.count - left.usage.count;
      }
      return right.usage.lastUsedAt - left.usage.lastUsedAt;
    })
    .slice(0, FREQUENT_COMPONENT_LIMIT)
    .map(({ item }) => item);
}

function getAltDigitIndex(event: KeyboardEvent): number | undefined {
  if (/^[1-9]$/.test(event.key)) {
    return Number(event.key) - 1;
  }
  if (event.key === '0') {
    return 9;
  }
  const digitMatch = /^Digit([0-9])$/.exec(event.code);
  const numpadMatch = /^Numpad([0-9])$/.exec(event.code);
  const digit = digitMatch?.[1] ?? numpadMatch?.[1];
  if (!digit) {
    return undefined;
  }
  return digit === '0' ? 9 : Number(digit) - 1;
}

function isAltKeyEvent(event: KeyboardEvent): boolean {
  return event.key === 'Alt' || event.code === 'AltLeft' || event.code === 'AltRight';
}

function useComponentUsageStats(): ComponentUsageStats {
  const [stats, setStats] = React.useState<ComponentUsageStats>(() => readComponentUsageStats());

  React.useEffect(() => {
    const syncStats = () => setStats(readComponentUsageStats());
    window.addEventListener(COMPONENT_USAGE_CHANGED_EVENT, syncStats);
    window.addEventListener('storage', syncStats);
    return () => {
      window.removeEventListener(COMPONENT_USAGE_CHANGED_EVENT, syncStats);
      window.removeEventListener('storage', syncStats);
    };
  }, []);

  return stats;
}

export function ComponentQuickInsertPanel({
  contracts = [],
  pageSchema,
  pluginContext,
  onInsert,
  onInsertPreset,
  onClose,
}: ComponentQuickInsertPanelProps) {
  const { t } = useTranslation('editorUi');
  const [mode, setMode] = React.useState<PanelMode>('search');
  const [searchTerm, setSearchTerm] = React.useState('');
  const [altPressed, setAltPressed] = React.useState(false);
  const usageStats = useComponentUsageStats();
  const assetGroups = React.useMemo(
    () =>
      buildPagePaletteAssets(
        contracts,
        t as unknown as (key: string, ...args: unknown[]) => string,
      ),
    [contracts, t],
  );
  const quickInsertGroups = React.useMemo(
    () => buildPaletteGroupsFromAssetGroups(assetGroups, 'quick-insert'),
    [assetGroups],
  );
  const allPaletteItems = React.useMemo(
    () => flattenPaletteItems(quickInsertGroups),
    [quickInsertGroups],
  );
  const frequentItems = React.useMemo(
    () => getFrequentItems(allPaletteItems, usageStats),
    [allPaletteItems, usageStats],
  );
  const paletteGroups = React.useMemo<PaletteGroup[]>(() => {
    if (frequentItems.length === 0) {
      return quickInsertGroups;
    }
    return [
      {
        id: FREQUENT_GROUP_ID,
        name: String(t('quickInsert.frequent')),
        items: frequentItems,
      },
      ...quickInsertGroups,
    ];
  }, [frequentItems, quickInsertGroups, t]);
  const canUsePreset = Boolean(pageSchema && onInsertPreset);
  const hasSmartAction = React.useCallback(
    (componentType: string) =>
      (canUsePreset && Boolean(getComponentQuickInsertPresetPanelMode(componentType))) ||
      hasComponentQuickInsertPostAction(componentType),
    [canUsePreset],
  );
  const handleInsertPayload = React.useCallback(
    (payload: { type: string }) => {
      const presetMode = getComponentQuickInsertPresetPanelMode(payload.type);
      if (presetMode && pageSchema && onInsertPreset) {
        setMode(presetMode);
        return;
      }
      onInsert?.(payload.type);
      onClose();
    },
    [onClose, onInsert, onInsertPreset, pageSchema],
  );

  React.useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') {
        return;
      }
      event.preventDefault();
      onClose();
    };
    document.addEventListener('keydown', handleKeyDown, true);
    return () => {
      document.removeEventListener('keydown', handleKeyDown, true);
    };
  }, [onClose]);

  React.useEffect(() => {
    const isAltActive = (
      event: KeyboardEvent | MouseEvent | PointerEvent,
      includeAltKeyName = false,
    ) =>
      (typeof event.getModifierState === 'function' && event.getModifierState('Alt')) ||
      event.altKey ||
      (includeAltKeyName && 'key' in event && event.key === 'Alt');
    const syncAltPressed = (
      event: KeyboardEvent | MouseEvent | PointerEvent,
      includeAltKeyName = false,
    ) => {
      setAltPressed(isAltActive(event, includeAltKeyName));
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      syncAltPressed(event, true);
      if (mode !== 'search' || !isAltActive(event, true)) {
        return;
      }
      const index = getAltDigitIndex(event);
      if (index === undefined) {
        return;
      }
      const item = frequentItems[index];
      if (!item) {
        return;
      }
      event.preventDefault();
      event.stopPropagation();
      if (event.repeat) {
        return;
      }
      handleInsertPayload(item.dragPayload);
    };
    const handleKeyUp = (event: KeyboardEvent) => {
      if (isAltKeyEvent(event)) {
        setAltPressed(false);
        return;
      }
      syncAltPressed(event);
    };
    const handleBlur = () => setAltPressed(false);
    const handleVisibilityChange = () => {
      if (document.visibilityState !== 'visible') {
        setAltPressed(false);
      }
    };
    document.addEventListener('keydown', handleKeyDown, true);
    document.addEventListener('keyup', handleKeyUp, true);
    document.addEventListener('pointermove', syncAltPressed, true);
    document.addEventListener('mousemove', syncAltPressed, true);
    window.addEventListener('keyup', handleKeyUp, true);
    window.addEventListener('blur', handleBlur);
    document.addEventListener('visibilitychange', handleVisibilityChange);
    return () => {
      document.removeEventListener('keydown', handleKeyDown, true);
      document.removeEventListener('keyup', handleKeyUp, true);
      document.removeEventListener('pointermove', syncAltPressed, true);
      document.removeEventListener('mousemove', syncAltPressed, true);
      window.removeEventListener('keyup', handleKeyUp, true);
      window.removeEventListener('blur', handleBlur);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, [frequentItems, handleInsertPayload, mode]);

  return (
    <div
      data-testid="component-quick-insert-panel"
      className="h-[560px] max-h-[calc(100vh-140px)] w-[520px] max-w-[calc(100vw-48px)]"
    >
      {mode === 'table-config' && pageSchema ? (
        <TableQuickInsertConfig
          pageSchema={pageSchema}
          pluginContext={pluginContext}
          onBack={() => setMode('search')}
          onClose={onClose}
          onApplyPreset={(request) => {
            onInsertPreset?.(request);
            onClose();
          }}
        />
      ) : mode === 'form-config' && pageSchema ? (
        <FormQuickInsertConfig
          pageSchema={pageSchema}
          pluginContext={pluginContext}
          onBack={() => setMode('search')}
          onClose={onClose}
          onApplyPreset={(request) => {
            onInsertPreset?.(request);
            onClose();
          }}
        />
      ) : mode === 'model-config' && pageSchema ? (
        <ModelQuickInsertConfig
          pageSchema={pageSchema}
          pluginContext={pluginContext}
          onBack={() => setMode('search')}
          onClose={onClose}
          onApplyPreset={(request) => {
            onInsertPreset?.(request);
            onClose();
          }}
        />
      ) : (
        <div className="relative h-full">
          <PalettePanel
            groups={paletteGroups}
            layout="grid"
            insertKind="quick-insert"
            variant="overlay"
            dragEnabled={false}
            autoFocusSearch
            searchTerm={searchTerm}
            searchInputTestId="component-quick-insert-search"
            onSearchTermChange={setSearchTerm}
            getItemBadge={(item) =>
              hasSmartAction(item.type) ? (
                <BrainCircuit
                  size={10}
                  strokeWidth={2}
                  aria-label={String(t('quickInsert.smartPreset'))}
                />
              ) : null
            }
            getItemShortcutLabel={(_item, group, index) =>
              altPressed && group.id === FREQUENT_GROUP_ID && index < FREQUENT_COMPONENT_LIMIT
                ? index === 9
                  ? '0'
                  : String(index + 1)
                : undefined
            }
            onInsert={handleInsertPayload}
          />
        </div>
      )}
    </div>
  );
}
