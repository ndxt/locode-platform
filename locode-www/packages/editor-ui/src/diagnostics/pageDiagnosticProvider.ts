import type {
  Action,
  ActionChain,
  PageSchema,
  SchemaNode,
  StateFieldDef,
  WatcherDef,
} from '@shenbi/schema';
import {
  ACTION_CONTRACTS,
  extractExpressionDependencies,
  isExpressionString,
} from '@shenbi/schema';
import type {
  DiagnosticProviderContext,
  DiagnosticProviderContribution,
  EditorDiagnosticAnchor,
  EditorDiagnostic,
} from '@shenbi/editor-plugin-api';

interface PageReferenceIndex {
  stateRoots: Set<string>;
  statePaths: Set<string>;
  paramRoots: Set<string>;
  paramPaths: Set<string>;
  methodParamRoots: Record<string, Set<string>>;
  computedRoots: Set<string>;
  dsRoots: Set<string>;
  methodNames: Set<string>;
}

export const PAGE_SCHEMA_DIAGNOSTIC_PROVIDER_ID = 'shenbi.diagnostics.page-schema';

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function isPageSchema(value: unknown): value is PageSchema {
  return isRecord(value) && 'body' in value;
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

function expandObjectPaths(
  value: unknown,
  prefix: string,
  output: Set<string>,
  maxDepth = 3,
  currentDepth = 1,
): void {
  if (currentDepth > maxDepth || !isRecord(value)) {
    return;
  }
  for (const [key, nested] of Object.entries(value)) {
    const path = `${prefix}.${key}`;
    output.add(path);
    if (isRecord(nested)) {
      expandObjectPaths(nested, path, output, maxDepth, currentDepth + 1);
    }
  }
}

function buildReferenceIndex(schema: PageSchema): PageReferenceIndex {
  const stateRoots = new Set<string>();
  const statePaths = new Set<string>();
  for (const [key, def] of Object.entries(schema.state ?? {})) {
    stateRoots.add(key);
    statePaths.add(key);
    const defaultValue = (def as StateFieldDef | undefined)?.default;
    if (isRecord(defaultValue)) {
      expandObjectPaths(defaultValue, key, statePaths);
    }
  }

  const paramRoots = new Set<string>();
  const paramPaths = new Set<string>();
  for (const [key, value] of Object.entries(schema.params ?? {})) {
    paramRoots.add(key);
    paramPaths.add(key);
    if (isRecord(value)) {
      expandObjectPaths(value, key, paramPaths);
    }
  }

  const methodParamRoots: Record<string, Set<string>> = {};
  for (const [methodName, methodDef] of Object.entries(schema.methods ?? {})) {
    const methodParams = new Set<string>();
    for (const methodParam of methodDef.params ?? []) {
      const candidate = methodParam.trim();
      if (!candidate) {
        continue;
      }
      methodParams.add(candidate);
    }
    methodParamRoots[methodName] = methodParams;
  }

  return {
    stateRoots,
    statePaths,
    paramRoots,
    paramPaths,
    methodParamRoots,
    computedRoots: new Set(Object.keys(schema.computed ?? {})),
    dsRoots: new Set(Object.keys(schema.dataSources ?? {})),
    methodNames: new Set(Object.keys(schema.methods ?? {})),
  };
}

function normalizeSetStateKey(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) {
    return '';
  }
  const expressionMatch = trimmed.match(/^\{\{\s*state\.([\w$.]+)\s*\}\}$/);
  const expressionPath = expressionMatch?.[1];
  if (expressionPath) {
    return expressionPath;
  }
  if (trimmed.startsWith('state.')) {
    return trimmed.slice('state.'.length);
  }
  return trimmed;
}

function normalizeWatchPathInput(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) {
    return '';
  }
  const expressionMatch = trimmed.match(/^\{\{\s*([\w$.]+)\s*\}\}$/);
  const candidate = (expressionMatch?.[1] ?? trimmed).trim();
  return candidate;
}

function isSupportedWatchSource(path: string): boolean {
  return path.startsWith('state.') || path.startsWith('params.');
}

