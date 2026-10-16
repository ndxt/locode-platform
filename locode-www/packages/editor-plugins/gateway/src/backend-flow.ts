import type { ContractPort } from '@shenbi/schema';
import { normalizeGatewayApiDescription } from '@shenbi/schema';
import type {
  GatewayBranchCondition,
  GatewayDocumentMeta,
  GatewayDocumentSchema,
  GatewayEdge,
  GatewayNodeKind,
  GatewayTaskType,
} from './types';
import {
  getBranchConditions,
  getContractInputs,
  getContractOutputs,
  getGatewayDefaultMeta,
  getNodeContract,
} from './types';

export interface BackendOptFlowNode {
  id: string;
  type: string;
  name: string;
  description?: string | undefined;
  exceptionAsError?: boolean | undefined;
  logLevel?: string | undefined;
  callParams: Record<string, unknown>;
  position: { x: number; y: number };
}

export interface BackendOptFlowEdgeLayout {
  labelPoint: { x: number; y: number };
  pointsList: Array<{ x: number; y: number }>;
}

export interface BackendOptFlowEdge {
  id: string;
  label?: string | undefined;
  sourceNodeId: string;
  targetNodeId: string;
  stepOrder: string;
  edgeType: 'T' | 'P';
  expression?: string | undefined;
  description?: string | undefined;
  layout: BackendOptFlowEdgeLayout;
}

export interface BackendOptFlowDocument {
  description?: string | undefined;
  nodes: BackendOptFlowNode[];
  edges: BackendOptFlowEdge[];
}

