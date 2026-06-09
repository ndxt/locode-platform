import type {
  Action,
  ActionChain,
  MethodDef,
  PageSchema,
  SchemaNode,
  WatcherDef,
} from '@shenbi/schema';
import {
  ACTION_CONTRACTS,
  extractExpressionDependencies,
  isExpressionString,
} from '@shenbi/schema';

export type ContextReferenceTargetKind = 'state' | 'param' | 'method';
export type ContextReferenceAccess = 'read' | 'write' | 'call';
export type ContextReferenceSourceKind =
  | 'component-prop'
  | 'component-event'
  | 'method'
  | 'lifecycle'
  | 'watcher'
  | 'computed'
  | 'data-source'
  | 'sync-to-url';

export interface PageContextReferenceSource {
  kind: ContextReferenceSourceKind;
  scope: string;
  schemaPath: string;
  actionPath?: string | undefined;
  methodName?: string | undefined;
  nodeId?: string | undefined;
  eventName?: string | undefined;
}

export interface PageContextReference {
  targetKind: ContextReferenceTargetKind;
  targetName: string;
  targetPath?: string | undefined;
  access: ContextReferenceAccess;
  source: PageContextReferenceSource;
}

export interface PageContextReferenceReport {
  references: PageContextReference[];
  byTarget: Record<ContextReferenceTargetKind, Record<string, PageContextReference[]>>;
  counts: Record<ContextReferenceTargetKind, Record<string, number>>;
  unused: Record<ContextReferenceTargetKind, string[]>;
}

interface ScanContext {
  currentMethodName?: string | undefined;
  methodParamRoots?: Set<string> | undefined;
}

type AddReference = (
  kind: ContextReferenceTargetKind,
  targetPath: string,
  access: ContextReferenceAccess,
  source: PageContextReferenceSource,
) => void;

const FALLBACK_SUB_CHAIN_NAMES = [
  'body',
  'actions',
  'then',
  'else',
  'catch',
  'finally',
  'onOk',
  'onCancel',
  'onSuccess',
  'onError',
  'onFinally',
];

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function isSchemaNode(value: unknown): value is SchemaNode {
  return isRecord(value) && typeof value.component === 'string';
}

function toSchemaNodeInput(value: unknown): SchemaNode | SchemaNode[] | undefined {
  if (Array.isArray(value)) {
    return value.every((item) => isSchemaNode(item)) ? (value as SchemaNode[]) : undefined;
  }
  return isSchemaNode(value) ? value : undefined;
}

function createEmptyBuckets(names: Record<ContextReferenceTargetKind, Set<string>>) {
  const byTarget: PageContextReferenceReport['byTarget'] = {
    state: {},
    param: {},
    method: {},
  };
  const counts: PageContextReferenceReport['counts'] = {
    state: {},
    param: {},
    method: {},
  };

  for (const kind of ['state', 'param', 'method'] as const) {
    for (const name of names[kind]) {
      byTarget[kind][name] = [];
      counts[kind][name] = 0;
    }
  }

  return { byTarget, counts };
}

function getDefinedContextNames(
  schema: PageSchema,
): Record<ContextReferenceTargetKind, Set<string>> {
  return {
    state: new Set(Object.keys(schema.state ?? {})),
    param: new Set([
      ...Object.keys(schema.params ?? {}),
      ...Object.keys(schema.paramsSchema ?? {}),
    ]),
    method: new Set(Object.keys(schema.methods ?? {})),
  };
}

function getRootName(path: string): string | undefined {
  const trimmed = path.trim();
  if (!trimmed) {
    return undefined;
  }
  return trimmed.split(/[.[\]?]/)[0]?.trim() || undefined;
}

function stripContextPrefix(path: string, prefix: 'state' | 'params'): string {
  const trimmed = path.trim();
  const directPrefix = `${prefix}.`;
  return trimmed.startsWith(directPrefix) ? trimmed.slice(directPrefix.length) : trimmed;
}

