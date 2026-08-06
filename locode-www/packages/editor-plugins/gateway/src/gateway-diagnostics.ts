import type {
  DiagnosticProviderContext,
  DiagnosticProviderContribution,
  EditorDiagnostic,
  EditorDiagnosticAnchor,
} from '@shenbi/editor-plugin-api';
import type {
  ContractCommandEnumOption,
  ContractCommandEnumResult,
  ContractProp,
  ContextValueSchema,
} from '@shenbi/schema';
import {
  collectContextSchemaTypeMismatches,
  createAnyContextSchema,
  createArrayContextSchema,
  createObjectContextSchema,
  contractPropsToRecord,
  getContractPropEntries,
  isContractPropVisible,
  resolveContextSchemaPath,
} from '@shenbi/schema';
import { applyGatewayMetaToDocument, isHttpGatewayTaskType } from './backend-flow';
import {
  buildGatewayContextProjection,
  getGatewayReservedVariableUnavailableReason,
  getSchemaPathSegments,
  isGatewaySchemaPathValid,
} from './gateway-context';
import type { GatewayDocumentSchema, GatewayNodeKind, GatewayTaskType } from './types';
import { getNodeContract, getNodeInputs, getNodeOutputs } from './types';
import { isPortTypeCompatible } from './validation';

export const GATEWAY_DIAGNOSTIC_PROVIDER_ID = 'shenbi.diagnostics.gateway';

const COMMAND_ENUM_SELECTED_VALUE_MISSING_CODE = 'GW_COMMAND_ENUM_SELECTED_VALUE_MISSING';
const COMMAND_ENUM_REQUIRED_OPTIONS_EMPTY_CODE = 'GW_COMMAND_ENUM_REQUIRED_OPTIONS_EMPTY';
const COMMAND_ENUM_SELECTED_VALUE_MISSING_MESSAGE = '当前选择的数据不存在或无可用数据，请重新选择';
const COMMAND_ENUM_REQUIRED_OPTIONS_EMPTY_MESSAGE = '当前无可用数据，请重新选择';

type CommandEnumPrimitive = string | number | boolean;

type CommandEnumResolution =
  | { status: 'ok'; result: ContractCommandEnumResult }
  | { status: 'skip' };

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function isEnumPrimitiveValue(value: unknown): value is CommandEnumPrimitive {
  return typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean';
}

function isCommandEnumOption(value: unknown): value is ContractCommandEnumOption {
  return Boolean(
    value &&
    typeof value === 'object' &&
    'value' in value &&
    isEnumPrimitiveValue((value as { value?: unknown }).value) &&
    typeof (value as { label?: unknown }).label === 'string',
  );
}

function normalizeCommandEnumResult(value: unknown): ContractCommandEnumResult | undefined {
  if (
    !value ||
    typeof value !== 'object' ||
    !Array.isArray((value as { options?: unknown[] }).options)
  ) {
    return undefined;
  }
  const rawOptions = (value as { options: unknown[] }).options;
  const options = rawOptions
    .filter((option): option is ContractCommandEnumOption => isCommandEnumOption(option))
    .map((option) => ({
      value: option.value,
      label: option.label,
      ...(typeof option.groupLabel === 'string' && option.groupLabel.trim()
        ? { groupLabel: option.groupLabel.trim() }
        : {}),
      ...(option.disabled === true ? { disabled: true } : {}),
    }));
  if (rawOptions.length > 0 && options.length === 0) {
    return undefined;
  }
  return { options };
}

function isContextValueSchema(value: unknown): value is ContextValueSchema {
  return Boolean(
    value && typeof value === 'object' && typeof (value as { kind?: unknown }).kind === 'string',
  );
}

function normalizeSetterConfig(prop: ContractProp) {
  if (!prop.setter) {
    return undefined;
  }
  if (typeof prop.setter === 'string') {
    return { type: prop.setter };
  }
  return prop.setter;
}

function isGatewayNodePropVisible(
  prop: ContractProp | undefined,
  props: Record<string, ContractProp>,
  config: Record<string, unknown>,
): boolean {
  if (!prop) {
    return true;
  }
  return isContractPropVisible(prop, {
    props: config,
    propsMeta: props,
    defaultScope: 'props',
  });
}

function areEnumValuesEqual(left: unknown, right: unknown): boolean {
  if (Object.is(left, right)) {
    return true;
  }
  if (isEnumPrimitiveValue(left) && isEnumPrimitiveValue(right)) {
    return String(left) === String(right);
  }
  return false;
}

