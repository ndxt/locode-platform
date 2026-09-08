import {
  cloneApplicationMapValue,
  createEmptyApplicationMapGraph,
  fingerprintApplicationMapValue,
  type ApplicationMapApiContract,
  type ApplicationMapDiagnostic,
  type ApplicationMapFeaturePoint,
  type ApplicationMapGraph,
  type ApplicationMapImplementationResource,
  type ApplicationMapMenuItem,
  type ApplicationMapMenuNode,
  type ApplicationMapNode,
  type ApplicationMapNodeKind,
  type ApplicationMapObservedComponent,
  type ApplicationMapObservedEvidence,
  type ApplicationMapPresentation,
  type ApplicationMapRelation,
  type ApplicationMapSurfaceKind,
  type ApplicationMapSurfaceNode,
} from '@shenbi/application-map';
import {
  getPluginBackendAccess,
  getPluginStorageAccess,
  type PluginContext,
  type PluginFSTreeNode,
} from '@shenbi/editor-plugin-api';

const COMPONENTS = new Map<
  string,
  { kind: ApplicationMapObservedComponent['kind']; label: string }
>([
  ['Form', { kind: 'form', label: '表单' }],
  ['Table', { kind: 'table', label: '数据列表' }],
  ['Descriptions', { kind: 'details', label: '详情信息' }],
  ['List', { kind: 'list', label: '列表' }],
  ['Tabs', { kind: 'tabs', label: '分组页签' }],
  ['Statistic', { kind: 'statistic', label: '统计指标' }],
  ['Statistic.Countdown', { kind: 'statistic', label: '统计指标' }],
  ['Chart', { kind: 'chart', label: '图表' }],
  ['ECharts', { kind: 'chart', label: '图表' }],
  ['Chart.Line', { kind: 'chart', label: '折线图' }],
  ['Chart.Column', { kind: 'chart', label: '柱状图' }],
  ['Chart.Bar', { kind: 'chart', label: '条形图' }],
  ['Chart.Area', { kind: 'chart', label: '面积图' }],
  ['Chart.Pie', { kind: 'chart', label: '饼图' }],
  ['Chart.Gauge', { kind: 'chart', label: '仪表盘' }],
  ['Model', { kind: 'embedded-page', label: '嵌套页面' }],
]);

const ACTION_CONTAINER_KEYS = new Set([
  'body',
  'actions',
  'then',
  'else',
  'onOk',
  'onCancel',
  'onSuccess',
  'onError',
  'onFinally',
  'catch',
  'finally',
  'branches',
  'children',
]);

interface NormalizedMenu {
  id: string;
  parentId?: string | undefined;
  name: string;
  pageCode?: string | undefined;
  description?: string | undefined;
}

interface SurfaceAccumulator {
  components: Map<string, ApplicationMapObservedComponent>;
  componentIdsByStateKey: Map<string, Set<string>>;
  featureBySource: Map<string, ApplicationMapFeaturePoint>;
}

interface ScanContext {
  filesById: Map<string, PluginFSTreeNode>;
  filesystem: NonNullable<ReturnType<typeof getPluginStorageAccess>['filesystem']>;
  graph: ApplicationMapGraph;
  nodeBySource: Map<string, ApplicationMapNode>;
  nodeById: Map<string, ApplicationMapNode>;
  surfaceByFileId: Map<string, ApplicationMapSurfaceNode>;
  resourceBySource: Map<string, ApplicationMapImplementationResource>;
  edgeKeys: Set<string>;
  referencedFileIds: Set<string>;
  queuedPageIds: string[];
  processedPageIds: Set<string>;
  scannedIntoSurface: Set<string>;
  accumulatorBySurfaceId: Map<string, SurfaceAccumulator>;
  diagnostics: ApplicationMapDiagnostic[];
  scannedAt: string;
}