function addExpressionDependencies(
  value: string,
  source: PageContextReferenceSource,
  scanContext: ScanContext,
  addReference: AddReference,
  allowRawExpression = false,
): void {
  if (!allowRawExpression && !isExpressionString(value)) {
    return;
  }

  for (const dependency of extractExpressionDependencies(value)) {
    if (dependency.startsWith('state.')) {
      addReference('state', dependency.slice('state.'.length), 'read', source);
      continue;
    }
    if (dependency.startsWith('params.')) {
      const targetPath = dependency.slice('params.'.length);
      const targetName = getRootName(targetPath);
      if (targetName && scanContext.methodParamRoots?.has(targetName)) {
        continue;
      }
      addReference('param', targetPath, 'read', source);
    }
  }
}

function scanExpressionValue(
  value: unknown,
  source: PageContextReferenceSource,
  scanContext: ScanContext,
  addReference: AddReference,
): void {
  if (typeof value === 'string') {
    addExpressionDependencies(value, source, scanContext, addReference);
    return;
  }

  if (Array.isArray(value)) {
    for (let index = 0; index < value.length; index += 1) {
      scanExpressionValue(
        value[index],
        {
          ...source,
          schemaPath: `${source.schemaPath}[${index}]`,
        },
        scanContext,
        addReference,
      );
    }
    return;
  }

  if (!isRecord(value)) {
    return;
  }

  if (value.type === 'JSFunction' && typeof value.body === 'string') {
    addExpressionDependencies(
      value.body,
      {
        ...source,
        schemaPath: `${source.schemaPath}.body`,
      },
      scanContext,
      addReference,
      true,
    );
  }

  for (const [key, nested] of Object.entries(value)) {
    scanExpressionValue(
      nested,
      {
        ...source,
        schemaPath: `${source.schemaPath}.${key}`,
      },
      scanContext,
      addReference,
    );
  }
}

function collectActionSubChainNames(action: Action): string[] {
  const contractNames = ACTION_CONTRACTS[action.type]?.subChains?.map((item) => item.name) ?? [];
  return [...new Set([...contractNames, ...FALLBACK_SUB_CHAIN_NAMES])];
}

function scanActionChain(
  chain: ActionChain | undefined,
  sourceKind: ContextReferenceSourceKind,
  scope: string,
  chainPath: string,
  scanContext: ScanContext,
  addReference: AddReference,
  extra?: Pick<PageContextReferenceSource, 'nodeId' | 'eventName'>,
): void {
  if (!Array.isArray(chain)) {
    return;
  }

  for (let index = 0; index < chain.length; index += 1) {
    const action = chain[index];
    if (!action) {
      continue;
    }
    const actionPath = `${chainPath}[${index}]`;
    const source: PageContextReferenceSource = {
      kind: sourceKind,
      scope,
      schemaPath: actionPath,
      actionPath,
      methodName: scanContext.currentMethodName,
      ...extra,
    };

    if (action.type === 'setState' && typeof action.key === 'string') {
      addReference('state', stripContextPrefix(action.key, 'state'), 'write', {
        ...source,
        schemaPath: `${actionPath}.key`,
      });
    }

    if (action.type === 'callMethod' && typeof action.name === 'string') {
      if (action.name !== scanContext.currentMethodName) {
        addReference('method', action.name, 'call', {
          ...source,
          schemaPath: `${actionPath}.name`,
        });
      }
    }

    const actionForExpressionScan: Record<string, unknown> = { ...action };
    const subChainNames = collectActionSubChainNames(action);
    for (const subChainName of subChainNames) {
      delete actionForExpressionScan[subChainName];
    }
    scanExpressionValue(actionForExpressionScan, source, scanContext, addReference);

    const actionRecord = action as unknown as Record<string, unknown>;
    for (const subChainName of subChainNames) {
      const nestedChain = actionRecord[subChainName];
      if (Array.isArray(nestedChain)) {
        scanActionChain(
          nestedChain as ActionChain,
          sourceKind,
          `${scope}/${subChainName}`,
          `${actionPath}.${subChainName}`,
          scanContext,
          addReference,
          extra,
        );
      }
    }
  }
}

