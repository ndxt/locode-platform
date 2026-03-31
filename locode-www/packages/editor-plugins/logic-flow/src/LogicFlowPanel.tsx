import React, { useMemo, useState, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { useTranslation } from '@shenbi/i18n';
import * as LucideIcons from 'lucide-react';
import { ChevronRight, Code, Play, Terminal, Eye, Search, Plus, Trash2, Edit3, X, Zap, Check, Globe } from 'lucide-react';
import { PalettePanel, type PaletteAssetGroup } from '@shenbi/editor-ui';
import type { PageSchema, Action, ActionChain, MethodDef, WatcherDef, ActionContract, ActionParamDef } from '@shenbi/schema';
import {
  DndContext,
  closestCenter,
  KeyboardSensor,
  PointerSensor,
  useSensor,
  useSensors,
  DragEndEvent,
} from '@dnd-kit/core';
import {
  arrayMove,
  SortableContext,
  sortableKeyboardCoordinates,
  verticalListSortingStrategy,
  useSortable,
} from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';

function renderIcon(iconName?: string, size = 18, color?: string) {
  if (!iconName) return <LucideIcons.Box size={size} color={color} />;
  const IconComponent = (LucideIcons as any)[iconName];
  if (!IconComponent) return <LucideIcons.Box size={size} color={color} />;
  return <IconComponent size={size} strokeWidth={1.5} color={color} />;
}

// ---------------------------------------------------------------------------
// Props
// ---------------------------------------------------------------------------

export interface LogicFlowPanelProps {
  schema?: PageSchema | undefined;
  onPatchSchema?: ((patch: Partial<PageSchema>) => void) | undefined;
}

// ---------------------------------------------------------------------------
// Action type → icon/color mapping
// ---------------------------------------------------------------------------

import { ACTION_CONTRACTS } from '@shenbi/schema';

const ACTION_TYPE_META: Record<string, { icon: string; color: string; group: string; description?: string }> =
  Object.fromEntries(
    Object.entries(ACTION_CONTRACTS).map(([type, c]) => [
      type,
      { icon: c.icon, color: c.color, group: c.group, description: c.description },
    ]),
  );

// ---------------------------------------------------------------------------
// Types & Helper to list all logic flows
// ---------------------------------------------------------------------------

export type ActionFlowCategory = 'method' | 'lifecycle' | 'watcher' | 'datasource';

export interface ActionFlowDef {
  id: string; // unique internal id for active tracking
  name: string;
  category: ActionFlowCategory;
  body: ActionChain;
  params?: any;
  extra?: string | undefined;
}

export function buildActionFlowList(schema: PageSchema): ActionFlowDef[] {
  if (!schema) return [];
  const list: ActionFlowDef[] = [];

  // Methods
  for (const [name, def] of Object.entries(schema.methods ?? {})) {
    const method = def as MethodDef;
    list.push({
      id: `method:${name}`,
      name,
      category: 'method',
      body: method.body ?? [],
      params: method.params,
    });
  }

  // Lifecycle
  if (schema.lifecycle) {
    const lc = schema.lifecycle;
    if (lc.onLoad) {
      list.push({ id: 'lifecycle:onLoad', name: 'onLoad', category: 'lifecycle', body: lc.onLoad, extra: '页面加载' });
    }
    if (lc.onMount) {
      list.push({ id: 'lifecycle:onMount', name: 'onMount', category: 'lifecycle', body: lc.onMount, extra: '组件挂载' });
    }
    if (lc.onUnmount) {
      list.push({ id: 'lifecycle:onUnmount', name: 'onUnmount', category: 'lifecycle', body: lc.onUnmount, extra: '组件卸载' });
    }
  }

  // Watchers
  for (const [i, w] of (schema.watchers ?? []).entries()) {
    const watcher = w as WatcherDef;
    const watch = Array.isArray(watcher.watch) ? watcher.watch.join(', ') : watcher.watch;
    list.push({
      id: `watcher:${i}`,
      name: `watch(${watch})`,
      category: 'watcher',
      body: watcher.handler ?? [],
      extra: watcher.immediate ? 'immediate' : undefined,
    });
  }

  return list;
}

// ---------------------------------------------------------------------------
// Helper: get action summary text
// ---------------------------------------------------------------------------

function getActionSummary(action: Action): string {
  const a = action as any;
  switch (action.type) {
    case 'setState': return `${a.key} = ${truncate(String(a.value ?? ''), 30)}`;
    case 'callMethod': return `${a.name}()`;
    case 'callProp': return `props.${a.name}()`;
    case 'fetch': return `${a.method ?? 'GET'} ${truncate(String(a.url ?? a.datasource ?? ''), 30)}`;
    case 'callGateway': return `Gateway: ${truncate(String(a.gatewayFileId ?? ''), 30)}`;
    case 'navigate': return a.back ? '← back' : `→ ${truncate(String(a.to ?? ''), 30)}`;
    case 'setQuery': return `?${Object.keys(a.query ?? {}).join('&')}`;
    case 'message': return `[${a.level ?? 'info'}] ${truncate(String(a.content ?? ''), 25)}`;
    case 'notification': return `[${a.level ?? 'info'}] ${truncate(String(a.message ?? ''), 25)}`;
    case 'confirm': return `确认: ${truncate(String(a.title ?? ''), 25)}`;
    case 'modal': return `Modal#${a.id} ${a.open ? 'open' : 'close'}`;
    case 'drawer': return `Drawer#${a.id} ${a.open ? 'open' : 'close'}`;
    case 'validate': return `验证 ${a.formRef}`;
    case 'resetForm': return `重置 ${a.formRef}`;
    case 'setFormField': return `${a.formRef}.${a.field} = ${truncate(String(a.value ?? ''), 20)}`;
    case 'condition': return `if ... then${a.else ? '/else' : ''}`;
    case 'loop': return `循环 (${truncate(String(a.data ?? ''), 20)})`;
    case 'batch': return `批量 (${a.actions?.length ?? 0} 个动作)`;
    case 'debounce': return `防抖 ${a.wait}ms`;
    case 'throttle': return `节流 ${a.wait}ms`;
    case 'delay': return `等待 ${a.wait}ms`;
    case 'tryCatch': return `try { ${a.body?.length ?? 0} } catch { ${a.catch?.length ?? 0} }`;
    case 'script': return `脚本 (${a.code?.length ?? 0} chars)`;
    case 'copy': return `复制: ${truncate(String(a.text ?? ''), 25)}`;
    case 'download': return `下载: ${truncate(String(a.url ?? ''), 25)}`;
    case 'emit': return `事件: ${a.event}`;
    case 'openUrl': return `${a.newTab !== false ? '🔗' : '→'} ${truncate(String(a.url ?? ''), 25)}`;
    default: return String(a.type ?? 'unknown');
  }
}

function truncate(str: string, maxLen: number): string {
  return str.length > maxLen ? `${str.slice(0, maxLen)}…` : str;
}

// ---------------------------------------------------------------------------
// Connector Line & Insert Point
// ---------------------------------------------------------------------------

function ConnectorInsertPoint({ onInsert, isFirst, isLast }: { onInsert: (type: string) => void, isFirst?: boolean, isLast?: boolean }) {
  const [showSearch, setShowSearch] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const inputRef = React.useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (showSearch && inputRef.current) {
      inputRef.current.focus();
    }
  }, [showSearch]);

  const filteredTypes = useMemo(() => {
    if (!showSearch) return [];
    const q = searchQuery.toLowerCase();
    return Object.entries(ACTION_CONTRACTS)
      .filter(([type, c]) =>
        !q ||
        type.toLowerCase().includes(q) ||
        c.displayName.includes(q) ||
        c.displayNameEn.toLowerCase().includes(q) ||
        c.description.includes(q)
      )
      .map(([actionType, c]) => ({ actionType, displayName: c.displayName, displayNameEn: c.displayNameEn, icon: c.icon, color: c.color, group: c.group, description: c.description }));
  }, [showSearch, searchQuery]);

  // A more visible grey/blue color typical in flow editors (Slate 300 in light mode, Slate 600 in dark)
  const lineClass = "w-[2px] h-4 bg-slate-300 dark:bg-slate-600";

  return (
    <div className="flex flex-col items-center py-0 relative group/connector" style={{ minHeight: showSearch ? 'auto' : '24px' }}>
      {/* Vertical Connector Line */}
      <div className={`${lineClass} ${isFirst ? 'opacity-0' : ''}`} />

      {/* ⊕ Insert Button */}
      <button
        onClick={() => { setShowSearch(!showSearch); setSearchQuery(''); }}
        className={`w-5 h-5 rounded-full flex items-center justify-center transition-all z-10 ${
          showSearch
            ? 'bg-primary text-white shadow-md shadow-primary/30 scale-110'
            : 'bg-bg-panel border border-border-ide/80 text-text-secondary/60 hover:border-primary hover:text-primary hover:bg-primary/10 hover:scale-110'
        }`}
        title="插入 Action"
      >
        {showSearch ? <X size={10} strokeWidth={3} /> : <Plus size={10} strokeWidth={3} />}
      </button>

      {/* Inline Search Panel (Hidden lines omitted) */}
      {showSearch && (
        <div className="w-full mt-1 mb-1 bg-bg-panel border border-border-ide/60 rounded-lg shadow-lg overflow-hidden animate-in fade-in slide-in-from-top-2 duration-200 z-20">
          <div className="flex items-center gap-2 px-3 py-2 border-b border-border-ide/30">
            <Search size={13} className="text-text-secondary/50 shrink-0" />
            <input
              ref={inputRef}
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Escape') { setShowSearch(false); }
                if (e.key === 'Enter' && filteredTypes.length > 0 && filteredTypes[0]) {
                  onInsert(filteredTypes[0].actionType);
                  setShowSearch(false);
                }
              }}
              placeholder="搜索 Action 类型..."
              className="flex-1 bg-transparent text-[12px] text-text-primary outline-none placeholder:text-text-secondary/40"
            />
          </div>
          <div className="max-h-[200px] overflow-y-auto">
            {filteredTypes.map((item) => (
              <button
                key={item.actionType}
                onClick={() => { onInsert(item.actionType); setShowSearch(false); }}
                className="w-full flex items-center gap-2.5 px-3 py-2 hover:bg-primary/5 transition-colors text-left group/item"
              >
                <div className="w-5 h-5 rounded flex items-center justify-center shrink-0" style={{ backgroundColor: `${item.color}20` }}>
                  {renderIcon(item.icon, 12, item.color)}
                </div>
                <div className="flex-1 min-w-0">
                  <div className="text-[11px] font-medium text-text-primary truncate">{item.displayName}</div>
                  <div className="text-[10px] text-text-secondary/50 truncate">{item.actionType}</div>
                </div>
              </button>
            ))}
            {filteredTypes.length === 0 && (
              <div className="text-[11px] text-text-secondary/40 text-center py-4">无匹配结果</div>
            )}
          </div>
        </div>
      )}

      <div className={`${lineClass} ${isLast ? 'opacity-0' : ''}`} />
    </div>
  );
}