interface ActionTrace {
  apiResourceIds: Set<string>;
  dataKeys: Set<string>;
  targetSurfaces: Map<
    string,
    { relation: 'opens' | 'navigates'; presentation: ApplicationMapPresentation }
  >;
  evidence: ApplicationMapObservedEvidence[];
  calledMethods: Set<string>;
  hasConfirmation: boolean;
  queryLike: boolean;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function text(value: unknown): string | undefined {
  return typeof value === 'string' && value.trim() ? value.trim() : undefined;
}

function firstText(record: Record<string, unknown>, keys: readonly string[]): string | undefined {
  for (const key of keys) {
    const value = text(record[key]);
    if (value) return value;
  }
  return undefined;
}

function flattenTree(nodes: readonly PluginFSTreeNode[]): PluginFSTreeNode[] {
  const result: PluginFSTreeNode[] = [];
  const visit = (node: PluginFSTreeNode) => {
    result.push(node);
    for (const child of node.children ?? []) visit(child);
  };
  for (const node of nodes) visit(node);
  return [...new Map(result.map((node) => [node.id, node])).values()];
}

function unwrapList(value: unknown): unknown[] {
  if (Array.isArray(value)) return value;
  if (!isRecord(value)) return [];
  for (const key of ['data', 'objList', 'list', 'items']) {
    if (Array.isArray(value[key])) return value[key] as unknown[];
  }
  return [];
}

function normalizeMenus(value: unknown): NormalizedMenu[] {
  return unwrapList(value)
    .filter(isRecord)
    .map((item) => ({
      id: firstText(item, ['moduleId', 'id']) ?? '',
      parentId: firstText(item, ['preModuleId', 'parentId']),
      name: firstText(item, ['moduleName', 'name', 'label']) ?? '未命名菜单',
      pageCode: firstText(item, ['pageCode', 'component', 'fileId']),
      description: firstText(item, ['remark', 'description', 'requirementSummary']),
    }))
    .filter((item) => Boolean(item.id));
}

function staticReference(value: unknown): string | undefined {
  if (typeof value === 'string' && value.trim()) {
    const normalized = value.trim();
    return /^\{\{[\s\S]*\}\}$/.test(normalized) ? undefined : normalized;
  }
  if (!isRecord(value)) return undefined;
  if (
    ['JSFunction', 'SchemaRender', 'JSExpression'].includes(text(value.type) ?? '') ||
    value.expression !== undefined
  ) {
    return undefined;
  }
  for (const key of ['pageId', 'fileId', 'gatewayFileId', 'value', 'to', 'url']) {
    const candidate = staticReference(value[key]);
    if (candidate) return candidate;
  }
  return undefined;
}

function stableId(prefix: string, sourceKey: string): string {
  return `${prefix}_${fingerprintApplicationMapValue(sourceKey)}`;
}

function nodeId(kind: ApplicationMapNodeKind, sourceKey: string): string {
  return stableId(`map_${kind}`, sourceKey);
}

function featureId(sourceKey: string): string {
  return stableId('map_feature', sourceKey);
}

function evidence(
  role: ApplicationMapObservedEvidence['role'],
  sourceKey: string,
  input: Omit<ApplicationMapObservedEvidence, 'id' | 'role' | 'sourceKey'> = {},
): ApplicationMapObservedEvidence {
  return { id: stableId('evidence', `${role}:${sourceKey}`), role, sourceKey, ...input };
}

function newNode(input: {
  kind: ApplicationMapNodeKind;
  sourceKey: string;
  bindingType: 'application' | 'menu' | 'file' | 'schema-node' | 'action';
  refId: string;
  title: string;
  descriptionMarkdown?: string | undefined;
  surfaceKind?: ApplicationMapSurfaceKind | undefined;
  fileId?: string | undefined;
  path?: string | undefined;
  schemaPath?: string | undefined;
}): ApplicationMapNode {
  const binding = {
    type: input.bindingType,
    refId: input.refId,
    sourceKey: input.sourceKey,
    ...(input.fileId ? { fileId: input.fileId } : {}),
    ...(input.path ? { path: input.path } : {}),
    ...(input.schemaPath ? { schemaPath: input.schemaPath } : {}),
  };
  const base = {
    id: nodeId(input.kind, input.sourceKey),
    title: input.title,
    descriptionMarkdown: input.descriptionMarkdown ?? '',
    position: { x: 0, y: 0 },
    binding,
    observed: {
      fingerprint: fingerprintApplicationMapValue({
        title: input.title,
        description: input.descriptionMarkdown,
      }),
      scannedAt: '',
      title: input.title,
      ...(input.descriptionMarkdown ? { descriptionMarkdown: input.descriptionMarkdown } : {}),
    },
    syncStatus: 'in-sync' as const,
  };
  if (input.kind === 'surface') {
    return { ...base, kind: 'surface', surfaceKind: input.surfaceKind ?? 'page', features: [] };
  }
  if (input.kind === 'menu') return { ...base, kind: 'menu', items: [] };
  return { ...base, kind: input.kind };
}

function addNode(context: ScanContext, node: ApplicationMapNode): ApplicationMapNode {
  if (node.observed) node.observed.scannedAt = context.scannedAt;
  const key = node.binding?.sourceKey;
  if (key) {
    const existing = context.nodeBySource.get(key);
    if (existing) return existing;
    context.nodeBySource.set(key, node);
  }
  const existingById = context.nodeById.get(node.id);
  if (existingById) return existingById;
  context.graph.nodes.push(node);
  context.nodeById.set(node.id, node);
  if (node.kind === 'surface') {
    context.accumulatorBySurfaceId.set(node.id, {
      components: new Map(),
      componentIdsByStateKey: new Map(),
      featureBySource: new Map(),
    });
  }
  return node;
}

function addEdge(
  context: ScanContext,
  source: string,
  target: string,
  relation: ApplicationMapRelation,
  sourceKey: string,
  options: {
    label?: string;
    sourceFeatureId?: string;
    sourceMenuItemId?: string;
  } = {},
): void {
  if (source === target) return;
  const identity = `${source}:${options.sourceFeatureId ?? options.sourceMenuItemId ?? ''}:${relation}:${target}:${sourceKey}`;
  if (context.edgeKeys.has(identity)) return;
  context.edgeKeys.add(identity);
  context.graph.edges.push({
    id: stableId('map_edge', identity),
    source,
    target,
    relation,
    origin: 'scan',
    sourceKey,
    syncStatus: 'in-sync',
    ...(options.label ? { label: options.label } : {}),
    ...(options.sourceFeatureId ? { sourceFeatureId: options.sourceFeatureId } : {}),
    ...(options.sourceMenuItemId ? { sourceMenuItemId: options.sourceMenuItemId } : {}),
  });
}

function addDiagnostic(
  context: ScanContext,
  code: string,
  message: string,
  input: { sourceKey?: string; nodeId?: string; featureId?: string; resourceId?: string } = {},
): void {
  const id = stableId('map_diagnostic', `${code}:${input.sourceKey ?? message}`);
  if (context.diagnostics.some((item) => item.id === id)) return;
  context.diagnostics.push({
    id,
    severity: 'warning',
    code,
    message,
    ...input,
  });
}

function ensurePageSurface(context: ScanContext, fileId: string): ApplicationMapSurfaceNode {
  const existing = context.surfaceByFileId.get(fileId);
  if (existing) return existing;
  const file = context.filesById.get(fileId);
  context.referencedFileIds.add(fileId);
  const node = addNode(
    context,
    newNode({
      kind: 'surface',
      surfaceKind: 'page',
      sourceKey: `file:${fileId}`,
      bindingType: 'file',
      refId: fileId,
      fileId,
      path: file?.path,
      title: file?.name ?? `页面 ${fileId}`,
    }),
  ) as ApplicationMapSurfaceNode;
  context.surfaceByFileId.set(fileId, node);
  if (!context.processedPageIds.has(fileId) && !context.queuedPageIds.includes(fileId)) {
    context.queuedPageIds.push(fileId);
  }
  return node;
}

function ensureDialogSurface(
  context: ScanContext,
  ownerFileId: string,
  raw: Record<string, unknown>,
  index: number,
): ApplicationMapSurfaceNode | undefined {
  const component = firstText(raw, ['component', 'type']);
  if (component !== 'Modal' && component !== 'Drawer') return undefined;
  const dialogId = text(raw.id) ?? `dialog-${index}`;
  const sourceKey = `dialog:${ownerFileId}:${dialogId}`;
  const props = isRecord(raw.props) ? raw.props : {};
  return addNode(
    context,
    newNode({
      kind: 'surface',
      surfaceKind: component === 'Modal' ? 'modal' : 'drawer',
      sourceKey,
      bindingType: 'schema-node',
      refId: dialogId,
      fileId: ownerFileId,
      schemaPath: `dialogs[${index}]`,
      title:
        firstText(raw, ['name', 'title']) ??
        firstText(props, ['title', 'label']) ??
        (component === 'Modal' ? '弹窗' : '抽屉'),
    }),
  ) as ApplicationMapSurfaceNode;
}

function accumulator(context: ScanContext, surface: ApplicationMapSurfaceNode): SurfaceAccumulator {
  const value = context.accumulatorBySurfaceId.get(surface.id);
  if (!value) throw new Error(`缺少界面扫描累加器：${surface.id}`);
  return value;
}

function expressionStateKeys(value: unknown): string[] {
  let source: string;
  try {
    const serialized = typeof value === 'string' ? value : JSON.stringify(value);
    source = typeof serialized === 'string' ? serialized : '';
  } catch {
    return [];
  }
  return [...source.matchAll(/\bstate\.([A-Za-z_$][\w$]*)/g)].map((match) => match[1]!);
}

function componentTitle(node: Record<string, unknown>, fallback: string): string {
  const props = isRecord(node.props) ? node.props : {};
  const childText = text(node.children);
  return (
    firstText(node, ['name', 'title']) ??
    firstText(props, ['title', 'label', 'name']) ??
    childText ??
    fallback
  );
}

function registerComponent(
  context: ScanContext,
  surface: ApplicationMapSurfaceNode,
  raw: Record<string, unknown>,
  fileId: string,
  path: string,
): void {
  const component = firstText(raw, ['component', 'type']);
  const definition = component ? COMPONENTS.get(component) : undefined;
  if (!component || !definition) return;
  const stableComponentId = text(raw.id) ?? stableId('component', `${fileId}:${path}:${component}`);
  const sourceKey = `schema:${fileId}:component:${stableComponentId}`;
  const observed: ApplicationMapObservedComponent = {
    id: stableId('map_component', sourceKey),
    kind: definition.kind,
    label: componentTitle(raw, definition.label),
    sourceKey,
    fileId,
    schemaPath: path,
  };
  const acc = accumulator(context, surface);
  acc.components.set(observed.id, observed);
  for (const stateKey of expressionStateKeys(raw.props)) {
    const ids = acc.componentIdsByStateKey.get(stateKey) ?? new Set<string>();
    ids.add(observed.id);
    acc.componentIdsByStateKey.set(stateKey, ids);
  }
}

function dedupeEvidence(
  items: readonly ApplicationMapObservedEvidence[],
): ApplicationMapObservedEvidence[] {
  return [...new Map(items.map((item) => [`${item.role}:${item.sourceKey}`, item])).values()];
}

function createTrace(): ActionTrace {
  return {
    apiResourceIds: new Set(),
    dataKeys: new Set(),
    targetSurfaces: new Map(),
    evidence: [],
    calledMethods: new Set(),
    hasConfirmation: false,
    queryLike: false,
  };
}

function ensureApiResource(
  context: ScanContext,
  fileId: string,
): ApplicationMapImplementationResource {
  const sourceKey = `file:${fileId}`;
  const existing = context.resourceBySource.get(sourceKey);
  if (existing) return existing;
  const file = context.filesById.get(fileId);
  context.referencedFileIds.add(fileId);
  const resource: ApplicationMapImplementationResource = {
    id: stableId('map_resource_api', sourceKey),
    kind: 'api',
    title: file?.name ?? `接口 ${fileId}`,
    binding: {
      type: 'file',
      refId: fileId,
      sourceKey,
      fileId,
      ...(file?.path ? { path: file.path } : {}),
    },
    observed: {
      fingerprint: fingerprintApplicationMapValue({ fileId, title: file?.name }),
      scannedAt: context.scannedAt,
      title: file?.name,
    },
    syncStatus: 'in-sync',
  };
  context.resourceBySource.set(sourceKey, resource);
  context.graph.implementationResources.push(resource);
  return resource;
}

function actionDataKeys(value: Record<string, unknown>): string[] {
  const result = new Set<string>();
  const key = text(value.key);
  if (key && ['setState', 'setValue', 'assignment'].includes(text(value.type) ?? ''))
    result.add(key);
  for (const stateKey of expressionStateKeys(value)) result.add(stateKey);
  return [...result];
}

function walkActions(
  context: ScanContext,
  value: unknown,
  input: {
    surface: ApplicationMapSurfaceNode;
    pageFileId: string;
    methods: Record<string, unknown>;
    dialogs: ReadonlyMap<string, ApplicationMapSurfaceNode>;
    path: string;
    trace: ActionTrace;
    methodStack?: ReadonlySet<string>;
  },
): void {
  if (Array.isArray(value)) {
    value.forEach((item, index) =>
      walkActions(context, item, { ...input, path: `${input.path}[${index}]` }),
    );
    return;
  }
  if (!isRecord(value)) return;
  const actionType = text(value.type);
  const actionSourceKey = `action:${input.pageFileId}:${input.path}`;
  for (const key of actionDataKeys(value)) input.trace.dataKeys.add(key);

  if (actionType === 'callMethod') {
    const name = firstText(value, ['name', 'method']);
    if (name) {
      input.trace.calledMethods.add(name);
      if (/query|search|load|list|fetch/i.test(name)) input.trace.queryLike = true;
      const stack = new Set(input.methodStack ?? []);
      if (!stack.has(name)) {
        stack.add(name);
        const method = input.methods[name];
        if (method !== undefined) {
          const body = isRecord(method) ? (method.body ?? method.actions ?? method) : method;
          walkActions(context, body, {
            ...input,
            path: `methods.${name}.body`,
            methodStack: stack,
          });
        } else {
          addDiagnostic(
            context,
            'MAP_METHOD_REFERENCE_UNRESOLVED',
            `动作引用的方法不存在：${name}`,
            {
              sourceKey: actionSourceKey,
              nodeId: input.surface.id,
            },
          );
        }
      }
    }
  } else if (actionType === 'callGateway' || actionType === 'downloadGateway') {
    const gatewayFileId = staticReference(value.gatewayFileId);
    if (gatewayFileId) {
      const resource = ensureApiResource(context, gatewayFileId);
      input.trace.apiResourceIds.add(resource.id);
      input.trace.evidence.push(
        evidence('api', actionSourceKey, {
          type: actionType,
          refId: resource.id,
          fileId: gatewayFileId,
          schemaPath: input.path,
          label: resource.title,
        }),
      );
      if (/query|search|list|load|查询|列表/i.test(`${resource.title} ${input.path}`))
        input.trace.queryLike = true;
    } else {
      addDiagnostic(
        context,
        'MAP_DYNAMIC_API_REFERENCE',
        '动态接口表达式无法确定目标，已保留为诊断',
        {
          sourceKey: actionSourceKey,
          nodeId: input.surface.id,
        },
      );
    }
  } else if (actionType === 'fetch') {
    const url = staticReference(value.url ?? value.path);
    if (url) {
      const sourceKey = `fetch:${input.pageFileId}:${url}`;
      let resource = context.resourceBySource.get(sourceKey);
      if (!resource) {
        resource = {
          id: stableId('map_resource_api', sourceKey),
          kind: 'api',
          title: url,
          binding: {
            type: 'action',
            refId: url,
            sourceKey,
            fileId: input.pageFileId,
            schemaPath: input.path,
          },
          contract: { method: firstText(value, ['method', 'httpMethod']) ?? 'GET', path: url },
          observed: {
            fingerprint: fingerprintApplicationMapValue({ url, method: value.method }),
            scannedAt: context.scannedAt,
            title: url,
          },
          syncStatus: 'in-sync',
        };
        context.resourceBySource.set(sourceKey, resource);
        context.graph.implementationResources.push(resource);
      }
      input.trace.apiResourceIds.add(resource.id);
      input.trace.evidence.push(
        evidence('api', actionSourceKey, { type: 'fetch', refId: resource.id, label: url }),
      );
      if ((resource.contract?.method ?? 'GET').toUpperCase() === 'GET')
        input.trace.queryLike = true;
    } else {
      addDiagnostic(
        context,
        'MAP_DYNAMIC_API_REFERENCE',
        '动态 fetch 地址无法确定目标，已保留为诊断',
        {
          sourceKey: actionSourceKey,
          nodeId: input.surface.id,
        },
      );
    }
  } else if (actionType === 'modal' || actionType === 'drawer') {
    const dialogId = text(value.id);
    const target = dialogId ? input.dialogs.get(dialogId) : undefined;
    if (value.open !== false && target) {
      input.trace.targetSurfaces.set(target.id, {
        relation: 'opens',
        presentation: actionType,
      });
      input.trace.evidence.push(
        evidence('surface', actionSourceKey, {
          type: actionType,
          refId: target.id,
          fileId: input.pageFileId,
          schemaPath: input.path,
          label: target.title,
        }),
      );
    } else if (value.open !== false) {
      addDiagnostic(
        context,
        'MAP_DIALOG_TARGET_UNRESOLVED',
        `动作引用的 ${actionType} 未找到：${dialogId ?? '空 id'}`,
        {
          sourceKey: actionSourceKey,
          nodeId: input.surface.id,
        },
      );
    }
  } else if (actionType === 'navigate') {
    const targetFileId = staticReference(value.to ?? value.pageId ?? value.fileId);
    if (targetFileId && context.filesById.has(targetFileId)) {
      const target = ensurePageSurface(context, targetFileId);
      input.trace.targetSurfaces.set(target.id, {
        relation: 'navigates',
        presentation: 'page',
      });
      input.trace.evidence.push(
        evidence('surface', actionSourceKey, {
          type: 'page',
          refId: target.id,
          fileId: targetFileId,
          schemaPath: input.path,
          label: target.title,
        }),
      );
    } else {
      addDiagnostic(
        context,
        'MAP_DYNAMIC_NAVIGATION_REFERENCE',
        '跳转目标不是可解析的静态页面文件 id',
        {
          sourceKey: actionSourceKey,
          nodeId: input.surface.id,
        },
      );
    }
  } else if (actionType === 'confirm') {
    input.trace.hasConfirmation = true;
  }

  for (const [key, child] of Object.entries(value)) {
    if (!ACTION_CONTAINER_KEYS.has(key)) continue;
    walkActions(context, child, { ...input, path: `${input.path}.${key}` });
  }
}

function readableTriggerLabel(triggerLabel: string, eventName: string): string {
  if (/mount|load|init/i.test(eventName)) return '进入界面';
  if (/change/i.test(eventName) && /列表|数据/.test(triggerLabel)) return '列表翻页、排序或筛选';
  if (/finish|submit/i.test(eventName))
    return triggerLabel.includes('表单') ? '提交表单' : triggerLabel;
  return triggerLabel;
}

function inferFeatureTitle(input: {
  triggerLabel: string;
  eventName: string;
  trace: ActionTrace;
  targetTitles: string[];
}): string {
  if (input.trace.queryLike) return '查询数据';
  const label = input.triggerLabel.replace(/[：:]$/, '').trim();
  if (/详情/.test(label) && !/展示|查看/.test(label)) return `展示${label}`;
  if (/查看/.test(label)) return label.replace('查看', '展示');
  if (label && !/^未命名|^组件$/.test(label)) return label;
  const target = input.targetTitles[0];
  if (target) return input.trace.targetSurfaces.size > 0 ? `打开${target}` : target;
  if (input.trace.apiResourceIds.size > 0) return '提交业务操作';
  return input.eventName === 'onCancel' || input.eventName === 'onClose'
    ? '关闭界面'
    : '执行页面操作';
}

function featureDescription(
  context: ScanContext,
  surface: ApplicationMapSurfaceNode,
  triggerLabels: readonly string[],
  trace: ActionTrace,
): string {
  const acc = accumulator(context, surface);
  const apiTitles = [...trace.apiResourceIds]
    .map(
      (id) => context.graph.implementationResources.find((resource) => resource.id === id)?.title,
    )
    .filter((value): value is string => Boolean(value));
  const targetTitles = [...trace.targetSurfaces.keys()]
    .map((id) => context.nodeById.get(id)?.title)
    .filter((value): value is string => Boolean(value));
  const componentIds = new Set<string>();
  for (const dataKey of trace.dataKeys) {
    for (const id of acc.componentIdsByStateKey.get(dataKey) ?? []) componentIds.add(id);
  }
  const componentLabels = [...componentIds]
    .map((id) => acc.components.get(id)?.label)
    .filter((value): value is string => Boolean(value));
  const trigger =
    triggerLabels.length > 0
      ? `由${triggerLabels.map((label) => `“${label}”`).join('、')}触发`
      : '由界面操作触发';
  const api =
    apiTitles.length > 0
      ? `调用${apiTitles.map((title) => `“${title}”`).join('、')}接口`
      : '不直接调用接口';
  const data =
    trace.dataKeys.size > 0
      ? `读取或更新 ${[...trace.dataKeys].join('、')} 等页面数据`
      : '传递当前操作所需数据';
  const feedback =
    targetTitles.length > 0
      ? `并打开或跳转到${targetTitles.map((title) => `“${title}”`).join('、')}`
      : componentLabels.length > 0
        ? `最终由${componentLabels.map((title) => `“${title}”`).join('、')}反馈结果`
        : '最终更新当前界面反馈';
  return `${trigger}；${trace.hasConfirmation ? '经用户确认后，' : ''}${api}；${data}；${feedback}。`;
}

function mergeTrace(target: ActionTrace, source: ActionTrace): void {
  for (const id of source.apiResourceIds) target.apiResourceIds.add(id);
  for (const key of source.dataKeys) target.dataKeys.add(key);
  for (const [id, transition] of source.targetSurfaces) target.targetSurfaces.set(id, transition);
  for (const item of source.evidence) target.evidence.push(item);
  for (const name of source.calledMethods) target.calledMethods.add(name);
  target.hasConfirmation ||= source.hasConfirmation;
  target.queryLike ||= source.queryLike;
}

function addFeature(
  context: ScanContext,
  input: {
    surface: ApplicationMapSurfaceNode;
    pageFileId: string;
    sourceKey: string;
    schemaPath: string;
    triggerLabel: string;
    eventName: string;
    trace: ActionTrace;
    forcedTitle?: string;
  },
): ApplicationMapFeaturePoint {
  const acc = accumulator(context, input.surface);
  const targetTitles = [...input.trace.targetSurfaces.keys()]
    .map((id) => context.nodeById.get(id)?.title)
    .filter((value): value is string => Boolean(value));
  const groupedSourceKey =
    input.trace.queryLike && input.trace.apiResourceIds.size > 0
      ? `feature:${input.surface.id}:query:${[...input.trace.apiResourceIds].sort().join(',')}`
      : `feature:${input.surface.id}:${input.sourceKey}`;
  const triggerEvidence = evidence('trigger', input.sourceKey, {
    type: input.eventName,
    refId: input.sourceKey,
    fileId: input.pageFileId,
    schemaPath: input.schemaPath,
    label: readableTriggerLabel(input.triggerLabel, input.eventName),
  });
  const existing = acc.featureBySource.get(groupedSourceKey);
  if (existing) {
    const combinedTrace = createTrace();
    for (const item of existing.observed?.evidence ?? []) {
      combinedTrace.evidence.push(item);
      if (item.role === 'api' && item.refId) combinedTrace.apiResourceIds.add(item.refId);
      if (item.role === 'data' && item.refId) combinedTrace.dataKeys.add(item.refId);
      if (item.role === 'surface' && item.refId) {
        const presentation = item.type === 'modal' || item.type === 'drawer' ? item.type : 'page';
        combinedTrace.targetSurfaces.set(item.refId, {
          relation: presentation === 'page' ? 'navigates' : 'opens',
          presentation,
        });
      }
    }
    mergeTrace(combinedTrace, input.trace);
    combinedTrace.queryLike = existing.title === '查询数据' || input.trace.queryLike;
    const evidenceItems = dedupeEvidence([
      ...(existing.observed?.evidence ?? []),
      triggerEvidence,
      ...input.trace.evidence,
    ]);
    const triggers = evidenceItems
      .filter((item) => item.role === 'trigger')
      .map((item) => item.label ?? item.type ?? '界面操作');
    const description = featureDescription(context, input.surface, triggers, combinedTrace);
    existing.descriptionMarkdown = description;
    existing.observed = {
      fingerprint: fingerprintApplicationMapValue({
        title: existing.title,
        description,
        evidence: evidenceItems,
      }),
      scannedAt: context.scannedAt,
      title: existing.title,
      descriptionMarkdown: description,
      evidence: evidenceItems,
    };
    return existing;
  }
  const evidenceItems = dedupeEvidence([triggerEvidence, ...input.trace.evidence]);
  for (const dataKey of input.trace.dataKeys) {
    evidenceItems.push(
      evidence('data', `state:${input.pageFileId}:${dataKey}`, {
        type: 'state',
        refId: dataKey,
        fileId: input.pageFileId,
        label: dataKey,
      }),
    );
  }
  const componentEvidence = new Map<string, ApplicationMapObservedEvidence>();
  for (const dataKey of input.trace.dataKeys) {
    for (const componentId of acc.componentIdsByStateKey.get(dataKey) ?? []) {
      const component = acc.components.get(componentId);
      if (component)
        componentEvidence.set(
          component.id,
          evidence('component', component.sourceKey, {
            type: component.kind,
            refId: component.id,
            fileId: component.fileId,
            schemaPath: component.schemaPath,
            label: component.label,
          }),
        );
    }
  }
  evidenceItems.push(...componentEvidence.values());
  const title =
    input.forcedTitle ??
    inferFeatureTitle({
      triggerLabel: input.triggerLabel,
      eventName: input.eventName,
      trace: input.trace,
      targetTitles,
    });
  const description = featureDescription(
    context,
    input.surface,
    [readableTriggerLabel(input.triggerLabel, input.eventName)],
    input.trace,
  );
  const feature: ApplicationMapFeaturePoint = {
    id: featureId(groupedSourceKey),
    title,
    descriptionMarkdown: description,
    origin: 'scan',
    binding: {
      type: 'action',
      refId: input.sourceKey,
      sourceKey: groupedSourceKey,
      fileId: input.pageFileId,
      schemaPath: input.schemaPath,
    },
    observed: {
      fingerprint: fingerprintApplicationMapValue({ title, description, evidence: evidenceItems }),
      scannedAt: context.scannedAt,
      title,
      descriptionMarkdown: description,
      evidence: evidenceItems,
    },
    syncStatus: 'in-sync',
  };
  input.surface.features.push(feature);
  acc.featureBySource.set(groupedSourceKey, feature);
  for (const [targetId, transition] of input.trace.targetSurfaces) {
    addEdge(
      context,
      input.surface.id,
      targetId,
      transition.relation,
      `transition:${groupedSourceKey}:${targetId}`,
      {
        label: title,
        sourceFeatureId: feature.id,
      },
    );
  }
  return feature;
}

function addCompositionFeature(
  context: ScanContext,
  surface: ApplicationMapSurfaceNode,
  fileId: string,
  component: ApplicationMapObservedComponent,
): void {
  const isQuery =
    component.kind === 'form' &&
    [...accumulator(context, surface).components.values()].some((item) => item.kind === 'table');
  const title = isQuery ? '收集查询条件' : surface.surfaceKind === 'page' ? '填写表单' : '填写申请';
  const sourceKey = `feature:${surface.id}:component:${component.sourceKey}`;
  if (accumulator(context, surface).featureBySource.has(sourceKey)) return;
  const description = isQuery
    ? `由用户在“${component.label}”中填写或重置条件；不直接调用接口；条件保存在当前查询数据中；后续由查询功能点读取并刷新数据列表。`
    : `由用户在“${component.label}”中录入或修改数据；不直接调用接口；表单维护当前编辑数据；后续由提交或保存功能点处理。`;
  const ev = [
    evidence('component', component.sourceKey, {
      type: component.kind,
      refId: component.id,
      fileId,
      schemaPath: component.schemaPath,
      label: component.label,
    }),
  ];
  const feature: ApplicationMapFeaturePoint = {
    id: featureId(sourceKey),
    title,
    descriptionMarkdown: description,
    origin: 'scan',
    binding: {
      type: 'schema-node',
      refId: component.id,
      sourceKey,
      fileId,
      schemaPath: component.schemaPath,
    },
    observed: {
      fingerprint: fingerprintApplicationMapValue({ title, description, ev }),
      scannedAt: context.scannedAt,
      title,
      descriptionMarkdown: description,
      evidence: ev,
    },
    syncStatus: 'in-sync',
  };
  surface.features.unshift(feature);
  accumulator(context, surface).featureBySource.set(sourceKey, feature);
}

function scanComponentTree(
  context: ScanContext,
  raw: unknown,
  input: {
    surface: ApplicationMapSurfaceNode;
    fileId: string;
    methods: Record<string, unknown>;
    dialogs: ReadonlyMap<string, ApplicationMapSurfaceNode>;
    path: string;
    embeddedFileIds: Set<string>;
    referencedMethods: Set<string>;
  },
): void {
  if (Array.isArray(raw)) {
    raw.forEach((item, index) =>
      scanComponentTree(context, item, { ...input, path: `${input.path}[${index}]` }),
    );
    return;
  }
  if (!isRecord(raw)) return;
  registerComponent(context, input.surface, raw, input.fileId, input.path);
  const component = firstText(raw, ['component', 'type']) ?? '组件';
  const stableComponentId =
    text(raw.id) ?? stableId('component', `${input.fileId}:${input.path}:${component}`);
  if (component === 'Model') {
    const props = isRecord(raw.props) ? raw.props : {};
    const fileId = staticReference(props.fileId);
    if (fileId) input.embeddedFileIds.add(fileId);
    else
      addDiagnostic(
        context,
        'MAP_DYNAMIC_MODEL_REFERENCE',
        'Model 使用了动态或空 fileId，无法扫描嵌套页面',
        { sourceKey: `schema:${input.fileId}:${input.path}`, nodeId: input.surface.id },
      );
  }
  if (isRecord(raw.events)) {
    for (const [eventName, actions] of Object.entries(raw.events)) {
      const trace = createTrace();
      walkActions(context, actions, {
        surface: input.surface,
        pageFileId: input.fileId,
        methods: input.methods,
        dialogs: input.dialogs,
        path: `${input.path}.events.${eventName}`,
        trace,
      });
      for (const method of trace.calledMethods) input.referencedMethods.add(method);
      addFeature(context, {
        surface: input.surface,
        pageFileId: input.fileId,
        sourceKey: `component:${input.fileId}:${stableComponentId}:event:${eventName}`,
        schemaPath: `${input.path}.events.${eventName}`,
        triggerLabel: componentTitle(raw, component),
        eventName,
        trace,
      });
    }
  }
  for (const key of ['children', 'slots', 'columns']) {
    if (raw[key] !== undefined)
      scanComponentTree(context, raw[key], { ...input, path: `${input.path}.${key}` });
  }
}

function refreshSurfaceObserved(context: ScanContext, surface: ApplicationMapSurfaceNode): void {
  const components = [...accumulator(context, surface).components.values()];
  const componentKinds = new Set(components.map((component) => component.kind));
  const inferredPageType =
    componentKinds.has('table') || componentKinds.has('list')
      ? 'list'
      : componentKinds.has('form')
        ? 'form'
        : componentKinds.has('details')
          ? 'detail'
          : undefined;
  surface.observed = {
    fingerprint: fingerprintApplicationMapValue({
      title: surface.title,
      components,
      featureFingerprints: surface.features.map((feature) => feature.observed?.fingerprint),
    }),
    scannedAt: context.scannedAt,
    title: surface.title,
    components: cloneApplicationMapValue(components),
    metadata: {
      featureCount: surface.features.length,
      ...(inferredPageType ? { inferredPageType } : {}),
    },
  };
}

async function scanDocumentIntoSurface(
  context: ScanContext,
  fileId: string,
  surface: ApplicationMapSurfaceNode,
): Promise<void> {
  const scanKey = `${surface.id}:${fileId}`;
  if (context.scannedIntoSurface.has(scanKey)) return;
  context.scannedIntoSurface.add(scanKey);
  context.referencedFileIds.add(fileId);
  const file = context.filesById.get(fileId);
  if (file?.fileType === 'react-page') {
    surface.descriptionMarkdown ||= 'React Page：结构由 AI 阅读 TSX 后补全。';
    refreshSurfaceObserved(context, surface);
    return;
  }
  try {
    const content = await context.filesystem.readFile(fileId);
    if (!isRecord(content)) throw new Error('页面内容不是 JSON 对象');
    if (surface.surfaceKind === 'page')
      surface.title = firstText(content, ['name', 'title']) ?? file?.name ?? surface.title;
    const methods = isRecord(content.methods) ? content.methods : {};
    const rawDialogs = Array.isArray(content.dialogs) ? content.dialogs : [];
    const dialogs = new Map<string, ApplicationMapSurfaceNode>();
    rawDialogs.forEach((rawDialog, index) => {
      if (!isRecord(rawDialog)) return;
      const dialog = ensureDialogSurface(context, fileId, rawDialog, index);
      if (dialog) dialogs.set(text(rawDialog.id) ?? `dialog-${index}`, dialog);
    });
    const embeddedFileIds = new Set<string>();
    const referencedMethods = new Set<string>();
    scanComponentTree(context, content.body, {
      surface,
      fileId,
      methods,
      dialogs,
      path: 'body',
      embeddedFileIds,
      referencedMethods,
    });

    for (const [index, rawDialog] of rawDialogs.entries()) {
      if (!isRecord(rawDialog)) continue;
      const dialogId = text(rawDialog.id) ?? `dialog-${index}`;
      const dialog = dialogs.get(dialogId);
      if (!dialog) continue;
      const dialogEmbedded = new Set<string>();
      scanComponentTree(context, rawDialog.children, {
        surface: dialog,
        fileId,
        methods,
        dialogs,
        path: `dialogs[${index}].children`,
        embeddedFileIds: dialogEmbedded,
        referencedMethods,
      });
      if (isRecord(rawDialog.events)) {
        for (const [eventName, actions] of Object.entries(rawDialog.events)) {
          const trace = createTrace();
          walkActions(context, actions, {
            surface: dialog,
            pageFileId: fileId,
            methods,
            dialogs,
            path: `dialogs[${index}].events.${eventName}`,
            trace,
          });
          for (const method of trace.calledMethods) referencedMethods.add(method);
          addFeature(context, {
            surface: dialog,
            pageFileId: fileId,
            sourceKey: `dialog:${fileId}:${dialogId}:event:${eventName}`,
            schemaPath: `dialogs[${index}].events.${eventName}`,
            triggerLabel: dialog.title,
            eventName,
            trace,
            ...(/cancel|close/i.test(eventName) ? { forcedTitle: '关闭界面' } : {}),
          });
        }
      }
      for (const embeddedId of dialogEmbedded)
        await scanDocumentIntoSurface(context, embeddedId, dialog);
      const dialogForm = [...accumulator(context, dialog).components.values()].find(
        (item) => item.kind === 'form',
      );
      if (dialogForm) addCompositionFeature(context, dialog, fileId, dialogForm);
      refreshSurfaceObserved(context, dialog);
    }

    if (isRecord(content.lifecycle)) {
      for (const [eventName, actions] of Object.entries(content.lifecycle)) {
        const trace = createTrace();
        walkActions(context, actions, {
          surface,
          pageFileId: fileId,
          methods,
          dialogs,
          path: `lifecycle.${eventName}`,
          trace,
        });
        for (const method of trace.calledMethods) referencedMethods.add(method);
        addFeature(context, {
          surface,
          pageFileId: fileId,
          sourceKey: `lifecycle:${fileId}:${eventName}`,
          schemaPath: `lifecycle.${eventName}`,
          triggerLabel: '进入界面',
          eventName,
          trace,
        });
      }
    }
    const watchers = Array.isArray(content.watchers)
      ? content.watchers
      : isRecord(content.watchers)
        ? Object.entries(content.watchers).map(([name, value]) => ({ name, value }))
        : [];
    watchers.forEach((watcher, index) => {
      const trace = createTrace();
      const watcherName = isRecord(watcher)
        ? (firstText(watcher, ['name', 'key']) ?? `watcher-${index}`)
        : `watcher-${index}`;
      walkActions(context, isRecord(watcher) && 'value' in watcher ? watcher.value : watcher, {
        surface,
        pageFileId: fileId,
        methods,
        dialogs,
        path: `watchers[${index}]`,
        trace,
      });
      for (const method of trace.calledMethods) referencedMethods.add(method);
      addFeature(context, {
        surface,
        pageFileId: fileId,
        sourceKey: `watcher:${fileId}:${watcherName}`,
        schemaPath: `watchers[${index}]`,
        triggerLabel: `数据变化 ${watcherName}`,
        eventName: 'watch',
        trace,
      });
    });
    if (isRecord(content.dataSources)) {
      for (const [name, dataSource] of Object.entries(content.dataSources)) {
        const trace = createTrace();
        walkActions(context, dataSource, {
          surface,
          pageFileId: fileId,
          methods,
          dialogs,
          path: `dataSources.${name}`,
          trace,
        });
        trace.queryLike = true;
        addFeature(context, {
          surface,
          pageFileId: fileId,
          sourceKey: `datasource:${fileId}:${name}`,
          schemaPath: `dataSources.${name}`,
          triggerLabel: `数据源 ${name}`,
          eventName: 'load',
          trace,
        });
      }
    }
    for (const [name, method] of Object.entries(methods)) {
      if (referencedMethods.has(name)) continue;
      const trace = createTrace();
      if (/query|search|load|list|fetch/i.test(name)) trace.queryLike = true;
      walkActions(context, isRecord(method) ? (method.body ?? method.actions ?? method) : method, {
        surface,
        pageFileId: fileId,
        methods,
        dialogs,
        path: `methods.${name}.body`,
        trace,
        methodStack: new Set([name]),
      });
      addFeature(context, {
        surface,
        pageFileId: fileId,
        sourceKey: `method:${fileId}:${name}`,
        schemaPath: `methods.${name}`,
        triggerLabel: name,
        eventName: 'method',
        trace,
      });
    }

    for (const embeddedId of embeddedFileIds)
      await scanDocumentIntoSurface(context, embeddedId, surface);
    const form = [...accumulator(context, surface).components.values()].find(
      (item) => item.kind === 'form',
    );
    if (form) addCompositionFeature(context, surface, fileId, form);
    refreshSurfaceObserved(context, surface);
  } catch (error) {
    surface.syncStatus = 'drift';
    addDiagnostic(
      context,
      'MAP_PAGE_READ_FAILED',
      `页面读取或解析失败：${file?.name ?? fileId}（${String(error)}）`,
      { sourceKey: `file:${fileId}`, nodeId: surface.id },
    );
  }
}

async function enrichApiResources(context: ScanContext): Promise<void> {
  await Promise.all(
    context.graph.implementationResources.map(async (resource) => {
      const binding = resource.binding;
      if (!binding) return;
      const fileId = binding.fileId;
      if (!fileId || binding.type !== 'file') return;
      try {
        const content = await context.filesystem.readFile(fileId);
        if (!isRecord(content)) return;
        const meta = isRecord(content.meta) ? content.meta : {};
        const contract: ApplicationMapApiContract = {
          method:
            firstText(content, ['httpMethod', 'method']) ??
            firstText(meta, ['httpMethod', 'method']),
          path:
            firstText(content, ['routeUrl', 'path', 'url']) ??
            firstText(meta, ['routeUrl', 'path', 'url']),
        };
        resource.title = firstText(content, ['name', 'title']) ?? resource.title;
        resource.contract = contract;
        resource.observed = {
          fingerprint: fingerprintApplicationMapValue({ title: resource.title, contract }),
          scannedAt: context.scannedAt,
          title: resource.title,
          evidence: [
            evidence('api', binding.sourceKey, {
              type: 'gateway',
              refId: resource.id,
              fileId,
              label: resource.title,
            }),
          ],
        };
      } catch (error) {
        addDiagnostic(
          context,
          'MAP_API_READ_FAILED',
          `接口读取失败：${resource.title}（${String(error)}）`,
          { sourceKey: binding.sourceKey, resourceId: resource.id },
        );
      }
    }),
  );
}

export async function scanApplicationMap(
  pluginContext: PluginContext,
  input: {
    applicationId: string;
    applicationName?: string | undefined;
    /** The interactive workspace delegates layout to its cancellable Worker. */
    layout?: boolean | undefined;
  },
): Promise<ApplicationMapGraph> {
  const storage = getPluginStorageAccess(pluginContext);
  const backend = getPluginBackendAccess(pluginContext);
  if (!storage.filesystem?.listTree) throw new Error('当前工作区不支持文件树扫描');
  if (!backend.canRequest()) throw new Error('当前工作区没有 Locode 后端访问能力');
  const [menuPayload, rawTree] = await Promise.all([
    backend.request<unknown>(`/app/module/list/${encodeURIComponent(input.applicationId)}`, {
      query: { onlyMenu: 'true' },
    }),
    storage.filesystem.listTree(),
  ]);
  const files = flattenTree(rawTree).filter((node) => node.type === 'file');
  const filesById = new Map(files.map((file) => [file.id, file]));
  const applicationName = input.applicationName?.trim() || '当前应用';
  const graph = createEmptyApplicationMapGraph(
    input.applicationId,
    `${applicationName} · 应用地图`,
  );
  const context: ScanContext = {
    filesById,
    filesystem: storage.filesystem,
    graph,
    nodeBySource: new Map(),
    nodeById: new Map(),
    surfaceByFileId: new Map(),
    resourceBySource: new Map(),
    edgeKeys: new Set(),
    referencedFileIds: new Set(),
    queuedPageIds: [],
    processedPageIds: new Set(),
    scannedIntoSurface: new Set(),
    accumulatorBySurfaceId: new Map(),
    diagnostics: [],
    scannedAt: new Date().toISOString(),
  };

  const application = addNode(
    context,
    newNode({
      kind: 'application',
      sourceKey: `application:${input.applicationId}`,
      bindingType: 'application',
      refId: input.applicationId,
      title: applicationName,
    }),
  );
  const entry = addNode(
    context,
    newNode({
      kind: 'entry',
      sourceKey: `entry:${input.applicationId}:web`,
      bindingType: 'application',
      refId: `${input.applicationId}:web`,
      title: 'Web 应用入口',
    }),
  );
  addEdge(context, application.id, entry.id, 'contains', `edge:${application.id}:${entry.id}`);

  const menus = normalizeMenus(menuPayload);
  if (menus.length > 0) {
    const menuTree = addNode(
      context,
      newNode({
        kind: 'menu',
        sourceKey: `menu-tree:${entry.binding?.refId ?? entry.id}`,
        bindingType: 'application',
        refId: entry.binding?.refId ?? entry.id,
        title: `${entry.title.replace(/\s*入口$/, '').trim()}菜单`,
      }),
    ) as ApplicationMapMenuNode;
    const menuIds = new Set(menus.map((menu) => menu.id));
    menuTree.items = menus.map((menu): ApplicationMapMenuItem => {
      const sourceKey = `menu:${menu.id}`;
      return {
        id: menu.id,
        ...(menu.parentId && menuIds.has(menu.parentId) ? { parentItemId: menu.parentId } : {}),
        title: menu.name,
        descriptionMarkdown: menu.description ?? '',
        origin: 'scan',
        binding: {
          type: 'menu',
          refId: menu.id,
          sourceKey,
        },
        observed: {
          fingerprint: fingerprintApplicationMapValue({
            parentItemId: menu.parentId,
            title: menu.name,
            descriptionMarkdown: menu.description ?? '',
            pageCode: menu.pageCode,
          }),
          scannedAt: context.scannedAt,
          title: menu.name,
          ...(menu.description ? { descriptionMarkdown: menu.description } : {}),
          metadata: {
            ...(menu.parentId ? { parentItemId: menu.parentId } : {}),
            ...(menu.pageCode ? { pageCode: menu.pageCode } : {}),
          },
        },
        syncStatus: 'in-sync',
      };
    });
    if (menuTree.observed) {
      menuTree.observed.fingerprint = fingerprintApplicationMapValue(
        menuTree.items.map((item) => item.observed?.fingerprint),
      );
      menuTree.observed.metadata = { menuItemCount: menuTree.items.length };
    }
    addEdge(context, entry.id, menuTree.id, 'contains', `menu-tree:${entry.id}`);
    for (const menu of menus) {
      if (menu.pageCode) {
        const page = ensurePageSurface(context, menu.pageCode);
        addEdge(context, menuTree.id, page.id, 'routes', `menu-page:${menu.id}:${menu.pageCode}`, {
          sourceMenuItemId: menu.id,
          label: menu.name,
        });
      }
    }
  }

  while (context.queuedPageIds.length > 0) {
    const fileId = context.queuedPageIds.shift();
    if (!fileId || context.processedPageIds.has(fileId)) continue;
    context.processedPageIds.add(fileId);
    await scanDocumentIntoSurface(context, fileId, ensurePageSurface(context, fileId));
  }
  await enrichApiResources(context);
  graph.diagnostics = context.diagnostics;
  graph.unlinkedResources = files
    .filter((file) => ['page', 'mobile', 'react-page', 'api'].includes(file.fileType ?? ''))
    .filter((file) => !context.referencedFileIds.has(file.id))
    .map((file) => ({
      id: file.id,
      name: file.name,
      type: file.fileType ?? 'unknown',
      path: file.path,
    }));
  if (input.layout === false) return graph;
  const { layoutApplicationMapGraphAsync } = await import('./application-map-compute');
  return layoutApplicationMapGraphAsync(graph, 'horizontal');
}
