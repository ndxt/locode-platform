import {
  APPLICATION_MAP_SCHEMA_VERSION,
  type ApplicationMapGraph,
  type ApplicationMapState,
  type ApplicationMapValidationIssue,
  type ApplicationMapValidationResult,
} from './types';

const NODE_KINDS = new Set([
  'application',
  'entry',
  'menu',
  'page',
  'module',
  'interaction',
  'api',
]);

const RELATIONS = new Set([
  'contains',
  'routes',
  'opens',
  'embeds',
  'navigates',
  'calls',
  'custom',
]);

const SYNC_STATUSES = new Set(['planned', 'in-sync', 'unreviewed', 'drift', 'missing']);
const BINDING_TYPES = new Set(['application', 'menu', 'file', 'schema-node', 'action']);
const EDGE_ORIGINS = new Set(['manual', 'scan', 'ai']);

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function isNonBlankString(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0;
}

function isOptionalString(value: unknown): boolean {
  return value === undefined || typeof value === 'string';
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

function validateFieldList(value: unknown): boolean {
  return (
    Array.isArray(value) &&
    value.every(
      (field) =>
        isRecord(field) &&
        isNonBlankString(field.id) &&
        isNonBlankString(field.name) &&
        isOptionalString(field.label) &&
        isOptionalString(field.type) &&
        (field.required === undefined || typeof field.required === 'boolean') &&
        isOptionalString(field.description),
    )
  );
}

function validateApiContract(value: unknown): boolean {
  return (
    value === undefined ||
    (isRecord(value) &&
      isOptionalString(value.method) &&
      isOptionalString(value.path) &&
      isOptionalString(value.requestSummary) &&
      isOptionalString(value.responseSummary))
  );
}

function issue(
  issues: ApplicationMapValidationIssue[],
  code: string,
  message: string,
  target?: string,
): void {
  issues.push({ severity: 'error', code, message, ...(target ? { target } : {}) });
}

export function validateApplicationMapGraph(
  graph: ApplicationMapGraph,
): ApplicationMapValidationResult {
  const issues: ApplicationMapValidationIssue[] = [];
  if (!isRecord(graph)) {
    return {
      ok: false,
      issues: [{ severity: 'error', code: 'MAP_GRAPH_REQUIRED', message: '地图草稿不能为空' }],
    };
  }
  if (!isNonBlankString(graph.id)) issue(issues, 'MAP_ID_REQUIRED', '地图 id 不能为空', 'id');
  if (!isNonBlankString(graph.applicationId)) {
    issue(issues, 'MAP_APPLICATION_REQUIRED', 'applicationId 不能为空', 'applicationId');
  }
  if (!isNonBlankString(graph.name)) issue(issues, 'MAP_NAME_REQUIRED', '地图名称不能为空', 'name');
  if (!['horizontal', 'vertical'].includes(String(graph.layoutDirection))) {
    issue(issues, 'MAP_LAYOUT_DIRECTION_INVALID', '地图布局方向无效', 'layoutDirection');
  }
  if (
    !isRecord(graph.viewport) ||
    !isFiniteNumber(graph.viewport.x) ||
    !isFiniteNumber(graph.viewport.y) ||
    !isFiniteNumber(graph.viewport.zoom) ||
    graph.viewport.zoom <= 0
  ) {
    issue(issues, 'MAP_VIEWPORT_INVALID', '地图视口必须包含有效的 x、y 和 zoom', 'viewport');
  }
  if (typeof graph.showApiNodes !== 'boolean') {
    issue(issues, 'MAP_API_VISIBILITY_INVALID', 'showApiNodes 必须是布尔值', 'showApiNodes');
  }
  if (!Array.isArray(graph.nodes)) issue(issues, 'MAP_NODES_REQUIRED', 'nodes 必须是数组', 'nodes');
  if (!Array.isArray(graph.edges)) issue(issues, 'MAP_EDGES_REQUIRED', 'edges 必须是数组', 'edges');
  if (!Array.isArray(graph.ignoredSourceKeys) || !graph.ignoredSourceKeys.every(isNonBlankString)) {
    issue(
      issues,
      'MAP_IGNORED_SOURCES_INVALID',
      'ignoredSourceKeys 必须是字符串数组',
      'ignoredSourceKeys',
    );
  }
  if (!Array.isArray(graph.diagnostics)) {
    issue(issues, 'MAP_DIAGNOSTICS_INVALID', 'diagnostics 必须是数组', 'diagnostics');
  }
  if (!Array.isArray(graph.unlinkedResources)) {
    issue(
      issues,
      'MAP_UNLINKED_RESOURCES_INVALID',
      'unlinkedResources 必须是数组',
      'unlinkedResources',
    );
  }
  if (!Array.isArray(graph.nodes) || !Array.isArray(graph.edges)) return { ok: false, issues };

  const nodeIds = new Set<string>();
  for (const [index, node] of graph.nodes.entries()) {
    const target = `nodes[${index}]`;
    if (!isRecord(node)) {
      issue(issues, 'MAP_NODE_INVALID', '节点必须是对象', target);
      continue;
    }
    if (!isNonBlankString(node.id)) {
      issue(issues, 'MAP_NODE_ID_REQUIRED', '节点 id 不能为空', target);
    } else {
      if (nodeIds.has(node.id)) {
        issue(issues, 'MAP_NODE_ID_DUPLICATE', `节点 id 重复：${node.id}`, target);
      }
      nodeIds.add(node.id);
    }
    if (typeof node.kind !== 'string' || !NODE_KINDS.has(node.kind))
      issue(issues, 'MAP_NODE_KIND_INVALID', `未知节点类型：${String(node.kind)}`, target);
    if (
      node.kind === 'interaction' &&
      !['modal', 'drawer', 'confirm'].includes(node.interactionKind ?? '')
    ) {
      issue(
        issues,
        'MAP_INTERACTION_KIND_REQUIRED',
        '交互节点必须指定 modal、drawer 或 confirm',
        target,
      );
    }
    if (!isNonBlankString(node.title)) {
      issue(issues, 'MAP_NODE_TITLE_REQUIRED', '节点标题不能为空', target);
    }
    if (
      !isRecord(node.position) ||
      !isFiniteNumber(node.position.x) ||
      !isFiniteNumber(node.position.y)
    ) {
      issue(issues, 'MAP_NODE_POSITION_INVALID', '节点位置必须是有限数字', target);
    }
    if (
      !isRecord(node.spec) ||
      typeof node.spec.summaryMarkdown !== 'string' ||
      typeof node.spec.implementationMarkdown !== 'string' ||
      !validateFieldList(node.spec.fields) ||
      !Array.isArray(node.spec.acceptanceCriteria) ||
      !node.spec.acceptanceCriteria.every(
        (criterion) =>
          isRecord(criterion) &&
          isNonBlankString(criterion.id) &&
          typeof criterion.text === 'string',
      ) ||
      !validateApiContract(node.spec.api)
    ) {
      issue(issues, 'MAP_NODE_SPEC_INVALID', '节点 spec 的说明、字段、接口或验收列表无效', target);
    }
    if (typeof node.syncStatus !== 'string' || !SYNC_STATUSES.has(node.syncStatus)) {
      issue(issues, 'MAP_NODE_SYNC_STATUS_INVALID', '节点同步状态无效', target);
    }
    if (
      node.binding !== undefined &&
      (!isRecord(node.binding) ||
        typeof node.binding.type !== 'string' ||
        !BINDING_TYPES.has(node.binding.type) ||
        !isNonBlankString(node.binding.sourceKey) ||
        !isNonBlankString(node.binding.refId) ||
        !isOptionalString(node.binding.fileId) ||
        !isOptionalString(node.binding.path) ||
        !isOptionalString(node.binding.schemaPath))
    ) {
      issue(issues, 'MAP_NODE_BINDING_INVALID', '来源绑定结构无效', target);
    }
    if (
      node.observed !== undefined &&
      (!isRecord(node.observed) ||
        !isNonBlankString(node.observed.fingerprint) ||
        !isNonBlankString(node.observed.scannedAt) ||
        !isOptionalString(node.observed.title) ||
        !isOptionalString(node.observed.summary) ||
        (node.observed.fields !== undefined && !validateFieldList(node.observed.fields)) ||
        !validateApiContract(node.observed.api) ||
        (node.observed.metadata !== undefined && !isRecord(node.observed.metadata)))
    ) {
      issue(issues, 'MAP_NODE_OBSERVED_INVALID', '节点扫描事实结构无效', target);
    }
    if (node.collapsed !== undefined && typeof node.collapsed !== 'boolean') {
      issue(issues, 'MAP_NODE_COLLAPSED_INVALID', 'collapsed 必须是布尔值', target);
    }
  }

  const edgeIds = new Set<string>();
  for (const [index, edge] of graph.edges.entries()) {
    const target = `edges[${index}]`;
    if (!isRecord(edge)) {
      issue(issues, 'MAP_EDGE_INVALID', '关系必须是对象', target);
      continue;
    }
    if (!isNonBlankString(edge.id)) {
      issue(issues, 'MAP_EDGE_ID_REQUIRED', '关系 id 不能为空', target);
    } else {
      if (edgeIds.has(edge.id)) {
        issue(issues, 'MAP_EDGE_ID_DUPLICATE', `关系 id 重复：${edge.id}`, target);
      }
      edgeIds.add(edge.id);
    }
    if (typeof edge.source !== 'string' || !nodeIds.has(edge.source))
      issue(issues, 'MAP_EDGE_SOURCE_MISSING', `关系起点不存在：${String(edge.source)}`, target);
    if (typeof edge.target !== 'string' || !nodeIds.has(edge.target))
      issue(issues, 'MAP_EDGE_TARGET_MISSING', `关系终点不存在：${String(edge.target)}`, target);
    if (typeof edge.relation !== 'string' || !RELATIONS.has(edge.relation))
      issue(issues, 'MAP_EDGE_RELATION_INVALID', `未知关系类型：${String(edge.relation)}`, target);
    if (typeof edge.origin !== 'string' || !EDGE_ORIGINS.has(edge.origin)) {
      issue(issues, 'MAP_EDGE_ORIGIN_INVALID', '关系来源无效', target);
    }
    if (
      edge.syncStatus !== undefined &&
      (typeof edge.syncStatus !== 'string' || !SYNC_STATUSES.has(edge.syncStatus))
    ) {
      issue(issues, 'MAP_EDGE_SYNC_STATUS_INVALID', '关系同步状态无效', target);
    }
    if (!isOptionalString(edge.label) || !isOptionalString(edge.sourceKey)) {
      issue(issues, 'MAP_EDGE_METADATA_INVALID', '关系标签或来源键无效', target);
    }
  }

  if (Array.isArray(graph.diagnostics)) {
    graph.diagnostics.forEach((diagnostic, index) => {
      if (
        !isRecord(diagnostic) ||
        !isNonBlankString(diagnostic.id) ||
        !['info', 'warning', 'error'].includes(String(diagnostic.severity)) ||
        !isNonBlankString(diagnostic.code) ||
        typeof diagnostic.message !== 'string' ||
        !isOptionalString(diagnostic.nodeId) ||
        !isOptionalString(diagnostic.sourceKey)
      ) {
        issue(issues, 'MAP_DIAGNOSTIC_ITEM_INVALID', '诊断项结构无效', `diagnostics[${index}]`);
      }
    });
  }
  if (Array.isArray(graph.unlinkedResources)) {
    graph.unlinkedResources.forEach((resource, index) => {
      if (
        !isRecord(resource) ||
        !isNonBlankString(resource.id) ||
        !isNonBlankString(resource.name) ||
        !isNonBlankString(resource.type) ||
        !isOptionalString(resource.path)
      ) {
        issue(
          issues,
          'MAP_UNLINKED_RESOURCE_INVALID',
          '未挂接资源结构无效',
          `unlinkedResources[${index}]`,
        );
      }
    });
  }

  return { ok: issues.every((item) => item.severity !== 'error'), issues };
}

export function validateApplicationMapState(
  state: ApplicationMapState,
): ApplicationMapValidationResult {
  const issues: ApplicationMapValidationIssue[] = [];
  if (!isRecord(state)) {
    return {
      ok: false,
      issues: [{ severity: 'error', code: 'MAP_STATE_REQUIRED', message: '应用地图状态不能为空' }],
    };
  }
  if (state.schemaVersion !== APPLICATION_MAP_SCHEMA_VERSION) {
    issue(
      issues,
      'MAP_SCHEMA_VERSION_UNSUPPORTED',
      `不支持的地图版本：${String(state.schemaVersion)}`,
      'schemaVersion',
    );
  }
  if (!Number.isInteger(state.revision) || state.revision < 0) {
    issue(issues, 'MAP_REVISION_INVALID', 'revision 必须是非负整数', 'revision');
  }
  issues.push(...validateApplicationMapGraph(state.draft).issues);
  if (state.baseline) {
    if (!isRecord(state.baseline)) {
      issue(issues, 'MAP_BASELINE_INVALID', '基线必须是对象', 'baseline');
      return { ok: false, issues };
    }
    if (!Number.isInteger(state.baseline.version) || (state.baseline.version as number) < 1) {
      issue(issues, 'MAP_BASELINE_VERSION_INVALID', '基线版本必须是正整数', 'baseline.version');
    }
    if (!isNonBlankString(state.baseline.confirmedAt)) {
      issue(issues, 'MAP_BASELINE_TIME_INVALID', '基线确认时间不能为空', 'baseline.confirmedAt');
    }
    if (!isNonBlankString(state.baseline.confirmedBy)) {
      issue(issues, 'MAP_BASELINE_USER_INVALID', '基线确认人不能为空', 'baseline.confirmedBy');
    }
    issues.push(
      ...validateApplicationMapGraph(state.baseline.graph).issues.map((item) => ({
        ...item,
        target: item.target ? `baseline.graph.${item.target}` : 'baseline.graph',
      })),
    );
  }
  return { ok: issues.every((item) => item.severity !== 'error'), issues };
}
