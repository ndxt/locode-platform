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
  Search,
  Pencil,
  Component,
  Braces,
} from 'lucide-react';
const LogicOverlay = React.lazy(() =>
  import('@shenbi/editor-plugin-logic-flow').then((m) => ({ default: m.LogicOverlay })),
);
import { useTranslation } from '@shenbi/i18n';
import {
  cloneContextValueSchema,
  inferContextSchemaFromType,
  inferContextValueSchemaFromValue,
  mergeContextValueSchema,
  type ContextSchemaSource,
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
import { createContextSchemaForKind, getContextSchemaSummary } from '../context-schema-editor';
import { mergePageContextValueSchemaWithDefaultValue } from './page-context-schema-merge';
import { createTableStateContextPreset } from './page-context-schema-presets';
import { countContextReferences } from './context-reference-count';
import { PageContextSchemaTreeEditor } from './PageContextSchemaTreeEditor';
import {
  ContextSchemaTypeSelect,
  ContextTypePicker,
  METADATA_OBJECT_TYPE_VALUE,
  getHostCommandExecute,
  getSchemaTypePickerValue,
  type ContextSchemaTypeValue,
} from './ContextMetadataSchemaPicker';
import { StatePresetTemplatePicker } from './StatePresetTemplatePicker';
import type { StatePresetBuildResult } from '@shenbi/schema';
import { BUILTIN_STATE_PRESETS } from '@shenbi/schema';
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
    return Number.isFinite(value) ? { value } : { value: 0, error: '请输入有效数字' };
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
  return mergeContextValueSchema(def?.schema, inferContextSchemaFromType(def?.type, def?.default));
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

const GLOBAL_TYPE_SOURCE_TYPES = new Set<ContextSchemaSource['type']>([
  'metadata-table',
  'gateway-node',
  'request',
  'api-return',
  'component',
]);

function getTypeRefSourceLabel(schema: ContextValueSchema): string {
  switch (schema.typeRef?.kind) {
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

function getTypeRefDisplayLabel(schema: ContextValueSchema): string {
  return (
    schema.typeRef?.label ??
    schema.source?.label ??
    schema.typeRef?.id ??
    schema.source?.id ??
    '未命名类型'
  );
}

function shouldDetachGlobalSource(source: ContextSchemaSource | undefined): boolean {
  return Boolean(source && GLOBAL_TYPE_SOURCE_TYPES.has(source.type));
}

function createDetachedSchemaSource(rootId: string, path: readonly string[]): ContextSchemaSource {
  return {
    type: 'manual',
    id: path.length > 0 ? `${rootId}.${path.join('.')}` : rootId,
  };
}

function detachContextSchemaFromTypeRef(
  schema: ContextValueSchema,
  rootId: string,
  path: readonly string[] = [],
): ContextValueSchema {
  const next = cloneContextValueSchema(schema);
  if (next.typeRef) {
    delete next.typeRef;
  }
  if (path.length === 0 || shouldDetachGlobalSource(next.source)) {
    next.source = createDetachedSchemaSource(rootId, path);
  }
  if (next.kind === 'object' && next.properties) {
    next.properties = Object.fromEntries(
      Object.entries(next.properties).map(([key, child]) => [
        key,
        detachContextSchemaFromTypeRef(child, rootId, [...path, key]),
      ]),
    );
  }
  if (next.kind === 'array' && next.items) {
    next.items = detachContextSchemaFromTypeRef(next.items, rootId, [...path, '[]']);
  }
  if (next.oneOf) {
    next.oneOf = next.oneOf.map((option, index) =>
      detachContextSchemaFromTypeRef(option, rootId, [...path, `oneOf${index}`]),
    );
  }
  return next;
}

type ContextCreateTarget = 'state' | 'param';

function formatMethodIo(method: MethodDef): string {
  const paramsCount = new Set([...(method.params ?? []), ...Object.keys(method.paramSchema ?? {})])
    .size;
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
  const [searchQuery, setSearchQuery] = useState('');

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

  const handleQueryBreakpoint = useCallback(
    (actionKey: string) => {
      return Boolean(breakpointMap[actionKey]);
    },
    [breakpointMap],
  );

  const handleToggleBreakpoint = useCallback(
    (actionKey: string) => {
      toggleBreakpoint(debugFileId, actionKey);
    },
    [debugFileId, toggleBreakpoint],
  );

  if (!schema) {
    return (
      <div className="flex flex-col h-full bg-bg-sidebar text-text-primary items-center justify-center p-6">
        <span className="text-[12px] text-text-secondary/70 text-center leading-relaxed">
          {t('pagePanel.noSchema', { defaultValue: '当前文件不是页面类型，无法展示页面数据。' })}
        </span>
      </div>
    );
  }

  const searchLower = searchQuery.trim().toLowerCase();
  const filterEntry = ([name]: [string, unknown]) =>
    !searchLower || name.toLowerCase().includes(searchLower);

  const paramsEntries = sortEntriesByKey(Object.entries(schema.params ?? {})).filter(filterEntry);
  const stateEntries = sortEntriesByKey(Object.entries(schema.state ?? {})).filter(filterEntry);
  const computedEntries = sortEntriesByKey(Object.entries(schema.computed ?? {})).filter(
    filterEntry,
  );
  const dataSourceEntries = sortEntriesByKey(Object.entries(schema.dataSources ?? {})).filter(
    filterEntry,
  );
  const syncToUrlEntries = [...(schema.syncToUrl ?? [])]
    .sort((a, b) => {
      const ak = String((a as SyncToUrlDef).stateKey ?? '');
      const bk = String((b as SyncToUrlDef).stateKey ?? '');
      return ak.localeCompare(bk);
    })
    .filter(
      (def) =>
        !searchLower ||
        String((def as SyncToUrlDef).stateKey ?? '')
          .toLowerCase()
          .includes(searchLower),
    );
  const methodEntries = sortEntriesByKey(Object.entries(schema.methods ?? {})).filter(filterEntry);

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
    <div className="h-full min-h-0 w-full overflow-visible bg-bg-sidebar text-text-primary flex flex-col">
      {/* Search bar */}
      <div className="shrink-0 px-3 pt-3 pb-1">
        <div className="relative">
          <Search
            size={12}
            className="absolute left-2 top-1/2 -translate-y-1/2 text-text-secondary/50"
          />
          <input
            type="text"
            data-testid="page-context-search"
            placeholder="搜索变量..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="w-full rounded border border-border-ide/50 bg-bg-panel pl-7 pr-2 py-1.5 text-[11px] outline-none placeholder:text-text-secondary/40 focus:border-primary/40"
          />
          {searchQuery ? (
            <button
              type="button"
              onClick={() => setSearchQuery('')}
              className="absolute right-1.5 top-1/2 -translate-y-1/2 rounded p-0.5 text-text-secondary/40 hover:text-text-primary"
            >
              <X size={10} />
            </button>
          ) : null}
        </div>
      </div>

      <div
        data-testid="page-context-list-scroll"
        className="min-h-0 flex-1 overflow-y-scroll px-3 pb-3 pt-1 pr-2 flex flex-col gap-3 [scrollbar-gutter:stable]"
      >
        {/* Params */}
        <DataGroup
          title={t('pagePanel.params', { defaultValue: '页面参数 (Params)' })}
          icon={<Database size={14} strokeWidth={1.5} className="text-primary" />}
          count={paramsEntries.length}
          onAdd={onPatchSchema ? () => handleOpenCreateOverlay('param') : undefined}
        >
          {paramsEntries.length === 0 ? (
            <EmptyHint
              text={t('pagePanel.empty', {
                category: t('pagePanel.params'),
                defaultValue: '暂无页面参数',
              })}
            />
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
                  refCount={countContextReferences(schema, name, 'param')}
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
            <EmptyHint
              text={t('pagePanel.empty', {
                category: t('pagePanel.stateData'),
                defaultValue: '暂无状态数据',
              })}
            />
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
                  refCount={countContextReferences(schema, name, 'state')}
                />
              ))}
            </>
          )}
        </DataGroup>

        {/* Methods / Actions */}
        <DataGroup
          title={t('pagePanel.methods', { defaultValue: '页面动作 (Methods)' })}
          icon={
            <Code size={14} strokeWidth={1.5} className="text-yellow-600 dark:text-yellow-400" />
          }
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
                    refCount={countContextReferences(schema, name, 'method')}
                  />
                </div>
              ))}
              {addingMethod && (
                <div className="flex flex-col gap-1.5 p-2 bg-text-primary/5 rounded-md border border-primary/30 shadow-inner mb-1">
                  <input
                    autoFocus
                    type="text"
                    placeholder={t('pagePanel.methodPlaceholder', {
                      defaultValue: '方法名 (如 onSubmit)',
                    })}
                    value={newMethodName}
                    onChange={(e) => setNewMethodName(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') handleAddMethod();
                      if (e.key === 'Escape') setAddingMethod(false);
                    }}
                    className="w-full bg-bg-panel border border-border-ide rounded-sm px-2 py-1 text-[11px] outline-none focus:border-primary/50"
                  />
                  <div className="flex gap-1 justify-end mt-1">
                    <button
                      onClick={() => setAddingMethod(false)}
                      className="p-1 hover:bg-bg-panel rounded text-text-secondary hover:text-text-primary transition-colors"
                    >
                      <X size={12} strokeWidth={2} />
                    </button>
                    <button
                      onClick={handleAddMethod}
                      disabled={!newMethodName.trim()}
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
          resizeKey={
            activeMethodId
              ? 'page-context-method'
              : createTarget
                ? 'page-context-create'
                : 'page-context-variable'
          }
          defaultResizeWidth={activeMethodId ? 760 : createTarget ? 420 : 360}
          minResizeWidth={activeMethodId ? 560 : 320}
          maxResizeWidth={1100}
          width={
            activeMethodId ? 'min(760px, calc(100vw - 360px))' : createTarget ? '420px' : '360px'
          }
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
            <React.Suspense
              fallback={
                <div className="flex h-full items-center justify-center text-[12px] text-text-secondary/50">
                  加载逻辑流面板中...
                </div>
              }
            >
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
              pluginContext={pluginContext}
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

type CreateMode = 'custom' | 'template';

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
  const [name, setName] = useState('');
  // Mode: custom variable vs component state template
  const [createMode, setCreateMode] = useState<CreateMode>('custom');

  // --- Custom mode state ---
  const [selectedType, setSelectedType] = useState<ContextSchemaTypeValue>('string');
  const [manualDefault, setManualDefault] = useState('');
  const [metadataSchema, setMetadataSchema] = useState<ContextValueSchema | null>(null);

  // --- Template mode state ---
  const [templateResult, setTemplateResult] = useState<StatePresetBuildResult | null>(null);

  const executeCommand = getHostCommandExecute(pluginContext);
  const metadataTypeSelected =
    createMode === 'custom' && selectedType === METADATA_OBJECT_TYPE_VALUE;
  const manualType: ContextValueSchemaKind = metadataTypeSelected
    ? 'object'
    : (selectedType as ContextValueSchemaKind);
  const manualDefaultResult = parseTypedDefaultInput(manualDefault, manualType);
  const nameKey = name.trim();
  const existingNames = target === 'state' ? (schema.state ?? {}) : (schema.params ?? {});
  const duplicateName = Boolean(
    nameKey && Object.prototype.hasOwnProperty.call(existingNames, nameKey),
  );

  useEffect(() => {
    if (!metadataTypeSelected) {
      setMetadataSchema(null);
    }
  }, [metadataTypeSelected]);

  const handleSubmit = () => {
    if (!onPatchSchema || !nameKey || duplicateName) return;

    // --- Template mode submit ---
    if (createMode === 'template') {
      if (!templateResult) return;
      if (target === 'state') {
        onPatchSchema({
          state: {
            ...(schema.state ?? {}),
            [nameKey]: {
              type: 'object',
              default: templateResult.defaultValue,
              schema: templateResult.schema,
            },
          },
        });
      } else {
        onPatchSchema({
          params: {
            ...(schema.params ?? {}),
            [nameKey]: templateResult.defaultValue,
          },
          paramsSchema: {
            ...(schema.paramsSchema ?? {}),
            [nameKey]: templateResult.schema,
          },
        });
      }
      onClose();
      return;
    }

    // --- Custom mode submit ---
    if (!metadataTypeSelected) {
      if (manualDefaultResult.error) return;
      const parsedDefault = manualDefaultResult.value;
      const inferredSchema = createSchemaForTypedDefault(manualType, nameKey, parsedDefault);
      if (target === 'state') {
        onPatchSchema({
          state: {
            ...(schema.state ?? {}),
            [nameKey]: {
              type: selectedType,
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

    // Custom mode with metadata object type
    if (!metadataSchema) {
      return;
    }
    if (target === 'state') {
      onPatchSchema({
        state: {
          ...(schema.state ?? {}),
          [nameKey]: {
            type: 'object',
            default: {},
            schema: metadataSchema,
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
          [nameKey]: metadataSchema,
        },
      });
    }
    onClose();
  };

  const submitDisabled =
    !nameKey ||
    duplicateName ||
    (createMode === 'template'
      ? !templateResult
      : metadataTypeSelected
        ? !metadataSchema
        : Boolean(manualDefaultResult.error));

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
        {/* Name input */}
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
            <div className="text-[10px] text-danger">
              已存在同名 {target === 'state' ? 'State' : 'Param'}
            </div>
          ) : null}
        </div>

        {/* Create mode selector */}
        <div className="flex flex-col gap-1.5">
          <label className="text-[11px] font-medium text-text-secondary">创建模式</label>
          <div className="flex gap-1.5">
            <button
              type="button"
              data-testid="create-mode-custom"
              onClick={() => setCreateMode('custom')}
              className={[
                'flex-1 rounded border px-2 py-1.5 text-[11px] font-medium transition-colors',
                createMode === 'custom'
                  ? 'border-primary/40 bg-primary/10 text-primary'
                  : 'border-border-ide/60 bg-bg-sidebar/30 text-text-secondary hover:border-primary/20',
              ].join(' ')}
              style={{ fontSize: 11 }}
            >
              <div className="flex items-center justify-center gap-1.5">
                <Code size={13} />
                <span>自定义变量</span>
              </div>
            </button>
            {target === 'state' ? (
              <button
                type="button"
                data-testid="create-mode-template"
                onClick={() => setCreateMode('template')}
                className={[
                  'flex-1 rounded border px-2 py-1.5 text-[11px] font-medium transition-colors',
                  createMode === 'template'
                    ? 'border-primary/40 bg-primary/10 text-primary'
                    : 'border-border-ide/60 bg-bg-sidebar/30 text-text-secondary hover:border-primary/20',
                ].join(' ')}
                style={{ fontSize: 11 }}
              >
                <div className="flex items-center justify-center gap-1.5">
                  <Component size={13} />
                  <span>组件状态模板</span>
                </div>
              </button>
            ) : null}
          </div>
        </div>

        {/* Custom mode content */}
        {createMode === 'custom' ? (
          <>
            <div className="flex flex-col gap-1.5">
              <label className="text-[11px] font-medium text-text-secondary">Data Type</label>
              <ContextSchemaTypeSelect
                testId="page-context-create-type"
                value={selectedType}
                onChange={(nextType) => {
                  setSelectedType(nextType);
                  if (nextType !== METADATA_OBJECT_TYPE_VALUE && !manualDefault.trim()) {
                    setManualDefault(defaultInputTextForKind(nextType));
                  }
                }}
                className={compactAddFieldInputClass}
              />
            </div>

            {!metadataTypeSelected ? (
              <div className="flex flex-col gap-2">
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
                <ContextTypePicker
                  executeCommand={executeCommand}
                  pluginContext={pluginContext}
                  onSchemaChange={setMetadataSchema}
                  testIdPrefix="page-context-create-metadata"
                />
              </div>
            )}
          </>
        ) : null}

        {/* Template mode content */}
        {createMode === 'template' ? (
          <StatePresetTemplatePicker
            executeCommand={executeCommand}
            pluginContext={pluginContext}
            onResultChange={setTemplateResult}
            testIdPrefix="page-context-create-preset"
          />
        ) : null}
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
  pluginContext,
  onClose,
}: {
  type: 'state' | 'param';
  name: string;
  schema: PageSchema;
  onPatchSchema?: ((patch: Partial<PageSchema>) => void) | undefined;
  pluginContext?: any | undefined;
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
  const [metadataTypePicking, setMetadataTypePicking] = useState(false);
  const [pendingMetadataSchema, setPendingMetadataSchema] = useState<ContextValueSchema | null>(
    null,
  );
  const executeCommand = getHostCommandExecute(pluginContext);
  const schemaHasTypeRef = Boolean(localSchema.typeRef);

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
              },
            },
          });
        } else {
          patch({
            params: {
              ...currentSchema.params,
              [name]: finalValue,
            },
            paramsSchema: {
              ...currentSchema.paramsSchema,
              [name]: nextContextSchema,
            },
          });
        }
      }

      return nextContextSchema;
    },
    [name, type],
  );

  const handleApplyMetadataType = () => {
    if (!pendingMetadataSchema) {
      return;
    }
    const objectDefaultResult = parseTypedDefaultInput(localDefault, 'object');
    const finalValue = objectDefaultResult.error ? {} : objectDefaultResult.value;
    if (objectDefaultResult.error) {
      setLocalDefault('{}');
    }
    const nextContextSchema = commitContextValue(pendingMetadataSchema, finalValue);
    dirtyRef.current = false;
    setMetadataTypePicking(false);
    setPendingMetadataSchema(null);
    setSchemaEditing(false);
    setLocalSchema(cloneContextValueSchema(nextContextSchema));
    setSchemaDraft(cloneContextValueSchema(nextContextSchema));
  };

  const handleDetachSchemaTypeRef = () => {
    if (!localSchema.typeRef) {
      return;
    }
    if (localDefaultResult.error) {
      setDefaultValueOpen(true);
      return;
    }

    const detachedSchema = detachContextSchemaFromTypeRef(localSchema, name);
    const nextContextSchema = commitContextValue(detachedSchema, localDefaultResult.value);
    dirtyRef.current = false;
    setMetadataTypePicking(false);
    setPendingMetadataSchema(null);
    setSchemaOpen(true);
    setSchemaEditing(true);
    setLocalSchema(cloneContextValueSchema(nextContextSchema));
    setSchemaDraft(cloneContextValueSchema(nextContextSchema));
  };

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
  }, [
    commitContextValue,
    localDefault,
    localDefaultResult.error,
    localDefaultResult.value,
    localSchema,
  ]);

  return (
    <div className="flex flex-col h-full bg-bg-panel border-l border-border-ide">
      <VariableEditorHeader
        name={name}
        type={type}
        schema={schema}
        onPatchSchema={onPatchSchema}
        onClose={onClose}
      />

      <div className="flex-1 overflow-y-auto p-3 flex flex-col gap-3 text-[11px]">
        <div className="flex flex-col gap-1.5">
          <label className="text-[11px] font-medium text-text-secondary">Data Type</label>
          <ContextSchemaTypeSelect
            testId="page-context-data-type-select"
            value={
              metadataTypePicking
                ? METADATA_OBJECT_TYPE_VALUE
                : getSchemaTypePickerValue(localSchema)
            }
            onChange={(nextType) => {
              if (nextType === METADATA_OBJECT_TYPE_VALUE) {
                setMetadataTypePicking(true);
                setPendingMetadataSchema(null);
                return;
              }
              const nextSchema = createContextSchemaForKind(nextType, { type: 'manual', id: name });
              setMetadataTypePicking(false);
              setPendingMetadataSchema(null);
              dirtyRef.current = true;
              setSchemaEditing(false);
              setSchemaDraft(cloneContextValueSchema(nextSchema));
              setLocalSchema(nextSchema);
            }}
            className="h-[30px] bg-bg-sidebar border border-border-ide rounded px-2 py-1 text-[11px] leading-4 outline-none focus:border-primary"
          />
          <SchemaSourceBadge schema={localSchema} />
          {metadataTypePicking ? (
            <div className="flex min-h-0 flex-col gap-2 rounded border border-border-ide/60 bg-bg-sidebar/30 p-2">
              <ContextTypePicker
                executeCommand={executeCommand}
                pluginContext={pluginContext}
                onSchemaChange={setPendingMetadataSchema}
                testIdPrefix="page-context-editor-metadata"
                fieldListClassName="max-h-[220px] min-h-[120px]"
              />
              <div className="flex justify-end gap-1">
                <button
                  type="button"
                  onClick={() => {
                    setMetadataTypePicking(false);
                    setPendingMetadataSchema(null);
                  }}
                  className="rounded px-2 py-1 text-[11px] text-text-secondary hover:bg-text-primary/5"
                  style={{ fontSize: 11 }}
                >
                  取消
                </button>
                <button
                  type="button"
                  data-testid="page-context-editor-metadata-apply"
                  onClick={handleApplyMetadataType}
                  disabled={!pendingMetadataSchema}
                  className="rounded bg-primary/10 px-2 py-1 text-[11px] text-primary disabled:opacity-50"
                  style={{ fontSize: 11 }}
                >
                  应用全局类型
                </button>
              </div>
            </div>
          ) : null}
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
              onChange={(text) => {
                dirtyRef.current = true;
                setLocalDefault(text);
              }}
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
          onToggle={() => {
            setSchemaOpen((current) => {
              const next = !current;
              // Auto-enter edit mode for custom schemas. Global type refs stay read-only.
              if (next && onPatchSchema && !schemaEditing && !schemaHasTypeRef) {
                setSchemaDraft(cloneContextValueSchema(localSchema));
                setSchemaEditing(true);
              }
              return next;
            });
          }}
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
            ) : schemaHasTypeRef ? (
              onPatchSchema ? (
                <button
                  type="button"
                  data-testid="page-context-schema-detach"
                  onClick={(event) => {
                    event.stopPropagation();
                    handleDetachSchemaTypeRef();
                  }}
                  className="rounded px-1.5 py-0.5 text-[11px] text-primary hover:bg-primary/10"
                >
                  转为自定义结构
                </button>
              ) : null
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
            pluginContext={pluginContext}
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
          <span className="min-w-0 flex-1 text-[11px] font-medium text-text-secondary">
            {title}
          </span>
          {summary ? (
            <span
              className="max-w-[160px] truncate text-[10px] text-text-secondary/70"
              title={summary}
            >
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
  return <div className="text-[11px] text-text-secondary/60 italic px-2 py-2">{text}</div>;
}

/**
 * Shows a small badge indicating the origin of the schema —
 * e.g. "组件模板: 表格状态 (Table)" or "元数据表: employee".
 */
function SchemaSourceBadge({ schema }: { schema: ContextValueSchema }) {
  const source = schema.source;
  if (schema.typeRef) {
    const label = getTypeRefDisplayLabel(schema);
    return (
      <div
        data-testid="schema-source-badge"
        className="flex items-center gap-1.5 rounded bg-primary/10 px-2 py-1 text-[10px] text-primary"
      >
        <span className="flex items-center gap-1 shrink-0 font-medium">
          <Link size={12} />
          <span>全局类型</span>
        </span>
        <span className="shrink-0 text-primary/70">{getTypeRefSourceLabel(schema)}</span>
        <span className="truncate text-primary/80">{label}</span>
      </div>
    );
  }

  if (!source) return null;

  if (source.type === 'component') {
    // Try to match a built-in template by id
    const template = BUILTIN_STATE_PRESETS.find((t) => t.id === source.id);
    const label = template?.label ?? source.label ?? source.id;
    return (
      <div
        data-testid="schema-source-badge"
        className="flex items-center gap-1.5 rounded bg-blue-500/10 px-2 py-1 text-[10px] text-blue-600 dark:text-blue-400"
      >
        <span className="flex items-center gap-1 shrink-0 font-medium">
          <Component size={12} />
          <span>组件模板</span>
        </span>
        <span className="truncate text-blue-500/80">{label}</span>
      </div>
    );
  }

  if (source.type === 'metadata-table') {
    const label = source.label ?? source.id;
    return (
      <div
        data-testid="schema-source-badge"
        className="flex items-center gap-1.5 rounded bg-green-500/10 px-2 py-1 text-[10px] text-green-600 dark:text-green-400"
      >
        <span className="flex items-center gap-1 shrink-0 font-medium">
          <Database size={12} />
          <span>元数据表</span>
        </span>
        <span className="truncate text-green-500/80">{label}</span>
      </div>
    );
  }

  return null;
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

      {isOpen && <div className="p-2 flex flex-col gap-1.5">{children}</div>}
    </div>
  );
}

function DataItem({
  name,
  type,
  value,
  errorCount = 0,
  isFunction = false,
  refCount = 0,
  onClick,
  onDelete,
}: {
  name: string;
  type: string;
  value: string;
  errorCount?: number | undefined;
  isFunction?: boolean | undefined;
  refCount?: number | undefined;
  onClick?: (() => void) | undefined;
  onDelete?: (() => void) | undefined;
}) {
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const showValue = value && value !== '—';
  const hasError = errorCount > 0;
  return (
    <div
      className={`flex flex-col group py-1.5 px-2 rounded-md transition-colors border ${onClick ? 'cursor-pointer hover:border-primary/30 border-transparent hover:bg-primary/5' : 'hover:bg-text-primary/5 border-transparent hover:border-border-ide/30'} ${hasError ? 'border-red-500/50 bg-red-500/5' : ''} relative`}
      onClick={confirmingDelete ? undefined : onClick}
    >
      <div
        className={`flex justify-between items-center pr-1 ${showValue && !confirmingDelete ? 'mb-1.5' : ''}`}
      >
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

        {onDelete && !confirmingDelete && (
          <button
            onClick={(e) => {
              e.stopPropagation();
              setConfirmingDelete(true);
            }}
            className="p-1 text-text-secondary/40 hover:text-red-500 opacity-0 group-hover:opacity-100 transition-all rounded hover:bg-red-500/10 ml-2"
            title="删除"
          >
            <Trash2 size={12} strokeWidth={2} />
          </button>
        )}
      </div>

      {/* Delete confirmation */}
      {confirmingDelete ? (
        <div className="mt-1 flex flex-col gap-1.5 rounded border border-red-500/30 bg-red-500/5 px-2 py-1.5">
          <div className="text-[11px] font-sans leading-relaxed text-red-600 dark:text-red-400">
            确认删除 <span className="font-mono font-semibold">{name}</span>？
            {refCount > 0 ? (
              <span className="ml-1 font-semibold">当前文件中有 {refCount} 处引用。</span>
            ) : (
              <span className="ml-1 text-text-secondary/70">（无引用）</span>
            )}
          </div>
          <div className="flex justify-end gap-1.5 mt-0.5">
            <button
              type="button"
              data-testid={`cancel-delete-${name}`}
              onClick={(e) => {
                e.stopPropagation();
                setConfirmingDelete(false);
              }}
              className="rounded px-2 py-1 font-sans text-text-secondary hover:bg-text-primary/5 transition-colors leading-none"
              style={{ fontSize: 11 }}
            >
              取消
            </button>
            <button
              type="button"
              data-testid={`confirm-delete-${name}`}
              onClick={(e) => {
                e.stopPropagation();
                onDelete!();
              }}
              className="rounded bg-red-500/10 px-2 py-1 font-sans font-medium text-red-600 dark:text-red-400 hover:bg-red-500/20 transition-colors leading-none"
              style={{ fontSize: 11 }}
            >
              {refCount > 0 ? `删除 (${refCount} 引用)` : '删除'}
            </button>
          </div>
        </div>
      ) : null}

      {showValue && !confirmingDelete && (
        <div
          className="text-[11px] font-mono text-text-secondary/90 bg-text-primary/[0.02] px-2 py-1 rounded-sm border border-border-ide/30 truncate"
          title={value}
        >
          {value}
        </div>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Variable Editor Header with Inline Rename
// ---------------------------------------------------------------------------

function VariableEditorHeader({
  name,
  type,
  schema,
  onPatchSchema,
  onClose,
}: {
  name: string;
  type: 'state' | 'param';
  schema: PageSchema;
  onPatchSchema?: ((patch: Partial<PageSchema>) => void) | undefined;
  onClose: () => void;
}) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(name);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (editing && inputRef.current) {
      inputRef.current.focus();
      inputRef.current.select();
    }
  }, [editing]);

  const handleRename = () => {
    const newName = draft.trim();
    if (!newName || newName === name || !onPatchSchema) {
      setDraft(name);
      setEditing(false);
      return;
    }
    // Check for duplicates
    const existingNames = type === 'state' ? (schema.state ?? {}) : (schema.params ?? {});
    if (Object.prototype.hasOwnProperty.call(existingNames, newName)) {
      setDraft(name);
      setEditing(false);
      return;
    }

    if (type === 'state') {
      const newState = { ...(schema.state ?? {}) };
      const value = newState[name];
      delete newState[name];
      if (value !== undefined) {
        newState[newName] = value;
      }
      onPatchSchema({ state: newState });
    } else {
      const newParams = { ...(schema.params ?? {}) };
      const newParamsSchema = { ...(schema.paramsSchema ?? {}) };
      const value = newParams[name];
      const schemaVal = newParamsSchema[name];
      delete newParams[name];
      delete newParamsSchema[name];
      newParams[newName] = value;
      if (schemaVal) {
        newParamsSchema[newName] = schemaVal;
      }
      onPatchSchema({ params: newParams, paramsSchema: newParamsSchema });
    }
    setEditing(false);
    onClose();
  };

  return (
    <div className="h-10 flex items-center justify-between px-3 border-b border-border-ide bg-bg-sidebar shrink-0">
      <div className="flex items-center gap-2 min-w-0 flex-1">
        <Database size={14} className="text-secondary shrink-0" />
        {editing ? (
          <input
            ref={inputRef}
            type="text"
            data-testid="variable-rename-input"
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') handleRename();
              if (e.key === 'Escape') {
                setDraft(name);
                setEditing(false);
              }
            }}
            onBlur={handleRename}
            className="min-w-0 flex-1 rounded border border-primary/40 bg-bg-panel px-1.5 py-0.5 text-[13px] font-medium outline-none"
          />
        ) : (
          <>
            <span className="text-[13px] font-medium truncate">{name}</span>
            {onPatchSchema ? (
              <button
                type="button"
                data-testid="variable-rename-btn"
                onClick={() => {
                  setDraft(name);
                  setEditing(true);
                }}
                className="shrink-0 rounded p-0.5 text-text-secondary/40 hover:text-primary hover:bg-primary/10 transition-colors"
                title="重命名"
              >
                <Pencil size={11} />
              </button>
            ) : null}
          </>
        )}
        <span className="text-[10px] bg-text-primary/5 px-1.5 py-0.5 rounded text-text-secondary uppercase shrink-0">
          {type}
        </span>
      </div>
      <button onClick={onClose} className="p-1 hover:bg-text-primary/5 rounded shrink-0">
        <X size={14} />
      </button>
    </div>
  );
}
