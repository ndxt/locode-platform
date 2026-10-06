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
  SchemaTypeMismatch,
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
import { gatewayText } from './i18n';

export const GATEWAY_DIAGNOSTIC_PROVIDER_ID = 'shenbi.diagnostics.gateway';

const COMMAND_ENUM_SELECTED_VALUE_MISSING_CODE = 'GW_COMMAND_ENUM_SELECTED_VALUE_MISSING';
const COMMAND_ENUM_REQUIRED_OPTIONS_EMPTY_CODE = 'GW_COMMAND_ENUM_REQUIRED_OPTIONS_EMPTY';
const COMMAND_ENUM_SELECTED_VALUE_MISSING_MESSAGE = messageText('diagnostics.selectionMissing');
const COMMAND_ENUM_REQUIRED_OPTIONS_EMPTY_MESSAGE = messageText('diagnostics.optionsEmpty');

interface GatewayDiagnosticMessage {
  readonly kind: 'gateway-ui-message';
  readonly key: string;
  readonly values: Record<string, unknown>;
}

function messageText(key: string, values: Record<string, unknown> = {}): GatewayDiagnosticMessage {
  return { kind: 'gateway-ui-message', key, values };
}

function renderMessage(message: string | GatewayDiagnosticMessage): string {
  if (typeof message === 'string') return message;
  const values = Object.fromEntries(
    Object.entries(message.values).map(([key, value]) => [
      key,
      value &&
      typeof value === 'object' &&
      (value as GatewayDiagnosticMessage).kind === 'gateway-ui-message'
        ? renderMessage(value as GatewayDiagnosticMessage)
        : value,
    ]),
  );
  return gatewayText(message.key, values);
}

