import type { ColumnSchema, ExpressionContext, PropValue, SchemaNode } from '@shenbi/schema';
import type {
  ComponentResolver,
  CompiledColumn,
  CompiledExpression,
  CompiledNode,
} from '../types/contracts';
import { compileExpression, compileJSFunction, compilePropValue, extractDeps } from './expression';

type MaybeJSExpressionDef = { type?: string; __type?: string; value?: string };
type MaybeJSFunctionDef = { type?: string; __type?: string; params?: string[]; body?: string };

const EMPTY_EXPRESSION_CONTEXT = {
  state: {},
  params: {},
  computed: {},
  ds: {},
  utils: {},
  refs: {},
};

function isObject(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object';
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return isObject(value) && !Array.isArray(value);
}

function isSchemaNode(value: unknown): value is SchemaNode {
  return isObject(value) && typeof value.component === 'string';
}

function isSchemaNodeRecord(value: unknown): value is Record<string, SchemaNode> {
  return (
    isPlainObject(value) &&
    !isSchemaNode(value) &&
    Object.values(value).length > 0 &&
    Object.values(value).every(isSchemaNode)
  );
}

function sanitizeAutoIdSegment(value: string): string {
  return value
    .trim()
    .replace(/[^a-zA-Z0-9_-]+/g, '_')
    .replace(/^_+|_+$/g, '');
}

function createAutoNodeId(path: string): string {
  const normalized = sanitizeAutoIdSegment(path);
  return `__auto_${normalized || 'root'}`;
}

function isPrimitiveChild(value: unknown): value is string | number | boolean | null {
  return (
    value == null ||
    typeof value === 'string' ||
    typeof value === 'number' ||
    typeof value === 'boolean'
  );
}

function isCompiledExpression(value: unknown): value is CompiledExpression {
  return (
    isObject(value) &&
    typeof value.raw === 'string' &&
    Array.isArray(value.deps) &&
    typeof value.fn === 'function'
  );
}

function isJSExpressionDef(value: unknown): value is MaybeJSExpressionDef {
  return isObject(value) && (value.type === 'JSExpression' || value.__type === 'JSExpression');
}

function isJSFunctionDef(value: unknown): value is MaybeJSFunctionDef {
  return (
    isObject(value) &&
    (value.type === 'JSFunction' || value.__type === 'JSFunction') &&
    typeof value.body === 'string'
  );
}

function createStaticExpression(value: unknown, raw = '{{__static__}}'): CompiledExpression {
  return {
    raw,
    deps: [],
    fn: () => value,
  };
}

function collectDeps(depsList: Array<string[] | undefined>): string[] {
  const output = new Set<string>();
  for (const deps of depsList) {
    for (const dep of deps ?? []) {
      output.add(dep);
    }
  }
  return [...output];
}

interface CompiledPropResult {
  isStatic: boolean;
  value: unknown;
  deps: string[];
}

function compileFunctionToExpression(
  rawValue: unknown,
  compiledFn: ReturnType<typeof compileJSFunction>,
): CompiledExpression {
  const body = isJSFunctionDef(rawValue) ? (rawValue.body ?? '') : '';
  const deps = body ? extractDeps(body) : [];
  return {
    raw: '{{[JSFunction]}}',
    deps,
    fn:
      (ctx) =>
      (...args: unknown[]) =>
        compiledFn(ctx, ...args),
  };
}

function resolveCompiledPropResult(result: CompiledPropResult, ctx: ExpressionContext): unknown {
  if (result.isStatic) {
    return result.value;
  }
  return (result.value as CompiledExpression).fn(ctx);
}