function isCompleteWatchSource(path: string): boolean {
  if (isSupportedWatchSource(path)) {
    const suffix = path.startsWith('state.')
      ? path.slice('state.'.length)
      : path.slice('params.'.length);
    return suffix.trim().length > 0;
  }
  return path.trim().length > 0;
}

interface NormalizedWatcherSource {
  path: string;
  schemaPath: string;
}

function normalizeWatcherSources(watcher: WatcherDef, basePath: string): NormalizedWatcherSource[] {
  const output: NormalizedWatcherSource[] = [];
  const add = (raw: string, schemaPath: string) => {
    const normalized = normalizeWatchPathInput(raw);
    if (!isCompleteWatchSource(normalized)) {
      return;
    }
    output.push({ path: normalized, schemaPath });
  };

  if (Array.isArray(watcher.watch)) {
    watcher.watch.forEach((entry, index) => {
      if (typeof entry !== 'string') {
        return;
      }
      add(entry, `${basePath}.watch[${index}]`);
    });
    return output;
  }
  if (typeof watcher.watch === 'string') {
    add(watcher.watch, `${basePath}.watch`);
    return output;
  }
  if (watcher.sourcePath && watcher.sourcePath.trim()) {
    add(watcher.sourcePath, `${basePath}.sourcePath`);
  }
  return output;
}

function normalizeWatcherMethod(watcher: WatcherDef): string {
  if (watcher.methodName && watcher.methodName.trim()) {
    return watcher.methodName.trim();
  }
  const firstAction = Array.isArray(watcher.handler) ? watcher.handler[0] : undefined;
  if (firstAction?.type === 'callMethod' && typeof firstAction.name === 'string') {
    return firstAction.name;
  }
  return '';
}

function hasStatePath(index: PageReferenceIndex, statePath: string): boolean {
  if (!statePath) {
    return false;
  }
  if (index.statePaths.has(statePath)) {
    return true;
  }
  const root = statePath.split('.')[0];
  return root ? index.stateRoots.has(root) : false;
}

function hasParamPath(index: PageReferenceIndex, paramPath: string): boolean {
  if (!paramPath) {
    return false;
  }
  if (index.paramPaths.has(paramPath)) {
    return true;
  }
  const root = paramPath.split('.')[0];
  return root ? index.paramRoots.has(root) : false;
}

function hasMethodParamPath(
  index: PageReferenceIndex,
  methodKey: string | undefined,
  paramPath: string,
): boolean {
  if (!methodKey || !paramPath) {
    return false;
  }
  const methodParamRoots = index.methodParamRoots[methodKey];
  if (!methodParamRoots || methodParamRoots.size === 0) {
    return false;
  }
  const root = paramPath.split('.')[0];
  return Boolean(root && methodParamRoots.has(root));
}

function hasComputedPath(index: PageReferenceIndex, computedPath: string): boolean {
  const root = computedPath.split('.')[0];
  return Boolean(root && index.computedRoots.has(root));
}

function hasDataSourcePath(index: PageReferenceIndex, dsPath: string): boolean {
  const root = dsPath.split('.')[0];
  return Boolean(root && index.dsRoots.has(root));
}

function buildPageLabel(schema: PageSchema, context: DiagnosticProviderContext): string {
  const schemaName = typeof schema.name === 'string' ? schema.name.trim() : '';
  if (schemaName) {
    return schemaName;
  }
  const fileName = context.file.name?.trim();
  if (fileName) {
    return fileName;
  }
  return context.file.id;
}

function scopeToMethodKey(scope: string): string | undefined {
  if (!scope.startsWith('method:')) {
    return undefined;
  }
  const methodKey = scope.slice('method:'.length).trim();
  return methodKey || undefined;
}

function normalizeActionPathFromSchemaPath(schemaPath: string): string | undefined {
  const actionPath = schemaPath.replace(/\[(\d+)\]/g, '.$1').replace(/^\./, '');
  return actionPath || undefined;
}

