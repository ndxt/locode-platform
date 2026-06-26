import type {
  Action,
  ActionChain,
  ContextValueSchema,
  GatewayHttpMethod,
  PageSchema,
  SchemaNode,
} from '@shenbi/schema';
import type { DiagnosticProviderContext } from '@shenbi/editor-plugin-api';
import { isExpressionString } from '@shenbi/schema';

export interface GatewaySchemaInfo {
  fileId: string;
  fileName: string;
  httpMethod?: GatewayHttpMethod | undefined;
  taskType?: string | undefined;
  requestBodyType?: string | undefined;
  routeUrl?: string | undefined;
  inputSchema: Record<string, ContextValueSchema>;
  outputSchema?: ContextValueSchema | undefined;
}

const RESOLVE_GATEWAY_SCHEMA_COMMAND_ID = 'locode.schema.resolveGatewaySchema';
const gatewaySchemaCache = new Map<string, Promise<GatewaySchemaInfo | undefined>>();

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function isContextValueSchema(value: unknown): value is ContextValueSchema {
  return Boolean(
    value && typeof value === 'object' && typeof (value as { kind?: unknown }).kind === 'string',
  );
}

function normalizeGatewayHttpMethod(value: unknown): GatewayHttpMethod | undefined {
  const method = typeof value === 'string' ? value.trim().toUpperCase() : '';
  return method === 'GET' || method === 'POST' || method === 'PUT' || method === 'DELETE'
    ? method
    : undefined;
}

function toSchemaNodeInput(value: unknown): SchemaNode | SchemaNode[] | undefined {
  if (Array.isArray(value)) {
    return value.filter(
      (item): item is SchemaNode => isRecord(item) && typeof item.component === 'string',
    );
  }
  return isRecord(value) && typeof value.component === 'string' ? (value as SchemaNode) : undefined;
}

function normalizeGatewaySchemaInfo(
  value: unknown,
  fallbackFileId: string,
): GatewaySchemaInfo | undefined {
  if (!isRecord(value) || !isRecord(value.inputSchema)) {
    return undefined;
  }
  const inputSchema = Object.fromEntries(
    Object.entries(value.inputSchema).filter(
      (entry): entry is [string, ContextValueSchema] =>
        typeof entry[0] === 'string' && isContextValueSchema(entry[1]),
    ),
  );
  const httpMethod = normalizeGatewayHttpMethod(value.httpMethod);
  return {
    fileId: typeof value.fileId === 'string' && value.fileId.trim() ? value.fileId : fallbackFileId,
    fileName:
      typeof value.fileName === 'string' && value.fileName.trim() ? value.fileName : fallbackFileId,
    ...(httpMethod ? { httpMethod } : {}),
    ...(typeof value.taskType === 'string' && value.taskType.trim()
      ? { taskType: value.taskType.trim() }
      : {}),
    ...(typeof value.requestBodyType === 'string' && value.requestBodyType.trim()
      ? { requestBodyType: value.requestBodyType.trim() }
      : {}),
    ...(typeof value.routeUrl === 'string' && value.routeUrl.trim()
      ? { routeUrl: value.routeUrl.trim() }
      : {}),
    inputSchema,
    ...(isContextValueSchema(value.outputSchema) ? { outputSchema: value.outputSchema } : {}),
  };
}

export async function resolveGatewaySchema(
  context: DiagnosticProviderContext,
  gatewayFileId: string,
): Promise<GatewaySchemaInfo | undefined> {
  const fileId = gatewayFileId.trim();
  if (!fileId || isExpressionString(fileId)) {
    return undefined;
  }
  const cached = gatewaySchemaCache.get(fileId);
  if (cached) {
    return cached;
  }
  const execute = context.pluginContext?.commands?.execute;
  if (!execute) {
    return undefined;
  }
  const request = Promise.resolve()
    .then(() => execute(RESOLVE_GATEWAY_SCHEMA_COMMAND_ID, { fileId }))
    .then((result) => normalizeGatewaySchemaInfo(result, fileId))
    .catch(() => undefined);
  gatewaySchemaCache.set(fileId, request);
  return request;
}