/** Translate only engine-owned mismatch categories; retain technical type IDs and paths. */
function mismatchMessage(mismatch: SchemaTypeMismatch | undefined): GatewayDiagnosticMessage {
  if (!mismatch) return messageText('diagnostics.incompatibleType');
  const { actual, expected, path, reason } = mismatch;
  if (actual.nullable && !expected.nullable)
    return messageText('diagnostics.nullability', { path });
  if (expected.customType && actual.customType !== expected.customType) {
    return messageText('diagnostics.customType', {
      path,
      actual: actual.customType ?? actual.kind,
      expected: expected.customType,
    });
  }
  if (reason === 'Required property is missing')
    return messageText('diagnostics.requiredProperty', { path });
  if (actual.kind !== expected.kind)
    return messageText('diagnostics.typeKinds', {
      path,
      actual: actual.kind,
      expected: expected.kind,
    });
  if (reason === 'Enum values are outside the target value set')
    return messageText('diagnostics.enumMismatch', { path });
  return messageText('diagnostics.incompatibleType');
}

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
  message: string | GatewayDiagnosticMessage,
  anchors?: EditorDiagnosticAnchor | undefined,
  typeContext?: EditorDiagnostic['typeContext'] | undefined,
  level: EditorDiagnostic['level'] = 'error',
): EditorDiagnostic {
  return {
    id: [
      context.file.id,
      code,
      anchors?.nodeId ?? anchors?.fieldKey ?? 'file',
      JSON.stringify(message),
    ].join(':'),
    level,
    code,
    get message() {
      return renderMessage(message);
    },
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
      messageText('diagnostics.documentIdMismatch', {
        documentId: document.id,
        fileId: context.file.id,
      }),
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
  messagePrefix?: string | GatewayDiagnosticMessage,
): EditorDiagnostic | undefined {
  const reason = getGatewayReservedVariableUnavailableReason(document, reference);
  if (!reason) {
    return undefined;
  }
  return createDiagnostic(
    context,
    'GW_REF_NOT_AVAILABLE_FOR_TASK_TYPE',
    messageText(
      messagePrefix ? 'diagnostics.unavailableContextWithPrefix' : 'diagnostics.unavailableContext',
      {
        label: node.label,
        prefix: messagePrefix,
        reference,
        reason: messageText('context.reservedUnavailable', {
          root: getSchemaPathSegments(reference)[0],
          label: messageText(`context.reserved.${getSchemaPathSegments(reference)[0]}`),
        }),
      },
    ),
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
      createDiagnostic(
        context,
        'GW_META_TASK_TYPE_REQUIRED',
        messageText('diagnostics.taskTypeRequired'),
        {
          fileId: context.file.id,
          fieldKey: 'taskType',
        },
      ),
    );
  }
  if (isHttpGatewayTaskType(meta?.taskType as GatewayTaskType | undefined)) {
    if (!meta?.routeUrl?.trim()) {
      output.push(
        createDiagnostic(
          context,
          'GW_META_ROUTE_REQUIRED',
          messageText('diagnostics.routeRequired'),
          {
            fileId: context.file.id,
            fieldKey: 'routeUrl',
          },
        ),
      );
    }
    if (!meta?.requestBodyType?.trim()) {
      output.push(
        createDiagnostic(
          context,
          'GW_META_BODY_TYPE_REQUIRED',
          messageText('diagnostics.bodyTypeRequired'),
          {
            fileId: context.file.id,
            fieldKey: 'requestBodyType',
          },
        ),
      );
    }
  }
  if (meta?.taskType === 'T') {
    const nonNegativeFields: Array<[string, string]> = [
      ['jobRetryCount', 'diagnostics.fields.retryCount'],
      ['jobRetryIntervalSeconds', 'diagnostics.fields.retryInterval'],
      ['jobTimeoutSeconds', 'diagnostics.fields.timeout'],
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
            messageText(
              integerRequired ? 'diagnostics.nonNegativeInteger' : 'diagnostics.nonNegativeNumber',
              { label: messageText(label) },
            ),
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
            messageText('diagnostics.requiredConfig', { label: node.label, field }),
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
        createDiagnostic(
          context,
          'GW_EDGE_NODE_MISSING',
          messageText('diagnostics.edgeNodeMissing', { edgeId: edge.id }),
          {
            fileId: context.file.id,
          },
        ),
      );
      continue;
    }

    if (edge.source === edge.target) {
      output.push(
        createDiagnostic(
          context,
          'GW_EDGE_SELF_LOOP',
          messageText('diagnostics.selfLoop', { label: sourceNode.label }),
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
          messageText('diagnostics.edgePortMissing', { edgeId: edge.id }),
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
          messageText('diagnostics.edgeTypeMismatch', {
            source: sourceNode.label,
            target: targetNode.label,
          }),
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
        messageText('diagnostics.multipleInputEdges', { label: node.label }),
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
        messageText('diagnostics.inputTypeMismatch', {
          label: node.label,
          field: messageText(label),
          reason: mismatchMessage(mismatches[0]),
        }),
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
        'diagnostics.fields.sourceDataset',
      );
    }
    if (node.kind === 'update') {
      collectNodeConfigTypeDiagnostic(
        node,
        'data',
        createObjectContextSchema({}, { allowUnknownChildren: true }),
        'GW_TYPE_MISMATCH_UPDATE_INPUT',
        'diagnostics.fields.updateData',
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
                ? messageText('diagnostics.row', {
                    index: typedReference.rowIndex + 1,
                    key: typedReference.rowKey ? `（${typedReference.rowKey}）` : '',
                  })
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
                    ? messageText('diagnostics.returnReferenceWithPrefix', {
                        label: node.label,
                        prefix: rowPrefix,
                        reference: typedReference.reference,
                      })
                    : messageText('diagnostics.returnReference', {
                        label: node.label,
                        reference: typedReference.reference,
                      }),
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
                messageText('diagnostics.contextReferenceMissing', {
                  label: node.label,
                  reference,
                }),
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
                messageText('diagnostics.fileReferenceMissing', { label: node.label, reference }),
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
                  ? messageText('diagnostics.row', {
                      index: mapReference.rowIndex + 1,
                      key: mapReference.rowKey ? `（${mapReference.rowKey}）` : '',
                    })
                  : messageText('diagnostics.mapping', { field: mapKey }),
              ) ??
                createDiagnostic(
                  context,
                  'GW_MAP_REF_NOT_FOUND',
                  typeof mapReference.rowIndex === 'number'
                    ? messageText('diagnostics.fieldReferenceWithPrefix', {
                        label: node.label,
                        reference,
                        prefix: messageText('diagnostics.row', {
                          index: mapReference.rowIndex + 1,
                          key: mapReference.rowKey ? `（${mapReference.rowKey}）` : '',
                        }),
                      })
                    : messageText('diagnostics.fieldReferenceWithPrefix', {
                        label: node.label,
                        reference,
                        prefix: messageText('diagnostics.mapping', { field: mapKey }),
                      }),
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
                  messageText('diagnostics.rowField', { index: rowIndex + 1, field: column.key }),
                ) ??
                  createDiagnostic(
                    context,
                    'GW_LIST_REF_NOT_FOUND',
                    messageText('diagnostics.fieldReferenceWithPrefix', {
                      label: node.label,
                      prefix: messageText('diagnostics.rowField', {
                        index: rowIndex + 1,
                        field: column.key,
                      }),
                      reference,
                    }),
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
                messageText('diagnostics.validationFieldMissing', {
                  label: node.label,
                  field: checkField,
                }),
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
          messageText('diagnostics.jsonParseFailed', { label: node.label }),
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
