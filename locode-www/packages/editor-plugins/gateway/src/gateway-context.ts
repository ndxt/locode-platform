import type { GatewayDocumentSchema, GatewayNodeKind } from './types';
import { buildGatewayOutlineProjection } from './gateway-outline';
import {
  cloneContextValueSchema,
  createAnyContextSchema,
  createArrayContextSchema,
  createObjectContextSchema,
  inferContextValueSchemaFromValue,
  isContextSchemaPathValid,
  mergeContextValueSchema,
  resolveContextSchemaPath,
  type ContextValueSchema,
  type ContextValueSchemaKind,
} from '@shenbi/schema';

export type GatewayContextSchemaKind = ContextValueSchemaKind;
export type GatewayContextSchema = ContextValueSchema;

export interface GatewayContextGroup {
  id: string;
  title: string;
  subtitle?: string | undefined;
  nodeId?: string | undefined;
  schema: GatewayContextSchema;
}

export interface GatewayContextProjection {
  fixedGroups: GatewayContextGroup[];
  nodeGroups: GatewayContextGroup[];
  orphanGroups: GatewayContextGroup[];
  schemaRoots: Record<string, GatewayContextSchema>;
  orderedNodeIds: string[];
  orphanNodeIds: string[];
}

export interface GatewayContextProjectionOptions {
  nodeSchemas?: Record<string, GatewayContextSchema> | undefined;
}

