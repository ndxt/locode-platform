import { isRuntimeNavigationCancelled } from '../runtime/navigation-cancelled';
import {
  createElement,
  Fragment,
  isValidElement,
  Suspense,
  type ReactElement,
  type ReactNode,
  Component,
  useContext,
  useEffect,
  useRef,
} from 'react';
import {
  isAssistantPageCallbackProp,
  isAssistantPageManualEvent,
  type ActionChain,
  type ExpressionContext,
} from '@shenbi/schema';
import type {
  CompiledNode,
  CompiledColumn,
  ShenbiContextValue,
  CompiledExpression,
} from '../types/contracts';
import { setByPathMutable } from '../utils';
export { ShenbiContext, useShenbi } from './shenbi-context';
import { ShenbiContext, useShenbi } from './shenbi-context';
import { Model as BuiltinModel } from './builtins/model';
import './descriptions.css';

/**
 * Ant Design 内部使用 `{...node.props}` 从 JSX children 提取 item 数据的容器组件。
 * 这些组件的 children 被 NodeRenderer 包装后会导致 props 丢失。
 * 修复方式：将 compiledChildren 转换为 items prop 格式。
 */
const ITEMS_BASED_COMPONENTS = new Set(['Descriptions', 'Timeline', 'Tabs']);

/**
 * 覆盖层组件：注入 getContainer，将 Modal/Drawer 通过 Portal 挂到 ShenbiPage 根节点
 *（与 ConfigProvider / Dropdown 的 getPopupContainer 一致），而非 document.body 或内联 false。
 */
const OVERLAY_COMPONENTS = new Set(['Modal', 'Drawer']);
const POPUP_COMPONENTS = new Set([
  'Select',
  'TreeSelect',
  'Cascader',
  'DatePicker',
  'TimePicker',
  'Mentions',
]);
const REACT_NODE_PROP_NAMES = new Set([
  'avatar',
  'backArrow',
  'backIcon',
  'closeIcon',
  'content',
  'cover',
  'description',
  'empty',
  'extra',
  'footer',
  'header',
  'icon',
  'label',
  'left',
  'loadingIcon',
  'prefix',
  'right',
  'suffix',
  'title',
]);
const ACTION_CHAIN_FUNCTION_PROP_NAMES = new Set(['loadMore']);
const CALENDAR_SCHEMA_RENDER_PROP_NAMES = ['cellRender', 'fullCellRender', 'headerRender'] as const;

function isActionChainValue(value: unknown): value is ActionChain {
  return (
    Array.isArray(value) &&
    value.length > 0 &&
    value.every(
      (item) =>
        Boolean(item) &&
        typeof item === 'object' &&
        !Array.isArray(item) &&
        typeof (item as Record<string, unknown>).type === 'string',
    )
  );
}

function normalizePropActionChains(
  value: unknown,
  makeHandler: (chain: ActionChain) => (...args: any[]) => Promise<void>,
): unknown {
  if (!value || typeof value !== 'object' || Array.isArray(value) || isValidElement(value)) {
    return value;
  }

  const record = value as Record<string, unknown>;
  let result = record;
  for (const [key, child] of Object.entries(record)) {
    const next =
      (/^on[A-Z]/.test(key) || ACTION_CHAIN_FUNCTION_PROP_NAMES.has(key)) &&
      isActionChainValue(child)
        ? makeHandler(child)
        : normalizePropActionChains(child, makeHandler);
    if (next === child) continue;
    if (result === record) result = { ...record };
    result[key] = next;
  }
  return result;
}

// Dynamic props and schema-valued ReactNodes can introduce callbacks after the
// published declaration was checked. Only authored values pass through here:
// React/Ant form bindings and the renderer's own handlers are added afterwards.
function assistantRenderValue(value: any, component?: string): any {
  if (typeof value === 'function' || isValidElement(value)) return undefined;
  if (value === null || typeof value !== 'object') return value;
  const array = Array.isArray(value);
  const proto = Object.getPrototypeOf(value);
  if (!array && proto !== Object.prototype && proto !== null) return value;
  let result = value;
  for (const [key, child] of Object.entries(value)) {
    const isCallback = isAssistantPageCallbackProp(key);
    // Preserve the complete manual action chain, including its own onSuccess/onError.
    if (
      isCallback &&
      component &&
      isAssistantPageManualEvent(component, key) &&
      isActionChainValue(child)
    )
      continue;
    const next =
      isCallback && (component || isActionChainValue(child))
        ? undefined
        : assistantRenderValue(
            child,
            key === 'props' && typeof value.component === 'string' ? value.component : undefined,
          );
    if (next === child) continue;
    if (result === value) result = array ? [...value] : { ...value };
    result[key] = next;
  }
  return result;
}

function resolveAuthoredProps(
  staticProps: Record<string, any>,
  dynamicProps: Record<string, CompiledExpression> | undefined,
  ctx: ExpressionContext,
  component: string,
  assistant: boolean,
): Record<string, any> {
  const props = { ...staticProps };
  for (const [key, expr] of Object.entries(dynamicProps ?? {})) {
    // A manual event must be a declared chain, never an evaluated callback.
    if (!assistant || !isAssistantPageCallbackProp(key)) props[key] = evalExpr(expr, ctx);
  }
  return assistant ? assistantRenderValue(props, component) : props;
}

export function useGetPopupContainer(): (() => HTMLElement) | undefined {
  const ctx = useContext(ShenbiContext);
  return ctx?.getPopupContainer;
}

function isPlainRecord(value: unknown): value is Record<string, any> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function toPositiveNumber(value: unknown): number | undefined {
  if (typeof value === 'number' && Number.isFinite(value) && value > 0) {
    return value;
  }
  if (typeof value === 'string' && value.trim() !== '') {
    const parsed = Number(value);
    return Number.isFinite(parsed) && parsed > 0 ? parsed : undefined;
  }
  return undefined;
}

function resolveDesignTablePagination(pagination: unknown): unknown {
  if (pagination === undefined || pagination === null || pagination === false) {
    return false;
  }
  const fallbackPageSize = 10;
  if (pagination === true) {
    return { current: 1, pageSize: fallbackPageSize, total: fallbackPageSize + 1 };
  }
  if (!isPlainRecord(pagination)) {
    return pagination;
  }

  const pageSize = toPositiveNumber(pagination.pageSize) ?? fallbackPageSize;
  const current = toPositiveNumber(pagination.current) ?? 1;
  const total = toPositiveNumber(pagination.total);
  return {
    ...pagination,
    current,
    pageSize,
    total: total && total > pageSize ? total : pageSize + 1,
  };
}

function formatFormItemNamePath(value: unknown): string | undefined {
  if (typeof value === 'string' || typeof value === 'number') {
    const text = String(value).trim();
    return text || undefined;
  }
  if (Array.isArray(value)) {
    const segments = value
      .filter((segment) => typeof segment === 'string' || typeof segment === 'number')
      .map((segment) => String(segment).trim())
      .filter(Boolean);
    return segments.length > 0 ? segments.join('.') : undefined;
  }
  return undefined;
}

