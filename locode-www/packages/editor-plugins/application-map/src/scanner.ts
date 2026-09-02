import {
  cloneApplicationMapValue,
  createEmptyApplicationMapGraph,
  createEmptyApplicationMapNodeSpec,
  fingerprintApplicationMapValue,
  type ApplicationMapApiContract,
  type ApplicationMapDiagnostic,
  type ApplicationMapEdge,
  type ApplicationMapFieldSpec,
  type ApplicationMapGraph,
  type ApplicationMapInteractionKind,
  type ApplicationMapNode,
  type ApplicationMapNodeKind,
  type ApplicationMapRelation,
} from '@shenbi/application-map';
import {
  getPluginBackendAccess,
  getPluginStorageAccess,
  type PluginContext,
  type PluginFSTreeNode,
} from '@shenbi/editor-plugin-api';

const SEMANTIC_COMPONENTS = new Map<string, string>([
  ['Form', '表单'],
  ['Table', '数据列表'],
  ['Descriptions', '详情信息'],
  ['List', '列表'],
  ['Tabs', '分组页签'],
  ['Statistic', '统计指标'],
  ['Statistic.Countdown', '统计指标'],
  ['Chart', '图表'],
  ['ECharts', '图表'],
  ['Chart.Line', '折线图'],
  ['Chart.Column', '柱状图'],
  ['Chart.Bar', '条形图'],
  ['Chart.Area', '面积图'],
  ['Chart.Pie', '饼图'],
  ['Chart.Gauge', '仪表盘'],
  ['Model', '嵌套页面'],
]);

const ACTION_TYPES = new Set([
  'confirm',
  'modal',
  'drawer',
  'navigate',
  'callGateway',
  'downloadGateway',
  'fetch',
  'condition',
  'loop',
  'batch',
  'tryCatch',
  'debounce',
  'throttle',
]);

interface NormalizedMenu {
  id: string;
  parentId?: string | undefined;
  name: string;
  pageCode?: string | undefined;
  description?: string | undefined;
}

interface ScanContext {
  applicationId: string;
  applicationName: string;
  filesById: Map<string, PluginFSTreeNode>;
  filesystem: NonNullable<ReturnType<typeof getPluginStorageAccess>['filesystem']>;
  graph: ApplicationMapGraph;
  nodeBySource: Map<string, ApplicationMapNode>;
  nodeById: Map<string, ApplicationMapNode>;
  edgeKeys: Set<string>;
  referencedFileIds: Set<string>;
  queuedPageIds: string[];
  processedPageIds: Set<string>;
  apiIds: Set<string>;
  diagnostics: ApplicationMapDiagnostic[];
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
      description: firstText(item, ['remark', 'description', 'requirementDesc']),
    }))
    .filter((item) => Boolean(item.id));
}

function nodeId(kind: ApplicationMapNodeKind, sourceKey: string): string {
  return `map_${kind}_${fingerprintApplicationMapValue(sourceKey)}`;
}

function newNode(input: {
  kind: ApplicationMapNodeKind;
  sourceKey: string;
  bindingType: 'application' | 'menu' | 'file' | 'schema-node' | 'action';
  refId: string;
  title: string;
  scannedAt: string;
  summary?: string | undefined;
  interactionKind?: ApplicationMapInteractionKind | undefined;
  fileId?: string | undefined;
  path?: string | undefined;
  schemaPath?: string | undefined;
  fields?: ApplicationMapFieldSpec[] | undefined;
  api?: ApplicationMapApiContract | undefined;
  metadata?: Record<string, unknown> | undefined;
}): ApplicationMapNode {
  const spec = createEmptyApplicationMapNodeSpec();
  spec.summaryMarkdown = input.summary ?? '';
  spec.fields = cloneApplicationMapValue(input.fields ?? []);
  if (input.api) spec.api = cloneApplicationMapValue(input.api);
  const observedPayload = {
    title: input.title,
    summary: input.summary,
    fields: input.fields,
    api: input.api,
    metadata: input.metadata,
  };
  return {
    id: nodeId(input.kind, input.sourceKey),
    kind: input.kind,
    ...(input.interactionKind ? { interactionKind: input.interactionKind } : {}),
    title: input.title,
    position: { x: 0, y: 0 },
    spec,
    binding: {
      type: input.bindingType,
      refId: input.refId,
      sourceKey: input.sourceKey,
      ...(input.fileId ? { fileId: input.fileId } : {}),
      ...(input.path ? { path: input.path } : {}),
      ...(input.schemaPath ? { schemaPath: input.schemaPath } : {}),
    },
    observed: {
      fingerprint: fingerprintApplicationMapValue(observedPayload),
      scannedAt: input.scannedAt,
      title: input.title,
      ...(input.summary ? { summary: input.summary } : {}),
      ...(input.fields ? { fields: cloneApplicationMapValue(input.fields) } : {}),
      ...(input.api ? { api: cloneApplicationMapValue(input.api) } : {}),
      ...(input.metadata ? { metadata: cloneApplicationMapValue(input.metadata) } : {}),
    },
    syncStatus: 'in-sync',
  };
}

