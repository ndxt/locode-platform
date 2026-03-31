import React, { useMemo, useState, useEffect } from 'react';
import { useTranslation } from '@shenbi/i18n';
import {
  Play,
  Network,
  Database,
  ChevronRight,
  Activity,
  Code,
  Globe,
  Zap,
  Bell,
  AlertCircle,
  Square,
  PanelRight,
  CheckCircle,
  RotateCcw,
  GitBranch,
  Repeat,
  Layers,
  Clock,
  Timer,
  Copy,
  Download,
  Send,
  Navigation,
  Link,
  MessageSquare,
  ArrowRight,
  Terminal,
  Eye,
  Search,
  Plus,
  Trash2,
  Check,
  X,
  Edit3,
} from 'lucide-react';
import type { PageSchema, Action, ActionChain, MethodDef, WatcherDef } from '@shenbi/schema';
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

const ACTION_TYPE_META: Record<string, { icon: React.ComponentType<any>; color: string; group: string }> = {
  setState:     { icon: Activity,     color: 'text-green-500',  group: 'state' },
  callMethod:   { icon: Play,         color: 'text-blue-500',   group: 'state' },
  callProp:     { icon: ArrowRight,   color: 'text-slate-400',  group: 'state' },
  fetch:        { icon: Globe,        color: 'text-emerald-500',group: 'data' },
  callGateway:  { icon: Network,      color: 'text-violet-500', group: 'data' },
  navigate:     { icon: Navigation,   color: 'text-cyan-500',   group: 'nav' },
  setQuery:     { icon: Link,         color: 'text-cyan-400',   group: 'nav' },
  message:      { icon: MessageSquare,color: 'text-sky-500',    group: 'feedback' },
  notification: { icon: Bell,         color: 'text-amber-500',  group: 'feedback' },
  confirm:      { icon: AlertCircle,  color: 'text-amber-600',  group: 'feedback' },
  modal:        { icon: Square,       color: 'text-indigo-500', group: 'overlay' },
  drawer:       { icon: PanelRight,   color: 'text-indigo-400', group: 'overlay' },
  validate:     { icon: CheckCircle,  color: 'text-teal-500',   group: 'form' },
  resetForm:    { icon: RotateCcw,    color: 'text-teal-400',   group: 'form' },
  condition:    { icon: GitBranch,    color: 'text-yellow-500', group: 'flow' },
  loop:         { icon: Repeat,       color: 'text-yellow-400', group: 'flow' },
  batch:        { icon: Layers,       color: 'text-yellow-600', group: 'flow' },
  debounce:     { icon: Clock,        color: 'text-orange-400', group: 'flow' },
  throttle:     { icon: Timer,        color: 'text-orange-500', group: 'flow' },
  script:       { icon: Code,         color: 'text-pink-500',   group: 'advanced' },
  copy:         { icon: Copy,         color: 'text-slate-400',  group: 'advanced' },
  download:     { icon: Download,     color: 'text-blue-400',   group: 'advanced' },
  emit:         { icon: Send,         color: 'text-purple-400', group: 'advanced' },
};

// ---------------------------------------------------------------------------
// Helper: build action list from schema
// ---------------------------------------------------------------------------

interface ActionFlowEntry {
  id: string;
  name: string;
  category: 'method' | 'datasource' | 'lifecycle' | 'watcher';
  body: ActionChain;
  params?: string[] | undefined;
  extra?: string | undefined;
}

function buildActionFlowList(schema: PageSchema | undefined): ActionFlowEntry[] {
  if (!schema) return [];
  const list: ActionFlowEntry[] = [];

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
    case 'condition': return `if ... then${a.else ? '/else' : ''}`;
    case 'loop': return `循环 (${truncate(String(a.data ?? ''), 20)})`;
    case 'batch': return `批量 (${a.actions?.length ?? 0} 个动作)`;
    case 'debounce': return `防抖 ${a.wait}ms`;
    case 'throttle': return `节流 ${a.wait}ms`;
    case 'script': return `脚本 (${a.code?.length ?? 0} chars)`;
    case 'copy': return `复制: ${truncate(String(a.text ?? ''), 25)}`;
    case 'download': return `下载: ${truncate(String(a.url ?? ''), 25)}`;
    case 'emit': return `事件: ${a.event}`;
    default: return String(a.type ?? 'unknown');
  }
}

function truncate(str: string, maxLen: number): string {
  return str.length > maxLen ? `${str.slice(0, maxLen)}…` : str;
}