function parseNamePath(value: unknown): Array<string | number> {
  if (typeof value === 'number') {
    return [value];
  }
  if (Array.isArray(value)) {
    return value
      .filter((segment) => typeof segment === 'string' || typeof segment === 'number')
      .map((segment) => (typeof segment === 'number' ? segment : segment.trim()))
      .filter((segment) => segment !== '');
  }
  if (typeof value !== 'string') {
    return [];
  }

  return value
    .replace(/\[(\d+|[^\]]+)\]/g, '.$1')
    .split('.')
    .map((segment) => segment.trim())
    .filter(Boolean)
    .map((segment) => (/^\d+$/.test(segment) ? Number(segment) : segment));
}

function getValueByNamePath(source: unknown, path: unknown): unknown {
  const segments = parseNamePath(path);
  if (segments.length === 0) {
    return undefined;
  }

  let current = source as any;
  for (const segment of segments) {
    if (current == null) {
      return undefined;
    }
    current = current[segment as any];
  }
  return current;
}

function toDescriptionsItemContent(value: unknown): ReactNode {
  if (value == null || typeof value === 'string' || typeof value === 'number') {
    return value as ReactNode;
  }
  if (typeof value === 'boolean') {
    return String(value);
  }
  if (isValidElement(value)) {
    return value;
  }
  try {
    return JSON.stringify(value);
  } catch {
    return String(value);
  }
}

function toStyleRecord(value: unknown): Record<string, any> {
  return isPlainRecord(value) ? value : {};
}

const FULL_HEIGHT_TABLE_CLASS = 'shenbi-runtime-table-fill';

function appendClassName(value: unknown, className: string): string {
  const current = typeof value === 'string' ? value.trim() : '';
  if (!current) return className;
  if (current.split(/\s+/).includes(className)) return current;
  return `${current} ${className}`;
}

function isPercentageHeight(value: unknown): boolean {
  if (typeof value !== 'string') {
    return false;
  }
  const normalized = value.trim().toLowerCase();
  return (
    normalized.includes('%') ||
    normalized.includes('vh') ||
    normalized.includes('dvh') ||
    normalized.includes('svh') ||
    normalized.includes('lvh')
  );
}

function shouldUseFullHeightTable(props: Record<string, any>): boolean {
  if (!isPlainRecord(props.scroll) || props.scroll.y === undefined) {
    return false;
  }
  const style = toStyleRecord(props.style);
  return (
    style.height === '100%' ||
    style.flex !== undefined ||
    style.flexGrow !== undefined ||
    isPercentageHeight(props.scroll.y)
  );
}

function hasFormItemName(name: unknown): boolean {
  if (typeof name === 'string') return name.trim().length > 0;
  if (Array.isArray(name)) return name.length > 0;
  return name !== undefined && name !== null;
}

function normalizeAntdCompatProps(componentType: string, props: Record<string, any>): void {
  if (componentType === 'Card' && 'bordered' in props) {
    if (props.variant === undefined) {
      props.variant = props.bordered === false ? 'borderless' : 'outlined';
    }
    delete props.bordered;
  }
  if (componentType === 'Descriptions') {
    delete props.dataSource;
    props.className = appendClassName(props.className, 'shenbi-runtime-descriptions');
  }
  if ((componentType === 'Space' || componentType === 'Space.Compact') && 'direction' in props) {
    if (props.orientation === undefined) {
      props.orientation = props.direction;
    }
    delete props.direction;
  }
  if (
    componentType === 'Form.Item' &&
    props.required === true &&
    hasFormItemName(props.name) &&
    (props.rules === undefined ||
      (Array.isArray(props.rules) &&
        !props.rules.some(
          (rule) =>
            typeof rule === 'function' ||
            (rule !== null && typeof rule === 'object' && 'required' in rule),
        )))
  ) {
    props.rules = [{ required: true }, ...(props.rules ?? [])];
  }
  if (componentType === 'Table' && shouldUseFullHeightTable(props)) {
    const style = toStyleRecord(props.style);
    props.className = appendClassName(props.className, FULL_HEIGHT_TABLE_CLASS);
    props.style = {
      ...style,
      flex: '1 1 0%',
      height: style.height ?? '100%',
      minHeight: style.minHeight ?? 0,
      display: style.display ?? 'flex',
      flexDirection: style.flexDirection ?? 'column',
      overflow: style.overflow ?? 'hidden',
    };
  }
}

function withPositionRelativeStyle(value: unknown): Record<string, any> {
  return {
    ...toStyleRecord(value),
    position: 'relative',
  };
}

function nextInitialValuesForForm(previous: unknown, next: unknown): Record<string, any> | unknown {
  if (!isPlainRecord(next)) {
    return next;
  }
  if (!isPlainRecord(previous)) {
    return next;
  }

  const merged = { ...next };
  for (const key of Object.keys(previous)) {
    if (!(key in next)) {
      merged[key] = undefined;
    }
  }
  return merged;
}

function wrapDescriptionsDesignSlot(
  children: ReactNode,
  options: {
    overlayId: string;
    selectNodeId: string;
    componentType: string;
    bindingName?: string | undefined;
  },
): ReactNode {
  const markerProps = {
    'data-shenbi-node-id': options.overlayId,
    'data-shenbi-select-node-id': options.selectNodeId,
    'data-shenbi-component-type': options.componentType,
    'data-shenbi-overlay-group': options.overlayId,
    'data-shenbi-overlay-cell': 'descriptions-cell',
    ...(options.bindingName ? { 'data-shenbi-binding-name': options.bindingName } : {}),
  };

  return (
    <>
      <span
        {...markerProps}
        style={{
          position: 'absolute',
          inset: 0,
          zIndex: 0,
          display: 'block',
          cursor: 'pointer',
        }}
      />
      <span
        {...markerProps}
        style={{
          position: 'relative',
          zIndex: 1,
          display: 'block',
          width: '100%',
          minHeight: '1.2em',
        }}
      >
        {children}
      </span>
    </>
  );
}

// ===== ErrorBoundary =====

interface ErrorBoundaryProps {
  fallback: CompiledNode;
  extraContext?: Record<string, any> | undefined;
  children?: ReactNode;
}

interface ErrorBoundaryState {
  error: Error | null;
}

export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  state: ErrorBoundaryState = { error: null };

  static getDerivedStateFromError(error: Error) {
    return { error };
  }

  render() {
    if (this.state.error) {
      return createElement(NodeRenderer, {
        node: this.props.fallback,
        extraContext: this.props.extraContext,
      });
    }
    return this.props.children;
  }
}

// ===== Page-level ErrorBoundary =====

interface PageErrorBoundaryState {
  error: Error | null;
}

/**
 * Top-level error boundary for the entire page.
 * Catches any uncaught rendering errors and shows a user-friendly message
 * instead of crashing to a black screen.
 */
export class PageErrorBoundary extends Component<{ children?: ReactNode }, PageErrorBoundaryState> {
  state: PageErrorBoundaryState = { error: null };

  static getDerivedStateFromError(error: Error) {
    return { error };
  }