function addNode(context: ScanContext, node: ApplicationMapNode): ApplicationMapNode {
  const sourceKey = node.binding?.sourceKey;
  if (sourceKey) {
    const existing = context.nodeBySource.get(sourceKey);
    if (existing) return existing;
    context.nodeBySource.set(sourceKey, node);
  }
  const existingById = context.nodeById.get(node.id);
  if (existingById) return existingById;
  context.graph.nodes.push(node);
  context.nodeById.set(node.id, node);
  return node;
}

function addEdge(
  context: ScanContext,
  source: string,
  target: string,
  relation: ApplicationMapRelation,
  sourceKey: string,
  label?: string,
): void {
  if (source === target) return;
  const identity = `${source}:${relation}:${target}:${sourceKey}`;
  if (context.edgeKeys.has(identity)) return;
  context.edgeKeys.add(identity);
  const edge: ApplicationMapEdge = {
    id: `map_edge_${fingerprintApplicationMapValue(identity)}`,
    source,
    target,
    relation,
    origin: 'scan',
    sourceKey,
    syncStatus: 'in-sync',
    ...(label ? { label } : {}),
  };
  context.graph.edges.push(edge);
}

function addDiagnostic(
  context: ScanContext,
  code: string,
  message: string,
  sourceKey?: string,
  nodeIdValue?: string,
): void {
  context.diagnostics.push({
    id: `map_diagnostic_${fingerprintApplicationMapValue(`${code}:${sourceKey ?? message}`)}`,
    severity: 'warning',
    code,
    message,
    ...(sourceKey ? { sourceKey } : {}),
    ...(nodeIdValue ? { nodeId: nodeIdValue } : {}),
  });
}

function ensurePageNode(
  context: ScanContext,
  fileId: string,
  scannedAt: string,
): ApplicationMapNode {
  const sourceKey = `file:${fileId}`;
  const existing = context.nodeBySource.get(sourceKey);
  if (existing) return existing;
  const file = context.filesById.get(fileId);
  context.referencedFileIds.add(fileId);
  if (!context.processedPageIds.has(fileId) && !context.queuedPageIds.includes(fileId)) {
    context.queuedPageIds.push(fileId);
  }
  return addNode(
    context,
    newNode({
      kind: 'page',
      sourceKey,
      bindingType: 'file',
      refId: fileId,
      fileId,
      path: file?.path,
      title: file?.name ?? `页面 ${fileId}`,
      scannedAt,
      metadata: { fileType: file?.fileType ?? 'page' },
    }),
  );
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
  for (const key of ['pageId', 'fileId', 'gatewayFileId', 'value']) {
    const candidate = staticReference(value[key]);
    if (candidate) return candidate;
  }
  return undefined;
}

function fieldId(source: string): string {
  return `field_${fingerprintApplicationMapValue(source)}`;
}

