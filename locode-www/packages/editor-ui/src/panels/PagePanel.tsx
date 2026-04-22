import React, { useState, useRef, useEffect, useCallback, useMemo } from 'react';
import {
  Database,
  Plus,
  ChevronDown,
  ChevronRight,
  Activity,
  Zap,
  Globe,
  Link,
  Trash2,
  Check,
  X,
  Code,
  Search
} from 'lucide-react';
const LogicOverlay = React.lazy(() => import('@shenbi/editor-plugin-logic-flow').then(m => ({ default: m.LogicOverlay })));
import { useTranslation } from '@shenbi/i18n';
import {
  cloneContextValueSchema,
  inferContextSchemaFromType,
  inferContextValueSchemaFromValue,
  mergeContextValueSchema,
  type ContextValueSchema,
  type ContextValueSchemaKind,
  type PageSchema,
  type StateFieldDef,
  type MethodDef,
  type ComputedFieldDef,
  type DataSourceDef,
  type SyncToUrlDef,
  type ContractCommandEnumOption,
  type ContractCommandEnumResult,
} from '@shenbi/schema';
import { usePageDebugStore } from '../store/pageDebugStore';
import { useDiagnosticStore } from '../store/diagnosticStore';
import { ExpressionInput } from '@shenbi/expression-input';
import {
  createContextSchemaForKind,
  getContextSchemaSummary,
} from '../context-schema-editor';
import { mergePageContextValueSchemaWithDefaultValue } from './page-context-schema-merge';
import {
  createMetadataObjectContextSchema,
  createTableStateContextPreset,
  getMetadataSchemaFields,
} from './page-context-schema-presets';
import { PageContextSchemaTreeEditor } from './PageContextSchemaTreeEditor';
import { PanelSidecarPortal } from '../ui/PanelSidecar';

// ---------------------------------------------------------------------------
// Props
// ---------------------------------------------------------------------------

export interface PagePanelProps {
  schema?: PageSchema | undefined;
  onPatchSchema?: ((patch: Partial<PageSchema>) => void) | undefined;
  fileId?: string | undefined;
  pluginContext?: any | undefined;
}

const EMPTY_BREAKPOINTS: Record<string, true> = {};

/** 侧栏上下文列表按名称字母序展示（Object.entries 默认为插入顺序） */
function sortEntriesByKey<T>(entries: readonly [string, T][]): [string, T][] {
  return [...entries].sort((a, b) => a[0].localeCompare(b[0]));
}

const ADDABLE_CONTEXT_KINDS: ContextValueSchemaKind[] = [
  'string',
  'number',
  'boolean',
  'object',
  'array',
  'any',
];

const compactAddFieldInputClass =
  'w-full h-[28px] bg-bg-panel border border-border-ide rounded-sm px-2 py-1 text-[11px] leading-4 outline-none focus:border-primary/50 placeholder:text-[11px] placeholder:leading-4';
const compactAddExpressionClass =
  'w-full text-[11px] [&_.expression-editor]:text-[11px] [&_.expression-editor--single-line_.expression-editor__editable]:min-h-[28px] [&_.expression-editor--single-line_.expression-editor__editable]:max-h-[28px] [&_.expression-editor__editable]:text-[11px] [&_.expression-editor__editable]:leading-4 [&_.expression-editor__placeholder]:text-[11px] [&_.expression-editor__placeholder]:leading-4';

function defaultInputTextForKind(kind: ContextValueSchemaKind): string {
  switch (kind) {
    case 'number':
      return '0';
    case 'boolean':
      return 'false';
    case 'object':
      return '{}';
    case 'array':
      return '[]';
    default:
      return '';
  }
}

function defaultValueForKind(kind: ContextValueSchemaKind): unknown {
  switch (kind) {
    case 'number':
      return 0;
    case 'boolean':
      return false;
    case 'object':
      return {};
    case 'array':
      return [];
    default:
      return '';
  }
}

function parseTypedDefaultInput(
  raw: string,
  kind: ContextValueSchemaKind,
): { value: unknown; error?: string | undefined } {
  const trimmed = raw.trim();
  if (!trimmed) {
    return { value: defaultValueForKind(kind) };
  }
  if (kind === 'number') {
    const value = Number(trimmed);
    return Number.isFinite(value)
      ? { value }
      : { value: 0, error: '请输入有效数字' };
  }
  if (kind === 'boolean') {
    if (trimmed === 'true') {
      return { value: true };
    }
    if (trimmed === 'false') {
      return { value: false };
    }
    return { value: false, error: '布尔值只能是 true 或 false' };
  }
  if (kind === 'object' || kind === 'array') {
    try {
      const parsed = JSON.parse(raw);
      if (kind === 'object' && (!parsed || typeof parsed !== 'object' || Array.isArray(parsed))) {
        return { value: {}, error: 'Object 默认值必须是 JSON 对象' };
      }
      if (kind === 'array' && !Array.isArray(parsed)) {
        return { value: [], error: 'Array 默认值必须是 JSON 数组' };
      }
      return { value: parsed };
    } catch {
      return {
        value: defaultValueForKind(kind),
        error: '默认值不是合法 JSON',
      };
    }
  }
  if (kind === 'any') {
    return { value: parseDefaultInput(raw, 'param') };
  }
  return { value: raw };
}

function parseDefaultInput(raw: string, mode: 'state' | 'param'): unknown {
  if (mode === 'state') {
    try {
      return JSON.parse(raw);
    } catch {
      return raw;
    }
  }
  try {
    const trimmed = raw.trim();
    if (
      (trimmed.startsWith('{') && trimmed.endsWith('}')) ||
      (trimmed.startsWith('[') && trimmed.endsWith(']'))
    ) {
      return JSON.parse(raw);
    }
  } catch {
    // keep as string
  }
  return raw;
}

function getParamContextSchema(
  schema: PageSchema,
  name: string,
  value: unknown,
): ContextValueSchema {
  return mergeContextValueSchema(
    schema.paramsSchema?.[name],
    inferContextValueSchemaFromValue(value, { type: 'default-value', id: name }),
  );
}