  render() {
    if (this.state.error) {
      return createElement(
        'div',
        {
          style: {
            padding: 24,
            margin: 16,
            background: 'var(--color-danger-bg, #fff2f0)',
            border: '1px solid var(--color-danger, #ffccc7)',
            borderRadius: 8,
            color: 'var(--color-danger, #cf1322)',
            fontFamily: 'monospace',
            fontSize: 13,
          },
        },
        createElement(
          'div',
          { style: { fontWeight: 600, marginBottom: 8, fontSize: 15 } },
          '⚠ 页面渲染出错',
        ),
        createElement(
          'div',
          { style: { color: 'var(--color-text-secondary, #595959)', marginBottom: 8 } },
          '页面组件在渲染时发生异常，请检查 schema 结构或联系开发者。',
        ),
        createElement(
          'pre',
          {
            style: {
              margin: 0,
              whiteSpace: 'pre-wrap',
              wordBreak: 'break-all',
              color: 'var(--color-danger, #cf1322)',
            },
          },
          String(this.state.error),
        ),
      );
    }
    return this.props.children;
  }
}

interface FormRuntimeBinderProps {
  Comp: any;
  resolvedProps: Record<string, any>;
  children: ReactNode;
  nodeId?: string;
  runtime: ShenbiContextValue['runtime'];
}

function FormRuntimeBinder({
  Comp,
  resolvedProps,
  children,
  nodeId,
  runtime,
}: FormRuntimeBinderProps): ReactElement {
  const useFormFn = (Comp as { useForm?: () => any[] }).useForm;
  const providedForm = resolvedProps.form;
  const generatedForm = useFormFn ? useFormFn()[0] : undefined;
  const form = providedForm ?? generatedForm;
  const prevInitialValuesRef = useRef<any>(undefined);
  const initialValues = resolvedProps.initialValues;

  useEffect(() => {
    if (!nodeId || !form) {
      return;
    }
    runtime.registerRef(nodeId, form);
    return () => {
      runtime.registerRef(nodeId, null);
    };
  }, [form, nodeId, runtime]);

  useEffect(() => {
    if (!form?.setFieldsValue) {
      return;
    }
    if (initialValues == null) {
      prevInitialValuesRef.current = initialValues;
      return;
    }
    if (Object.is(prevInitialValuesRef.current, initialValues)) {
      return;
    }
    form.setFieldsValue(nextInitialValuesForForm(prevInitialValuesRef.current, initialValues));
    prevInitialValuesRef.current = initialValues;
  }, [form, initialValues]);

  if (runtime.onAssistantFormEdit && nodeId) {
    return createElement(
      Comp,
      {
        ...resolvedProps,
        form,
        onValuesChange: (...args: unknown[]) => {
          runtime.onAssistantFormEdit?.(nodeId);
          resolvedProps.onValuesChange?.(...args);
        },
      },
      children,
    );
  }
  return createElement(Comp, { ...resolvedProps, form }, children);
}

// ===== NodeRenderer =====

export interface NodeRendererProps {
  node: CompiledNode;
  extraContext?: Record<string, any> | undefined;
  [key: string]: any;
}

function evalExpr(compiled: CompiledExpression | undefined, ctx: ExpressionContext): any {
  if (!compiled) return undefined;
  return compiled.fn(ctx);
}

/** 递归渲染子节点的快捷方法 */
function renderChild(child: CompiledNode, key: string | number, extra?: Record<string, any>) {
  return createElement(NodeRenderer, { key, node: child, extraContext: extra });
}

function hasNodePermission(node: CompiledNode, ctx: ExpressionContext): boolean {
  const permissions = ctx.state.__permissions as string[] | undefined;
  return !node.permission || !permissions || permissions.includes(node.permission);
}

function renderLoopInstances(
  node: CompiledNode,
  runtime: ShenbiContextValue['runtime'],
  extraContext: Record<string, any> | undefined,
  isDesign: boolean,
  renderBody: (body: CompiledNode, key: string | number, scope: Record<string, any>) => ReactNode,
): ReactNode[] | null {
  const loop = node.loop!;
  if (isDesign) {
    return [
      renderBody(loop.body, 'design-loop-0', {
        ...extraContext,
        [loop.itemKey]: { __designPlaceholder: true },
        [loop.indexKey]: 0,
      }),
    ];
  }
  const data = evalExpr(loop.dataFn, runtime.getContext(extraContext));
  if (!Array.isArray(data)) return null;
  return data.map((item, index) => {
    const scope = { ...extraContext, [loop.itemKey]: item, [loop.indexKey]: index };
    const ctx = runtime.getContext(scope);
    if (node.ifFn && !evalExpr(node.ifFn, ctx)) return null;
    return renderBody(loop.body, evalExpr(loop.keyFn, ctx) ?? index, scope);
  });
}

function renderDropdownItem(
  item: CompiledNode,
  fallbackKey: string | number,
  extraContext: Record<string, any> | undefined,
  shenbi: ShenbiContextValue,
): ReactNode {
  const { runtime, mode, resolver } = shenbi;
  const isDesign = mode === 'design';
  const ctx = runtime.getContext(extraContext);
  if (!hasNodePermission(item, ctx)) return null;
  if (item.loop) {
    return renderLoopInstances(item, runtime, extraContext, isDesign, (body, key, scope) =>
      renderDropdownItem(body, key, scope, shenbi),
    );
  }
  if (
    !isDesign &&
    ((item.ifFn && !evalExpr(item.ifFn, ctx)) || (item.showFn && !evalExpr(item.showFn, ctx)))
  ) {
    return null;
  }
  const readProp = (name: string) =>
    item.dynamicProps[name] ? evalExpr(item.dynamicProps[name], ctx) : item.staticProps[name];
  // The native Dropdown reads these from its direct child before rendering the Item header.
  const content = item.childrenFn
    ? evalExpr(item.childrenFn, ctx)
    : (item.compiledChildren?.map((child, index) =>
        renderChild(child, child.id ?? index, extraContext),
      ) ?? readProp('children'));
  const panel = convertSchemaLikeToReactNode(
    item.childrenFn && !isDesign && runtime.assistantPage ? assistantRenderValue(content) : content,
    resolver,
    item.id,
  );
  return createElement(NodeRenderer, {
    key: readProp('key') ?? fallbackKey,
    node: item,
    extraContext,
    forceRender: readProp('forceRender'),
    destroyOnClose: readProp('destroyOnClose'),
    children: item.errorBoundary
      ? createElement(ErrorBoundary, { fallback: item.errorBoundary.fallback, extraContext }, panel)
      : panel,
  });
}

function stringifyObjectChild(value: unknown): string {
  try {
    const text = JSON.stringify(value);
    return text === undefined ? String(value) : text;
  } catch {
    return String(value);
  }
}