function collectFields(node: Record<string, unknown>, path: string): ApplicationMapFieldSpec[] {
  const result = new Map<string, ApplicationMapFieldSpec>();
  const visit = (value: unknown, currentPath: string) => {
    if (Array.isArray(value)) {
      value.forEach((item, index) => visit(item, `${currentPath}[${index}]`));
      return;
    }
    if (!isRecord(value)) return;
    const component = firstText(value, ['component', 'type']);
    const props = isRecord(value.props) ? value.props : {};
    if (component === 'Form.Item') {
      const name = staticReference(props.name);
      if (name) {
        result.set(name, {
          id: fieldId(`${path}:${name}`),
          name,
          label: text(props.label),
          required: Boolean(props.required),
        });
      }
    }
    if (component === 'Table' && Array.isArray(props.columns)) {
      for (const [index, column] of props.columns.entries()) {
        if (!isRecord(column)) continue;
        const name = staticReference(column.dataIndex);
        if (!name) continue;
        result.set(name, {
          id: fieldId(`${path}:column:${name}:${index}`),
          name,
          label: text(column.title),
        });
      }
    }
    for (const [key, child] of Object.entries(value)) {
      if (key === 'events' || key === 'methods' || key === 'lifecycle') continue;
      visit(child, `${currentPath}.${key}`);
    }
  };
  visit(node, path);
  return [...result.values()];
}

function nodeTitle(node: Record<string, unknown>, fallback: string): string {
  const props = isRecord(node.props) ? node.props : {};
  return (
    firstText(node, ['name', 'title']) ?? firstText(props, ['title', 'label', 'name']) ?? fallback
  );
}

function walkActions(
  context: ScanContext,
  value: unknown,
  ownerNodeId: string,
  pageFileId: string,
  pageNodeId: string,
  dialogById: Map<string, ApplicationMapNode>,
  path: string,
  scannedAt: string,
): void {
  if (Array.isArray(value)) {
    value.forEach((item, index) =>
      walkActions(
        context,
        item,
        ownerNodeId,
        pageFileId,
        pageNodeId,
        dialogById,
        `${path}[${index}]`,
        scannedAt,
      ),
    );
    return;
  }
  if (!isRecord(value)) return;
  const actionType = text(value.type);
  if (actionType && ACTION_TYPES.has(actionType)) {
    if (actionType === 'modal' || actionType === 'drawer') {
      const dialogId = text(value.id);
      const dialog = dialogId ? dialogById.get(dialogId) : undefined;
      if (dialog && value.open !== false) {
        addEdge(
          context,
          ownerNodeId,
          dialog.id,
          'opens',
          `action:${pageFileId}:${path}`,
          actionType === 'modal' ? '打开弹窗' : '打开抽屉',
        );
      } else if (value.open !== false) {
        addDiagnostic(
          context,
          'MAP_DIALOG_TARGET_UNRESOLVED',
          `动作引用的 ${actionType} 未找到：${dialogId ?? '空 id'}`,
          `action:${pageFileId}:${path}`,
          ownerNodeId,
        );
      }
    } else if (actionType === 'confirm') {
      const sourceKey = `action:${pageFileId}:${path}`;
      const confirm = addNode(
        context,
        newNode({
          kind: 'interaction',
          interactionKind: 'confirm',
          sourceKey,
          bindingType: 'action',
          refId: path,
          fileId: pageFileId,
          schemaPath: path,
          title: staticReference(value.title) ?? '确认操作',
          summary: staticReference(value.content),
          scannedAt,
        }),
      );
      addEdge(context, ownerNodeId, confirm.id, 'opens', sourceKey, '确认');
      for (const key of ['onOk', 'onCancel']) {
        if (value[key] !== undefined) {
          walkActions(
            context,
            value[key],
            confirm.id,
            pageFileId,
            pageNodeId,
            dialogById,
            `${path}.${key}`,
            scannedAt,
          );
        }
      }
      return;
    } else if (actionType === 'callGateway' || actionType === 'downloadGateway') {
      const gatewayFileId = staticReference(value.gatewayFileId);
      if (gatewayFileId) {
        context.apiIds.add(gatewayFileId);
        context.referencedFileIds.add(gatewayFileId);
        const apiNode = ensureApiNode(context, gatewayFileId, scannedAt);
        addEdge(
          context,
          ownerNodeId,
          apiNode.id,
          'calls',
          `action:${pageFileId}:${path}`,
          actionType === 'downloadGateway' ? '下载' : undefined,
        );
      } else {
        addDiagnostic(
          context,
          'MAP_DYNAMIC_API_REFERENCE',
          '动态接口表达式无法确定目标，已保留为诊断',
          `action:${pageFileId}:${path}`,
          ownerNodeId,
        );
      }
    } else if (actionType === 'navigate') {
      const target = staticReference(value.to);
      if (target && context.filesById.has(target)) {
        const page = ensurePageNode(context, target, scannedAt);
        addEdge(context, ownerNodeId, page.id, 'navigates', `action:${pageFileId}:${path}`);
      } else {
        addDiagnostic(
          context,
          'MAP_DYNAMIC_NAVIGATION_REFERENCE',
          '跳转目标不是可解析的静态页面文件 id',
          `action:${pageFileId}:${path}`,
          ownerNodeId,
        );
      }
    }
  }
  const subchainKeys = new Set([
    'onOk',
    'onCancel',
    'onSuccess',
    'onError',
    'onFinally',
    'then',
    'else',
    'body',
    'catch',
    'finally',
    'actions',
  ]);
  for (const [key, child] of Object.entries(value)) {
    if (actionType && !subchainKeys.has(key)) continue;
    walkActions(
      context,
      child,
      ownerNodeId,
      pageFileId,
      pageNodeId,
      dialogById,
      `${path}.${key}`,
      scannedAt,
    );
  }
}