function compilePropRuntimeValue(value: unknown): CompiledPropResult {
  const compiled = compilePropValue(value);
  if (isCompiledExpression(compiled)) {
    return {
      isStatic: false,
      value: compiled,
      deps: compiled.deps,
    };
  }

  if (typeof compiled === 'function') {
    const expression = compileFunctionToExpression(value, compiled);
    return {
      isStatic: false,
      value: expression,
      deps: expression.deps,
    };
  }

  if (Array.isArray(value)) {
    const items = value.map((item) => compilePropRuntimeValue(item));
    const hasDynamic = items.some((item) => !item.isStatic);
    if (!hasDynamic) {
      return {
        isStatic: true,
        value,
        deps: [],
      };
    }

    const deps = collectDeps(items.map((item) => item.deps));
    const expression: CompiledExpression = {
      raw: '{{[Array]}}',
      deps,
      fn: (ctx) => items.map((item) => resolveCompiledPropResult(item, ctx)),
    };
    return {
      isStatic: false,
      value: expression,
      deps,
    };
  }

  if (isPlainObject(value)) {
    const fields = Object.entries(value).map(([key, child]) => ({
      key,
      result: compilePropRuntimeValue(child),
    }));
    const hasDynamic = fields.some((entry) => !entry.result.isStatic);
    if (!hasDynamic) {
      return {
        isStatic: true,
        value,
        deps: [],
      };
    }

    const deps = collectDeps(fields.map((entry) => entry.result.deps));
    const expression: CompiledExpression = {
      raw: '{{[Object]}}',
      deps,
      fn: (ctx) => {
        const output: Record<string, unknown> = {};
        for (const entry of fields) {
          output[entry.key] = resolveCompiledPropResult(entry.result, ctx);
        }
        return output;
      },
    };
    return {
      isStatic: false,
      value: expression,
      deps,
    };
  }

  return {
    isStatic: true,
    value,
    deps: [],
  };
}

function compileAnyToExpression(value: PropValue | unknown): CompiledExpression {
  const compiled = compilePropValue(value);
  if (isCompiledExpression(compiled)) {
    return compiled;
  }

  if (typeof compiled === 'function') {
    const functionBody = isJSFunctionDef(value) ? (value.body ?? '') : '';
    return {
      raw: '{{[JSFunction]}}',
      deps: functionBody ? extractDeps(functionBody) : [],
      fn:
        (ctx) =>
        (...args: unknown[]) =>
          compiled(ctx, ...args),
    };
  }

  if (isJSExpressionDef(value) && typeof value.value === 'string') {
    return compileExpression(value.value);
  }

  return createStaticExpression(value);
}

function compileClassName(
  className: SchemaNode['className'],
): string | CompiledExpression | undefined {
  if (className == null) {
    return undefined;
  }
  const compiled = compilePropValue(className);
  if (isCompiledExpression(compiled)) {
    return compiled;
  }
  if (typeof className === 'string') {
    return className;
  }
  return String(className);
}

function compileStyle(
  style: SchemaNode['style'],
): Record<string, unknown> | CompiledExpression | undefined {
  if (style == null) {
    return undefined;
  }

  const topLevelCompiled = compilePropValue(style);
  if (isCompiledExpression(topLevelCompiled)) {
    return topLevelCompiled;
  }

  if (!isPlainObject(style)) {
    return createStaticExpression(style);
  }

  const staticStyle: Record<string, unknown> = {};
  const dynamicStyle: Record<string, CompiledExpression> = {};

  for (const [key, value] of Object.entries(style)) {
    const compiled = compilePropValue(value);
    if (isCompiledExpression(compiled)) {
      dynamicStyle[key] = compiled;
    } else if (typeof compiled === 'function') {
      staticStyle[key] = (...args: unknown[]) => compiled(EMPTY_EXPRESSION_CONTEXT, ...args);
    } else {
      staticStyle[key] = value;
    }
  }

  if (Object.keys(dynamicStyle).length === 0) {
    return staticStyle;
  }

  return {
    raw: '{{style}}',
    deps: collectDeps(Object.values(dynamicStyle).map((item) => item.deps)),
    fn: (ctx) => {
      const merged = { ...staticStyle };
      for (const [key, expr] of Object.entries(dynamicStyle)) {
        merged[key] = expr.fn(ctx);
      }
      return merged;
    },
  };
}