function convertSchemaLikeToReactNode(
  value: unknown,
  resolver: ShenbiContextValue['resolver'],
  fallbackKey?: string | number,
): ReactNode {
  if (
    value == null ||
    typeof value === 'string' ||
    typeof value === 'number' ||
    typeof value === 'boolean'
  ) {
    return value as ReactNode;
  }

  if (Array.isArray(value)) {
    return value.map((entry, index) =>
      convertSchemaLikeToReactNode(entry, resolver, `${fallbackKey ?? 'schema'}-${index}`),
    );
  }

  if (isValidElement(value)) {
    return value;
  }

  if (
    typeof value === 'object' &&
    typeof (value as { component?: unknown }).component === 'string'
  ) {
    const schemaNode = value as {
      component: string;
      id?: string;
      props?: Record<string, unknown>;
      children?: unknown;
    };
    const resolvedComponent =
      schemaNode.component === 'Model' ? BuiltinModel : resolver.resolve(schemaNode.component);
    const Comp = resolvedComponent ?? Fragment;
    const children = convertSchemaLikeToReactNode(
      schemaNode.children,
      resolver,
      schemaNode.id ?? fallbackKey,
    );
    const props =
      schemaNode.props && typeof schemaNode.props === 'object' && !Array.isArray(schemaNode.props)
        ? { ...schemaNode.props }
        : {};
    const elementProps =
      Comp === Fragment
        ? {
            ...((schemaNode.id ?? fallbackKey) ? { key: schemaNode.id ?? fallbackKey } : {}),
          }
        : {
            ...(schemaNode.id
              ? {
                  'data-shenbi-node-id': schemaNode.id,
                  'data-shenbi-component-type': schemaNode.component,
                }
              : {}),
            ...((schemaNode.id ?? fallbackKey) ? { key: schemaNode.id ?? fallbackKey } : {}),
            ...props,
          };

    if (Array.isArray(children)) {
      return createElement(Comp, elementProps, ...children);
    }
    if (children === undefined) {
      return createElement(Comp, elementProps);
    }
    return createElement(Comp, elementProps, children);
  }

  if (typeof value === 'object') {
    return stringifyObjectChild(value);
  }

  return String(value);
}

function containsSchemaLikeNode(value: unknown): boolean {
  if (isValidElement(value)) {
    return false;
  }
  if (Array.isArray(value)) {
    return value.some(containsSchemaLikeNode);
  }
  return (
    Boolean(value) &&
    typeof value === 'object' &&
    typeof (value as { component?: unknown }).component === 'string'
  );
}

function convertSchemaLikeReactNodeProps(
  props: Record<string, any>,
  resolver: ShenbiContextValue['resolver'],
): void {
  for (const propName of REACT_NODE_PROP_NAMES) {
    if (propName in props && containsSchemaLikeNode(props[propName])) {
      props[propName] = convertSchemaLikeToReactNode(props[propName], resolver, propName);
    }
  }
}

function toCalendarDateKey(value: unknown): string | undefined {
  if (!value) {
    return undefined;
  }
  if (typeof (value as { format?: unknown }).format === 'function') {
    try {
      return (value as { format: (pattern: string) => string }).format('YYYY-MM-DD');
    } catch {
      // Fall through to valueOf/String for non-Dayjs date-like objects.
    }
  }
  if (value instanceof Date && !Number.isNaN(value.getTime())) {
    return value.toISOString().slice(0, 10);
  }
  try {
    const primitive = (value as { valueOf?: () => unknown }).valueOf?.();
    if (primitive !== undefined && primitive !== value) {
      return String(primitive);
    }
  } catch {
    // Fall through to String.
  }
  return String(value);
}

function wrapSchemaReturningRenderProps(
  props: Record<string, any>,
  resolver: ShenbiContextValue['resolver'],
  nodeId: string | undefined,
): void {
  for (const propName of CALENDAR_SCHEMA_RENDER_PROP_NAMES) {
    const render = props[propName];
    if (typeof render !== 'function') {
      continue;
    }
    props[propName] = (...args: any[]) =>
      convertSchemaLikeToReactNode(
        render(...args),
        resolver,
        `${nodeId ?? 'calendar'}-${propName}`,
      );
  }
}

function tryParseOptions(input: unknown): unknown {
  if (typeof input !== 'string') return input;
  const text = input.trim();
  if (!text) return input;
  // 优先按标准 JSON 解析；失败后兼容常见的单引号对象数组写法。
  try {
    return JSON.parse(text);
  } catch {
    if (
      (text.startsWith('[') && text.endsWith(']')) ||
      (text.startsWith('{') && text.endsWith('}'))
    ) {
      try {
        const normalized = text
          .replace(/([{,]\s*)'([^']+)'\s*:/g, '$1"$2":')
          .replace(/:\s*'([^']*)'/g, ': "$1"');
        return JSON.parse(normalized);
      } catch {
        return input;
      }
    }
    return input;
  }
}