function getStateContextSchema(def: StateFieldDef | undefined): ContextValueSchema {
  return mergeContextValueSchema(
    def?.schema,
    inferContextSchemaFromType(def?.type, def?.default),
  );
}

function createSchemaForTypedDefault(
  kind: ContextValueSchemaKind,
  id: string,
  defaultValue: unknown,
): ContextValueSchema {
  return mergeContextValueSchema(
    createContextSchemaForKind(kind, { type: 'manual', id }),
    inferContextValueSchemaFromValue(defaultValue, { type: 'default-value', id }),
  );
}

type ContextCreateTarget = 'state' | 'param';
type ContextCreateMode = 'manual' | 'metadata' | 'table';
type HostCommandExecute = (commandId: string, payload?: unknown) => Promise<unknown>;

function isEnumPrimitiveValue(value: unknown): value is string | number | boolean {
  return (
    typeof value === 'string'
    || typeof value === 'number'
    || typeof value === 'boolean'
  );
}

function isCommandEnumOption(value: unknown): value is ContractCommandEnumOption {
  return Boolean(
    value
    && typeof value === 'object'
    && 'value' in value
    && isEnumPrimitiveValue((value as { value?: unknown }).value)
    && typeof (value as { label?: unknown }).label === 'string',
  );
}

function normalizeCommandEnumResult(value: unknown): ContractCommandEnumResult {
  if (!value || typeof value !== 'object' || !Array.isArray((value as { options?: unknown[] }).options)) {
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

function isContextValueSchema(value: unknown): value is ContextValueSchema {
  return Boolean(
    value
    && typeof value === 'object'
    && typeof (value as { kind?: unknown }).kind === 'string',
  );
}

function formatMethodIo(method: MethodDef): string {
  const paramsCount = new Set([
    ...(method.params ?? []),
    ...Object.keys(method.paramSchema ?? {}),
  ]).size;
  const returnKind = method.returnSchema?.kind ?? 'void';
  return `${paramsCount} params -> ${returnKind}`;
}

// ---------------------------------------------------------------------------
// Component
// ---------------------------------------------------------------------------

export function PagePanel({ schema, onPatchSchema, fileId, pluginContext }: PagePanelProps) {
  const { t } = useTranslation('editorUi');
  const debugFileId = fileId ?? schema?.id ?? '__page-debug__';
  const diagnosticFileId = fileId ?? schema?.id ?? '';
  const diagnosticFiles = useDiagnosticStore((state) => state.files);
  const diagnosticProjection = React.useMemo(() => {
    if (!diagnosticFileId) {
      return undefined;
    }
    return useDiagnosticStore.getState().getFileProjection(diagnosticFileId);
  }, [diagnosticFileId, diagnosticFiles]);
  const methodErrorCount = diagnosticProjection?.methodErrorCount ?? {};
  const breakpointMap = usePageDebugStore(
    (state) => state.files[debugFileId]?.breakpoints ?? EMPTY_BREAKPOINTS,
  );
  const toggleBreakpoint = usePageDebugStore((state) => state.toggleBreakpoint);
  const currentActionKey = usePageDebugStore((state) => {
    return state.files[debugFileId]?.currentActionKey ?? null;
  });

  const [addingMethod, setAddingMethod] = useState(false);
  const [newMethodName, setNewMethodName] = useState('');

  const [activeMethodId, setActiveMethodId] = useState<string | null>(null);
  const [activeStateKey, setActiveStateKey] = useState<string | null>(null);
  const [activeParamKey, setActiveParamKey] = useState<string | null>(null);
  const [createTarget, setCreateTarget] = useState<ContextCreateTarget | null>(null);

  const handleOpenOverlay = (type: 'method' | 'state' | 'param', id: string) => {
    setCreateTarget(null);
    setActiveMethodId(type === 'method' ? `method:${id}` : null);
    setActiveStateKey(type === 'state' ? id : null);
    setActiveParamKey(type === 'param' ? id : null);
  };

  const handleOpenCreateOverlay = (target: ContextCreateTarget) => {
    setCreateTarget(target);
    setActiveMethodId(null);
    setActiveStateKey(null);
    setActiveParamKey(null);
  };

  const handleCloseOverlay = () => {
    setCreateTarget(null);
    setActiveMethodId(null);
    setActiveStateKey(null);
    setActiveParamKey(null);
  };

  const handleQueryBreakpoint = useCallback((actionKey: string) => {
    return Boolean(breakpointMap[actionKey]);
  }, [breakpointMap]);

  const handleToggleBreakpoint = useCallback((actionKey: string) => {
    toggleBreakpoint(debugFileId, actionKey);
  }, [debugFileId, toggleBreakpoint]);

  if (!schema) {
    return (
      <div className="flex flex-col h-full bg-bg-sidebar text-text-primary items-center justify-center p-6">
        <span className="text-[12px] text-text-secondary/70 text-center leading-relaxed">
          {t('pagePanel.noSchema', { defaultValue: '当前文件不是页面类型，无法展示页面数据。' })}
        </span>
      </div>
    );
  }

  const paramsEntries = sortEntriesByKey(Object.entries(schema.params ?? {}));
  const stateEntries = sortEntriesByKey(Object.entries(schema.state ?? {}));
  const computedEntries = sortEntriesByKey(Object.entries(schema.computed ?? {}));
  const dataSourceEntries = sortEntriesByKey(Object.entries(schema.dataSources ?? {}));
  const syncToUrlEntries = [...(schema.syncToUrl ?? [])].sort((a, b) => {
    const ak = String((a as SyncToUrlDef).stateKey ?? '');
    const bk = String((b as SyncToUrlDef).stateKey ?? '');
    return ak.localeCompare(bk);
  });
  const methodEntries = sortEntriesByKey(Object.entries(schema.methods ?? {}));

  const handleDeleteState = (key: string) => {
    if (!onPatchSchema) return;
    const newState = { ...(schema.state ?? {}) };
    delete newState[key];
    onPatchSchema({ state: newState });
  };

  const handleDeleteParam = (key: string) => {
    if (!onPatchSchema) return;
    const newParams = { ...(schema.params ?? {}) };
    const newParamsSchema = { ...(schema.paramsSchema ?? {}) };
    delete newParams[key];
    delete newParamsSchema[key];
    onPatchSchema({ params: newParams, paramsSchema: newParamsSchema });
  };

  const handleAddMethod = () => {
    const name = newMethodName.trim();
    if (!name || !onPatchSchema) return;

    onPatchSchema({
      methods: {
        ...(schema.methods ?? {}),
        [name]: {
          body: [],
          params: [],
          paramSchema: {},
          returnSchema: { kind: 'void', source: { type: 'method', id: name, label: name } },
        },
      },
    });

    setAddingMethod(false);
    setNewMethodName('');
    setActiveMethodId(`method:${name}`); // auto-open new method
  };

  const handleDeleteMethod = (name: string) => {
    if (!onPatchSchema) return;
    const newMethods = { ...(schema.methods ?? {}) };
    delete newMethods[name];
    onPatchSchema({ methods: newMethods });
    if (activeMethodId === `method:${name}`) {
      setActiveMethodId(null);
    }
  };

  return (
    <div className="h-full min-h-0 w-full overflow-visible bg-bg-sidebar text-text-primary">
      <div
        data-testid="page-context-list-scroll"
        className="h-full min-h-0 overflow-y-scroll p-3 pr-2 flex flex-col gap-3 [scrollbar-gutter:stable]"
      >
        {/* Params */}
        <DataGroup
          title={t('pagePanel.params', { defaultValue: '页面参数 (Params)' })}
          icon={<Database size={14} strokeWidth={1.5} className="text-primary" />}
          count={paramsEntries.length}
          onAdd={onPatchSchema ? () => handleOpenCreateOverlay('param') : undefined}
        >
          {paramsEntries.length === 0 ? (
            <EmptyHint text={t('pagePanel.empty', { category: t('pagePanel.params'), defaultValue: '暂无页面参数' })} />
          ) : (
            <>
              {paramsEntries.map(([name, value]) => (
                <DataItem
                  key={name}
                  name={name}
                  type={getParamContextSchema(schema, name, value).kind}
                  value={formatValue(value)}
                  onClick={() => handleOpenOverlay('param', name)}
                  onDelete={onPatchSchema ? () => handleDeleteParam(name) : undefined}
                />
              ))}
            </>
          )}
        </DataGroup>

        {/* State */}
        <DataGroup
          title={t('pagePanel.stateData')}
          icon={<Activity size={14} strokeWidth={1.5} className="text-green-500" />}
          count={stateEntries.length}
          onAdd={onPatchSchema ? () => handleOpenCreateOverlay('state') : undefined}
        >
          {stateEntries.length === 0 ? (
            <EmptyHint text={t('pagePanel.empty', { category: t('pagePanel.stateData'), defaultValue: '暂无状态数据' })} />
          ) : (
            <>
              {stateEntries.map(([name, def]) => (
                <DataItem
                  key={name}
                  name={name}
                  type={getStateContextSchema(def as StateFieldDef).kind}
                  value={formatValue((def as StateFieldDef).default)}
                  onClick={() => handleOpenOverlay('state', name)}
                  onDelete={onPatchSchema ? () => handleDeleteState(name) : undefined}
                />
              ))}
            </>
          )}
        </DataGroup>

        {/* Methods / Actions */}
        <DataGroup
          title={t('pagePanel.methods', { defaultValue: '页面动作 (Methods)' })}
          icon={<Code size={14} strokeWidth={1.5} className="text-yellow-600 dark:text-yellow-400" />}
          count={methodEntries.length}
          onAdd={onPatchSchema ? () => setAddingMethod(true) : undefined}
        >
          {methodEntries.length === 0 && !addingMethod ? (
            <EmptyHint text={t('pagePanel.noMethods', { defaultValue: '暂无动作或方法' })} />
          ) : (
            <>
              {methodEntries.map(([name, def]) => (
                <div key={name}>
                  <DataItem
                    name={name}
                    isFunction={true}
                    type={`${def.body?.length ?? 0} actions`}
                    value={formatMethodIo(def)}
                    errorCount={methodErrorCount[name] ?? 0}
                    onClick={() => handleOpenOverlay('method', name)}
                    onDelete={onPatchSchema ? () => handleDeleteMethod(name) : undefined}
                  />
                </div>
              ))}
              {addingMethod && (
                <div className="flex flex-col gap-1.5 p-2 bg-text-primary/5 rounded-md border border-primary/30 shadow-inner mb-1">
                  <input
                    autoFocus
                    type="text"
                    placeholder={t('pagePanel.methodPlaceholder', { defaultValue: '方法名 (如 onSubmit)' })}
                    value={newMethodName}
                    onChange={(e) => setNewMethodName(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') handleAddMethod();
                      if (e.key === 'Escape') setAddingMethod(false);
                    }}
                    className="w-full bg-bg-panel border border-border-ide rounded-sm px-2 py-1 text-[11px] outline-none focus:border-primary/50"
                  />
                  <div className="flex gap-1 justify-end mt-1">
                    <button onClick={() => setAddingMethod(false)} className="p-1 hover:bg-bg-panel rounded text-text-secondary hover:text-text-primary transition-colors">
                      <X size={12} strokeWidth={2} />
                    </button>
                    <button onClick={handleAddMethod} disabled={!newMethodName.trim()} className="p-1 hover:bg-primary/20 bg-primary/10 rounded text-primary transition-colors disabled:opacity-50 disabled:pointer-events-none">
                      <Check size={12} strokeWidth={2} />
                    </button>
                  </div>
                </div>
              )}
            </>
          )}
        </DataGroup>

        {/* Computed */}
        {computedEntries.length > 0 && (
          <DataGroup
            title={t('pagePanel.computed', { defaultValue: '计算属性 (Computed)' })}
            icon={<Zap size={14} strokeWidth={1.5} className="text-orange-500" />}
            count={computedEntries.length}
          >
            {computedEntries.map(([name, def]) => (
              <DataItem
                key={name}
                name={name}
                type="computed"
                value={`deps: [${(def as ComputedFieldDef).deps?.join(', ') ?? ''}]`}
              />
            ))}
          </DataGroup>
        )}

        {/* DataSources */}
        {dataSourceEntries.length > 0 && (
          <DataGroup
            title={t('pagePanel.dataSources', { defaultValue: '数据源 (DataSources)' })}
            icon={<Globe size={14} strokeWidth={1.5} className="text-blue-500" />}
            count={dataSourceEntries.length}
          >
            {dataSourceEntries.map(([name, def]) => {
              const ds = def as DataSourceDef;
              return (
                <DataItem
                  key={name}
                  name={name}
                  type={`${ds.api?.method ?? 'GET'} ${ds.auto ? '(auto)' : ''}`}
                  value={formatValue(ds.api?.url)}
                />
              );
            })}
          </DataGroup>
        )}

        {/* SyncToUrl */}
        {syncToUrlEntries.length > 0 && (
          <DataGroup
            title={t('pagePanel.syncToUrl', { defaultValue: 'URL 同步 (SyncToUrl)' })}
            icon={<Link size={14} strokeWidth={1.5} className="text-purple-500" />}
            count={syncToUrlEntries.length}
          >
            {syncToUrlEntries.map((def, i) => {
              const sym = def as SyncToUrlDef;
              return (
                <DataItem
                  key={i}
                  name={sym.stateKey}
                  type="syncToUrl"
                  value={`?${sym.queryKey || sym.stateKey}=...`}
                />
              );
            })}
          </DataGroup>
        )}
      </div>

      {/* Logic Overlay / Variable Editor Panel */}
      {(createTarget || activeMethodId || activeStateKey || activeParamKey) && (
        <PanelSidecarPortal
          testId="page-context-detail-panel"
          width={activeMethodId ? 'min(760px, calc(100vw - 360px))' : createTarget ? '420px' : '360px'}
          maxWidth="calc(100vw - 280px)"
        >
          {createTarget ? (
            <ContextValueCreatePanel
              target={createTarget}
              schema={schema}
              onPatchSchema={onPatchSchema}
              pluginContext={pluginContext}
              onClose={handleCloseOverlay}
            />
          ) : activeMethodId ? (
            <React.Suspense fallback={<div className="flex h-full items-center justify-center text-[12px] text-text-secondary/50">加载逻辑流面板中...</div>}>
              <LogicOverlay
                schema={schema}
                onPatchSchema={onPatchSchema}
                selectedId={activeMethodId}
                onClose={handleCloseOverlay}
                diagnostics={{
                  methodErrorCount: diagnosticProjection?.methodErrorCount,
                  actionErrorCount: diagnosticProjection?.actionErrorCount,
                  fieldErrorCount: diagnosticProjection?.fieldErrorCount,
                  fieldFirstMessage: diagnosticProjection?.fieldFirstMessage,
                  firstActionPathByMethod: diagnosticProjection?.firstActionPathByMethod,
                }}
                debugFileId={debugFileId}
                isBreakpoint={handleQueryBreakpoint}
                onToggleBreakpoint={handleToggleBreakpoint}
                currentActionKey={currentActionKey}
                pluginContext={pluginContext}
              />
            </React.Suspense>
          ) : (
            <VariableEditorPanel
              key={`${activeStateKey ? 'state' : 'param'}:${(activeStateKey || activeParamKey) ?? ''}`}
              type={activeStateKey ? 'state' : 'param'}
              name={(activeStateKey || activeParamKey) ?? ''}
              schema={schema}
              onPatchSchema={onPatchSchema}
              onClose={handleCloseOverlay}
            />
          )}
        </PanelSidecarPortal>
      )}

    </div>
  );
}

// ---------------------------------------------------------------------------
// Context Value Create Panel
// ---------------------------------------------------------------------------

function ContextValueCreatePanel({
  target,
  schema,
  onPatchSchema,
  pluginContext,
  onClose,
}: {
  target: ContextCreateTarget;
  schema: PageSchema;
  onPatchSchema?: ((patch: Partial<PageSchema>) => void) | undefined;
  pluginContext?: any | undefined;
  onClose: () => void;
}) {
  const [mode, setMode] = useState<ContextCreateMode>('manual');
  const [name, setName] = useState('');
  const [manualType, setManualType] = useState<ContextValueSchemaKind>('string');
  const [manualDefault, setManualDefault] = useState('');
  const [tableOptions, setTableOptions] = useState<ContractCommandEnumOption[]>([]);
  const [tableOptionsLoading, setTableOptionsLoading] = useState(false);
  const [tableOptionsError, setTableOptionsError] = useState<string | null>(null);
  const [selectedTableId, setSelectedTableId] = useState('');
  const [metadataSchema, setMetadataSchema] = useState<ContextValueSchema | null>(null);
  const [metadataSchemaLoading, setMetadataSchemaLoading] = useState(false);
  const [metadataSchemaError, setMetadataSchemaError] = useState<string | null>(null);
  const [selectedFieldKeys, setSelectedFieldKeys] = useState<Set<string>>(() => new Set());
  const [fieldSearch, setFieldSearch] = useState('');

  const executeCommand = pluginContext?.commands?.execute as HostCommandExecute | undefined;
  const manualDefaultResult = parseTypedDefaultInput(manualDefault, manualType);
  const nameKey = name.trim();
  const existingNames = target === 'state' ? schema.state ?? {} : schema.params ?? {};
  const duplicateName = Boolean(nameKey && Object.prototype.hasOwnProperty.call(existingNames, nameKey));
  const metadataMode = mode === 'metadata' || mode === 'table';
  const metadataFields = useMemo(() => getMetadataSchemaFields(metadataSchema ?? undefined), [metadataSchema]);
  const visibleMetadataFields = useMemo(() => {
    const query = fieldSearch.trim().toLowerCase();
    if (!query) {
      return metadataFields;
    }
    return metadataFields.filter((field) => {
      return (
        field.key.toLowerCase().includes(query)
        || (field.label ?? '').toLowerCase().includes(query)
        || (field.description ?? '').toLowerCase().includes(query)
      );
    });
  }, [fieldSearch, metadataFields]);

  useEffect(() => {
    if (target === 'param' && mode === 'table') {
      setMode('manual');
    }
  }, [mode, target]);

  useEffect(() => {
    if (!metadataMode) {
      return undefined;
    }
    if (!executeCommand) {
      setTableOptions([]);
      setTableOptionsError('当前宿主命令服务不可用');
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
  }, [executeCommand, metadataMode]);

  useEffect(() => {
    if (!metadataMode || !selectedTableId) {
      setMetadataSchema(null);
      setMetadataSchemaError(null);
      setSelectedFieldKeys(new Set());
      return undefined;
    }
    if (!executeCommand) {
      setMetadataSchema(null);
      setMetadataSchemaError('当前宿主命令服务不可用');
      return undefined;
    }

    let cancelled = false;
    setMetadataSchemaLoading(true);
    setMetadataSchemaError(null);
    void Promise.resolve(executeCommand('locode.database.getMetadataTableSchema', { tableId: selectedTableId }))
      .then((result) => {
        if (cancelled) return;
        if (isContextValueSchema(result)) {
          setMetadataSchema(result);
          setSelectedFieldKeys(new Set(getMetadataSchemaFields(result).map((field) => field.key)));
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
  }, [executeCommand, metadataMode, selectedTableId]);

  useEffect(() => {
    setSelectedFieldKeys(new Set(getMetadataSchemaFields(metadataSchema ?? undefined).map((field) => field.key)));
  }, [metadataSchema]);

  const createMetadataSchema = () => {
    if (!metadataSchema) {
      return undefined;
    }
    return createMetadataObjectContextSchema(metadataSchema, selectedFieldKeys);
  };

  const handleSubmit = () => {
    if (!onPatchSchema || !nameKey || duplicateName) return;

    if (mode === 'manual') {
      if (manualDefaultResult.error) return;
      const parsedDefault = manualDefaultResult.value;
      const inferredSchema = createSchemaForTypedDefault(manualType, nameKey, parsedDefault);
      if (target === 'state') {
        onPatchSchema({
          state: {
            ...(schema.state ?? {}),
            [nameKey]: {
              type: manualType,
              default: parsedDefault,
              schema: inferredSchema,
            },
          },
        });
      } else {
        onPatchSchema({
          params: {
            ...(schema.params ?? {}),
            [nameKey]: parsedDefault,
          },
          paramsSchema: {
            ...(schema.paramsSchema ?? {}),
            [nameKey]: inferredSchema,
          },
        });
      }
      onClose();
      return;
    }

    const objectSchema = createMetadataSchema();
    if (!objectSchema || selectedFieldKeys.size === 0) {
      return;
    }
    if (mode === 'table') {
      const preset = createTableStateContextPreset(objectSchema);
      onPatchSchema({
        state: {
          ...(schema.state ?? {}),
          [nameKey]: {
            type: 'object',
            default: preset.defaultValue,
            schema: preset.schema,
          },
        },
      });
      onClose();
      return;
    }

    if (target === 'state') {
      onPatchSchema({
        state: {
          ...(schema.state ?? {}),
          [nameKey]: {
            type: 'object',
            default: {},
            schema: objectSchema,
          },
        },
      });
    } else {
      onPatchSchema({
        params: {
          ...(schema.params ?? {}),
          [nameKey]: {},
        },
        paramsSchema: {
          ...(schema.paramsSchema ?? {}),
          [nameKey]: objectSchema,
        },
      });
    }
    onClose();
  };

  const metadataSubmitDisabled =
    !nameKey
    || duplicateName
    || !selectedTableId
    || !metadataSchema
    || metadataSchemaLoading
    || selectedFieldKeys.size === 0
    || Boolean(metadataSchemaError);
  const submitDisabled =
    mode === 'manual'
      ? !nameKey || duplicateName || Boolean(manualDefaultResult.error)
      : metadataSubmitDisabled;
  const modeOptions: Array<{ value: ContextCreateMode; label: string }> =
    target === 'state'
      ? [
          { value: 'manual', label: '手动' },
          { value: 'metadata', label: '元数据对象' },
          { value: 'table', label: '表格状态' },
        ]
      : [
          { value: 'manual', label: '手动' },
          { value: 'metadata', label: '元数据对象' },
        ];

  return (
    <div className="flex h-full flex-col bg-bg-panel border-l border-border-ide">
      <div className="h-10 flex shrink-0 items-center justify-between border-b border-border-ide bg-bg-sidebar px-3">
        <div className="flex items-center gap-2">
          {target === 'state' ? (
            <Activity size={14} className="text-green-500" />
          ) : (
            <Database size={14} className="text-primary" />
          )}
          <span className="text-[13px] font-medium">
            {target === 'state' ? '新增状态数据' : '新增页面参数'}
          </span>
        </div>
        <button type="button" onClick={onClose} className="rounded p-1 hover:bg-text-primary/5">
          <X size={14} />
        </button>
      </div>

      <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto p-3 text-[11px]">
        <div className="flex rounded border border-border-ide/70 bg-bg-sidebar p-0.5">
          {modeOptions.map((option) => (
            <button
              key={option.value}
              type="button"
              data-testid={`page-context-create-mode-${option.value}`}
              onClick={() => setMode(option.value)}
              className={`h-[26px] flex-1 rounded-sm px-2 text-[11px] ${
                mode === option.value
                  ? 'bg-primary/10 text-primary'
                  : 'text-text-secondary hover:bg-text-primary/5'
              }`}
            >
              {option.label}
            </button>
          ))}
        </div>

        <div className="flex flex-col gap-1.5">
          <label className="text-[11px] font-medium text-text-secondary">名称</label>
          <input
            autoFocus
            type="text"
            placeholder={target === 'state' ? '变量名 (如 modalVisible)' : '参数名 (如 projectId)'}
            value={name}
            onChange={(event) => setName(event.target.value)}
            className={compactAddFieldInputClass}
          />
          {duplicateName ? (
            <div className="text-[10px] text-danger">已存在同名 {target === 'state' ? 'State' : 'Param'}</div>
          ) : null}
        </div>

        {mode === 'manual' ? (
          <div className="flex flex-col gap-2">
            <select
              data-testid={target === 'state' ? 'new-state-type' : 'new-param-type'}
              value={manualType}
              onChange={(event) => {
                const nextType = event.target.value as ContextValueSchemaKind;
                setManualType(nextType);
                if (!manualDefault.trim()) {
                  setManualDefault(defaultInputTextForKind(nextType));
                }
              }}
              className={compactAddFieldInputClass}
            >
              {ADDABLE_CONTEXT_KINDS.map((kind) => (
                <option key={kind} value={kind}>
                  {kind}
                </option>
              ))}
            </select>
            <ExpressionInput
              value={manualDefault}
              onChange={(text) => setManualDefault(text)}
              schema={schema}
              singleLine={true}
              placeholder="默认值 (可选，支持JSON)"
              className={compactAddExpressionClass}
            />
            {manualDefaultResult.error ? (
              <div className="text-[10px] text-danger">{manualDefaultResult.error}</div>
            ) : null}
          </div>
        ) : (
          <div className="flex min-h-0 flex-col gap-2">
            <select
              data-testid="page-context-create-metadata-table"
              value={selectedTableId}
              onChange={(event) => setSelectedTableId(event.target.value)}
              className={compactAddFieldInputClass}
            >
              <option value="">
                {tableOptionsLoading ? '加载元数据表中...' : '选择元数据表'}
              </option>
              {tableOptions.map((option) => (
                <option key={String(option.value)} value={String(option.value)} disabled={option.disabled}>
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
                  <Search size={12} className="text-text-secondary" />
                  <input
                    value={fieldSearch}
                    onChange={(event) => setFieldSearch(event.target.value)}
                    placeholder="搜索字段"
                    className="h-[24px] min-w-0 flex-1 rounded border border-border-ide bg-bg-sidebar px-1.5 text-[10px] outline-none focus:border-primary"
                  />
                  <button
                    type="button"
                    onClick={() => setSelectedFieldKeys(new Set(metadataFields.map((field) => field.key)))}
                    className="h-[24px] rounded px-1.5 text-[10px] text-primary hover:bg-primary/10"
                  >
                    全选
                  </button>
                  <button
                    type="button"
                    onClick={() => setSelectedFieldKeys(new Set())}
                    className="h-[24px] rounded px-1.5 text-[10px] text-text-secondary hover:bg-text-primary/5"
                  >
                    清空
                  </button>
                </div>
                <div className="text-[10px] text-text-secondary/70">
                  已选 {selectedFieldKeys.size} / {metadataFields.length}
                </div>
                <div className="max-h-[260px] min-h-[120px] overflow-y-auto rounded border border-border-ide/50 bg-bg-panel">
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
                          data-testid={`page-context-create-field-${field.key}`}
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
                            <span className="truncate font-mono text-[11px] text-primary">{field.key}</span>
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
        )}
      </div>

      <div className="flex h-10 shrink-0 items-center justify-end gap-1 border-t border-border-ide bg-bg-sidebar px-3">
        <button
          type="button"
          onClick={onClose}
          className="rounded px-2 py-1 text-[11px] text-text-secondary hover:bg-text-primary/5"
        >
          取消
        </button>
        <button
          type="button"
          data-testid={target === 'state' ? 'confirm-add-state' : 'confirm-add-param'}
          onClick={handleSubmit}
          disabled={submitDisabled}
          className="rounded bg-primary/10 px-2 py-1 text-[11px] text-primary disabled:opacity-50"
        >
          创建
        </button>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Variable Editor Panel
// ---------------------------------------------------------------------------

function VariableEditorPanel({
  type,
  name,
  schema,
  onPatchSchema,
  onClose
}: {
  type: 'state' | 'param';
  name: string;
  schema: PageSchema;
  onPatchSchema?: ((patch: Partial<PageSchema>) => void) | undefined;
  onClose: () => void;
}) {
  const { t } = useTranslation('editorUi');
  const def = type === 'state' ? schema.state?.[name] : schema.params?.[name];
  const [localDefault, setLocalDefault] = useState(() => {
    const val = type === 'state' ? (def as StateFieldDef)?.default : def;
    return typeof val === 'object' ? JSON.stringify(val, null, 2) : String(val ?? '');
  });
  const [localSchema, setLocalSchema] = useState<ContextValueSchema>(() => {
    if (type === 'state') {
      return getStateContextSchema(def as StateFieldDef | undefined);
    }
    return getParamContextSchema(schema, name, def);
  });
  const localType = localSchema.kind;
  const localDefaultResult = useMemo(
    () => parseTypedDefaultInput(localDefault, localType),
    [localDefault, localType],
  );
  const [schemaDraft, setSchemaDraft] = useState<ContextValueSchema>(() =>
    cloneContextValueSchema(localSchema),
  );
  const [defaultValueOpen, setDefaultValueOpen] = useState(true);
  const [schemaOpen, setSchemaOpen] = useState(false);
  const [schemaEditing, setSchemaEditing] = useState(false);

  // Track whether user has made any changes (skip auto-save on mount)
  const dirtyRef = useRef(false);
  // Stable refs to break dependency cascades and prevent infinite render loops.
  // onPatchSchema changes identity on every parent render; putting it in deps
  // would cause: effect fires → schema updates → parent re-renders → new
  // onPatchSchema ref → effect fires again → infinite loop.
  const schemaRef = useRef(schema);
  schemaRef.current = schema;
  const onPatchSchemaRef = useRef(onPatchSchema);
  onPatchSchemaRef.current = onPatchSchema;

  const commitContextValue = useCallback(
    (explicitSchema: ContextValueSchema, finalValue: unknown) => {
      const currentSchema = schemaRef.current;
      const patch = onPatchSchemaRef.current;
      const nextContextSchema = mergePageContextValueSchemaWithDefaultValue(
        explicitSchema,
        finalValue,
        name,
      );

      if (patch) {
        if (type === 'state') {
          patch({
            state: {
              ...currentSchema.state,
              [name]: {
                ...((currentSchema.state?.[name] as StateFieldDef) || {}),
                type: nextContextSchema.kind,
                default: finalValue,
                schema: nextContextSchema,
              }
            }
          });
        } else {
          patch({
            params: {
              ...currentSchema.params,
              [name]: finalValue
            },
            paramsSchema: {
              ...currentSchema.paramsSchema,
              [name]: nextContextSchema,
            }
          });
        }
      }

      return nextContextSchema;
    },
    [name, type],
  );

  useEffect(() => {
    if (!schemaEditing) {
      setSchemaDraft(cloneContextValueSchema(localSchema));
    }
  }, [localSchema, schemaEditing]);

  // Auto-save only when user actually modifies values (not on initial mount)
  useEffect(() => {
    if (!dirtyRef.current) return;
    if (localDefaultResult.error) return;
    const finalValue = localDefaultResult.value;

    const timer = setTimeout(() => {
      if (!dirtyRef.current) return;
      dirtyRef.current = false;
      const nextContextSchema = commitContextValue(localSchema, finalValue);
      setLocalSchema(cloneContextValueSchema(nextContextSchema));
    }, 400);
    return () => clearTimeout(timer);
  }, [commitContextValue, localDefault, localDefaultResult.error, localDefaultResult.value, localSchema]);

  return (
    <div className="flex flex-col h-full bg-bg-panel border-l border-border-ide">
      <div className="h-10 flex items-center justify-between px-3 border-b border-border-ide bg-bg-sidebar shrink-0">
        <div className="flex items-center gap-2">
          <Database size={14} className="text-secondary" />
          <span className="text-[13px] font-medium">{name}</span>
          <span className="text-[10px] bg-text-primary/5 px-1.5 py-0.5 rounded text-text-secondary uppercase">{type}</span>
        </div>
        <button onClick={onClose} className="p-1 hover:bg-text-primary/5 rounded">
          <X size={14} />
        </button>
      </div>

      <div className="flex-1 overflow-y-auto p-3 flex flex-col gap-3 text-[11px]">
        <div className="flex flex-col gap-1.5">
          <label className="text-[11px] font-medium text-text-secondary">Data Type</label>
          <select
            data-testid="page-context-data-type-select"
            value={localType}
            onChange={(e) => {
              const nextSchema = createContextSchemaForKind(e.target.value as ContextValueSchemaKind, {
                type: 'manual',
                id: name,
              });
              dirtyRef.current = true;
              setSchemaEditing(false);
              setSchemaDraft(cloneContextValueSchema(nextSchema));
              setLocalSchema(nextSchema);
            }}
            className="h-[30px] bg-bg-sidebar border border-border-ide rounded px-2 py-1 text-[11px] leading-4 outline-none focus:border-primary"
          >
            <option value="string">String</option>
            <option value="number">Number</option>
            <option value="boolean">Boolean</option>
            <option value="object">Object (JSON)</option>
            <option value="array">Array (JSON)</option>
            <option value="any">Any</option>
          </select>
        </div>

        <CodePanelSection
          title="Default Value"
          open={defaultValueOpen}
          onToggle={() => setDefaultValueOpen((current) => !current)}
          testId="page-context-default-section"
        >
          <div className="flex flex-col gap-1.5 min-h-[150px]">
            <ExpressionInput
              value={localDefault}
              onChange={(text) => { dirtyRef.current = true; setLocalDefault(text); }}
              schema={schema}
              singleLine={false}
              placeholder="Enter default value..."
              debounceMs={300}
              className="flex-1 text-[11px] [&_.expression-editor__editable]:text-[11px] [&_.expression-editor__placeholder]:text-[11px]"
            />
            {localDefaultResult.error ? (
              <div className="text-[10px] text-danger">{localDefaultResult.error}</div>
            ) : null}
          </div>
        </CodePanelSection>

        <CodePanelSection
          title="Schema"
          summary={getContextSchemaSummary(schemaEditing ? schemaDraft : localSchema)}
          open={schemaOpen}
          onToggle={() => setSchemaOpen((current) => !current)}
          testId="page-context-schema-section"
          action={
            schemaEditing ? (
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  data-testid="page-context-schema-cancel"
                  onClick={(event) => {
                    event.stopPropagation();
                    setSchemaDraft(cloneContextValueSchema(localSchema));
                    setSchemaEditing(false);
                  }}
                  className="rounded px-1.5 py-0.5 text-[11px] text-text-secondary hover:bg-text-primary/5"
                >
                  取消
                </button>
                <button
                  type="button"
                  data-testid="page-context-schema-done"
                  onClick={(event) => {
                    event.stopPropagation();
                    if (localDefaultResult.error) {
                      setDefaultValueOpen(true);
                      return;
                    }
                    const nextContextSchema = commitContextValue(
                      schemaDraft,
                      localDefaultResult.value,
                    );
                    dirtyRef.current = false;
                    setLocalSchema(cloneContextValueSchema(nextContextSchema));
                    setSchemaDraft(cloneContextValueSchema(nextContextSchema));
                    setSchemaEditing(false);
                  }}
                  className="rounded bg-primary/10 px-1.5 py-0.5 text-[11px] text-primary"
                >
                  完成
                </button>
              </div>
            ) : (
              <button
                type="button"
                data-testid="page-context-schema-edit"
                onClick={(event) => {
                  event.stopPropagation();
                  setSchemaDraft(cloneContextValueSchema(localSchema));
                  setSchemaEditing(true);
                  setSchemaOpen(true);
                }}
                className="rounded px-1.5 py-0.5 text-[11px] text-primary hover:bg-primary/10"
              >
                编辑
              </button>
            )
          }
        >
          <PageContextSchemaTreeEditor
            value={schemaEditing ? schemaDraft : localSchema}
            onChange={(nextSchema) => {
              setSchemaDraft(nextSchema);
            }}
            source={{ type: 'manual', id: name }}
            mode={schemaEditing ? 'edit' : 'readonly'}
          />
        </CodePanelSection>
      </div>
    </div>
  );
}

function CodePanelSection({
  title,
  summary,
  open,
  onToggle,
  action,
  testId,
  children,
}: {
  title: string;
  summary?: string | undefined;
  open: boolean;
  onToggle: () => void;
  action?: React.ReactNode;
  testId?: string | undefined;
  children: React.ReactNode;
}) {
  return (
    <section
      data-testid={testId}
      className="overflow-hidden rounded border border-border-ide/60 bg-bg-sidebar/30"
    >
      <div className="flex items-center gap-2 border-b border-border-ide/50 px-2 py-1.5">
        <button
          type="button"
          onClick={onToggle}
          className="flex min-w-0 flex-1 items-center gap-2 text-left"
        >
          {open ? (
            <ChevronDown size={13} className="shrink-0 text-text-secondary" />
          ) : (
            <ChevronRight size={13} className="shrink-0 text-text-secondary" />
          )}
          <span className="min-w-0 flex-1 text-[11px] font-medium text-text-secondary">{title}</span>
          {summary ? (
            <span className="max-w-[160px] truncate text-[10px] text-text-secondary/70" title={summary}>
              {summary}
            </span>
          ) : null}
        </button>
        {action}
      </div>
      {open ? <div className="p-2">{children}</div> : null}
    </section>
  );
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function formatValue(value: unknown): string {
  if (value === undefined || value === null) return '—';
  if (typeof value === 'string') return value.length > 60 ? `${value.slice(0, 60)}…` : value;
  if (typeof value === 'object') {
    try {
      const json = JSON.stringify(value);
      return json.length > 60 ? `${json.slice(0, 60)}…` : json;
    } catch {
      return String(value);
    }
  }
  return String(value);
}

// ---------------------------------------------------------------------------
// Sub-components
// ---------------------------------------------------------------------------

function EmptyHint({ text }: { text: string }) {
  return (
    <div className="text-[11px] text-text-secondary/60 italic px-2 py-2">
      {text}
    </div>
  );
}

function DataGroup({
  title,
  icon,
  children,
  count,
  onAdd,
}: {
  title: string;
  icon: React.ReactNode;
  children: React.ReactNode;
  count?: number | undefined;
  onAdd?: (() => void) | undefined;
}) {
  const [isOpen, setIsOpen] = useState(true);

  return (
    <div className="shrink-0 border border-border-ide/40 rounded-md bg-text-primary/[0.01] overflow-hidden">
      <div className="flex items-center justify-between px-2.5 py-2 bg-text-primary/[0.03] border-b border-border-ide/40 select-none group">
        <div
          className="flex items-center gap-2 flex-1 cursor-pointer"
          onClick={() => setIsOpen(!isOpen)}
        >
          {isOpen ? (
            <ChevronDown size={14} strokeWidth={1.5} className="text-text-secondary" />
          ) : (
            <ChevronRight size={14} strokeWidth={1.5} className="text-text-secondary" />
          )}
          {icon}
          <span className="text-[11px] font-semibold text-text-primary/90">{title}</span>
          {count !== undefined && count > 0 && (
            <span className="text-[10px] text-text-secondary/70 bg-text-primary/[0.05] px-1.5 rounded-full min-w-[18px] text-center">
              {count}
            </span>
          )}
        </div>

        {onAdd && (
          <button
            onClick={(e) => {
              e.stopPropagation();
              setIsOpen(true);
              onAdd();
            }}
            className="text-text-secondary hover:text-primary transition-colors opacity-0 group-hover:opacity-100 p-0.5 rounded-sm hover:bg-primary/10"
            title="新增"
          >
            <Plus size={14} strokeWidth={2} />
          </button>
        )}
      </div>

      {isOpen && (
        <div className="p-2 flex flex-col gap-1.5">
          {children}
        </div>
      )}
    </div>
  );
}

function DataItem({
  name,
  type,
  value,
  errorCount = 0,
  isFunction = false,
  onClick,
  onDelete,
}: {
  name: string;
  type: string;
  value: string;
  errorCount?: number | undefined;
  isFunction?: boolean | undefined;
  onClick?: (() => void) | undefined;
  onDelete?: (() => void) | undefined;
}) {
  const showValue = value && value !== '—';
  const hasError = errorCount > 0;
  return (
    <div
      className={`flex flex-col group py-1.5 px-2 rounded-md transition-colors border ${onClick ? 'cursor-pointer hover:border-primary/30 border-transparent hover:bg-primary/5' : 'hover:bg-text-primary/5 border-transparent hover:border-border-ide/30'} ${hasError ? 'border-red-500/50 bg-red-500/5' : ''} relative`}
      onClick={onClick}
    >
      <div className={`flex justify-between items-center pr-1 ${showValue ? 'mb-1.5' : ''}`}>
        <div className="flex items-center gap-2 overflow-hidden flex-1">
          <span
            className={`text-[12px] font-mono font-medium ${hasError ? 'text-red-500' : isFunction ? 'text-yellow-600 dark:text-yellow-400' : 'text-primary'} truncate`}
            title={name}
          >
            {name}
          </span>
          <span className="text-[10px] text-text-secondary/60 shrink-0">{type}</span>
          {hasError ? (
            <span className="inline-flex h-[14px] min-w-[14px] items-center justify-center rounded-full border border-red-500/40 bg-red-500/20 px-1 text-[10px] text-red-500">
              {errorCount > 99 ? '99+' : errorCount}
            </span>
          ) : null}
        </div>

        {onDelete && (
          <button
            onClick={(e) => {
              e.stopPropagation();
              onDelete();
            }}
            className="p-1 text-text-secondary/40 hover:text-red-500 opacity-0 group-hover:opacity-100 transition-all rounded hover:bg-red-500/10 ml-2"
            title="删除"
          >
            <Trash2 size={12} strokeWidth={2} />
          </button>
        )}
      </div>
      {showValue && (
        <div className="text-[11px] font-mono text-text-secondary/90 bg-text-primary/[0.02] px-2 py-1 rounded-sm border border-border-ide/30 truncate" title={value}>
          {value}
        </div>
      )}
    </div>
  );
}