// ---------------------------------------------------------------------------
// Sub-chain lane for container actions (condition.then, fetch.onSuccess, etc.)
// ---------------------------------------------------------------------------

function SubChainLane({
  label,
  color,
  chain,
  onInsertAction,
  onDeleteAction,
}: {
  label: string;
  color: string;
  chain: ActionChain;
  onInsertAction: (index: number, type: string) => void;
  onDeleteAction: (index: number) => void;
}) {
  return (
    <div className="flex flex-col rounded-md border" style={{ borderColor: `${color}40`, backgroundColor: `${color}05` }}>
      <div className="flex items-center gap-1.5 px-3 py-1.5 border-b" style={{ borderColor: `${color}20`, color }}>
        <span className="text-[10px] font-semibold uppercase tracking-widest">{label}</span>
      </div>
      <div className="p-2 pt-0 flex flex-col items-center w-full">
        {chain.length === 0 ? (
          <div className="flex flex-col items-center py-1">
            <ConnectorInsertPoint onInsert={(type) => onInsertAction(0, type)} isFirst isLast />
          </div>
        ) : (
          <>
            {chain.map((action, idx) => (
              <React.Fragment key={idx}>
                <ConnectorInsertPoint onInsert={(type) => onInsertAction(idx, type)} isFirst={idx === 0} />
                <div className="w-full">
                  <ActionCard
                    action={action}
                    index={idx}
                    nested
                    onDelete={() => onDeleteAction(idx)}
                  />
                </div>
              </React.Fragment>
            ))}
            <ConnectorInsertPoint onInsert={(type) => onInsertAction(chain.length, type)} isLast />
          </>
        )}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Inline Action Property Setter
// ---------------------------------------------------------------------------

function InlineActionSetter({
  action,
  contract,
  onChange,
}: {
  action: Action;
  contract: ActionContract | undefined;
  onChange: (newAction: Action) => void;
}) {
  if (!contract) {
    return (
      <div className="text-[11px] text-text-secondary w-full">
        No contract defined for type <span className="font-mono">{action.type}</span>.
      </div>
    );
  }

  const params = (Object.values(contract.params || {}) as ActionParamDef[]) || [];
  if (params.length === 0) {
    return <div className="text-[11px] font-mono text-text-secondary/60">No properties configuration required.</div>;
  }

  return (
    <div className="flex flex-col gap-3">
      {params.map((param) => {
        const val = (action as any)[param.name] ?? param.default ?? '';
        return (
          <div key={param.name} className="flex flex-col gap-1 w-full">
            <div className="flex items-center gap-2">
              <span className="text-[11px] font-medium text-text-primary shrink-0 min-w-[70px]">
                {param.name}
              </span>
              <span className="text-[10px] text-text-secondary/60 line-clamp-1 flex-1">
                {param.description}
              </span>
              {param.required && <span className="text-[10px] text-red-500/80 shrink-0">*</span>}
            </div>

            {param.type === 'boolean' ? (
              <label className="flex items-center gap-2 text-[11px] h-7 cursor-pointer hover:bg-text-primary/5 px-2 rounded-md -ml-2 w-fit">
                <input
                  type="checkbox"
                  checked={Boolean(val)}
                  onChange={(e) => onChange({ ...action, [param.name]: e.target.checked } as Action)}
                  className="accent-primary"
                />
                启用 {param.name}
              </label>
            ) : param.type === 'enum' && param.enum ? (
              <select
                value={String(val)}
                onChange={(e) => onChange({ ...action, [param.name]: e.target.value } as Action)}
                className="w-full text-[11px] font-mono bg-bg-panel border border-border-ide/80 rounded px-2 py-1.5 focus:outline-none focus:border-primary/50 text-text-primary"
              >
                {param.enum.map((opt) => (
                  <option key={String(opt.value)} value={String(opt.value)}>
                    {opt.label} ({String(opt.value)})
                  </option>
                ))}
              </select>
            ) : param.type === 'number' ? (
              <input
                type="number"
                value={val}
                onChange={(e) => onChange({ ...action, [param.name]: Number(e.target.value) } as Action)}
                className="w-full text-[11px] font-mono bg-bg-panel border border-border-ide/80 rounded px-2 py-1.5 focus:outline-none focus:border-primary/50 text-text-primary"
                placeholder={param.default ? String(param.default) : ''}
              />
            ) : (
              // string, array, PropValue, object (render as JSON string initially for simplicity if complex)
              <input
                type="text"
                value={typeof val === 'object' ? JSON.stringify(val) : String(val)}
                onChange={(e) => {
                  let parsedValue: any = e.target.value;
                  if (param.type === 'object' || param.type === 'array') {
                    try {
                      parsedValue = JSON.parse(e.target.value);
                    } catch {
                      // fallback to string while typing
                    }
                  }
                  onChange({ ...action, [param.name]: parsedValue } as Action);
                }}
                className={`w-full text-[11px] font-mono bg-bg-panel border border-border-ide/80 rounded px-2 py-1.5 focus:outline-none focus:border-primary/50 text-text-primary ${
                  param.allowExpression !== false ? 'border-primary/20 bg-primary/[0.02]' : ''
                }`}
                placeholder={param.descriptionEn ?? param.name}
              />
            )}
          </div>
        );
      })}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Component
// ---------------------------------------------------------------------------

export interface LogicOverlayProps {
  schema: PageSchema;
  onPatchSchema?: ((patch: Partial<PageSchema>) => void) | undefined;
  selectedId: string;
  onClose: () => void;
}

export function LogicOverlay({
  schema,
  onPatchSchema,
  selectedId,
  onClose,
}: LogicOverlayProps) {
  const { t } = useTranslation('pluginSetter');
  
  // Action Palette State
  const [actionPickerPos, setActionPickerPos] = useState<{ x: number, y: number } | null>(null);

  // Selected Action State
  const [selectedActionIndex, setSelectedActionIndex] = useState<number | null>(null);

  // Editing ActionChain State
  const [editingMode, setEditingMode] = useState(false);
  const [editingJson, setEditingJson] = useState('');
  const [editError, setEditError] = useState<string | null>(null);

  const flowList = useMemo(() => buildActionFlowList(schema), [schema]);

  const selectedFlow = useMemo(
    () => flowList.find((f) => f.id === selectedId),
    [flowList, selectedId],
  );

  // Generate persistent IDs for sortable items
  const [sortableItems, setSortableItems] = useState<{ id: string; action: Action }[]>([]);

  // Sync edit content when switching flows
  useEffect(() => {
    setSelectedActionIndex(null); // Reset ONLY on flow switch
  }, [selectedFlow?.id]);

  useEffect(() => {
    if (selectedFlow) {
      setEditingJson(JSON.stringify(selectedFlow.body, null, 2));
      setEditError(null);
      
      // Preserve existing IDs if they matched the previous array size to avoid re-rendering
      setSortableItems((prev) => {
        const newArr = selectedFlow.body;
        return newArr.map((action, i) => {
          if (prev[i]?.action === action) return prev[i];
          const uid = (action as any)._id || Math.random().toString(36).substr(2, 9);
          // Persist the ID so it survives shallow cloning during inline editing
          if (!(action as any)._id) {
             (action as any)._id = uid;
          }
          return { id: uid, action };
        });
      });
    }
  }, [selectedFlow?.id, selectedFlow?.body]);

  const sensors = useSensors(
    useSensor(PointerSensor, {
      activationConstraint: {
        distance: 5,
      },
    }),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
    })
  );

  const handleDragEnd = (event: DragEndEvent) => {
    const { active, over } = event;
    if (!over || active.id === over.id || !selectedFlow || !schema || !onPatchSchema) {
      return;
    }

    const oldIndex = sortableItems.findIndex((s) => s.id === active.id);
    const newIndex = sortableItems.findIndex((s) => s.id === over.id);

    // Reorder the actions array
    const newBody = arrayMove(selectedFlow.body, oldIndex, newIndex);
    
    // Update Schema
    const newSchema = { ...schema };
    if (selectedFlow.category === 'method') {
      newSchema.methods = {
        ...(newSchema.methods ?? {}),
        [selectedFlow.name]: {
          ...newSchema.methods?.[selectedFlow.name],
          body: newBody,
        },
      };
      onPatchSchema(newSchema);
    }
  };

  const handleSaveActionChain = () => {
    if (!selectedFlow || !onPatchSchema || !schema) return;
    try {
      const parsed = JSON.parse(editingJson);
      if (!Array.isArray(parsed)) throw new Error('ActionChain must be an Array');
      
      const newSchema = { ...schema };
      
      if (selectedFlow.category === 'method') {
        newSchema.methods = {
          ...(newSchema.methods ?? {}),
          [selectedFlow.name]: {
            ...newSchema.methods?.[selectedFlow.name],
            body: parsed
          }
        };
      }
      onPatchSchema(newSchema);
      setEditingMode(false);
      setEditError(null);
    } catch (e: any) {
      setEditError(e.message);
    }
  };

  /** Patch the body of the currently selected flow method */
  const patchFlowBody = (newBody: ActionChain) => {
    if (!onPatchSchema || !schema || !selectedFlow || selectedFlow.category !== 'method') return;
    const newSchema = { ...schema };
    newSchema.methods = {
      ...(newSchema.methods ?? {}),
      [selectedFlow.name]: {
        ...newSchema.methods?.[selectedFlow.name],
        body: newBody as any,
      },
    };
    onPatchSchema(newSchema);
  };

  /** Insert a new action at a specific index using its defaultTemplate */
  const insertActionAt = (index: number, type: string) => {
    if (!selectedFlow || !schema) return;
    const template = ACTION_CONTRACTS[type]?.defaultTemplate ?? { type };
    const newBody = [...selectedFlow.body];
    newBody.splice(index, 0, { ...template } as unknown as Action);
    patchFlowBody(newBody);
  };

  if (!selectedFlow) {
    return null;
  }

  return (
    <div className="flex w-full h-full bg-bg-panel text-text-primary overflow-hidden">
      {/* Main Content Area: Action Chain Detail */}
      <div className="flex-1 flex flex-col bg-bg-canvas min-w-0">
        {/* Detail Header */}
        <div className="p-3 border-b border-border-ide/50 bg-bg-sidebar flex items-center justify-between shrink-0 h-10">
          <div className="flex items-center gap-2 min-w-0">
            <CategoryIcon category={selectedFlow.category} />
            <h3 className="text-[13px] font-medium truncate">{selectedFlow.name}</h3>
          </div>
          <div className="flex gap-2 shrink-0 items-center">
            {selectedFlow.params && selectedFlow.params.length > 0 && (
              <span className="text-[10px] bg-primary/10 text-primary px-2 py-0.5 rounded-md border border-primary/20 font-medium">
                {selectedFlow.params.length} params
              </span>
            )}
            <span className="text-[10px] bg-text-primary/[0.05] text-text-secondary px-2 py-0.5 rounded-md font-medium mr-2">
              {selectedFlow.body.length} actions
            </span>
            
            {onPatchSchema && selectedFlow.category === 'method' && (
              <button
                onClick={() => {
                  setEditingMode(!editingMode);
                  setEditingJson(JSON.stringify(selectedFlow.body, null, 2));
                  setEditError(null);
                }}
                className={`text-[11px] px-2 py-1 rounded flex items-center gap-1 transition-colors ${
                  editingMode ? 'bg-primary text-white hover:bg-primary/90' : 'bg-bg-activity-bar text-text-secondary hover:text-text-primary hover:bg-border-ide/40 border border-border-ide/40'
                }`}
              >
                <Edit3 size={12} />
                {editingMode ? '退出编辑' : '编辑 JSON'}
              </button>
            )}
            <button
              onClick={onClose}
              className="ml-2 w-6 h-6 flex items-center justify-center text-text-secondary hover:text-primary hover:bg-primary/10 rounded-md transition-colors"
              title="关闭"
            >
              <X size={14} />
            </button>
          </div>
        </div>

              <div className="flex-1 overflow-y-auto p-4 flex flex-col relative">
                {editingMode ? (
                  <div className="flex-1 flex flex-col gap-2 h-full">
                    <textarea 
                      value={editingJson}
                      onChange={(e) => setEditingJson(e.target.value)}
                      className="flex-1 w-full bg-bg-sidebar border border-border-ide rounded-md p-3 font-mono text-[12px] focus:outline-none focus:border-primary/50 text-text-primary"
                      placeholder={`[\n  {\n    "type": "message",\n    "content": "Hello"\n  }\n]`}
                    />
                    {editError && <div className="text-red-400 text-[11px] px-1">{editError}</div>}
                    <div className="flex justify-end gap-2 shrink-0">
                      <button onClick={handleSaveActionChain} className="bg-primary hover:bg-primary/90 text-white rounded px-4 py-1.5 text-[12px] font-medium flex items-center gap-1">
                        <Check size={14} /> 保存修改
                      </button>
                    </div>
                  </div>
                ) : (
                  selectedFlow.body.length === 0 ? (
                    <div className="text-[12px] text-text-secondary/60 text-center py-8 flex flex-col items-center gap-3">
                      <span>该流暂无 Action 定义</span>
                      {onPatchSchema && selectedFlow.category === 'method' && (
                        <ConnectorInsertPoint isFirst isLast onInsert={(type) => {
                          if (!schema) return;
                          const template = ACTION_CONTRACTS[type]?.defaultTemplate ?? { type };
                          const newBody = [{ ...template } as unknown as Action];
                          const newSchema = { ...schema };
                          newSchema.methods = {
                            ...(newSchema.methods ?? {}),
                            [selectedFlow.name]: {
                              ...newSchema.methods?.[selectedFlow.name],
                              body: newBody as any,
                            },
                          };
                          onPatchSchema(newSchema);
                        }} />
                      )}
                    </div>
                  ) : (
                    <div className="flex flex-col items-stretch">
                       <DndContext
                        sensors={sensors}
                        collisionDetection={closestCenter}
                        onDragEnd={handleDragEnd}
                       >
                        <SortableContext items={sortableItems.map(s => s.id)} strategy={verticalListSortingStrategy}>
                          <div className="flex flex-col items-center">
                            {onPatchSchema && selectedFlow.category === 'method' && (
                              <ConnectorInsertPoint onInsert={(type) => insertActionAt(0, type)} isFirst />
                            )}
                            {sortableItems.map((item, index) => (
                              <React.Fragment key={item.id}>
                                <div className="w-full">
                                  <SortableActionCard
                                    id={item.id}
                                    action={item.action}
                                    index={index}
                                    isActive={selectedActionIndex === index}
                                    onClick={() => setSelectedActionIndex(selectedActionIndex === index ? null : index)}
                                    onDelete={
                                      onPatchSchema && selectedFlow.category === 'method'
                                        ? () => {
                                            const newBody = [...selectedFlow.body];
                                            newBody.splice(index, 1);
                                            patchFlowBody(newBody);
                                            setSelectedActionIndex(null);
                                          }
                                        : undefined
                                    }
                                    onInsertInSubChain={(subChainName, subIdx, type) => {
                                      if (!onPatchSchema || !schema || selectedFlow.category !== 'method') return;
                                      const template = ACTION_CONTRACTS[type]?.defaultTemplate ?? { type };
                                      const newBody = [...selectedFlow.body];
                                      const action = { ...newBody[index] } as any;
                                      const chain = Array.isArray(action[subChainName]) ? [...action[subChainName]] : [];
                                      chain.splice(subIdx, 0, { ...template });
                                      action[subChainName] = chain;
                                      newBody[index] = action;
                                      patchFlowBody(newBody);
                                    }}
                                    onDeleteInSubChain={(subChainName, subIdx) => {
                                      if (!onPatchSchema || !schema || selectedFlow.category !== 'method') return;
                                      const newBody = [...selectedFlow.body];
                                      const action = { ...newBody[index] } as any;
                                      const chain = Array.isArray(action[subChainName]) ? [...action[subChainName]] : [];
                                      chain.splice(subIdx, 1);
                                      action[subChainName] = chain;
                                      newBody[index] = action;
                                      patchFlowBody(newBody);
                                    }}
                                    onChange={(newAction) => {
                                      if (!onPatchSchema || !schema || selectedFlow.category !== 'method') return;
                                      const newBody = [...selectedFlow.body];
                                      newBody[index] = newAction;
                                      patchFlowBody(newBody);
                                    }}
                                  />
                                </div>
                                {/* ⊕ Insert Point after each card */}
                                {onPatchSchema && selectedFlow.category === 'method' && (
                                  <ConnectorInsertPoint onInsert={(type) => insertActionAt(index + 1, type)} isLast={index === sortableItems.length - 1} />
                                )}
                              </React.Fragment>
                            ))}
                          </div>
                        </SortableContext>
                       </DndContext>
                    </div>
                  )
                )}
              </div>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Action Palette Helper
// ---------------------------------------------------------------------------

function buildLogicFlowPaletteAssets(): PaletteAssetGroup[] {
  const groupNames: Record<string, string> = {
    state: '状态与属性', data: '数据加载', nav: '路由导航', feedback: '消息反馈',
    overlay: '视图覆盖', form: '表单控制', flow: '逻辑控制', advanced: '高级能力'
  };

  const groupsObj: Record<string, any[]> = {};
  Object.keys(groupNames).forEach(g => { groupsObj[g] = []; });
  
  Object.entries(ACTION_TYPE_META).forEach(([type, meta]) => {
     if (groupsObj[meta.group]) {
       groupsObj[meta.group]!.push({
         id: type,
         type: type,
         name: type,
         description: meta.description || type,
         icon: meta.icon,
         color: meta.color,
         sourceType: 'logic-flow',
         groupId: meta.group,
         groupName: groupNames[meta.group] || meta.group,
         insertable: true,
         draggable: false,
         visibility: { sidebar: true, 'quick-insert': true, 'edge-insert': true },
         dragPayload: { kind: 'component', type }
       });
     }
  });

  return Object.keys(groupsObj).map(groupId => ({
    id: groupId,
    name: groupNames[groupId] || groupId,
    assets: groupsObj[groupId]!
  })).filter(g => g.assets && g.assets.length > 0);
}

function CategoryIcon({ category }: { category: ActionFlowDef['category'] }) {
  switch (category) {
    case 'method': return <Terminal size={16} strokeWidth={1.5} className="text-primary shrink-0" />;
    case 'datasource': return <Globe size={16} strokeWidth={1.5} className="text-green-500 shrink-0" />;
    case 'lifecycle': return <Play size={16} strokeWidth={1.5} className="text-pink-500 shrink-0" />;
    case 'watcher': return <Eye size={16} strokeWidth={1.5} className="text-cyan-500 shrink-0" />;
    default: return <Code size={16} strokeWidth={1.5} className="text-text-secondary shrink-0" />;
  }
}

function ActionListItem({
  name,
  category,
  actionCount,
  extra,
  isActive = false,
  onClick,
  onDelete,
}: {
  name: string;
  category: ActionFlowDef['category'];
  actionCount: number;
  extra?: string | undefined;
  isActive?: boolean | undefined;
  onClick: () => void;
  onDelete?: ((e: React.MouseEvent) => void) | undefined;
}) {
  const getCategoryIcon = () => {
    switch (category) {
      case 'method': return <Terminal size={13} strokeWidth={1.5} className="text-primary" />;
      case 'datasource': return <Globe size={13} strokeWidth={1.5} className="text-green-500" />;
      case 'lifecycle': return <Play size={13} strokeWidth={1.5} className="text-pink-500" />;
      case 'watcher': return <Eye size={13} strokeWidth={1.5} className="text-cyan-500" />;
      default: return <Code size={13} strokeWidth={1.5} className="text-text-secondary" />;
    }
  };

  return (
    <div
      onClick={onClick}
      className={`
      relative flex items-center px-2 py-2 rounded-md cursor-pointer group min-w-0 transition-colors
      ${isActive ? 'bg-primary/10 text-primary' : 'hover:bg-text-primary/5 text-text-primary/90'}
    `}
    >
      <div className="mr-2 shrink-0">
        {getCategoryIcon()}
      </div>
      <div className="flex-1 min-w-0 flex flex-col">
        <span className={`text-[12px] truncate ${isActive ? 'font-medium' : ''}`}>{name}</span>
        <div className="flex items-center gap-2 mt-0.5">
          <span className="text-[10px] text-text-secondary/60">{actionCount} actions</span>
          {extra && (
            <span className="text-[10px] text-text-secondary/50">{extra}</span>
          )}
        </div>
      </div>
      {onDelete && (
        <button
          onClick={onDelete}
          className="absolute top-1/2 -translate-y-1/2 right-2 p-1.5 bg-bg-sidebar rounded text-text-secondary/40 hover:text-red-500 opacity-0 group-hover:opacity-100 transition-all hover:bg-red-500/10 z-10"
          title="删除逻辑流"
        >
          <Trash2 size={13} strokeWidth={2} />
        </button>
      )}
      <ChevronRight
        size={14}
        strokeWidth={1.5}
        className={`shrink-0 ${isActive ? 'text-primary' : 'text-transparent group-hover:text-text-secondary/50'}`}
      />
    </div>
  );
}

function ActionCard({ action, index, dragProps, onDelete, isActive, onClick, nested, onInsertInSubChain, onDeleteInSubChain, onChange }: {
  action: Action;
  index: number;
  dragProps?: any;
  onDelete?: (() => void) | undefined;
  isActive?: boolean | undefined;
  onClick?: (() => void) | undefined;
  nested?: boolean | undefined;
  onInsertInSubChain?: ((subChainName: string, subIndex: number, type: string) => void) | undefined;
  onDeleteInSubChain?: ((subChainName: string, subIndex: number) => void) | undefined;
  onChange?: ((newAction: Action) => void) | undefined;
}) {
  const meta = ACTION_TYPE_META[action.type] ?? { icon: 'Zap', color: 'text-text-secondary', group: 'unknown' };
  const summary = getActionSummary(action);
  const contract = ACTION_CONTRACTS[action.type];
  const subChainDefs = contract?.subChains ?? [];

  return (
    <div 
      onClick={(e) => {
        if (onClick) onClick();
      }}
      className={`shadow-sm border rounded-lg transition-colors group relative overflow-hidden flex flex-col
      ${isActive ? 'ring-1' : 'hover:border-border-ide/80 dark:hover:border-white/20'}
      ${onClick ? 'cursor-pointer' : ''}`}
      style={{ 
        borderColor: isActive ? meta.color : `${meta.color}60`, 
        borderWidth: '1px',
        backgroundColor: nested ? 'var(--color-bg-panel)' : 'transparent',
        boxShadow: isActive ? `0 0 0 1px ${meta.color}40` : undefined
      }}
    >
      
      {/* ----------------- TOP-LEVEL CARD HEADER (Solid Color) ----------------- */}
      {!nested && (
        <div 
          className="flex items-start justify-between px-3 py-2 relative"
          style={{ backgroundColor: meta.color, color: '#ffffff' }}
        >
          {/* Drag Handle for Header */}
          {dragProps && (
            <div 
              {...dragProps} 
              className="absolute left-0 top-0 bottom-0 w-7 flex items-center justify-center cursor-grab active:cursor-grabbing text-white/40 hover:text-white transition-colors"
            >
              <div className="flex flex-col gap-[3px]">
                <div className="w-[3px] h-[3px] bg-current rounded-full" />
                <div className="w-[3px] h-[3px] bg-current rounded-full" />
                <div className="w-[3px] h-[3px] bg-current rounded-full" />
                <div className="w-[3px] h-[3px] bg-current rounded-full" />
              </div>
            </div>
          )}

          <div className={`flex-1 min-w-0 ${dragProps ? 'ml-5' : ''}`}>
            <div className="flex items-center gap-2 mb-0.5">
              <div className="shrink-0 pb-0.5">
                {renderIcon(meta.icon, 13, '#ffffff')}
              </div>
              <span className="font-semibold text-white/90 uppercase tracking-widest text-[10px]">
                {action.type}
              </span>
            </div>
            {/* The summary goes into the head for top level nodes like in the mockup! */}
            {!isActive && (
              <div className="text-[12px] text-white/95 truncate">
                {summary}
              </div>
            )}
          </div>

          {/* Delete action */}
          {onDelete && (
            <button
              onClick={(e) => {
                e.stopPropagation();
                onDelete();
              }}
              className="md:opacity-0 group-hover:opacity-100 transition-opacity ml-2 w-5 h-5 flex flex-col items-center justify-center text-white/60 hover:text-white hover:bg-white/10 rounded"
              title="Remove action"
            >
              <Trash2 size={13} />
            </button>
          )}
        </div>
      )}

      {/* ----------------- NESTED NODE HEADER ----------------- */}
      {nested && (
        <div className="flex items-start justify-between p-2 pb-1 relative z-10">
          {dragProps && (
            <div 
              {...dragProps} 
              className="absolute left-0 top-0 bottom-0 w-6 flex items-center justify-center cursor-grab active:cursor-grabbing text-text-secondary/40 hover:text-primary transition-colors"
            >
              <div className="flex flex-col gap-0.5">
                <div className="w-1 h-1 bg-current rounded-full" />
                <div className="w-1 h-1 bg-current rounded-full" />
                <div className="w-1 h-1 bg-current rounded-full" />
              </div>
            </div>
          )}
          <div className={`flex-1 min-w-0 ${dragProps ? 'ml-5' : ''}`}>
            <div className="flex items-center gap-2">
              <div className="shrink-0 pb-0.5">
                {renderIcon(meta.icon, 12, meta.color)}
              </div>
              <span className="font-semibold text-text-secondary uppercase tracking-widest text-[9px]">
                {action.type}
              </span>
              {!isActive && (
                <span className="text-text-primary/80 truncate text-[11px] ml-1 flex-1">
                  : {summary}
                </span>
              )}
            </div>
          </div>
          {onDelete && (
            <button
              onClick={(e) => { e.stopPropagation(); onDelete(); }}
              className="md:opacity-0 group-hover:opacity-100 transition-opacity ml-2 w-4 h-4 flex flex-col items-center justify-center text-text-secondary/50 hover:text-red-500 hover:bg-red-500/10 rounded"
              title="Remove action"
            >
              <Trash2 size={11} />
            </button>
          )}
        </div>
      )}

      {/* ----------------- BODY SECTION (Settings + SubChains) ----------------- */}
      {/* Only render body if it's active or has subchains, otherwise we don't need a body segment for top-levels */}
      {((isActive && onChange) || subChainDefs.length > 0 || (nested && isActive)) && (
        <div className={`flex flex-col flex-1 min-w-0 bg-bg-panel relative z-10 ${nested ? 'px-2 pb-2' : 'p-3'} ${!nested && subChainDefs.length === 0 ? 'border-t border-border-ide/40' : ''}`}>
          
          {/* Inline Setter Form */}
          {isActive && onChange && (
            <div className={`bg-bg-canvas/50 border border-border-ide/60 rounded-md p-3`} onClick={e => e.stopPropagation()}>
              <InlineActionSetter action={action} contract={contract} onChange={onChange} />
            </div>
          )}

          {/* Nested Sub-chains */}
          {subChainDefs.length > 0 && (
            <div className={`flex gap-2 ${isActive && onChange ? 'mt-3' : ''} ${subChainDefs.length > 1 ? 'flex-row items-stretch flex-wrap' : 'flex-col'}`}>
              {subChainDefs.map((def) => {
                const chainData = (action as any)[def.name];
                const chain: ActionChain = Array.isArray(chainData) ? chainData : [];
                const subColor = def.name.includes('Error') || def.name.includes('catch') || def.name === 'else' || def.name === 'onCancel'
                  ? '#ef4444'
                  : def.name.includes('Finally') || def.name === 'finally'
                  ? '#94a3b8'
                  : meta.color;
                return (
                  <div key={def.name} className={`flex-1 min-w-[150px]`}>
                    <SubChainLane
                      label={def.name}
                      color={subColor}
                      chain={chain}
                      onInsertAction={(subIdx, type) => onInsertInSubChain?.(def.name, subIdx, type)}
                      onDeleteAction={(subIdx) => onDeleteInSubChain?.(def.name, subIdx)}
                    />
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

    </div>
  );
}

export function SortableActionCard({
  id, action, index, onDelete, isActive, onClick, onInsertInSubChain, onDeleteInSubChain, onChange
}: {
  id: string;
  action: Action;
  index: number;
  onDelete?: (() => void) | undefined;
  isActive?: boolean | undefined;
  onClick?: (() => void) | undefined;
  onInsertInSubChain?: ((subChainName: string, subIndex: number, type: string) => void) | undefined;
  onDeleteInSubChain?: ((subChainName: string, subIndex: number) => void) | undefined;
  onChange?: ((newAction: Action) => void) | undefined;
}) {
  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id });

  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
    zIndex: isDragging ? 10 : 1,
    opacity: isDragging ? 0.3 : 1,
    position: 'relative' as const,
  };

  return (
    <div ref={setNodeRef} style={style}>
      <ActionCard
        action={action}
        index={index}
        dragProps={{ ...attributes, ...listeners }}
        isActive={isActive ?? false}
        onClick={onClick ?? undefined}
        {...(onDelete ? { onDelete } : {})}
        onInsertInSubChain={onInsertInSubChain}
        onDeleteInSubChain={onDeleteInSubChain}
        onChange={onChange}
      />
    </div>
  );
}