// ---------------------------------------------------------------------------
// Component
// ---------------------------------------------------------------------------

export function LogicFlowPanel({
  schema,
  onPatchSchema,
}: LogicFlowPanelProps) {
  const { t } = useTranslation('pluginSetter');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  
  // Method Creation State
  const [addingMethod, setAddingMethod] = useState(false);
  const [newMethodName, setNewMethodName] = useState('');

  // Editing ActionChain State
  const [editingMode, setEditingMode] = useState(false);
  const [editingJson, setEditingJson] = useState('');
  const [editError, setEditError] = useState<string | null>(null);

  const flowList = useMemo(() => buildActionFlowList(schema), [schema]);

  const filteredList = useMemo(() => {
    if (!searchQuery) return flowList;
    const q = searchQuery.toLowerCase();
    return flowList.filter((f) => f.name.toLowerCase().includes(q));
  }, [flowList, searchQuery]);

  const selectedFlow = useMemo(
    () => flowList.find((f) => f.id === selectedId),
    [flowList, selectedId],
  );

  // Generate persistent IDs for sortable items
  const [sortableItems, setSortableItems] = useState<{ id: string; action: Action }[]>([]);

  // Sync edit content when switching flows
  useEffect(() => {
    if (selectedFlow) {
      setEditingJson(JSON.stringify(selectedFlow.body, null, 2));
      setEditError(null);
      
      // Preserve existing IDs if they matched the previous array size to avoid re-rendering
      setSortableItems((prev) => {
        const newArr = selectedFlow.body;
        return newArr.map((action, i) => {
          // If the action is identical, reuse the ID to prevent focus loss during drags
          if (prev[i]?.action === action) return prev[i];
          const uid = (action as any)._id || Math.random().toString(36).substr(2, 9);
          // Mutate the action safely to retain ID across drags (non-enumerable so it doesn't pollute JSON saving if possible, or just a normal prop)
          if (!(action as any)._id) {
             Object.defineProperty(action, '_id', { value: uid, enumerable: false, writable: true });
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

  const handleAddMethod = () => {
    const name = newMethodName.trim();
    if (!name || !onPatchSchema || !schema) return;
    onPatchSchema({
      methods: {
        ...(schema.methods ?? {}),
        [name]: { body: [] }
      }
    });
    setAddingMethod(false);
    setNewMethodName('');
    setSelectedId(`method:${name}`); // auto select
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

  const handleDeleteMethod = (name: string, e: React.MouseEvent) => {
    e.stopPropagation();
    if (!onPatchSchema || !schema) return;
    const newMethods = { ...(schema.methods ?? {}) };
    delete newMethods[name];
    onPatchSchema({ methods: newMethods });
    if (selectedId === `method:${name}`) setSelectedId(null);
  };

  // Auto-select first item
  React.useEffect(() => {
    if (!selectedId && flowList.length > 0) {
      setSelectedId(flowList[0]?.id ?? null);
    }
  }, [flowList, selectedId]);

  if (!schema) {
    return (
      <div className="flex flex-col h-full bg-bg-panel text-text-primary items-center justify-center p-6">
        <span className="text-[12px] text-text-secondary/70 text-center leading-relaxed">
          当前文件不是页面类型，无法展示交互数据。
        </span>
      </div>
    );
  }

  return (
    <div className="flex flex-col h-full bg-bg-panel text-text-primary overflow-hidden">
      {/* Main Content Area */}
      <div className="flex-1 flex flex-col md:flex-row min-h-0 min-w-0">

        {/* Left Side: Action List */}
        <div className="w-full md:w-[220px] lg:w-[260px] border-r border-border-ide/50 flex flex-col shrink-0 min-w-0">
          <div className="p-2 border-b border-border-ide/40 flex bg-bg-sidebar items-center justify-between">
            <div className="relative flex-1 mr-2">
              <Search size={13} strokeWidth={1.5} className="absolute left-2 top-1/2 -translate-y-1/2 text-text-secondary/50" />
              <input
                type="text"
                placeholder={t('actions.searchPlaceholder', { defaultValue: '搜索方法...' })}
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full bg-text-primary/[0.03] dark:bg-text-primary/[0.05] border border-transparent rounded-md pl-7 pr-2.5 py-1 text-[11px] outline-none focus:bg-transparent focus:border-primary/50 focus:ring-1 focus:ring-primary/20 text-text-primary transition-colors h-7"
              />
            </div>
            {onPatchSchema && (
              <button
                onClick={() => setAddingMethod(true)}
                className="w-7 h-7 flex items-center justify-center shrink-0 text-text-secondary hover:text-primary hover:bg-primary/10 rounded-md transition-colors"
                title="新增方法"
              >
                <Plus size={14} strokeWidth={2} />
              </button>
            )}
          </div>
          <div className="flex-1 overflow-y-auto p-1.5 flex flex-col gap-0.5">
            {addingMethod && (
              <div className="flex flex-col gap-1.5 p-2 bg-text-primary/5 rounded-md border border-primary/30 shadow-inner mb-1">
                <input
                  autoFocus
                  type="text"
                  placeholder="新方法名"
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
            {filteredList.length === 0 ? (
              <div className="text-[11px] text-text-secondary/60 italic text-center py-8">
                {flowList.length === 0 ? '暂无方法或动作' : '无匹配结果'}
              </div>
            ) : (
              filteredList.map((flow) => (
                <ActionListItem
                  key={flow.id}
                  name={flow.name}
                  category={flow.category}
                  actionCount={flow.body.length}
                  extra={flow.extra}
                  isActive={selectedId === flow.id}
                  onClick={() => setSelectedId(flow.id)}
                  onDelete={onPatchSchema && flow.category === 'method' ? (e) => handleDeleteMethod(flow.name, e) : undefined}
                />
              ))
            )}
          </div>
        </div>

        {/* Right Side: Action Chain Detail */}
        <div className="flex-1 flex flex-col bg-bg-canvas min-w-0">
          {selectedFlow ? (
            <>
              {/* Detail Header */}
              <div className="p-3 border-b border-border-ide/50 bg-bg-sidebar flex items-center justify-between shrink-0">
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
                        <button
                          onClick={() => {
                            setEditingMode(true);
                            setEditingJson(`[\n  {\n    "type": "message",\n    "content": "Hello Action!",\n    "level": "success"\n  }\n]`);
                          }}
                          className="bg-primary/10 hover:bg-primary/20 text-primary rounded px-3 py-1.5 flex items-center gap-1 transition-colors font-medium border border-primary/20"
                        >
                          <Plus size={14}/> 初始化新动作
                        </button>
                      )}
                    </div>
                  ) : (
                    <div className="flex flex-col gap-2">
                       <DndContext
                        sensors={sensors}
                        collisionDetection={closestCenter}
                        onDragEnd={handleDragEnd}
                       >
                        <SortableContext items={sortableItems.map(s => s.id)} strategy={verticalListSortingStrategy}>
                          {sortableItems.map((item, index) => (
                            <SortableActionCard 
                              key={item.id} 
                              id={item.id} 
                              action={item.action} 
                              index={index} 
                              onDelete={() => {
                                if (!onPatchSchema || selectedFlow.category !== 'method') return;
                                const newBody = [...selectedFlow.body];
                                newBody.splice(index, 1);
                                const newSchema = { ...schema };
                                newSchema.methods = {
                                  ...(newSchema.methods ?? {}),
                                  [selectedFlow.name]: {
                                    ...newSchema.methods?.[selectedFlow.name],
                                    body: newBody,
                                  },
                                };
                                onPatchSchema(newSchema);
                              }}
                            />
                          ))}
                        </SortableContext>
                       </DndContext>
                       
                       {onPatchSchema && selectedFlow.category === 'method' && (
                         <div className="mt-2 py-2 flex justify-center">
                           <button
                             onClick={() => {
                               const newBody = [...selectedFlow.body, { type: 'message', content: 'New Action', level: 'info' }];
                               const newSchema = { ...schema };
                               newSchema.methods = {
                                 ...(newSchema.methods ?? {}),
                                 [selectedFlow.name]: {
                                   ...newSchema.methods?.[selectedFlow.name],
                                   body: newBody as any,
                                 },
                               };
                               onPatchSchema(newSchema);
                             }}
                             className="opacity-0 group-hover:opacity-100 transition-opacity hover:bg-primary/10 text-primary/60 hover:text-primary rounded-md px-4 py-1.5 flex items-center gap-2 text-[12px] font-medium border border-transparent hover:border-primary/20 w-fit"
                           >
                             <Plus size={14} /> Add Action
                           </button>
                         </div>
                       )}
                    </div>
                  )
                )}
              </div>
            </>
          ) : (
            <div className="flex-1 flex items-center justify-center text-text-secondary/50 text-[12px]">
              选择左侧的方法或监听器查看详情
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Sub-components
// ---------------------------------------------------------------------------

function CategoryIcon({ category }: { category: ActionFlowEntry['category'] }) {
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
  category: ActionFlowEntry['category'];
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

function ActionCard({ action, index, dragProps, onDelete }: { action: Action; index: number; dragProps?: any; onDelete?: () => void }) {
  const meta = ACTION_TYPE_META[action.type] ?? { icon: Zap, color: 'text-text-secondary', group: 'unknown' };
  const Icon = meta.icon;
  const summary = getActionSummary(action);

  // Sub-chains for expandable actions
  const subChains: Array<{ label: string; chain: ActionChain }> = [];
  if ('onSuccess' in action && Array.isArray(action.onSuccess) && action.onSuccess.length > 0) {
    subChains.push({ label: 'onSuccess', chain: action.onSuccess });
  }
  if ('onError' in action && Array.isArray(action.onError) && action.onError.length > 0) {
    subChains.push({ label: 'onError', chain: action.onError });
  }
  if ('onFinally' in action && Array.isArray(action.onFinally) && action.onFinally.length > 0) {
    subChains.push({ label: 'onFinally', chain: action.onFinally });
  }
  if ('then' in action && Array.isArray(action.then) && action.then.length > 0) {
    subChains.push({ label: 'then', chain: action.then });
  }
  if ('else' in action && Array.isArray((action as any).else) && (action as any).else.length > 0) {
    subChains.push({ label: 'else', chain: (action as any).else });
  }
  if ('body' in action && Array.isArray(action.body) && action.body.length > 0) {
    subChains.push({ label: 'body', chain: action.body });
  }
  if ('actions' in action && Array.isArray(action.actions) && action.actions.length > 0) {
    subChains.push({ label: 'actions', chain: action.actions });
  }

  return (
    <div className="bg-bg-sidebar/80 backdrop-blur-sm border border-border-ide/40 rounded-lg p-3 hover:border-border-ide/70 transition-colors group flex relative pr-8">
      
      {/* Drag Handle Layer - Absolute overlay for the card or explicitly on the left */}
      <div 
        {...dragProps} 
        className="absolute left-0 top-0 bottom-0 w-6 flex items-center justify-center cursor-grab active:cursor-grabbing text-border-ide/40 hover:text-text-secondary transition-colors"
      >
        <div className="flex flex-col gap-0.5">
          <div className="w-1 h-1 bg-current rounded-full"></div>
          <div className="w-1 h-1 bg-current rounded-full"></div>
          <div className="w-1 h-1 bg-current rounded-full"></div>
        </div>
      </div>

      <div className="flex-1 ml-4 min-w-0">
        {/* Header */}
      <div className="flex items-center justify-between mb-1.5 min-w-0">
        <div className="flex items-center gap-2 min-w-0">
          <span className="text-[10px] text-text-secondary/50 font-mono w-5 shrink-0 text-right">
            {index + 1}
          </span>
          <Icon size={14} strokeWidth={1.5} className={`${meta.color} shrink-0`} />
          <span className="text-[10px] font-semibold text-text-secondary uppercase tracking-wide">
            {action.type}
          </span>
        </div>
        
        {onDelete && (
          <button
            onClick={(e) => {
              e.stopPropagation();
              onDelete();
            }}
            className="md:opacity-0 group-hover:opacity-100 transition-opacity w-5 h-5 flex flex-col items-center justify-center text-text-secondary/50 hover:text-red-500 hover:bg-red-500/10 rounded"
            title="Remove action"
          >
            <Trash2 size={12} />
          </button>
        )}
      </div>

      {/* Summary */}
      <div className="text-[12px] font-mono text-text-primary/80 bg-text-primary/[0.02] px-2.5 py-1.5 rounded-md border border-border-ide/30 truncate ml-7">
        {summary}
      </div>

      {/* Sub-chains */}
      {subChains.length > 0 && (
        <div className="mt-2 ml-7 flex flex-wrap gap-1.5">
          {subChains.map((sub) => (
            <span
              key={sub.label}
              className="text-[10px] bg-text-primary/[0.04] text-text-secondary/70 px-2 py-0.5 rounded-md border border-border-ide/20"
            >
              {sub.label}: {sub.chain.length} actions
            </span>
          ))}
        </div>
      )}
      </div>
    </div>
  );
}

export function SortableActionCard({ id, action, index, onDelete }: { id: string, action: Action; index: number; onDelete?: () => void }) {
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
      <ActionCard action={action} index={index} dragProps={{ ...attributes, ...listeners }} {...(onDelete ? { onDelete } : {})} />
    </div>
  );
}