export function NodeRenderer({
  node,
  extraContext,
  ...injectedProps
}: NodeRendererProps): ReactElement | null {
  const shenbi = useShenbi();
  const { runtime, resolver, getPopupContainer, mode } = shenbi;
  const workspaceOverlayOpened = useRef(false);
  const isDesign = mode === 'design';
  const assistant = !isDesign && Boolean(runtime.assistantPage);
  const suppressDesignNodeMarkers = isDesign && extraContext?.__suppressDesignNodeMarkers === true;
  const ctx: ExpressionContext = runtime.getContext(extraContext);

  // Step 2: 权限检查
  if (!hasNodePermission(node, ctx)) return null;

  // Step 3: loop 展开
  if (node.loop) {
    const instances = renderLoopInstances(node, runtime, extraContext, isDesign, renderChild);
    if (!instances) return null;
    if (isDesign) {
      // 用一个带 loop 标记的容器包裹
      return createElement(
        'div',
        {
          'data-shenbi-design-loop': node.loop.dataFn.raw || 'loop',
          style: { position: 'relative' },
        },
        ...instances,
      );
    }
    return createElement(Fragment, null, ...instances);
  }

  // Step 1: if 条件（非 loop 节点）
  if (node.ifFn) {
    if (isDesign) {
      // 设计模式：条件节点始终显示，但加半透明标记
      const ifResult = evalExpr(node.ifFn, ctx);
      if (!ifResult) {
        // 标记为 if-hidden，让编辑器知道运行时会隐藏
        injectedProps = {
          ...injectedProps,
          style: { ...(injectedProps.style as any), opacity: 0.45 },
          'data-shenbi-design-if-hidden': 'true',
        };
      }
    } else {
      const ifResult = evalExpr(node.ifFn, ctx);
      if (!ifResult) return null;
    }
  }

  // Resolve component
  let Comp = node.Component ?? resolver.resolve(node.componentType);
  if (node.componentType === 'Model') {
    Comp = BuiltinModel;
  }
  if (Comp === null || Comp === undefined) {
    return createElement(
      'div',
      {
        style: { color: 'red', border: '1px solid red', padding: 8 },
      },
      `未知组件: ${node.componentType}`,
    );
  }

  // Step 4+5: 解析 dynamicProps + 合并 staticProps
  const resolvedProps = resolveAuthoredProps(
    node.staticProps,
    node.dynamicProps,
    ctx,
    node.componentType,
    assistant,
  );
  Object.assign(resolvedProps, injectedProps);

  const makeActionHandler = (chain: ActionChain, options?: { rethrow?: boolean }) => {
    return (...args: any[]) => {
      const eventData = args.length > 1 ? args : args[0];
      return runtime.executeActions(chain, eventData, extraContext).catch((error) => {
        if (!isRuntimeNavigationCancelled(error))
          console.error('[shenbi] executeActions failed', error);
        if (options?.rethrow) {
          throw error;
        }
      });
    };
  };
  if (assistant) {
    // The compiler treats a literal action chain containing expressions as a
    // dynamic prop. Resolve that chain only when its allowed manual event fires.
    for (const [event, expression] of Object.entries(node.dynamicProps)) {
      if (!isAssistantPageManualEvent(node.componentType, event)) continue;
      resolvedProps[event] = (...args: any[]) => {
        const chain = evalExpr(expression, runtime.getContext(extraContext));
        if (isActionChainValue(chain)) return makeActionHandler(chain, { rethrow: true })(...args);
      };
    }
  }
  if (!isDesign) {
    Object.assign(
      resolvedProps,
      normalizePropActionChains(resolvedProps, (chain) =>
        makeActionHandler(chain, { rethrow: true }),
      ),
    );
  }
  convertSchemaLikeReactNodeProps(resolvedProps, resolver);

  // Step 6: 绑定 events — 编辑模式不绑定事件处理器
  if (!isDesign && node.events) {
    for (const [eventName, chain] of Object.entries(node.events)) {
      if (
        node.eventMeta?.[eventName]?.enabled === false ||
        (assistant && !isAssistantPageManualEvent(node.componentType, eventName))
      ) {
        continue;
      }
      const handler = makeActionHandler(chain);
      if (eventName.includes('.')) {
        setByPathMutable(resolvedProps, eventName, handler);
      } else {
        const existing = resolvedProps[eventName];
        if (typeof existing === 'function') {
          resolvedProps[eventName] = (...args: any[]) => {
            existing(...args);
            handler(...args);
          };
        } else {
          resolvedProps[eventName] = handler;
        }
      }
    }
  }

  // Step 7: style / className
  if (node.style) {
    resolvedProps.style =
      typeof (node.style as any).fn === 'function'
        ? evalExpr(node.style as CompiledExpression, ctx)
        : node.style;
  }
  if (node.className) {
    resolvedProps.className =
      typeof (node.className as any).fn === 'function'
        ? evalExpr(node.className as CompiledExpression, ctx)
        : node.className;
  }

  // 为编辑器画布提供可点击选中能力
  if (node.id && Comp !== Fragment && !suppressDesignNodeMarkers) {
    resolvedProps['data-shenbi-node-id'] = node.id;
    resolvedProps['data-shenbi-component-type'] = node.componentType;
  }
  if (isDesign && node.componentType === 'Form.Item') {
    const bindingName = formatFormItemNamePath(resolvedProps.name);
    if (bindingName) {
      resolvedProps['data-shenbi-binding-name'] = bindingName;
    }
  }

  if (OVERLAY_COMPONENTS.has(node.componentType)) {
    if (runtime.workspaceActive !== false && (resolvedProps.open || resolvedProps.visible))
      workspaceOverlayOpened.current = true;
    if (runtime.workspace && runtime.workspaceActive === false) {
      resolvedProps.open = false;
      if ('visible' in resolvedProps) resolvedProps.visible = false;
      if (workspaceOverlayOpened.current) resolvedProps.forceRender = true;
      resolvedProps.destroyOnHidden = false;
      if ('destroyOnClose' in resolvedProps) resolvedProps.destroyOnClose = false;
    }
    if (resolvedProps.getContainer === undefined || resolvedProps.getContainer === false) {
      resolvedProps.getContainer = getPopupContainer ?? (() => document.body);
    }

    // 自动注入关闭回调：如果 open 绑定了 state 表达式且没有 onClose/onCancel，
    // 则自动生成一个将对应 state 设为 false 的处理器。
    const isDrawer = node.componentType === 'Drawer';
    const closeEvent = isDrawer ? 'onClose' : 'onCancel';
    if (typeof resolvedProps[closeEvent] !== 'function') {
      const openExpr = node.dynamicProps.open;
      if (openExpr && openExpr.deps.length > 0) {
        // deps 形如 ['state.drawerVisible']，取第一个并去掉 'state.' 前缀
        const dep = openExpr.deps[0];
        if (dep) {
          const stateKey = dep.startsWith('state.') ? dep.slice(6) : dep;
          resolvedProps[closeEvent] = () => {
            runtime.dispatch({ type: 'SET', key: stateKey, value: false });
          };
        }
      } else if (node.id) {
        // open 是静态值（如 true）且没有 onClose/onCancel：
        // 使用节点 ID 自动生成 state key，让 Drawer/Modal 可以关闭。
        const autoKey = `__overlay_${node.id}`;
        // 用 state 覆写 open：state 为 undefined 时保留原始静态值，state 为 false 时关闭
        if (runtime.state[autoKey] === false) {
          resolvedProps.open = false;
        }
        resolvedProps[closeEvent] = () => {
          runtime.dispatch({ type: 'SET', key: autoKey, value: false });
        };
      }
    }

    // Modal 自动注入 onOk：如果用户未绑定 onOk，默认行为与 onCancel 一致（关闭弹窗）。
    // 这样 Ant Design Modal 底部的「确定」按钮开箱即用。
    if (!isDrawer && typeof resolvedProps.onOk !== 'function') {
      resolvedProps.onOk = resolvedProps.onCancel;
    }

    // ----- 编辑模式特殊对待 (放在最后，防止被前面的 state 或默认逻辑覆盖) -----
    if (extraContext?.__isForcedOpen || extraContext?.__isDrillIn) {
      resolvedProps.open = true;
      // 钻入或强制展开时，去除蒙层避免遮挡编辑操作，并强制相对画布定位
      resolvedProps.mask = false;
      if (node.componentType === 'Drawer') {
        if (extraContext?.__isDrillIn) {
          // Use size="large" to tell antd to fill the primary orientation,
          // which avoids the "height is deprecated" warning when placement is horizontal.
          resolvedProps.size = 'large';
          // 废弃 height 若来自旧 schema，会限制侧向抽屉为固定高度
          delete resolvedProps.height;
          // antd 6 语义 DOM；getContainer 挂到页面根后由组件自身铺满容器
          resolvedProps.styles = {
            ...resolvedProps.styles,
            root: {
              ...(resolvedProps.styles?.root ?? {}),
              height: '100%',
              minHeight: '100%',
            },
            wrapper: {
              ...(resolvedProps.styles?.wrapper ?? {}),
              width: '100%',
              height: '100%',
            },
            section: {
              ...(resolvedProps.styles?.section ?? {}),
              height: '100%',
              minHeight: 0,
              display: 'flex',
              flexDirection: 'column',
            },
            body: {
              ...(resolvedProps.styles?.body ?? {}),
              flex: 1,
              minHeight: 0,
              overflow: 'auto',
            },
          };
        }
        // 设计态无遮罩时预渲染，避免首次打开布局异常
        resolvedProps.forceRender = true;
      }
    }
  }

  // Popup 组件（如下拉、日期选择）在运行时模式下将弹出层挂载到 document.body，
  // 避免被画布预览容器的 overflow:hidden / contain:paint 裁切导致弹框不可见。
  // getBoundingClientRect() 返回视觉坐标，所以弹框位置在缩放画布中也能正确对齐。
  // 设计模式下不绑定事件，无需处理弹层。
  if (POPUP_COMPONENTS.has(node.componentType)) {
    if (resolvedProps.getPopupContainer === undefined || resolvedProps.getPopupContainer === null) {
      if (!isDesign) {
        resolvedProps.getPopupContainer = runtime.workspace
          ? getPopupContainer
          : () => document.body;
      }
    }
  }

  if (runtime.workspace) {
    if (typeof resolvedProps.id === 'string')
      resolvedProps.id = `${runtime.workspace.instanceId}-${resolvedProps.id}`;
    if (node.componentType === 'Form' && typeof resolvedProps.name === 'string')
      resolvedProps.name = `${runtime.workspace.instanceId}-${resolvedProps.name}`;
    if (POPUP_COMPONENTS.has(node.componentType) && runtime.workspaceActive === false)
      resolvedProps.open = false;
  }

  // Select 容错：options 常被误配为字符串，自动解析为数组。
  if (node.componentType === 'Select') {
    const parsedOptions = tryParseOptions(resolvedProps.options);
    if (Array.isArray(parsedOptions)) {
      resolvedProps.options = parsedOptions;
    }
    // mode=multiple/tags 时，值需要是数组；单值字符串自动提升为数组，避免内部状态异常。
    const mode = resolvedProps.mode;
    if ((mode === 'multiple' || mode === 'tags') && typeof resolvedProps.value === 'string') {
      const raw = resolvedProps.value.trim();
      resolvedProps.value = raw ? [raw] : [];
    }
  }

  // Step 8: show 条件
  if (node.showFn) {
    if (isDesign) {
      // 设计模式：show=false 节点仍然显示，但加标记
      const showResult = evalExpr(node.showFn, ctx);
      if (!showResult) {
        resolvedProps.style = { ...resolvedProps.style, opacity: 0.45 };
        resolvedProps['data-shenbi-design-show-hidden'] = 'true';
      }
    } else {
      const showResult = evalExpr(node.showFn, ctx);
      if (!showResult) {
        resolvedProps.style = { ...resolvedProps.style, display: 'none' };
      }
    }
  }

  // ref 绑定 (React 19: ref 是普通 prop) — 编辑模式不注册 ref
  if (!isDesign && node.id && Comp !== Fragment && node.componentType !== 'Form') {
    resolvedProps.ref = (el: any) => {
      runtime.registerRef(node.id!, el);
    };
  }

  // Step 9: slots
  if (node.compiledSlots) {
    for (const [slotName, slotNode] of Object.entries(node.compiledSlots)) {
      if (Array.isArray(slotNode)) {
        resolvedProps[slotName] = slotNode.map((s, i) => renderChild(s, i, extraContext));
      } else {
        resolvedProps[slotName] = renderChild(slotNode, slotName, extraContext);
      }
    }
  }

  if (node.compiledPropNodes) {
    for (const [propName, propNode] of Object.entries(node.compiledPropNodes)) {
      if (Array.isArray(propNode)) {
        resolvedProps[propName] = propNode.map((child, index) =>
          renderChild(child, `${propName}_${index}`, extraContext),
        );
      } else {
        resolvedProps[propName] = renderChild(propNode, propName, extraContext);
      }
    }
  }

  // Step 10: columns
  if (node.compiledColumns) {
    if (isDesign) {
      // ----- 设计模式：1 行 skeleton 数据 + 列显示绑定 key / 组件标签 -----
      const skeletonRow: Record<string, any> = { key: '__design_row_0' };
      const designColumns = node.compiledColumns.map((col: CompiledColumn, colIndex: number) => {
        const colConfig: Record<string, any> = { ...col.config };
        const columnOverlayId = node.id ? `__TABLE_COLUMN_${node.id}_${colIndex}` : undefined;
        const bodyOverlayId = node.id ? `__TABLE_BODY_${node.id}_${colIndex}` : undefined;
        const dataIndexPath =
          formatFormItemNamePath(colConfig.dataIndex) ?? formatFormItemNamePath(colConfig.key);
        if (dataIndexPath) {
          skeletonRow[dataIndexPath] = dataIndexPath;
        }
        if (columnOverlayId && bodyOverlayId) {
          const originalOnHeaderCell = colConfig.onHeaderCell;
          const originalOnCell = colConfig.onCell;
          colConfig.onHeaderCell = (...args: any[]) => ({
            ...(typeof originalOnHeaderCell === 'function' ? originalOnHeaderCell(...args) : {}),
            'data-shenbi-node-id': columnOverlayId,
            'data-shenbi-select-node-id': node.id,
            'data-shenbi-component-type': 'Table.Column',
            'data-shenbi-overlay-group': columnOverlayId,
            ...(dataIndexPath ? { 'data-shenbi-binding-name': dataIndexPath } : {}),
          });
          colConfig.onCell = (...args: any[]) => {
            const originalCellProps =
              typeof originalOnCell === 'function' ? originalOnCell(...args) : {};
            return {
              ...originalCellProps,
              style: {
                ...originalCellProps?.style,
                position: 'relative',
              },
              'data-shenbi-node-id': bodyOverlayId,
              'data-shenbi-select-node-id': node.id,
              'data-shenbi-component-type': 'Table.Body',
              'data-shenbi-overlay-group': bodyOverlayId,
              ...(dataIndexPath ? { 'data-shenbi-binding-name': dataIndexPath } : {}),
            };
          };
        }

        if (col.compiledRender) {
          const rNode = col.compiledRender;
          colConfig.render = (text: any, record: any, index: number) =>
            createElement(
              'div',
              {
                style: { position: 'relative' },
              },
              renderChild(rNode, `${dataIndexPath ?? 'column'}_render_${colIndex}`, {
                ...extraContext,
                text,
                record,
                item: record,
                index,
              }),
            );
        } else if (node.id) {
          // 空列占位符：字段绑定显示在表头，单元格只保留可投放区域。
          colConfig.render = () =>
            createElement(
              'div',
              {
                style: {
                  position: 'absolute',
                  inset: 0,
                  border: '1px dashed rgba(22,119,255,0.3)',
                  background: 'rgba(22,119,255,0.02)',
                  borderRadius: 2,
                  textAlign: 'center',
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                },
              },
              createElement(
                'span',
                {
                  style: {
                    fontSize: 11,
                    color: 'rgba(0,0,0,0.2)',
                    lineHeight: '14px',
                  },
                },
                '拖入内容',
              ),
            );
        }

        return colConfig;
      });
      resolvedProps.columns = designColumns;
      resolvedProps.dataSource = [skeletonRow];
      resolvedProps.pagination = resolveDesignTablePagination(resolvedProps.pagination);
      resolvedProps.loading = false;
      // 设计模式下保留选择框视觉但禁用交互
      if (resolvedProps.rowSelection) {
        resolvedProps.rowSelection = {
          type: resolvedProps.rowSelection.type ?? 'checkbox',
          selectedRowKeys: [],
          onChange: () => {},
          getCheckboxProps: () => ({ disabled: true }),
        };
      }
    } else {
      // ----- 运行时模式：完整逻辑 -----
      const rowKey = resolvedProps.rowKey ?? 'key';
      const editingKey = resolvedProps.editable?.editingKey;

      const resolveRowId = (record: any, index: number) => {
        if (typeof rowKey === 'function') {
          return rowKey(record, index);
        }
        return record?.[rowKey];
      };

      resolvedProps.columns = node.compiledColumns
        .filter((col) => !col.ifFn || evalExpr(col.ifFn, ctx))
        .map((col: CompiledColumn) => {
          const colConfig = resolveAuthoredProps(
            col.config,
            col.dynamicConfig,
            ctx,
            'Table.Column',
            assistant,
          );
          if (col.compiledRender || col.compiledEditRender) {
            const renderNode = col.compiledRender;
            const editRenderNode = col.compiledEditRender;
            colConfig.render = (text: any, record: any, index: number) => {
              const rowId = resolveRowId(record, index);
              const useEditRender =
                editRenderNode != null && editingKey != null && Object.is(rowId, editingKey);
              const renderTarget = useEditRender ? editRenderNode : renderNode;

              if (!renderTarget) {
                return text;
              }

              return renderChild(renderTarget, `col_${rowId ?? index}`, {
                ...extraContext,
                text,
                record,
                item: record, // Add item alias
                index,
              });
            };
          } else if (typeof colConfig.render === 'function') {
            // JSFunction 列 render 降级处理：LLM 可能在 render 的 JSFunction body 中
            // 返回 schema-like 对象（如 { component: 'Button', ... }），这些对象不是
            // React 元素，需要转换。
            const originalRenderFn = colConfig.render as (...args: any[]) => any;
            colConfig.render = (text: any, record: any, index: number) => {
              const result = originalRenderFn(text, record, index);
              return convertSchemaLikeToReactNode(result, resolver);
            };
          }
          return colConfig;
        });
    }
  }

  // Expression-generated columns also need ReactNode conversion, including grouped headers.
  if (node.componentType === 'Table' && Array.isArray(resolvedProps.columns)) {
    const resolveColumnTitles = (columns: Record<string, any>[]): Record<string, any>[] =>
      columns.map((column) => {
        const next = { ...column };
        if (containsSchemaLikeNode(next.title)) {
          next.title = convertSchemaLikeToReactNode(next.title, resolver, next.key);
        }
        if (Array.isArray(next.children)) {
          next.children = resolveColumnTitles(next.children);
        }
        return next;
      });
    resolvedProps.columns = resolveColumnTitles(resolvedProps.columns);
  }

  // Step 10.5: Items-based 组件特殊处理
  // Ant Design 的部分容器组件（Descriptions, Timeline, Tabs 等）会通过 useItems / useLegacyItems
  // 内部使用 {...node.props} 从 JSX children 中提取 item 数据。当 children 是 NodeRenderer
  // 包装器时，node.props 是 { node: compiledNode } 而非预期的 { label, children, ... }，
  // 导致 label/children 全部丢失。
  // 修复：将 compiledChildren 转换为 items prop 格式，绕过 JSX children 路径。
  const isItemsBased = ITEMS_BASED_COMPONENTS.has(node.componentType);
  if (isItemsBased && node.compiledChildren && node.compiledChildren.length > 0) {
    const items = node.compiledChildren.map((itemNode, i) => {
      // 解析子节点的全部 props
      const resolvedItemProps = resolveAuthoredProps(
        itemNode.staticProps,
        itemNode.dynamicProps,
        ctx,
        itemNode.componentType,
        assistant,
      );

      // compiledPropNodes（如 label 是一个 SchemaNode）
      if (itemNode.compiledPropNodes) {
        for (const [propName, propNode] of Object.entries(itemNode.compiledPropNodes)) {
          if (Array.isArray(propNode)) {
            resolvedItemProps[propName] = propNode.map((child, idx) =>
              renderChild(child, `${propName}_${idx}`, extraContext),
            );
          } else {
            resolvedItemProps[propName] = renderChild(propNode, propName, extraContext);
          }
        }
      }

      // 解析 children (value/content)
      let itemChildren: ReactNode = resolvedItemProps.children;
      if (itemNode.childrenFn) {
        itemChildren = evalExpr(itemNode.childrenFn, ctx);
        if (assistant) itemChildren = assistantRenderValue(itemChildren);
      } else if (itemNode.compiledChildren && itemNode.compiledChildren.length > 0) {
        itemChildren = itemNode.compiledChildren.map((child, idx) =>
          renderChild(child, child.id ?? idx, extraContext),
        );
      }
      if (
        node.componentType === 'Descriptions' &&
        !itemNode.childrenFn &&
        (!itemNode.compiledChildren || itemNode.compiledChildren.length === 0) &&
        resolvedItemProps.name !== undefined
      ) {
        const dataSourceValue = getValueByNamePath(
          resolvedProps.dataSource,
          resolvedItemProps.name,
        );
        if (dataSourceValue !== undefined) {
          itemChildren = toDescriptionsItemContent(dataSourceValue);
        }
      }
      resolvedItemProps.children = convertSchemaLikeToReactNode(
        itemChildren,
        resolver,
        itemNode.id ?? `item-${i}`,
      );
      if (resolvedItemProps.label === undefined && resolvedItemProps.tab !== undefined) {
        resolvedItemProps.label = resolvedItemProps.tab;
      }
      if ('label' in resolvedItemProps) {
        resolvedItemProps.label = convertSchemaLikeToReactNode(
          resolvedItemProps.label,
          resolver,
          `${itemNode.id ?? `item-${i}`}-label`,
        );
      }
      delete resolvedItemProps.tab;

      // 确保有 key
      resolvedItemProps.key = resolvedItemProps.key ?? itemNode.id ?? `item-${i}`;
      const bindingName = formatFormItemNamePath(resolvedItemProps.name);
      if (node.componentType === 'Descriptions' && bindingName) {
        resolvedItemProps['data-shenbi-binding-name'] = bindingName;
      }

      if (itemNode.id) {
        if (node.componentType === 'Descriptions' && isDesign) {
          const currentStyles = toStyleRecord(resolvedItemProps.styles);
          resolvedItemProps.styles = {
            ...currentStyles,
            label: withPositionRelativeStyle(currentStyles.label),
            content: withPositionRelativeStyle(currentStyles.content),
          };
          resolvedItemProps.labelStyle = withPositionRelativeStyle(resolvedItemProps.labelStyle);
          resolvedItemProps.contentStyle = withPositionRelativeStyle(
            resolvedItemProps.contentStyle,
          );
          resolvedItemProps.label = wrapDescriptionsDesignSlot(resolvedItemProps.label, {
            overlayId: `__DESCRIPTIONS_LABEL_${itemNode.id}`,
            selectNodeId: itemNode.id,
            componentType: 'Descriptions.Item.Label',
            bindingName,
          });
          resolvedItemProps.children = wrapDescriptionsDesignSlot(resolvedItemProps.children, {
            overlayId: `__DESCRIPTIONS_CONTENT_${itemNode.id}`,
            selectNodeId: itemNode.id,
            componentType: 'Descriptions.Item.Content',
            bindingName,
          });
        } else {
          resolvedItemProps['data-shenbi-node-id'] = itemNode.id;
          resolvedItemProps['data-shenbi-component-type'] = itemNode.componentType;
          resolvedItemProps.children = (
            <span
              style={{ display: 'block', width: '100%', height: '100%', minHeight: '1.2em' }}
              data-shenbi-node-id={itemNode.id}
              data-shenbi-component-type={itemNode.componentType}
            >
              {resolvedItemProps.children}
            </span>
          );
        }
      }

      return resolvedItemProps;
    });

    resolvedProps.items = items;
  }

  // Step 10.6: Sanitize pre-existing items on items-based components.
  // When the LLM places schema-like objects directly in props.items (e.g.
  // Timeline items with children: [{component: "Typography.Text", ...}]),
  // React will crash with "Objects are not valid as a React child".
  // Fix: detect and convert schema-like children to rendered ReactElements.
  if (isItemsBased && Array.isArray(resolvedProps.items)) {
    resolvedProps.items = resolvedProps.items.map((item: any, i: number) => {
      if (!item || typeof item !== 'object') return item;
      const nextItem = {
        ...item,
        key: item.key ?? item.id ?? `item-${i}`,
      };
      if (nextItem.label === undefined && nextItem.tab !== undefined) {
        nextItem.label = nextItem.tab;
      }
      if ('children' in nextItem) {
        nextItem.children = convertSchemaLikeToReactNode(
          nextItem.children,
          resolver,
          `${nextItem.key}-children`,
        );
      }
      if ('label' in nextItem) {
        nextItem.label = convertSchemaLikeToReactNode(
          nextItem.label,
          resolver,
          `${nextItem.key}-label`,
        );
      }
      delete nextItem.tab;
      return nextItem;
    });
  }

  const usesCalendarCellTemplate =
    node.componentType === 'Calendar' &&
    Boolean(node.compiledChildren && node.compiledChildren.length > 0);

  if (node.componentType === 'Calendar') {
    wrapSchemaReturningRenderProps(resolvedProps, resolver, node.id);

    if (usesCalendarCellTemplate && node.compiledChildren) {
      const templateChildren = node.compiledChildren;
      const preferredDesignDate = resolvedProps.value ?? resolvedProps.defaultValue;
      resolvedProps.fullCellRender = (calendarDate: any, calendarInfo: Record<string, any>) => {
        if (calendarInfo?.type !== 'date') {
          return calendarInfo?.originNode ?? null;
        }

        const cellKey = toCalendarDateKey(calendarDate) ?? 'calendar-cell';
        const previewKey = toCalendarDateKey(
          preferredDesignDate ?? calendarInfo?.today ?? calendarDate,
        );
        const suppressReplicaMarkers =
          suppressDesignNodeMarkers || (isDesign && previewKey !== cellKey);
        const templateContext: Record<string, any> = {
          ...extraContext,
          calendarDate,
          calendarInfo,
          originNode: calendarInfo?.originNode,
          ...(suppressReplicaMarkers ? { __suppressDesignNodeMarkers: true } : {}),
        };

        return createElement(
          Fragment,
          null,
          ...templateChildren.map((child, index) =>
            renderChild(child, `${cellKey}-${child.id ?? index}`, templateContext),
          ),
        );
      };
    }
  }

  normalizeAntdCompatProps(node.componentType, resolvedProps);

  // Step 11: children
  let children: ReactNode = resolvedProps.children;
  if (node.componentType === 'Dropdown.Item' && 'children' in injectedProps) {
    children = injectedProps.children;
  } else if (node.childrenFn) {
    children = evalExpr(node.childrenFn, ctx);
    if (assistant) children = assistantRenderValue(children);
  } else if (
    node.compiledChildren &&
    node.compiledChildren.length > 0 &&
    !isItemsBased &&
    !usesCalendarCellTemplate
  ) {
    const renderedChildren = node.compiledChildren.map((child, i) =>
      node.componentType === 'Dropdown' && child.componentType === 'Dropdown.Item'
        ? renderDropdownItem(child, child.id ?? i, extraContext, shenbi)
        : renderChild(child, child.id ?? i, extraContext),
    );
    children =
      node.componentType === 'Form.Item' && renderedChildren.length === 1
        ? renderedChildren[0]
        : renderedChildren;
  }
  if (usesCalendarCellTemplate) {
    children = undefined;
  }
  children = convertSchemaLikeToReactNode(children, resolver, node.id);

  // Step 12: 错误边界
  let element =
    node.componentType === 'Form' && !isDesign
      ? createElement(
          FormRuntimeBinder,
          node.id
            ? {
                Comp,
                resolvedProps,
                children,
                nodeId: node.id,
                runtime,
              }
            : {
                Comp,
                resolvedProps,
                children,
                runtime,
              },
        )
      : (() => {
          // Edit-mode overlay stabilization: render the real Antd Drawer/Modal
          // but with all animations disabled. Antd's internal CSS transitions
          // and setTimeout callbacks can cause callback cascades when open=true.
          if (
            OVERLAY_COMPONENTS.has(node.componentType) &&
            (extraContext?.__isForcedOpen || extraContext?.__isDrillIn)
          ) {
            // Disable all motion/animation to prevent callback cascades.
            // Drawer: antd motion={false}
            // Modal: https://ant.design/components/modal-cn — transitionName / maskTransitionName 置空；
            // antd 6 语义 styles 为 root/mask/wrapper/container/...，无 content；须同步关掉 CSS transition。
            if (node.componentType === 'Drawer') {
              resolvedProps.motion = false;
              resolvedProps.styles = {
                ...resolvedProps.styles,
                wrapper: {
                  ...(resolvedProps.styles?.wrapper ?? {}),
                  transition: 'none',
                  animation: 'none',
                },
              };
            } else {
              resolvedProps.transitionName = '';
              resolvedProps.maskTransitionName = '';
              // 避免从鼠标点击位置做 zoom 起点（仍会走 rc-dialog 动效类名）
              resolvedProps.mousePosition = null;
              const noMotion = { transition: 'none' as const, animation: 'none' as const };
              resolvedProps.styles = {
                ...resolvedProps.styles,
                root: { ...(resolvedProps.styles?.root ?? {}), ...noMotion },
                mask: { ...(resolvedProps.styles?.mask ?? {}), ...noMotion },
                wrapper: { ...(resolvedProps.styles?.wrapper ?? {}), ...noMotion },
                container: { ...(resolvedProps.styles?.container ?? {}), ...noMotion },
                header: { ...(resolvedProps.styles?.header ?? {}), ...noMotion },
                title: { ...(resolvedProps.styles?.title ?? {}), ...noMotion },
                body: { ...(resolvedProps.styles?.body ?? {}), ...noMotion },
                footer: { ...(resolvedProps.styles?.footer ?? {}), ...noMotion },
              };
            }
            // No-op afterOpenChange to prevent post-animation state updates
            resolvedProps.afterOpenChange = undefined;
          }
          return createElement(Comp, resolvedProps, children);
        })();

  if (node.errorBoundary) {
    element = createElement(
      ErrorBoundary,
      { fallback: node.errorBoundary.fallback, extraContext },
      element,
    );
  }

  // Step 13: return
  // Runtime materials may be React.lazy components. Keep the Suspense boundary at
  // node granularity so a lazy child does not blank the whole page shell.
  return createElement(Suspense, { fallback: null }, element);
}
