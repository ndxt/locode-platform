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
  Code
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
} from '@shenbi/schema';
import { usePageDebugStore } from '../store/pageDebugStore';
import { useDiagnosticStore } from '../store/diagnosticStore';
import { ExpressionInput } from '@shenbi/expression-input';
import {
  createContextSchemaForKind,
  getContextSchemaSummary,
} from '../context-schema-editor';
import { mergePageContextValueSchemaWithDefaultValue } from './page-context-schema-merge';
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



  const [addingState, setAddingState] = useState(false);
  const [newStateKey, setNewStateKey] = useState('');
  const [newStateDefault, setNewStateDefault] = useState('');
  const [newStateType, setNewStateType] = useState<ContextValueSchemaKind>('string');

  const [addingParam, setAddingParam] = useState(false);
  const [newParamKey, setNewParamKey] = useState('');
  const [newParamDefault, setNewParamDefault] = useState('');
  const [newParamType, setNewParamType] = useState<ContextValueSchemaKind>('string');

  const [addingMethod, setAddingMethod] = useState(false);
  const [newMethodName, setNewMethodName] = useState('');

  const [activeMethodId, setActiveMethodId] = useState<string | null>(null);
  const [activeStateKey, setActiveStateKey] = useState<string | null>(null);
  const [activeParamKey, setActiveParamKey] = useState<string | null>(null);

  const handleOpenOverlay = (type: 'method' | 'state' | 'param', id: string) => {
    setActiveMethodId(type === 'method' ? `method:${id}` : null);
    setActiveStateKey(type === 'state' ? id : null);
    setActiveParamKey(type === 'param' ? id : null);
  };

  const handleCloseOverlay = () => {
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
  const newParamDefaultResult = parseTypedDefaultInput(newParamDefault, newParamType);
  const newStateDefaultResult = parseTypedDefaultInput(newStateDefault, newStateType);

  // Handlers for State CRUD
  const handleAddState = () => {
    if (!newStateKey.trim()) return;
    if (!onPatchSchema) return;
    if (newStateDefaultResult.error) return;

    const key = newStateKey.trim();
    const parsedDefault = newStateDefaultResult.value;

    const inferredSchema = createSchemaForTypedDefault(newStateType, key, parsedDefault);
    onPatchSchema({
      state: {
        ...(schema.state ?? {}),
        [key]: {
          type: newStateType,
          default: parsedDefault,
          schema: inferredSchema,
        },
      },
    });

    setAddingState(false);
    setNewStateKey('');
    setNewStateDefault('');
    setNewStateType('string');
  };

  const handleDeleteState = (key: string) => {
    if (!onPatchSchema) return;
    const newState = { ...(schema.state ?? {}) };
    delete newState[key];
    onPatchSchema({ state: newState });
  };

  const handleAddParam = () => {
    if (!newParamKey.trim()) return;
    if (!onPatchSchema) return;
    if (newParamDefaultResult.error) return;

    const key = newParamKey.trim();
    const parsedDefault = newParamDefaultResult.value;
    const inferredSchema = createSchemaForTypedDefault(newParamType, key, parsedDefault);

    onPatchSchema({
      params: {
        ...(schema.params ?? {}),
        [key]: parsedDefault,
      },
      paramsSchema: {
        ...(schema.paramsSchema ?? {}),
        [key]: inferredSchema,
      },
    });

    setAddingParam(false);
    setNewParamKey('');
    setNewParamDefault('');
    setNewParamType('string');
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
          onAdd={onPatchSchema ? () => setAddingParam(true) : undefined}
        >
          {paramsEntries.length === 0 && !addingParam ? (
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
              {addingParam && (
                <div className="flex flex-col gap-1.5 p-2 bg-text-primary/5 rounded-md border border-primary/30 shadow-inner">
                  <input
                    autoFocus
                    type="text"
                    placeholder={t('pagePanel.paramPlaceholder', { defaultValue: '参数名 (如 projectId)' })}
                    value={newParamKey}
                    onChange={(e) => setNewParamKey(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') handleAddParam();
                      if (e.key === 'Escape') setAddingParam(false);
                    }}
                    className={compactAddFieldInputClass}
                  />
                  <select
                    data-testid="new-param-type"
                    value={newParamType}
                    onChange={(event) => {
                      const nextType = event.target.value as ContextValueSchemaKind;
                      setNewParamType(nextType);
                      if (!newParamDefault.trim()) {
                        setNewParamDefault(defaultInputTextForKind(nextType));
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
                    value={newParamDefault}
                    onChange={(text) => setNewParamDefault(text)}
                    schema={schema}
                    singleLine={true}
                    placeholder={t('pagePanel.defaultValuePlaceholder', { defaultValue: '默认值 (可选，支持JSON)' })}
                    className={compactAddExpressionClass}
                  />
                  {newParamDefaultResult.error ? (
                    <div className="text-[10px] text-danger">{newParamDefaultResult.error}</div>
                  ) : null}
                  <div className="flex gap-1 justify-end mt-1">
                    <button
                      onClick={() => setAddingParam(false)}
                      className="p-1 hover:bg-bg-panel rounded text-text-secondary hover:text-text-primary transition-colors"
                    >
                      <X size={12} strokeWidth={2} />
                    </button>
                    <button
                      data-testid="confirm-add-param"
                      onClick={handleAddParam}
                      disabled={!newParamKey.trim() || Boolean(newParamDefaultResult.error)}
                      className="p-1 hover:bg-primary/20 bg-primary/10 rounded text-primary transition-colors disabled:opacity-50 disabled:pointer-events-none"
                    >
                      <Check size={12} strokeWidth={2} />
                    </button>
                  </div>
                </div>
              )}
            </>
          )}
        </DataGroup>

        {/* State */}
        <DataGroup
          title={t('pagePanel.stateData')}
          icon={<Activity size={14} strokeWidth={1.5} className="text-green-500" />}
          count={stateEntries.length}
          onAdd={onPatchSchema ? () => setAddingState(true) : undefined}
        >
          {stateEntries.length === 0 && !addingState ? (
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
              {addingState && (
                <div className="flex flex-col gap-1.5 p-2 bg-text-primary/5 rounded-md border border-primary/30 shadow-inner">
                  <input
                    autoFocus
                    type="text"
                    placeholder={t('pagePanel.statePlaceholder', { defaultValue: '变量名 (如 modalVisible)' })}
                    value={newStateKey}
                    onChange={(e) => setNewStateKey(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') handleAddState();
                      if (e.key === 'Escape') setAddingState(false);
                    }}
                    className={compactAddFieldInputClass}
                  />
                  <select
                    data-testid="new-state-type"
                    value={newStateType}
                    onChange={(event) => {
                      const nextType = event.target.value as ContextValueSchemaKind;
                      setNewStateType(nextType);
                      if (!newStateDefault.trim()) {
                        setNewStateDefault(defaultInputTextForKind(nextType));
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
                    value={newStateDefault}
                    onChange={(text) => setNewStateDefault(text)}
                    schema={schema}
                    singleLine={true}
                    placeholder={t('pagePanel.defaultValuePlaceholder', { defaultValue: '默认值 (可选，支持JSON)' })}
                    className={compactAddExpressionClass}
                  />
                  {newStateDefaultResult.error ? (
                    <div className="text-[10px] text-danger">{newStateDefaultResult.error}</div>
                  ) : null}
                  <div className="flex gap-1 justify-end mt-1">
                    <button
                      onClick={() => setAddingState(false)}
                      className="p-1 hover:bg-bg-panel rounded text-text-secondary hover:text-text-primary transition-colors"
                    >
                      <X size={12} strokeWidth={2} />
                    </button>
                    <button
                      data-testid="confirm-add-state"
                      onClick={handleAddState}
                      disabled={!newStateKey.trim() || Boolean(newStateDefaultResult.error)}
                      className="p-1 hover:bg-primary/20 bg-primary/10 rounded text-primary transition-colors disabled:opacity-50 disabled:pointer-events-none"
                    >
                      <Check size={12} strokeWidth={2} />
                    </button>
                  </div>
                </div>
              )}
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
      {(activeMethodId || activeStateKey || activeParamKey) && (
        <PanelSidecarPortal
          testId="page-context-detail-panel"
          width={activeMethodId ? 'min(760px, calc(100vw - 360px))' : '360px'}
          maxWidth="calc(100vw - 280px)"
        >
          {activeMethodId ? (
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
