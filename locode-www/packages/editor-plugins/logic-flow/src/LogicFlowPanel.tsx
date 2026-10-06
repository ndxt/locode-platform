import {
  getFileOptionRuntimeId,
  getPluginStorageAccess,
  type PluginContext,
} from '@shenbi/editor-plugin-api';
import React, { useMemo, useState, useEffect, useCallback, useRef } from 'react';
import { createPortal } from 'react-dom';
import { useCurrentLocale } from '@shenbi/i18n';
import { logicFlowText, type LogicFlowTextKey } from './i18n';
import * as LucideIcons from 'lucide-react';
import {
  ChevronRight,
  Code,
  Play,
  Terminal,
  Eye,
  Search,
  Plus,
  Trash2,
  Edit3,
  X,
  Zap,
  Check,
  Globe,
} from 'lucide-react';
import {
  ContextTypePicker,
  ContextSchemaEditor,
  ContextSchemaFieldListEditor,
  createContextSchemaForKind,
  type ContextSchemaField,
} from '@shenbi/editor-ui';
import type {
  PageSchema,
  Action,
  ActionChain,
  MethodDef,
  WatcherDef,
  ActionContract,
  ActionParamDef,
  SchemaNode,
  ContextValueSchema,
  GatewayHttpMethod,
} from '@shenbi/schema';
import {
  DndContext,
  closestCenter,
  pointerWithin,
  KeyboardSensor,
  PointerSensor,
  useSensor,
  useSensors,
  DragEndEvent,
  DragStartEvent,
  DragOverlay,
  useDroppable,
  CollisionDetection,
} from '@dnd-kit/core';
import {
  arrayMove,
  SortableContext,
  sortableKeyboardCoordinates,
  verticalListSortingStrategy,
  useSortable,
} from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { ACTION_CONTRACTS, resolveActionPresentation } from '@shenbi/schema';

import './styles/action-flow.css';

import {
  ExpressionInput,
  ExpressionSchemaProvider,
  VariableSelectInput,
  MethodBindInput,
  useExpressionSchema,
  type VariableCategory,
  type VariableOption,
} from '@shenbi/expression-input';

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

const ACTION_EXPRESSION_FOCUS_EXPAND_CLASS =
  'expression-editor--expand-on-focus af-setter__expr-input--focus-expand';
const RESOLVE_GATEWAY_SCHEMA_COMMAND_ID = 'locode.schema.resolveGatewaySchema';

function renderIcon(iconName?: string, size = 18, color?: string) {
  if (!iconName) return <LucideIcons.Box size={size} color={color} />;
  const IconComponent = (LucideIcons as any)[iconName];
  if (!IconComponent) return <LucideIcons.Box size={size} color={color} />;
  return <IconComponent size={size} strokeWidth={1.5} color={color} />;
}

function stringifySummaryValue(value: unknown): string {
  return String(value ?? '');
}

function normalizeGatewayHttpMethod(value: unknown): GatewayHttpMethod | undefined {
  const method = typeof value === 'string' ? value.trim().toUpperCase() : '';
  return method === 'GET' || method === 'POST' || method === 'PUT' || method === 'DELETE'
    ? method
    : undefined;
}

async function resolveGatewayFileHttpMethod(
  pluginContext: PluginContext | undefined,
  gatewayFileId: string,
): Promise<GatewayHttpMethod | undefined> {
  const fileId = gatewayFileId.trim();
  const execute = pluginContext?.commands?.execute;
  if (!fileId || !execute) {
    return undefined;
  }
  const result = await Promise.resolve(
    execute(RESOLVE_GATEWAY_SCHEMA_COMMAND_ID, { fileId }),
  ).catch(() => undefined);
  return isRecord(result) ? normalizeGatewayHttpMethod(result.httpMethod) : undefined;
}

// ---------------------------------------------------------------------------
// Action type → icon/color mapping
// ---------------------------------------------------------------------------

const ACTION_TYPE_META: Record<
  string,
  {
    icon: string;
    color: string;
    group: string;
    description?: string;
  }
> = Object.fromEntries(
  Object.entries(ACTION_CONTRACTS).map(([type, c]) => [
    type,
    { icon: c.icon, color: c.color, group: c.group, description: c.description },
  ]),
);

// ---------------------------------------------------------------------------
// Props & Types
// ---------------------------------------------------------------------------

export interface LogicFlowPanelProps {
  schema?: PageSchema | undefined;
  onPatchSchema?: ((patch: Partial<PageSchema>) => void) | undefined;
}

export type ActionFlowCategory = 'method' | 'lifecycle' | 'watcher' | 'datasource';

export interface ActionFlowDef {
  id: string;
  name: string;
  category: ActionFlowCategory;
  body: ActionChain;
  params?: any;
  paramSchema?: Record<string, ContextValueSchema> | undefined;
  returnSchema?: ContextValueSchema | undefined;
  extra?: string | undefined;
}

export interface LogicFlowDiagnosticProjection {
  methodErrorCount?: Record<string, number> | undefined;
  actionErrorCount?: Record<string, Record<string, number>> | undefined;
  fieldErrorCount?: Record<string, Record<string, Record<string, number>>> | undefined;
  fieldFirstMessage?: Record<string, Record<string, Record<string, string>>> | undefined;
  firstActionPathByMethod?: Record<string, string> | undefined;
}

