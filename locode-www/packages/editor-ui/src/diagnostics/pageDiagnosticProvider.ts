import type {
  Action,
  ActionChain,
  ContextSchemaTypeResolver,
  ContextValueSchema,
  ContextTypeRef,
  GatewayHttpMethod,
  MethodDef,
  PageSchema,
  SchemaNode,
  StateFieldDef,
  WatcherDef,
} from '@shenbi/schema';
import {
  ACTION_CONTRACTS,
  builtinContracts,
  collectContextSchemaTypeMismatches,
  createAnyContextSchema,
  createArrayContextSchema,
  createObjectContextSchema,
  extractExpressionDependencies,
  getExpressionSource,
  inferContextSchemaFromType,
  inferContextValueSchemaFromValue,
  isExpressionString,
  mergeContextValueSchema,
  mobileBuiltinContracts,
  resolveContextSchemaWithRefs,
  resolveContextSchemaPath,
} from '@shenbi/schema';
import type {
  DiagnosticProviderContext,
  DiagnosticProviderContribution,
  EditorDiagnosticAnchor,
  EditorDiagnostic,
} from '@shenbi/editor-plugin-api';
import { getPluginStorageAccess } from '@shenbi/editor-plugin-api';
import { collectComponentBindingDiagnostics } from './componentDataBindingChecker';
import { resolveGatewaySchema } from './cross-file-schema-resolver';
import {
  createEditorContextTypeRegistry,
  getMissingContextTypeRefFields,
  readContextTypeRefSnapshot,
} from './context-type-resolver';
import { analyzePageContextReferences } from '../panels/context-reference-count';

interface PageReferenceIndex {
  stateRoots: Set<string>;
  statePaths: Set<string>;
  stateStrictRoots: Set<string>;
  paramRoots: Set<string>;
  paramPaths: Set<string>;
  paramStrictRoots: Set<string>;
  methodParamRoots: Record<string, Set<string>>;
  methodParamPaths: Record<string, Set<string>>;
  methodParamStrictRoots: Record<string, Set<string>>;
  computedRoots: Set<string>;
  dsRoots: Set<string>;
  methodNames: Set<string>;
}

interface ActionSchemaContext {
  extraRoots?: Record<string, ContextValueSchema> | undefined;
}

interface ContextTypeRefDiagnosticTarget {
  schema: ContextValueSchema;
  schemaPath: string;
  reference: string;
  scope: string;
}

export const PAGE_SCHEMA_DIAGNOSTIC_PROVIDER_ID = 'shenbi.diagnostics.page-schema';

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function normalizeGatewayHttpMethod(value: unknown): GatewayHttpMethod | undefined {
  const method = typeof value === 'string' ? value.trim().toUpperCase() : '';
  return method === 'GET' || method === 'POST' || method === 'PUT' || method === 'DELETE'
    ? method
    : undefined;
}