function compileColumns(
  columns: SchemaNode['columns'],
  resolver: ComponentResolver,
  parentPath = 'columns',
): CompiledColumn[] | undefined {
  if (!Array.isArray(columns) || columns.length === 0) {
    return undefined;
  }

  return columns.map((column, i) => {
    const {
      render,
      editRender,
      if: ifValue,
      editRules,
      ...config
    } = column as ColumnSchema & { renderParams?: string[]; editRenderParams?: string[] };

    const staticConfig: Record<string, unknown> = {};
    const dynamicConfig: Record<string, CompiledExpression> = {};

    for (const [key, value] of Object.entries(config)) {
      const result = compilePropRuntimeValue(value);
      if (result.isStatic) {
        staticConfig[key] = result.value;
      } else {
        dynamicConfig[key] = result.value as CompiledExpression;
      }
    }

    const compiled: CompiledColumn = {
      config: staticConfig,
    };

    if (Object.keys(dynamicConfig).length > 0) {
      compiled.dynamicConfig = dynamicConfig;
    }

    if (Array.isArray(editRules)) {
      compiled.editRules = editRules;
    }

    if (ifValue !== undefined) {
      compiled.ifFn = compileAnyToExpression(ifValue);
    }

    if (isSchemaNode(render)) {
      compiled.compiledRender = compileNode(
        render as SchemaNode,
        resolver,
        `${parentPath}_${i}_render`,
      );
      const renderParams = (column as { renderParams?: string[] }).renderParams;
      if (Array.isArray(renderParams)) {
        compiled.renderParams = [...renderParams];
      }
    }

    if (isSchemaNode(editRender)) {
      compiled.compiledEditRender = compileNode(
        editRender as SchemaNode,
        resolver,
        `${parentPath}_${i}_editRender`,
      );
      const editRenderParams = (column as { editRenderParams?: string[] }).editRenderParams;
      if (Array.isArray(editRenderParams)) {
        compiled.editRenderParams = [...editRenderParams];
      }
    }

    return compiled;
  });
}

function isColumnLike(value: unknown): value is ColumnSchema {
  return (
    isPlainObject(value) &&
    ['title', 'dataIndex', 'key', 'render', 'editRender'].some((key) =>
      Object.prototype.hasOwnProperty.call(value, key),
    )
  );
}

function normalizeColumnsValue(value: unknown): SchemaNode['columns'] {
  if (Array.isArray(value)) {
    return value.filter(isPlainObject) as SchemaNode['columns'];
  }

  return isColumnLike(value) ? [value] : undefined;
}

function extractColumnsFromChildren(children: unknown): SchemaNode['columns'] {
  if (isPlainObject(children) && typeof children.component !== 'string') {
    const columns: ColumnSchema[] = [];
    const wrappedColumns = normalizeColumnsValue(children.columns);
    if (wrappedColumns) {
      columns.push(...wrappedColumns);
    }

    const directColumnCandidate = Object.fromEntries(
      Object.entries(children).filter(([key]) => key !== 'columns'),
    );
    if (isColumnLike(directColumnCandidate)) {
      columns.push(directColumnCandidate as ColumnSchema);
    }

    return columns.length > 0 ? columns : undefined;
  }

  if (!Array.isArray(children)) {
    return undefined;
  }

  const columns = children.flatMap((child) => {
    if (!isPlainObject(child) || typeof child.component === 'string') {
      return [];
    }

    const columns: ColumnSchema[] = [];
    const wrappedColumns = normalizeColumnsValue(child.columns);
    if (wrappedColumns) {
      columns.push(...wrappedColumns);
    }

    const directColumnCandidate = Object.fromEntries(
      Object.entries(child).filter(([key]) => key !== 'columns'),
    );
    if (isColumnLike(directColumnCandidate)) {
      columns.push(directColumnCandidate as ColumnSchema);
    }

    return columns;
  });

  return columns.length > 0 ? columns : undefined;
}