export function buildActionFlowList(schema: PageSchema): ActionFlowDef[] {
  if (!schema) return [];
  const list: ActionFlowDef[] = [];
  for (const [name, def] of Object.entries(schema.methods ?? {})) {
    const method = def as MethodDef;
    list.push({
      id: `method:${name}`,
      name,
      category: 'method',
      body: method.body ?? [],
      params: method.params,
      paramSchema: method.paramSchema,
      returnSchema: method.returnSchema,
    });
  }
  if (schema.lifecycle) {
    const lc = schema.lifecycle;
    if (lc.onLoad)
      list.push({
        id: 'lifecycle:onLoad',
        name: 'onLoad',
        category: 'lifecycle',
        body: lc.onLoad,
        extra: logicFlowText('lifecycle.load'),
      });
    if (lc.onMount)
      list.push({
        id: 'lifecycle:onMount',
        name: 'onMount',
        category: 'lifecycle',
        body: lc.onMount,
        extra: logicFlowText('lifecycle.mount'),
      });
    if (lc.onUnmount)
      list.push({
        id: 'lifecycle:onUnmount',
        name: 'onUnmount',
        category: 'lifecycle',
        body: lc.onUnmount,
        extra: logicFlowText('lifecycle.unmount'),
      });
  }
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
// getActionSummary
// ---------------------------------------------------------------------------

export function getActionSummary(action: Action): string {
  const a = action as any;
  switch (action.type) {
    case 'setState':
      return `${a.key} = ${stringifySummaryValue(a.value)}`;
    case 'callMethod':
      return `${a.name}()`;
    case 'callModuleMethod': {
      const mid = typeof a.moduleNodeId === 'string' ? a.moduleNodeId.trim() : '';
      return mid ? `${a.name}() @ ${mid}` : `${a.name}()`;
    }
    case 'callProp':
      return `props.${a.name}()`;
    case 'fetch':
      return `${a.method ?? 'GET'} ${stringifySummaryValue(a.url ?? a.datasource)}`;
    case 'callGateway':
      return `${normalizeGatewayHttpMethod(a.method) ?? 'GET'} Gateway: ${stringifySummaryValue(a.gatewayFileId)}`;
    case 'downloadGateway':
      return logicFlowText('summary.downloadGateway', {
        method: normalizeGatewayHttpMethod(a.method) ?? 'GET',
        id: stringifySummaryValue(a.gatewayFileId),
      });
    case 'navigate':
      return a.back ? logicFlowText('summary.back') : `→ ${stringifySummaryValue(a.to)}`;
    case 'setQuery':
      return `?${Object.keys(a.query ?? {}).join('&')}`;
    case 'message':
      return `[${a.level ?? 'info'}] ${stringifySummaryValue(a.content)}`;
    case 'notification':
      return `[${a.level ?? 'info'}] ${stringifySummaryValue(a.message)}`;
    case 'confirm':
      return logicFlowText('summary.confirm', { title: stringifySummaryValue(a.title) });
    case 'modal':
      return logicFlowText('summary.modal', {
        id: a.id,
        state: logicFlowText(a.open ? 'summary.open' : 'summary.close'),
      });
    case 'drawer':
      return logicFlowText('summary.drawer', {
        id: a.id,
        state: logicFlowText(a.open ? 'summary.open' : 'summary.close'),
      });
    case 'validate':
      return logicFlowText('summary.validate', { ref: a.formRef });
    case 'resetForm':
      return logicFlowText('summary.reset', { ref: a.formRef });
    case 'setFormField':
      return `${a.formRef}.${a.field} = ${stringifySummaryValue(a.value)}`;
    case 'condition':
      return logicFlowText('summary.condition', {
        otherwise: a.else ? logicFlowText('summary.otherwise') : '',
      });
    case 'loop':
      return logicFlowText('summary.loop', { data: stringifySummaryValue(a.data) });
    case 'batch':
      return logicFlowText('summary.batch', { count: a.actions?.length ?? 0 });
    case 'debounce':
      return logicFlowText('summary.debounce', { wait: a.wait });
    case 'throttle':
      return logicFlowText('summary.throttle', { wait: a.wait });
    case 'delay':
      return logicFlowText('summary.delay', { wait: a.wait });
    case 'tryCatch':
      return logicFlowText('summary.tryCatch', {
        body: a.body?.length ?? 0,
        catch: a.catch?.length ?? 0,
      });
    case 'throw':
      return logicFlowText('summary.throw', { message: stringifySummaryValue(a.message) });
    case 'script':
      return logicFlowText('summary.script', { count: a.code?.length ?? 0 });
    case 'copy':
      return logicFlowText('summary.copy', { text: stringifySummaryValue(a.text) });
    case 'download':
      return logicFlowText('summary.download', { url: stringifySummaryValue(a.url) });
    case 'emit':
      return logicFlowText('summary.emit', { event: a.event });
    case 'openUrl':
      return `${a.newTab !== false ? '🔗' : '→'} ${stringifySummaryValue(a.url)}`;
    default:
      return String(a.type ?? 'unknown');
  }
}

/** Determine if a sub-chain is a "primary" branch (shown expanded by default) */
function isPrimaryBranch(name: string): boolean {
  return ['body', 'then', 'onSuccess', 'actions'].includes(name);
}

function normalizeSetStateKeyInput(raw: string): string {
  const trimmed = raw.trim();
  const expressionMatch = trimmed.match(/^\{\{\s*state\.([\w.]+)\s*\}\}$/);
  const stateExpr = expressionMatch?.[1];
  if (stateExpr) {
    return stateExpr;
  }
  if (trimmed.startsWith('state.')) {
    return trimmed.slice('state.'.length);
  }
  return raw;
}

function getScopedSuggestions(
  actionType: string,
  paramName: string,
  schema: PageSchema | undefined,
): string[] | null {
  if (actionType === 'fetch' && paramName === 'datasource') {
    return Object.keys(schema?.dataSources ?? {});
  }
  return null;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function isVariableCategory(value: unknown): value is VariableCategory {
  return (
    value === 'state' ||
    value === 'params' ||
    value === 'computed' ||
    value === 'methods' ||
    value === 'ds' ||
    value === 'gateway' ||
    value === 'page'
  );
}

function normalizeFileVariableOptions(
  options: readonly unknown[],
  defaultCategory: VariableCategory,
): VariableOption[] {
  return options.flatMap((option) => {
    if (!isRecord(option)) {
      return [];
    }
    const rawValue = getFileOptionRuntimeId(option);
    if (!rawValue) {
      return [];
    }
    const category = isVariableCategory(option.category) ? option.category : defaultCategory;
    const path = `${category}.${rawValue}`;
    const normalized: VariableOption = {
      label: String(option.label ?? option.name ?? rawValue),
      meta: { nodeId: option.rawValue, remoteId: option.remoteId },
      path,
      rawValue,
      category,
      status: option.status === 'missing' ? 'missing' : 'available',
    };
    if (typeof option.typeHint === 'string') {
      normalized.typeHint = option.typeHint;
    }
    return [normalized];
  });
}

function isSchemaNode(value: unknown): value is SchemaNode {
  return isRecord(value) && typeof value.component === 'string';
}

function toSchemaNodeInput(value: unknown): SchemaNode | SchemaNode[] | undefined {
  if (Array.isArray(value)) {
    if (value.every((item) => isSchemaNode(item))) {
      return value as SchemaNode[];
    }
    return undefined;
  }
  if (isSchemaNode(value)) {
    return value;
  }
  return undefined;
}

/** 递归遍历页面/弹窗子树（与诊断层 walkSchemaNodes 一致） */
function walkSchemaTree(
  input: SchemaNode | SchemaNode[] | undefined,
  basePath: string,
  visitor: (node: SchemaNode, path: string) => void,
): void {
  if (!input) {
    return;
  }
  if (Array.isArray(input)) {
    for (let index = 0; index < input.length; index += 1) {
      const node = input[index];
      if (!node) {
        continue;
      }
      walkSchemaTree(node, `${basePath}[${index}]`, visitor);
    }
    return;
  }

  visitor(input, basePath);

  if (Array.isArray(input.children)) {
    for (let index = 0; index < input.children.length; index += 1) {
      const child = input.children[index];
      if (!child) {
        continue;
      }
      walkSchemaTree(toSchemaNodeInput(child), `${basePath}.children[${index}]`, visitor);
    }
  }

  if (isRecord(input.slots)) {
    for (const [slotName, slotValue] of Object.entries(input.slots)) {
      walkSchemaTree(toSchemaNodeInput(slotValue), `${basePath}.slots.${slotName}`, visitor);
    }
  }

  if (Array.isArray(input.columns)) {
    for (let index = 0; index < input.columns.length; index += 1) {
      const column = input.columns[index];
      const columnPath = `${basePath}.columns[${index}]`;
      walkSchemaTree(toSchemaNodeInput(column?.render), `${columnPath}.render`, visitor);
      walkSchemaTree(toSchemaNodeInput(column?.editRender), `${columnPath}.editRender`, visitor);
    }
  }

  if (isRecord(input.errorBoundary) && input.errorBoundary.fallback) {
    walkSchemaTree(
      toSchemaNodeInput(input.errorBoundary.fallback),
      `${basePath}.errorBoundary.fallback`,
      visitor,
    );
  }
}

export interface ModelNodeOption {
  nodeId: string;
  label: string;
  path: string;
  fileId?: string;
}

/** 遍历 body + dialogs，收集 `component === 'Model'` 的节点（供 callModuleMethod 下拉） */
export function collectModelNodes(schema: PageSchema | undefined): ModelNodeOption[] {
  if (!schema) {
    return [];
  }
  const out: ModelNodeOption[] = [];
  const seen = new Set<string>();

  const visit = (node: SchemaNode, path: string) => {
    if (node.component !== 'Model') {
      return;
    }
    const id = typeof node.id === 'string' && node.id.trim() ? node.id.trim() : '';
    if (!id || seen.has(id)) {
      return;
    }
    seen.add(id);
    const props = node.props as Record<string, unknown> | undefined;
    const fileIdRaw = props?.fileId;
    const fileId = typeof fileIdRaw === 'string' && fileIdRaw.trim() ? fileIdRaw.trim() : undefined;
    const editorLabel = (node as { editor?: { label?: string } }).editor?.label;
    const label =
      typeof editorLabel === 'string' && editorLabel.trim()
        ? `${editorLabel.trim()} (${id})`
        : fileId
          ? `${id} · ${fileId}`
          : id;
    if (fileId) {
      out.push({ nodeId: id, label, path, fileId });
    } else {
      out.push({ nodeId: id, label, path });
    }
  };

  walkSchemaTree(toSchemaNodeInput(schema.body), 'body', visit);
  if (Array.isArray(schema.dialogs)) {
    for (let i = 0; i < schema.dialogs.length; i += 1) {
      const d = schema.dialogs[i];
      if (d) {
        walkSchemaTree(d, `dialogs[${i}]`, visit);
      }
    }
  }
  return out;
}

/** 与运行时 shenbi-page 一致：无 id 时用 dialog_${index} */
function effectiveDialogRefId(node: SchemaNode, index: number): string {
  const raw = typeof node.id === 'string' && node.id.trim() ? node.id.trim() : '';
  return raw || `dialog_${index}`;
}

function buildSchemaNodePickerLabel(
  refId: string,
  editorLabel: string | undefined,
  kind: string,
): string {
  if (typeof editorLabel === 'string' && editorLabel.trim()) {
    return `${editorLabel.trim()} (${refId})`;
  }
  return `${kind} · ${refId}`;
}

/** 画布上可选中的节点引用（Modal/Drawer/Form 等），供 VariableSelectInput 共用 */
export interface SchemaNodeRefOption {
  refId: string;
  label: string;
  path: string;
  kind?: string;
}

/** 从 schema.dialogs 收集 Modal，id 与 `modal` action 及 __dialog_* 状态一致 */
export function collectModalDialogRefs(schema: PageSchema | undefined): SchemaNodeRefOption[] {
  if (!schema?.dialogs?.length) {
    return [];
  }
  const out: SchemaNodeRefOption[] = [];
  schema.dialogs.forEach((node, index) => {
    if (!node || node.component !== 'Modal') {
      return;
    }
    const refId = effectiveDialogRefId(node, index);
    const label = buildSchemaNodePickerLabel(refId, node.editor?.label, 'Modal');
    out.push({ refId, label, path: `dialogs[${index}]`, kind: 'Modal' });
  });
  return out;
}

/** 从 schema.dialogs 收集 Drawer */
export function collectDrawerDialogRefs(schema: PageSchema | undefined): SchemaNodeRefOption[] {
  if (!schema?.dialogs?.length) {
    return [];
  }
  const out: SchemaNodeRefOption[] = [];
  schema.dialogs.forEach((node, index) => {
    if (!node || node.component !== 'Drawer') {
      return;
    }
    const refId = effectiveDialogRefId(node, index);
    const label = buildSchemaNodePickerLabel(refId, node.editor?.label, 'Drawer');
    out.push({ refId, label, path: `dialogs[${index}]`, kind: 'Drawer' });
  });
  return out;
}

/** 遍历 body + dialogs，收集带 id 的 Form（formRef 与 refs 注册一致） */
export function collectFormRefNodes(schema: PageSchema | undefined): SchemaNodeRefOption[] {
  if (!schema) {
    return [];
  }
  const out: SchemaNodeRefOption[] = [];
  const seen = new Set<string>();

  const visit = (node: SchemaNode, path: string) => {
    if (node.component !== 'Form') {
      return;
    }
    const refId = typeof node.id === 'string' && node.id.trim() ? node.id.trim() : '';
    if (!refId || seen.has(refId)) {
      return;
    }
    seen.add(refId);
    const label = buildSchemaNodePickerLabel(refId, node.editor?.label, 'Form');
    out.push({ refId, label, path, kind: 'Form' });
  };

  walkSchemaTree(toSchemaNodeInput(schema.body), 'body', visit);
  if (Array.isArray(schema.dialogs)) {
    for (let i = 0; i < schema.dialogs.length; i += 1) {
      const d = schema.dialogs[i];
      if (d) {
        walkSchemaTree(d, `dialogs[${i}]`, visit);
      }
    }
  }
  return out;
}

/** 将 SchemaNodeRefOption 转为 VariableSelectInput 的 page 类选项 */
export function schemaNodeRefsToPageVariableOptions(
  refs: SchemaNodeRefOption[],
  pathPrefix: string,
): VariableOption[] {
  return refs.map((r) => {
    const base: VariableOption = {
      label: r.label,
      path: `${pathPrefix}.${r.refId}`,
      rawValue: r.refId,
      category: 'page',
    };
    if (r.kind) {
      return { ...base, typeHint: r.kind };
    }
    return base;
  });
}

function buildMethodParamVariableOptions(
  methodParams: string[] | undefined,
  paramSchema: Record<string, ContextValueSchema> | undefined,
): VariableOption[] {
  const paramNames = new Set<string>([
    ...(Array.isArray(methodParams) ? methodParams : []),
    ...Object.keys(paramSchema ?? {}),
  ]);
  if (paramNames.size === 0) {
    return [];
  }

  const output: VariableOption[] = [];
  const seen = new Set<string>();

  for (const rawParam of paramNames) {
    const param = rawParam.trim();
    if (!param || seen.has(param)) {
      continue;
    }
    seen.add(param);
    output.push({
      label: param,
      path: `params.${param}`,
      category: 'params',
      typeHint: paramSchema?.[param]?.kind ?? 'method param',
    });
  }

  return output;
}

function createMethodParamSchema(methodName: string, paramName: string): ContextValueSchema {
  return {
    kind: 'any',
    source: {
      type: 'method',
      id: `${methodName}.${paramName}`,
      label: paramName,
    },
  };
}

function getMethodParamSource(methodName: string, paramName: string) {
  return {
    type: 'method' as const,
    id: `${methodName}.${paramName}`,
    label: paramName,
  };
}

function buildMethodParamFields(
  methodName: string,
  params: string[] | undefined,
  paramSchema: Record<string, ContextValueSchema> | undefined,
): ContextSchemaField[] {
  const paramNames = [
    ...(Array.isArray(params) ? params : []),
    ...Object.keys(paramSchema ?? {}).filter((key) => !(params ?? []).includes(key)),
  ];
  const seen = new Set<string>();
  const fields: ContextSchemaField[] = [];
  for (const rawName of paramNames) {
    const name = rawName.trim();
    if (!name || seen.has(name)) {
      continue;
    }
    seen.add(name);
    fields.push({
      name,
      schema: paramSchema?.[name] ?? createMethodParamSchema(methodName, name),
    });
  }
  return fields;
}

interface ScopedSuggestInputProps {
  value: string;
  suggestions: string[];
  placeholder?: string | undefined;
  ariaLabel: string;
  onCommit: (value: string) => void;
  normalizeOnCommit?: ((value: string) => string) | undefined;
  inputClassName?: string | undefined;
}

function ScopedSuggestInput({
  value,
  suggestions,
  placeholder,
  ariaLabel,
  onCommit,
  normalizeOnCommit,
  inputClassName,
}: ScopedSuggestInputProps) {
  const [draft, setDraft] = useState(value);
  const [open, setOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);
  const listIdRef = useRef(`af-scoped-suggest-${Math.random().toString(36).slice(2, 10)}`);

  useEffect(() => {
    setDraft(value);
  }, [value]);

  const filteredSuggestions = useMemo(() => {
    const query = draft.trim().toLowerCase();
    if (!query) {
      return suggestions;
    }
    return suggestions.filter((item) => item.toLowerCase().includes(query));
  }, [draft, suggestions]);

  useEffect(() => {
    if (activeIndex >= filteredSuggestions.length) {
      setActiveIndex(0);
    }
  }, [activeIndex, filteredSuggestions.length]);

  const commit = useCallback(
    (next: string) => {
      const normalized = normalizeOnCommit ? normalizeOnCommit(next) : next;
      onCommit(normalized);
    },
    [normalizeOnCommit, onCommit],
  );

  const hasPopup = open && filteredSuggestions.length > 0;
  const activeDescendant = hasPopup ? `${listIdRef.current}-opt-${activeIndex}` : undefined;

  return (
    <div className="af-setter__suggest">
      <input
        value={draft}
        onChange={(event) => {
          setDraft(event.target.value);
          setOpen(true);
        }}
        onFocus={() => {
          setOpen(true);
        }}
        onBlur={() => {
          commit(draft);
          setOpen(false);
        }}
        onKeyDown={(event) => {
          if (event.key === 'ArrowDown') {
            if (filteredSuggestions.length > 0) {
              event.preventDefault();
              setOpen(true);
              setActiveIndex((prev) => (prev + 1) % filteredSuggestions.length);
            }
            return;
          }
          if (event.key === 'ArrowUp') {
            if (filteredSuggestions.length > 0) {
              event.preventDefault();
              setOpen(true);
              setActiveIndex(
                (prev) => (prev - 1 + filteredSuggestions.length) % filteredSuggestions.length,
              );
            }
            return;
          }
          if (event.key === 'Enter') {
            event.preventDefault();
            if (hasPopup && filteredSuggestions[activeIndex]) {
              const selected = filteredSuggestions[activeIndex]!;
              setDraft(selected);
              commit(selected);
              setOpen(false);
              return;
            }
            commit(draft);
            setOpen(false);
            return;
          }
          if (event.key === 'Escape') {
            event.preventDefault();
            setOpen(false);
          }
        }}
        className={`af-setter__input${inputClassName ? ` ${inputClassName}` : ''}`}
        placeholder={placeholder}
        role="combobox"
        aria-label={ariaLabel}
        aria-autocomplete="list"
        aria-expanded={hasPopup}
        aria-controls={listIdRef.current}
        {...(activeDescendant ? { 'aria-activedescendant': activeDescendant } : {})}
      />
      {hasPopup && (
        <ul id={listIdRef.current} role="listbox" className="af-setter__suggest-list">
          {filteredSuggestions.map((option, index) => {
            const isActive = index === activeIndex;
            return (
              <li
                id={`${listIdRef.current}-opt-${index}`}
                key={option}
                role="option"
                aria-selected={isActive}
                className={`af-setter__suggest-item${isActive ? ' af-setter__suggest-item--active' : ''}`}
                onMouseEnter={() => setActiveIndex(index)}
                onMouseDown={(event) => {
                  event.preventDefault();
                  setDraft(option);
                  commit(option);
                  setOpen(false);
                }}
              >
                {option}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

// ===========================================================================
// ConnectorInsertPoint — hover-reveal horizontal line + centered ⊕
// No visible element in resting state → no alignment issues at any depth
// ===========================================================================

const GROUP_NAMES: Record<string, LogicFlowTextKey> = {
  state: 'groups.state',
  data: 'groups.data',
  nav: 'groups.nav',
  feedback: 'groups.feedback',
  overlay: 'groups.overlay',
  form: 'groups.form',
  flow: 'groups.flow',
  advanced: 'groups.advanced',
};
const GROUP_ORDER = ['state', 'data', 'nav', 'feedback', 'overlay', 'form', 'flow', 'advanced'];

function ConnectorInsertPoint({
  onInsert,
  compact,
  /** 空白流程等场景：始终显示 ⊕，避免仅靠 hover 无法发现入口 */
  prominent,
}: {
  onInsert: (type: string) => void;
  compact?: boolean;
  prominent?: boolean;
}) {
  const locale = useCurrentLocale();
  const [showSearch, setShowSearch] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const inputRef = React.useRef<HTMLInputElement>(null);
  const btnRef = React.useRef<HTMLButtonElement>(null);
  const [dropdownPos, setDropdownPos] = useState({ top: 0, left: 0 });

  useEffect(() => {
    if (showSearch && btnRef.current) {
      const rect = btnRef.current.getBoundingClientRect();
      const dw = 420;
      let left = rect.left + rect.width / 2 - dw / 2;
      if (left < 8) left = 8;
      if (left + dw > window.innerWidth - 8) left = window.innerWidth - dw - 8;
      let top = rect.bottom + 6;
      // Flip above if too close to bottom
      if (top + 440 > window.innerHeight - 8) {
        top = Math.max(8, rect.top - 440 - 6);
      }
      setDropdownPos({ top, left });
      requestAnimationFrame(() => inputRef.current?.focus());
    }
  }, [showSearch]);

  // Group filtered results by category
  const groupedResults = useMemo(() => {
    if (!showSearch) return [];
    const q = searchQuery.toLowerCase();
    const groups: Record<
      string,
      { actionType: string; displayName: string; icon: string; color: string }[]
    > = {};
    for (const [type, canonical] of Object.entries(ACTION_CONTRACTS)) {
      const c = resolveActionPresentation(canonical, locale);
      if (
        q &&
        !type.toLowerCase().includes(q) &&
        !c.displayName.includes(q) &&
        !c.displayNameEn.toLowerCase().includes(q) &&
        !c.description.includes(q)
      )
        continue;
      const g = c.group;
      if (!groups[g]) groups[g] = [];
      groups[g].push({
        actionType: type,
        displayName: c.displayName,
        icon: c.icon,
        color: c.color,
      });
    }
    return GROUP_ORDER.filter((g) => groups[g] && groups[g].length > 0).map((g) => ({
      groupId: g,
      groupName: GROUP_NAMES[g] ? logicFlowText(GROUP_NAMES[g]!) : g,
      items: groups[g]!,
    }));
  }, [showSearch, searchQuery, locale]);

  const totalResults = useMemo(
    () => groupedResults.reduce((n, g) => n + g.items.length, 0),
    [groupedResults],
  );

  const handleSelect = useCallback(
    (type: string) => {
      onInsert(type);
      setShowSearch(false);
      setSearchQuery('');
    },
    [onInsert],
  );

  const rootClasses = [
    'af-connector',
    compact && 'af-connector--compact',
    prominent && 'af-connector--prominent',
    showSearch && 'af-connector--active',
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <div className={rootClasses}>
      <div className="af-connector__rule" />
      <button
        ref={btnRef}
        onClick={() => {
          setShowSearch(!showSearch);
          setSearchQuery('');
        }}
        className="af-connector__btn"
        title={logicFlowText('picker.insert')}
      >
        {showSearch ? <X size={8} strokeWidth={3} /> : <Plus size={8} strokeWidth={3} />}
      </button>

      {showSearch &&
        createPortal(
          <>
            <div className="af-picker-backdrop" onClick={() => setShowSearch(false)} />
            <div className="af-picker" style={{ top: dropdownPos.top, left: dropdownPos.left }}>
              <div className="af-picker__search">
                <Search size={14} />
                <input
                  ref={inputRef}
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Escape') setShowSearch(false);
                    if (e.key === 'Enter' && totalResults > 0 && groupedResults[0]?.items[0]) {
                      handleSelect(groupedResults[0].items[0].actionType);
                    }
                  }}
                  placeholder={logicFlowText('picker.search')}
                  className="af-picker__search-input"
                />
              </div>
              <div className="af-picker__body">
                {groupedResults.map((group) => (
                  <div key={group.groupId} className="af-picker__group">
                    <div className="af-picker__group-title">{group.groupName}</div>
                    <div className="af-picker__grid">
                      {group.items.map((item) => (
                        <button
                          key={item.actionType}
                          onClick={() => handleSelect(item.actionType)}
                          className="af-picker__tile"
                        >
                          <div
                            className="af-picker__tile-icon"
                            style={{ backgroundColor: `${item.color}18` }}
                          >
                            {renderIcon(item.icon, 14, item.color)}
                          </div>
                          <div className="af-picker__tile-text">
                            <span className="af-picker__tile-name">{item.displayName}</span>
                            <span className="af-picker__tile-type">{item.actionType}</span>
                          </div>
                        </button>
                      ))}
                    </div>
                  </div>
                ))}
                {totalResults === 0 && (
                  <div className="af-picker__empty">{logicFlowText('picker.empty')}</div>
                )}
              </div>
            </div>
          </>,
          document.body,
        )}
    </div>
  );
}

// ===========================================================================
// SubChainLane — lightweight collapsible lane with left accent bar
// Registers as a dnd-kit droppable zone when droppableId is provided.
// ===========================================================================

function SubChainLane({
  droppableId,
  label,
  displayLabel,
  color,
  chain,
  onInsertAction,
  onDeleteAction,
  onChangeAction,
  isPrimary,
  flowId,
  parentActionPath,
  actionErrorCountMap,
  fieldErrorCountMap,
  fieldFirstMessageMap,
  isBreakpoint,
  onToggleBreakpoint,
  isConsoleLogEnabled,
  onToggleConsoleLog,
  currentActionKey,
  pluginContext,
}: {
  droppableId?: string | undefined;
  label: string;
  displayLabel: string;
  color: string;
  chain: ActionChain;
  onInsertAction: (index: number, type: string) => void;
  onDeleteAction: (index: number) => void;
  onChangeAction?: ((index: number, newAction: Action) => void) | undefined;
  isPrimary: boolean;
  flowId?: string | undefined;
  parentActionPath: string;
  actionErrorCountMap?: Record<string, number> | undefined;
  fieldErrorCountMap?: Record<string, Record<string, number>> | undefined;
  fieldFirstMessageMap?: Record<string, Record<string, string>> | undefined;
  isBreakpoint?: ((actionKey: string) => boolean) | undefined;
  onToggleBreakpoint?: ((actionKey: string) => void) | undefined;
  isConsoleLogEnabled?: ((actionKey: string) => boolean) | undefined;
  onToggleConsoleLog?: ((actionKey: string) => void) | undefined;
  currentActionKey?: string | null | undefined;
  pluginContext?: PluginContext | undefined;
}) {
  // Primary branches or non-empty branches start expanded
  const [expanded, setExpanded] = useState(isPrimary || chain.length > 0);
  const [selectedNestedActionPath, setSelectedNestedActionPath] = useState<string | null>(null);

  // Register as droppable zone (disabled when collapsed or no droppableId)
  const { isOver, setNodeRef } = useDroppable({
    id: droppableId || `_lane_${label}`,
    disabled: !droppableId || !expanded,
  });

  // Auto-expand when items are added
  useEffect(() => {
    if (chain.length > 0 && !expanded) setExpanded(true);
  }, [chain.length]);

  // Auto-expand when something is dragged over the toggle
  useEffect(() => {
    if (isOver && !expanded) setExpanded(true);
  }, [isOver]);

  const bodyClasses = ['af-lane__body', isOver && 'af-lane__body--drop-target']
    .filter(Boolean)
    .join(' ');

  return (
    <div className="af-lane" style={{ '--af-lane-color': color } as React.CSSProperties}>
      {/* Collapsible header — always visible, single line */}
      <button className="af-lane__toggle" onClick={() => setExpanded(!expanded)}>
        <ChevronRight
          size={10}
          strokeWidth={2.5}
          className={`af-lane__arrow${expanded ? ' af-lane__arrow--open' : ''}`}
        />
        <span className="af-lane__label" title={label}>
          {displayLabel}
        </span>
        <span className="af-lane__count">({chain.length})</span>
        {!expanded && (
          <span className="af-lane__add-inline">
            <Plus size={10} strokeWidth={2} />
          </span>
        )}
      </button>

      {/* Expandable content with left accent bar */}
      {expanded && (
        <div className="af-lane__content">
          <div className="af-lane__bar" />
          <div ref={setNodeRef} className={bodyClasses}>
            {chain.length === 0 ? (
              <div className="af-lane__empty">
                <ConnectorInsertPoint
                  compact
                  prominent
                  onInsert={(type) => onInsertAction(0, type)}
                />
              </div>
            ) : (
              <>
                {chain.map((action, idx) => {
                  const actionPath = `${parentActionPath}.${label}.${idx}`;
                  return (
                    <React.Fragment key={idx}>
                      <ConnectorInsertPoint
                        onInsert={(type) => onInsertAction(idx, type)}
                        compact
                      />
                      <div className="af-card-wrapper" style={{ width: '100%' }}>
                        <ActionCard
                          action={action}
                          index={idx}
                          {...(flowId ? { flowId } : {})}
                          actionPath={actionPath}
                          actionErrorCountMap={actionErrorCountMap}
                          fieldErrorCountMap={fieldErrorCountMap}
                          fieldFirstMessageMap={fieldFirstMessageMap}
                          nested
                          isActive={selectedNestedActionPath === actionPath}
                          onClick={() => {
                            setSelectedNestedActionPath((prev) =>
                              prev === actionPath ? null : actionPath,
                            );
                          }}
                          onDelete={() => onDeleteAction(idx)}
                          onChange={
                            onChangeAction
                              ? (newAction) => onChangeAction(idx, newAction)
                              : undefined
                          }
                          isBreakpoint={isBreakpoint}
                          onToggleBreakpoint={onToggleBreakpoint}
                          isConsoleLogEnabled={isConsoleLogEnabled}
                          onToggleConsoleLog={onToggleConsoleLog}
                          currentActionKey={currentActionKey}
                          pluginContext={pluginContext}
                        />
                      </div>
                    </React.Fragment>
                  );
                })}
                <ConnectorInsertPoint
                  onInsert={(type) => onInsertAction(chain.length, type)}
                  compact
                />
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

// ===========================================================================
// callModuleMethod — sub-page method picker (loads schema via plugin filesystem)
// ===========================================================================

function CallModuleMethodNameInput({
  moduleNodeId,
  fileId,
  value,
  onChange,
  pluginContext,
  inputErrorClass,
  ariaLabel,
}: {
  moduleNodeId: string;
  fileId: string | undefined;
  value: string;
  onChange: (next: string) => void;
  pluginContext?: PluginContext | undefined;
  inputErrorClass?: string | undefined;
  ariaLabel: string;
}) {
  useCurrentLocale();
  const [methods, setMethods] = useState<string[]>([]);
  const [loading, setLoading] = useState(false);
  const storageAccess = useMemo(
    () => (pluginContext ? getPluginStorageAccess(pluginContext) : undefined),
    [pluginContext],
  );
  const filesystem = storageAccess?.filesystem;

  useEffect(() => {
    let cancelled = false;
    const mid = moduleNodeId.trim();
    if (!mid || !fileId) {
      setMethods([]);
      return undefined;
    }
    const fs = filesystem;
    if (!fs?.readFile) {
      setMethods([]);
      return undefined;
    }
    setLoading(true);
    void fs
      .readFile(fileId)
      .then((doc) => {
        if (cancelled) return;
        const m = (doc as unknown as PageSchema)?.methods;
        setMethods(m ? Object.keys(m) : []);
      })
      .catch(() => {
        if (!cancelled) setMethods([]);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [moduleNodeId, fileId, filesystem]);

  const disabled = !moduleNodeId.trim() || !fileId;
  return (
    <MethodBindInput
      value={value}
      methods={methods}
      onChange={onChange}
      disabled={disabled || loading}
      className={`af-setter__expr-input${inputErrorClass ? ` ${inputErrorClass}` : ''}`}
      ariaLabel={ariaLabel}
      placeholder={
        loading ? logicFlowText('moduleMethods.loading') : logicFlowText('moduleMethods.select')
      }
    />
  );
}

// ===========================================================================
// InlineActionSetter — property form
// ===========================================================================

function InlineActionSetter({
  action,
  contract,
  onChange,
  fieldErrorCount,
  fieldFirstMessage,
  pluginContext,
}: {
  action: Action;
  contract: ActionContract | undefined;
  onChange: (newAction: Action) => void;
  fieldErrorCount?: Record<string, number> | undefined;
  fieldFirstMessage?: Record<string, string> | undefined;
  pluginContext?: PluginContext | undefined;
}) {
  useCurrentLocale();
  const { schema } = useExpressionSchema();
  const storageAccess = useMemo(
    () => (pluginContext ? getPluginStorageAccess(pluginContext) : undefined),
    [pluginContext],
  );
  const modelNodes = useMemo(() => collectModelNodes(schema), [schema]);
  const modelVariableOptions = useMemo(
    () =>
      modelNodes.map((m) => ({
        label: m.label,
        path: `page.model.${m.nodeId}`,
        rawValue: m.nodeId,
        category: 'page' as const,
        typeHint: 'Model',
      })),
    [modelNodes],
  );
  const moduleNodeIdTrimmed =
    action.type === 'callModuleMethod'
      ? String((action as { moduleNodeId?: string }).moduleNodeId ?? '').trim()
      : '';
  const selectedModelFileId = useMemo(() => {
    if (action.type !== 'callModuleMethod') {
      return undefined;
    }
    return modelNodes.find((m) => m.nodeId === moduleNodeIdTrimmed)?.fileId;
  }, [action.type, modelNodes, moduleNodeIdTrimmed]);

  const modalDialogRefs = useMemo(() => collectModalDialogRefs(schema), [schema]);
  const drawerDialogRefs = useMemo(() => collectDrawerDialogRefs(schema), [schema]);
  const formRefNodes = useMemo(() => collectFormRefNodes(schema), [schema]);
  const modalDialogVariableOptions = useMemo(
    () => schemaNodeRefsToPageVariableOptions(modalDialogRefs, 'page.modal'),
    [modalDialogRefs],
  );
  const drawerDialogVariableOptions = useMemo(
    () => schemaNodeRefsToPageVariableOptions(drawerDialogRefs, 'page.drawer'),
    [drawerDialogRefs],
  );
  const formRefVariableOptions = useMemo(
    () => schemaNodeRefsToPageVariableOptions(formRefNodes, 'page.form'),
    [formRefNodes],
  );
  const gatewayFileOptions = normalizeFileVariableOptions(
    storageAccess?.filesystem?.queryFileOptions?.('api') ?? [],
    'gateway',
  );
  const latestGatewayFileIdRef = useRef('');
  const handleGatewayFileIdChange = useCallback(
    (nextValue: string) => {
      latestGatewayFileIdRef.current = nextValue;
      const nextAction = { ...action, gatewayFileId: nextValue } as Action;
      onChange(nextAction);
      void resolveGatewayFileHttpMethod(pluginContext, nextValue).then((method) => {
        if (!method || latestGatewayFileIdRef.current !== nextValue) {
          return;
        }
        onChange({ ...nextAction, method } as Action);
      });
    },
    [action, onChange, pluginContext],
  );

  if (!contract) {
    return (
      <div className="af-setter__no-contract">
        {logicFlowText('setter.noContract')} <code>{action.type}</code>
      </div>
    );
  }
  const params = (Object.values(contract.params || {}) as ActionParamDef[]) || [];
  if (params.length === 0) {
    return <div className="af-setter__no-params">{logicFlowText('setter.noParams')}</div>;
  }
  return (
    <div className="af-setter" onClick={(e) => e.stopPropagation()}>
      {params.map((param) => {
        const val = (action as any)[param.name] ?? param.default ?? '';
        const scopedSuggestions = getScopedSuggestions(action.type, param.name, schema);
        const useScopedSuggest = scopedSuggestions !== null;
        const currentFieldErrorCount = fieldErrorCount?.[param.name] ?? 0;
        const currentFieldErrorMessage = fieldFirstMessage?.[param.name];
        const hasFieldError = currentFieldErrorCount > 0;
        const fieldClassName = hasFieldError
          ? 'af-setter__field af-setter__field--error'
          : 'af-setter__field';
        const inputErrorClass = hasFieldError ? 'af-setter__input--error' : '';
        return (
          <div key={param.name} className={fieldClassName}>
            <div className="af-setter__field-header">
              <span className="af-setter__field-label">{param.name}</span>
              {param.required && <span className="af-setter__field-required">*</span>}
              <span className="af-setter__field-desc">{param.description}</span>
              {hasFieldError ? (
                <span className="af-setter__field-badge">
                  {currentFieldErrorCount > 99 ? '99+' : currentFieldErrorCount}
                </span>
              ) : null}
            </div>
            {param.type === 'boolean' ? (
              <label className="af-setter__checkbox-row">
                <input
                  type="checkbox"
                  checked={Boolean(val)}
                  onChange={(e) =>
                    onChange({ ...action, [param.name]: e.target.checked } as Action)
                  }
                />
                {param.description || logicFlowText('setter.enable', { name: param.name })}
              </label>
            ) : param.type === 'enum' && param.enum ? (
              <select
                value={String(val)}
                onChange={(e) => onChange({ ...action, [param.name]: e.target.value } as Action)}
                className={`af-setter__select${hasFieldError ? ' af-setter__select--error' : ''}`}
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
                onChange={(e) =>
                  onChange({ ...action, [param.name]: Number(e.target.value) } as Action)
                }
                className={`af-setter__input${inputErrorClass ? ` ${inputErrorClass}` : ''}`}
                placeholder={param.default ? String(param.default) : ''}
              />
            ) : action.type === 'setState' && param.name === 'key' ? (
              <VariableSelectInput
                mode="single"
                schema={schema}
                value={String(val)}
                placeholder={param.description || param.name}
                ariaLabel={`${action.type}.${param.name}`}
                allowedCategories={['state']}
                allowMissingSelections={true}
                showTypeHint={false}
                mapOptionToValue={(option) =>
                  option.path.startsWith('state.')
                    ? option.path.slice('state.'.length)
                    : option.path
                }
                mapOptionToLabel={(option) =>
                  option.path.startsWith('state.')
                    ? option.path.slice('state.'.length)
                    : option.path
                }
                normalizeOnCommit={normalizeSetStateKeyInput}
                onChange={(nextValue) => {
                  onChange({ ...action, [param.name]: nextValue } as Action);
                }}
              />
            ) : (action.type === 'callGateway' || action.type === 'downloadGateway') &&
              param.name === 'gatewayFileId' ? (
              <VariableSelectInput
                mode="single"
                schema={schema}
                externalOptions={gatewayFileOptions}
                value={
                  gatewayFileOptions.find((option) => option.meta?.nodeId === String(val))
                    ?.rawValue ?? String(val)
                }
                placeholder={param.description || param.name}
                ariaLabel={`${action.type}.${param.name}`}
                allowedCategories={['gateway']}
                allowMissingSelections={true}
                showTypeHint={false}
                mapOptionToValue={(option) =>
                  option.path.startsWith('gateway.')
                    ? option.path.slice('gateway.'.length)
                    : option.path
                }
                mapOptionToLabel={(option) => option.label ?? option.rawValue ?? option.path}
                onChange={handleGatewayFileIdChange}
              />
            ) : action.type === 'callModuleMethod' && param.name === 'moduleNodeId' ? (
              <VariableSelectInput
                mode="single"
                schema={schema}
                externalOptions={modelVariableOptions}
                value={String(val)}
                placeholder={param.description || param.name}
                ariaLabel={`${action.type}.${param.name}`}
                allowedCategories={['page']}
                allowMissingSelections={true}
                showTypeHint={false}
                mapOptionToValue={(option) =>
                  String(option.rawValue ?? '').trim() || option.path.replace(/^page\.model\./, '')
                }
                mapOptionToLabel={(option) => option.label}
                onChange={(nextValue) => {
                  const prev = String((action as { moduleNodeId?: string }).moduleNodeId ?? '');
                  if (prev !== nextValue) {
                    onChange({ ...action, moduleNodeId: nextValue, name: '' } as Action);
                  } else {
                    onChange({ ...action, moduleNodeId: nextValue } as Action);
                  }
                }}
              />
            ) : action.type === 'callModuleMethod' && param.name === 'name' ? (
              <CallModuleMethodNameInput
                moduleNodeId={moduleNodeIdTrimmed}
                fileId={selectedModelFileId}
                value={String(val)}
                onChange={(nextName) => onChange({ ...action, name: nextName } as Action)}
                pluginContext={pluginContext}
                inputErrorClass={inputErrorClass}
                ariaLabel={`${action.type}.${param.name}`}
              />
            ) : action.type === 'callMethod' && param.name === 'name' ? (
              <MethodBindInput
                value={String(val)}
                methods={Object.keys(schema?.methods ?? {})}
                onChange={(methodName) => onChange({ ...action, name: methodName } as Action)}
                className={`af-setter__expr-input${hasFieldError ? ' af-setter__expr-input--error' : ''}`}
                ariaLabel={`${action.type}.${param.name}`}
                placeholder={param.description || param.name}
              />
            ) : (action.type === 'modal' && param.name === 'id') ||
              (action.type === 'drawer' && param.name === 'id') ? (
              <VariableSelectInput
                mode="single"
                schema={schema}
                externalOptions={
                  action.type === 'modal' ? modalDialogVariableOptions : drawerDialogVariableOptions
                }
                value={String(val)}
                placeholder={param.description || param.name}
                ariaLabel={`${action.type}.${param.name}`}
                allowedCategories={['page']}
                allowMissingSelections={true}
                showTypeHint={false}
                mapOptionToValue={(option) =>
                  String(option.rawValue ?? '').trim() ||
                  option.path.replace(/^page\.(modal|drawer)\./, '')
                }
                mapOptionToLabel={(option) => option.label}
                onChange={(nextValue) => {
                  onChange({ ...action, [param.name]: nextValue } as Action);
                }}
              />
            ) : (action.type === 'validate' ||
                action.type === 'resetForm' ||
                action.type === 'setFormField') &&
              param.name === 'formRef' ? (
              <VariableSelectInput
                mode="single"
                schema={schema}
                externalOptions={formRefVariableOptions}
                value={String(val)}
                placeholder={param.description || param.name}
                ariaLabel={`${action.type}.${param.name}`}
                allowedCategories={['page']}
                allowMissingSelections={true}
                showTypeHint={false}
                mapOptionToValue={(option) =>
                  String(option.rawValue ?? '').trim() || option.path.replace(/^page\.form\./, '')
                }
                mapOptionToLabel={(option) => option.label}
                onChange={(nextValue) => {
                  onChange({ ...action, [param.name]: nextValue } as Action);
                }}
              />
            ) : useScopedSuggest ? (
              <ScopedSuggestInput
                value={String(val)}
                suggestions={scopedSuggestions ?? []}
                placeholder={param.description || param.name}
                ariaLabel={`${action.type}.${param.name}`}
                inputClassName={inputErrorClass}
                onCommit={(nextValue) => {
                  onChange({ ...action, [param.name]: nextValue } as Action);
                }}
              />
            ) : param.allowExpression !== false ? (
              <ExpressionInput
                value={typeof val === 'object' ? JSON.stringify(val) : String(val)}
                ariaLabel={`${action.type}.${param.name}`}
                onChange={(text) => {
                  let v: any = text;
                  if (param.type === 'object' || param.type === 'array') {
                    try {
                      v = JSON.parse(text);
                    } catch {
                      /* keep */
                    }
                  }
                  const current = (action as any)[param.name];
                  if (v === current) return;
                  if (
                    typeof v === 'object' &&
                    typeof current === 'object' &&
                    JSON.stringify(v) === JSON.stringify(current)
                  )
                    return;
                  onChange({ ...action, [param.name]: v } as Action);
                }}
                singleLine={true}
                placeholder={param.description || param.name}
                className={`af-setter__expr-input ${ACTION_EXPRESSION_FOCUS_EXPAND_CLASS}${hasFieldError ? ' af-setter__expr-input--error' : ''}`}
              />
            ) : (
              <input
                type="text"
                value={typeof val === 'object' ? JSON.stringify(val) : String(val)}
                onChange={(e) => {
                  let v: any = e.target.value;
                  if (param.type === 'object' || param.type === 'array') {
                    try {
                      v = JSON.parse(e.target.value);
                    } catch {
                      /* keep */
                    }
                  }
                  onChange({ ...action, [param.name]: v } as Action);
                }}
                className={`af-setter__input${inputErrorClass ? ` ${inputErrorClass}` : ''}`}
                placeholder={param.description || param.name}
              />
            )}
            {hasFieldError && currentFieldErrorMessage ? (
              <div className="af-setter__field-error-message">{currentFieldErrorMessage}</div>
            ) : null}
          </div>
        );
      })}
    </div>
  );
}

// ===========================================================================
// ActionCard — the core visual block
// ===========================================================================

function ActionCard({
  action,
  index,
  dragProps,
  onDelete,
  isActive,
  onClick,
  nested,
  onInsertInSubChain,
  onDeleteInSubChain,
  onChange,
  isOverlay,
  actionUid,
  flowId,
  actionPath,
  actionErrorCountMap,
  fieldErrorCountMap,
  fieldFirstMessageMap,
  isBreakpoint,
  onToggleBreakpoint,
  isConsoleLogEnabled,
  onToggleConsoleLog,
  currentActionKey,
  pluginContext,
}: {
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
  isOverlay?: boolean | undefined;
  actionUid?: string | undefined;
  flowId?: string | undefined;
  actionPath?: string | undefined;
  actionErrorCountMap?: Record<string, number> | undefined;
  fieldErrorCountMap?: Record<string, Record<string, number>> | undefined;
  fieldFirstMessageMap?: Record<string, Record<string, string>> | undefined;
  isBreakpoint?: ((actionKey: string) => boolean) | undefined;
  onToggleBreakpoint?: ((actionKey: string) => void) | undefined;
  isConsoleLogEnabled?: ((actionKey: string) => boolean) | undefined;
  onToggleConsoleLog?: ((actionKey: string) => void) | undefined;
  currentActionKey?: string | null | undefined;
  pluginContext?: PluginContext | undefined;
}) {
  const locale = useCurrentLocale();
  const meta = ACTION_TYPE_META[action.type] ?? { icon: 'Zap', color: '#71717a', group: 'unknown' };
  const summary = getActionSummary(action);
  const canonicalContract = ACTION_CONTRACTS[action.type];
  const contract = canonicalContract
    ? resolveActionPresentation(canonicalContract, locale)
    : undefined;
  const subChainDefs = contract?.subChains ?? [];
  const hasBody = !isOverlay && ((isActive && onChange) || subChainDefs.length > 0);
  const debugActionKey = flowId && actionPath ? `${flowId}@${actionPath}` : null;
  const breakpointActive = debugActionKey ? Boolean(isBreakpoint?.(debugActionKey)) : false;
  const consoleLogActive = debugActionKey ? Boolean(isConsoleLogEnabled?.(debugActionKey)) : false;
  const executing = Boolean(debugActionKey && currentActionKey === debugActionKey);
  const resolvedActionPath = actionPath ?? String(index);
  const errorCount = actionErrorCountMap?.[resolvedActionPath] ?? 0;
  const hasError = errorCount > 0;
  const cssVars = { '--af-accent': meta.color } as React.CSSProperties;

  // Derive sub-chain mutation handlers from onChange so they work at ANY nesting depth.
  // If explicit onInsertInSubChain/onDeleteInSubChain are provided (top-level), use those.
  // Otherwise, fall back to onChange-based handlers.
  const effectiveInsertInSubChain =
    onInsertInSubChain ??
    (onChange
      ? (subName: string, subIdx: number, type: string) => {
          const tmpl = ACTION_CONTRACTS[type]?.defaultTemplate ?? { type };
          const copy = { ...action } as any;
          const c = Array.isArray(copy[subName]) ? [...copy[subName]] : [];
          c.splice(subIdx, 0, { ...tmpl });
          copy[subName] = c;
          onChange(copy as Action);
        }
      : undefined);

  const effectiveDeleteInSubChain =
    onDeleteInSubChain ??
    (onChange
      ? (subName: string, subIdx: number) => {
          const copy = { ...action } as any;
          const c = Array.isArray(copy[subName]) ? [...copy[subName]] : [];
          c.splice(subIdx, 1);
          copy[subName] = c;
          onChange(copy as Action);
        }
      : undefined);

  // onChangeAction for SubChainLane: when a nested card is modified,
  // update that position in the sub-chain and propagate via onChange.
  const makeChangeAction = onChange
    ? (subName: string) => (subIdx: number, newSubAction: Action) => {
        const copy = { ...action } as any;
        const c = Array.isArray(copy[subName]) ? [...copy[subName]] : [];
        c[subIdx] = newSubAction;
        copy[subName] = c;
        onChange(copy as Action);
      }
    : undefined;

  const cardClasses = [
    'af-card',
    isActive && 'af-card--active',
    hasError && 'af-card--error',
    executing && 'af-card--executing',
    nested && 'af-card--nested',
    isOverlay && 'af-card--overlay',
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <div
      onClick={(e) => {
        e.stopPropagation();
        onClick?.();
      }}
      className={cardClasses}
      style={cssVars}
    >
      <div className="af-card__accent" />

      <div className="af-card__header">
        {dragProps && (
          <div className="af-card__drag-handle" {...dragProps}>
            <span className="af-card__drag-dot" />
            <span className="af-card__drag-dot" />
            <span className="af-card__drag-dot" />
          </div>
        )}
        <div className="af-card__icon" style={{ backgroundColor: `${meta.color}18` }}>
          {renderIcon(meta.icon, nested ? 11 : 13, meta.color)}
        </div>
        <div className="af-card__text">
          <span className="af-card__type" title={contract?.description}>
            {action.type}
          </span>
          <span className="af-card__summary">{summary}</span>
        </div>
        {hasError ? (
          <span className="af-card__error-badge">{errorCount > 99 ? '99+' : errorCount}</span>
        ) : null}
        {debugActionKey && onToggleBreakpoint && !isOverlay && (
          <button
            className={`af-card__breakpoint${breakpointActive ? ' af-card__breakpoint--active' : ''}${executing ? ' af-card__breakpoint--executing' : ''}`}
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onToggleBreakpoint(debugActionKey);
            }}
            title={
              breakpointActive
                ? logicFlowText('debug.removeBreakpoint')
                : logicFlowText('debug.addBreakpoint')
            }
          >
            <span className="af-card__breakpoint-dot" />
          </button>
        )}
        {debugActionKey && onToggleConsoleLog && !isOverlay && (
          <button
            className={`af-card__log${consoleLogActive ? ' af-card__log--active' : ''}`}
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onToggleConsoleLog(debugActionKey);
            }}
            title={
              consoleLogActive
                ? logicFlowText('debug.disableLog')
                : logicFlowText('debug.enableLog')
            }
            aria-pressed={consoleLogActive}
          >
            <Terminal size={11} />
          </button>
        )}
        {onDelete && !isOverlay && (
          <button
            className="af-card__delete"
            onClick={(e) => {
              e.stopPropagation();
              onDelete();
            }}
            title={logicFlowText('delete')}
          >
            <Trash2 size={12} />
          </button>
        )}
      </div>

      {hasBody && (
        <div className="af-card__body">
          {isActive && onChange && (
            <InlineActionSetter
              action={action}
              contract={contract}
              onChange={onChange}
              fieldErrorCount={fieldErrorCountMap?.[resolvedActionPath]}
              fieldFirstMessage={fieldFirstMessageMap?.[resolvedActionPath]}
              pluginContext={pluginContext}
            />
          )}

          {subChainDefs.length > 0 && (
            <div className="af-lanes">
              {subChainDefs.map((def, defIdx) => {
                const chainData = (action as any)[def.name];
                const chain: ActionChain = Array.isArray(chainData) ? chainData : [];
                const isError =
                  def.name.includes('Error') ||
                  def.name.includes('catch') ||
                  def.name === 'else' ||
                  def.name === 'onCancel';
                const isFinal = def.name.includes('Finally') || def.name === 'finally';
                const subColor = isError ? '#ef4444' : isFinal ? '#94a3b8' : meta.color;
                // Only top-level cards register sub-chains as droppable targets
                const laneDropId =
                  !nested && !isOverlay && actionUid ? `lane:${actionUid}:${def.name}` : undefined;
                return (
                  <SubChainLane
                    key={def.name}
                    droppableId={laneDropId}
                    label={def.name}
                    displayLabel={def.description || def.name}
                    color={subColor}
                    chain={chain}
                    isPrimary={isPrimaryBranch(def.name) || defIdx === 0}
                    onInsertAction={(subIdx, type) =>
                      effectiveInsertInSubChain?.(def.name, subIdx, type)
                    }
                    onDeleteAction={(subIdx) => effectiveDeleteInSubChain?.(def.name, subIdx)}
                    onChangeAction={makeChangeAction?.(def.name)}
                    {...(flowId ? { flowId } : {})}
                    parentActionPath={actionPath ?? String(index)}
                    actionErrorCountMap={actionErrorCountMap}
                    fieldErrorCountMap={fieldErrorCountMap}
                    fieldFirstMessageMap={fieldFirstMessageMap}
                    isBreakpoint={isBreakpoint}
                    onToggleBreakpoint={onToggleBreakpoint}
                    isConsoleLogEnabled={isConsoleLogEnabled}
                    onToggleConsoleLog={onToggleConsoleLog}
                    currentActionKey={currentActionKey}
                    pluginContext={pluginContext}
                  />
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

// ===========================================================================
// SortableActionCard
// ===========================================================================

export function SortableActionCard({
  id,
  action,
  index,
  onDelete,
  isActive,
  onClick,
  onInsertInSubChain,
  onDeleteInSubChain,
  onChange,
  actionErrorCountMap,
  fieldErrorCountMap,
  fieldFirstMessageMap,
  flowId,
  actionPath,
  isBreakpoint,
  onToggleBreakpoint,
  isConsoleLogEnabled,
  onToggleConsoleLog,
  currentActionKey,
  pluginContext,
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
  actionErrorCountMap?: Record<string, number> | undefined;
  fieldErrorCountMap?: Record<string, Record<string, number>> | undefined;
  fieldFirstMessageMap?: Record<string, Record<string, string>> | undefined;
  flowId?: string | undefined;
  actionPath: string;
  isBreakpoint?: ((actionKey: string) => boolean) | undefined;
  onToggleBreakpoint?: ((actionKey: string) => void) | undefined;
  isConsoleLogEnabled?: ((actionKey: string) => boolean) | undefined;
  onToggleConsoleLog?: ((actionKey: string) => void) | undefined;
  currentActionKey?: string | null | undefined;
  pluginContext?: PluginContext | undefined;
}) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id,
  });
  const style: React.CSSProperties = {
    transform: CSS.Transform.toString(transform),
    transition,
    zIndex: isDragging ? 10 : 1,
    position: 'relative',
  };
  return (
    <div ref={setNodeRef} style={style} className={isDragging ? 'af-card--dragging' : ''}>
      <ActionCard
        action={action}
        index={index}
        actionUid={id}
        dragProps={{ ...attributes, ...listeners }}
        isActive={!isDragging && (isActive ?? false)}
        onClick={onClick ?? undefined}
        {...(onDelete ? { onDelete } : {})}
        onInsertInSubChain={onInsertInSubChain}
        onDeleteInSubChain={onDeleteInSubChain}
        onChange={onChange}
        actionErrorCountMap={actionErrorCountMap}
        fieldErrorCountMap={fieldErrorCountMap}
        fieldFirstMessageMap={fieldFirstMessageMap}
        {...(flowId ? { flowId } : {})}
        actionPath={actionPath}
        isBreakpoint={isBreakpoint}
        onToggleBreakpoint={onToggleBreakpoint}
        isConsoleLogEnabled={isConsoleLogEnabled}
        onToggleConsoleLog={onToggleConsoleLog}
        currentActionKey={currentActionKey}
        pluginContext={pluginContext}
      />
    </div>
  );
}

// ===========================================================================
// MethodParamsEditor
// ===========================================================================

function MethodParamsEditor({
  methodName,
  params,
  paramSchema,
  onChange,
  pluginContext,
}: {
  methodName: string;
  params: string[] | undefined;
  paramSchema: Record<string, ContextValueSchema> | undefined;
  onChange: (fields: ContextSchemaField[]) => void;
  pluginContext?: PluginContext | undefined;
}) {
  useCurrentLocale();
  const fields = useMemo(
    () => buildMethodParamFields(methodName, params, paramSchema),
    [methodName, params, paramSchema],
  );
  const [globalTypeParam, setGlobalTypeParam] = useState('');
  const executeCommand = useMemo(
    () =>
      pluginContext?.commands?.execute
        ? async (commandId: string, payload?: unknown) =>
            pluginContext.commands!.execute(commandId, payload)
        : undefined,
    [pluginContext],
  );
  return (
    <div className="af-params af-params--editing">
      <div className="af-params__label">{logicFlowText('method.params')}</div>
      <ContextSchemaFieldListEditor
        fields={fields}
        onChange={onChange}
        emptyLabel={logicFlowText('method.emptyParams')}
        addLabel={logicFlowText('method.addParam')}
        sourceForField={(name) => getMethodParamSource(methodName, name)}
      />
      {fields.length > 0 ? (
        <div className="mt-2 rounded border border-border-ide/60 bg-bg-sidebar/30 p-2">
          <div className="mb-1.5 flex items-center gap-1.5">
            <span className="text-[11px] text-text-secondary">
              {logicFlowText('method.globalTypes')}
            </span>
            <select
              value={globalTypeParam}
              onChange={(event) => setGlobalTypeParam(event.target.value)}
              className="h-[26px] min-w-0 flex-1 rounded border border-border-ide bg-bg-sidebar px-1.5 text-[11px] outline-none focus:border-primary"
            >
              <option value="">{logicFlowText('method.selectParam')}</option>
              {fields.map((field) => (
                <option key={field.name} value={field.name}>
                  {field.name}
                </option>
              ))}
            </select>
          </div>
          {globalTypeParam ? (
            <ContextTypePicker
              executeCommand={executeCommand}
              pluginContext={pluginContext}
              testIdPrefix={`method-param-${globalTypeParam}-type`}
              fieldListClassName="max-h-[160px] min-h-[88px]"
              onSchemaChange={(nextSchema) => {
                if (!nextSchema) {
                  return;
                }
                onChange(
                  fields.map((field) =>
                    field.name === globalTypeParam ? { ...field, schema: nextSchema } : field,
                  ),
                );
              }}
            />
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

function MethodReturnSchemaEditor({
  schema,
  onChange,
  pluginContext,
}: {
  schema: ContextValueSchema | undefined;
  onChange: (schema: ContextValueSchema) => void;
  pluginContext?: PluginContext | undefined;
}) {
  useCurrentLocale();
  const [showTypePicker, setShowTypePicker] = useState(false);
  const executeCommand = useMemo(
    () =>
      pluginContext?.commands?.execute
        ? async (commandId: string, payload?: unknown) =>
            pluginContext.commands!.execute(commandId, payload)
        : undefined,
    [pluginContext],
  );
  return (
    <div className="af-params">
      <div className="af-params__label">
        {logicFlowText('method.return')}
        <button
          type="button"
          onClick={() => setShowTypePicker((value) => !value)}
          className="ml-2 rounded px-1.5 py-0.5 text-[11px] text-primary hover:bg-primary/10"
        >
          {logicFlowText('method.globalTypes')}
        </button>
      </div>
      {showTypePicker ? (
        <div className="mb-2 rounded border border-border-ide/60 bg-bg-sidebar/30 p-2">
          <ContextTypePicker
            executeCommand={executeCommand}
            pluginContext={pluginContext}
            testIdPrefix="method-return-type"
            fieldListClassName="max-h-[160px] min-h-[88px]"
            onSchemaChange={(nextSchema) => {
              if (nextSchema) {
                onChange(nextSchema);
              }
            }}
          />
        </div>
      ) : null}
      <ContextSchemaEditor
        value={schema ?? createContextSchemaForKind('void')}
        onChange={onChange}
        label={logicFlowText('method.returnType')}
        allowVoid
        source={schema?.source}
      />
    </div>
  );
}

// ===========================================================================
// CategoryIcon
// ===========================================================================

function CategoryIcon({ category }: { category: ActionFlowDef['category'] }) {
  switch (category) {
    case 'method':
      return (
        <Terminal
          size={15}
          strokeWidth={1.5}
          className="af-list-item__icon"
          style={{ color: 'var(--color-primary)' }}
        />
      );
    case 'datasource':
      return (
        <Globe
          size={15}
          strokeWidth={1.5}
          className="af-list-item__icon"
          style={{ color: '#22c55e' }}
        />
      );
    case 'lifecycle':
      return (
        <Play
          size={15}
          strokeWidth={1.5}
          className="af-list-item__icon"
          style={{ color: '#ec4899' }}
        />
      );
    case 'watcher':
      return (
        <Eye
          size={15}
          strokeWidth={1.5}
          className="af-list-item__icon"
          style={{ color: '#06b6d4' }}
        />
      );
    default:
      return (
        <Code
          size={15}
          strokeWidth={1.5}
          className="af-list-item__icon"
          style={{ color: 'var(--color-text-muted)' }}
        />
      );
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
  useCurrentLocale();
  return (
    <div onClick={onClick} className={`af-list-item${isActive ? ' af-list-item--active' : ''}`}>
      <CategoryIcon category={category} />
      <div className="af-list-item__text">
        <span className="af-list-item__name">{name}</span>
        <div className="af-list-item__meta">
          <span>{logicFlowText('list.actionCount', { count: actionCount })}</span>
          {extra && <span>{extra}</span>}
        </div>
      </div>
      {onDelete && (
        <button
          onClick={onDelete}
          className="af-list-item__delete"
          title={logicFlowText('list.deleteFlow')}
        >
          <Trash2 size={12} />
        </button>
      )}
      <ChevronRight size={14} strokeWidth={1.5} className="af-list-item__chevron" />
    </div>
  );
}

// ===========================================================================
// LogicOverlay — the full Action flow editor panel
// ===========================================================================

export interface LogicOverlayProps {
  schema: PageSchema;
  onPatchSchema?: ((patch: Partial<PageSchema>) => void) | undefined;
  selectedId: string;
  onClose: () => void;
  diagnostics?: LogicFlowDiagnosticProjection | undefined;
  debugFileId?: string | undefined;
  isBreakpoint?: ((actionKey: string) => boolean) | undefined;
  onToggleBreakpoint?: ((actionKey: string) => void) | undefined;
  isConsoleLogEnabled?: ((actionKey: string) => boolean) | undefined;
  onToggleConsoleLog?: ((actionKey: string) => void) | undefined;
  isMethodConsoleLogEnabled?: ((methodId: string) => boolean) | undefined;
  onToggleMethodConsoleLog?: ((methodId: string) => void) | undefined;
  currentActionKey?: string | null | undefined;
  pluginContext?: PluginContext | undefined;
}

export function LogicOverlay({
  schema,
  onPatchSchema,
  selectedId,
  onClose,
  diagnostics,
  debugFileId,
  isBreakpoint,
  onToggleBreakpoint,
  isConsoleLogEnabled,
  onToggleConsoleLog,
  isMethodConsoleLogEnabled,
  onToggleMethodConsoleLog,
  currentActionKey,
  pluginContext,
}: LogicOverlayProps) {
  const locale = useCurrentLocale();

  const [selectedActionIndex, setSelectedActionIndex] = useState<number | null>(null);
  const [editingMode, setEditingMode] = useState(false);
  const [editingJson, setEditingJson] = useState('');
  const [editError, setEditError] = useState<{
    key: 'json.arrayRequired' | 'json.invalid';
    detail?: string;
  } | null>(null);
  const [activeDragId, setActiveDragId] = useState<string | null>(null);
  const actionIdMapRef = useRef<WeakMap<object, string>>(new WeakMap<object, string>());
  const nextActionIdRef = useRef(1);
  const lastFlowIdRef = useRef<string | undefined>(undefined);

  const flowList = useMemo(() => buildActionFlowList(schema), [schema, locale]);
  const selectedFlow = useMemo(
    () => flowList.find((f) => f.id === selectedId),
    [flowList, selectedId],
  );
  const selectedMethodParamVariables = useMemo(
    () =>
      selectedFlow?.category === 'method'
        ? buildMethodParamVariableOptions(selectedFlow.params, selectedFlow.paramSchema)
        : [],
    [selectedFlow?.category, selectedFlow?.params, selectedFlow?.paramSchema],
  );
  const [sortableItems, setSortableItems] = useState<{ id: string; action: Action }[]>([]);
  const selectedMethodKey = selectedFlow?.category === 'method' ? selectedFlow.name : undefined;
  const selectedMethodErrorCount = selectedMethodKey
    ? (diagnostics?.methodErrorCount?.[selectedMethodKey] ?? 0)
    : 0;
  const selectedActionErrorCountMap = selectedMethodKey
    ? (diagnostics?.actionErrorCount?.[selectedMethodKey] ?? {})
    : {};
  const selectedFieldErrorCountMap = selectedMethodKey
    ? (diagnostics?.fieldErrorCount?.[selectedMethodKey] ?? {})
    : {};
  const selectedFieldFirstMessageMap = selectedMethodKey
    ? (diagnostics?.fieldFirstMessage?.[selectedMethodKey] ?? {})
    : {};

  const getActionUid = useCallback((action: Action): string => {
    const actionObject = action as unknown as object;
    const existing = actionIdMapRef.current.get(actionObject);
    if (existing) {
      return existing;
    }
    const created = `af-action-${nextActionIdRef.current++}`;
    actionIdMapRef.current.set(actionObject, created);
    return created;
  }, []);

  useEffect(() => {
    setSelectedActionIndex(null);
  }, [selectedFlow?.id]);

  useEffect(() => {
    if (selectedActionIndex !== null) {
      return;
    }
    if (!selectedMethodKey) {
      return;
    }
    const firstActionPath = diagnostics?.firstActionPathByMethod?.[selectedMethodKey];
    if (!firstActionPath) {
      return;
    }
    const rootIndex = Number(firstActionPath.split('.')[0]);
    if (!Number.isInteger(rootIndex) || rootIndex < 0) {
      return;
    }
    setSelectedActionIndex(rootIndex);
  }, [diagnostics?.firstActionPathByMethod, selectedActionIndex, selectedMethodKey]);

  useEffect(() => {
    if (selectedFlow) {
      setEditingJson(JSON.stringify(selectedFlow.body, null, 2));
      setEditError(null);
      setSortableItems((prev) => {
        const flowChanged = lastFlowIdRef.current !== selectedFlow.id;
        lastFlowIdRef.current = selectedFlow.id;
        if (flowChanged) {
          return selectedFlow.body.map((action) => ({ id: getActionUid(action), action }));
        }

        const usedPrev = new Set<number>();
        const allowIndexFallback = prev.length === selectedFlow.body.length;
        const next = selectedFlow.body.map((action, index) => {
          const byRefIndex = prev.findIndex(
            (item, prevIndex) => !usedPrev.has(prevIndex) && item.action === action,
          );
          if (byRefIndex >= 0) {
            usedPrev.add(byRefIndex);
            return { id: prev[byRefIndex]!.id, action };
          }

          if (allowIndexFallback) {
            const prevAtIndex = prev[index];
            if (prevAtIndex && !usedPrev.has(index)) {
              usedPrev.add(index);
              return { id: prevAtIndex.id, action };
            }
          }

          return { id: getActionUid(action), action };
        });

        if (
          next.length === prev.length &&
          next.every((item, idx) => {
            const prevItem = prev[idx];
            return Boolean(prevItem && prevItem.id === item.id && prevItem.action === item.action);
          })
        ) {
          return prev;
        }
        return next;
      });
      return;
    }
    lastFlowIdRef.current = undefined;
    setSortableItems([]);
  }, [getActionUid, selectedFlow?.id, selectedFlow?.body]);

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 8 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );

  // Custom collision detection: prioritize sub-chain lane droppables
  // over sortable item slots when the pointer is within a lane.
  const multiContainerCollision: CollisionDetection = useCallback((args) => {
    // Check if pointer is within any droppable zone
    const pointerCollisions = pointerWithin(args);
    const laneHits = pointerCollisions.filter((c) => String(c.id).startsWith('lane:'));
    if (laneHits.length > 0) return laneHits;
    // Fall back to closest-center for normal sortable reordering
    return closestCenter(args);
  }, []);

  const patchFlowBody = (newBody: ActionChain) => {
    if (!onPatchSchema || !schema || !selectedFlow || selectedFlow.category !== 'method') return;
    onPatchSchema({
      ...schema,
      methods: {
        ...(schema.methods ?? {}),
        [selectedFlow.name]: { ...schema.methods?.[selectedFlow.name], body: newBody as any },
      },
    });
  };

  const patchFlowParamFields = (fields: ContextSchemaField[]) => {
    if (!onPatchSchema || !schema || !selectedFlow || selectedFlow.category !== 'method') return;
    const currentMethod = schema.methods?.[selectedFlow.name];
    const newParams = fields.map((field) => field.name);
    const nextParamSchema = Object.fromEntries(
      fields.map((field) => [
        field.name,
        {
          ...field.schema,
          source: getMethodParamSource(selectedFlow.name, field.name),
        },
      ]),
    );
    const nextReturnSchema = currentMethod?.returnSchema ?? selectedFlow.returnSchema;
    onPatchSchema({
      ...schema,
      methods: {
        ...(schema.methods ?? {}),
        [selectedFlow.name]: {
          ...currentMethod,
          body: selectedFlow.body as any,
          params: newParams,
          paramSchema: nextParamSchema,
          ...(nextReturnSchema ? { returnSchema: nextReturnSchema } : {}),
        },
      },
    });
  };

  const patchFlowReturnSchema = (returnSchema: ContextValueSchema) => {
    if (!onPatchSchema || !schema || !selectedFlow || selectedFlow.category !== 'method') return;
    const currentMethod = schema.methods?.[selectedFlow.name];
    const nextParamSchema = currentMethod?.paramSchema ?? selectedFlow.paramSchema;
    onPatchSchema({
      ...schema,
      methods: {
        ...(schema.methods ?? {}),
        [selectedFlow.name]: {
          ...currentMethod,
          body: selectedFlow.body as any,
          ...(Array.isArray(selectedFlow.params) ? { params: selectedFlow.params } : {}),
          ...(nextParamSchema ? { paramSchema: nextParamSchema } : {}),
          returnSchema: {
            ...returnSchema,
            source: { type: 'method', id: selectedFlow.name, label: selectedFlow.name },
          },
        },
      },
    });
  };

  const handleDragStart = (event: DragStartEvent) => {
    setActiveDragId(String(event.active.id));
    setSelectedActionIndex(null);
  };

  const handleDragEnd = (event: DragEndEvent) => {
    setActiveDragId(null);
    const { active, over } = event;
    if (!over || !selectedFlow || !schema || !onPatchSchema) return;

    const overId = String(over.id);

    // ---- Cross-container drop: root → sub-chain lane ----
    if (overId.startsWith('lane:')) {
      const parts = overId.split(':'); // "lane:{actionUid}:{subChainName}"
      const targetActionUid = parts[1];
      const targetSubChain = parts.slice(2).join(':'); // handles colons in name
      const draggedIdx = sortableItems.findIndex((s) => s.id === active.id);
      const targetIdx = sortableItems.findIndex((s) => s.id === targetActionUid);
      if (draggedIdx < 0) return;
      if (targetIdx < 0) return;

      const draggedAction = selectedFlow.body[draggedIdx];
      const newBody = [...selectedFlow.body];
      // Remove from root
      newBody.splice(draggedIdx, 1);
      // Compute parent index from sortable order (stable even when action objects are cloned)
      const parentIdx = draggedIdx < targetIdx ? targetIdx - 1 : targetIdx;
      if (parentIdx < 0 || parentIdx >= newBody.length) return;
      // Insert into sub-chain
      const parentCopy = { ...newBody[parentIdx] } as any;
      const chain = Array.isArray(parentCopy[targetSubChain])
        ? [...parentCopy[targetSubChain]]
        : [];
      chain.push({ ...draggedAction });
      parentCopy[targetSubChain] = chain;
      newBody[parentIdx] = parentCopy;
      patchFlowBody(newBody);
      return;
    }

    // ---- Normal reorder within root ----
    if (active.id === over.id) return;
    const oldIndex = sortableItems.findIndex((s) => s.id === active.id);
    const newIndex = sortableItems.findIndex((s) => s.id === over.id);
    if (oldIndex < 0 || newIndex < 0) return;
    patchFlowBody(arrayMove(selectedFlow.body, oldIndex, newIndex));
  };

  const handleSaveActionChain = () => {
    if (!selectedFlow || !onPatchSchema || !schema) return;
    try {
      const parsed = JSON.parse(editingJson);
      if (!Array.isArray(parsed)) {
        setEditError({ key: 'json.arrayRequired' });
        return;
      }
      patchFlowBody(parsed);
      setEditingMode(false);
      setEditError(null);
    } catch (e: unknown) {
      setEditError({ key: 'json.invalid', detail: e instanceof Error ? e.message : String(e) });
    }
  };

  const insertActionAt = (index: number, type: string) => {
    if (!selectedFlow || !schema) return;
    const template = ACTION_CONTRACTS[type]?.defaultTemplate ?? { type };
    const newBody = [...selectedFlow.body];
    newBody.splice(index, 0, { ...template } as unknown as Action);
    patchFlowBody(newBody);
  };

  if (!selectedFlow) return null;

  const canEdit = !!onPatchSchema && selectedFlow.category === 'method';
  const debugFlowId =
    selectedFlow.category === 'method' && debugFileId ? selectedFlow.id : undefined;
  const methodConsoleLogActive =
    selectedFlow.category === 'method'
      ? Boolean(isMethodConsoleLogEnabled?.(selectedFlow.id))
      : false;
  const activeDragAction = activeDragId
    ? sortableItems.find((s) => s.id === activeDragId)?.action
    : undefined;

  return (
    <ExpressionSchemaProvider schema={schema} extraVariables={selectedMethodParamVariables}>
      <div className="action-flow">
        <div className="action-flow__header">
          <div className="action-flow__header-left">
            <CategoryIcon category={selectedFlow.category} />
            <h3
              className={`action-flow__header-title${selectedMethodErrorCount > 0 ? ' action-flow__header-title--error' : ''}`}
            >
              {selectedFlow.name}
            </h3>
            {selectedMethodErrorCount > 0 ? (
              <span className="action-flow__header-error-badge">
                {selectedMethodErrorCount > 99 ? '99+' : selectedMethodErrorCount}
              </span>
            ) : null}
          </div>
          <div className="action-flow__header-right">
            {selectedFlow.category === 'method' && onToggleMethodConsoleLog && (
              <button
                type="button"
                onClick={() => onToggleMethodConsoleLog(selectedFlow.id)}
                className={`action-flow__header-btn${methodConsoleLogActive ? ' action-flow__header-btn--active' : ''}`}
                title={
                  methodConsoleLogActive
                    ? logicFlowText('debug.disableMethodLog')
                    : logicFlowText('debug.enableMethodLog')
                }
                aria-pressed={methodConsoleLogActive}
              >
                <Terminal size={12} />
                {logicFlowText('debug.methodLog')}
              </button>
            )}
            {canEdit && (
              <button
                onClick={() => {
                  setEditingMode(!editingMode);
                  setEditingJson(JSON.stringify(selectedFlow.body, null, 2));
                  setEditError(null);
                }}
                className={`action-flow__header-btn${editingMode ? ' action-flow__header-btn--active' : ''}`}
              >
                <Edit3 size={12} />
                {editingMode ? logicFlowText('json.exitEdit') : 'JSON'}
              </button>
            )}
            <button
              onClick={onClose}
              className="action-flow__close-btn"
              title={logicFlowText('close')}
            >
              <X size={14} />
            </button>
          </div>
        </div>

        <div className="action-flow__body">
          {canEdit && !editingMode && (
            <MethodParamsEditor
              methodName={selectedFlow.name}
              params={selectedFlow.params}
              paramSchema={selectedFlow.paramSchema}
              onChange={patchFlowParamFields}
              pluginContext={pluginContext}
            />
          )}
          {canEdit && !editingMode && (
            <MethodReturnSchemaEditor
              schema={selectedFlow.returnSchema}
              onChange={patchFlowReturnSchema}
              pluginContext={pluginContext}
            />
          )}

          {editingMode ? (
            <div className="action-flow__json-editor">
              <textarea
                value={editingJson}
                onChange={(e) => setEditingJson(e.target.value)}
                className="action-flow__json-textarea"
              />
              {editError && (
                <div className="action-flow__json-error">
                  {logicFlowText(editError.key, { detail: editError.detail ?? '' })}
                </div>
              )}
              <div className="action-flow__json-actions">
                <button onClick={handleSaveActionChain} className="action-flow__save-btn">
                  <Check size={14} /> {logicFlowText('json.save')}
                </button>
              </div>
            </div>
          ) : selectedFlow.body.length === 0 ? (
            <div className="action-flow__empty">
              <div className="action-flow__empty-icon">
                <Zap size={20} />
              </div>
              <span>{logicFlowText('empty.actions')}</span>
              {canEdit ? (
                <>
                  <p className="action-flow__empty-hint">{logicFlowText('empty.insertHint')}</p>
                  <ConnectorInsertPoint prominent onInsert={(type) => insertActionAt(0, type)} />
                </>
              ) : null}
            </div>
          ) : (
            <div className="action-flow__canvas">
              <DndContext
                sensors={sensors}
                collisionDetection={multiContainerCollision}
                onDragStart={handleDragStart}
                onDragEnd={handleDragEnd}
              >
                <SortableContext
                  items={sortableItems.map((s) => s.id)}
                  strategy={verticalListSortingStrategy}
                >
                  {canEdit && <ConnectorInsertPoint onInsert={(type) => insertActionAt(0, type)} />}
                  {sortableItems.map((item, index) => (
                    <React.Fragment key={item.id}>
                      <div style={{ width: '100%' }}>
                        <SortableActionCard
                          id={item.id}
                          action={item.action}
                          index={index}
                          isActive={selectedActionIndex === index}
                          onClick={() =>
                            setSelectedActionIndex(selectedActionIndex === index ? null : index)
                          }
                          onDelete={
                            canEdit
                              ? () => {
                                  const b = [...selectedFlow.body];
                                  b.splice(index, 1);
                                  patchFlowBody(b);
                                  setSelectedActionIndex(null);
                                }
                              : undefined
                          }
                          onInsertInSubChain={(sub, subIdx, type) => {
                            if (!canEdit) return;
                            const tmpl = ACTION_CONTRACTS[type]?.defaultTemplate ?? { type };
                            const b = [...selectedFlow.body];
                            const copy = { ...b[index] } as any;
                            const c = Array.isArray(copy[sub]) ? [...copy[sub]] : [];
                            c.splice(subIdx, 0, { ...tmpl });
                            copy[sub] = c;
                            b[index] = copy;
                            patchFlowBody(b);
                          }}
                          onDeleteInSubChain={(sub, subIdx) => {
                            if (!canEdit) return;
                            const b = [...selectedFlow.body];
                            const copy = { ...b[index] } as any;
                            const c = Array.isArray(copy[sub]) ? [...copy[sub]] : [];
                            c.splice(subIdx, 1);
                            copy[sub] = c;
                            b[index] = copy;
                            patchFlowBody(b);
                          }}
                          onChange={(newAction) => {
                            if (!canEdit) return;
                            const b = [...selectedFlow.body];
                            b[index] = newAction;
                            patchFlowBody(b);
                          }}
                          actionErrorCountMap={selectedActionErrorCountMap}
                          fieldErrorCountMap={selectedFieldErrorCountMap}
                          fieldFirstMessageMap={selectedFieldFirstMessageMap}
                          {...(debugFlowId ? { flowId: debugFlowId } : {})}
                          actionPath={String(index)}
                          isBreakpoint={isBreakpoint}
                          onToggleBreakpoint={onToggleBreakpoint}
                          isConsoleLogEnabled={isConsoleLogEnabled}
                          onToggleConsoleLog={onToggleConsoleLog}
                          currentActionKey={currentActionKey}
                          pluginContext={pluginContext}
                        />
                      </div>
                      {canEdit && (
                        <ConnectorInsertPoint
                          onInsert={(type) => insertActionAt(index + 1, type)}
                        />
                      )}
                    </React.Fragment>
                  ))}
                </SortableContext>
                <DragOverlay dropAnimation={null}>
                  {activeDragAction ? (
                    <ActionCard action={activeDragAction} index={0} isOverlay />
                  ) : null}
                </DragOverlay>
              </DndContext>
            </div>
          )}
        </div>
      </div>
    </ExpressionSchemaProvider>
  );
}