function ensureApiNode(
  context: ScanContext,
  fileId: string,
  scannedAt: string,
): ApplicationMapNode {
  const sourceKey = `file:${fileId}`;
  const existing = context.nodeBySource.get(sourceKey);
  if (existing) return existing;
  const file = context.filesById.get(fileId);
  return addNode(
    context,
    newNode({
      kind: 'api',
      sourceKey,
      bindingType: 'file',
      refId: fileId,
      fileId,
      path: file?.path,
      title: file?.name ?? `接口 ${fileId}`,
      scannedAt,
    }),
  );
}

function processSchemaNode(
  context: ScanContext,
  raw: unknown,
  parentMapNodeId: string,
  pageFileId: string,
  pageNodeId: string,
  dialogById: Map<string, ApplicationMapNode>,
  path: string,
  scannedAt: string,
): void {
  if (Array.isArray(raw)) {
    raw.forEach((item, index) =>
      processSchemaNode(
        context,
        item,
        parentMapNodeId,
        pageFileId,
        pageNodeId,
        dialogById,
        `${path}[${index}]`,
        scannedAt,
      ),
    );
    return;
  }
  if (!isRecord(raw)) return;
  const component = firstText(raw, ['component', 'type']);
  let ownerId = parentMapNodeId;
  if (component && SEMANTIC_COMPONENTS.has(component)) {
    const sourceKey = `schema:${pageFileId}:${path}`;
    const fields = collectFields(raw, path);
    const moduleNode = addNode(
      context,
      newNode({
        kind: 'module',
        sourceKey,
        bindingType: 'schema-node',
        refId: text(raw.id) ?? path,
        fileId: pageFileId,
        schemaPath: path,
        title: nodeTitle(raw, SEMANTIC_COMPONENTS.get(component) ?? component),
        scannedAt,
        fields,
        metadata: { component },
      }),
    );
    addEdge(context, parentMapNodeId, moduleNode.id, 'contains', sourceKey);
    ownerId = moduleNode.id;
    if (component === 'Model') {
      const props = isRecord(raw.props) ? raw.props : {};
      const nestedFileId = staticReference(props.fileId);
      if (nestedFileId) {
        const nestedPage = ensurePageNode(context, nestedFileId, scannedAt);
        addEdge(context, moduleNode.id, nestedPage.id, 'embeds', `${sourceKey}:fileId`);
      } else {
        addDiagnostic(
          context,
          'MAP_DYNAMIC_MODEL_REFERENCE',
          'Model 使用了动态或空 fileId，无法展开嵌套页面',
          sourceKey,
          moduleNode.id,
        );
      }
    }
  }
  if (raw.events !== undefined) {
    walkActions(
      context,
      raw.events,
      ownerId,
      pageFileId,
      pageNodeId,
      dialogById,
      `${path}.events`,
      scannedAt,
    );
  }
  for (const key of ['children', 'slots', 'columns']) {
    if (raw[key] !== undefined) {
      processSchemaNode(
        context,
        raw[key],
        ownerId,
        pageFileId,
        pageNodeId,
        dialogById,
        `${path}.${key}`,
        scannedAt,
      );
    }
  }
}