function resolveNodeColumns(node: SchemaNode): SchemaNode['columns'] {
  const directColumns = normalizeColumnsValue(node.columns);
  if (Array.isArray(directColumns) && directColumns.length > 0) {
    const childColumns = extractColumnsFromChildren(node.children);
    return childColumns ? [...directColumns, ...childColumns] : directColumns;
  }

  const propColumns =
    node.props && typeof node.props === 'object' && !Array.isArray(node.props)
      ? (node.props as Record<string, unknown>).columns
      : undefined;
  const normalizedPropColumns = normalizeColumnsValue(propColumns);
  const childColumns = extractColumnsFromChildren(node.children);

  if (Array.isArray(normalizedPropColumns) && normalizedPropColumns.length > 0) {
    return childColumns ? [...normalizedPropColumns, ...childColumns] : normalizedPropColumns;
  }

  return childColumns;
}

function compileChildren(
  node: SchemaNode,
  resolver: ComponentResolver,
  nodePath: string,
): Pick<CompiledNode, 'childrenFn' | 'compiledChildren'> & {
  staticChildren?: unknown;
  deps: string[];
} {
  const children = node.children;
  if (children == null) {
    return { deps: [] };
  }

  if (Array.isArray(children)) {
    const schemaChildren = children
      .map((child, index) => ({ child, index }))
      .filter((entry): entry is { child: SchemaNode; index: number } => isSchemaNode(entry.child));
    if (schemaChildren.length === 0 && children.every(isPrimitiveChild)) {
      return {
        staticChildren: children,
        deps: [],
      };
    }

    const compiledChildren = schemaChildren.map(({ child, index }) =>
      compileNode(child, resolver, `${nodePath}_children_${index}`),
    );
    return {
      compiledChildren,
      deps: collectDeps(compiledChildren.map((child) => child.allDeps)),
    };
  }

  if (isSchemaNode(children)) {
    const compiledChild = compileNode(children, resolver, `${nodePath}_children`);
    return {
      compiledChildren: [compiledChild],
      deps: [...compiledChild.allDeps],
    };
  }

  const compiled = compilePropValue(children);
  if (isCompiledExpression(compiled)) {
    return {
      childrenFn: compiled,
      deps: [...compiled.deps],
    };
  }

  if (isJSExpressionDef(children) && typeof children.value === 'string') {
    const childrenFn = compileExpression(children.value);
    return {
      childrenFn,
      deps: [...childrenFn.deps],
    };
  }

  // JSFunction 对象被误放在 children 位置时，编译为 childrenFn 而非透传原始对象，
  // 避免 React "Objects are not valid as a React child" 崩溃。
  if (isJSFunctionDef(children)) {
    const compiled = compileFunctionToExpression(
      children,
      compileJSFunction(children.params ?? [], children.body ?? ''),
    );
    return {
      childrenFn: compiled,
      deps: [...compiled.deps],
    };
  }

  return {
    staticChildren: children,
    deps: [],
  };
}

function compileSlots(
  slots: SchemaNode['slots'],
  resolver: ComponentResolver,
  nodePath: string,
): Record<string, CompiledNode | CompiledNode[]> | undefined {
  if (!slots) {
    return undefined;
  }

  const compiled: Record<string, CompiledNode | CompiledNode[]> = {};
  for (const [slotName, slotValue] of Object.entries(slots)) {
    if (Array.isArray(slotValue)) {
      compiled[slotName] = slotValue
        .filter(isSchemaNode)
        .map((item, index) =>
          compileNode(item, resolver, `${nodePath}_slots_${slotName}_${index}`),
        );
      continue;
    }

    if (isSchemaNode(slotValue)) {
      compiled[slotName] = compileNode(slotValue, resolver, `${nodePath}_slots_${slotName}`);
    }
  }

  return Object.keys(compiled).length > 0 ? compiled : undefined;
}