export interface GatewayVariableSourceOption {
  value: string;
  label: string;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function anySchema(description?: string): GatewayContextSchema {
  return createAnyContextSchema(description);
}

function objectSchema(
  properties: Record<string, GatewayContextSchema>,
  options: Partial<GatewayContextSchema> = {},
): GatewayContextSchema {
  return createObjectContextSchema(properties, options);
}

function arraySchema(
  items: GatewayContextSchema,
  options: Partial<GatewayContextSchema> = {},
): GatewayContextSchema {
  return createArrayContextSchema(items, options);
}

interface GatewayReservedVariableEntry extends GatewayVariableSourceOption {
  schema: GatewayContextSchema;
}

function inferSchemaFromValue(value: unknown): GatewayContextSchema {
  return inferContextValueSchemaFromValue(value);
}

function createSessionUserSchema(): GatewayContextSchema {
  return objectSchema(
    {
      userCode: { kind: 'string', required: true },
      userName: { kind: 'string' },
      loginName: { kind: 'string' },
      englishName: { kind: 'string' },
      userType: { kind: 'string' },
      userStatus: { kind: 'string' },
      phoneNumber: { kind: 'string' },
      emailId: { kind: 'string' },
      userTag: { kind: 'string' },
    },
    { allowUnknownChildren: true },
  );
}

function createSessionLoginSchema(): GatewayContextSchema {
  return objectSchema(
    {
      userCode: { kind: 'string', required: true },
      loginSource: { kind: 'string' },
      loginType: { kind: 'string' },
      loginTime: { kind: 'string' },
      authLevel: { kind: 'number' },
      autoLogin: { kind: 'boolean' },
      loginIp: { kind: 'string' },
      applicationId: { kind: 'string' },
      topUnit: { kind: 'string' },
    },
    { allowUnknownChildren: true },
  );
}

function createRequestObjectSchema(description: string): GatewayContextSchema {
  return objectSchema(
    {},
    {
      allowUnknownChildren: true,
      description,
    },
  );
}

function createReservedVariableEntries(
  document: GatewayDocumentSchema,
): GatewayReservedVariableEntry[] {
  return [
    {
      value: '__request_body',
      label: '请求体',
      schema: createRequestObjectSchema('请求体'),
    },
    {
      value: '__request_file',
      label: '上传文件',
      schema: anySchema('上传文件'),
    },
    {
      value: '__request_params',
      label: '请求参数',
      schema: createParamsContextSchema(document),
    },
    {
      value: '__request_url_params',
      label: 'URL 参数',
      schema: createRequestObjectSchema('URL 参数'),
    },
    {
      value: '__request_cookies',
      label: '请求 Cookies',
      schema: createRequestObjectSchema('请求 Cookies'),
    },
    {
      value: '__request_headers',
      label: '请求 Headers',
      schema: createRequestObjectSchema('请求 Headers'),
    },
    {
      value: '__session_user',
      label: '会话用户',
      schema: createSessionUserSchema(),
    },
    {
      value: '__session_login',
      label: '登录信息',
      schema: createSessionLoginSchema(),
    },
    {
      value: '__last_return',
      label: '上一节点响应',
      schema: anySchema('上一节点响应'),
    },
    {
      value: '__last_error',
      label: '上一错误响应',
      schema: anySchema('上一错误响应'),
    },
  ];
}

function tryParseJsonSchema(source: unknown): GatewayContextSchema {
  if (isRecord(source) || Array.isArray(source)) {
    return inferSchemaFromValue(source);
  }
  if (typeof source !== 'string' || !source.trim()) {
    return anySchema();
  }

  try {
    return inferSchemaFromValue(JSON.parse(source));
  } catch {
    return anySchema('无法静态解析的 JSON/模板文本');
  }
}

function unwrapReferenceValue(value: unknown): string | undefined {
  const normalize = (raw: string): string | undefined => {
    const trimmed = raw.trim();
    if (!trimmed) {
      return undefined;
    }
    const expressionMatch = trimmed.match(/^\{\{\s*([\w$.]+)\s*\}\}$/);
    return expressionMatch?.[1]?.trim() || trimmed;
  };
  if (isRecord(value) && typeof value.value === 'string' && value.value.trim()) {
    return normalize(value.value);
  }
  if (typeof value === 'string' && value.trim()) {
    return normalize(value);
  }
  return undefined;
}

function cloneSchema(schema: GatewayContextSchema): GatewayContextSchema {
  return cloneContextValueSchema(schema);
}

function resolveRootSchema(
  roots: Record<string, GatewayContextSchema>,
  reference: unknown,
): GatewayContextSchema | undefined {
  const raw = unwrapReferenceValue(reference);
  if (!raw) {
    return undefined;
  }
  const resolved = resolveContextSchemaPath(roots, raw);
  return resolved.valid && resolved.schema ? cloneSchema(resolved.schema) : undefined;
}

function addObjectProperty(
  schema: GatewayContextSchema,
  fieldName: string,
  fieldSchema: GatewayContextSchema,
) {
  if (schema.kind === 'object') {
    schema.properties = {
      ...(schema.properties ?? {}),
      [fieldName]: fieldSchema,
    };
    return;
  }
  if (schema.kind === 'array' && schema.items?.kind === 'object') {
    schema.items.properties = {
      ...(schema.items.properties ?? {}),
      [fieldName]: fieldSchema,
    };
  }
}

function inferNodeSchema(
  node: GatewayDocumentSchema['nodes'][number],
  roots: Record<string, GatewayContextSchema>,
  options: GatewayContextProjectionOptions = {},
): GatewayContextSchema {
  const config = isRecord(node.config) ? node.config : {};

  switch (node.kind as GatewayNodeKind) {
    case 'query': {
      const resolvedSchema = options.nodeSchemas?.[node.id];
      if (resolvedSchema) {
        const rowSchema =
          resolvedSchema.kind === 'array'
            ? (resolvedSchema.items ?? anySchema('元数据记录'))
            : resolvedSchema;
        return config.queryType === 'list'
          ? arraySchema(cloneSchema(rowSchema), {
              source: resolvedSchema.source,
              description: resolvedSchema.description ?? '元数据记录列表',
            })
          : cloneSchema(rowSchema);
      }
      return config.queryType === 'list'
        ? arraySchema(objectSchema({}, { allowUnknownChildren: true, description: '元数据记录' }))
        : objectSchema({}, { allowUnknownChildren: true, description: '元数据记录' });
    }
    case 'sql-query':
      return arraySchema(
        objectSchema({}, { allowUnknownChildren: true, description: 'SQL 查询结果' }),
      );
    case 'define-data':
    case 'data-definition':
      return tryParseJsonSchema(config.jsonValue);
    case 'filter': {
      const sourceSchema = resolveRootSchema(roots, config.data);
      return sourceSchema ? cloneSchema(sourceSchema) : arraySchema(anySchema('筛选后的结果'));
    }
    case 'append': {
      const base = resolveRootSchema(roots, config.targetData);
      const schema = base ? cloneSchema(base) : objectSchema({}, { allowUnknownChildren: true });
      const fieldMap = isRecord(config.fieldMap) ? config.fieldMap : {};
      for (const key of Object.keys(fieldMap)) {
        addObjectProperty(schema, key, anySchema('追加字段'));
      }
      return schema;
    }
    case 'check': {
      const base = resolveRootSchema(roots, config.targetData);
      const schema = base ? cloneSchema(base) : objectSchema({}, { allowUnknownChildren: true });
      if (
        config.appendResult === true &&
        typeof config.resultFieldName === 'string' &&
        config.resultFieldName.trim()
      ) {
        addObjectProperty(schema, config.resultFieldName.trim(), {
          kind: 'boolean',
          description: '校验结果',
        });
      }
      if (
        config.appendMsg === true &&
        typeof config.msgFieldName === 'string' &&
        config.msgFieldName.trim()
      ) {
        addObjectProperty(schema, config.msgFieldName.trim(), {
          kind: 'string',
          description: '校验消息',
        });
      }
      return schema;
    }
    case 'update':
      return resolveRootSchema(roots, config.data)
        ? cloneSchema(resolveRootSchema(roots, config.data)!)
        : objectSchema({}, { allowUnknownChildren: true, description: '更新结果' });
    case 'http':
    case 'call-module':
      return objectSchema({}, { allowUnknownChildren: true, description: '远程调用结果' });
    case 'script':
      return anySchema('脚本执行结果');
    case 'end':
      return resolveRootSchema(roots, config.returnData) ?? anySchema('接口返回结果');
    case 'start':
      return { kind: 'void', description: '开始节点不产生新的上下文数据' };
    default:
      return anySchema(`${node.label} 结果`);
  }
}

export function getSchemaPathSegments(reference: string): string[] {
  return reference
    .split('.')
    .map((segment) => segment.trim())
    .filter(Boolean);
}

export function isGatewaySchemaPathValid(
  roots: Record<string, GatewayContextSchema>,
  reference: string,
): boolean {
  return isContextSchemaPathValid(roots, reference);
}

export function createParamsContextSchema(document: GatewayDocumentSchema): GatewayContextSchema {
  const inferredParamsSchema = inferContextValueSchemaFromValue(document.params ?? {}, {
    type: 'default-value',
    id: 'params',
    label: '接口参数',
  });
  const explicitParamsSchema = document.contextSchema?.params
    ? objectSchema(document.contextSchema.params, {
        source: { type: 'manual', id: 'params', label: '接口参数' },
      })
    : undefined;
  return mergeContextValueSchema(explicitParamsSchema, inferredParamsSchema);
}

export function inferGatewayInputSchema(
  document: GatewayDocumentSchema,
): Record<string, GatewayContextSchema> {
  return Object.fromEntries(
    Object.entries(createParamsContextSchema(document).properties ?? {}).map(([key, schema]) => [
      key,
      cloneSchema(schema),
    ]),
  );
}

export function inferGatewayOutputSchema(
  document: GatewayDocumentSchema,
  options: GatewayContextProjectionOptions = {},
): GatewayContextSchema | undefined {
  const projection = buildGatewayContextProjection(document, options);
  const endSchemas = document.nodes
    .filter((node) => node.kind === 'end')
    .map((node) => projection.schemaRoots[node.id])
    .filter((schema): schema is GatewayContextSchema => Boolean(schema))
    .map((schema) => ({
      ...cloneSchema(schema),
      source: schema.source ?? {
        type: 'api-return' as const,
        id: document.id,
        label: document.name,
      },
    }));

  if (endSchemas.length === 0) {
    return undefined;
  }
  if (endSchemas.length === 1) {
    return endSchemas[0];
  }
  return {
    kind: 'any',
    oneOf: endSchemas,
    source: { type: 'api-return', id: document.id, label: document.name },
  };
}

function createFixedGroups(document: GatewayDocumentSchema): GatewayContextGroup[] {
  const paramsSchema = createParamsContextSchema(document);
  return [
    {
      id: 'fixed:params',
      title: '接口参数',
      subtitle: '__request_params / 默认参数',
      schema: paramsSchema,
    },
    {
      id: 'fixed:session',
      title: 'Session 信息',
      subtitle: '__session_user / __session_login',
      schema: objectSchema({
        __session_user: createSessionUserSchema(),
        __session_login: createSessionLoginSchema(),
      }),
    },
    {
      id: 'fixed:request',
      title: '请求上下文',
      subtitle: '__request_body / __request_params / headers',
      schema: objectSchema({
        __request_body: createRequestObjectSchema('请求体'),
        __request_file: anySchema('上传文件'),
        __request_params: paramsSchema,
        __request_url_params: createRequestObjectSchema('URL 参数'),
        __request_cookies: createRequestObjectSchema('请求 Cookies'),
        __request_headers: createRequestObjectSchema('请求 Headers'),
      }),
    },
    {
      id: 'fixed:runtime',
      title: '运行时上下文',
      subtitle: '__last_return / __last_error',
      schema: objectSchema(
        {
          __last_return: anySchema('上一节点响应'),
          __last_error: anySchema('上一错误响应'),
        },
        { allowUnknownChildren: true },
      ),
    },
  ];
}

export function getGatewayReservedVariableOptions(
  document: GatewayDocumentSchema,
): GatewayVariableSourceOption[] {
  return createReservedVariableEntries(document).map(({ value, label }) => ({ value, label }));
}

export function collectGatewayAncestorNodeIds(
  document: Pick<GatewayDocumentSchema, 'nodes' | 'edges'>,
  targetNodeId: string,
): string[] {
  const incoming = new Map<string, string[]>();
  for (const edge of document.edges) {
    const bucket = incoming.get(edge.target) ?? [];
    bucket.push(edge.source);
    incoming.set(edge.target, bucket);
  }

  const visited = new Set<string>();
  const queue = [...(incoming.get(targetNodeId) ?? [])];
  while (queue.length > 0) {
    const currentNodeId = queue.shift();
    if (!currentNodeId || visited.has(currentNodeId)) {
      continue;
    }
    visited.add(currentNodeId);
    for (const parentNodeId of incoming.get(currentNodeId) ?? []) {
      if (!visited.has(parentNodeId)) {
        queue.push(parentNodeId);
      }
    }
  }

  visited.delete(targetNodeId);

  const outline = buildGatewayOutlineProjection(document);
  const orderedIds =
    outline.orderedNodeIds.length > 0
      ? outline.orderedNodeIds
      : document.nodes.map((node) => node.id);

  return orderedIds.filter((nodeId) => visited.has(nodeId));
}

export function buildGatewayVariableSourceOptions(
  document: GatewayDocumentSchema,
  targetNodeId: string,
): GatewayVariableSourceOption[] {
  const nodesById = new Map(document.nodes.map((node) => [node.id, node]));
  const upstreamNodeOptions = collectGatewayAncestorNodeIds(document, targetNodeId)
    .map((nodeId) => nodesById.get(nodeId))
    .filter((node): node is GatewayDocumentSchema['nodes'][number] => Boolean(node))
    .filter((node) => node.kind !== 'start')
    .map((node) => ({
      value: node.id,
      label: `${node.label} (${node.id})`,
    }));

  return [...upstreamNodeOptions, ...getGatewayReservedVariableOptions(document)];
}

export function buildGatewayContextProjection(
  document: GatewayDocumentSchema,
  options: GatewayContextProjectionOptions = {},
): GatewayContextProjection {
  const outline = buildGatewayOutlineProjection(document);
  const fixedGroups = createFixedGroups(document);
  const schemaRoots: Record<string, GatewayContextSchema> = {};
  for (const entry of createReservedVariableEntries(document)) {
    schemaRoots[entry.value] = cloneSchema(entry.schema);
  }

  const nodesById = new Map(document.nodes.map((node) => [node.id, node]));

  const buildGroup = (nodeId: string): GatewayContextGroup | undefined => {
    const node = nodesById.get(nodeId);
    if (!node) {
      return undefined;
    }
    const schema = inferNodeSchema(node, schemaRoots, options);
    schemaRoots[node.id] = schema;
    return {
      id: `node:${node.id}`,
      title: node.label,
      subtitle: node.kind,
      nodeId: node.id,
      schema,
    };
  };

  const nodeGroups = outline.connectedNodeIds
    .map(buildGroup)
    .filter((group): group is GatewayContextGroup => Boolean(group))
    .filter((group) => {
      const node = group.nodeId ? nodesById.get(group.nodeId) : undefined;
      return node?.kind !== 'start';
    });

  const orphanGroups = outline.orphanNodeIds
    .map(buildGroup)
    .filter((group): group is GatewayContextGroup => Boolean(group))
    .filter((group) => {
      const node = group.nodeId ? nodesById.get(group.nodeId) : undefined;
      return node?.kind !== 'start';
    });

  return {
    fixedGroups,
    nodeGroups,
    orphanGroups,
    schemaRoots,
    orderedNodeIds: outline.orderedNodeIds,
    orphanNodeIds: outline.orphanNodeIds,
  };
}