async function enrichApiNodes(context: ScanContext, scannedAt: string): Promise<void> {
  await Promise.all(
    [...context.apiIds].map(async (fileId) => {
      const node = context.nodeBySource.get(`file:${fileId}`);
      if (!node) return;
      try {
        const content = await context.filesystem.readFile(fileId);
        if (!isRecord(content)) return;
        const meta = isRecord(content.meta) ? content.meta : {};
        const api: ApplicationMapApiContract = {
          method:
            firstText(content, ['httpMethod', 'method']) ??
            firstText(meta, ['httpMethod', 'method']),
          path:
            firstText(content, ['routeUrl', 'path', 'url']) ??
            firstText(meta, ['routeUrl', 'path', 'url']),
        };
        node.title = firstText(content, ['name', 'title']) ?? node.title;
        node.spec.api = cloneApplicationMapValue(api);
        node.observed = {
          fingerprint: fingerprintApplicationMapValue({ title: node.title, api }),
          scannedAt,
          title: node.title,
          api,
        };
      } catch (error) {
        addDiagnostic(
          context,
          'MAP_API_READ_FAILED',
          `接口读取失败：${node.title}（${String(error)}）`,
          `file:${fileId}`,
          node.id,
        );
      }
    }),
  );
}

async function processPage(context: ScanContext, fileId: string, scannedAt: string): Promise<void> {
  if (context.processedPageIds.has(fileId)) return;
  context.processedPageIds.add(fileId);
  const pageNode = ensurePageNode(context, fileId, scannedAt);
  const file = context.filesById.get(fileId);
  if (file?.fileType === 'react-page') {
    pageNode.spec.summaryMarkdown = 'React Page：结构由 AI 阅读 TSX 后补全。';
    pageNode.observed = {
      fingerprint: fingerprintApplicationMapValue({ fileId, type: 'react-page', name: file.name }),
      scannedAt,
      title: file.name,
      metadata: { fileType: 'react-page', opaque: true },
    };
    return;
  }
  try {
    const content = await context.filesystem.readFile(fileId);
    if (!isRecord(content)) throw new Error('页面内容不是 JSON 对象');
    pageNode.title = firstText(content, ['name', 'title']) ?? file?.name ?? pageNode.title;
    const dialogs = Array.isArray(content.dialogs) ? content.dialogs : [];
    const dialogById = new Map<string, ApplicationMapNode>();
    for (const [index, rawDialog] of dialogs.entries()) {
      if (!isRecord(rawDialog)) continue;
      const component = firstText(rawDialog, ['component', 'type']);
      if (component !== 'Modal' && component !== 'Drawer') continue;
      const interactionKind: ApplicationMapInteractionKind =
        component === 'Modal' ? 'modal' : 'drawer';
      const dialogId = text(rawDialog.id) ?? `dialog-${index}`;
      const sourceKey = `dialog:${fileId}:${dialogId}`;
      const dialog = addNode(
        context,
        newNode({
          kind: 'interaction',
          interactionKind,
          sourceKey,
          bindingType: 'schema-node',
          refId: dialogId,
          fileId,
          schemaPath: `dialogs[${index}]`,
          title: nodeTitle(rawDialog, component === 'Modal' ? '弹窗' : '抽屉'),
          scannedAt,
        }),
      );
      dialogById.set(dialogId, dialog);
      addEdge(context, pageNode.id, dialog.id, 'contains', sourceKey);
    }
    processSchemaNode(
      context,
      content.body,
      pageNode.id,
      fileId,
      pageNode.id,
      dialogById,
      'body',
      scannedAt,
    );
    dialogs.forEach((dialog, index) => {
      if (!isRecord(dialog)) return;
      const dialogId = text(dialog.id) ?? `dialog-${index}`;
      const dialogNode = dialogById.get(dialogId);
      if (dialogNode) {
        processSchemaNode(
          context,
          dialog.children,
          dialogNode.id,
          fileId,
          pageNode.id,
          dialogById,
          `dialogs[${index}].children`,
          scannedAt,
        );
        walkActions(
          context,
          dialog.events,
          dialogNode.id,
          fileId,
          pageNode.id,
          dialogById,
          `dialogs[${index}].events`,
          scannedAt,
        );
      }
    });
    for (const key of ['methods', 'lifecycle', 'watchers', 'dataSources']) {
      if (content[key] !== undefined) {
        walkActions(
          context,
          content[key],
          pageNode.id,
          fileId,
          pageNode.id,
          dialogById,
          key,
          scannedAt,
        );
      }
    }
    const pageFacts = {
      title: pageNode.title,
      moduleCount: context.graph.edges.filter(
        (edge) => edge.source === pageNode.id && edge.relation === 'contains',
      ).length,
      dialogCount: dialogs.length,
    };
    pageNode.observed = {
      fingerprint: fingerprintApplicationMapValue(pageFacts),
      scannedAt,
      title: pageNode.title,
      metadata: pageFacts,
    };
  } catch (error) {
    pageNode.syncStatus = 'drift';
    addDiagnostic(
      context,
      'MAP_PAGE_READ_FAILED',
      `页面读取或解析失败：${file?.name ?? fileId}（${String(error)}）`,
      `file:${fileId}`,
      pageNode.id,
    );
  }
}

