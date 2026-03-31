import React, { useMemo, useState, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { useTranslation } from '@shenbi/i18n';
import * as LucideIcons from 'lucide-react';
import { ChevronRight, Code, Play, Terminal, Eye, Search, Plus, Trash2, Edit3, X, Zap, Check, Globe } from 'lucide-react';
import { PalettePanel, type PaletteAssetGroup } from '@shenbi/editor-ui';
import type { PageSchema, Action, ActionChain, MethodDef, WatcherDef } from '@shenbi/schema';
import { ActionSetterPanel } from './ActionSetterPanel';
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

const ACTION_TYPE_META: Record<string, { icon: string; color: string; group: string; description?: string }> = {
  setState:     { icon: 'Activity',     color: '#22c55e',  group: 'state', description: '修改页面状态或变量' },
  callMethod:   { icon: 'Play',         color: '#3b82f6',  group: 'state', description: '调用页面中定义的其他方法' },
  callProp:     { icon: 'ArrowRight',   color: '#94a3b8',  group: 'state', description: '触发组件暴露的属性回调' },
  fetch:        { icon: 'Globe',        color: '#10b981',  group: 'data', description: '发送 HTTP 请求获取数据' },
  callGateway:  { icon: 'Network',      color: '#8b5cf6',  group: 'data', description: '调用后端 Gateway 接口' },
  navigate:     { icon: 'Navigation',   color: 'var(--color-primary-bg)',   group: 'nav', description: '页面路由跳转' },
  setQuery:     { icon: 'Link',         color: 'var(--color-primary-bg)',   group: 'nav', description: '修改 URL 查询参数' },
  message:      { icon: 'MessageSquare',color: '#0ea5e9',  group: 'feedback', description: '全局消息提示 (Message)' },
  notification: { icon: 'Bell',         color: '#f59e0b',  group: 'feedback', description: '右侧通知提醒 (Notification)' },
  confirm:      { icon: 'AlertCircle',  color: '#d97706',  group: 'feedback', description: '危险操作确认弹窗' },
  modal:        { icon: 'Square',       color: '#6366f1',  group: 'overlay', description: '打开或关闭弹窗 (Modal)' },
  drawer:       { icon: 'PanelRight',   color: '#818cf8',  group: 'overlay', description: '打开或关闭抽屉 (Drawer)' },
  validate:     { icon: 'CheckCircle',  color: '#14b8a6',  group: 'form', description: '触发表单字段校验' },
  resetForm:    { icon: 'RotateCcw',    color: '#2dd4bf',  group: 'form', description: '重置表单内容' },
  condition:    { icon: 'GitBranch',    color: '#eab308',  group: 'flow', description: '条件分支控制 If/Else' },
  loop:         { icon: 'Repeat',       color: '#facc15',  group: 'flow', description: '循环执行子动作列表' },
  batch:        { icon: 'Layers',       color: '#ca8a04',  group: 'flow', description: '并行执行多个子动作' },
  debounce:     { icon: 'Clock',        color: '#fb923c',  group: 'flow', description: '防抖：延迟并合并高频触发' },
  throttle:     { icon: 'Timer',        color: '#f97316',  group: 'flow', description: '节流：降低高频触发的频率' },
  script:       { icon: 'Code',         color: '#ec4899',  group: 'advanced', description: '编写自定义 JS 脚本' },
  copy:         { icon: 'Copy',         color: '#94a3b8',  group: 'advanced', description: '复制文本到剪贴板' },
  download:     { icon: 'Download',     color: '#60a5fa',  group: 'advanced', description: '下载文件或导出数据' },
  emit:         { icon: 'Send',         color: '#c084fc',  group: 'advanced', description: '向父组件抛出自定义事件' },
};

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
    setSelectedActionIndex(null); // Reset action selection on flow change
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
                        <button
                          onClick={(e) => {
                             const rect = e.currentTarget.getBoundingClientRect();
                             let top = rect.top - 20;
                             if (top + 400 > window.innerHeight) {
                               top = window.innerHeight - 420;
                             }
                             setActionPickerPos({ x: Math.max(20, rect.left - 150), y: Math.max(20, top) });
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
                              isActive={selectedActionIndex === index}
                              onClick={() => setSelectedActionIndex(index)}
                              onDelete={() => {
                                if (!onPatchSchema || !schema || selectedFlow.category !== 'method') return;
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
                                if (selectedActionIndex === index) {
                                  setSelectedActionIndex(null);
                                } else if (selectedActionIndex !== null && selectedActionIndex > index) {
                                  setSelectedActionIndex(selectedActionIndex - 1);
                                }
                              }}
                            />
                          ))}
                        </SortableContext>
                       </DndContext>
                       
                       {onPatchSchema && selectedFlow.category === 'method' && !actionPickerPos && (
                         <div className="mt-2 py-2 flex justify-center">
                           <button
                             onClick={(e) => {
                               const rect = e.currentTarget.getBoundingClientRect();
                               let top = rect.top - 20;
                               if (top + 400 > window.innerHeight) {
                                 top = window.innerHeight - 420;
                               }
                               setActionPickerPos({ x: Math.max(20, rect.left - 150), y: Math.max(20, top) });
                             }}
                             className="text-primary/70 hover:text-primary transition-colors hover:bg-primary/10 rounded-md px-4 py-1.5 flex items-center gap-2 text-[12px] font-medium border border-transparent hover:border-primary/20 w-fit cursor-pointer active:scale-95"
                           >
                             <Plus size={14} /> Add Action
                           </button>
                         </div>
                       )}
                       
                       {actionPickerPos && (
                          <div className="fixed inset-0 z-[1000] bg-transparent" onClick={() => setActionPickerPos(null)}>
                            <div 
                              className="absolute bg-bg-panel border border-border-ide shadow-2xl rounded-xl overflow-hidden w-[360px] h-[400px] animate-in fade-in zoom-in-95 duration-200"
                              style={{ left: actionPickerPos.x, top: actionPickerPos.y }}
                              onClick={e => e.stopPropagation()}
                            >
                              <div className="w-full h-full">
                                <PalettePanel
                                  assetGroups={buildLogicFlowPaletteAssets()}
                                  layout="grid"
                                  insertKind="quick-insert"
                                  variant="sidebar"
                                  dragEnabled={false}
                                  onInsert={(payload) => {
                                    if (!onPatchSchema || !schema || selectedFlow.category !== 'method') return;
                                    const type = payload.type;
                                    const newBody = [...selectedFlow.body, { type } as Action];
                                    const newSchema = { ...schema };
                                    newSchema.methods = {
                                      ...(newSchema.methods ?? {}),
                                      [selectedFlow.name]: {
                                        ...newSchema.methods?.[selectedFlow.name],
                                        body: newBody as any,
                                      },
                                    };
                                    onPatchSchema(newSchema);
                                    setActionPickerPos(null);
                                  }}
                                />
                              </div>
                            </div>
                          </div>
                       )}
                    </div>
                  )
                )}
              </div>
      </div>
      
      {/* Right Side: Action Setter Panel */}
      {selectedFlow && selectedActionIndex !== null && selectedFlow.body[selectedActionIndex] && (
        <div className="w-[360px] bg-bg-panel border-l border-border-ide flex flex-col shrink-0 min-w-0 shadow-[-10px_0_20px_-10px_rgba(0,0,0,0.1)] z-10">
          <ActionSetterPanel
            action={selectedFlow.body[selectedActionIndex] as Action}
            index={selectedActionIndex}
            onUpdate={(idx, updatedAction) => {
              if (!onPatchSchema || !schema || selectedFlow.category !== 'method') return;
              const newBody = [...selectedFlow.body];
              newBody[idx] = updatedAction;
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
          />
        </div>
      )}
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

function ActionCard({ action, index, dragProps, onDelete, isActive, onClick }: { action: Action; index: number; dragProps?: any; onDelete?: () => void; isActive?: boolean; onClick?: () => void; }) {
  const meta = ACTION_TYPE_META[action.type] ?? { icon: 'Zap', color: 'text-text-secondary', group: 'unknown' };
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
    <div 
      onClick={(e) => {
        // Prevent clicking delete button from triggering card click
        if (onClick) onClick();
      }}
      className={`bg-bg-panel shadow-sm border rounded-lg p-3 transition-colors group flex relative pr-8 cursor-pointer
      ${isActive ? 'border-primary ring-1 ring-primary/20 bg-primary/[0.03]' : 'border-border-ide/50 dark:border-white/10 hover:border-border-ide/80 dark:hover:border-white/20'}`}
    >
      
      {/* Drag Handle Layer - Absolute overlay for the card or explicitly on the left */}
      <div 
        {...dragProps} 
        className="absolute left-0 top-0 bottom-0 w-6 flex items-center justify-center cursor-grab active:cursor-grabbing text-text-secondary/40 hover:text-primary transition-colors"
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
          <div className="shrink-0 leading-none pb-0.5">
            {renderIcon(meta.icon, 14, meta.color)}
          </div>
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
      <div className="text-[12px] font-mono text-text-primary/80 bg-text-primary/[0.03] px-2.5 py-1.5 rounded-md border border-border-ide/40 dark:border-white/5 truncate ml-7">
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

export function SortableActionCard({ id, action, index, onDelete, isActive, onClick }: { id: string, action: Action; index: number; onDelete?: () => void; isActive?: boolean; onClick?: () => void; }) {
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