function resolveMethodActionPath(
  methodKey: string | undefined,
  actionSchemaPath: string,
): string | undefined {
  if (!methodKey) {
    return undefined;
  }
  const prefix = `methods.${methodKey}.body`;
  if (!actionSchemaPath.startsWith(prefix)) {
    return undefined;
  }
  const suffix = actionSchemaPath.slice(prefix.length);
  return normalizeActionPathFromSchemaPath(suffix);
}

function resolveFieldKey(
  actionSchemaPath: string,
  schemaPath: string,
): string | undefined {
  if (!schemaPath || schemaPath === actionSchemaPath) {
    return undefined;
  }
  if (!schemaPath.startsWith(actionSchemaPath)) {
    return undefined;
  }
  const suffix = schemaPath.slice(actionSchemaPath.length);
  if (!suffix.startsWith('.')) {
    return undefined;
  }
  const candidate = suffix.slice(1).split(/[.[\]]/)[0]?.trim();
  return candidate || undefined;
}

function buildAnchors(
  fileId: string,
  methodKey: string | undefined,
  actionSchemaPath: string | undefined,
  schemaPath: string | undefined,
  fieldKey?: string | undefined,
): EditorDiagnosticAnchor | undefined {
  const resolvedActionPath = actionSchemaPath
    ? resolveMethodActionPath(methodKey, actionSchemaPath)
    : undefined;
  const resolvedFieldKey = fieldKey ?? (
    actionSchemaPath && schemaPath
      ? resolveFieldKey(actionSchemaPath, schemaPath)
      : undefined
  );
  if (!methodKey && !resolvedActionPath && !resolvedFieldKey) {
    return undefined;
  }
  return {
    fileId,
    ...(methodKey ? { methodKey } : {}),
    ...(resolvedActionPath ? { actionPath: resolvedActionPath } : {}),
    ...(resolvedFieldKey ? { fieldKey: resolvedFieldKey } : {}),
  };
}

function addDiagnostic(
  bucket: Map<string, EditorDiagnostic>,
  diagnostic: EditorDiagnostic,
): void {
  bucket.set(diagnostic.id, diagnostic);
}

function createDiagnostic(
  context: DiagnosticProviderContext,
  code: string,
  message: string,
  reference: string,
  scope: string,
  page: string,
  schemaPath: string | undefined,
  anchors?: EditorDiagnosticAnchor | undefined,
): EditorDiagnostic {
  const id = [
    context.file.id,
    code,
    schemaPath ?? '',
    reference,
    scope,
  ].join(':');
  return {
    id,
    level: 'error',
    code,
    message,
    file: context.file,
    ...(schemaPath ? { schemaPath } : {}),
    ...(anchors ? { anchors } : {}),
    chain: {
      reference,
      scope,
      page,
    },
  };
}

function validateReference(
  index: PageReferenceIndex,
  depPath: string,
  methodKey: string | undefined,
): boolean {
  if (depPath.startsWith('state.')) {
    return hasStatePath(index, depPath.slice('state.'.length));
  }
  if (depPath.startsWith('params.')) {
    const paramPath = depPath.slice('params.'.length);
    return hasParamPath(index, paramPath) || hasMethodParamPath(index, methodKey, paramPath);
  }
  if (depPath.startsWith('computed.')) {
    return hasComputedPath(index, depPath.slice('computed.'.length));
  }
  if (depPath.startsWith('ds.')) {
    return hasDataSourcePath(index, depPath.slice('ds.'.length));
  }
  return true;
}