function hasProvidedActionValue(value: unknown): boolean {
  if (value === undefined || value === null) {
    return false;
  }
  if (typeof value === 'string') {
    return value.trim().length > 0;
  }
  return true;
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

function expandContextSchemaPaths(
  schema: ContextValueSchema | undefined,
  prefix: string,
  output: Set<string>,
  maxDepth = 4,
  currentDepth = 1,
): void {
  if (!schema || currentDepth > maxDepth) {
    return;
  }
  output.add(prefix);
  if (schema.kind === 'object') {
    for (const [key, nestedSchema] of Object.entries(schema.properties ?? {})) {
      expandContextSchemaPaths(
        nestedSchema,
        `${prefix}.${key}`,
        output,
        maxDepth,
        currentDepth + 1,
      );
    }
    return;
  }
  if (schema.kind === 'array' && schema.items) {
    expandContextSchemaPaths(schema.items, `${prefix}.0`, output, maxDepth, currentDepth + 1);
    if (schema.items.kind === 'object') {
      for (const [key, nestedSchema] of Object.entries(schema.items.properties ?? {})) {
        expandContextSchemaPaths(
          nestedSchema,
          `${prefix}.${key}`,
          output,
          maxDepth,
          currentDepth + 1,
        );
      }
    }
  }
}

function buildReferenceIndex(schema: PageSchema): PageReferenceIndex {
  const stateRoots = new Set<string>();
  const statePaths = new Set<string>();
  const stateStrictRoots = new Set<string>();
  for (const [key, def] of Object.entries(schema.state ?? {})) {
    stateRoots.add(key);
    statePaths.add(key);
    const defaultValue = (def as StateFieldDef | undefined)?.default;
    if ((def as StateFieldDef | undefined)?.schema) {
      stateStrictRoots.add(key);
    }
    const contextSchema = mergeContextValueSchema(
      (def as StateFieldDef | undefined)?.schema,
      inferContextSchemaFromType((def as StateFieldDef | undefined)?.type, defaultValue),
    );
    expandContextSchemaPaths(contextSchema, key, statePaths);
    if (isRecord(defaultValue)) {
      expandObjectPaths(defaultValue, key, statePaths);
    }
  }

  const paramRoots = new Set<string>();
  const paramPaths = new Set<string>();
  const paramStrictRoots = new Set<string>();
  for (const [key, value] of Object.entries(schema.params ?? {})) {
    paramRoots.add(key);
    paramPaths.add(key);
    if (schema.paramsSchema?.[key]) {
      paramStrictRoots.add(key);
    }
    const contextSchema = mergeContextValueSchema(
      schema.paramsSchema?.[key],
      inferContextValueSchemaFromValue(value, { type: 'default-value', id: key }),
    );
    expandContextSchemaPaths(contextSchema, key, paramPaths);
    if (isRecord(value)) {
      expandObjectPaths(value, key, paramPaths);
    }
  }
  for (const [key, contextSchema] of Object.entries(schema.paramsSchema ?? {})) {
    paramRoots.add(key);
    paramStrictRoots.add(key);
    expandContextSchemaPaths(contextSchema, key, paramPaths);
  }

  const methodParamRoots: Record<string, Set<string>> = {};
  const methodParamPaths: Record<string, Set<string>> = {};
  const methodParamStrictRoots: Record<string, Set<string>> = {};
  for (const [methodName, methodDef] of Object.entries(schema.methods ?? {})) {
    const methodParams = new Set<string>();
    const methodPaths = new Set<string>();
    const methodStrictRoots = new Set<string>();
    for (const methodParam of methodDef.params ?? []) {
      const candidate = methodParam.trim();
      if (!candidate) {
        continue;
      }
      methodParams.add(candidate);
      methodPaths.add(candidate);
    }
    for (const [paramName, paramSchema] of Object.entries(methodDef.paramSchema ?? {})) {
      methodParams.add(paramName);
      methodStrictRoots.add(paramName);
      expandContextSchemaPaths(paramSchema, paramName, methodPaths);
    }
    methodParamRoots[methodName] = methodParams;
    methodParamPaths[methodName] = methodPaths;
    methodParamStrictRoots[methodName] = methodStrictRoots;
  }

  return {
    stateRoots,
    statePaths,
    stateStrictRoots,
    paramRoots,
    paramPaths,
    paramStrictRoots,
    methodParamRoots,
    methodParamPaths,
    methodParamStrictRoots,
    computedRoots: new Set(Object.keys(schema.computed ?? {})),
    dsRoots: new Set(Object.keys(schema.dataSources ?? {})),
    methodNames: new Set(Object.keys(schema.methods ?? {})),
  };
}

function buildActionSchemaRoots(
  schema: PageSchema,
  methodKey: string | undefined,
  schemaContext: ActionSchemaContext = {},
): Record<string, ContextValueSchema> {
  const stateProperties: Record<string, ContextValueSchema> = {};
  for (const [key, def] of Object.entries(schema.state ?? {})) {
    const fieldDef = def as StateFieldDef | undefined;
    stateProperties[key] = mergeContextValueSchema(
      fieldDef?.schema,
      inferContextSchemaFromType(fieldDef?.type, fieldDef?.default),
    );
  }

  const paramProperties: Record<string, ContextValueSchema> = {};
  for (const [key, value] of Object.entries(schema.params ?? {})) {
    paramProperties[key] = mergeContextValueSchema(
      schema.paramsSchema?.[key],
      inferContextValueSchemaFromValue(value, { type: 'default-value', id: key }),
    );
  }
  for (const [key, value] of Object.entries(schema.paramsSchema ?? {})) {
    paramProperties[key] = mergeContextValueSchema(value, paramProperties[key]);
  }
  if (methodKey) {
    const methodDef = schema.methods?.[methodKey];
    for (const paramName of methodDef?.params ?? []) {
      const key = paramName.trim();
      if (key && !paramProperties[key]) {
        paramProperties[key] = createAnyContextSchema('method parameter');
      }
    }
    for (const [key, value] of Object.entries(methodDef?.paramSchema ?? {})) {
      paramProperties[key] = mergeContextValueSchema(value, paramProperties[key]);
    }
  }

  const datasourceProperties: Record<string, ContextValueSchema> = Object.fromEntries(
    Object.keys(schema.dataSources ?? {}).map((key) => [
      key,
      createObjectContextSchema(
        {
          data: createAnyContextSchema('datasource data'),
          loading: { kind: 'boolean' },
          error: createAnyContextSchema('datasource error'),
        },
        { allowUnknownChildren: true },
      ),
    ]),
  );

  return {
    state: createObjectContextSchema(stateProperties),
    params: createObjectContextSchema(paramProperties),
    computed: createObjectContextSchema(
      Object.fromEntries(
        Object.keys(schema.computed ?? {}).map((key) => [key, createAnyContextSchema('computed')]),
      ),
      { allowUnknownChildren: true },
    ),
    ds: createObjectContextSchema(datasourceProperties, { allowUnknownChildren: true }),
    ...(schemaContext.extraRoots ?? {}),
  };
}

async function resolveSchemaRecordRefs(
  record: Record<string, ContextValueSchema> | undefined,
  resolver: ContextSchemaTypeResolver | undefined,
): Promise<Record<string, ContextValueSchema> | undefined> {
  if (!record) {
    return undefined;
  }
  const entries = await Promise.all(
    Object.entries(record).map(
      async ([key, value]) => [key, await resolveContextSchemaWithRefs(value, resolver)] as const,
    ),
  );
  return Object.fromEntries(
    entries.filter((entry): entry is readonly [string, ContextValueSchema] => Boolean(entry[1])),
  );
}

async function resolvePageSchemaContextRefs(
  schema: PageSchema,
  resolver: ContextSchemaTypeResolver | undefined,
): Promise<PageSchema> {
  if (!resolver) {
    return schema;
  }
  const state = Object.fromEntries(
    await Promise.all(
      Object.entries(schema.state ?? {}).map(async ([key, value]) => {
        const fieldDef = value as StateFieldDef;
        const nextFieldDef: StateFieldDef = { ...fieldDef };
        if (fieldDef.schema) {
          const resolvedSchema = await resolveContextSchemaWithRefs(fieldDef.schema, resolver);
          if (resolvedSchema) {
            nextFieldDef.schema = resolvedSchema;
          }
        }
        return [key, nextFieldDef] as const;
      }),
    ),
  );
  const paramsSchema = await resolveSchemaRecordRefs(schema.paramsSchema, resolver);
  const methods = Object.fromEntries(
    await Promise.all(
      Object.entries(schema.methods ?? {}).map(
        async ([methodName, methodDef]) =>
          [
            methodName,
            await (async (): Promise<MethodDef> => {
              const nextMethodDef: MethodDef = { ...methodDef };
              if (methodDef.paramSchema) {
                const resolvedParamSchema = await resolveSchemaRecordRefs(
                  methodDef.paramSchema,
                  resolver,
                );
                if (resolvedParamSchema) {
                  nextMethodDef.paramSchema = resolvedParamSchema;
                }
              }
              if (methodDef.returnSchema) {
                const resolvedReturnSchema = await resolveContextSchemaWithRefs(
                  methodDef.returnSchema,
                  resolver,
                );
                if (resolvedReturnSchema) {
                  nextMethodDef.returnSchema = resolvedReturnSchema;
                }
              }
              return nextMethodDef;
            })(),
          ] as const,
      ),
    ),
  );
  return {
    ...schema,
    ...(Object.keys(state).length > 0 ? { state } : {}),
    ...(paramsSchema ? { paramsSchema } : {}),
    ...(Object.keys(methods).length > 0 ? { methods } : {}),
  };
}

function unwrapSimpleExpressionPath(value: unknown): string | undefined {
  if (typeof value !== 'string') {
    return undefined;
  }
  const source = /^\s*\{\{/.test(value) ? getExpressionSource(value) : value.trim();
  return /^[A-Za-z_$][\w$]*(?:\.[A-Za-z_$][\w$]*)*$/.test(source) ? source : undefined;
}

function resolveActionValueSchema(
  value: unknown,
  roots: Record<string, ContextValueSchema>,
): ContextValueSchema | undefined {
  const path = unwrapSimpleExpressionPath(value);
  if (path && roots[path.split('.')[0] ?? '']) {
    const resolved = resolveContextSchemaPath(roots, path);
    return resolved.valid ? resolved.schema : undefined;
  }
  if (isExpressionString(value)) {
    return createAnyContextSchema('complex expression');
  }
  return inferContextValueSchemaFromValue(value);
}

function getStatePathSchema(schema: PageSchema, statePath: string): ContextValueSchema | undefined {
  const roots = buildActionSchemaRoots(schema, undefined);
  const resolved = resolveContextSchemaPath(roots, `state.${statePath}`);
  return resolved.valid ? resolved.schema : undefined;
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
  if (root && statePath.includes('.') && index.stateStrictRoots.has(root)) {
    return false;
  }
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
  if (root && paramPath.includes('.') && index.paramStrictRoots.has(root)) {
    return false;
  }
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
  const methodParamPaths = index.methodParamPaths[methodKey];
  if (methodParamPaths?.has(paramPath)) {
    return true;
  }
  const root = paramPath.split('.')[0];
  const strictRoots = index.methodParamStrictRoots[methodKey];
  if (root && paramPath.includes('.') && strictRoots?.has(root)) {
    return false;
  }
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

function resolveFieldKey(actionSchemaPath: string, schemaPath: string): string | undefined {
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
  const candidate = suffix
    .slice(1)
    .split(/[.[\]]/)[0]
    ?.trim();
  return candidate || undefined;
}

function buildAnchors(
  fileId: string,
  methodKey: string | undefined,
  actionSchemaPath: string | undefined,
  schemaPath: string | undefined,
  fieldKey?: string | undefined,
  nodeId?: string | undefined,
): EditorDiagnosticAnchor | undefined {
  const resolvedActionPath = actionSchemaPath
    ? resolveMethodActionPath(methodKey, actionSchemaPath)
    : undefined;
  const resolvedFieldKey =
    fieldKey ??
    (actionSchemaPath && schemaPath ? resolveFieldKey(actionSchemaPath, schemaPath) : undefined);
  if (!methodKey && !resolvedActionPath && !resolvedFieldKey && !nodeId) {
    return undefined;
  }
  return {
    fileId,
    ...(methodKey ? { methodKey } : {}),
    ...(resolvedActionPath ? { actionPath: resolvedActionPath } : {}),
    ...(resolvedFieldKey ? { fieldKey: resolvedFieldKey } : {}),
    ...(nodeId ? { nodeId } : {}),
  };
}

function addDiagnostic(bucket: Map<string, EditorDiagnostic>, diagnostic: EditorDiagnostic): void {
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
  typeContext?: EditorDiagnostic['typeContext'] | undefined,
  level: EditorDiagnostic['level'] = 'error',
): EditorDiagnostic {
  const id = [context.file.id, code, schemaPath ?? '', reference, scope].join(':');
  return {
    id,
    level,
    code,
    message,
    file: context.file,
    ...(schemaPath ? { schemaPath } : {}),
    ...(anchors ? { anchors } : {}),
    ...(typeContext ? { typeContext } : {}),
    chain: {
      reference,
      scope,
      page,
    },
  };
}

function collectDocumentIdDiagnostics(
  context: DiagnosticProviderContext,
  schema: PageSchema,
  page: string,
  diagnostics: Map<string, EditorDiagnostic>,
): void {
  if (typeof schema.id !== 'string' || schema.id.trim() === '' || schema.id === context.file.id) {
    return;
  }
  addDiagnostic(
    diagnostics,
    createDiagnostic(
      context,
      'page-document-id-mismatch',
      `页面文档 id (${schema.id}) 与真实 fileId (${context.file.id}) 不一致，引用应以真实 fileId 为准。`,
      'schema.id',
      'document',
      page,
      'id',
      { fileId: context.file.id },
      undefined,
      'warning',
    ),
  );
}

function collectPageShapeDiagnostics(
  context: DiagnosticProviderContext,
  schema: PageSchema,
  page: string,
  diagnostics: Map<string, EditorDiagnostic>,
): void {
  const rawSchema = schema as unknown as Record<string, unknown>;
  if (
    'dialogs' in rawSchema &&
    rawSchema.dialogs !== undefined &&
    !Array.isArray(rawSchema.dialogs)
  ) {
    addDiagnostic(
      diagnostics,
      createDiagnostic(
        context,
        'PAGE_DIALOGS_NOT_ARRAY',
        'PageSchema.dialogs 必须是数组，不能使用对象字典；请改为 [{ id, component, props, children }]',
        'dialogs',
        'page',
        page,
        'dialogs',
      ),
    );
  }
}

function collectUnusedContextReferenceDiagnostics(
  context: DiagnosticProviderContext,
  schema: PageSchema,
  page: string,
  diagnostics: Map<string, EditorDiagnostic>,
): void {
  const report = analyzePageContextReferences(schema);
  const targets = [
    {
      kind: 'state',
      code: 'CONTEXT_STATE_UNUSED',
      referencePrefix: 'state',
      scope: 'context:state',
      message: (name: string) => `State is not referenced: ${name}`,
    },
    {
      kind: 'param',
      code: 'CONTEXT_PARAM_UNUSED',
      referencePrefix: 'params',
      scope: 'context:param',
      message: (name: string) => `Page parameter is not referenced: ${name}`,
    },
    {
      kind: 'method',
      code: 'CONTEXT_METHOD_UNUSED',
      referencePrefix: 'methods',
      scope: 'context:method',
      message: (name: string) => `Method is not called: ${name}`,
    },
  ] as const;

  for (const target of targets) {
    for (const name of report.unused[target.kind]) {
      const reference = `${target.referencePrefix}.${name}`;
      addDiagnostic(
        diagnostics,
        createDiagnostic(
          context,
          target.code,
          target.message(name),
          reference,
          target.scope,
          page,
          reference,
          { fileId: context.file.id },
          undefined,
          'warning',
        ),
      );
    }
  }
}

function formatContextTypeRef(typeRef: ContextTypeRef): string {
  return `${typeRef.kind}:${typeRef.id}`;
}

function collectContextTypeRefTargetsFromSchema(
  schema: ContextValueSchema | undefined,
  schemaPath: string,
  reference: string,
  scope: string,
  output: ContextTypeRefDiagnosticTarget[],
): void {
  if (!schema) {
    return;
  }
  if (schema.typeRef) {
    output.push({ schema, schemaPath, reference, scope });
  }
  if (schema.kind === 'object') {
    for (const [key, child] of Object.entries(schema.properties ?? {})) {
      collectContextTypeRefTargetsFromSchema(
        child,
        `${schemaPath}.properties.${key}`,
        `${reference}.${key}`,
        scope,
        output,
      );
    }
  }
  if (schema.kind === 'array' && schema.items) {
    collectContextTypeRefTargetsFromSchema(
      schema.items,
      `${schemaPath}.items`,
      `${reference}.0`,
      scope,
      output,
    );
  }
  for (let index = 0; index < (schema.oneOf ?? []).length; index += 1) {
    collectContextTypeRefTargetsFromSchema(
      schema.oneOf?.[index],
      `${schemaPath}.oneOf[${index}]`,
      reference,
      scope,
      output,
    );
  }
}

function collectPageContextTypeRefTargets(schema: PageSchema): ContextTypeRefDiagnosticTarget[] {
  const output: ContextTypeRefDiagnosticTarget[] = [];
  for (const [key, value] of Object.entries(schema.state ?? {})) {
    collectContextTypeRefTargetsFromSchema(
      (value as StateFieldDef | undefined)?.schema,
      `state.${key}.schema`,
      `state.${key}`,
      'state',
      output,
    );
  }
  for (const [key, value] of Object.entries(schema.paramsSchema ?? {})) {
    collectContextTypeRefTargetsFromSchema(
      value,
      `paramsSchema.${key}`,
      `params.${key}`,
      'params',
      output,
    );
  }
  for (const [methodName, methodDef] of Object.entries(schema.methods ?? {})) {
    for (const [paramName, paramSchema] of Object.entries(methodDef.paramSchema ?? {})) {
      collectContextTypeRefTargetsFromSchema(
        paramSchema,
        `methods.${methodName}.paramSchema.${paramName}`,
        `params.${paramName}`,
        `method:${methodName}`,
        output,
      );
    }
    collectContextTypeRefTargetsFromSchema(
      methodDef.returnSchema,
      `methods.${methodName}.returnSchema`,
      `methods.${methodName}.return`,
      `method:${methodName}`,
      output,
    );
  }
  return output;
}

async function collectContextTypeRefDiagnostics(
  context: DiagnosticProviderContext,
  schema: PageSchema,
  page: string,
  output: Map<string, EditorDiagnostic>,
): Promise<void> {
  if (!context.pluginContext) {
    return;
  }
  const resolver = createEditorContextTypeRegistry(context);
  const seen = new Set<string>();
  for (const target of collectPageContextTypeRefTargets(schema)) {
    const typeRef = target.schema.typeRef;
    if (!typeRef) {
      continue;
    }
    const key = `${target.schemaPath}:${formatContextTypeRef(typeRef)}`;
    if (seen.has(key)) {
      continue;
    }
    seen.add(key);
    const resolved = await readContextTypeRefSnapshot(resolver, typeRef);
    if (!resolved) {
      addDiagnostic(
        output,
        createDiagnostic(
          context,
          'CONTEXT_TYPE_REF_NOT_FOUND',
          `Global context type cannot be resolved: ${formatContextTypeRef(typeRef)}`,
          target.reference,
          target.scope,
          page,
          target.schemaPath,
        ),
      );
      continue;
    }
    for (const missingField of getMissingContextTypeRefFields(resolved, typeRef)) {
      addDiagnostic(
        output,
        createDiagnostic(
          context,
          'CONTEXT_TYPE_REF_FIELD_NOT_FOUND',
          `Global context type field no longer exists: ${missingField}`,
          `${target.reference}.${missingField}`,
          target.scope,
          page,
          target.schemaPath,
        ),
      );
    }
  }
}

function validateReference(
  index: PageReferenceIndex,
  depPath: string,
  methodKey: string | undefined,
  schemaContext: ActionSchemaContext = {},
): boolean {
  const root = depPath.split('.')[0];
  if (root && schemaContext.extraRoots?.[root]) {
    return resolveContextSchemaPath(schemaContext.extraRoots, depPath).valid;
  }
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
  actionSchemaPath: string | undefined,
  methodKey: string | undefined,
  page: string,
  context: DiagnosticProviderContext,
  index: PageReferenceIndex,
  schemaContext: ActionSchemaContext,
  nodeId: string | undefined,
  output: Map<string, EditorDiagnostic>,
): void {
  if (isExpressionString(value)) {
    const deps = extractExpressionDependencies(value);
    for (const dep of deps) {
      if (validateReference(index, dep, methodKey, schemaContext)) {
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
          buildAnchors(context.file.id, methodKey, actionSchemaPath, schemaPath, undefined, nodeId),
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
        schemaContext,
        nodeId,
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
      schemaContext,
      nodeId,
      output,
    );
  }
}

async function walkActionChain(
  chain: ActionChain | undefined,
  scope: string,
  chainPath: string,
  methodKey: string | undefined,
  schema: PageSchema,
  page: string,
  context: DiagnosticProviderContext,
  index: PageReferenceIndex,
  schemaContext: ActionSchemaContext,
  nodeId: string | undefined,
  output: Map<string, EditorDiagnostic>,
): Promise<void> {
  if (!Array.isArray(chain)) {
    return;
  }

  for (let actionIndex = 0; actionIndex < chain.length; actionIndex += 1) {
    const action = chain[actionIndex] as Action | undefined;
    if (!action || typeof action !== 'object') {
      continue;
    }
    const actionPath = `${chainPath}[${actionIndex}]`;
    const actionRoots = buildActionSchemaRoots(schema, methodKey, schemaContext);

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
            buildAnchors(
              context.file.id,
              methodKey,
              actionPath,
              `${actionPath}.key`,
              'key',
              nodeId,
            ),
          ),
        );
      }
      const targetSchema = normalizedKey ? getStatePathSchema(schema, normalizedKey) : undefined;
      const actualSchema = resolveActionValueSchema(action.value, actionRoots);
      const mismatches = collectContextSchemaTypeMismatches(
        actualSchema,
        targetSchema,
        `state.${normalizedKey}`,
      );
      if (normalizedKey && mismatches.length > 0) {
        addDiagnostic(
          output,
          createDiagnostic(
            context,
            'SET_STATE_TYPE_MISMATCH',
            `setState value type does not match state.${normalizedKey}: ${mismatches[0]?.reason ?? 'type mismatch'}`,
            `state.${normalizedKey}`,
            scope,
            page,
            `${actionPath}.value`,
            buildAnchors(
              context.file.id,
              methodKey,
              actionPath,
              `${actionPath}.value`,
              'value',
              nodeId,
            ),
            {
              actual: actualSchema,
              expected: targetSchema,
              sourcePath: `state.${normalizedKey}`,
            },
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
            buildAnchors(
              context.file.id,
              methodKey,
              actionPath,
              `${actionPath}.name`,
              'name',
              nodeId,
            ),
          ),
        );
      }
      const targetMethod = methodName ? schema.methods?.[methodName] : undefined;
      if (targetMethod?.paramSchema) {
        const params = isRecord(action.params) ? action.params : {};
        for (const [paramKey, paramValue] of Object.entries(params)) {
          const expectedSchema = targetMethod.paramSchema[paramKey];
          if (!expectedSchema) {
            addDiagnostic(
              output,
              createDiagnostic(
                context,
                'CALL_METHOD_PARAM_KEY_NOT_FOUND',
                `Method parameter is not declared: ${methodName}.${paramKey}`,
                `methods.${methodName}.paramSchema.${paramKey}`,
                scope,
                page,
                `${actionPath}.params.${paramKey}`,
                buildAnchors(
                  context.file.id,
                  methodKey,
                  actionPath,
                  `${actionPath}.params.${paramKey}`,
                  `params.${paramKey}`,
                  nodeId,
                ),
              ),
            );
            continue;
          }
          const actualSchema = resolveActionValueSchema(paramValue, actionRoots);
          const mismatches = collectContextSchemaTypeMismatches(
            actualSchema,
            expectedSchema,
            paramKey,
          );
          if (mismatches.length > 0) {
            addDiagnostic(
              output,
              createDiagnostic(
                context,
                'CALL_METHOD_PARAM_TYPE_MISMATCH',
                `Method parameter type mismatch: ${methodName}.${paramKey}`,
                `methods.${methodName}.paramSchema.${paramKey}`,
                scope,
                page,
                `${actionPath}.params.${paramKey}`,
                buildAnchors(
                  context.file.id,
                  methodKey,
                  actionPath,
                  `${actionPath}.params.${paramKey}`,
                  `params.${paramKey}`,
                  nodeId,
                ),
                {
                  actual: actualSchema,
                  expected: expectedSchema,
                  sourcePath: `methods.${methodName}.paramSchema.${paramKey}`,
                },
              ),
            );
          }
        }
        for (const [paramKey, expectedSchema] of Object.entries(targetMethod.paramSchema)) {
          if (expectedSchema.required && !(paramKey in params)) {
            addDiagnostic(
              output,
              createDiagnostic(
                context,
                'CALL_METHOD_REQUIRED_PARAM_MISSING',
                `Required method parameter is missing: ${methodName}.${paramKey}`,
                `methods.${methodName}.paramSchema.${paramKey}`,
                scope,
                page,
                `${actionPath}.params`,
                buildAnchors(
                  context.file.id,
                  methodKey,
                  actionPath,
                  `${actionPath}.params`,
                  'params',
                  nodeId,
                ),
                { expected: expectedSchema },
              ),
            );
          }
        }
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
              nodeId,
            ),
          ),
        );
      }
    }

    let gatewayOutputSchema: ContextValueSchema | undefined;
    if (action.type === 'callGateway') {
      const gatewayFileId =
        typeof action.gatewayFileId === 'string' ? action.gatewayFileId.trim() : '';
      const actionMethod = normalizeGatewayHttpMethod(action.method);
      if (hasProvidedActionValue(action.method) && !actionMethod) {
        addDiagnostic(
          output,
          createDiagnostic(
            context,
            'CALLGATEWAY_METHOD_INVALID',
            `Unsupported Gateway HTTP method: ${String(action.method)}`,
            'callGateway.method',
            scope,
            page,
            `${actionPath}.method`,
            buildAnchors(
              context.file.id,
              methodKey,
              actionPath,
              `${actionPath}.method`,
              'method',
              nodeId,
            ),
          ),
        );
      }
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
              nodeId,
            ),
          ),
        );
      } else {
        const gatewayPath = `gateway.${gatewayFileId}`;
        const filesystem = context.pluginContext
          ? getPluginStorageAccess(context.pluginContext).filesystem
          : undefined;
        if (
          !isExpressionString(gatewayFileId) &&
          !(filesystem?.queryFileOptions?.('api') ?? []).some(
            (opt) =>
              opt.rawValue === gatewayFileId ||
              opt.path === gatewayFileId ||
              opt.path === gatewayPath,
          )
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
                nodeId,
              ),
            ),
          );
        }
        const gatewaySchema = await resolveGatewaySchema(context, gatewayFileId);
        gatewayOutputSchema = gatewaySchema?.outputSchema;
        const effectiveMethod = actionMethod ?? gatewaySchema?.httpMethod;
        const hasData = hasProvidedActionValue(action.data);
        if (
          gatewaySchema?.httpMethod &&
          actionMethod &&
          gatewaySchema.httpMethod !== actionMethod
        ) {
          addDiagnostic(
            output,
            createDiagnostic(
              context,
              'CALLGATEWAY_METHOD_MISMATCH',
              `Gateway method mismatch: action uses ${actionMethod}, file uses ${gatewaySchema.httpMethod}`,
              `gateway.${gatewayFileId}.method`,
              scope,
              page,
              `${actionPath}.method`,
              buildAnchors(
                context.file.id,
                methodKey,
                actionPath,
                `${actionPath}.method`,
                'method',
                nodeId,
              ),
              { sourceFileId: gatewaySchema.fileId },
              'warning',
            ),
          );
        }
        if ((effectiveMethod === 'GET' || effectiveMethod === 'DELETE') && hasData) {
          addDiagnostic(
            output,
            createDiagnostic(
              context,
              'CALLGATEWAY_BODY_IGNORED',
              `${effectiveMethod} Gateway requests do not send request body data`,
              `gateway.${gatewayFileId}.data`,
              scope,
              page,
              `${actionPath}.data`,
              buildAnchors(
                context.file.id,
                methodKey,
                actionPath,
                `${actionPath}.data`,
                'data',
                nodeId,
              ),
              gatewaySchema ? { sourceFileId: gatewaySchema.fileId } : undefined,
              'warning',
            ),
          );
        }
        if (
          (effectiveMethod === 'POST' || effectiveMethod === 'PUT') &&
          gatewaySchema &&
          gatewaySchema.requestBodyType !== 'file' &&
          !hasData
        ) {
          addDiagnostic(
            output,
            createDiagnostic(
              context,
              'CALLGATEWAY_BODY_MISSING',
              `${effectiveMethod} Gateway requests should provide request body data`,
              `gateway.${gatewayFileId}.data`,
              scope,
              page,
              `${actionPath}.data`,
              buildAnchors(
                context.file.id,
                methodKey,
                actionPath,
                `${actionPath}.data`,
                'data',
                nodeId,
              ),
              gatewaySchema ? { sourceFileId: gatewaySchema.fileId } : undefined,
              'warning',
            ),
          );
        }
        if (gatewaySchema) {
          const params = isRecord(action.params) ? action.params : {};
          for (const [paramKey, paramValue] of Object.entries(params)) {
            const expectedSchema = gatewaySchema.inputSchema[paramKey];
            if (!expectedSchema) {
              addDiagnostic(
                output,
                createDiagnostic(
                  context,
                  'GATEWAY_PARAM_KEY_NOT_FOUND',
                  `Gateway parameter is not declared: ${paramKey}`,
                  `gateway.${gatewayFileId}.params.${paramKey}`,
                  scope,
                  page,
                  `${actionPath}.params.${paramKey}`,
                  buildAnchors(
                    context.file.id,
                    methodKey,
                    actionPath,
                    `${actionPath}.params.${paramKey}`,
                    `params.${paramKey}`,
                    nodeId,
                  ),
                  { sourceFileId: gatewaySchema.fileId },
                ),
              );
              continue;
            }
            const actualSchema = resolveActionValueSchema(paramValue, actionRoots);
            const mismatches = collectContextSchemaTypeMismatches(
              actualSchema,
              expectedSchema,
              paramKey,
            );
            if (mismatches.length > 0) {
              addDiagnostic(
                output,
                createDiagnostic(
                  context,
                  'GATEWAY_PARAM_TYPE_MISMATCH',
                  `Gateway parameter type mismatch: ${paramKey}`,
                  `gateway.${gatewayFileId}.params.${paramKey}`,
                  scope,
                  page,
                  `${actionPath}.params.${paramKey}`,
                  buildAnchors(
                    context.file.id,
                    methodKey,
                    actionPath,
                    `${actionPath}.params.${paramKey}`,
                    `params.${paramKey}`,
                    nodeId,
                  ),
                  {
                    actual: actualSchema,
                    expected: expectedSchema,
                    sourceFileId: gatewaySchema.fileId,
                    sourcePath: `params.${paramKey}`,
                  },
                ),
              );
            }
          }
          for (const [paramKey, expectedSchema] of Object.entries(gatewaySchema.inputSchema)) {
            if (expectedSchema.required && !(paramKey in params)) {
              addDiagnostic(
                output,
                createDiagnostic(
                  context,
                  'GATEWAY_REQUIRED_PARAM_MISSING',
                  `Required Gateway parameter is missing: ${paramKey}`,
                  `gateway.${gatewayFileId}.params.${paramKey}`,
                  scope,
                  page,
                  `${actionPath}.params`,
                  buildAnchors(
                    context.file.id,
                    methodKey,
                    actionPath,
                    `${actionPath}.params`,
                    'params',
                    nodeId,
                  ),
                  {
                    expected: expectedSchema,
                    sourceFileId: gatewaySchema.fileId,
                    sourcePath: `params.${paramKey}`,
                  },
                ),
              );
            }
          }
        }
      }
    }

    let loopItemSchema: ContextValueSchema | undefined;
    if (action.type === 'loop') {
      const dataSchema = resolveActionValueSchema(action.data, actionRoots);
      const expected = createArrayContextSchema(createAnyContextSchema());
      const mismatches = collectContextSchemaTypeMismatches(dataSchema, expected, 'loop.data');
      if (mismatches.length > 0) {
        addDiagnostic(
          output,
          createDiagnostic(
            context,
            'LOOP_DATA_TYPE_MISMATCH',
            `Loop data must be an array: ${mismatches[0]?.reason ?? 'type mismatch'}`,
            'loop.data',
            scope,
            page,
            `${actionPath}.data`,
            buildAnchors(
              context.file.id,
              methodKey,
              actionPath,
              `${actionPath}.data`,
              'data',
              nodeId,
            ),
            {
              actual: dataSchema,
              expected,
            },
          ),
        );
      }
      loopItemSchema = dataSchema?.kind === 'array' ? dataSchema.items : undefined;
    }

    const subChainDefs = ACTION_CONTRACTS[action.type]?.subChains ?? [];
    const actionForExpressionScan = { ...(action as unknown as Record<string, unknown>) };
    for (const subChainDef of subChainDefs) {
      delete actionForExpressionScan[subChainDef.name];
    }

    scanExpressions(
      actionForExpressionScan,
      scope,
      actionPath,
      actionPath,
      methodKey,
      page,
      context,
      index,
      schemaContext,
      nodeId,
      output,
    );

    for (const subChainDef of subChainDefs) {
      const subChainName = subChainDef.name;
      const actionRecord = action as unknown as Record<string, unknown>;
      const nestedChain = actionRecord[subChainName] as ActionChain | undefined;
      const nestedExtraRoots: Record<string, ContextValueSchema> = {
        ...(schemaContext.extraRoots ?? {}),
      };
      if (action.type === 'callGateway' && subChainName === 'onSuccess' && gatewayOutputSchema) {
        nestedExtraRoots.response = gatewayOutputSchema;
      }
      if (action.type === 'loop' && subChainName === 'body') {
        const itemKey =
          typeof action.itemKey === 'string' && action.itemKey.trim()
            ? action.itemKey.trim()
            : 'item';
        const indexKey =
          typeof action.indexKey === 'string' && action.indexKey.trim()
            ? action.indexKey.trim()
            : 'index';
        nestedExtraRoots[itemKey] = loopItemSchema ?? createAnyContextSchema('loop item');
        nestedExtraRoots[indexKey] = { kind: 'number' };
      }
      await walkActionChain(
        nestedChain,
        `${scope}/${subChainName}`,
        `${actionPath}.${subChainName}`,
        methodKey,
        schema,
        page,
        context,
        index,
        { extraRoots: nestedExtraRoots },
        nodeId,
        output,
      );
    }
  }
}

