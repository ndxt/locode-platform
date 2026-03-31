import React, { useState, useRef } from 'react';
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
import { createPortal } from 'react-dom';
const LogicOverlay = React.lazy(() => import('@shenbi/editor-plugin-logic-flow').then(m => ({ default: m.LogicOverlay })));
import { useTranslation } from '@shenbi/i18n';
import type {
  PageSchema,
  StateFieldDef,
  ComputedFieldDef,
  DataSourceDef,
  SyncToUrlDef,
} from '@shenbi/schema';

// ---------------------------------------------------------------------------
// Props
// ---------------------------------------------------------------------------

export interface PagePanelProps {
  schema?: PageSchema | undefined;
  onPatchSchema?: ((patch: Partial<PageSchema>) => void) | undefined;
}

// ---------------------------------------------------------------------------
// Component
// ---------------------------------------------------------------------------

export function PagePanel({ schema, onPatchSchema }: PagePanelProps) {
  const { t } = useTranslation('editorUi');

  const [addingState, setAddingState] = useState(false);
  const [newStateKey, setNewStateKey] = useState('');
  const [newStateDefault, setNewStateDefault] = useState('');

  const [addingMethod, setAddingMethod] = useState(false);
  const [newMethodName, setNewMethodName] = useState('');
  const [activeMethodId, setActiveMethodId] = useState<string | null>(null);

  const containerRef = useRef<HTMLDivElement>(null);
  const [overlayStyle, setOverlayStyle] = useState({ left: 312, top: 0, bottom: 0 });

  const handleOpenMethod = (name: string) => {
    if (containerRef.current) {
      const rect = containerRef.current.getBoundingClientRect();
      setOverlayStyle({
        left: rect.right,
        top: Math.max(0, rect.top),
        bottom: Math.max(0, window.innerHeight - rect.bottom)
      });
    }
    setActiveMethodId(`method:${name}`);
  };

  if (!schema) {
    return (
      <div className="flex flex-col h-full bg-bg-sidebar text-text-primary items-center justify-center p-6">
        <span className="text-[12px] text-text-secondary/70 text-center leading-relaxed">
          {t('pagePanel.noSchema', { defaultValue: '当前文件不是页面类型，无法展示页面数据。' })}
        </span>
      </div>
    );
  }

  const paramsEntries = Object.entries(schema.params ?? {});
  const stateEntries = Object.entries(schema.state ?? {});
  const computedEntries = Object.entries(schema.computed ?? {});
  const dataSourceEntries = Object.entries(schema.dataSources ?? {});
  const syncToUrlEntries = schema.syncToUrl ?? [];
  const methodEntries = Object.entries(schema.methods ?? {});

  // Handlers for State CRUD
  const handleAddState = () => {
    if (!newStateKey.trim()) return;
    if (!onPatchSchema) return;

    let parsedDefault: any = newStateDefault;
    try {
      parsedDefault = JSON.parse(newStateDefault);
    } catch {
      // If it fails to parse as JSON, keep it as string
    }

    onPatchSchema({
      state: {
        ...(schema.state ?? {}),
        [newStateKey.trim()]: {
          type: typeof parsedDefault,
          default: parsedDefault,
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

  const handleAddMethod = () => {
    const name = newMethodName.trim();
    if (!name || !onPatchSchema) return;

    onPatchSchema({
      methods: {
        ...(schema.methods ?? {}),
        [name]: { body: [] },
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
    <div ref={containerRef} className="flex flex-col h-full bg-bg-sidebar text-text-primary overflow-y-auto">
      <div className="p-2 border-b border-border-ide/50 flex items-center justify-between sticky top-0 bg-bg-panel z-10 shrink-0">
        <span className="text-[11px] font-semibold text-text-secondary uppercase opacity-80 pl-1">
          {t('pagePanel.title')}
        </span>
      </div>

      <div className="p-2 flex flex-col gap-3">
        {/* Params */}
        <DataGroup
          title={t('pagePanel.params')}
          icon={<Database size={14} strokeWidth={1.5} className="text-primary" />}
          count={paramsEntries.length}
        >
          {paramsEntries.length === 0 ? (
            <EmptyHint text={t('pagePanel.empty', { category: t('pagePanel.params'), defaultValue: '暂无页面参数' })} />
          ) : (
            paramsEntries.map(([name, value]) => (
              <DataItem key={name} name={name} type={typeof value} value={formatValue(value)} />
            ))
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
                  type={(def as StateFieldDef).type ?? 'any'}
                  value={formatValue((def as StateFieldDef).default)}
                  onDelete={onPatchSchema ? () => handleDeleteState(name) : undefined}
                />
              ))}
              {addingState && (
                <div className="flex flex-col gap-1.5 p-2 bg-text-primary/5 rounded-md border border-primary/30 shadow-inner">
                  <input
                    autoFocus
                    type="text"
                    placeholder="变量名 (如 modalVisible)"
                    value={newStateKey}
                    onChange={(e) => setNewStateKey(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') handleAddState();
                      if (e.key === 'Escape') setAddingState(false);
                    }}
                    className="w-full bg-bg-panel border border-border-ide rounded-sm px-2 py-1 text-[11px] outline-none focus:border-primary/50"
                  />
                  <input
                    type="text"
                    placeholder="默认值 (可选，支持JSON)"
                    value={newStateDefault}
                    onChange={(e) => setNewStateDefault(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') handleAddState();
                      if (e.key === 'Escape') setAddingState(false);
                    }}
                    className="w-full bg-bg-panel border border-border-ide rounded-sm px-2 py-1 text-[11px] outline-none focus:border-primary/50"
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
          title="页面动作 (Methods)"
          icon={<Code size={14} strokeWidth={1.5} className="text-yellow-600 dark:text-yellow-400" />}
          count={methodEntries.length}
          onAdd={onPatchSchema ? () => setAddingMethod(true) : undefined}
        >
          {methodEntries.length === 0 && !addingMethod ? (
            <EmptyHint text="暂无动作或方法" />
          ) : (
            <>
              {methodEntries.map(([name, def]) => (
                <div key={name}>
                  <DataItem
                    name={name}
                    type={`${def.body?.length ?? 0} actions`}
                    value="点击编排逻辑流"
                    onClick={() => handleOpenMethod(name)}
                    onDelete={onPatchSchema ? () => handleDeleteMethod(name) : undefined}
                  />
                </div>
              ))}
              {addingMethod && (
                <div className="flex flex-col gap-1.5 p-2 bg-text-primary/5 rounded-md border border-primary/30 shadow-inner mb-1">
                  <input
                    autoFocus
                    type="text"
                    placeholder="新方法名 (如 onSubmit)"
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

      {/* Logic Overlay Portal */}
      {activeMethodId && (
        <>
          <div 
            className="fixed inset-0 z-[9995] bg-black/20 transition-opacity" 
            onClick={() => setActiveMethodId(null)}
          />
          <div 
            className="fixed z-[9999] bg-bg-panel border-l border-r border-border-ide/60 shadow-[20px_0_40px_rgba(0,0,0,0.2)] flex flex-col animate-in slide-in-from-left-4 duration-200"
            style={{ 
              left: `${overlayStyle.left}px`, 
              top: `${overlayStyle.top}px`,
              bottom: `${overlayStyle.bottom}px`,
              width: '760px', 
              maxWidth: `calc(100vw - ${overlayStyle.left}px)` 
            }}
          >
            <React.Suspense fallback={<div className="flex h-full items-center justify-center text-[12px] text-text-secondary/50">加载逻辑流面板中...</div>}>
              <LogicOverlay
                schema={schema}
                onPatchSchema={onPatchSchema}
                selectedId={activeMethodId}
                onClose={() => setActiveMethodId(null)}
              />
            </React.Suspense>
          </div>
        </>
      )}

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
  isFunction = false,
  onClick,
  onDelete,
}: {
  name: string;
  type: string;
  value: string;
  isFunction?: boolean | undefined;
  onClick?: (() => void) | undefined;
  onDelete?: (() => void) | undefined;
}) {
  return (
    <div 
      className={`flex flex-col group py-1.5 px-2 rounded-md transition-colors border ${onClick ? 'cursor-pointer hover:border-primary/30 border-transparent hover:bg-primary/5' : 'hover:bg-text-primary/5 border-transparent hover:border-border-ide/30'} relative`}
      onClick={onClick}
    >
      <div className="flex justify-between items-center mb-1.5 pr-5">
        <span
          className={`text-[12px] font-mono font-medium ${isFunction ? 'text-yellow-600 dark:text-yellow-400' : 'text-primary'} truncate`}
          title={name}
        >
          {name}
        </span>
        <span className="text-[10px] text-text-secondary/80 shrink-0">{type}</span>
      </div>
      <div className="text-[11px] font-mono text-text-secondary/90 bg-text-primary/[0.02] px-2 py-1 rounded-sm border border-border-ide/30 truncate" title={value}>
        {value}
      </div>
      
      {onDelete && (
        <button
          onClick={(e) => {
            e.stopPropagation();
            onDelete();
          }}
          className="absolute top-1.5 right-1.5 p-1 text-text-secondary/40 hover:text-red-500 opacity-0 group-hover:opacity-100 transition-all rounded hover:bg-red-500/10"
          title="删除"
        >
          <Trash2 size={12} strokeWidth={2} />
        </button>
      )}
    </div>
  );
}