function scanExpressions(
  value: unknown,
  scope: string,
  schemaPath: string,
  actionSchemaPath: string,
  methodKey: string | undefined,
  page: string,
  context: DiagnosticProviderContext,
  index: PageReferenceIndex,
  output: Map<string, EditorDiagnostic>,
): void {
  if (isExpressionString(value)) {
    const deps = extractExpressionDependencies(value);
    for (const dep of deps) {
      if (validateReference(index, dep, methodKey)) {
        continue;
      }
      addDiagnostic(
        output,
        createDiagnostic(
          context,
          'EXPR_REF_NOT_FOUND',
          `Expression reference does not exist: ${dep}`,
          dep,
          scope,
          page,
          schemaPath,
          buildAnchors(
            context.file.id,
            methodKey,
            actionSchemaPath,
            schemaPath,
          ),
        ),
      );
    }
    return;
  }

  if (Array.isArray(value)) {
    for (let indexValue = 0; indexValue < value.length; indexValue += 1) {
      scanExpressions(
        value[indexValue],
        scope,
        `${schemaPath}[${indexValue}]`,
        actionSchemaPath,
        methodKey,
        page,
        context,
        index,
        output,
      );
    }
    return;
  }

  if (!isRecord(value)) {
    return;
  }

  for (const [key, nested] of Object.entries(value)) {
    scanExpressions(
      nested,
      scope,
      `${schemaPath}.${key}`,
      actionSchemaPath,
      methodKey,
      page,
      context,
      index,
      output,
    );
  }
}

function walkActionChain(
  chain: ActionChain | undefined,
  scope: string,
  chainPath: string,
  methodKey: string | undefined,
  page: string,
  context: DiagnosticProviderContext,
  index: PageReferenceIndex,
  output: Map<string, EditorDiagnostic>,
): void {
  if (!Array.isArray(chain)) {
    return;
  }

  for (let actionIndex = 0; actionIndex < chain.length; actionIndex += 1) {
    const action = chain[actionIndex] as Action | undefined;
    if (!action || typeof action !== 'object') {
      continue;
    }
    const actionPath = `${chainPath}[${actionIndex}]`;

    if (action.type === 'setState' && typeof action.key === 'string') {
      const normalizedKey = normalizeSetStateKey(action.key);
      if (normalizedKey && !hasStatePath(index, normalizedKey)) {
        addDiagnostic(
          output,
          createDiagnostic(
            context,
            'SET_STATE_KEY_NOT_FOUND',
            `setState key does not exist: ${normalizedKey}`,
            `state.${normalizedKey}`,
            scope,
            page,
            `${actionPath}.key`,
            buildAnchors(context.file.id, methodKey, actionPath, `${actionPath}.key`, 'key'),
          ),
        );
      }
    }

    if (action.type === 'callMethod' && typeof action.name === 'string') {
      const methodName = action.name.trim();
      if (methodName && !index.methodNames.has(methodName)) {
        addDiagnostic(
          output,
          createDiagnostic(
            context,
            'CALL_METHOD_NOT_FOUND',
            `Method does not exist: ${methodName}`,
            `methods.${methodName}`,
            scope,
            page,
            `${actionPath}.name`,
            buildAnchors(context.file.id, methodKey, actionPath, `${actionPath}.name`, 'name'),
          ),
        );
      }
    }

    if (action.type === 'fetch' && typeof action.datasource === 'string') {
      const datasource = action.datasource.trim();
      if (datasource && !isExpressionString(datasource) && !index.dsRoots.has(datasource)) {
        addDiagnostic(
          output,
          createDiagnostic(
            context,
            'FETCH_DATASOURCE_NOT_FOUND',
            `DataSource does not exist: ${datasource}`,
            `ds.${datasource}`,
            scope,
            page,
            `${actionPath}.datasource`,
            buildAnchors(
              context.file.id,
              methodKey,
              actionPath,
              `${actionPath}.datasource`,
              'datasource',
            ),
          ),
        );
      }
    }

    if (action.type === 'callGateway') {
      const gatewayFileId = typeof action.gatewayFileId === 'string' ? action.gatewayFileId.trim() : '';
      if (!gatewayFileId) {
        addDiagnostic(
          output,
          createDiagnostic(
            context,
            'GATEWAY_FILE_REQUIRED',
            'Gateway file is required',
            '',
            scope,
            page,
            `${actionPath}.gatewayFileId`,
            buildAnchors(
              context.file.id,
              methodKey,
              actionPath,
              `${actionPath}.gatewayFileId`,
              'gatewayFileId',
            ),
          ),
        );
      } else {
        const gatewayPath = `gateway.${gatewayFileId}`;
        if (
          !isExpressionString(gatewayFileId) &&
          !(context.pluginContext?.filesystem?.queryFileOptions?.('api') ?? []).some((opt) => opt.rawValue === gatewayFileId || opt.path === gatewayFileId || opt.path === gatewayPath)
        ) {
          addDiagnostic(
            output,
            createDiagnostic(
              context,
              'GATEWAY_FILE_NOT_FOUND',
              `Gateway file does not exist: ${gatewayFileId}`,
              gatewayPath,
              scope,
              page,
              `${actionPath}.gatewayFileId`,
              buildAnchors(
                context.file.id,
                methodKey,
                actionPath,
                `${actionPath}.gatewayFileId`,
                'gatewayFileId',
              ),
            ),
          );
        }
      }
    }

    scanExpressions(
      action,
      scope,
      actionPath,
      actionPath,
      methodKey,
      page,
      context,
      index,
      output,
    );

    const subChainDefs = ACTION_CONTRACTS[action.type]?.subChains ?? [];
    for (const subChainDef of subChainDefs) {
      const subChainName = subChainDef.name;
      const actionRecord = action as unknown as Record<string, unknown>;
      const nestedChain = actionRecord[subChainName] as ActionChain | undefined;
      walkActionChain(
        nestedChain,
        `${scope}/${subChainName}`,
        `${actionPath}.${subChainName}`,
        methodKey,
        page,
        context,
        index,
        output,
      );
    }
  }
}