function scanColumns(
  columns: unknown,
  basePath: string,
  source: PageContextReferenceSource,
  scanContext: ScanContext,
  addReference: AddReference,
): void {
  if (!Array.isArray(columns)) {
    return;
  }
  for (let index = 0; index < columns.length; index += 1) {
    const column = columns[index];
    if (!isRecord(column)) {
      continue;
    }
    const columnPath = `${basePath}[${index}]`;
    const { render, editRender, ...columnWithoutRender } = column;
    scanExpressionValue(
      columnWithoutRender,
      {
        ...source,
        schemaPath: columnPath,
      },
      scanContext,
      addReference,
    );
    scanSchemaNodes(toSchemaNodeInput(render), `${columnPath}.render`, scanContext, addReference);
    scanSchemaNodes(
      toSchemaNodeInput(editRender),
      `${columnPath}.editRender`,
      scanContext,
      addReference,
    );
  }
}

function scanSchemaNodes(
  input: SchemaNode | SchemaNode[] | undefined,
  basePath: string,
  scanContext: ScanContext,
  addReference: AddReference,
): void {
  if (!input) {
    return;
  }
  if (Array.isArray(input)) {
    for (let index = 0; index < input.length; index += 1) {
      scanSchemaNodes(input[index], `${basePath}[${index}]`, scanContext, addReference);
    }
    return;
  }

  const nodeId = input.id ?? basePath;
  const propSource: PageContextReferenceSource = {
    kind: 'component-prop',
    scope: `component:${input.component}`,
    schemaPath: basePath,
    nodeId,
  };

  if (isRecord(input.props)) {
    const { columns, ...propsWithoutColumns } = input.props;
    scanExpressionValue(
      propsWithoutColumns,
      {
        ...propSource,
        schemaPath: `${basePath}.props`,
      },
      scanContext,
      addReference,
    );
    scanColumns(columns, `${basePath}.props.columns`, propSource, scanContext, addReference);
  }

  scanExpressionValue(
    input.style,
    {
      ...propSource,
      schemaPath: `${basePath}.style`,
    },
    scanContext,
    addReference,
  );
  scanExpressionValue(
    input.className,
    {
      ...propSource,
      schemaPath: `${basePath}.className`,
    },
    scanContext,
    addReference,
  );
  scanExpressionValue(
    input.if,
    {
      ...propSource,
      schemaPath: `${basePath}.if`,
    },
    scanContext,
    addReference,
  );
  scanExpressionValue(
    input.show,
    {
      ...propSource,
      schemaPath: `${basePath}.show`,
    },
    scanContext,
    addReference,
  );
  scanExpressionValue(
    input.loop?.data,
    {
      ...propSource,
      schemaPath: `${basePath}.loop.data`,
    },
    scanContext,
    addReference,
  );
  scanExpressionValue(
    input.loop?.key,
    {
      ...propSource,
      schemaPath: `${basePath}.loop.key`,
    },
    scanContext,
    addReference,
  );

  if (Array.isArray(input.children)) {
    for (let index = 0; index < input.children.length; index += 1) {
      scanSchemaNodes(
        toSchemaNodeInput(input.children[index]),
        `${basePath}.children[${index}]`,
        scanContext,
        addReference,
      );
    }
  } else {
    scanExpressionValue(
      input.children,
      {
        ...propSource,
        schemaPath: `${basePath}.children`,
      },
      scanContext,
      addReference,
    );
  }

  if (isRecord(input.events)) {
    for (const [eventName, chain] of Object.entries(input.events)) {
      if (input.eventMeta?.[eventName]?.enabled === false) {
        continue;
      }
      scanActionChain(
        chain as ActionChain,
        'component-event',
        `event:${input.component}#${eventName}`,
        `${basePath}.events.${eventName}`,
        scanContext,
        addReference,
        { nodeId, eventName },
      );
    }
  }

  if (isRecord(input.slots)) {
    for (const [slotName, slotValue] of Object.entries(input.slots)) {
      scanSchemaNodes(
        toSchemaNodeInput(slotValue),
        `${basePath}.slots.${slotName}`,
        scanContext,
        addReference,
      );
    }
  }

  scanColumns(input.columns, `${basePath}.columns`, propSource, scanContext, addReference);

  if (isRecord(input.errorBoundary) && input.errorBoundary.fallback) {
    scanSchemaNodes(
      toSchemaNodeInput(input.errorBoundary.fallback),
      `${basePath}.errorBoundary.fallback`,
      scanContext,
      addReference,
    );
  }

  const {
    id,
    component,
    props,
    style,
    className,
    if: ifProp,
    show,
    loop,
    slots,
    columns,
    children,
    events,
    permission,
    errorBoundary,
    editor,
    ...extraProps
  } = input;
  void id;
  void component;
  void props;
  void style;
  void className;
  void ifProp;
  void show;
  void loop;
  void slots;
  void columns;
  void children;
  void events;
  void permission;
  void errorBoundary;
  void editor;

  scanExpressionValue(
    extraProps,
    {
      ...propSource,
      schemaPath: basePath,
    },
    scanContext,
    addReference,
  );
}

