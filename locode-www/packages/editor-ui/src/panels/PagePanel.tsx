import { useCurrentLocale } from '@shenbi/i18n';
import { i18n } from '@shenbi/i18n/core';
import React, { useState, useCallback, useMemo } from 'react';
import type { PagePanelOpenMethodRequest, PluginContext } from '@shenbi/editor-plugin-api';
import {
  Ban,
  Braces,
  Brackets,
  Database,
  Plus,
  ChevronDown,
  ChevronRight,
  Activity,
  Zap,
  Globe,
  Hash,
  Infinity as InfinityIcon,
  Link,
  Lock,
  Trash2,
  Check,
  X,
  Code,
  Search,
  ToggleLeft,
  Type,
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
import { createContextSchemaForKind, getContextSchemaSummary } from '../context-schema-editor';
import { mergePageContextValueSchemaWithDefaultValue } from './page-context-schema-merge';
import { analyzePageContextReferences } from './context-reference-count';
import { PageContextSchemaTreeEditor } from './PageContextSchemaTreeEditor';
import { getHostCommandExecute } from './ContextMetadataSchemaPicker';
import { SchemaTypePickerPopover, SchemaTypePickerTrigger } from './SchemaTypePicker';
import {
  COMPONENT_TABLE_DATA_TYPE_VALUE,
  METADATA_OBJECT_TYPE_VALUE,
  createComponentTableDataDefaultValue,
  createComponentTableDataSchema,
  getSchemaTypePickerValue,
  type ContextSchemaTypeValue,
} from './schema-type-picker-utils';
import { PanelSidecarPortal } from '../ui/PanelSidecar';

// ---------------------------------------------------------------------------
// Props
// ---------------------------------------------------------------------------

export interface PagePanelProps {
  schema?: PageSchema | undefined;
  onPatchSchema?: ((patch: Partial<PageSchema>) => void) | undefined;
  fileId?: string | undefined;
  pluginContext?: PluginContext | undefined;
  openMethodRequest?: PagePanelOpenMethodRequest | undefined;
}

const EMPTY_BREAKPOINTS: Record<string, true> = {};
const EMPTY_CONSOLE_LOGS: Record<string, true> = {};

type PageConsoleLogTarget = 'actions' | 'methods';

export function createPageConsoleLogPatch(
  schema: Pick<PageSchema, 'debug'>,
  target: PageConsoleLogTarget,
  key: string,
): Pick<PageSchema, 'debug'> {
  const normalizedKey = key.trim();
  if (!normalizedKey) {
    return { debug: schema.debug };
  }

  const nextDebug: NonNullable<PageSchema['debug']> = { ...(schema.debug ?? {}) };
  const nextConsoleLogs: NonNullable<NonNullable<PageSchema['debug']>['consoleLogs']> = {
    ...(nextDebug.consoleLogs ?? {}),
  };
  const nextTargetLogs = { ...(nextConsoleLogs[target] ?? {}) };

  if (nextTargetLogs[normalizedKey]) {
    delete nextTargetLogs[normalizedKey];
  } else {
    nextTargetLogs[normalizedKey] = true;
  }

  if (Object.keys(nextTargetLogs).length > 0) {
    nextConsoleLogs[target] = nextTargetLogs;
  } else {
    delete nextConsoleLogs[target];
  }

  if (
    Object.keys(nextConsoleLogs.actions ?? {}).length > 0 ||
    Object.keys(nextConsoleLogs.methods ?? {}).length > 0
  ) {
    nextDebug.consoleLogs = nextConsoleLogs;
  } else {
    delete nextDebug.consoleLogs;
  }

  if (Object.keys(nextDebug).length === 0) {
    return { debug: undefined };
  }
  return { debug: nextDebug };
}

/** 侧栏上下文列表按名称字母序展示（Object.entries 默认为插入顺序） */
function sortEntriesByKey<T>(entries: readonly [string, T][]): [string, T][] {
  return [...entries].sort((a, b) => a[0].localeCompare(b[0]));
}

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
    case 'void':
      return 'null';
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
    case 'void':
      return null;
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
      : {
          value: 0,
          get error() {
            return i18n.t('contextUi.errors.number', { ns: 'editorUi' });
          },
        };
  }
  if (kind === 'boolean') {
    if (trimmed === 'true') {
      return { value: true };
    }
    if (trimmed === 'false') {
      return { value: false };
    }
    return {
      value: false,
      get error() {
        return i18n.t('contextUi.errors.boolean', { ns: 'editorUi' });
      },
    };
  }
  if (kind === 'object' || kind === 'array') {
    try {
      const parsed = JSON.parse(raw);
      if (kind === 'object' && (!parsed || typeof parsed !== 'object' || Array.isArray(parsed))) {
        return {
          value: {},
          get error() {
            return i18n.t('contextUi.errors.objectDefault', { ns: 'editorUi' });
          },
        };
      }
      if (kind === 'array' && !Array.isArray(parsed)) {
        return {
          value: [],
          get error() {
            return i18n.t('contextUi.errors.arrayDefault', { ns: 'editorUi' });
          },
        };
      }
      return { value: parsed };
    } catch {
      return {
        value: defaultValueForKind(kind),
        get error() {
          return i18n.t('contextUi.errors.invalidDefaultJson', { ns: 'editorUi' });
        },
      };
    }
  }
  if (kind === 'void') {
    if (!trimmed || trimmed === 'null') {
      return { value: null };
    }
    return {
      value: null,
      get error() {
        return i18n.t('contextUi.errors.voidDefault', { ns: 'editorUi' });
      },
    };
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

type ContextCreateTarget = 'state' | 'param';

function getKnownContextSchemaKind(kind: string | undefined): ContextValueSchemaKind | null {
  switch (kind) {
    case 'string':
    case 'number':
    case 'boolean':
    case 'object':
    case 'array':
    case 'void':
    case 'any':
      return kind;
    default:
      return null;
  }
}

// ---------------------------------------------------------------------------
// Component
// ---------------------------------------------------------------------------

export function PagePanel({
  schema,
  onPatchSchema,
  fileId,
  pluginContext,
  openMethodRequest,
}: PagePanelProps) {
  useCurrentLocale();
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
  const methodIssueCount = diagnosticProjection?.methodIssueCount ?? {};
  const contextReferenceReport = useMemo(
    () => (schema ? analyzePageContextReferences(schema) : undefined),
    [schema],
  );
  const breakpointMap = usePageDebugStore(
    (state) => state.files[debugFileId]?.breakpoints ?? EMPTY_BREAKPOINTS,
  );
  const toggleBreakpoint = usePageDebugStore((state) => state.toggleBreakpoint);
  const currentActionKey = usePageDebugStore((state) => {
    return state.files[debugFileId]?.currentActionKey ?? null;
  });
  const consoleLogActionMap = schema?.debug?.consoleLogs?.actions ?? EMPTY_CONSOLE_LOGS;
  const consoleLogMethodMap = schema?.debug?.consoleLogs?.methods ?? EMPTY_CONSOLE_LOGS;

  const [addingMethod, setAddingMethod] = useState(false);
  const [newMethodName, setNewMethodName] = useState('');
  const [searchQuery, setSearchQuery] = useState('');

  const [activeMethodId, setActiveMethodId] = useState<string | null>(null);
  const [activeStateKey, setActiveStateKey] = useState<string | null>(null);
  const [activeParamKey, setActiveParamKey] = useState<string | null>(null);
  const [createTarget, setCreateTarget] = useState<ContextCreateTarget | null>(null);

  React.useEffect(() => {
    if (!openMethodRequest?.name) {
      return;
    }
    setCreateTarget(null);
    setActiveStateKey(null);
    setActiveParamKey(null);
    setActiveMethodId(`method:${openMethodRequest.name}`);
  }, [openMethodRequest?.name, openMethodRequest?.requestId]);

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

  const handleQueryConsoleLog = useCallback(
    (actionKey: string) => {
      return Boolean(consoleLogActionMap[actionKey]);
    },
    [consoleLogActionMap],
  );

  const handleToggleConsoleLog = useCallback(
    (actionKey: string) => {
      if (!schema || !onPatchSchema) {
        return;
      }
      onPatchSchema(createPageConsoleLogPatch(schema, 'actions', actionKey));
    },
    [onPatchSchema, schema],
  );

  const handleQueryMethodConsoleLog = useCallback(
    (methodId: string) => {
      return Boolean(consoleLogMethodMap[methodId]);
    },
    [consoleLogMethodMap],
  );

  const handleToggleMethodConsoleLog = useCallback(
    (methodId: string) => {
      if (!schema || !onPatchSchema) {
        return;
      }
      onPatchSchema(createPageConsoleLogPatch(schema, 'methods', methodId));
    },
    [onPatchSchema, schema],
  );

  if (!schema) {
    return (
      <div className="flex flex-col h-full bg-bg-sidebar text-text-primary items-center justify-center p-6">
        <span className="text-[12px] text-text-secondary/70 text-center leading-relaxed">
          {t('pagePanel.noSchema', {
            get defaultValue() {
              return i18n.t('contextUi.empty.nonPage', { ns: 'editorUi' });
            },
          })}
        </span>
      </div>
    );
  }

  const searchLower = searchQuery.trim().toLowerCase();
  const filterEntry = ([name]: [string, unknown]) =>
    !searchLower || name.toLowerCase().includes(searchLower);

  const paramsEntries = sortEntriesByKey(
    Object.keys({ ...schema.paramsSchema, ...schema.params }).map((name) => [
      name,
      schema.params?.[name],
    ]),
  ).filter(filterEntry);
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
  const formatSchemaKindLabel = useCallback(
    (kind: string | undefined) => {
      const knownKind = getKnownContextSchemaKind(kind);
      if (!knownKind) {
        return kind ?? '';
      }
      return t(`pagePanel.schemaKind.${knownKind}`, { defaultValue: knownKind });
    },
    [t],
  );
  const formatActionCount = useCallback(
    (count: number) => t('pagePanel.actionCount', { count, defaultValue: `${count} actions` }),
    [t],
  );
  const formatMethodIo = useCallback(
    (method: MethodDef) => {
      const paramsCount = new Set([
        ...(method.params ?? []),
        ...Object.keys(method.paramSchema ?? {}),
      ]).size;
      return t('pagePanel.methodIo', {
        paramsCount,
        returnType: formatSchemaKindLabel(method.returnSchema?.kind ?? 'void'),
        defaultValue: `${paramsCount} params -> ${method.returnSchema?.kind ?? 'void'}`,
      });
    },
    [formatSchemaKindLabel, t],
  );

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
            placeholder={t('pagePanel.searchPlaceholder', {
              get defaultValue() {
                return i18n.t('contextUi.search.variables', { ns: 'editorUi' });
              },
            })}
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
          title={t('pagePanel.params', {
            get defaultValue() {
              return i18n.t('contextUi.sources.params', { ns: 'editorUi' });
            },
          })}
          icon={<Database size={14} strokeWidth={1.5} className="text-primary" />}
          count={paramsEntries.length}
          onAdd={onPatchSchema ? () => handleOpenCreateOverlay('param') : undefined}
        >
          {paramsEntries.length === 0 ? (
            <EmptyHint
              text={t('pagePanel.empty', {
                category: t('pagePanel.params'),
                get defaultValue() {
                  return i18n.t('contextUi.empty.params', { ns: 'editorUi' });
                },
              })}
            />
          ) : (
            <>
              {paramsEntries.map(([name, value]) => (
                <DataItem
                  key={name}
                  name={name}
                  type={formatSchemaKindLabel(getParamContextSchema(schema, name, value).kind)}
                  value={formatValue(value)}
                  onClick={() => handleOpenOverlay('param', name)}
                  onDelete={onPatchSchema ? () => handleDeleteParam(name) : undefined}
                  refCount={contextReferenceReport?.counts.param[name] ?? 0}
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
                get defaultValue() {
                  return i18n.t('contextUi.empty.state', { ns: 'editorUi' });
                },
              })}
            />
          ) : (
            <>
              {stateEntries.map(([name, def]) => (
                <DataItem
                  key={name}
                  name={name}
                  type={formatSchemaKindLabel(getStateContextSchema(def as StateFieldDef).kind)}
                  value={formatValue((def as StateFieldDef).default)}
                  onClick={() => handleOpenOverlay('state', name)}
                  onDelete={onPatchSchema ? () => handleDeleteState(name) : undefined}
                  refCount={contextReferenceReport?.counts.state[name] ?? 0}
                />
              ))}
            </>
          )}
        </DataGroup>

        {/* Methods / Actions */}
        <DataGroup
          title={t('pagePanel.methods', {
            get defaultValue() {
              return i18n.t('contextUi.variables.methods', { ns: 'editorUi' });
            },
          })}
          icon={
            <Code size={14} strokeWidth={1.5} className="text-yellow-600 dark:text-yellow-400" />
          }
          count={methodEntries.length}
          onAdd={onPatchSchema ? () => setAddingMethod(true) : undefined}
        >
          {methodEntries.length === 0 && !addingMethod ? (
            <EmptyHint
              text={t('pagePanel.noMethods', {
                get defaultValue() {
                  return i18n.t('contextUi.empty.methods', { ns: 'editorUi' });
                },
              })}
            />
          ) : (
            <>
              {methodEntries.map(([name, def]) => (
                <div key={name}>
                  <DataItem
                    name={name}
                    isFunction={true}
                    type={formatActionCount(def.body?.length ?? 0)}
                    value={formatMethodIo(def)}
                    issueCount={methodIssueCount[name] ?? 0}
                    onClick={() => handleOpenOverlay('method', name)}
                    onDelete={onPatchSchema ? () => handleDeleteMethod(name) : undefined}
                    refCount={contextReferenceReport?.counts.method[name] ?? 0}
                  />
                </div>
              ))}
              {addingMethod && (
                <div className="flex flex-col gap-1.5 p-2 bg-text-primary/5 rounded-md border border-primary/30 shadow-inner mb-1">
                  <input
                    autoFocus
                    type="text"
                    placeholder={t('pagePanel.methodPlaceholder', {
                      get defaultValue() {
                        return i18n.t('contextUi.variables.methodName', { ns: 'editorUi' });
                      },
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
            title={t('pagePanel.computed', {
              get defaultValue() {
                return i18n.t('contextUi.variables.computed', { ns: 'editorUi' });
              },
            })}
            icon={<Zap size={14} strokeWidth={1.5} className="text-orange-500" />}
            count={computedEntries.length}
          >
            {computedEntries.map(([name, def]) => (
              <DataItem
                key={name}
                name={name}
                type={t('pagePanel.itemType.computed', {
                  get defaultValue() {
                    return i18n.t('contextUi.variables.computed', { ns: 'editorUi' });
                  },
                })}
                value={`deps: [${(def as ComputedFieldDef).deps?.join(', ') ?? ''}]`}
              />
            ))}
          </DataGroup>
        )}

        {/* DataSources */}
        {dataSourceEntries.length > 0 && (
          <DataGroup
            title={t('pagePanel.dataSources', {
              get defaultValue() {
                return i18n.t('contextUi.variables.datasources', { ns: 'editorUi' });
              },
            })}
            icon={<Globe size={14} strokeWidth={1.5} className="text-blue-500" />}
            count={dataSourceEntries.length}
          >
            {dataSourceEntries.map(([name, def]) => {
              const ds = def as DataSourceDef;
              return (
                <DataItem
                  key={name}
                  name={name}
                  type={[
                    ds.api?.method ?? 'GET',
                    ds.auto
                      ? `(${t('pagePanel.itemType.auto', {
                          get defaultValue() {
                            return i18n.t('contextUi.variables.auto', { ns: 'editorUi' });
                          },
                        })})`
                      : '',
                  ]
                    .filter(Boolean)
                    .join(' ')}
                  value={formatValue(ds.api?.url)}
                />
              );
            })}
          </DataGroup>
        )}

        {/* SyncToUrl */}
        {syncToUrlEntries.length > 0 && (
          <DataGroup
            title={t('pagePanel.syncToUrl', {
              get defaultValue() {
                return i18n.t('contextUi.variables.urlSync', { ns: 'editorUi' });
              },
            })}
            icon={<Link size={14} strokeWidth={1.5} className="text-purple-500" />}
            count={syncToUrlEntries.length}
          >
            {syncToUrlEntries.map((def, i) => {
              const sym = def as SyncToUrlDef;
              return (
                <DataItem
                  key={i}
                  name={sym.stateKey}
                  type={t('pagePanel.itemType.syncToUrl', {
                    get defaultValue() {
                      return i18n.t('contextUi.variables.urlSync', { ns: 'editorUi' });
                    },
                  })}
                  value={`?${sym.queryKey || sym.stateKey}=...`}
                />
              );
            })}
          </DataGroup>
        )}
      </div>

      {/* Logic Overlay / Variable Draft Panel */}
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
          defaultResizeWidth={activeMethodId ? 760 : 720}
          minResizeWidth={activeMethodId ? 560 : 520}
          maxResizeWidth={1100}
          width={
            activeMethodId ? 'min(760px, calc(100vw - 360px))' : 'min(760px, calc(100vw - 320px))'
          }
          maxWidth="calc(100vw - 280px)"
        >
          {createTarget ? (
            <VariableDraftPanel
              key={`create:${createTarget}`}
              mode="create"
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
                  {i18n.t('contextUi.loading.logicFlow', { ns: 'editorUi' })}
                </div>
              }
            >
              <LogicOverlay
                schema={schema}
                onPatchSchema={onPatchSchema}
                selectedId={activeMethodId}
                onClose={handleCloseOverlay}
                diagnostics={{
                  methodIssueCount: diagnosticProjection?.methodIssueCount,
                  actionIssueCount: diagnosticProjection?.actionIssueCount,
                  fieldIssueCount: diagnosticProjection?.fieldIssueCount,
                  fieldFirstMessage: diagnosticProjection?.fieldFirstMessage,
                  firstActionPathByMethod: diagnosticProjection?.firstActionPathByMethod,
                }}
                debugFileId={debugFileId}
                isBreakpoint={handleQueryBreakpoint}
                onToggleBreakpoint={handleToggleBreakpoint}
                isConsoleLogEnabled={handleQueryConsoleLog}
                onToggleConsoleLog={onPatchSchema ? handleToggleConsoleLog : undefined}
                isMethodConsoleLogEnabled={handleQueryMethodConsoleLog}
                onToggleMethodConsoleLog={onPatchSchema ? handleToggleMethodConsoleLog : undefined}
                currentActionKey={currentActionKey}
                pluginContext={pluginContext}
              />
            </React.Suspense>
          ) : (
            <VariableDraftPanel
              key={`edit:${activeStateKey ? 'state' : 'param'}:${(activeStateKey || activeParamKey) ?? ''}`}
              mode="edit"
              target={activeStateKey ? 'state' : 'param'}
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
// Unified Variable Draft Panel
// ---------------------------------------------------------------------------

type VariableDraftMode = 'create' | 'edit';

function stringifyDefaultValue(value: unknown): string {
  if (value === undefined) {
    return '';
  }
  if (typeof value === 'string') {
    return value;
  }
  try {
    return JSON.stringify(value, null, 2);
  } catch {
    return String(value ?? '');
  }
}

function getSchemaDefaultInputKind(schema: ContextValueSchema): ContextValueSchemaKind {
  return schema.typeRef ? 'object' : schema.kind;
}

function getDraftRootLabel(
  draftSchema: ContextValueSchema,
  draftNameKey: string,
  existingName: string | undefined,
): string {
  const explicitName = draftNameKey || existingName;
  if (explicitName) {
    return explicitName;
  }
  if (draftSchema.kind === 'object' || draftSchema.typeRef) {
    return i18n.t('contextUi.legend.rootObject', { ns: 'editorUi' });
  }
  if (draftSchema.kind === 'array') {
    return i18n.t('contextUi.legend.rootArray', { ns: 'editorUi' });
  }
  return i18n.t('contextUi.legend.currentValue', { ns: 'editorUi' });
}

function SchemaTypeLegend() {
  useCurrentLocale();
  const { t } = useTranslation('editorUi');
  const iconClass = 'h-3 w-3 shrink-0';
  const items: Array<{
    key: string;
    label: string;
    icon: React.ReactNode;
  }> = [
    {
      key: 'string',
      label: t('pagePanel.schemaLegend.string', {
        get defaultValue() {
          return i18n.t('contextUi.types.string', { ns: 'editorUi' });
        },
      }),
      icon: <Type className={`${iconClass} text-slate-500 dark:text-slate-300`} />,
    },
    {
      key: 'number',
      label: t('pagePanel.schemaLegend.number', {
        get defaultValue() {
          return i18n.t('contextUi.legend.number', { ns: 'editorUi' });
        },
      }),
      icon: <Hash className={`${iconClass} text-blue-500`} />,
    },
    {
      key: 'boolean',
      label: t('pagePanel.schemaLegend.boolean', {
        get defaultValue() {
          return i18n.t('contextUi.legend.boolean', { ns: 'editorUi' });
        },
      }),
      icon: <ToggleLeft className={`${iconClass} text-blue-500`} />,
    },
    {
      key: 'object-local',
      label: t('pagePanel.schemaLegend.objectLocal', {
        get defaultValue() {
          return i18n.t('contextUi.legend.localObject', { ns: 'editorUi' });
        },
      }),
      icon: <Braces className={`${iconClass} text-emerald-600 dark:text-emerald-400`} />,
    },
    {
      key: 'object-extension',
      label: t('pagePanel.schemaLegend.objectExtension', {
        get defaultValue() {
          return i18n.t('contextUi.legend.extendedObject', { ns: 'editorUi' });
        },
      }),
      icon: <Braces className={`${iconClass} text-emerald-600 dark:text-emerald-400`} />,
    },
    {
      key: 'array',
      label: t('pagePanel.schemaLegend.array', {
        get defaultValue() {
          return i18n.t('contextUi.types.array', { ns: 'editorUi' });
        },
      }),
      icon: <Brackets className={`${iconClass} text-violet-500`} />,
    },
    {
      key: 'ref',
      label: t('pagePanel.schemaLegend.ref', {
        get defaultValue() {
          return i18n.t('contextUi.groups.reference', { ns: 'editorUi' });
        },
      }),
      icon: <Link className={`${iconClass} text-primary`} />,
    },
    {
      key: 'any',
      label: t('pagePanel.schemaLegend.any', {
        get defaultValue() {
          return i18n.t('contextUi.legend.any', { ns: 'editorUi' });
        },
      }),
      icon: <InfinityIcon className={`${iconClass} text-orange-500`} />,
    },
    {
      key: 'null',
      label: t('pagePanel.schemaLegend.null', {
        get defaultValue() {
          return i18n.t('contextUi.types.void', { ns: 'editorUi' });
        },
      }),
      icon: <Ban className={`${iconClass} text-text-secondary`} />,
    },
    {
      key: 'readonly',
      label: t('pagePanel.schemaLegend.readonly', {
        get defaultValue() {
          return i18n.t('contextUi.legend.readOnly', { ns: 'editorUi' });
        },
      }),
      icon: <Lock className={`${iconClass} text-text-secondary`} />,
    },
  ];

  return (
    <div className="mt-4 flex flex-wrap items-center gap-x-3 gap-y-2 rounded border border-border-ide/60 bg-bg-sidebar/30 px-3 py-2 text-[10px] text-text-secondary">
      <span className="font-medium text-text-secondary">
        {t('pagePanel.schemaLegend.label', {
          get defaultValue() {
            return i18n.t('contextUi.legend.title', { ns: 'editorUi' });
          },
        })}
      </span>
      {items.map((item) => (
        <span key={item.key} className="inline-flex items-center gap-1 whitespace-nowrap">
          {item.icon}
          <span>{item.label}</span>
        </span>
      ))}
    </div>
  );
}

function createDraftSchemaForType(
  typeValue: ContextSchemaTypeValue,
  id: string,
  currentSchema: ContextValueSchema,
  referenceSchema: ContextValueSchema | null,
  arrayItemSchema: ContextValueSchema | null,
): ContextValueSchema {
  if (typeValue === METADATA_OBJECT_TYPE_VALUE && referenceSchema) {
    return cloneContextValueSchema(referenceSchema);
  }

  if (typeValue === COMPONENT_TABLE_DATA_TYPE_VALUE) {
    return createComponentTableDataSchema(id);
  }

  if (typeValue === 'array') {
    return {
      ...createContextSchemaForKind('array', { type: 'manual', id }),
      items:
        arrayItemSchema ??
        (currentSchema.kind === 'array' && currentSchema.items
          ? cloneContextValueSchema(currentSchema.items)
          : { kind: 'any', source: { type: 'manual', id: `${id}.item` } }),
    };
  }

  return createContextSchemaForKind(typeValue as ContextValueSchemaKind, {
    type: 'manual',
    id,
  });
}

function normalizeDraftSchemaForSave(
  draftSchema: ContextValueSchema,
  id: string,
  description: string,
  defaultValue: unknown,
): ContextValueSchema {
  const schemaWithDescription = cloneContextValueSchema(draftSchema);
  const trimmedDescription = description.trim();
  if (trimmedDescription) {
    schemaWithDescription.description = trimmedDescription;
  } else {
    delete schemaWithDescription.description;
  }
  if (!schemaWithDescription.typeRef) {
    schemaWithDescription.source = { type: 'manual', id, label: id };
  }
  return mergePageContextValueSchemaWithDefaultValue(schemaWithDescription, defaultValue, id);
}

function VariableDraftPanel({
  mode,
  target,
  name,
  schema,
  onPatchSchema,
  pluginContext,
  onClose,
}: {
  mode: VariableDraftMode;
  target: ContextCreateTarget;
  name?: string | undefined;
  schema: PageSchema;
  onPatchSchema?: ((patch: Partial<PageSchema>) => void) | undefined;
  pluginContext?: unknown;
  onClose: () => void;
}) {
  useCurrentLocale();
  const { t } = useTranslation('editorUi');
  const isState = target === 'state';
  const existingDef =
    mode === 'edit' && name ? (isState ? schema.state?.[name] : schema.params?.[name]) : undefined;
  const initialSchema = useMemo(() => {
    if (mode === 'edit' && name) {
      return isState
        ? getStateContextSchema(existingDef as StateFieldDef | undefined)
        : getParamContextSchema(schema, name, existingDef);
    }
    return createContextSchemaForKind('string', { type: 'manual', id: 'new-field' });
  }, [existingDef, isState, mode, name, schema]);
  const initialDefaultValue =
    mode === 'edit'
      ? isState
        ? (existingDef as StateFieldDef | undefined)?.default
        : existingDef
      : defaultValueForKind(initialSchema.kind);

  const [draftName, setDraftName] = useState(name ?? '');
  const [draftDescription, setDraftDescription] = useState(initialSchema.description ?? '');
  const [draftDefault, setDraftDefault] = useState(() =>
    stringifyDefaultValue(initialDefaultValue),
  );
  const [draftSchema, setDraftSchema] = useState<ContextValueSchema>(() =>
    cloneContextValueSchema(initialSchema),
  );
  const [typePickerOpen, setTypePickerOpen] = useState(false);
  const [pendingTypeValue, setPendingTypeValue] = useState<ContextSchemaTypeValue>(() =>
    getSchemaTypePickerValue(initialSchema),
  );
  const [pendingReferenceSchema, setPendingReferenceSchema] = useState<ContextValueSchema | null>(
    () => (initialSchema.typeRef ? cloneContextValueSchema(initialSchema) : null),
  );
  const [pendingArrayItemSchema, setPendingArrayItemSchema] = useState<ContextValueSchema | null>(
    () =>
      initialSchema.kind === 'array' && initialSchema.items
        ? cloneContextValueSchema(initialSchema.items)
        : null,
  );

  const executeCommand = getHostCommandExecute(pluginContext);
  const draftNameKey = draftName.trim();
  const existingNames = isState
    ? (schema.state ?? {})
    : { ...schema.paramsSchema, ...schema.params };
  const duplicateName = Boolean(
    draftNameKey &&
    draftNameKey !== name &&
    Object.prototype.hasOwnProperty.call(existingNames, draftNameKey),
  );
  const defaultKind = getSchemaDefaultInputKind(draftSchema);
  const omitParamDefault =
    !isState &&
    mode === 'edit' &&
    name !== undefined &&
    !Object.hasOwn(schema.params ?? {}, name) &&
    draftDefault === '';
  const draftDefaultResult = useMemo(
    () =>
      omitParamDefault ? { value: undefined } : parseTypedDefaultInput(draftDefault, defaultKind),
    [defaultKind, draftDefault, omitParamDefault],
  );
  const activeTypeValue = typePickerOpen ? pendingTypeValue : getSchemaTypePickerValue(draftSchema);

  const handleOpenTypePicker = () => {
    setPendingTypeValue(getSchemaTypePickerValue(draftSchema));
    setPendingReferenceSchema(draftSchema.typeRef ? cloneContextValueSchema(draftSchema) : null);
    setPendingArrayItemSchema(
      draftSchema.kind === 'array' && draftSchema.items
        ? cloneContextValueSchema(draftSchema.items)
        : { kind: 'any' },
    );
    setTypePickerOpen(true);
  };

  const handleApplyTypePicker = () => {
    const nextSchema = createDraftSchemaForType(
      pendingTypeValue,
      draftNameKey || name || 'schema',
      draftSchema,
      pendingReferenceSchema,
      pendingArrayItemSchema,
    );
    const normalizedSchema = {
      ...nextSchema,
      ...(draftDescription.trim() ? { description: draftDescription.trim() } : {}),
    };
    setDraftSchema(normalizedSchema);
    const normalizedDefault = parseTypedDefaultInput(
      draftDefault,
      getSchemaDefaultInputKind(normalizedSchema),
    );
    if (pendingTypeValue === COMPONENT_TABLE_DATA_TYPE_VALUE) {
      setDraftDefault(JSON.stringify(createComponentTableDataDefaultValue(), null, 2));
    } else if (normalizedDefault.error) {
      setDraftDefault(defaultInputTextForKind(getSchemaDefaultInputKind(normalizedSchema)));
    }
    setTypePickerOpen(false);
  };

  const handleSave = () => {
    if (!onPatchSchema || !draftNameKey || duplicateName || draftDefaultResult.error) {
      return;
    }
    const nextContextSchema = normalizeDraftSchemaForSave(
      draftSchema,
      draftNameKey,
      draftDescription,
      draftDefaultResult.value,
    );

    if (isState) {
      const nextState = { ...(schema.state ?? {}) };
      if (mode === 'edit' && name && name !== draftNameKey) {
        delete nextState[name];
      }
      nextState[draftNameKey] = {
        ...((mode === 'edit' && name ? (schema.state?.[name] as StateFieldDef) : undefined) ?? {}),
        type: nextContextSchema.kind,
        default: draftDefaultResult.value,
        schema: nextContextSchema,
      };
      onPatchSchema({ state: nextState });
    } else {
      const nextParams = { ...(schema.params ?? {}) };
      const nextParamsSchema = { ...(schema.paramsSchema ?? {}) };
      if (mode === 'edit' && name && name !== draftNameKey) {
        delete nextParams[name];
        delete nextParamsSchema[name];
      }
      if (!omitParamDefault) nextParams[draftNameKey] = draftDefaultResult.value;
      nextParamsSchema[draftNameKey] = nextContextSchema;
      onPatchSchema({ params: nextParams, paramsSchema: nextParamsSchema });
    }
    onClose();
  };

  const saveDisabled =
    !onPatchSchema ||
    !draftNameKey ||
    duplicateName ||
    Boolean(draftDefaultResult.error) ||
    (typePickerOpen && pendingTypeValue === METADATA_OBJECT_TYPE_VALUE && !pendingReferenceSchema);

  return (
    <div className="flex h-full min-h-0 flex-col border-l border-border-ide bg-bg-panel text-text-primary">
      <div className="flex h-12 shrink-0 items-center justify-between border-b border-border-ide bg-bg-sidebar px-4">
        <div className="min-w-0">
          <div className="text-[14px] font-semibold">
            {mode === 'create'
              ? isState
                ? i18n.t('contextUi.variables.addState', { ns: 'editorUi' })
                : i18n.t('contextUi.variables.addParam', { ns: 'editorUi' })
              : i18n.t('contextUi.variables.edit', { ns: 'editorUi' })}
          </div>
          <div className="mt-0.5 text-[10px] text-text-secondary">
            {i18n.t(
              isState ? 'contextUi.variables.stateSchema' : 'contextUi.variables.paramsSchema',
              { ns: 'editorUi' },
            )}
          </div>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="rounded p-1.5 text-text-secondary hover:bg-text-primary/5 hover:text-text-primary"
        >
          <X size={16} />
        </button>
      </div>

      <div className="scrollbar-hide min-h-0 flex-1 overflow-y-auto px-4 py-3 text-[12px]">
        <div className="relative">
          <div className="grid grid-cols-[120px_minmax(0,1fr)] items-center gap-x-3 gap-y-2">
            <label className="text-[11px] font-medium text-text-secondary">
              {i18n.t('contextUi.variables.name', { ns: 'editorUi' })}
              <span className="text-danger">*</span>
            </label>
            <div>
              <input
                autoFocus={mode === 'create'}
                data-testid="page-context-variable-name"
                value={draftName}
                onChange={(event) => setDraftName(event.target.value)}
                placeholder={
                  isState
                    ? i18n.t('contextUi.variables.stateName', { ns: 'editorUi' })
                    : i18n.t('contextUi.variables.paramName', { ns: 'editorUi' })
                }
                className="h-[34px] w-full rounded border border-border-ide bg-bg-panel px-3 text-[12px] outline-none placeholder:text-text-muted focus:border-primary"
              />
              {duplicateName ? (
                <div className="mt-1 text-[10px] text-danger">
                  {i18n.t('contextUi.variables.duplicateName', { ns: 'editorUi' })}
                  {i18n.t(
                    isState ? 'contextUi.variables.stateLabel' : 'contextUi.variables.paramLabel',
                    { ns: 'editorUi' },
                  )}
                </div>
              ) : null}
            </div>

            <label className="text-[11px] font-medium text-text-secondary">
              {i18n.t('contextUi.variables.description', { ns: 'editorUi' })}
            </label>
            <input
              value={draftDescription}
              onChange={(event) => setDraftDescription(event.target.value)}
              placeholder={i18n.t('contextUi.variables.descriptionPlaceholder', { ns: 'editorUi' })}
              className="h-[34px] w-full rounded border border-border-ide bg-bg-panel px-3 text-[12px] outline-none placeholder:text-text-muted focus:border-primary"
            />

            <label className="text-[11px] font-medium text-text-secondary">
              {t('pagePanel.rootType', {
                get defaultValue() {
                  return i18n.t('contextUi.variables.rootType', { ns: 'editorUi' });
                },
              })}{' '}
              <span className="text-danger">*</span>
            </label>
            <div>
              <SchemaTypePickerTrigger
                testId="page-context-create-type"
                value={activeTypeValue}
                schema={draftSchema.typeRef ? draftSchema : null}
                open={typePickerOpen}
                onClick={handleOpenTypePicker}
                className="min-h-[34px] rounded"
              />
            </div>
          </div>

          {typePickerOpen ? (
            <div className="absolute left-0 right-0 top-full z-40 mt-3">
              <SchemaTypePickerPopover
                title={i18n.t('contextUi.variables.selectType', { ns: 'editorUi' })}
                typeValue={pendingTypeValue}
                onTypeValueChange={setPendingTypeValue}
                executeCommand={executeCommand}
                pluginContext={pluginContext}
                pageSchema={schema}
                pendingReferenceSchema={pendingReferenceSchema}
                onReferenceSchemaChange={setPendingReferenceSchema}
                pendingArrayItemSchema={pendingArrayItemSchema}
                onArrayItemSchemaChange={setPendingArrayItemSchema}
                onClose={() => setTypePickerOpen(false)}
                onApply={handleApplyTypePicker}
                testIdPrefix="page-context-create-type"
                className="max-h-[520px]"
              />
            </div>
          ) : null}
        </div>

        <SchemaTypeLegend />

        <div className="mt-4">
          <div className="mb-2 flex items-center justify-between">
            <div className="text-[12px] font-semibold text-text-primary">
              {i18n.t('contextUi.variables.structure', { ns: 'editorUi' })}
            </div>
            <div className="text-[10px] text-text-secondary">
              {getContextSchemaSummary(draftSchema)}
            </div>
          </div>
          <div data-testid="page-context-schema-section">
            <PageContextSchemaTreeEditor
              value={draftSchema}
              onChange={(nextSchema) => setDraftSchema(cloneContextValueSchema(nextSchema))}
              source={{ type: 'manual', id: draftNameKey || name || 'schema' }}
              pluginContext={pluginContext}
              pageSchema={schema}
              rootLabel={getDraftRootLabel(draftSchema, draftNameKey, name)}
            />
          </div>
        </div>

        <div className="mt-4" data-testid="page-context-default-section">
          <div className="mb-2 flex items-center justify-between">
            <div className="text-[12px] font-semibold text-text-primary">
              {i18n.t('contextUi.variables.initialValue', { ns: 'editorUi' })}
            </div>
            <button
              type="button"
              onClick={() => {
                try {
                  setDraftDefault(JSON.stringify(JSON.parse(draftDefault), null, 2));
                } catch {
                  // Keep the invalid draft visible so the user can fix it.
                }
              }}
              className="rounded px-2 py-1 text-[11px] text-text-secondary hover:bg-text-primary/5 hover:text-text-primary"
            >
              {i18n.t('contextUi.actions.format', { ns: 'editorUi' })}
            </button>
          </div>
          <textarea
            value={draftDefault}
            onChange={(event) => setDraftDefault(event.target.value)}
            placeholder={i18n.t('contextUi.variables.defaultPlaceholder', { ns: 'editorUi' })}
            className="min-h-[132px] w-full resize-y rounded border border-border-ide bg-bg-sidebar/50 px-3 py-2 font-mono text-[12px] leading-5 text-text-primary outline-none placeholder:text-text-muted focus:border-primary"
          />
          {draftDefaultResult.error ? (
            <div className="mt-1 text-[10px] text-danger">{draftDefaultResult.error}</div>
          ) : null}
        </div>
      </div>

      <div className="flex h-12 shrink-0 items-center justify-end gap-2 border-t border-border-ide bg-bg-sidebar px-4">
        <button
          type="button"
          onClick={onClose}
          className="min-w-[120px] rounded border border-border-ide bg-bg-panel px-4 py-2 text-[12px] text-text-secondary hover:bg-bg-sidebar hover:text-text-primary"
        >
          {i18n.t('cancel', { ns: 'common' })}
        </button>
        <button
          type="button"
          data-testid={
            mode === 'create'
              ? isState
                ? 'confirm-add-state'
                : 'confirm-add-param'
              : 'page-context-save-variable'
          }
          onClick={handleSave}
          disabled={saveDisabled}
          className="min-w-[140px] rounded bg-primary px-4 py-2 text-[12px] font-medium text-white disabled:cursor-not-allowed disabled:opacity-50"
        >
          {i18n.t('save', { ns: 'common' })}
        </button>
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
  useCurrentLocale();
  return (
    <div className="rounded-lg border border-dashed border-border-ide px-3 py-3 text-[12px] leading-relaxed text-text-secondary/70">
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
  useCurrentLocale();
  const [isOpen, setIsOpen] = useState(true);

  return (
    <div className="shrink-0 overflow-hidden rounded-[10px] border border-border-ide bg-bg-panel">
      <div
        className="group flex cursor-pointer items-center justify-between gap-2 px-3 py-2.5 text-left text-text-primary"
        onClick={() => setIsOpen((current) => !current)}
      >
        <div className="flex min-w-0 flex-1 items-center gap-2">
          {isOpen ? (
            <ChevronDown size={14} strokeWidth={1.5} className="shrink-0 text-text-secondary" />
          ) : (
            <ChevronRight size={14} strokeWidth={1.5} className="shrink-0 text-text-secondary" />
          )}
          {icon}
          <span className="truncate text-[12px] font-semibold text-text-primary">{title}</span>
          {count !== undefined && count > 0 && (
            <span className="inline-flex h-[18px] min-w-[18px] shrink-0 items-center justify-center rounded-full bg-text-primary/[0.05] px-1.5 text-center text-[10px] text-text-secondary/70">
              {count}
            </span>
          )}
        </div>

        {onAdd && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              setIsOpen(true);
              onAdd();
            }}
            className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-md border border-border-ide bg-bg-sidebar text-text-secondary transition-colors hover:border-primary/40 hover:text-primary"
            title={i18n.t('contextUi.actions.new', { ns: 'editorUi' })}
          >
            <Plus size={14} strokeWidth={2} />
          </button>
        )}
      </div>

      {isOpen && (
        <div className="flex flex-col gap-1 border-t border-border-ide px-2.5 py-2.5">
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
  issueCount = 0,
  isFunction = false,
  refCount,
  onClick,
  onDelete,
}: {
  name: string;
  type: string;
  value: string;
  issueCount?: number | undefined;
  isFunction?: boolean | undefined;
  refCount?: number | undefined;
  onClick?: (() => void) | undefined;
  onDelete?: (() => void) | undefined;
}) {
  useCurrentLocale();
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const showValue = value && value !== '—';
  const hasIssue = issueCount > 0;
  const refCountValue = refCount ?? 0;
  const showRefCount = typeof refCount === 'number';
  const refCountLabel = refCountValue > 99 ? '99+' : String(refCountValue);
  const refCountTitle =
    refCountValue === 0
      ? i18n.t('contextUi.variables.unreferenced', { ns: 'editorUi' })
      : i18n.t('contextUi.variables.references', { ns: 'editorUi', count: refCountValue });
  return (
    <div
      className={`group relative flex min-h-[28px] flex-col rounded-md border border-transparent px-2 py-1.5 text-[11px] text-text-secondary transition-colors ${onClick ? 'cursor-pointer hover:border-primary/30 hover:bg-primary/5' : 'hover:border-border-ide/30 hover:bg-text-primary/5'} ${hasIssue ? 'border-red-500/50 bg-red-500/5' : ''}`}
      onClick={confirmingDelete ? undefined : onClick}
    >
      <div
        className={`flex justify-between items-center pr-1 ${showValue && !confirmingDelete ? 'mb-1.5' : ''}`}
      >
        <div className="flex items-center gap-2 overflow-hidden flex-1">
          <span
            className={`text-[12px] font-mono font-medium ${hasIssue ? 'text-red-500' : isFunction ? 'text-yellow-600 dark:text-yellow-400' : 'text-primary'} truncate`}
            title={name}
          >
            {name}
          </span>
          <span className="text-[10px] text-text-secondary/60 shrink-0">{type}</span>
          {hasIssue ? (
            <span className="inline-flex h-[14px] min-w-[14px] items-center justify-center rounded-full border border-red-500/40 bg-red-500/20 px-1 text-[10px] text-red-500">
              {issueCount > 99 ? '99+' : issueCount}
            </span>
          ) : null}
          {showRefCount ? (
            <span
              data-testid={`context-ref-count-${name}`}
              title={refCountTitle}
              className={`inline-flex h-[14px] min-w-[14px] items-center justify-center rounded-full border px-1 text-[10px] leading-none ${
                refCountValue === 0
                  ? 'border-amber-500/40 bg-amber-500/10 text-amber-600 dark:text-amber-300'
                  : 'border-primary/25 bg-primary/10 text-primary'
              }`}
            >
              {refCountLabel}
            </span>
          ) : null}
        </div>

        {onDelete && !confirmingDelete && (
          <button
            type="button"
            data-testid={`delete-${name}`}
            onClick={(e) => {
              e.stopPropagation();
              setConfirmingDelete(true);
            }}
            className="p-1 text-text-secondary/40 hover:text-red-500 opacity-0 group-hover:opacity-100 transition-all rounded hover:bg-red-500/10 ml-2"
            title={i18n.t('delete', { ns: 'common' })}
          >
            <Trash2 size={12} strokeWidth={2} />
          </button>
        )}
      </div>

      {/* Delete confirmation */}
      {confirmingDelete ? (
        <div className="mt-1 flex flex-col gap-1.5 rounded border border-red-500/30 bg-red-500/5 px-2 py-1.5">
          <div className="text-[11px] font-sans leading-relaxed text-red-600 dark:text-red-400">
            {i18n.t('contextUi.variables.confirmDelete', { ns: 'editorUi' })}
            <span className="font-mono font-semibold">{name}</span>？
            {refCountValue > 0 ? (
              <span className="ml-1 font-semibold">
                {i18n.t('contextUi.variables.referenceCount', {
                  ns: 'editorUi',
                  count: refCountValue,
                })}
              </span>
            ) : (
              <span className="ml-1 text-text-secondary/70">
                {i18n.t('contextUi.variables.noReferences', { ns: 'editorUi' })}
              </span>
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
              {i18n.t('cancel', { ns: 'common' })}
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
              {refCountValue > 0
                ? i18n.t('contextUi.variables.deleteReferences', {
                    ns: 'editorUi',
                    count: refCountValue,
                  })
                : i18n.t('delete', { ns: 'common' })}
            </button>
          </div>
        </div>
      ) : null}

      {showValue && !confirmingDelete && (
        <div
          className="truncate rounded-sm border border-border-ide/40 bg-bg-sidebar px-2 py-1 font-mono text-[10px] text-text-secondary/90"
          title={value}
        >
          {value}
        </div>
      )}
    </div>
  );
}