function walkSchemaNodes(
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
      walkSchemaNodes(node, `${basePath}[${index}]`, visitor);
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
      walkSchemaNodes(toSchemaNodeInput(child), `${basePath}.children[${index}]`, visitor);
    }
  }

  if (isRecord(input.slots)) {
    for (const [slotName, slotValue] of Object.entries(input.slots)) {
      walkSchemaNodes(
        toSchemaNodeInput(slotValue),
        `${basePath}.slots.${slotName}`,
        visitor,
      );
    }
  }

  if (Array.isArray(input.columns)) {
    for (let index = 0; index < input.columns.length; index += 1) {
      const column = input.columns[index];
      const columnPath = `${basePath}.columns[${index}]`;
      walkSchemaNodes(toSchemaNodeInput(column?.render), `${columnPath}.render`, visitor);
      walkSchemaNodes(toSchemaNodeInput(column?.editRender), `${columnPath}.editRender`, visitor);
    }
  }

  if (isRecord(input.errorBoundary) && input.errorBoundary.fallback) {
    walkSchemaNodes(
      toSchemaNodeInput(input.errorBoundary.fallback),
      `${basePath}.errorBoundary.fallback`,
      visitor,
    );
  }
}

export function collectPageSchemaDiagnostics(
  context: DiagnosticProviderContext,
): EditorDiagnostic[] {
  if (context.file.type !== 'page' || !isPageSchema(context.content)) {
    return [];
  }

  const schema = context.content;
  const page = buildPageLabel(schema, context);
  const referenceIndex = buildReferenceIndex(schema);
  const diagnostics = new Map<string, EditorDiagnostic>();

  for (const [methodName, methodDef] of Object.entries(schema.methods ?? {})) {
    walkActionChain(
      methodDef.body,
      `method:${methodName}`,
      `methods.${methodName}.body`,
      methodName,
      page,
      context,
      referenceIndex,
      diagnostics,
    );
  }

  for (const lifecycleName of ['onLoad', 'onMount', 'onUnmount'] as const) {
    const chain = schema.lifecycle?.[lifecycleName];
    walkActionChain(
      chain,
      `lifecycle:${lifecycleName}`,
      `lifecycle.${lifecycleName}`,
      undefined,
      page,
      context,
      referenceIndex,
      diagnostics,
    );
  }

  const watchers = schema.watchers ?? [];
  for (let watcherIndex = 0; watcherIndex < watchers.length; watcherIndex += 1) {
    const watcher = watchers[watcherIndex] as WatcherDef | undefined;
    if (!watcher) {
      continue;
    }
    const scope = `watcher#${watcherIndex + 1}`;
    const basePath = `watchers[${watcherIndex}]`;
    const sourceEntries = normalizeWatcherSources(watcher, basePath);
    for (const sourceEntry of sourceEntries) {
      const watchPath = sourceEntry.path;
      if (watchPath.startsWith('state.')) {
        const targetPath = watchPath.slice('state.'.length);
        if (!hasStatePath(referenceIndex, targetPath)) {
          addDiagnostic(
            diagnostics,
            createDiagnostic(
              context,
              'WATCH_SOURCE_NOT_FOUND',
              `Watcher source does not exist: ${watchPath}`,
              watchPath,
              scope,
              page,
              sourceEntry.schemaPath,
            ),
          );
        }
        continue;
      }
      if (watchPath.startsWith('params.')) {
        const targetPath = watchPath.slice('params.'.length);
        if (!hasParamPath(referenceIndex, targetPath)) {
          addDiagnostic(
            diagnostics,
            createDiagnostic(
              context,
              'WATCH_SOURCE_NOT_FOUND',
              `Watcher source does not exist: ${watchPath}`,
              watchPath,
              scope,
              page,
              sourceEntry.schemaPath,
            ),
          );
        }
        continue;
      }
      addDiagnostic(
        diagnostics,
        createDiagnostic(
          context,
          'WATCH_SOURCE_INVALID',
          `Watcher source must start with state. or params.: ${watchPath}`,
          watchPath,
          scope,
          page,
          sourceEntry.schemaPath,
        ),
      );
    }

    const watcherMethod = normalizeWatcherMethod(watcher);
    if (watcherMethod && !referenceIndex.methodNames.has(watcherMethod)) {
      addDiagnostic(
        diagnostics,
        createDiagnostic(
          context,
          'WATCH_METHOD_NOT_FOUND',
          `Watcher method does not exist: ${watcherMethod}`,
          `methods.${watcherMethod}`,
          scope,
          page,
          `${basePath}.methodName`,
        ),
      );
    }

    walkActionChain(
      watcher.handler,
      scope,
      `${basePath}.handler`,
      undefined,
      page,
      context,
      referenceIndex,
      diagnostics,
    );
  }

  walkSchemaNodes(schema.body, 'body', (node, nodePath) => {
    const events = node.events;
    if (!events || !isRecord(events)) {
      return;
    }
    for (const [eventName, actionChain] of Object.entries(events)) {
      walkActionChain(
        actionChain as ActionChain,
        `event:${node.component}#${eventName}`,
        `${nodePath}.events.${eventName}`,
        undefined,
        page,
        context,
        referenceIndex,
        diagnostics,
      );
    }
  });

  walkSchemaNodes(schema.dialogs, 'dialogs', (node, nodePath) => {
    const events = node.events;
    if (!events || !isRecord(events)) {
      return;
    }
    for (const [eventName, actionChain] of Object.entries(events)) {
      walkActionChain(
        actionChain as ActionChain,
        `event:${node.component}#${eventName}`,
        `${nodePath}.events.${eventName}`,
        undefined,
        page,
        context,
        referenceIndex,
        diagnostics,
      );
    }
  });

  for (let index = 0; index < (schema.syncToUrl ?? []).length; index += 1) {
    const mapping = schema.syncToUrl?.[index];
    const stateKey = mapping?.stateKey?.trim();
    if (!stateKey) {
      continue;
    }
    if (!hasStatePath(referenceIndex, stateKey)) {
      addDiagnostic(
        diagnostics,
        createDiagnostic(
          context,
          'SYNC_TO_URL_STATE_NOT_FOUND',
          `syncToUrl state key does not exist: ${stateKey}`,
          `state.${stateKey}`,
          `syncToUrl#${index + 1}`,
          page,
          `syncToUrl[${index}].stateKey`,
        ),
      );
    }
  }

  return [...diagnostics.values()].sort((left, right) => left.id.localeCompare(right.id));
}

export const pageSchemaDiagnosticProvider: DiagnosticProviderContribution = {
  id: PAGE_SCHEMA_DIAGNOSTIC_PROVIDER_ID,
  order: 10,
  fileTypes: ['page'],
  provide: (context) => collectPageSchemaDiagnostics(context),
};