function compilePropNodes(
  props: SchemaNode['props'],
  resolver: ComponentResolver,
  nodePath: string,
): Record<string, CompiledNode | CompiledNode[]> | undefined {
  if (!props) {
    return undefined;
  }

  const compiled: Record<string, CompiledNode | CompiledNode[]> = {};
  for (const [propName, propValue] of Object.entries(props)) {
    if (Array.isArray(propValue)) {
      const schemaNodes = (propValue as unknown[]).filter(isSchemaNode) as SchemaNode[];
      if (schemaNodes.length > 0) {
        compiled[propName] = schemaNodes.map((item, index) =>
          compileNode(item, resolver, `${nodePath}_props_${propName}_${index}`),
        );
      }
      continue;
    }

    if (isSchemaNode(propValue)) {
      compiled[propName] = compileNode(propValue, resolver, `${nodePath}_props_${propName}`);
    }
  }

  return Object.keys(compiled).length > 0 ? compiled : undefined;
}

function collectSlotDeps(compiledSlots: CompiledNode['compiledSlots']): string[] {
  if (!compiledSlots) {
    return [];
  }

  const deps: string[] = [];
  for (const slotValue of Object.values(compiledSlots)) {
    if (Array.isArray(slotValue)) {
      deps.push(...collectDeps(slotValue.map((item) => item.allDeps)));
    } else if (slotValue) {
      deps.push(...slotValue.allDeps);
    }
  }
  return [...new Set(deps)];
}

function collectPropNodeDeps(compiledPropNodes: CompiledNode['compiledPropNodes']): string[] {
  if (!compiledPropNodes) {
    return [];
  }

  const deps: string[] = [];
  for (const propValue of Object.values(compiledPropNodes)) {
    if (Array.isArray(propValue)) {
      deps.push(...collectDeps(propValue.map((item) => item.allDeps)));
    } else if (propValue) {
      deps.push(...propValue.allDeps);
    }
  }
  return [...new Set(deps)];
}

function collectColumnDeps(compiledColumns: CompiledColumn[] | undefined): string[] {
  if (!compiledColumns) {
    return [];
  }

  const deps: string[] = [];
  for (const column of compiledColumns) {
    if (column.dynamicConfig) {
      deps.push(...collectDeps(Object.values(column.dynamicConfig).map((item) => item.deps)));
    }
    if (column.ifFn) {
      deps.push(...column.ifFn.deps);
    }
    if (column.compiledRender) {
      deps.push(...column.compiledRender.allDeps);
    }
    if (column.compiledEditRender) {
      deps.push(...column.compiledEditRender.allDeps);
    }
  }
  return [...new Set(deps)];
}

function compileLoop(
  loop: SchemaNode['loop'],
  node: SchemaNode,
  resolver: ComponentResolver,
  nodePath: string,
) {
  if (!loop) {
    return undefined;
  }

  const itemKey = loop.itemKey ?? 'item';
  const indexKey = loop.indexKey ?? 'index';
  const dataFn = compileAnyToExpression(loop.data);
  const keyFn = loop.key
    ? compileAnyToExpression(loop.key)
    : compileExpression(`{{${itemKey}.id ?? ${indexKey}}}`);

  const bodyNode: SchemaNode = { ...node };
  delete bodyNode.loop;
  const body = compileNode(bodyNode as SchemaNode, resolver, `${nodePath}_loop_body`);

  return {
    dataFn,
    itemKey,
    indexKey,
    keyFn,
    body,
  };
}

