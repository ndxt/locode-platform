import type { ContextValueSchema, GatewayHttpMethod } from '@shenbi/schema';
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
