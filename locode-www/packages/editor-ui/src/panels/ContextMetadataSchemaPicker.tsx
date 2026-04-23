import React, { useEffect, useMemo, useState } from 'react';
import { Search } from 'lucide-react';
import type {
  ContextValueSchema,
  ContextValueSchemaKind,
  ContextTypeRefKind,
  ContractCommandEnumOption,
  ContractCommandEnumResult,
} from '@shenbi/schema';
import { cloneContextValueSchema } from '@shenbi/schema';
import {
  createMetadataObjectContextSchema,
  getMetadataSchemaFields,
} from './page-context-schema-presets';

export const METADATA_OBJECT_TYPE_VALUE = 'metadata-object';

export type ContextSchemaTypeValue = ContextValueSchemaKind | typeof METADATA_OBJECT_TYPE_VALUE;

export type HostCommandExecute = (commandId: string, payload?: unknown) => Promise<unknown>;

export const BASIC_CONTEXT_SCHEMA_TYPE_OPTIONS: Array<{
  value: ContextValueSchemaKind;
  label: string;
}> = [
  { value: 'string', label: 'String' },
  { value: 'number', label: 'Number' },
  { value: 'boolean', label: 'Boolean' },
  { value: 'object', label: 'Object (JSON)' },
  { value: 'array', label: 'Array (JSON)' },
  { value: 'any', label: 'Any' },
];

export const CONTEXT_SCHEMA_TYPE_OPTIONS: Array<{
  value: ContextSchemaTypeValue;
  label: string;
}> = [
  ...BASIC_CONTEXT_SCHEMA_TYPE_OPTIONS,
  { value: METADATA_OBJECT_TYPE_VALUE, label: '全局类型' },
];

export function getHostCommandExecute(pluginContext: unknown): HostCommandExecute | undefined {
  const execute = (pluginContext as { commands?: { execute?: unknown } } | undefined)?.commands
    ?.execute;
  return typeof execute === 'function' ? (execute as HostCommandExecute) : undefined;
}