/** Convert a diagnostic schema path (bracket notation) to the nearest tree node id
 * (dot notation) that exists in the outline tree built by buildEditorTree.
 *
 * The outline tree only contains nodes reachable via:
 *   body.N / dialogs.N  +  .children.N chains
 *
 * Nodes nested inside .columns, .slots, .render, .editRender, .errorBoundary
 * are NOT represented in the tree, so we strip those segments and bubble up
 * to the nearest visible ancestor.
 *
 * Examples:
 *   "body[0]"                                          → "body.0"
 *   "body[0].children[1]"                              → "body.0.children.1"
 *   "body[0].children[1].columns[0].render.children[1]"→ "body.0.children.1"
 *   "body[0].slots.header[0]"                          → "body.0"
 */
function toTreeNodeId(schemaPath: string): string {
  // First, normalize bracket notation to dot notation
  const dotPath = schemaPath.replace(/\[(\d+)\]/g, '.$1');

  // Split and reconstruct keeping only tree-visible segments:
  // The tree structure is: (body|dialogs).N[.children.N]*
  const tokens = dotPath.split('.');
  const result: string[] = [];

  let i = 0;
  // First segment must be 'body' or 'dialogs'
  if (i < tokens.length && (tokens[i] === 'body' || tokens[i] === 'dialogs')) {
    result.push(tokens[i]!);
    i += 1;
    // Next must be an array index
    if (i < tokens.length && /^\d+$/.test(tokens[i]!)) {
      result.push(tokens[i]!);
      i += 1;
    }
  }

  // Then we only continue through .children.N segments
  while (i + 1 < tokens.length && tokens[i] === 'children' && /^\d+$/.test(tokens[i + 1]!)) {
    result.push('children', tokens[i + 1]!);
    i += 2;
  }

  return result.join('.');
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
      walkSchemaNodes(toSchemaNodeInput(slotValue), `${basePath}.slots.${slotName}`, visitor);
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

export async function collectPageSchemaDiagnostics(
  context: DiagnosticProviderContext,
): Promise<EditorDiagnostic[]> {
  const isPageSchemaFile = context.file.type === 'page' || context.file.type === 'mobile';
  if (!isPageSchemaFile || !isPageSchema(context.content)) {
    return [];
  }
  const isMobileFile = context.file.type === 'mobile';

  const rawSchema = context.content;
  const page = buildPageLabel(rawSchema, context);
  const typeResolver = context.pluginContext ? createEditorContextTypeRegistry(context) : undefined;
  const schema = await resolvePageSchemaContextRefs(rawSchema, typeResolver);
  const referenceIndex = buildReferenceIndex(schema);
  const diagnostics = new Map<string, EditorDiagnostic>();

  collectPageShapeDiagnostics(context, rawSchema, page, diagnostics);
  collectDocumentIdDiagnostics(context, schema, page, diagnostics);
  collectUnusedContextReferenceDiagnostics(context, schema, page, diagnostics);
  await collectContextTypeRefDiagnostics(context, rawSchema, page, diagnostics);

  for (const [methodName, methodDef] of Object.entries(schema.methods ?? {})) {
    await walkActionChain(
      methodDef.body,
      `method:${methodName}`,
      `methods.${methodName}.body`,
      methodName,
      schema,
      page,
      context,
      referenceIndex,
      {},
      undefined,
      diagnostics,
    );
  }

  for (const lifecycleName of ['onLoad', 'onMount', 'onShow', 'onUnmount'] as const) {
    if (schema.lifecycleMeta?.[lifecycleName]?.enabled === false) {
      continue;
    }
    const chain = schema.lifecycle?.[lifecycleName];
    await walkActionChain(
      chain,
      `lifecycle:${lifecycleName}`,
      `lifecycle.${lifecycleName}`,
      undefined,
      schema,
      page,
      context,
      referenceIndex,
      {},
      undefined,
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
          buildAnchors(
            context.file.id,
            undefined,
            undefined,
            `${basePath}.methodName`,
            undefined,
            undefined, // No UI node mapping directly for watcher methods
          ),
        ),
      );
    }

    await walkActionChain(
      watcher.handler,
      scope,
      `${basePath}.handler`,
      undefined,
      schema,
      page,
      context,
      referenceIndex,
      {},
      undefined,
      diagnostics,
    );
  }

  const bodyEventWalks: Promise<void>[] = [];
  walkSchemaNodes(schema.body, 'body', (node, nodePath) => {
    const events = node.events;
    if (!events || !isRecord(events)) {
      return;
    }
    const treeId = toTreeNodeId(nodePath);
    for (const [eventName, actionChain] of Object.entries(events)) {
      if (node.eventMeta?.[eventName]?.enabled === false) {
        continue;
      }
      bodyEventWalks.push(
        walkActionChain(
          actionChain as ActionChain,
          `event:${node.component}#${eventName}`,
          `${nodePath}.events.${eventName}`,
          undefined,
          schema,
          page,
          context,
          referenceIndex,
          {},
          treeId,
          diagnostics,
        ),
      );
    }
  });
  await Promise.all(bodyEventWalks);

  const dialogEventWalks: Promise<void>[] = [];
  walkSchemaNodes(schema.dialogs, 'dialogs', (node, nodePath) => {
    const events = node.events;
    if (!events || !isRecord(events)) {
      return;
    }
    const treeId = toTreeNodeId(nodePath);
    for (const [eventName, actionChain] of Object.entries(events)) {
      if (node.eventMeta?.[eventName]?.enabled === false) {
        continue;
      }
      dialogEventWalks.push(
        walkActionChain(
          actionChain as ActionChain,
          `event:${node.component}#${eventName}`,
          `${nodePath}.events.${eventName}`,
          undefined,
          schema,
          page,
          context,
          referenceIndex,
          {},
          treeId,
          diagnostics,
        ),
      );
    }
  });
  await Promise.all(dialogEventWalks);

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

  for (const diagnostic of collectComponentBindingDiagnostics(
    schema,
    context.componentBindingRules ?? [],
    isMobileFile ? mobileBuiltinContracts : builtinContracts,
  )) {
    addDiagnostic(
      diagnostics,
      createDiagnostic(
        context,
        diagnostic.code,
        diagnostic.message,
        diagnostic.fieldKey ?? diagnostic.nodePath,
        `component:${diagnostic.nodePath}`,
        page,
        diagnostic.nodePath,
        buildAnchors(
          context.file.id,
          undefined,
          undefined,
          diagnostic.nodePath,
          diagnostic.fieldKey,
          toTreeNodeId(diagnostic.nodePath),
        ),
        {
          actual: diagnostic.actual,
          expected: diagnostic.expected,
        },
        diagnostic.level,
      ),
    );
  }

  return [...diagnostics.values()].sort((left, right) => left.id.localeCompare(right.id));
}

export const pageSchemaDiagnosticProvider: DiagnosticProviderContribution = {
  id: PAGE_SCHEMA_DIAGNOSTIC_PROVIDER_ID,
  order: 10,
  fileTypes: ['page', 'mobile'],
  provide: (context) => collectPageSchemaDiagnostics(context),
};