function createFieldAnchorKey(nodeId: string, fieldKey: string): string {
  return `${nodeId}:${fieldKey}`;
}

function isNonEmptyEnumValue(value: unknown): value is CommandEnumPrimitive {
  return isEnumPrimitiveValue(value) && !(typeof value === 'string' && value.trim() === '');
}

async function resolveCommandEnum(
  context: DiagnosticProviderContext,
  commandId: string,
  commandPayload: Record<string, unknown> | undefined,
  cache: Map<string, Promise<CommandEnumResolution>>,
): Promise<CommandEnumResolution> {
  const executeCommand = context.pluginContext?.commands?.execute;
  if (!executeCommand) {
    return { status: 'skip' };
  }

  let payloadKey: string;
  try {
    payloadKey = JSON.stringify(commandPayload ?? null);
  } catch {
    payloadKey = '__unserializable__';
  }

  const cacheKey = `${commandId}:${payloadKey}`;
  const cached = cache.get(cacheKey);
  if (cached) {
    return cached;
  }

  const request = Promise.resolve()
    .then(() => executeCommand(commandId, commandPayload))
    .then((result) => {
      const normalized = normalizeCommandEnumResult(result);
      return normalized
        ? ({ status: 'ok', result: normalized } satisfies CommandEnumResolution)
        : ({ status: 'skip' } satisfies CommandEnumResolution);
    })
    .catch(() => ({ status: 'skip' }) satisfies CommandEnumResolution);

  cache.set(cacheKey, request);
  return request;
}

export function isGatewayDocumentSchema(value: unknown): value is GatewayDocumentSchema {
  return Boolean(
    value &&
    typeof value === 'object' &&
    (value as { type?: unknown }).type === 'api-gateway' &&
    Array.isArray((value as { nodes?: unknown }).nodes) &&
    Array.isArray((value as { edges?: unknown }).edges),
  );
}

function buildChain(context: DiagnosticProviderContext) {
  return {
    reference: context.file.id,
    scope: 'gateway',
    page: context.file.name ?? context.file.id,
  };
}

function createDiagnostic(
  context: DiagnosticProviderContext,
  code: string,
  message: string,
  anchors?: EditorDiagnosticAnchor | undefined,
  typeContext?: EditorDiagnostic['typeContext'] | undefined,
  level: EditorDiagnostic['level'] = 'error',
): EditorDiagnostic {
  return {
    id: [context.file.id, code, anchors?.nodeId ?? anchors?.fieldKey ?? 'file', message].join(':'),
    level,
    code,
    message,
    file: context.file,
    ...(anchors ? { anchors } : {}),
    ...(typeContext ? { typeContext } : {}),
    chain: buildChain(context),
  };
}

function collectDocumentIdDiagnostics(
  context: DiagnosticProviderContext,
  document: GatewayDocumentSchema,
  output: EditorDiagnostic[],
): void {
  if (
    typeof document.id !== 'string' ||
    document.id.trim() === '' ||
    document.id === context.file.id
  ) {
    return;
  }
  output.push(
    createDiagnostic(
      context,
      'gateway-document-id-mismatch',
      `接口文档 id (${document.id}) 与真实 fileId (${context.file.id}) 不一致，页面调用应以真实 fileId 为准。`,
      { fileId: context.file.id },
      undefined,
      'warning',
    ),
  );
}

function createNodeAnchor(
  fileId: string,
  nodeId: string,
  fieldKey?: string,
): EditorDiagnosticAnchor {
  return {
    fileId,
    nodeId,
    ...(fieldKey ? { fieldKey } : {}),
  };
}

