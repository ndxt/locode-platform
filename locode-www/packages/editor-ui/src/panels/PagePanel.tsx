import React, { useState, useRef, useEffect, useCallback } from 'react';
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

const EDITABLE_CONTEXT_KINDS: ContextValueSchemaKind[] = [
  'string',
  'number',
  'boolean',
  'object',
  'array',
  'any',
];

function isEditableContextKind(kind: string): kind is ContextValueSchemaKind {
  return EDITABLE_CONTEXT_KINDS.includes(kind as ContextValueSchemaKind);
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

function createManualSchema(kind: string, id: string): ContextValueSchema | undefined {
  return isEditableContextKind(kind)
    ? {
        kind,
        source: { type: 'manual', id },
      }
    : undefined;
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

  const [addingParam, setAddingParam] = useState(false);
  const [newParamKey, setNewParamKey] = useState('');
  const [newParamDefault, setNewParamDefault] = useState('');

  const [addingMethod, setAddingMethod] = useState(false);
  const [newMethodName, setNewMethodName] = useState('');

  const [activeMethodId, setActiveMethodId] = useState<string | null>(null);
  const [activeStateKey, setActiveStateKey] = useState<string | null>(null);
  const [activeParamKey, setActiveParamKey] = useState<string | null>(null);

  const containerRef = useRef<HTMLDivElement>(null);
  const [overlayStyle, setOverlayStyle] = useState({ left: 312, top: 0, bottom: 0 });

  const handleOpenOverlay = (type: 'method' | 'state' | 'param', id: string) => {
    if (containerRef.current) {
      const rect = containerRef.current.getBoundingClientRect();
      // To align with the top of the Sidebar (including its tabs), we find the parent container.
      const sidebarContainer = containerRef.current.closest('[data-shenbi-shortcut-area="sidebar"]');
      const targetRect = sidebarContainer ? sidebarContainer.getBoundingClientRect() : rect;

      setOverlayStyle({
        left: targetRect.right,
        top: Math.max(0, targetRect.top),
        bottom: Math.max(0, window.innerHeight - targetRect.bottom)
      });
    }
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

  // Handlers for State CRUD
  const handleAddState = () => {
    if (!newStateKey.trim()) return;
    if (!onPatchSchema) return;

    const parsedDefault = parseDefaultInput(newStateDefault, 'state');

    const inferredType = Array.isArray(parsedDefault)
      ? 'array'
      : typeof parsedDefault === 'object' && parsedDefault !== null
        ? 'object'
        : typeof parsedDefault;
    const inferredSchema = inferContextValueSchemaFromValue(parsedDefault, {
      type: 'default-value',
      id: newStateKey.trim(),
    });
    onPatchSchema({
      state: {
        ...(schema.state ?? {}),
        [newStateKey.trim()]: {
          type: inferredType,
          default: parsedDefault,
          schema: inferredSchema,
        },
      },
    });

    setAddingState(false);
    setNewStateKey('');
    setNewStateDefault('');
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

    const key = newParamKey.trim();
    const parsedDefault = parseDefaultInput(newParamDefault, 'param');
    const inferredSchema = inferContextValueSchemaFromValue(parsedDefault, {
      type: 'default-value',
      id: key,
    });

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
    <div ref={containerRef} className="flex flex-col h-full bg-bg-sidebar text-text-primary overflow-y-auto w-full relative">
      <div className="flex-1 p-3 flex flex-col gap-3 min-h-max">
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
                    className="w-full bg-bg-panel border border-border-ide rounded-sm px-2 py-1 text-[11px] outline-none focus:border-primary/50"
                  />
                  <ExpressionInput
                    value={newParamDefault}
                    onChange={(text) => setNewParamDefault(text)}
                    schema={schema}
                    singleLine={true}
                    placeholder={t('pagePanel.defaultValuePlaceholder', { defaultValue: '默认值 (可选，支持JSON)' })}
                    className="w-full"
                  />
                  <div className="flex gap-1 justify-end mt-1">
                    <button
                      onClick={() => setAddingParam(false)}
                      className="p-1 hover:bg-bg-panel rounded text-text-secondary hover:text-text-primary transition-colors"
                    >
                      <X size={12} strokeWidth={2} />
                    </button>
                    <button
                      onClick={handleAddParam}
                      disabled={!newParamKey.trim()}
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
                    className="w-full bg-bg-panel border border-border-ide rounded-sm px-2 py-1 text-[11px] outline-none focus:border-primary/50"
                  />
                  <ExpressionInput
                    value={newStateDefault}
                    onChange={(text) => setNewStateDefault(text)}
                    schema={schema}
                    singleLine={true}
                    placeholder={t('pagePanel.defaultValuePlaceholder', { defaultValue: '默认值 (可选，支持JSON)' })}
                    className="w-full"
                  />
                  <div className="flex gap-1 justify-end mt-1">
                    <button
                      onClick={() => setAddingState(false)}
                      className="p-1 hover:bg-bg-panel rounded text-text-secondary hover:text-text-primary transition-colors"
                    >
                      <X size={12} strokeWidth={2} />
                    </button>
                    <button
                      onClick={handleAddState}
                      disabled={!newStateKey.trim()}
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
        <div
          className="fixed z-[9999] bg-bg-panel border-l border-r border-border-ide/60 dark:border-white/10 shadow-[8px_0_24px_rgba(0,0,0,0.15)] dark:shadow-[-8px_0_32px_rgba(0,0,0,0.6)] flex flex-col animate-in slide-in-from-left-4 duration-200"
          style={{
            left: `${overlayStyle.left}px`,
            top: `${overlayStyle.top}px`,
            bottom: `${overlayStyle.bottom}px`,
            width: activeMethodId ? '760px' : '360px',
            maxWidth: `calc(100vw - ${overlayStyle.left}px)`
          }}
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
        </div>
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
  const [localType, setLocalType] = useState(() => {
    if (type === 'state') {
      return getStateContextSchema(def as StateFieldDef | undefined).kind;
    }
    return getParamContextSchema(schema, name, def).kind;
  });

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

  // Auto-save only when user actually modifies values (not on initial mount)
  useEffect(() => {
    if (!onPatchSchemaRef.current || !dirtyRef.current) return;
    const finalValue = parseDefaultInput(localDefault, type);

    const timer = setTimeout(() => {
      const currentSchema = schemaRef.current;
      const patch = onPatchSchemaRef.current;
      if (!patch) return;
      const nextContextSchema = mergeContextValueSchema(
        createManualSchema(localType, name),
        inferContextValueSchemaFromValue(finalValue, { type: 'default-value', id: name }),
      );
      if (type === 'state') {
        patch({
          state: {
            ...currentSchema.state,
            [name]: {
              ...((currentSchema.state?.[name] as StateFieldDef) || {}),
              type: localType,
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
    }, 400);
    return () => clearTimeout(timer);
  }, [localDefault, localType, name, type]);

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

      <div className="flex-1 overflow-y-auto p-4 flex flex-col gap-4">
        <div className="flex flex-col gap-1.5">
          <label className="text-[11px] font-medium text-text-secondary">Data Type</label>
          <select
            value={localType}
            onChange={(e) => {
              dirtyRef.current = true;
              setLocalType(e.target.value as ContextValueSchemaKind);
            }}
            className="bg-bg-sidebar border border-border-ide rounded px-2 py-1.5 text-[12px] outline-none focus:border-primary"
          >
            <option value="string">String</option>
            <option value="number">Number</option>
            <option value="boolean">Boolean</option>
            <option value="object">Object (JSON)</option>
            <option value="array">Array (JSON)</option>
            <option value="any">Any</option>
          </select>
        </div>

        <div className="flex-1 flex flex-col gap-1.5 min-h-[200px]">
          <label className="text-[11px] font-medium text-text-secondary">Default Value</label>
          <ExpressionInput
            value={localDefault}
            onChange={(text) => { dirtyRef.current = true; setLocalDefault(text); }}
            schema={schema}
            singleLine={false}
            placeholder="Enter default value..."
            debounceMs={300}
            className="flex-1"
          />
        </div>
      </div>
    </div>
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
    <div className="border border-border-ide/40 rounded-md bg-text-primary/[0.01] overflow-hidden">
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