export async function scanApplicationMap(
  pluginContext: PluginContext,
  input: {
    applicationId: string;
    applicationName?: string | undefined;
    /**
     * Defaults to true for API compatibility. The interactive workspace sets
     * this to false and delegates layout to its cancellable Worker.
     */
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
  const scannedAt = new Date().toISOString();
  const context: ScanContext = {
    applicationId: input.applicationId,
    applicationName,
    filesById,
    filesystem: storage.filesystem,
    graph,
    nodeBySource: new Map(),
    nodeById: new Map(),
    edgeKeys: new Set(),
    referencedFileIds: new Set(),
    queuedPageIds: [],
    processedPageIds: new Set(),
    apiIds: new Set(),
    diagnostics: [],
  };

  const application = addNode(
    context,
    newNode({
      kind: 'application',
      sourceKey: `application:${input.applicationId}`,
      bindingType: 'application',
      refId: input.applicationId,
      title: applicationName,
      scannedAt,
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
      scannedAt,
    }),
  );
  addEdge(context, application.id, entry.id, 'contains', `edge:${application.id}:${entry.id}`);

  const menus = normalizeMenus(menuPayload);
  const menuNodes = new Map<string, ApplicationMapNode>();
  for (const menu of menus) {
    const menuNode = addNode(
      context,
      newNode({
        kind: 'menu',
        sourceKey: `menu:${menu.id}`,
        bindingType: 'menu',
        refId: menu.id,
        title: menu.name,
        summary: menu.description,
        scannedAt,
      }),
    );
    menuNodes.set(menu.id, menuNode);
  }
  for (const menu of menus) {
    const menuNode = menuNodes.get(menu.id)!;
    const parent = menu.parentId ? menuNodes.get(menu.parentId) : undefined;
    addEdge(context, parent?.id ?? entry.id, menuNode.id, 'routes', `menu-route:${menu.id}`);
    if (menu.pageCode) {
      const page = ensurePageNode(context, menu.pageCode, scannedAt);
      addEdge(context, menuNode.id, page.id, 'routes', `menu-page:${menu.id}:${menu.pageCode}`);
    }
  }

  while (context.queuedPageIds.length > 0) {
    const nextFileId = context.queuedPageIds.shift();
    if (nextFileId) await processPage(context, nextFileId, scannedAt);
  }
  await enrichApiNodes(context, scannedAt);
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