export function getSchemaTypePickerValue(schema: ContextValueSchema): ContextSchemaTypeValue {
  if (schema.typeRef) {
    return METADATA_OBJECT_TYPE_VALUE;
  }
  if (schema.kind === 'object' && schema.source?.type === 'metadata-table') {
    return METADATA_OBJECT_TYPE_VALUE;
  }
  if (schema.kind === 'void') {
    return 'any';
  }
  return schema.kind;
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

function getPluginFilesystem(
  pluginContext: unknown,
): { queryFileOptions?: ((type: 'api') => any[]) | undefined } | undefined {
  return (
    pluginContext as
      | { filesystem?: { queryFileOptions?: ((type: 'api') => any[]) | undefined } }
      | undefined
  )?.filesystem;
}

function normalizeGatewayOptions(pluginContext: unknown): ContractCommandEnumOption[] {
  const options = getPluginFilesystem(pluginContext)?.queryFileOptions?.('api') ?? [];
  return options
    .map((option: any): ContractCommandEnumOption | null => {
      const value = option?.rawValue ?? option?.value ?? option?.id ?? option?.path;
      const label = option?.label ?? option?.name ?? option?.path ?? value;
      if (typeof value !== 'string' || !value.trim()) {
        return null;
      }
      return {
        value,
        label: String(label || value),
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
  const [selectedGatewayId, setSelectedGatewayId] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const gatewayOptions = useMemo(() => normalizeGatewayOptions(pluginContext), [pluginContext]);

  useEffect(() => {
    if (!selectedGatewayId) {
      setError(null);
      onSchemaChange(null);
      return undefined;
    }
    if (!executeCommand) {
      setError('当前宿主命令服务不可用');
      onSchemaChange(null);
      return undefined;
    }

    let cancelled = false;
    setLoading(true);
    setError(null);
    void Promise.resolve(
      executeCommand('locode.schema.resolveGatewaySchema', { fileId: selectedGatewayId }),
    )
      .then((result) => {
        if (cancelled) return;
        if (!isGatewaySchemaResult(result)) {
          setError('接口 Schema 无效');
          onSchemaChange(null);
          return;
        }
        const nextSchema = createGatewayTypeSchema(result, selectedGatewayId, mode);
        if (!nextSchema) {
          setError('接口 Schema 无有效返回类型');
          onSchemaChange(null);
          return;
        }
        onSchemaChange(nextSchema);
      })
      .catch(() => {
        if (cancelled) return;
        setError('接口 Schema 加载失败');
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
        <option value="">{loading ? '加载接口 Schema 中...' : '选择 Gateway 接口'}</option>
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
          暂无可用 Gateway 接口
        </div>
      ) : null}
      {error ? <div className="text-[10px] text-danger">{error}</div> : null}
    </div>
  );
}

export function ContextTypePicker({
  executeCommand,
  pluginContext,
  onSchemaChange,
  testIdPrefix = 'context-type',
  fieldListClassName = 'max-h-[260px] min-h-[120px]',
}: {
  executeCommand?: HostCommandExecute | undefined;
  pluginContext?: unknown;
  onSchemaChange: (schema: ContextValueSchema | null) => void;
  testIdPrefix?: string | undefined;
  fieldListClassName?: string | undefined;
}) {
  const [category, setCategory] = useState<'metadata-table' | 'gateway-input' | 'gateway-output'>(
    'metadata-table',
  );

  useEffect(() => {
    onSchemaChange(null);
  }, [category, onSchemaChange]);

  return (
    <div className="flex min-h-0 flex-col gap-2">
      <select
        data-testid={`${testIdPrefix}-category`}
        value={category}
        onChange={(event) => setCategory(event.target.value as typeof category)}
        className="h-[28px] w-full rounded border border-border-ide bg-bg-sidebar px-2 py-1 text-[11px] leading-4 outline-none focus:border-primary"
      >
        <option value="metadata-table">元数据表</option>
        <option value="gateway-input">Gateway 入参</option>
        <option value="gateway-output">Gateway 返回</option>
      </select>
      {category === 'metadata-table' ? (
        <ContextMetadataSchemaPicker
          executeCommand={executeCommand}
          onSchemaChange={onSchemaChange}
          testIdPrefix={testIdPrefix}
          fieldListClassName={fieldListClassName}
        />
      ) : (
        <ContextGatewaySchemaPicker
          executeCommand={executeCommand}
          pluginContext={pluginContext}
          mode={category}
          onSchemaChange={onSchemaChange}
          testIdPrefix={testIdPrefix}
        />
      )}
    </div>
  );
}

export function ContextMetadataSchemaPicker({
  executeCommand,
  onSchemaChange,
  testIdPrefix = 'page-context-metadata',
  fieldListClassName = 'max-h-[260px] min-h-[120px]',
}: {
  executeCommand?: HostCommandExecute | undefined;
  onSchemaChange: (schema: ContextValueSchema | null) => void;
  testIdPrefix?: string | undefined;
  fieldListClassName?: string | undefined;
}) {
  const [tableOptions, setTableOptions] = useState<ContractCommandEnumOption[]>([]);
  const [tableOptionsLoading, setTableOptionsLoading] = useState(false);
  const [tableOptionsError, setTableOptionsError] = useState<string | null>(null);
  const [selectedTableId, setSelectedTableId] = useState('');
  const [metadataSchema, setMetadataSchema] = useState<ContextValueSchema | null>(null);
  const [metadataSchemaLoading, setMetadataSchemaLoading] = useState(false);
  const [metadataSchemaError, setMetadataSchemaError] = useState<string | null>(null);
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
      setTableOptionsError('当前宿主命令服务不可用');
      onSchemaChange(null);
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
        setTableOptionsError('元数据表加载失败');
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
      setMetadataSchemaError(null);
      setSelectedFieldKeys(new Set());
      return undefined;
    }
    if (!executeCommand) {
      setMetadataSchema(null);
      setMetadataSchemaError('当前宿主命令服务不可用');
      setSelectedFieldKeys(new Set());
      return undefined;
    }

    let cancelled = false;
    setMetadataSchemaLoading(true);
    setMetadataSchemaError(null);
    void Promise.resolve(
      executeCommand('locode.database.getMetadataTableSchema', { tableId: selectedTableId }),
    )
      .then((result) => {
        if (cancelled) return;
        if (isContextValueSchema(result)) {
          const fields = getMetadataSchemaFields(result);
          setMetadataSchema(result);
          setSelectedFieldKeys(new Set(fields.map((field) => field.key)));
        } else {
          setMetadataSchema(null);
          setSelectedFieldKeys(new Set());
          setMetadataSchemaError('元数据表 Schema 无效');
        }
      })
      .catch(() => {
        if (cancelled) return;
        setMetadataSchema(null);
        setSelectedFieldKeys(new Set());
        setMetadataSchemaError('元数据字段加载失败');
      })
      .finally(() => {
        if (!cancelled) {
          setMetadataSchemaLoading(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [executeCommand, selectedTableId]);

  return (
    <div className="flex min-h-0 flex-col gap-2">
      <select
        data-testid={`${testIdPrefix}-table`}
        value={selectedTableId}
        onChange={(event) => setSelectedTableId(event.target.value)}
        className="h-[28px] w-full rounded border border-border-ide bg-bg-sidebar px-2 py-1 text-[11px] leading-4 outline-none focus:border-primary"
      >
        <option value="">{tableOptionsLoading ? '加载元数据表中...' : '选择元数据表'}</option>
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
          暂无可用元数据表
        </div>
      ) : null}
      {metadataSchemaError ? (
        <div className="text-[10px] text-danger">{metadataSchemaError}</div>
      ) : null}

      {selectedTableId ? (
        <div className="flex min-h-0 flex-col gap-2 rounded border border-border-ide/60 bg-bg-sidebar/30 p-2">
          <div className="flex items-center gap-1.5">
            <Search size={12} className="shrink-0 text-text-secondary" />
            <input
              data-testid={`${testIdPrefix}-search`}
              value={fieldSearch}
              onChange={(event) => setFieldSearch(event.target.value)}
              placeholder="搜索字段"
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
              全选
            </button>
            <button
              type="button"
              data-testid={`${testIdPrefix}-clear`}
              onClick={() => setSelectedFieldKeys(new Set())}
              className="h-[24px] rounded px-1.5 text-[10px] text-text-secondary hover:bg-text-primary/5"
            >
              清空
            </button>
          </div>
          <div className="text-[10px] text-text-secondary/70">
            已选 {selectedFieldKeys.size} / {metadataFields.length}
          </div>
          <div
            className={[
              fieldListClassName,
              'overflow-y-auto rounded border border-border-ide/50 bg-bg-panel',
            ].join(' ')}
          >
            {metadataSchemaLoading ? (
              <div className="px-2 py-4 text-center text-[11px] text-text-secondary/70">
                加载字段中...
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
                        <span className="shrink-0 text-[10px] text-danger">必填</span>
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
                暂无可选字段
              </div>
            )}
          </div>
        </div>
      ) : null}
    </div>
  );
}
