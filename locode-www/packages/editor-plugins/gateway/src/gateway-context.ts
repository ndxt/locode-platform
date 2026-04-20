import type { GatewayDocumentSchema, GatewayNodeKind } from './types';
import { buildGatewayOutlineProjection } from './gateway-outline';

export type GatewayContextSchemaKind = 'string' | 'number' | 'boolean' | 'object' | 'array' | 'any' | 'void';

export interface GatewayContextSchema {
  kind: GatewayContextSchemaKind;
  description?: string | undefined;
  properties?: Record<string, GatewayContextSchema> | undefined;
  items?: GatewayContextSchema | undefined;
  allowUnknownChildren?: boolean | undefined;
}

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

export interface GatewayVariableSourceOption {
  value: string;
  label: string;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function anySchema(description?: string): GatewayContextSchema {
  return { kind: 'any', ...(description ? { description } : {}) };
}

function objectSchema(
  properties: Record<string, GatewayContextSchema>,
  options: Partial<GatewayContextSchema> = {},
): GatewayContextSchema {
  return {
    kind: 'object',
    properties,
    ...options,
  };
}

function arraySchema(
  items: GatewayContextSchema,
  options: Partial<GatewayContextSchema> = {},
): GatewayContextSchema {
  return {
    kind: 'array',
    items,
    ...options,
  };
}

interface GatewayReservedVariableEntry extends GatewayVariableSourceOption {
  schema: GatewayContextSchema;
}

function inferSchemaFromValue(value: unknown): GatewayContextSchema {
  if (Array.isArray(value)) {
    return arraySchema(value.length > 0 ? inferSchemaFromValue(value[0]) : anySchema(), {
      description: '数组',
    });
  }
  if (value === null || value === undefined) {
    return anySchema();
  }
  if (typeof value === 'string') {
    return { kind: 'string' };
  }
  if (typeof value === 'number') {
    return { kind: 'number' };
  }
  if (typeof value === 'boolean') {
    return { kind: 'boolean' };
  }
  if (isRecord(value)) {
    return objectSchema(
      Object.fromEntries(
        Object.entries(value).map(([key, nested]) => [key, inferSchemaFromValue(nested)]),
      ),
    );
  }
  return anySchema();
}

function createSessionUserSchema(): GatewayContextSchema {
  return objectSchema({
    userCode: { kind: 'string' },
    userName: { kind: 'string' },
    topUnit: { kind: 'string' },
    unitCode: { kind: 'string' },
  }, { allowUnknownChildren: true });
}

function createRequestObjectSchema(description: string): GatewayContextSchema {
  return objectSchema({}, {
    allowUnknownChildren: true,
    description,
  });
}

function createReservedVariableEntries(document: GatewayDocumentSchema): GatewayReservedVariableEntry[] {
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
      schema: inferSchemaFromValue(document.params ?? {}),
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
      schema: objectSchema({}, {
        allowUnknownChildren: true,
        description: '登录信息',
      }),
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
  if (isRecord(value) && typeof value.value === 'string' && value.value.trim()) {
    return value.value.trim();
  }
  if (typeof value === 'string' && value.trim()) {
    return value.trim();
  }
  return undefined;
}

function cloneSchema(schema: GatewayContextSchema): GatewayContextSchema {
  return {
    ...schema,
    ...(schema.properties
      ? {
          properties: Object.fromEntries(
            Object.entries(schema.properties).map(([key, value]) => [key, cloneSchema(value)]),
          ),
        }
      : {}),
    ...(schema.items ? { items: cloneSchema(schema.items) } : {}),
  };
}

function resolveRootSchema(
  roots: Record<string, GatewayContextSchema>,
  reference: unknown,
): GatewayContextSchema | undefined {
  const raw = unwrapReferenceValue(reference);
  if (!raw) {
    return undefined;
  }
  const root = raw.split('.')[0]?.trim();
  if (!root) {
    return undefined;
  }
  return roots[root];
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
): GatewayContextSchema {
  const config = isRecord(node.config) ? node.config : {};

  switch (node.kind as GatewayNodeKind) {
    case 'query':
      return config.queryType === 'list'
        ? arraySchema(objectSchema({}, { allowUnknownChildren: true, description: '元数据记录' }))
        : objectSchema({}, { allowUnknownChildren: true, description: '元数据记录' });
    case 'sql-query':
      return arraySchema(objectSchema({}, { allowUnknownChildren: true, description: 'SQL 查询结果' }));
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
      if (config.appendResult === true && typeof config.resultFieldName === 'string' && config.resultFieldName.trim()) {
        addObjectProperty(schema, config.resultFieldName.trim(), { kind: 'boolean', description: '校验结果' });
      }
      if (config.appendMsg === true && typeof config.msgFieldName === 'string' && config.msgFieldName.trim()) {
        addObjectProperty(schema, config.msgFieldName.trim(), { kind: 'string', description: '校验消息' });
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
      return anySchema('接口返回结果');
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
  const segments = getSchemaPathSegments(reference);
  if (segments.length === 0) {
    return false;
  }

  let current: GatewayContextSchema | undefined = roots[segments[0] ?? ''];
  if (!current) {
    return false;
  }

  for (let index = 1; index < segments.length; index += 1) {
    const segment = segments[index]!;

    if (!current) {
      return false;
    }

    if (current.kind === 'object') {
      const next: GatewayContextSchema | undefined = current.properties?.[segment];
      if (next) {
        current = next;
        continue;
      }
      return current.allowUnknownChildren === true;
    }

    if (current.kind === 'array') {
      const itemSchema: GatewayContextSchema = current.items ?? anySchema();
      if (/^\d+$/.test(segment)) {
        current = itemSchema;
        continue;
      }
      if (itemSchema.kind === 'object') {
        const next = itemSchema.properties?.[segment];
        if (next) {
          current = next;
          continue;
        }
        return itemSchema.allowUnknownChildren === true;
      }
      return itemSchema.kind === 'any';
    }

    if (current.kind === 'any') {
      return true;
    }

    return false;
  }

  return true;
}

function createFixedGroups(document: GatewayDocumentSchema): GatewayContextGroup[] {
  return [
    {
      id: 'fixed:params',
      title: '接口参数',
      subtitle: '请求参数 / 默认参数',
      schema: inferSchemaFromValue(document.params ?? {}),
    },
    {
      id: 'fixed:session',
      title: 'Session 信息',
      subtitle: '会话上下文',
      schema: createSessionUserSchema(),
    },
    {
      id: 'fixed:request',
      title: '请求上下文',
      subtitle: 'request / body / headers',
      schema: objectSchema({
        method: { kind: 'string' },
        path: { kind: 'string' },
        query: objectSchema({}, { allowUnknownChildren: true }),
        body: objectSchema({}, { allowUnknownChildren: true }),
        headers: objectSchema({}, { allowUnknownChildren: true }),
      }, { allowUnknownChildren: true }),
    },
    {
      id: 'fixed:runtime',
      title: '运行时上下文',
      subtitle: '__last_return 等系统变量',
      schema: objectSchema({
        __last_return: anySchema('上一节点返回值'),
      }, { allowUnknownChildren: true }),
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
  const orderedIds = outline.orderedNodeIds.length > 0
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

  return [
    ...upstreamNodeOptions,
    ...getGatewayReservedVariableOptions(document),
  ];
}

export function buildGatewayContextProjection(document: GatewayDocumentSchema): GatewayContextProjection {
  const outline = buildGatewayOutlineProjection(document);
  const fixedGroups = createFixedGroups(document);
  const schemaRoots: Record<string, GatewayContextSchema> = {
    params: fixedGroups[0]!.schema,
    session: fixedGroups[1]!.schema,
    request: fixedGroups[2]!.schema,
    __last_return: anySchema('上一节点返回值'),
  };
  for (const entry of createReservedVariableEntries(document)) {
    schemaRoots[entry.value] = cloneSchema(entry.schema);
  }

  const nodesById = new Map(document.nodes.map((node) => [node.id, node]));

  const buildGroup = (nodeId: string): GatewayContextGroup | undefined => {
    const node = nodesById.get(nodeId);
    if (!node) {
      return undefined;
    }
    const schema = inferNodeSchema(node, schemaRoots);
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