function unwrapStructuredReference(value: unknown): string | undefined {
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

function unwrapTypedValueVariableReference(value: unknown): string | undefined {
  if (
    !isRecord(value) ||
    (value.__type__ !== 'variable' && value.__type__ !== 'variable-template')
  ) {
    return undefined;
  }
  return typeof value.value === 'string' && value.value.trim() ? value.value.trim() : undefined;
}

function collectTypedValueVariableReferences(
  value: unknown,
): Array<{ reference: string; rowIndex?: number; rowKey?: string }> {
  const directReference = unwrapTypedValueVariableReference(value);
  if (directReference) {
    return [{ reference: directReference }];
  }

  if (!isRecord(value) || value.__type__ !== 'list-as-map' || !Array.isArray(value.value)) {
    return [];
  }

  const references: Array<{ reference: string; rowIndex?: number; rowKey?: string }> = [];
  for (let rowIndex = 0; rowIndex < value.value.length; rowIndex += 1) {
    const row = value.value[rowIndex];
    if (!isRecord(row)) {
      continue;
    }
    if (typeof row.template === 'string' && row.template.trim()) {
      continue;
    }
    const reference = unwrapTypedValueVariableReference(row.value);
    if (!reference) {
      continue;
    }
    references.push({
      reference,
      rowIndex,
      ...(typeof row.key === 'string' && row.key.trim() ? { rowKey: row.key.trim() } : {}),
    });
  }
  return references;
}

function collectMapTableReferences(
  value: unknown,
): Array<{ reference: string; mapKey: string; rowIndex?: number; rowKey?: string }> {
  if (!isRecord(value)) {
    return [];
  }

  if (value.__type__ === 'list-as-map' && Array.isArray(value.value)) {
    const references: Array<{
      reference: string;
      mapKey: string;
      rowIndex?: number;
      rowKey?: string;
    }> = [];
    for (let rowIndex = 0; rowIndex < value.value.length; rowIndex += 1) {
      const row = value.value[rowIndex];
      if (!isRecord(row)) {
        continue;
      }
      if (typeof row.template === 'string' && row.template.trim()) {
        continue;
      }
      const reference = unwrapStructuredReference(row.value);
      if (!reference) {
        continue;
      }
      const rowKey = typeof row.key === 'string' && row.key.trim() ? row.key.trim() : undefined;
      references.push({
        reference,
        mapKey: rowKey ?? String(rowIndex + 1),
        rowIndex,
        ...(rowKey ? { rowKey } : {}),
      });
    }
    return references;
  }

  const references: Array<{ reference: string; mapKey: string }> = [];
  for (const [mapKey, mapValue] of Object.entries(value)) {
    if (
      !isRecord(mapValue) ||
      (mapValue.__type__ !== 'variable' && mapValue.__type__ !== 'template')
    ) {
      continue;
    }
    const reference = unwrapStructuredReference(mapValue);
    if (!reference) {
      continue;
    }
    references.push({ reference, mapKey });
  }
  return references;
}

function documentReferencesQueryNode(document: GatewayDocumentSchema): boolean {
  const queryNodeIds = new Set(
    document.nodes.filter((node) => node.kind === 'query').map((node) => node.id),
  );
  if (queryNodeIds.size === 0) {
    return false;
  }

  const visit = (value: unknown): boolean => {
    const directReference =
      unwrapStructuredReference(value) ?? unwrapTypedValueVariableReference(value);
    const root = directReference?.split('.')[0];
    if (root && queryNodeIds.has(root)) {
      return true;
    }
    if (Array.isArray(value)) {
      return value.some((item) => visit(item));
    }
    if (isRecord(value)) {
      return Object.values(value).some((nested) => visit(nested));
    }
    return false;
  };

  return document.nodes.some((node) => visit(node.config));
}

function looksLikeReference(reference: string): boolean {
  const invalidReferenceChars = '[]{}()=+-*/><';
  if (
    !reference ||
    /\s/.test(reference) ||
    [...reference].some((char) => invalidReferenceChars.includes(char))
  ) {
    return false;
  }
  return /^[A-Za-z_][\w-]*(\.[A-Za-z_][\w-]*)*$/.test(reference);
}

function createUnavailableContextDiagnostic(
  context: DiagnosticProviderContext,
  document: GatewayDocumentSchema,
  node: GatewayDocumentSchema['nodes'][number],
  fieldKey: string,
  reference: string,
  messagePrefix?: string,
): EditorDiagnostic | undefined {
  const reason = getGatewayReservedVariableUnavailableReason(document, reference);
  if (!reason) {
    return undefined;
  }
  return createDiagnostic(
    context,
    'GW_REF_NOT_AVAILABLE_FOR_TASK_TYPE',
    messagePrefix
      ? `${node.label} ${messagePrefix} 引用了当前接口类型不可用的上下文：${reference}。${reason}`
      : `${node.label} 引用了当前接口类型不可用的上下文：${reference}。${reason}`,
    createNodeAnchor(context.file.id, node.id, fieldKey),
  );
}

function isMissingValue(value: unknown): boolean {
  if (value === null || value === undefined) {
    return true;
  }
  if (typeof value === 'string') {
    return value.trim().length === 0;
  }
  if (isRecord(value) && typeof value.value === 'string') {
    return value.value.trim().length === 0;
  }
  return false;
}

const REQUIRED_NODE_FIELDS: Partial<Record<GatewayNodeKind, string[]>> = {
  query: ['tableId'],
  'sql-query': ['databaseId', 'querySql'],
  update: ['tableId', 'data'],
  'sql-run': ['databaseId', 'runSql'],
  'call-module': ['optApiId'],
  filter: ['data'],
  append: ['targetData'],
  check: ['targetData'],
  script: ['scriptText'],
  'define-data': ['jsonValue'],
  'data-definition': ['jsonValue'],
};

function collectMetaDiagnostics(
  context: DiagnosticProviderContext,
  document: GatewayDocumentSchema,
  output: EditorDiagnostic[],
) {
  const meta = document.meta;
  if (!meta?.taskType) {
    output.push(
      createDiagnostic(context, 'GW_META_TASK_TYPE_REQUIRED', '接口类型未配置', {
        fileId: context.file.id,
        fieldKey: 'taskType',
      }),
    );
  }
  if (isHttpGatewayTaskType(meta?.taskType as GatewayTaskType | undefined)) {
    if (!meta?.routeUrl?.trim()) {
      output.push(
        createDiagnostic(context, 'GW_META_ROUTE_REQUIRED', 'HTTP 接口必须配置路由地址', {
          fileId: context.file.id,
          fieldKey: 'routeUrl',
        }),
      );
    }
    if (!meta?.requestBodyType?.trim()) {
      output.push(
        createDiagnostic(context, 'GW_META_BODY_TYPE_REQUIRED', 'HTTP 接口必须配置请求体类型', {
          fileId: context.file.id,
          fieldKey: 'requestBodyType',
        }),
      );
    }
  }
  if (meta?.taskType === 'T') {
    const nonNegativeFields: Array<[string, string]> = [
      ['jobRetryCount', '重试次数'],
      ['jobRetryIntervalSeconds', '重试间隔秒'],
      ['jobTimeoutSeconds', '超时秒数'],
    ];
    for (const [fieldKey, label] of nonNegativeFields) {
      const raw = meta[fieldKey as keyof typeof meta];
      if (raw === undefined || raw === null || raw === '') {
        continue;
      }
      const numberValue = typeof raw === 'number' ? raw : Number(raw);
      const integerRequired = fieldKey === 'jobRetryCount';
      if (
        !Number.isFinite(numberValue) ||
        numberValue < 0 ||
        (integerRequired && !Number.isInteger(numberValue))
      ) {
        output.push(
          createDiagnostic(
            context,
            `GW_META_${fieldKey.toUpperCase()}_INVALID`,
            `${label}必须是非负${integerRequired ? '整数' : '数值'}`,
            {
              fileId: context.file.id,
              fieldKey,
            },
          ),
        );
      }
    }
  }
}

function collectRequiredNodeDiagnostics(
  context: DiagnosticProviderContext,
  document: GatewayDocumentSchema,
  output: EditorDiagnostic[],
  suppressedFields: Set<string> = new Set(),
) {
  for (const node of document.nodes) {
    const requiredFields = REQUIRED_NODE_FIELDS[node.kind] ?? [];
    const props = contractPropsToRecord(getNodeContract(node.kind).props);
    for (const field of requiredFields) {
      if (suppressedFields.has(createFieldAnchorKey(node.id, field))) {
        continue;
      }
      if (!isGatewayNodePropVisible(props[field], props, node.config)) {
        continue;
      }
      if (isMissingValue(node.config[field])) {
        output.push(
          createDiagnostic(
            context,
            `GW_NODE_REQUIRED_${node.kind}_${field}`,
            `${node.label} 缺少必填配置：${field}`,
            createNodeAnchor(context.file.id, node.id, field),
          ),
        );
      }
    }
  }
}

async function collectCommandEnumDiagnostics(
  context: DiagnosticProviderContext,
  document: GatewayDocumentSchema,
  output: EditorDiagnostic[],
): Promise<Set<string>> {
  const suppressedRequiredFields = new Set<string>();
  const cache = new Map<string, Promise<CommandEnumResolution>>();

  for (const node of document.nodes) {
    const contract = getNodeContract(node.kind);
    const props = contractPropsToRecord(contract.props);

    for (const { key: fieldKey, prop } of getContractPropEntries(contract)) {
      const setter = normalizeSetterConfig(prop);
      if (setter?.type !== 'commandEnum') {
        continue;
      }
      if (!isGatewayNodePropVisible(prop, props, node.config)) {
        continue;
      }

      const commandId = setter.commandId?.trim();
      if (!commandId) {
        continue;
      }

      const resolved = await resolveCommandEnum(context, commandId, setter.commandPayload, cache);
      if (resolved.status !== 'ok') {
        continue;
      }

      const rawValue = node.config[fieldKey];
      const anchor = createNodeAnchor(context.file.id, node.id, fieldKey);

      if (
        isNonEmptyEnumValue(rawValue) &&
        !resolved.result.options.some((option) => areEnumValuesEqual(option.value, rawValue))
      ) {
        output.push(
          createDiagnostic(
            context,
            COMMAND_ENUM_SELECTED_VALUE_MISSING_CODE,
            COMMAND_ENUM_SELECTED_VALUE_MISSING_MESSAGE,
            anchor,
          ),
        );
        continue;
      }

      if (
        prop.required === true &&
        isMissingValue(rawValue) &&
        resolved.result.options.length === 0
      ) {
        suppressedRequiredFields.add(createFieldAnchorKey(node.id, fieldKey));
        output.push(
          createDiagnostic(
            context,
            COMMAND_ENUM_REQUIRED_OPTIONS_EMPTY_CODE,
            COMMAND_ENUM_REQUIRED_OPTIONS_EMPTY_MESSAGE,
            anchor,
          ),
        );
      }
    }
  }

  return suppressedRequiredFields;
}

export async function resolveGatewayNodeSchemas(
  context: DiagnosticProviderContext,
  document: GatewayDocumentSchema,
): Promise<Record<string, ContextValueSchema>> {
  const executeCommand = context.pluginContext?.commands?.execute;
  if (!executeCommand) {
    return {};
  }
  const cache = new Map<string, Promise<ContextValueSchema | undefined>>();
  const readTableSchema = (tableId: string) => {
    const cached = cache.get(tableId);
    if (cached) {
      return cached;
    }
    const request = Promise.resolve()
      .then(() => executeCommand('locode.database.getMetadataTableSchema', { tableId }))
      .then((result) => (isContextValueSchema(result) ? result : undefined))
      .catch(() => undefined);
    cache.set(tableId, request);
    return request;
  };

  const entries = await Promise.all(
    document.nodes.map(async (node) => {
      if (node.kind !== 'query') {
        return undefined;
      }
      const tableId = node.config.tableId;
      if (typeof tableId !== 'string' || !tableId.trim()) {
        return undefined;
      }
      const schema = await readTableSchema(tableId.trim());
      return schema ? ([node.id, schema] as const) : undefined;
    }),
  );

  return Object.fromEntries(
    entries.filter((entry): entry is readonly [string, ContextValueSchema] => Boolean(entry)),
  );
}

function collectConnectionDiagnostics(
  context: DiagnosticProviderContext,
  document: GatewayDocumentSchema,
  output: EditorDiagnostic[],
) {
  const nodesById = new Map(document.nodes.map((node) => [node.id, node]));
  const targetPortCounts = new Map<string, number>();

  for (const edge of document.edges) {
    const sourceNode = nodesById.get(edge.source);
    const targetNode = nodesById.get(edge.target);

    if (!sourceNode || !targetNode) {
      output.push(
        createDiagnostic(context, 'GW_EDGE_NODE_MISSING', `连线 ${edge.id} 指向了不存在的节点`, {
          fileId: context.file.id,
        }),
      );
      continue;
    }

    if (edge.source === edge.target) {
      output.push(
        createDiagnostic(
          context,
          'GW_EDGE_SELF_LOOP',
          `${sourceNode.label} 存在非法自环`,
          createNodeAnchor(context.file.id, sourceNode.id),
        ),
      );
    }

    const sourceContract = getNodeContract(sourceNode.kind);
    const targetContract = getNodeContract(targetNode.kind);
    const sourcePort = getNodeOutputs(sourceNode.kind, sourceNode.config, sourceContract).find(
      (port) => port.id === edge.sourceHandle,
    );
    const targetPort = getNodeInputs(targetNode.kind, targetNode.config, targetContract).find(
      (port) => port.id === edge.targetHandle,
    );

    if (!sourcePort || !targetPort) {
      output.push(
        createDiagnostic(
          context,
          'GW_EDGE_PORT_MISSING',
          `连线 ${edge.id} 使用了不存在的端口`,
          createNodeAnchor(context.file.id, !sourcePort ? sourceNode.id : targetNode.id),
        ),
      );
      continue;
    }

    if (!isPortTypeCompatible(sourcePort.dataType, targetPort.dataType)) {
      output.push(
        createDiagnostic(
          context,
          'GW_EDGE_TYPE_MISMATCH',
          `${sourceNode.label} 到 ${targetNode.label} 的连线端口类型不兼容`,
          createNodeAnchor(context.file.id, targetNode.id),
        ),
      );
    }

    const targetKey = `${edge.target}:${edge.targetHandle}`;
    targetPortCounts.set(targetKey, (targetPortCounts.get(targetKey) ?? 0) + 1);
  }

  for (const [targetKey, count] of targetPortCounts.entries()) {
    if (count <= 1) {
      continue;
    }
    const [nodeId] = targetKey.split(':');
    const node = nodesById.get(nodeId ?? '');
    if (!node) {
      continue;
    }
    output.push(
      createDiagnostic(
        context,
        'GW_EDGE_MULTI_INPUT',
        `${node.label} 的输入端口只能连接一条上游边`,
        createNodeAnchor(context.file.id, node.id),
      ),
    );
  }
}

function collectStructuredReferenceDiagnostics(
  context: DiagnosticProviderContext,
  document: GatewayDocumentSchema,
  output: EditorDiagnostic[],
  nodeSchemas: Record<string, ContextValueSchema> = {},
) {
  const contextProjection = buildGatewayContextProjection(document, { nodeSchemas });

  const collectNodeConfigTypeDiagnostic = (
    node: GatewayDocumentSchema['nodes'][number],
    fieldKey: string,
    expected: ContextValueSchema,
    code: string,
    label: string,
  ) => {
    const reference = unwrapStructuredReference(node.config[fieldKey]);
    if (!reference || !looksLikeReference(reference)) {
      return;
    }
    const resolved = resolveContextSchemaPath(contextProjection.schemaRoots, reference);
    if (!resolved.valid || !resolved.schema || resolved.schema.kind === 'any') {
      return;
    }
    const mismatches = collectContextSchemaTypeMismatches(resolved.schema, expected, reference);
    if (mismatches.length === 0) {
      return;
    }
    output.push(
      createDiagnostic(
        context,
        code,
        `${node.label} 的 ${label} 类型不正确：${mismatches[0]?.reason ?? '类型不兼容'}`,
        createNodeAnchor(context.file.id, node.id, fieldKey),
        {
          actual: resolved.schema,
          expected,
          sourcePath: reference,
        },
      ),
    );
  };

  for (const node of document.nodes) {
    const contract = getNodeContract(node.kind);
    const props = contractPropsToRecord(contract.props);

    if (node.kind === 'filter') {
      collectNodeConfigTypeDiagnostic(
        node,
        'data',
        createArrayContextSchema(createAnyContextSchema()),
        'GW_TYPE_MISMATCH_FILTER_INPUT',
        '原始数据集',
      );
    }
    if (node.kind === 'update') {
      collectNodeConfigTypeDiagnostic(
        node,
        'data',
        createObjectContextSchema({}, { allowUnknownChildren: true }),
        'GW_TYPE_MISMATCH_UPDATE_INPUT',
        '待更新数据',
      );
    }

    for (const { key: fieldKey, prop } of getContractPropEntries(contract)) {
      if (!isGatewayNodePropVisible(prop, props, node.config)) {
        continue;
      }
      const rawValue = node.config[fieldKey];
      const setterType = typeof prop.setter === 'string' ? prop.setter : prop.setter?.type;

      if (setterType === 'typedValue') {
        for (const typedReference of collectTypedValueVariableReferences(rawValue)) {
          if (!looksLikeReference(typedReference.reference)) {
            continue;
          }
          if (!isGatewaySchemaPathValid(contextProjection.schemaRoots, typedReference.reference)) {
            const rowPrefix =
              typeof typedReference.rowIndex === 'number'
                ? `第 ${typedReference.rowIndex + 1} 行${typedReference.rowKey ? `（${typedReference.rowKey}）` : ''}`
                : '';
            output.push(
              createUnavailableContextDiagnostic(
                context,
                document,
                node,
                fieldKey,
                typedReference.reference,
                rowPrefix,
              ) ??
                createDiagnostic(
                  context,
                  'GW_TYPED_VALUE_REF_NOT_FOUND',
                  rowPrefix
                    ? `${node.label} ${rowPrefix} 引用了不存在的返回数据源：${typedReference.reference}`
                    : `${node.label} 引用了不存在的返回数据源：${typedReference.reference}`,
                  createNodeAnchor(context.file.id, node.id, fieldKey),
                ),
            );
          }
        }
        continue;
      }

      if (setterType === 'variable' || setterType === 'leftValue') {
        const reference = unwrapStructuredReference(rawValue);
        if (!reference || !looksLikeReference(reference)) {
          continue;
        }
        if (!isGatewaySchemaPathValid(contextProjection.schemaRoots, reference)) {
          output.push(
            createUnavailableContextDiagnostic(context, document, node, fieldKey, reference) ??
              createDiagnostic(
                context,
                'GW_REF_NOT_FOUND',
                `${node.label} 引用了不存在的上下文字段：${reference}`,
                createNodeAnchor(context.file.id, node.id, fieldKey),
              ),
          );
        }
        continue;
      }

      if (setterType === 'file') {
        const reference =
          isRecord(rawValue) && rawValue.__type__ === 'variable'
            ? unwrapStructuredReference(rawValue)
            : undefined;
        if (!reference || !looksLikeReference(reference)) {
          continue;
        }
        if (!isGatewaySchemaPathValid(contextProjection.schemaRoots, reference)) {
          output.push(
            createUnavailableContextDiagnostic(context, document, node, fieldKey, reference) ??
              createDiagnostic(
                context,
                'GW_FILE_REF_NOT_FOUND',
                `${node.label} 引用了不存在的文件变量：${reference}`,
                createNodeAnchor(context.file.id, node.id, fieldKey),
              ),
          );
        }
        continue;
      }

      if (setterType === 'mapTable' && isRecord(rawValue)) {
        for (const mapReference of collectMapTableReferences(rawValue)) {
          const { reference, mapKey } = mapReference;
          if (!reference || !looksLikeReference(reference)) {
            continue;
          }
          if (!isGatewaySchemaPathValid(contextProjection.schemaRoots, reference)) {
            output.push(
              createUnavailableContextDiagnostic(
                context,
                document,
                node,
                fieldKey,
                reference,
                typeof mapReference.rowIndex === 'number'
                  ? `第 ${mapReference.rowIndex + 1} 行${mapReference.rowKey ? `（${mapReference.rowKey}）` : ''}`
                  : `的字段映射 ${mapKey}`,
              ) ??
                createDiagnostic(
                  context,
                  'GW_MAP_REF_NOT_FOUND',
                  typeof mapReference.rowIndex === 'number'
                    ? `${node.label} 第 ${mapReference.rowIndex + 1} 行${mapReference.rowKey ? `（${mapReference.rowKey}）` : ''} 引用了不存在的字段：${reference}`
                    : `${node.label} 的字段映射 ${mapKey} 引用了不存在的字段：${reference}`,
                  createNodeAnchor(context.file.id, node.id, fieldKey),
                ),
            );
          }
        }
      }

      if (
        (setterType === 'objectList' || setterType === 'keyValueList') &&
        Array.isArray(rawValue)
      ) {
        const columns = typeof prop.setter === 'object' ? (prop.setter.columns ?? []) : [];
        const rowMeta = Object.fromEntries(columns.map((column) => [column.key, column.prop]));
        for (let rowIndex = 0; rowIndex < rawValue.length; rowIndex += 1) {
          const row = rawValue[rowIndex];
          if (!isRecord(row)) {
            continue;
          }
          for (const column of columns) {
            const columnSetter =
              typeof column.prop.setter === 'string'
                ? column.prop.setter
                : column.prop.setter?.type;
            if (
              columnSetter !== 'variable' &&
              columnSetter !== 'leftValue' &&
              columnSetter !== 'file'
            ) {
              continue;
            }
            if (
              !isContractPropVisible(column.prop, {
                props: node.config,
                propsMeta: props,
                row,
                rowMeta,
                defaultScope: 'row',
              })
            ) {
              continue;
            }
            const columnValue = row[column.key];
            const reference =
              columnSetter === 'file'
                ? isRecord(columnValue) && columnValue.__type__ === 'variable'
                  ? unwrapStructuredReference(columnValue)
                  : undefined
                : unwrapStructuredReference(columnValue);
            if (!reference || !looksLikeReference(reference)) {
              continue;
            }
            if (!isGatewaySchemaPathValid(contextProjection.schemaRoots, reference)) {
              output.push(
                createUnavailableContextDiagnostic(
                  context,
                  document,
                  node,
                  fieldKey,
                  reference,
                  `第 ${rowIndex + 1} 行的 ${column.key}`,
                ) ??
                  createDiagnostic(
                    context,
                    'GW_LIST_REF_NOT_FOUND',
                    `${node.label} 第 ${rowIndex + 1} 行的 ${column.key} 引用了不存在的字段：${reference}`,
                    createNodeAnchor(context.file.id, node.id, fieldKey),
                  ),
              );
            }
          }
        }
      }
    }

    if (node.kind === 'check' && Array.isArray(node.config.checkRules)) {
      const targetReference = unwrapStructuredReference(node.config.targetData);
      const targetRoot = targetReference ? getSchemaPathSegments(targetReference)[0] : undefined;
      const targetSchema = targetRoot ? contextProjection.schemaRoots[targetRoot] : undefined;

      if (targetSchema?.kind === 'object' && targetSchema.allowUnknownChildren !== true) {
        for (const rule of node.config.checkRules) {
          if (!isRecord(rule)) {
            continue;
          }
          const checkField =
            typeof rule.checkField === 'string' && rule.checkField.trim()
              ? rule.checkField.trim()
              : typeof rule.fieldName === 'string' && rule.fieldName.trim()
                ? rule.fieldName.trim()
                : undefined;
          if (!checkField) {
            continue;
          }
          if (!targetSchema.properties?.[checkField]) {
            output.push(
              createDiagnostic(
                context,
                'GW_CHECK_FIELD_NOT_FOUND',
                `${node.label} 校验规则引用了不存在的字段：${checkField}`,
                createNodeAnchor(context.file.id, node.id, 'checkRules'),
              ),
            );
          }
        }
      }
    }
  }
}

function collectContextParseDiagnostics(
  context: DiagnosticProviderContext,
  document: GatewayDocumentSchema,
  output: EditorDiagnostic[],
) {
  for (const node of document.nodes) {
    if (node.kind !== 'define-data' && node.kind !== 'data-definition') {
      continue;
    }
    const jsonValue = node.config.jsonValue;
    if (typeof jsonValue !== 'string' || !jsonValue.trim()) {
      continue;
    }
    try {
      JSON.parse(jsonValue);
    } catch {
      output.push(
        createDiagnostic(
          context,
          'GW_CONTEXT_PARSE_DEFINE_DATA',
          `${node.label} 的 JSON 数据无法解析，相关上下文推导会退化为宽松对象`,
          createNodeAnchor(context.file.id, node.id, 'jsonValue'),
        ),
      );
    }
  }
}

export async function collectGatewayDiagnostics(
  context: DiagnosticProviderContext,
): Promise<EditorDiagnostic[]> {
  if (context.file.type !== 'api' || !isGatewayDocumentSchema(context.content)) {
    return [];
  }

  const document = applyGatewayMetaToDocument(context.content);
  const diagnostics: EditorDiagnostic[] = [];

  collectDocumentIdDiagnostics(context, document, diagnostics);
  collectMetaDiagnostics(context, document, diagnostics);
  const suppressedRequiredFields = await collectCommandEnumDiagnostics(
    context,
    document,
    diagnostics,
  );
  const nodeSchemas = documentReferencesQueryNode(document)
    ? await resolveGatewayNodeSchemas(context, document)
    : {};
  collectRequiredNodeDiagnostics(context, document, diagnostics, suppressedRequiredFields);
  collectConnectionDiagnostics(context, document, diagnostics);
  collectStructuredReferenceDiagnostics(context, document, diagnostics, nodeSchemas);
  collectContextParseDiagnostics(context, document, diagnostics);

  return diagnostics.sort((left, right) => left.id.localeCompare(right.id));
}

export const gatewayDiagnosticProvider: DiagnosticProviderContribution = {
  id: GATEWAY_DIAGNOSTIC_PROVIDER_ID,
  order: 20,
  fileTypes: ['api'],
  provide: async (context) => collectGatewayDiagnostics(context),
};
