import {
  APPLICATION_MAP_LEGACY_SCHEMA_VERSION,
  APPLICATION_MAP_SCHEMA_VERSION,
  type ApplicationMapAnyState,
  type ApplicationMapGraph,
  type ApplicationMapGraphV1,
  type ApplicationMapStateV1,
  type ApplicationMapStateV2,
  type ApplicationMapValidationIssue,
  type ApplicationMapValidationResult,
} from './types';

const NODE_KINDS = new Set(['application', 'entry', 'menu', 'surface']);
const SURFACE_KINDS = new Set(['page', 'modal', 'drawer']);
const RELATIONS = new Set(['contains', 'routes', 'opens', 'navigates', 'custom']);
const PRESENTATIONS = new Set(['page', 'modal', 'drawer']);
const LEGACY_NODE_KINDS = new Set([
  'application',
  'entry',
  'menu',
  'page',
  'module',
  'interaction',
  'api',
]);
const LEGACY_RELATIONS = new Set([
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
const ORIGINS = new Set(['manual', 'scan', 'ai']);
const EVIDENCE_ROLES = new Set(['trigger', 'api', 'data', 'component', 'surface']);
const COMPONENT_KINDS = new Set([
  'form',
  'table',
  'details',
  'list',
  'tabs',
  'chart',
  'statistic',
  'embedded-page',
  'other',
]);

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

function issue(
  issues: ApplicationMapValidationIssue[],
  code: string,
  message: string,
  target?: string,
): void {
  issues.push({ severity: 'error', code, message, ...(target ? { target } : {}) });
}

function validBinding(value: unknown): boolean {
  return (
    isRecord(value) &&
    typeof value.type === 'string' &&
    BINDING_TYPES.has(value.type) &&
    isNonBlankString(value.sourceKey) &&
    isNonBlankString(value.refId) &&
    isOptionalString(value.fileId) &&
    isOptionalString(value.path) &&
    isOptionalString(value.schemaPath)
  );
}

function validObserved(value: unknown): boolean {
  if (
    !isRecord(value) ||
    !isNonBlankString(value.fingerprint) ||
    !isNonBlankString(value.scannedAt)
  ) {
    return false;
  }
  if (!isOptionalString(value.title) || !isOptionalString(value.descriptionMarkdown)) return false;
  if (value.metadata !== undefined && !isRecord(value.metadata)) return false;
  if (
    value.components !== undefined &&
    (!Array.isArray(value.components) ||
      !value.components.every(
        (component) =>
          isRecord(component) &&
          isNonBlankString(component.id) &&
          typeof component.kind === 'string' &&
          COMPONENT_KINDS.has(component.kind) &&
          isNonBlankString(component.label) &&
          isNonBlankString(component.sourceKey) &&
          isOptionalString(component.fileId) &&
          isOptionalString(component.schemaPath),
      ))
  ) {
    return false;
  }
  if (
    value.evidence !== undefined &&
    (!Array.isArray(value.evidence) ||
      !value.evidence.every(
        (evidence) =>
          isRecord(evidence) &&
          isNonBlankString(evidence.id) &&
          typeof evidence.role === 'string' &&
          EVIDENCE_ROLES.has(evidence.role) &&
          isNonBlankString(evidence.sourceKey) &&
          isOptionalString(evidence.type) &&
          isOptionalString(evidence.refId) &&
          isOptionalString(evidence.fileId) &&
          isOptionalString(evidence.path) &&
          isOptionalString(evidence.schemaPath) &&
          isOptionalString(evidence.label),
      ))
  ) {
    return false;
  }
  return true;
}

function validateCommonGraphFields(
  graph: Record<string, unknown>,
  issues: ApplicationMapValidationIssue[],
): void {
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
}

function validateDiagnosticsAndUnlinked(
  graph: Record<string, unknown>,
  issues: ApplicationMapValidationIssue[],
): void {
  if (Array.isArray(graph.diagnostics)) {
    graph.diagnostics.forEach((diagnostic, index) => {
      if (
        !isRecord(diagnostic) ||
        !isNonBlankString(diagnostic.id) ||
        !['info', 'warning', 'error'].includes(String(diagnostic.severity)) ||
        !isNonBlankString(diagnostic.code) ||
        typeof diagnostic.message !== 'string' ||
        !isOptionalString(diagnostic.nodeId) ||
        !isOptionalString(diagnostic.featureId) ||
        !isOptionalString(diagnostic.menuItemId) ||
        !isOptionalString(diagnostic.resourceId) ||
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
}

function validateFeature(
  feature: unknown,
  target: string,
  issues: ApplicationMapValidationIssue[],
  featureIds: Set<string>,
): void {
  if (!isRecord(feature)) {
    issue(issues, 'MAP_FEATURE_INVALID', '功能点必须是对象', target);
    return;
  }
  if (!isNonBlankString(feature.id)) {
    issue(issues, 'MAP_FEATURE_ID_REQUIRED', '功能点 id 不能为空', target);
  } else if (featureIds.has(feature.id)) {
    issue(issues, 'MAP_FEATURE_ID_DUPLICATE', `功能点 id 重复：${feature.id}`, target);
  } else {
    featureIds.add(feature.id);
  }
  if (!isNonBlankString(feature.title))
    issue(issues, 'MAP_FEATURE_TITLE_REQUIRED', '功能点标题不能为空', target);
  if (typeof feature.descriptionMarkdown !== 'string') {
    issue(issues, 'MAP_FEATURE_DESCRIPTION_INVALID', '功能点说明必须是字符串', target);
  }
  if (typeof feature.origin !== 'string' || !ORIGINS.has(feature.origin)) {
    issue(issues, 'MAP_FEATURE_ORIGIN_INVALID', '功能点来源无效', target);
  }
  if (typeof feature.syncStatus !== 'string' || !SYNC_STATUSES.has(feature.syncStatus)) {
    issue(issues, 'MAP_FEATURE_SYNC_STATUS_INVALID', '功能点同步状态无效', target);
  }
  if (feature.binding !== undefined && !validBinding(feature.binding)) {
    issue(issues, 'MAP_FEATURE_BINDING_INVALID', '功能点来源绑定结构无效', target);
  }
  if (feature.observed !== undefined && !validObserved(feature.observed)) {
    issue(issues, 'MAP_FEATURE_OBSERVED_INVALID', '功能点扫描事实结构无效', target);
  }
  if (
    feature.implementationResourceIds !== undefined &&
    (!Array.isArray(feature.implementationResourceIds) ||
      !feature.implementationResourceIds.every(isNonBlankString) ||
      new Set(feature.implementationResourceIds).size !== feature.implementationResourceIds.length)
  ) {
    issue(
      issues,
      'MAP_FEATURE_RESOURCES_INVALID',
      '功能点实现资源引用必须是无重复的非空字符串数组',
      target,
    );
  }
}

function validateMenuItems(
  value: unknown,
  target: string,
  ownerId: string,
  issues: ApplicationMapValidationIssue[],
  menuItemIds: Set<string>,
  menuItemOwnerById: Map<string, string>,
): void {
  // Early schemaVersion 2 maps represented every menu item as a node. Accept
  // that read shape so the normalizer can fold it into an entry-scoped tree.
  if (value === undefined) return;
  if (!Array.isArray(value)) {
    issue(issues, 'MAP_MENU_ITEMS_INVALID', '菜单树 items 必须是数组', `${target}.items`);
    return;
  }
  const localIds = new Set<string>();
  const parentById = new Map<string, string>();
  value.forEach((item, index) => {
    const itemTarget = `${target}.items[${index}]`;
    if (!isRecord(item)) {
      issue(issues, 'MAP_MENU_ITEM_INVALID', '菜单项必须是对象', itemTarget);
      return;
    }
    if (!isNonBlankString(item.id)) {
      issue(issues, 'MAP_MENU_ITEM_ID_REQUIRED', '菜单项 id 不能为空', itemTarget);
    } else if (menuItemIds.has(item.id)) {
      issue(issues, 'MAP_MENU_ITEM_ID_DUPLICATE', `菜单项 id 重复：${item.id}`, itemTarget);
    } else {
      menuItemIds.add(item.id);
      localIds.add(item.id);
      menuItemOwnerById.set(item.id, ownerId);
      if (isNonBlankString(item.parentItemId)) parentById.set(item.id, item.parentItemId);
    }
    if (!isNonBlankString(item.title))
      issue(issues, 'MAP_MENU_ITEM_TITLE_REQUIRED', '菜单项标题不能为空', itemTarget);
    if (typeof item.descriptionMarkdown !== 'string')
      issue(issues, 'MAP_MENU_ITEM_DESCRIPTION_INVALID', '菜单项说明必须是字符串', itemTarget);
    if (typeof item.origin !== 'string' || !ORIGINS.has(item.origin))
      issue(issues, 'MAP_MENU_ITEM_ORIGIN_INVALID', '菜单项来源无效', itemTarget);
    if (typeof item.syncStatus !== 'string' || !SYNC_STATUSES.has(item.syncStatus))
      issue(issues, 'MAP_MENU_ITEM_SYNC_STATUS_INVALID', '菜单项同步状态无效', itemTarget);
    if (item.parentItemId !== undefined && !isNonBlankString(item.parentItemId))
      issue(issues, 'MAP_MENU_ITEM_PARENT_INVALID', '父菜单项 id 必须是非空字符串', itemTarget);
    if (item.binding !== undefined && !validBinding(item.binding))
      issue(issues, 'MAP_MENU_ITEM_BINDING_INVALID', '菜单项来源绑定无效', itemTarget);
    if (item.observed !== undefined && !validObserved(item.observed))
      issue(issues, 'MAP_MENU_ITEM_OBSERVED_INVALID', '菜单项扫描事实无效', itemTarget);
  });
  for (const [itemId, parentItemId] of parentById) {
    if (!localIds.has(parentItemId)) {
      issue(
        issues,
        'MAP_MENU_ITEM_PARENT_MISSING',
        `父菜单项不存在：${parentItemId}`,
        `${target}.items`,
      );
      continue;
    }
    const visited = new Set([itemId]);
    let cursor: string | undefined = parentItemId;
    while (cursor) {
      if (visited.has(cursor)) {
        issue(issues, 'MAP_MENU_ITEM_CYCLE', `菜单树存在循环：${itemId}`, `${target}.items`);
        break;
      }
      visited.add(cursor);
      cursor = parentById.get(cursor);
    }
  }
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
  validateCommonGraphFields(graph, issues);
  if (!Array.isArray(graph.implementationResources)) {
    issue(
      issues,
      'MAP_IMPLEMENTATION_RESOURCES_INVALID',
      'implementationResources 必须是数组',
      'implementationResources',
    );
  }
  if (!Array.isArray(graph.nodes) || !Array.isArray(graph.edges)) return { ok: false, issues };

  const nodeIds = new Set<string>();
  const nodeKindsById = new Map<string, string>();
  const featureIds = new Set<string>();
  const featureOwnerById = new Map<string, string>();
  const menuItemIds = new Set<string>();
  const menuItemOwnerById = new Map<string, string>();
  const referencedResources: Array<{ resourceId: string; target: string }> = [];
  for (const [index, node] of graph.nodes.entries()) {
    const target = `nodes[${index}]`;
    if (!isRecord(node)) {
      issue(issues, 'MAP_NODE_INVALID', '节点必须是对象', target);
      continue;
    }
    if (!isNonBlankString(node.id))
      issue(issues, 'MAP_NODE_ID_REQUIRED', '节点 id 不能为空', target);
    else if (nodeIds.has(node.id))
      issue(issues, 'MAP_NODE_ID_DUPLICATE', `节点 id 重复：${node.id}`, target);
    else {
      nodeIds.add(node.id);
      if (typeof node.kind === 'string') nodeKindsById.set(node.id, node.kind);
    }
    if (typeof node.kind !== 'string' || !NODE_KINDS.has(node.kind)) {
      issue(issues, 'MAP_NODE_KIND_INVALID', `未知节点类型：${String(node.kind)}`, target);
    }
    if (!isNonBlankString(node.title))
      issue(issues, 'MAP_NODE_TITLE_REQUIRED', '节点标题不能为空', target);
    if (typeof node.descriptionMarkdown !== 'string') {
      issue(issues, 'MAP_NODE_DESCRIPTION_INVALID', '节点说明必须是字符串', target);
    }
    if (
      !isRecord(node.position) ||
      !isFiniteNumber(node.position.x) ||
      !isFiniteNumber(node.position.y)
    ) {
      issue(issues, 'MAP_NODE_POSITION_INVALID', '节点位置必须是有限数字', target);
    }
    if (typeof node.syncStatus !== 'string' || !SYNC_STATUSES.has(node.syncStatus)) {
      issue(issues, 'MAP_NODE_SYNC_STATUS_INVALID', '节点同步状态无效', target);
    }
    if (node.binding !== undefined && !validBinding(node.binding)) {
      issue(issues, 'MAP_NODE_BINDING_INVALID', '来源绑定结构无效', target);
    }
    if (node.observed !== undefined && !validObserved(node.observed)) {
      issue(issues, 'MAP_NODE_OBSERVED_INVALID', '节点扫描事实结构无效', target);
    }
    if (node.kind === 'surface') {
      if (typeof node.surfaceKind !== 'string' || !SURFACE_KINDS.has(node.surfaceKind)) {
        issue(
          issues,
          'MAP_SURFACE_KIND_REQUIRED',
          '界面节点必须指定 page、modal 或 drawer',
          target,
        );
      }
      if (node.pageType !== undefined && !isNonBlankString(node.pageType)) {
        issue(issues, 'MAP_PAGE_TYPE_INVALID', '页面主类型必须是非空字符串', target);
      }
      if (!Array.isArray(node.features)) {
        issue(issues, 'MAP_SURFACE_FEATURES_INVALID', '界面节点 features 必须是数组', target);
      } else {
        node.features.forEach((feature, featureIndex) => {
          const featureTarget = `${target}.features[${featureIndex}]`;
          validateFeature(feature, featureTarget, issues, featureIds);
          if (isRecord(feature) && isNonBlankString(feature.id) && isNonBlankString(node.id)) {
            featureOwnerById.set(feature.id, node.id);
            if (isRecord(feature.observed) && Array.isArray(feature.observed.evidence)) {
              feature.observed.evidence.forEach((evidence, evidenceIndex) => {
                if (
                  isRecord(evidence) &&
                  evidence.role === 'api' &&
                  isNonBlankString(evidence.refId)
                ) {
                  referencedResources.push({
                    resourceId: evidence.refId,
                    target: `${featureTarget}.observed.evidence[${evidenceIndex}].refId`,
                  });
                }
              });
            }
            if (Array.isArray(feature.implementationResourceIds)) {
              feature.implementationResourceIds.forEach((resourceId, resourceIndex) => {
                if (isNonBlankString(resourceId)) {
                  referencedResources.push({
                    resourceId,
                    target: `${featureTarget}.implementationResourceIds[${resourceIndex}]`,
                  });
                }
              });
            }
          }
        });
      }
    } else if (node.kind === 'menu') {
      validateMenuItems(
        node.items,
        target,
        isNonBlankString(node.id) ? node.id : '',
        issues,
        menuItemIds,
        menuItemOwnerById,
      );
      if (
        node.surfaceKind !== undefined ||
        node.pageType !== undefined ||
        node.features !== undefined
      ) {
        issue(issues, 'MAP_MENU_SURFACE_CONTENT_INVALID', '菜单节点不能包含 surface 字段', target);
      }
    } else if (
      node.surfaceKind !== undefined ||
      node.pageType !== undefined ||
      node.features !== undefined ||
      node.items !== undefined
    ) {
      issue(
        issues,
        'MAP_NON_SURFACE_CONTENT_INVALID',
        '非界面节点不能包含 surfaceKind 或 features',
        target,
      );
    }
    if (node.collapsed !== undefined && typeof node.collapsed !== 'boolean') {
      issue(issues, 'MAP_NODE_COLLAPSED_INVALID', 'collapsed 必须是布尔值', target);
    }
  }

  const resourceIds = new Set<string>();
  if (Array.isArray(graph.implementationResources)) {
    graph.implementationResources.forEach((resource, index) => {
      const target = `implementationResources[${index}]`;
      if (!isRecord(resource)) {
        issue(issues, 'MAP_IMPLEMENTATION_RESOURCE_INVALID', '实现资源必须是对象', target);
        return;
      }
      if (!isNonBlankString(resource.id))
        issue(issues, 'MAP_RESOURCE_ID_REQUIRED', '实现资源 id 不能为空', target);
      else if (resourceIds.has(resource.id))
        issue(issues, 'MAP_RESOURCE_ID_DUPLICATE', `实现资源 id 重复：${resource.id}`, target);
      else resourceIds.add(resource.id);
      if (resource.kind !== 'api')
        issue(issues, 'MAP_RESOURCE_KIND_INVALID', '当前只支持 api 实现资源', target);
      if (!isNonBlankString(resource.title))
        issue(issues, 'MAP_RESOURCE_TITLE_REQUIRED', '实现资源标题不能为空', target);
      if (
        resource.binding !== undefined
          ? !validBinding(resource.binding)
          : resource.syncStatus !== 'planned'
      ) {
        issue(
          issues,
          'MAP_RESOURCE_BINDING_INVALID',
          '只有 planned 实现资源可以暂时没有绑定',
          target,
        );
      }
      if (
        resource.descriptionMarkdown !== undefined &&
        typeof resource.descriptionMarkdown !== 'string'
      ) {
        issue(issues, 'MAP_RESOURCE_DESCRIPTION_INVALID', '实现资源说明必须是字符串', target);
      }
      if (resource.origin !== undefined && !ORIGINS.has(String(resource.origin))) {
        issue(issues, 'MAP_RESOURCE_ORIGIN_INVALID', '实现资源来源无效', target);
      }
      if (resource.observed !== undefined && !validObserved(resource.observed)) {
        issue(issues, 'MAP_RESOURCE_OBSERVED_INVALID', '实现资源扫描事实无效', target);
      }
      if (typeof resource.syncStatus !== 'string' || !SYNC_STATUSES.has(resource.syncStatus)) {
        issue(issues, 'MAP_RESOURCE_SYNC_STATUS_INVALID', '实现资源同步状态无效', target);
      }
      if (resource.contract !== undefined && !isRecord(resource.contract)) {
        issue(issues, 'MAP_RESOURCE_CONTRACT_INVALID', '接口契约必须是对象', target);
      }
    });
  }
  for (const reference of referencedResources) {
    if (!resourceIds.has(reference.resourceId)) {
      issue(
        issues,
        'MAP_FEATURE_RESOURCE_MISSING',
        `功能点引用的实现资源不存在：${reference.resourceId}`,
        reference.target,
      );
    }
  }

  const edgeIds = new Set<string>();
  for (const [index, edge] of graph.edges.entries()) {
    const target = `edges[${index}]`;
    if (!isRecord(edge)) {
      issue(issues, 'MAP_EDGE_INVALID', '关系必须是对象', target);
      continue;
    }
    if (!isNonBlankString(edge.id))
      issue(issues, 'MAP_EDGE_ID_REQUIRED', '关系 id 不能为空', target);
    else if (edgeIds.has(edge.id))
      issue(issues, 'MAP_EDGE_ID_DUPLICATE', `关系 id 重复：${edge.id}`, target);
    else edgeIds.add(edge.id);
    if (typeof edge.source !== 'string' || !nodeIds.has(edge.source)) {
      issue(issues, 'MAP_EDGE_SOURCE_MISSING', `关系起点不存在：${String(edge.source)}`, target);
    }
    if (typeof edge.target !== 'string' || !nodeIds.has(edge.target)) {
      issue(issues, 'MAP_EDGE_TARGET_MISSING', `关系终点不存在：${String(edge.target)}`, target);
    }
    if (typeof edge.relation !== 'string' || !RELATIONS.has(edge.relation)) {
      issue(issues, 'MAP_EDGE_RELATION_INVALID', `未知关系类型：${String(edge.relation)}`, target);
    }
    if (typeof edge.origin !== 'string' || !ORIGINS.has(edge.origin)) {
      issue(issues, 'MAP_EDGE_ORIGIN_INVALID', '关系来源无效', target);
    }
    if (edge.sourceFeatureId !== undefined && !featureIds.has(edge.sourceFeatureId as string)) {
      issue(
        issues,
        'MAP_EDGE_FEATURE_MISSING',
        `关系功能点不存在：${String(edge.sourceFeatureId)}`,
        target,
      );
    } else if (
      typeof edge.sourceFeatureId === 'string' &&
      featureOwnerById.get(edge.sourceFeatureId) !== edge.source
    ) {
      issue(
        issues,
        'MAP_EDGE_FEATURE_SOURCE_MISMATCH',
        `关系功能点不属于起点界面：${edge.sourceFeatureId}`,
        target,
      );
    }
    if (edge.sourceMenuItemId !== undefined && !menuItemIds.has(edge.sourceMenuItemId as string)) {
      issue(
        issues,
        'MAP_EDGE_MENU_ITEM_MISSING',
        `关系菜单项不存在：${String(edge.sourceMenuItemId)}`,
        target,
      );
    } else if (
      typeof edge.sourceMenuItemId === 'string' &&
      menuItemOwnerById.get(edge.sourceMenuItemId) !== edge.source
    ) {
      issue(
        issues,
        'MAP_EDGE_MENU_ITEM_SOURCE_MISMATCH',
        `关系菜单项不属于起点菜单树：${edge.sourceMenuItemId}`,
        target,
      );
    }
    if (edge.sourceFeatureId !== undefined && edge.sourceMenuItemId !== undefined) {
      issue(issues, 'MAP_EDGE_SOURCE_PORT_CONFLICT', '关系不能同时引用功能点和菜单项', target);
    }
    if (
      edge.relation === 'routes' &&
      nodeKindsById.get(String(edge.source)) === 'menu' &&
      edge.sourceMenuItemId === undefined
    ) {
      issue(issues, 'MAP_EDGE_MENU_ITEM_REQUIRED', '菜单到页面的路由必须指定菜单项', target);
    }
    if (edge.syncStatus !== undefined && !SYNC_STATUSES.has(String(edge.syncStatus))) {
      issue(issues, 'MAP_EDGE_SYNC_STATUS_INVALID', '关系同步状态无效', target);
    }
    if (!isOptionalString(edge.label) || !isOptionalString(edge.sourceKey)) {
      issue(issues, 'MAP_EDGE_METADATA_INVALID', '关系标签或来源键无效', target);
    }
    if (edge.presentation !== undefined && !PRESENTATIONS.has(String(edge.presentation))) {
      issue(issues, 'MAP_EDGE_PRESENTATION_INVALID', '关系打开方式无效', target);
    }
  }
  validateDiagnosticsAndUnlinked(graph, issues);
  return { ok: issues.length === 0, issues };
}

/** Full v1 validation is kept at the storage/MCP boundary only. */
export function validateApplicationMapGraphV1(
  graph: ApplicationMapGraphV1,
): ApplicationMapValidationResult {
  const issues: ApplicationMapValidationIssue[] = [];
  if (!isRecord(graph)) {
    return {
      ok: false,
      issues: [{ severity: 'error', code: 'MAP_GRAPH_REQUIRED', message: '地图草稿不能为空' }],
    };
  }
  validateCommonGraphFields(graph, issues);
  if (typeof graph.showApiNodes !== 'boolean') {
    issue(issues, 'MAP_API_VISIBILITY_INVALID', 'showApiNodes 必须是布尔值', 'showApiNodes');
  }
  const nodeIds = new Set<string>();
  if (Array.isArray(graph.nodes)) {
    graph.nodes.forEach((node, index) => {
      const target = `nodes[${index}]`;
      if (!isRecord(node) || !isNonBlankString(node.id)) {
        issue(issues, 'MAP_NODE_INVALID', '旧版节点结构无效', target);
        return;
      }
      if (nodeIds.has(node.id))
        issue(issues, 'MAP_NODE_ID_DUPLICATE', `节点 id 重复：${node.id}`, target);
      nodeIds.add(node.id);
      if (!LEGACY_NODE_KINDS.has(String(node.kind)))
        issue(issues, 'MAP_NODE_KIND_INVALID', '旧版节点类型无效', target);
      if (!isRecord(node.spec))
        issue(issues, 'MAP_NODE_SPEC_INVALID', '旧版节点 spec 无效', target);
    });
  }
  if (Array.isArray(graph.edges)) {
    graph.edges.forEach((edge, index) => {
      const target = `edges[${index}]`;
      if (
        !isRecord(edge) ||
        !isNonBlankString(edge.id) ||
        !LEGACY_RELATIONS.has(String(edge.relation))
      ) {
        issue(issues, 'MAP_EDGE_INVALID', '旧版关系结构无效', target);
        return;
      }
      if (!nodeIds.has(String(edge.source)))
        issue(issues, 'MAP_EDGE_SOURCE_MISSING', '旧版关系起点不存在', target);
      if (!nodeIds.has(String(edge.target)))
        issue(issues, 'MAP_EDGE_TARGET_MISSING', '旧版关系终点不存在', target);
    });
  }
  validateDiagnosticsAndUnlinked(graph, issues);
  return { ok: issues.length === 0, issues };
}

function validateStateEnvelope(
  state: Record<string, unknown>,
  issues: ApplicationMapValidationIssue[],
): void {
  if (!Number.isInteger(state.revision) || (state.revision as number) < 0) {
    issue(issues, 'MAP_REVISION_INVALID', 'revision 必须是非负整数', 'revision');
  }
  if (state.baseline !== undefined) {
    if (!isRecord(state.baseline)) {
      issue(issues, 'MAP_BASELINE_INVALID', '基线必须是对象', 'baseline');
      return;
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
  }
}

export function validateApplicationMapState(
  state: ApplicationMapAnyState,
): ApplicationMapValidationResult {
  const issues: ApplicationMapValidationIssue[] = [];
  if (!isRecord(state)) {
    return {
      ok: false,
      issues: [{ severity: 'error', code: 'MAP_STATE_REQUIRED', message: '应用地图状态不能为空' }],
    };
  }
  validateStateEnvelope(state, issues);
  if (state.schemaVersion === APPLICATION_MAP_SCHEMA_VERSION) {
    issues.push(...validateApplicationMapGraph((state as ApplicationMapStateV2).draft).issues);
    const baseline = (state as ApplicationMapStateV2).baseline;
    if (baseline)
      issues.push(
        ...validateApplicationMapGraph(baseline.graph).issues.map((item) => ({
          ...item,
          target: item.target ? `baseline.graph.${item.target}` : 'baseline.graph',
        })),
      );
  } else if (state.schemaVersion === APPLICATION_MAP_LEGACY_SCHEMA_VERSION) {
    issues.push(...validateApplicationMapGraphV1((state as ApplicationMapStateV1).draft).issues);
    const baseline = (state as ApplicationMapStateV1).baseline;
    if (baseline)
      issues.push(
        ...validateApplicationMapGraphV1(baseline.graph).issues.map((item) => ({
          ...item,
          target: item.target ? `baseline.graph.${item.target}` : 'baseline.graph',
        })),
      );
  } else {
    issue(
      issues,
      'MAP_SCHEMA_VERSION_UNSUPPORTED',
      `不支持的地图版本：${String(state.schemaVersion)}`,
      'schemaVersion',
    );
  }
  return { ok: issues.length === 0, issues };
}

export function isLegacyApplicationMapState(
  state: ApplicationMapAnyState,
): state is ApplicationMapStateV1 {
  return state.schemaVersion === APPLICATION_MAP_LEGACY_SCHEMA_VERSION;
}

export function validateApplicationMapGraphForVersion(
  graph: unknown,
  schemaVersion: number,
): ApplicationMapValidationResult {
  if (schemaVersion === APPLICATION_MAP_SCHEMA_VERSION)
    return validateApplicationMapGraph(graph as ApplicationMapGraph);
  if (schemaVersion === APPLICATION_MAP_LEGACY_SCHEMA_VERSION)
    return validateApplicationMapGraphV1(graph as ApplicationMapGraphV1);
  return {
    ok: false,
    issues: [
      {
        severity: 'error',
        code: 'MAP_SCHEMA_VERSION_UNSUPPORTED',
        message: `不支持的地图版本：${schemaVersion}`,
        target: 'schemaVersion',
      },
    ],
  };
}