export function invalidateGatewaySchema(fileId?: string | undefined): void {
  if (!fileId) {
    gatewaySchemaCache.clear();
    return;
  }
  gatewaySchemaCache.delete(fileId);
}

export class DiagnosticScheduler {
  private readonly pageGatewayDependencies = new Map<string, Set<string>>();

  updatePageDependencies(pageFileId: string, schema: PageSchema): void {
    this.pageGatewayDependencies.set(pageFileId, new Set(extractPageGatewayDependencies(schema)));
  }

  removePage(pageFileId: string): void {
    this.pageGatewayDependencies.delete(pageFileId);
  }

  invalidateSavedFile(fileId: string, fileType: string): string[] {
    if (fileType === 'api') {
      invalidateGatewaySchema(fileId);
      return this.getPagesReferencingGateway(fileId);
    }
    if (fileType === 'page' || fileType === 'mobile') {
      return [fileId];
    }
    return [];
  }

  getPagesReferencingGateway(gatewayFileId: string): string[] {
    const output: string[] = [];
    for (const [pageFileId, dependencies] of this.pageGatewayDependencies.entries()) {
      if (dependencies.has(gatewayFileId)) {
        output.push(pageFileId);
      }
    }
    return output;
  }
}

function visitActions(chain: ActionChain | undefined, visitor: (action: Action) => void): void {
  if (!Array.isArray(chain)) {
    return;
  }
  for (const action of chain) {
    if (!action || typeof action !== 'object') {
      continue;
    }
    visitor(action);
    for (const value of Object.values(action as unknown as Record<string, unknown>)) {
      if (Array.isArray(value)) {
        visitActions(value as ActionChain, visitor);
      }
    }
  }
}

function visitNodes(
  input: SchemaNode | SchemaNode[] | undefined,
  visitor: (node: SchemaNode) => void,
): void {
  if (!input) {
    return;
  }
  if (Array.isArray(input)) {
    for (const item of input) {
      visitNodes(item, visitor);
    }
    return;
  }
  visitor(input);
  visitNodes(toSchemaNodeInput(input.children), visitor);
  for (const slotValue of Object.values(input.slots ?? {})) {
    visitNodes(slotValue as SchemaNode | SchemaNode[] | undefined, visitor);
  }
  for (const column of input.columns ?? []) {
    visitNodes(column?.render as SchemaNode | SchemaNode[] | undefined, visitor);
    visitNodes(column?.editRender as SchemaNode | SchemaNode[] | undefined, visitor);
  }
}

export function extractPageGatewayDependencies(schema: PageSchema): string[] {
  const output = new Set<string>();
  const collect = (chain: ActionChain | undefined) => {
    visitActions(chain, (action) => {
      if (action.type !== 'callGateway' || typeof action.gatewayFileId !== 'string') {
        return;
      }
      const fileId = action.gatewayFileId.trim();
      if (fileId && !isExpressionString(fileId)) {
        output.add(fileId);
      }
    });
  };

  for (const method of Object.values(schema.methods ?? {})) {
    collect(method.body);
  }
  for (const lifecycleName of ['onLoad', 'onMount', 'onShow', 'onUnmount'] as const) {
    if (schema.lifecycleMeta?.[lifecycleName]?.enabled === false) {
      continue;
    }
    collect(schema.lifecycle?.[lifecycleName]);
  }
  for (const watcher of schema.watchers ?? []) {
    collect(watcher.handler);
  }
  visitNodes(schema.body, (node) => {
    for (const [eventName, chain] of Object.entries(node.events ?? {})) {
      if (node.eventMeta?.[eventName]?.enabled === false) {
        continue;
      }
      collect(chain as ActionChain);
    }
  });
  visitNodes(schema.dialogs, (node) => {
    for (const [eventName, chain] of Object.entries(node.events ?? {})) {
      if (node.eventMeta?.[eventName]?.enabled === false) {
        continue;
      }
      collect(chain as ActionChain);
    }
  });

  return [...output];
}