function getMethodParamRoots(methodDef: MethodDef | undefined): Set<string> {
  return new Set([...(methodDef?.params ?? []), ...Object.keys(methodDef?.paramSchema ?? {})]);
}

function normalizeWatcherSources(watcher: WatcherDef): Array<{ path: string; schemaPath: string }> {
  const sources: Array<{ path: string; schemaPath: string }> = [];
  if (watcher.sourcePath) {
    sources.push({ path: watcher.sourcePath, schemaPath: 'sourcePath' });
  }
  if (Array.isArray(watcher.watch)) {
    for (let index = 0; index < watcher.watch.length; index += 1) {
      const path = watcher.watch[index];
      if (path) {
        sources.push({ path, schemaPath: `watch[${index}]` });
      }
    }
  } else if (watcher.watch) {
    sources.push({ path: watcher.watch, schemaPath: 'watch' });
  }
  return sources;
}

function scanContextPath(
  path: string,
  source: PageContextReferenceSource,
  addReference: AddReference,
): void {
  if (path.startsWith('state.')) {
    addReference('state', path.slice('state.'.length), 'read', source);
    return;
  }
  if (path.startsWith('params.')) {
    addReference('param', path.slice('params.'.length), 'read', source);
  }
}

export function analyzePageContextReferences(schema: PageSchema): PageContextReferenceReport {
  const definedNames = getDefinedContextNames(schema);
  const { byTarget, counts } = createEmptyBuckets(definedNames);
  const references: PageContextReference[] = [];

  const addReference: AddReference = (kind, targetPath, access, source) => {
    const targetName = getRootName(targetPath);
    if (!targetName || !definedNames[kind].has(targetName)) {
      return;
    }
    const reference: PageContextReference = {
      targetKind: kind,
      targetName,
      targetPath,
      access,
      source,
    };
    references.push(reference);
    byTarget[kind][targetName] ??= [];
    byTarget[kind][targetName].push(reference);
    counts[kind][targetName] = (counts[kind][targetName] ?? 0) + 1;
  };

  for (const [methodName, methodDef] of Object.entries(schema.methods ?? {})) {
    scanActionChain(
      methodDef.body,
      'method',
      `method:${methodName}`,
      `methods.${methodName}.body`,
      {
        currentMethodName: methodName,
        methodParamRoots: getMethodParamRoots(methodDef),
      },
      addReference,
    );
  }

  for (const lifecycleName of ['onLoad', 'onMount', 'onShow', 'onUnmount'] as const) {
    if (schema.lifecycleMeta?.[lifecycleName]?.enabled === false) {
      continue;
    }
    scanActionChain(
      schema.lifecycle?.[lifecycleName],
      'lifecycle',
      `lifecycle:${lifecycleName}`,
      `lifecycle.${lifecycleName}`,
      {},
      addReference,
    );
  }

  for (let watcherIndex = 0; watcherIndex < (schema.watchers ?? []).length; watcherIndex += 1) {
    const watcher = schema.watchers?.[watcherIndex];
    if (!watcher) {
      continue;
    }
    const scope = `watcher#${watcherIndex + 1}`;
    const basePath = `watchers[${watcherIndex}]`;
    for (const sourceEntry of normalizeWatcherSources(watcher)) {
      scanContextPath(
        sourceEntry.path,
        {
          kind: 'watcher',
          scope,
          schemaPath: `${basePath}.${sourceEntry.schemaPath}`,
        },
        addReference,
      );
    }
    if (watcher.methodName) {
      addReference('method', watcher.methodName, 'call', {
        kind: 'watcher',
        scope,
        schemaPath: `${basePath}.methodName`,
      });
    }
    scanActionChain(watcher.handler, 'watcher', scope, `${basePath}.handler`, {}, addReference);
  }

  for (const [computedName, computedDef] of Object.entries(schema.computed ?? {})) {
    const source: PageContextReferenceSource = {
      kind: 'computed',
      scope: `computed:${computedName}`,
      schemaPath: `computed.${computedName}`,
    };
    for (let depIndex = 0; depIndex < (computedDef.deps ?? []).length; depIndex += 1) {
      const dependency = computedDef.deps[depIndex];
      if (dependency) {
        scanContextPath(
          dependency,
          {
            ...source,
            schemaPath: `computed.${computedName}.deps[${depIndex}]`,
          },
          addReference,
        );
      }
    }
    const computedRecord = computedDef as unknown as Record<string, unknown>;
    if (typeof computedRecord.expr === 'string') {
      addExpressionDependencies(
        computedRecord.expr,
        { ...source, schemaPath: `computed.${computedName}.expr` },
        {},
        addReference,
        true,
      );
    }
    if (typeof computedRecord.value === 'string') {
      addExpressionDependencies(
        computedRecord.value,
        { ...source, schemaPath: `computed.${computedName}.value` },
        {},
        addReference,
      );
    }
  }

  for (const [dataSourceName, dataSource] of Object.entries(schema.dataSources ?? {})) {
    scanExpressionValue(
      dataSource,
      {
        kind: 'data-source',
        scope: `dataSource:${dataSourceName}`,
        schemaPath: `dataSources.${dataSourceName}`,
      },
      {},
      addReference,
    );
  }

  for (let index = 0; index < (schema.syncToUrl ?? []).length; index += 1) {
    const mapping = schema.syncToUrl?.[index];
    if (!mapping) {
      continue;
    }
    if (mapping.stateKey) {
      addReference('state', mapping.stateKey, 'read', {
        kind: 'sync-to-url',
        scope: `syncToUrl#${index + 1}`,
        schemaPath: `syncToUrl[${index}].stateKey`,
      });
    }
    scanExpressionValue(
      mapping,
      {
        kind: 'sync-to-url',
        scope: `syncToUrl#${index + 1}`,
        schemaPath: `syncToUrl[${index}]`,
      },
      {},
      addReference,
    );
  }

  scanSchemaNodes(schema.body, 'body', {}, addReference);
  scanSchemaNodes(schema.dialogs, 'dialogs', {}, addReference);
  for (const [templateName, template] of Object.entries(schema.templates ?? {})) {
    scanSchemaNodes(template, `templates.${templateName}`, {}, addReference);
  }

  const unused: PageContextReferenceReport['unused'] = {
    state: [],
    param: [],
    method: [],
  };
  for (const kind of ['state', 'param', 'method'] as const) {
    for (const name of definedNames[kind]) {
      if ((counts[kind][name] ?? 0) === 0) {
        unused[kind].push(name);
      }
    }
    unused[kind].sort((left, right) => left.localeCompare(right));
  }

  return {
    references,
    byTarget,
    counts,
    unused,
  };
}

export function countContextReferences(
  schema: PageSchema,
  variableName: string,
  variableType: ContextReferenceTargetKind,
): number {
  return analyzePageContextReferences(schema).counts[variableType][variableName] ?? 0;
}