export interface BackendOptApiDraftLike {
  moduleId?: string | undefined;
  optApiId?: string | undefined;
  optName?: string | undefined;
  optDesc?: string | undefined;
  routeUrl?: string | undefined;
  taskType?: string | undefined;
  taskCron?: string | undefined;
  requestBodyType?: string | undefined;
  exitWhenError?: boolean | undefined;
  logLevel?: number | undefined;
  apiTag?: string | undefined;
  fakeData?: string | undefined;
  dataOptDescJson?: unknown;
  extProps?: unknown;
  schemaProps?: unknown;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function kebabToCamel(value: string): string {
  return value.replace(/-([a-z])/g, (_match, letter: string) => letter.toUpperCase());
}

function camelToKebab(value: string): string {
  return value.replace(/([a-z0-9])([A-Z])/g, '$1-$2').toLowerCase();
}

const FRONTEND_TO_BACKEND_KIND: Partial<Record<GatewayNodeKind, string>> = {
  end: 'results',
  'loop-start': 'cycle',
  'loop-end': 'finishCycle',
  'loop-break': 'jumpCycle',
  'loop-continue': 'jumpCycle',
  'call-module': 'callModule',
  'define-data': 'defineData',
  'job-submit': 'jobSubmit',
  'job-dependency': 'jobDependency',
  'job-run-query': 'jobRunQuery',
  'job-run-control': 'jobRunControl',
};

const BACKEND_TO_FRONTEND_KIND: Record<string, GatewayNodeKind> = {
  htmlParse: 'htmlParse',
  results: 'end',
  cycle: 'loop-start',
  finishCycle: 'loop-end',
  callModule: 'call-module',
  sqlQuery: 'sql-query',
  sqlRun: 'sql-run',
  sqlWrite: 'sql-write',
  defineData: 'define-data',
  interLine: 'inter-line',
  crossTable: 'cross-table',
  sortAsTree: 'sort-as-tree',
  toTree: 'to-tree',
  esQuery: 'es-query',
  esWrite: 'es-write',
  redisRead: 'redis-read',
  redisWrite: 'redis-write',
  excelIn: 'excel-in',
  excelOut: 'excel-out',
  markShade: 'mark-shade',
  qrCode: 'qr-code',
  fileLoad: 'file-load',
  fileSave: 'file-save',
  fileDelete: 'file-delete',
  fileAuth: 'file-auth',
  chartImage: 'chart-image',
  toPdf: 'to-pdf',
  ftpUpload: 'ftp-upload',
  ftpDownload: 'ftp-download',
  fileCheck: 'file-check',
  fileMerge: 'file-merge',
  csvRead: 'csv-read',
  csvWrite: 'csv-write',
  objRead: 'obj-read',
  objWrite: 'obj-write',
  sqliteOut: 'sqlite-out',
  sqliteIn: 'sqlite-in',
  createFlow: 'create-flow',
  submitFlow: 'submit-flow',
  taskList: 'task-list',
  taskManager: 'task-manager',
  flowRuntime: 'flow-runtime',
  flowStatus: 'flow-status',
  flowDispatch: 'flow-dispatch',
  unitFilter: 'unit-filter',
  userFilter: 'user-filter',
  userManager: 'user-manager',
  unitManager: 'unit-manager',
  userRoleM: 'user-role-m',
  userUnitM: 'user-unit-m',
  userRoleQ: 'user-role-q',
  userUnitQ: 'user-unit-q',
  logWrite: 'log-write',
  logQuery: 'log-query',
  serialNumber: 'serial-number',
  sessionData: 'session-data',
  workCalendar: 'work-calendar',
  jobSubmit: 'job-submit',
  jobDependency: 'job-dependency',
  jobRunQuery: 'job-run-query',
  jobRunControl: 'job-run-control',
};

function gatewayKindToBackendType(kind: GatewayNodeKind): string {
  return FRONTEND_TO_BACKEND_KIND[kind] ?? kebabToCamel(kind);
}

function backendTypeToGatewayKind(
  type: string,
  callParams?: Record<string, unknown>,
): GatewayNodeKind {
  if (type === 'jumpCycle') {
    return callParams?.endType === 'break' ? 'loop-break' : 'loop-continue';
  }
  return BACKEND_TO_FRONTEND_KIND[type] ?? (camelToKebab(type) as GatewayNodeKind);
}

function sanitizeNodeConfigForBackend(
  kind: GatewayNodeKind,
  config: Record<string, unknown>,
): Record<string, unknown> {
  const nextConfig = { ...normalizeCurrentGatewayNodeConfig(kind, config) };
  delete nextConfig.description;
  delete nextConfig.exceptionAsError;
  delete nextConfig.logLevel;
  delete nextConfig.name;

  if (kind === 'start') {
    delete nextConfig.path;
    delete nextConfig.httpMethod;
  }

  if (kind === 'branch') {
    delete nextConfig.conditions;
    delete nextConfig.elseBranch;
  }

  // Gateway nodes materialize defaults in the editor config.  When an explicit relation
  // path is selected, omit only the materialized legacy depth default so the backend can
  // still reject a genuinely user-specified withChildrenDeep value as a conflict.
  if ((kind === 'query' || kind === 'update') && Array.isArray(nextConfig.relations)) {
    const defaultDepth = 1;
    if (nextConfig.withChildrenDeep === defaultDepth) {
      delete nextConfig.withChildrenDeep;
    }
  }

  if (kind === 'loop-break') {
    nextConfig.endType = 'break';
  }

  if (kind === 'loop-continue') {
    nextConfig.endType = 'continue';
  }

  return nextConfig;
}

function sanitizeNodeConfigForFrontend(
  kind: GatewayNodeKind,
  backendType: string,
  callParams: Record<string, unknown>,
): Record<string, unknown> {
  const nextConfig = { ...callParams };

  if (backendType === 'jumpCycle') {
    delete nextConfig.endType;
  }

  if (kind === 'branch') {
    delete nextConfig.conditions;
    delete nextConfig.elseBranch;
  }

  return normalizeCurrentGatewayNodeConfig(kind, nextConfig);
}

function normalizeCurrentGatewayNodeConfig(
  kind: GatewayNodeKind,
  config: Record<string, unknown>,
): Record<string, unknown> {
  const nextConfig = { ...config };

  if (kind === 'end') {
    if (
      typeof nextConfig.returnData !== 'string' &&
      typeof nextConfig.resultDataName === 'string' &&
      nextConfig.resultDataName.trim()
    ) {
      nextConfig.returnData = nextConfig.resultDataName.trim();
    }
    delete nextConfig.resultDataName;
  }

  if (kind === 'script') {
    if (typeof nextConfig.scriptText !== 'string' && typeof nextConfig.code === 'string') {
      nextConfig.scriptText = nextConfig.code;
    }
    if (typeof nextConfig.scriptType !== 'string' || !nextConfig.scriptType.trim()) {
      nextConfig.scriptType = 'js';
    }
    delete nextConfig.code;
    delete nextConfig.variableName;
  }

  if (kind === 'define-data') {
    if (
      !Object.prototype.hasOwnProperty.call(nextConfig, 'jsonValue') &&
      Object.prototype.hasOwnProperty.call(nextConfig, 'value')
    ) {
      nextConfig.jsonValue = nextConfig.value;
    }
    delete nextConfig.value;
    delete nextConfig.variableName;
  }

  if (
    (kind === 'update' || kind === 'filter') &&
    typeof nextConfig.data === 'string' &&
    nextConfig.data.trim()
  ) {
    nextConfig.data = {
      __type__: 'variable',
      value: nextConfig.data.trim(),
    };
  }

  if (
    (kind === 'append' || kind === 'check') &&
    typeof nextConfig.targetData === 'string' &&
    nextConfig.targetData.trim()
  ) {
    nextConfig.targetData = {
      __type__: 'leftValue',
      value: nextConfig.targetData.trim(),
    };
  }

  if (kind === 'call-module') {
    if (
      typeof nextConfig.moduleOptId === 'string' &&
      !Object.prototype.hasOwnProperty.call(nextConfig, 'optApiId')
    ) {
      nextConfig.optApiId = nextConfig.moduleOptId;
    }
    if (
      Object.prototype.hasOwnProperty.call(nextConfig, 'paramsData') &&
      !Object.prototype.hasOwnProperty.call(nextConfig, 'requestParams')
    ) {
      nextConfig.requestParams = nextConfig.paramsData;
    }
    delete nextConfig.moduleOptId;
    delete nextConfig.paramsData;
  }

  return nextConfig;
}

function getNodeDescription(config: Record<string, unknown>): string | undefined {
  return typeof config.description === 'string' && config.description.trim()
    ? config.description.trim()
    : undefined;
}

function getNodeExceptionAsError(config: Record<string, unknown>): boolean {
  return config.exceptionAsError === true;
}

function mapDocumentLogLevelToNodeLogLevel(logLevel?: number): string {
  if (typeof logLevel === 'number') {
    if (logLevel >= 7) {
      return 'debug';
    }
    if (logLevel >= 3) {
      return 'info';
    }
  }
  return 'error';
}

function getNodeLogLevel(config: Record<string, unknown>, meta: GatewayDocumentMeta): string {
  return typeof config.logLevel === 'string' && config.logLevel.trim()
    ? config.logLevel.trim()
    : mapDocumentLogLevelToNodeLogLevel(meta.logLevel ?? getGatewayDefaultMeta().logLevel);
}

function getHttpMethodForTaskType(taskType: GatewayTaskType): string | undefined {
  switch (taskType) {
    case 'P':
      return 'POST';
    case 'U':
      return 'PUT';
    case 'D':
      return 'DELETE';
    case 'G':
      return 'GET';
    default:
      return undefined;
  }
}

function getTaskTypeFromHttpMethod(method?: string): GatewayTaskType {
  switch ((method ?? '').toUpperCase()) {
    case 'POST':
      return 'P';
    case 'PUT':
      return 'U';
    case 'DELETE':
      return 'D';
    case 'GET':
    default:
      return 'G';
  }
}

function normalizeMeta(document: GatewayDocumentSchema): GatewayDocumentMeta {
  const startNode = document.nodes.find((node) => node.kind === 'start');
  const startConfig = isRecord(startNode?.config) ? startNode.config : undefined;
  const startTaskType = getTaskTypeFromHttpMethod(
    typeof startConfig?.httpMethod === 'string' ? startConfig.httpMethod : undefined,
  );
  const metaTaskType = document.meta?.taskType;
  const taskType = metaTaskType ?? startTaskType;
  const routeUrl =
    typeof document.meta?.routeUrl === 'string' && document.meta.routeUrl.trim()
      ? document.meta.routeUrl.trim()
      : isHttpGatewayTaskType(taskType) &&
          typeof startConfig?.path === 'string' &&
          startConfig.path.trim()
        ? startConfig.path.trim()
        : '/';

  const meta = getGatewayDefaultMeta({
    ...normalizeGatewayApiDescription(document).meta,
    routeUrl,
    taskType,
  });
  // Defaults for new documents must not manufacture persisted optional fields on read/save.
  if (document.meta?.requestBodyType === undefined) {
    delete meta.requestBodyType;
  }
  return meta;
}

export function applyGatewayMetaToDocument(document: GatewayDocumentSchema): GatewayDocumentSchema {
  const meta = normalizeMeta(document);
  const httpMethod = getHttpMethodForTaskType(meta.taskType);

  const nodes = document.nodes.map((node) => {
    const normalizedConfig = normalizeCurrentGatewayNodeConfig(node.kind, node.config);
    if (node.kind !== 'start') {
      if (node.kind === 'branch') {
        return {
          ...node,
          config: {
            ...normalizedConfig,
            conditions: getBranchConditions(normalizedConfig),
            elseBranch: normalizedConfig.elseBranch !== false,
          },
        };
      }
      return {
        ...node,
        config: normalizedConfig,
      };
    }

    return {
      ...node,
      config: {
        ...normalizedConfig,
        path: meta.routeUrl,
        ...(httpMethod ? { httpMethod } : {}),
      },
    };
  });

  return {
    ...document,
    nodes,
    meta,
  };
}

function buildEdgeLayout(
  sourceNode: GatewayDocumentSchema['nodes'][number] | undefined,
  targetNode: GatewayDocumentSchema['nodes'][number] | undefined,
): BackendOptFlowEdgeLayout {
  const sourcePoint = sourceNode?.position ?? { x: 0, y: 0 };
  const targetPoint = targetNode?.position ?? { x: 0, y: 0 };
  return {
    labelPoint: {
      x: (sourcePoint.x + targetPoint.x) / 2,
      y: (sourcePoint.y + targetPoint.y) / 2,
    },
    pointsList: [
      { x: sourcePoint.x, y: sourcePoint.y },
      { x: targetPoint.x, y: targetPoint.y },
    ],
  };
}

function getDefaultPortId(kind: GatewayNodeKind, direction: 'input' | 'output'): string {
  const contract = getNodeContract(kind);
  const ports = direction === 'input' ? getContractInputs(contract) : getContractOutputs(contract);
  return ports[0]?.id ?? (direction === 'input' ? 'input' : 'output');
}

function getEdgeExpressionAndOrder(
  edge: GatewayDocumentSchema['edges'][number],
  sourceNode: GatewayDocumentSchema['nodes'][number] | undefined,
  edgeIndex: number,
): Pick<BackendOptFlowEdge, 'label' | 'expression' | 'stepOrder'> {
  if (sourceNode?.kind !== 'branch') {
    return {
      label: undefined,
      expression: undefined,
      stepOrder: String(edgeIndex + 1),
    };
  }

  const conditions = getBranchConditions(sourceNode.config);
  if (edge.sourceHandle === 'else') {
    return {
      label: '否则',
      expression: 'else',
      stepOrder: String(conditions.length + 1),
    };
  }

  const condition = conditions.find((item) => item.id === edge.sourceHandle);
  return {
    label: condition?.name,
    expression: condition?.expression || edge.sourceHandle,
    stepOrder: String(condition?.order ?? edgeIndex + 1),
  };
}

function normalizeDocumentParams(value: unknown): Record<string, unknown> | undefined {
  if (!isRecord(value) || Object.keys(value).length === 0) {
    return undefined;
  }
  return value;
}

function extractDraftMeta(draft: BackendOptApiDraftLike): GatewayDocumentMeta {
  const taskType =
    typeof draft.taskType === 'string' && draft.taskType.trim()
      ? draft.taskType.trim().toUpperCase()
      : undefined;

  const meta = getGatewayDefaultMeta({
    ...(typeof draft.moduleId === 'string' ? { moduleId: draft.moduleId } : {}),
    ...(taskType ? { taskType: taskType as GatewayTaskType } : {}),
    ...(typeof draft.routeUrl === 'string' ? { routeUrl: draft.routeUrl } : {}),
    ...(typeof draft.taskCron === 'string' ? { taskCron: draft.taskCron } : {}),
    ...(typeof draft.requestBodyType === 'string'
      ? { requestBodyType: draft.requestBodyType }
      : {}),
    ...(typeof draft.optDesc === 'string' ? { optDesc: draft.optDesc } : {}),
    ...(typeof draft.exitWhenError === 'boolean' ? { exitWhenError: draft.exitWhenError } : {}),
    ...(typeof draft.logLevel === 'number' ? { logLevel: draft.logLevel } : {}),
    ...(typeof draft.apiTag === 'string' ? { apiTag: draft.apiTag } : {}),
    ...(typeof draft.fakeData === 'string' ? { fakeData: draft.fakeData } : {}),
    ...extractJobMeta(draft.extProps),
  });
  // A missing backend column must neither inject obj nor overwrite a stored explicit value.
  if (typeof draft.requestBodyType !== 'string') {
    delete meta.requestBodyType;
  }
  return meta;
}

/** 将后端 canonical 的 extProps.job 投影回配置面板的扁平字段。 */
function extractJobMeta(extProps: unknown): Partial<GatewayDocumentMeta> {
  if (!isRecord(extProps) || !isRecord(extProps.job)) {
    return {};
  }
  const job = extProps.job;
  const next: Partial<GatewayDocumentMeta> = {};
  if (Array.isArray(job.upstreamDeps)) {
    next.jobUpstreamDeps = job.upstreamDeps
      .filter((item): item is string => typeof item === 'string' && item.trim().length > 0)
      .join(',');
  }
  if (typeof job.businessDateExpr === 'string') {
    next.jobBusinessDateExpr = job.businessDateExpr;
  }
  if (typeof job.retryCount === 'number' && Number.isFinite(job.retryCount)) {
    next.jobRetryCount = String(job.retryCount);
  }
  if (typeof job.retryIntervalSeconds === 'number' && Number.isFinite(job.retryIntervalSeconds)) {
    next.jobRetryIntervalSeconds = String(job.retryIntervalSeconds);
  }
  if (typeof job.timeoutSeconds === 'number' && Number.isFinite(job.timeoutSeconds)) {
    next.jobTimeoutSeconds = String(job.timeoutSeconds);
  }
  if (Array.isArray(job.alertTargets)) {
    next.jobAlertTargets = job.alertTargets
      .filter((item): item is string => typeof item === 'string' && item.trim().length > 0)
      .join(',');
  }
  return next;
}

function extractStoredGatewayDocument(schemaProps: unknown): GatewayDocumentSchema | undefined {
  if (!isRecord(schemaProps)) {
    return undefined;
  }
  const stored = schemaProps.gatewayEditorDocument;
  if (
    isRecord(stored) &&
    stored.type === 'api-gateway' &&
    Array.isArray(stored.nodes) &&
    Array.isArray(stored.edges)
  ) {
    return stored as unknown as GatewayDocumentSchema;
  }
  return undefined;
}

function extractStoredGatewayMeta(value: unknown): Partial<GatewayDocumentMeta> {
  if (!isRecord(value) || !isRecord(value.meta)) {
    return {};
  }
  return value.meta as Partial<GatewayDocumentMeta>;
}

function extractDocumentParams(extProps: unknown): Record<string, unknown> | undefined {
  if (!isRecord(extProps)) {
    return undefined;
  }
  return normalizeDocumentParams(extProps.params);
}

function extractLegacyGatewayDocumentFromDataOptDesc(
  dataOptDescJson: unknown,
  draft: BackendOptApiDraftLike,
  fallback: { id?: string | undefined; name?: string | undefined } | undefined,
  mergedMeta: GatewayDocumentMeta,
): GatewayDocumentSchema | undefined {
  if (
    !isRecord(dataOptDescJson) ||
    !Array.isArray(dataOptDescJson.nodes) ||
    !Array.isArray(dataOptDescJson.edges)
  ) {
    return undefined;
  }
  const hasGatewayNode = dataOptDescJson.nodes.some(
    (node) => isRecord(node) && typeof node.kind === 'string',
  );
  const hasGatewayEdge = dataOptDescJson.edges.some(
    (edge) => isRecord(edge) && typeof edge.source === 'string' && typeof edge.target === 'string',
  );
  if (!hasGatewayNode && !hasGatewayEdge) {
    return undefined;
  }
  const params =
    normalizeDocumentParams(dataOptDescJson.params) ??
    extractDocumentParams(draft.extProps) ??
    extractDocumentParams(draft.schemaProps);
  const documentMeta = {
    ...extractStoredGatewayMeta(dataOptDescJson),
    ...extractStoredGatewayMeta(draft.schemaProps),
    ...mergedMeta,
  };

  return applyGatewayMetaToDocument({
    id:
      (typeof dataOptDescJson.id === 'string' && dataOptDescJson.id) ||
      draft.optApiId ||
      fallback?.id ||
      'gateway',
    name:
      (typeof dataOptDescJson.name === 'string' && dataOptDescJson.name) ||
      draft.optName ||
      fallback?.name ||
      'API Workflow',
    type: 'api-gateway',
    nodes: dataOptDescJson.nodes as GatewayDocumentSchema['nodes'],
    edges: dataOptDescJson.edges as GatewayDocumentSchema['edges'],
    ...(isRecord(draft.extProps) ? { extProps: structuredClone(draft.extProps) } : {}),
    ...(params ? { params } : {}),
    meta: documentMeta,
  });
}

function buildBranchConfigFromEdges(edges: BackendOptFlowEdge[]): {
  conditions: GatewayBranchCondition[];
  elseBranch: boolean;
} {
  const orderedEdges = edges
    .slice()
    .sort((left, right) => Number(left.stepOrder) - Number(right.stepOrder));
  const conditions: GatewayBranchCondition[] = [];
  let elseBranch = false;

  for (const edge of orderedEdges) {
    if ((edge.expression ?? '').toLowerCase() === 'else') {
      elseBranch = true;
      continue;
    }
    const order = Number(edge.stepOrder) || conditions.length + 1;
    conditions.push({
      id: `condition-${order}`,
      name: edge.label?.trim() || `条件 ${order}`,
      expression: edge.expression ?? '',
      order,
    });
  }

  return {
    conditions:
      conditions.length > 0
        ? conditions
        : [
            { id: 'true', name: '是', expression: '', order: 1 },
            { id: 'false', name: '否', expression: '', order: 2 },
          ],
    elseBranch,
  };
}

function findDefaultTargetHandle(kind: GatewayNodeKind): string {
  return getDefaultPortId(kind, 'input');
}

function findDefaultSourceHandle(kind: GatewayNodeKind): string {
  return getDefaultPortId(kind, 'output');
}

export function gatewayDocumentToBackendFlow(
  document: GatewayDocumentSchema,
): BackendOptFlowDocument {
  const normalizedDocument = applyGatewayMetaToDocument(document);
  const meta = normalizedDocument.meta ?? getGatewayDefaultMeta();
  const nodesById = new Map(normalizedDocument.nodes.map((node) => [node.id, node]));

  return {
    description: meta.optDesc || normalizedDocument.name,
    nodes: normalizedDocument.nodes.map((node) => ({
      id: node.id,
      type: gatewayKindToBackendType(node.kind),
      name: node.label,
      ...(getNodeDescription(node.config) ? { description: getNodeDescription(node.config) } : {}),
      exceptionAsError: getNodeExceptionAsError(node.config),
      logLevel: getNodeLogLevel(node.config, meta),
      callParams: sanitizeNodeConfigForBackend(node.kind, node.config),
      position: node.position,
    })),
    edges: normalizedDocument.edges.map((edge, edgeIndex) => {
      const sourceNode = nodesById.get(edge.source);
      const targetNode = nodesById.get(edge.target);
      const branchInfo = getEdgeExpressionAndOrder(edge, sourceNode, edgeIndex);
      return {
        id: edge.id,
        sourceNodeId: edge.source,
        targetNodeId: edge.target,
        stepOrder: branchInfo.stepOrder,
        edgeType: 'T',
        ...(branchInfo.label ? { label: branchInfo.label } : {}),
        ...(branchInfo.expression ? { expression: branchInfo.expression } : {}),
        layout: buildEdgeLayout(sourceNode, targetNode),
      };
    }),
  };
}

export function backendDraftToGatewayDocument(
  draft: BackendOptApiDraftLike,
  fallback?: { id?: string | undefined; name?: string | undefined },
): GatewayDocumentSchema {
  const storedDocument = extractStoredGatewayDocument(draft.schemaProps);
  const mergedMeta = extractDraftMeta(draft);
  if (storedDocument) {
    const mergedDocument: GatewayDocumentSchema = {
      ...storedDocument,
      ...(isRecord(draft.extProps) ? { extProps: structuredClone(draft.extProps) } : {}),
      id: draft.optApiId ?? storedDocument.id ?? fallback?.id ?? 'gateway',
      name: draft.optName ?? storedDocument.name ?? fallback?.name ?? 'API Workflow',
      ...(extractDocumentParams(draft.extProps)
        ? { params: extractDocumentParams(draft.extProps) }
        : {}),
      meta: {
        ...(storedDocument.meta ?? {}),
        ...mergedMeta,
      },
    };

    const httpMethod = getHttpMethodForTaskType(mergedDocument.meta?.taskType ?? 'G');
    return applyGatewayMetaToDocument({
      ...mergedDocument,
      nodes: mergedDocument.nodes.map((node) =>
        node.kind === 'start'
          ? {
              ...node,
              config: {
                ...node.config,
                path: mergedDocument.meta?.routeUrl ?? node.config.path,
                ...(httpMethod ? { httpMethod } : {}),
              },
            }
          : node,
      ),
    });
  }

  const legacyGatewayDocument = extractLegacyGatewayDocumentFromDataOptDesc(
    draft.dataOptDescJson,
    draft,
    fallback,
    mergedMeta,
  );
  if (legacyGatewayDocument) {
    return legacyGatewayDocument;
  }

  const flow = isRecord(draft.dataOptDescJson)
    ? (draft.dataOptDescJson as unknown as BackendOptFlowDocument)
    : ({ nodes: [], edges: [] } as BackendOptFlowDocument);
  const branchEdgeMap = new Map<string, BackendOptFlowEdge[]>();
  for (const edge of Array.isArray(flow.edges) ? flow.edges : []) {
    if (typeof edge.sourceNodeId !== 'string') {
      continue;
    }
    const list = branchEdgeMap.get(edge.sourceNodeId) ?? [];
    list.push(edge);
    branchEdgeMap.set(edge.sourceNodeId, list);
  }

  const nodes = (Array.isArray(flow.nodes) ? flow.nodes : []).map((node) => {
    const callParams = isRecord(node.callParams) ? node.callParams : {};
    const kind = backendTypeToGatewayKind(node.type, callParams);
    const baseConfig = sanitizeNodeConfigForFrontend(kind, node.type, callParams);
    const branchConfig =
      kind === 'branch' ? buildBranchConfigFromEdges(branchEdgeMap.get(node.id) ?? []) : undefined;

    return {
      id: node.id,
      kind,
      label: node.name || node.type,
      position: isRecord(node.position)
        ? (node.position as { x: number; y: number })
        : { x: 0, y: 0 },
      config: {
        ...baseConfig,
        ...(typeof node.description === 'string' ? { description: node.description } : {}),
        ...(typeof node.exceptionAsError === 'boolean'
          ? { exceptionAsError: node.exceptionAsError }
          : {}),
        ...(typeof node.logLevel === 'string' ? { logLevel: node.logLevel } : {}),
        ...(branchConfig ?? {}),
      },
    };
  });

  const nodeMap = new Map(nodes.map((node) => [node.id, node]));
  const edges = (Array.isArray(flow.edges) ? flow.edges : []).map((edge) => {
    const sourceNode = nodeMap.get(edge.sourceNodeId);
    const targetNode = nodeMap.get(edge.targetNodeId);

    let sourceHandle = sourceNode ? findDefaultSourceHandle(sourceNode.kind) : 'output';
    if (sourceNode?.kind === 'branch') {
      if ((edge.expression ?? '').toLowerCase() === 'else') {
        sourceHandle = 'else';
      } else {
        const conditions = getBranchConditions(sourceNode.config);
        const matched =
          conditions.find((condition) => condition.expression === edge.expression) ??
          conditions.find((condition) => condition.order === (Number(edge.stepOrder) || -1));
        sourceHandle = matched?.id ?? `condition-${edge.stepOrder || '1'}`;
      }
    }

    return {
      id: edge.id,
      source: edge.sourceNodeId,
      sourceHandle,
      target: edge.targetNodeId,
      targetHandle: targetNode ? findDefaultTargetHandle(targetNode.kind) : 'input',
    };
  });

  return applyGatewayMetaToDocument({
    id: draft.optApiId ?? fallback?.id ?? 'gateway',
    name: draft.optName ?? fallback?.name ?? 'API Workflow',
    type: 'api-gateway',
    nodes,
    edges,
    ...(isRecord(draft.extProps) ? { extProps: structuredClone(draft.extProps) } : {}),
    ...(extractDocumentParams(draft.extProps)
      ? { params: extractDocumentParams(draft.extProps) }
      : {}),
    meta: mergedMeta,
  });
}

export function isHttpGatewayTaskType(
  taskType: GatewayTaskType | string | undefined,
): taskType is Extract<GatewayTaskType, 'G' | 'P' | 'U' | 'D'> {
  return taskType === 'G' || taskType === 'P' || taskType === 'U' || taskType === 'D';
}

export function getGatewayDebugHttpMethod(document: GatewayDocumentSchema): string | undefined {
  const normalizedDocument = applyGatewayMetaToDocument(document);
  return getHttpMethodForTaskType(normalizedDocument.meta?.taskType ?? 'G');
}

export function getGatewayRouteUrl(document: GatewayDocumentSchema): string {
  return applyGatewayMetaToDocument(document).meta?.routeUrl ?? '/';
}

export function buildGatewaySchemaProps(
  document: GatewayDocumentSchema,
  schemaProps?: Record<string, unknown>,
): Record<string, unknown> {
  const normalized = applyGatewayMetaToDocument(document);
  const previousMeta = schemaProps?.meta;
  return {
    ...(schemaProps ?? {}),
    ...(isRecord(previousMeta) && Object.prototype.hasOwnProperty.call(previousMeta, 'optDesc')
      ? { meta: { ...previousMeta, optDesc: normalized.meta?.optDesc ?? null } }
      : {}),
    gatewayEditorDocument: normalized,
  };
}

export function buildGatewayExtProps(
  document: GatewayDocumentSchema,
  extProps?: Record<string, unknown>,
): Record<string, unknown> | undefined {
  const meta = normalizeMeta(document);
  const extensions = { ...(extProps ?? {}), ...(document.extProps ?? {}) };
  const existingJob = isRecord(extensions.job) ? extensions.job : undefined;
  const job = buildJobConfigFromMeta(meta, existingJob);
  const nextExtProps = {
    ...extensions,
    ...(!Array.isArray(extensions.params) &&
    document.params &&
    Object.keys(document.params).length > 0
      ? { params: document.params }
      : {}),
    ...(job ? { job } : {}),
  };
  return Object.keys(nextExtProps).length > 0 ? nextExtProps : undefined;
}

/**
 * 从 meta 的扁平作业字段组装 extProps.job（后端 JobConfig.fromExtProps 读取）。
 * 仅当配置了任意作业属性时输出 job 节点。
 */
function buildJobConfigFromMeta(
  meta: GatewayDocumentMeta,
  existingJob?: Record<string, unknown>,
): Record<string, unknown> | undefined {
  const job: Record<string, unknown> = { ...(existingJob ?? {}) };
  const upstreamDeps = splitCsv(meta.jobUpstreamDeps);
  if (meta.jobUpstreamDeps !== undefined) {
    if (upstreamDeps.length > 0) {
      job.upstreamDeps = upstreamDeps;
    } else {
      delete job.upstreamDeps;
    }
  }
  if (typeof meta.jobBusinessDateExpr === 'string' && meta.jobBusinessDateExpr.trim()) {
    job.businessDateExpr = meta.jobBusinessDateExpr.trim();
  } else if (meta.jobBusinessDateExpr !== undefined) {
    delete job.businessDateExpr;
  }
  const retryCount = parseNumber(meta.jobRetryCount);
  if (meta.jobRetryCount !== undefined && retryCount !== undefined) {
    job.retryCount = retryCount;
  } else if (meta.jobRetryCount !== undefined) {
    delete job.retryCount;
  }
  const retryInterval = parseNumber(meta.jobRetryIntervalSeconds);
  if (meta.jobRetryIntervalSeconds !== undefined && retryInterval !== undefined) {
    job.retryIntervalSeconds = retryInterval;
  } else if (meta.jobRetryIntervalSeconds !== undefined) {
    delete job.retryIntervalSeconds;
  }
  const timeout = parseNumber(meta.jobTimeoutSeconds);
  if (meta.jobTimeoutSeconds !== undefined && timeout !== undefined) {
    job.timeoutSeconds = timeout;
  } else if (meta.jobTimeoutSeconds !== undefined) {
    delete job.timeoutSeconds;
  }
  const alertTargets = splitCsv(meta.jobAlertTargets);
  if (meta.jobAlertTargets !== undefined) {
    if (alertTargets.length > 0) {
      job.alertTargets = alertTargets;
    } else {
      delete job.alertTargets;
    }
  }
  return Object.keys(job).length > 0 ? job : undefined;
}

function splitCsv(value: string | undefined): string[] {
  if (typeof value !== 'string' || !value.trim()) {
    return [];
  }
  return value
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean)
    .filter((item, index, values) => values.indexOf(item) === index);
}

function parseNumber(value: string | undefined): number | undefined {
  if (typeof value !== 'string' || !value.trim()) {
    return undefined;
  }
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : undefined;
}

export function getPortById(
  ports: ContractPort[],
  portId: string | undefined,
): ContractPort | undefined {
  if (!portId) {
    return undefined;
  }
  return ports.find((port) => port.id === portId);
}

export function mapGatewayEdgeToRuntime(edge: GatewayDocumentSchema['edges'][number]): GatewayEdge {
  return {
    id: edge.id,
    source: edge.source,
    sourceHandle: edge.sourceHandle,
    target: edge.target,
    targetHandle: edge.targetHandle,
    type: 'typed',
  };
}