function compileNode(
  node: SchemaNode,
  resolver: ComponentResolver,
  nodePath = 'root',
): CompiledNode {
  const componentType = typeof node.component === 'string' ? node.component : '';
  const nodeId =
    typeof node.id === 'string' && node.id.trim() ? node.id : createAutoNodeId(nodePath);
  const childPathBase = typeof node.id === 'string' && node.id.trim() ? node.id : nodePath;
  const staticProps: Record<string, unknown> = {};
  const dynamicProps: Record<string, CompiledExpression> = {};
  const propDeps: string[][] = [];
  const compiledPropNodes = compilePropNodes(node.props, resolver, childPathBase);

  for (const [key, value] of Object.entries(node.props ?? {})) {
    if (compiledPropNodes?.[key]) {
      continue;
    }
    const result = compilePropRuntimeValue(value);
    if (!result.isStatic) {
      dynamicProps[key] = result.value as CompiledExpression;
      propDeps.push(result.deps);
      continue;
    }
    staticProps[key] = result.value;
  }

  const ifFn = node.if !== undefined ? compileAnyToExpression(node.if) : undefined;
  const showFn = node.show !== undefined ? compileAnyToExpression(node.show) : undefined;
  const className = compileClassName(node.className);
  const style = compileStyle(node.style);
  const compiledChildrenInfo = compileChildren(node, resolver, childPathBase);
  const compiledSlots = compileSlots(node.slots, resolver, childPathBase);
  const compiledColumns = compileColumns(
    resolveNodeColumns(node),
    resolver,
    `${childPathBase}_columns`,
  );
  const loop = compileLoop(node.loop, node, resolver, childPathBase);

  if (compiledChildrenInfo.staticChildren !== undefined) {
    staticProps.children = compiledChildrenInfo.staticChildren;
  }

  let errorBoundary: CompiledNode['errorBoundary'];
  if (node.errorBoundary?.fallback && isSchemaNode(node.errorBoundary.fallback)) {
    errorBoundary = {
      fallback: compileNode(
        node.errorBoundary.fallback,
        resolver,
        `${childPathBase}_errorBoundary_fallback`,
      ),
    };
  }

  const deps = collectDeps([
    ...propDeps,
    ifFn?.deps,
    showFn?.deps,
    isCompiledExpression(style) ? style.deps : undefined,
    isCompiledExpression(className) ? className.deps : undefined,
    compiledChildrenInfo.childrenFn?.deps,
    compiledChildrenInfo.compiledChildren?.flatMap((child) => child.allDeps),
    collectSlotDeps(compiledSlots),
    collectPropNodeDeps(compiledPropNodes),
    collectColumnDeps(compiledColumns),
    loop?.dataFn.deps,
    loop?.keyFn.deps,
    loop?.body.allDeps,
    errorBoundary?.fallback.allDeps,
  ]);

  const compiledNode: CompiledNode = {
    Component: resolver.resolve(componentType),
    componentType,
    staticProps,
    dynamicProps,
    allDeps: deps,
    __raw: node,
    id: nodeId,
  };

  if (ifFn) {
    compiledNode.ifFn = ifFn;
  }
  if (showFn) {
    compiledNode.showFn = showFn;
  }
  if (compiledChildrenInfo.childrenFn) {
    compiledNode.childrenFn = compiledChildrenInfo.childrenFn;
  }
  if (compiledChildrenInfo.compiledChildren) {
    compiledNode.compiledChildren = compiledChildrenInfo.compiledChildren;
  }
  if (compiledSlots) {
    compiledNode.compiledSlots = compiledSlots;
  }
  if (compiledPropNodes) {
    compiledNode.compiledPropNodes = compiledPropNodes;
  }
  if (compiledColumns) {
    compiledNode.compiledColumns = compiledColumns;
  }
  if (loop) {
    compiledNode.loop = loop;
  }
  if (node.events) {
    compiledNode.events = node.events;
  }
  if (node.eventMeta) {
    compiledNode.eventMeta = node.eventMeta;
  }
  if (style !== undefined) {
    compiledNode.style = style;
  }
  if (className !== undefined) {
    compiledNode.className = className;
  }
  if (typeof node.permission === 'string') {
    compiledNode.permission = node.permission;
  }
  if (errorBoundary) {
    compiledNode.errorBoundary = errorBoundary;
  }

  return compiledNode;
}

export function compileSchema(
  node: SchemaNode | SchemaNode[] | Record<string, SchemaNode>,
  resolver: ComponentResolver,
): CompiledNode | CompiledNode[] {
  if (Array.isArray(node)) {
    return node.map((item, index) => compileNode(item, resolver, `root_${index}`));
  }
  if (isSchemaNodeRecord(node)) {
    return Object.entries(node).map(([key, item]) => {
      const nodeWithFallbackId =
        typeof item.id === 'string' && item.id.trim() ? item : { ...item, id: key };
      return compileNode(nodeWithFallbackId, resolver, `root_${key}`);
    });
  }
  return compileNode(node, resolver);
}
