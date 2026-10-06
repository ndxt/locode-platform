import './i18n';
import { createDisplayError, i18n } from '@shenbi/i18n/core';
import type { FSTreeNode } from '@shenbi/editor-core';

/**
 * 「引用来源」扫描器：给定一个工作区文件（页面 / API / 流程），找出工作区内
 * 所有引用它的地方。引用关系全部来自文件内容本身（PageSchema 动作链、
 * Gateway 文档节点、流程文档节点属性），因此这里只做纯前端遍历，不依赖后端。
 *
 * 引用identity 统一为本地 VFS fileId（与运行时 callGateway.gatewayFileId、
 * Model.props.fileId、流程节点 optCode 的取值一致）；少量按后端 id 存储的
 * 引用（call-module 的 optApiId、子流程 subFlowCode）先经文档内 id 映射，
 * 映射不到的归入 unresolved，不冒充确定结果。
 */

/** 可作为引用来源/目标的文件类型（react-page 需文本扫描，暂不纳入）。 */
const REFERENCEABLE_FILE_TYPES = new Set(['page', 'mobile', 'api', 'flow']);

export type FileReferenceKind =
  | 'model-embed'
  | 'navigate'
  | 'module-method'
  | 'gateway-call'
  | 'fetch-url'
  | 'api-sub-call'
  | 'flow-api-call'
  | 'flow-start'
  | 'flow-page-binding'
  | 'sub-flow';

export interface FileReferenceEntry {
  kind: FileReferenceKind;
  /** 引用在源文件 JSON 中的位置，便于人工排查。 */
  schemaPath: string;
  /** 解析到的目标文件 id；与扫描目标一致时才算命中。 */
  targetFileId?: string | undefined;
  /** 引用的原始值（动态表达式或无法映射的后端 id 时用于展示）。 */
  rawValue?: string | undefined;
}

export interface FileReferenceSourceGroup {
  fileId: string;
  name: string;
  fileType?: string | undefined;
  path?: string | undefined;
  refs: FileReferenceEntry[];
}

export interface FileReferenceReport {
  targetFileId: string;
  groups: FileReferenceSourceGroup[];
  /** 工作区内解析不到目标文件的引用（动态表达式 / 未知后端 id）。 */
  unresolved: Array<FileReferenceEntry & { sourceFileId: string }>;
  scannedFileCount: number;
}

export interface CollectFileReferencesInput {
  tree: FSTreeNode[];
  readFile: (fileId: string) => Promise<unknown>;
  targetFileId: string;
}

/** 该文件类型是否支持「引用来源」菜单。 */
export function supportsFileReferences(fileType: string | undefined | null): boolean {
  return typeof fileType === 'string' && REFERENCEABLE_FILE_TYPES.has(fileType);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function text(value: unknown): string | undefined {
  return typeof value === 'string' && value.trim() ? value.trim() : undefined;
}

/**
 * 解析静态引用值：字面量字符串（含 `{ value }` 常量包装）返回原文，
 * 动态表达式（`{{...}}` / JSExpression / JSFunction）返回 undefined。
 */
function staticReferenceText(value: unknown): string | undefined {
  if (typeof value === 'string') {
    const normalized = value.trim();
    if (!normalized || /^\{\{[\s\S]*\}\}$/.test(normalized)) return undefined;
    return normalized;
  }
  if (!isRecord(value)) return undefined;
  const valueType = text(value.type);
  if (valueType && ['JSFunction', 'JSExpression', 'SchemaRender'].includes(valueType)) {
    return undefined;
  }
  if (value.expression !== undefined) return undefined;
  for (const key of ['pageId', 'fileId', 'gatewayFileId', 'value', 'to', 'url']) {
    const candidate = staticReferenceText(value[key]);
    if (candidate) return candidate;
  }
  return undefined;
}

/** 归一化 URL 用于路由比对：去掉查询串与首尾斜杠。 */
function normalizeRoutePath(value: string): string {
  return (value.split(/[?#]/, 1)[0] ?? value).replace(/^\/+|\/+$/g, '');
}

function flattenFiles(nodes: readonly FSTreeNode[]): FSTreeNode[] {
  const result: FSTreeNode[] = [];
  const visit = (node: FSTreeNode): void => {
    if (node.type === 'file' && REFERENCEABLE_FILE_TYPES.has(node.fileType ?? '')) {
      result.push(node);
    }
    for (const child of node.children ?? []) visit(child);
  };
  for (const node of nodes) visit(node);
  return result;
}

interface PendingEntry {
  kind: FileReferenceKind;
  schemaPath: string;
  /** 已解析到工作区文件。 */
  targetFileId?: string | undefined;
  /** 静态原始值（解析失败时用于 unresolved 展示）。 */
  rawValue?: string | undefined;
  /** 动态表达式标记：完全无法取值。 */
  dynamic?: boolean | undefined;
}

export type FileDependencyType = 'page' | 'api' | 'flow';

const DEPENDENCY_KINDS: Record<FileDependencyType, readonly FileReferenceKind[]> = {
  page: ['model-embed', 'navigate', 'module-method', 'flow-page-binding'],
  api: ['gateway-call', 'fetch-url', 'api-sub-call', 'flow-api-call'],
  flow: ['flow-start', 'sub-flow'],
};

function matchesDependencyType(fileType: string | undefined, type: FileDependencyType): boolean {
  return fileType === type || (type === 'page' && fileType === 'mobile');
}

class ReportBuilder {
  private readonly entries = new Map<string, PendingEntry[]>();
  private readonly fileById = new Map<string, FSTreeNode>();

  constructor(files: readonly FSTreeNode[]) {
    for (const file of files) this.fileById.set(file.id, file);
  }

  hasFile(fileId: string): boolean {
    return this.fileById.has(fileId);
  }

  add(sourceFileId: string, entry: PendingEntry): void {
    const list = this.entries.get(sourceFileId) ?? [];
    list.push(entry);
    this.entries.set(sourceFileId, list);
  }

  /** 对所有按原始值暂存的引用尝试补全目标文件（路由 / 后端 id 映射）。 */
  resolveRawValues(resolver: (entry: PendingEntry) => string | undefined): void {
    for (const entries of this.entries.values()) {
      for (const entry of entries) {
        if (entry.targetFileId || !entry.rawValue) continue;
        const resolved = resolver(entry);
        if (resolved) entry.targetFileId = resolved;
      }
    }
  }

  buildDependencies(
    sourceFileId: string,
    scannedFileCount: number,
    dependencyType: FileDependencyType,
  ): FileReferenceReport {
    const groups = new Map<string, FileReferenceSourceGroup>();
    const unresolved: FileReferenceReport['unresolved'] = [];
    const kinds = DEPENDENCY_KINDS[dependencyType];
    for (const entry of this.entries.get(sourceFileId) ?? []) {
      if (!kinds.includes(entry.kind)) continue;
      const file = entry.targetFileId ? this.fileById.get(entry.targetFileId) : undefined;
      if (file && matchesDependencyType(file.fileType, dependencyType)) {
        const group: FileReferenceSourceGroup = groups.get(file.id) ?? {
          fileId: file.id,
          name: file.name,
          fileType: file.fileType,
          path: file.path,
          refs: [],
        };
        group.refs.push({ kind: entry.kind, schemaPath: entry.schemaPath, targetFileId: file.id });
        groups.set(file.id, group);
      } else {
        unresolved.push({
          kind: entry.kind,
          schemaPath: entry.schemaPath,
          rawValue: entry.rawValue,
          sourceFileId,
        });
      }
    }
    return {
      targetFileId: sourceFileId,
      groups: [...groups.values()].sort((a, b) => a.name.localeCompare(b.name, 'zh-Hans-CN')),
      unresolved,
      scannedFileCount,
    };
  }

  build(targetFileId: string, scannedFileCount: number): FileReferenceReport {
    const groups: FileReferenceSourceGroup[] = [];
    const unresolved: FileReferenceReport['unresolved'] = [];
    for (const [sourceFileId, entries] of this.entries) {
      const file = this.fileById.get(sourceFileId);
      if (!file) continue;
      const hits = entries.filter((entry) => entry.targetFileId === targetFileId);
      if (hits.length > 0) {
        groups.push({
          fileId: sourceFileId,
          name: file.name,
          ...(file.fileType ? { fileType: file.fileType } : {}),
          ...(file.path ? { path: file.path } : {}),
          refs: hits.map(({ kind, schemaPath }) => ({ kind, schemaPath, targetFileId })),
        });
      }
      for (const entry of entries) {
        if (entry.targetFileId) continue;
        // fetch-url 未命中路由大概率是外部地址，不属于「解析不了的引用」。
        if (entry.kind === 'fetch-url') continue;
        unresolved.push({
          kind: entry.kind,
          schemaPath: entry.schemaPath,
          sourceFileId,
          ...(entry.rawValue ? { rawValue: entry.rawValue } : {}),
        });
      }
    }
    groups.sort((left, right) => left.name.localeCompare(right.name, 'zh-Hans-CN'));
    return { targetFileId, groups, unresolved, scannedFileCount };
  }
}

interface PageScanState {
  builder: ReportBuilder;
  sourceFileId: string;
  /** Model 节点 id → 子页面 fileId，供 callModuleMethod 二次解析。 */
  moduleFileIdByNodeId: Map<string, string>;
}

function collectPageModelMap(value: unknown, moduleMap: Map<string, string>): void {
  if (Array.isArray(value)) {
    for (const item of value) collectPageModelMap(item, moduleMap);
    return;
  }
  if (!isRecord(value)) return;
  const component = text(value.component) ?? text(value.type);
  if (component === 'Model') {
    const nodeId = text(value.id);
    const childFileId = staticReferenceText(isRecord(value.props) ? value.props.fileId : undefined);
    if (nodeId && childFileId) moduleMap.set(nodeId, childFileId);
  }
  for (const child of Object.values(value)) collectPageModelMap(child, moduleMap);
}

function walkPageDocument(state: PageScanState, value: unknown, path: string): void {
  const { builder, sourceFileId } = state;
  if (Array.isArray(value)) {
    value.forEach((item, index) => walkPageDocument(state, item, `${path}[${index}]`));
    return;
  }
  if (!isRecord(value)) return;

  const componentType = text(value.component);
  const nodeType = text(value.type);

  if (componentType === 'Model') {
    const childFileId = staticReferenceText(isRecord(value.props) ? value.props.fileId : undefined);
    if (childFileId) {
      builder.add(sourceFileId, {
        kind: 'model-embed',
        schemaPath: path,
        ...(builder.hasFile(childFileId)
          ? { targetFileId: childFileId }
          : { rawValue: childFileId }),
      });
    } else {
      builder.add(sourceFileId, { kind: 'model-embed', schemaPath: path, dynamic: true });
    }
  }

  if (nodeType === 'callGateway' || nodeType === 'downloadGateway') {
    const gatewayFileId = staticReferenceText(value.gatewayFileId);
    builder.add(sourceFileId, {
      kind: 'gateway-call',
      schemaPath: path,
      ...(gatewayFileId
        ? builder.hasFile(gatewayFileId)
          ? { targetFileId: gatewayFileId }
          : { rawValue: gatewayFileId }
        : { dynamic: true }),
    });
  } else if (nodeType === 'fetch') {
    const url = staticReferenceText(value.url);
    if (url) {
      builder.add(sourceFileId, { kind: 'fetch-url', schemaPath: path, rawValue: url });
    }
  } else if (nodeType === 'navigate') {
    const target = staticReferenceText(value.to ?? value.pageId ?? value.fileId);
    if (target) {
      builder.add(sourceFileId, {
        kind: 'navigate',
        schemaPath: path,
        ...(builder.hasFile(target) ? { targetFileId: target } : { rawValue: target }),
      });
    } else {
      builder.add(sourceFileId, { kind: 'navigate', schemaPath: path, dynamic: true });
    }
  } else if (nodeType === 'callModuleMethod') {
    const moduleNodeId = text(value.moduleNodeId);
    const childFileId = moduleNodeId ? state.moduleFileIdByNodeId.get(moduleNodeId) : undefined;
    if (childFileId) {
      builder.add(sourceFileId, {
        kind: 'module-method',
        schemaPath: path,
        ...(builder.hasFile(childFileId)
          ? { targetFileId: childFileId }
          : { rawValue: childFileId }),
      });
    }
  } else if (!nodeType && !componentType && value.url !== undefined) {
    // 无 type 的 `{ api: { url } }` 形态即 PageSchema 数据源（DataSourceDef.api）。
    const url = staticReferenceText(value.url);
    if (url) {
      builder.add(sourceFileId, { kind: 'fetch-url', schemaPath: path, rawValue: url });
    }
  }

  for (const [key, child] of Object.entries(value)) {
    walkPageDocument(state, child, `${path}.${key}`);
  }
}

/** Gateway 发起流程类节点：config 中可能携带流程标识字段。 */
const FLOW_START_NODE_KINDS = new Set([
  'create-flow',
  'submit-flow',
  'flow-dispatch',
  'flow-runtime',
]);
const FLOW_START_CONFIG_KEYS = ['flowId', 'flowCode', 'flowOptId'] as const;

function walkApiDocument(
  builder: ReportBuilder,
  sourceFileId: string,
  content: Record<string, unknown>,
): void {
  const nodes = Array.isArray(content.nodes) ? content.nodes : [];
  nodes.forEach((rawNode, index) => {
    if (!isRecord(rawNode)) return;
    const kind = text(rawNode.kind);
    const config = isRecord(rawNode.config) ? rawNode.config : {};
    const basePath = `nodes[${index}]`;
    if (kind === 'call-module' || kind === 'job-submit') {
      const optApiId = staticReferenceText(config.optApiId);
      builder.add(sourceFileId, {
        kind: 'api-sub-call',
        schemaPath: `${basePath}.config.optApiId`,
        ...(optApiId ? { rawValue: optApiId } : { dynamic: true }),
      });
      return;
    }
    if (kind && FLOW_START_NODE_KINDS.has(kind)) {
      for (const key of FLOW_START_CONFIG_KEYS) {
        const flowRef = staticReferenceText(config[key]);
        if (flowRef) {
          builder.add(sourceFileId, {
            kind: 'flow-start',
            schemaPath: `${basePath}.config.${key}`,
            rawValue: flowRef,
          });
        }
      }
    }
  });
}

function parseBindingRecord(value: unknown): Record<string, unknown> | undefined {
  if (isRecord(value)) return value;
  if (typeof value === 'string' && value.trim().startsWith('{')) {
    try {
      const parsed: unknown = JSON.parse(value);
      return isRecord(parsed) ? parsed : undefined;
    } catch {
      return undefined;
    }
  }
  return undefined;
}

function collectFlowTimeoutApi(
  builder: ReportBuilder,
  sourceFileId: string,
  value: unknown,
  path: string,
): void {
  if (!isRecord(value) || value.expireOpt !== 'A') return;
  const apiId = staticReferenceText(value.expireCallApi);
  builder.add(sourceFileId, {
    kind: 'flow-api-call',
    schemaPath: path + '.expireCallApi',
    ...(apiId ? { rawValue: apiId } : { dynamic: true }),
  });
}

function walkFlowDocument(
  builder: ReportBuilder,
  sourceFileId: string,
  content: Record<string, unknown>,
): void {
  collectFlowTimeoutApi(builder, sourceFileId, content.attrs, 'attrs');
  const stages = Array.isArray(content.stages) ? content.stages : [];
  stages.forEach((stage, index) =>
    collectFlowTimeoutApi(builder, sourceFileId, stage, 'stages[' + index + ']'),
  );
  const nodes = Array.isArray(content.nodes) ? content.nodes : [];
  nodes.forEach((rawNode, index) => {
    if (!isRecord(rawNode)) return;
    const properties = isRecord(rawNode.properties) ? rawNode.properties : {};
    const basePath = `nodes[${index}].properties`;

    collectFlowTimeoutApi(builder, sourceFileId, properties, basePath);
    const optCode = staticReferenceText(properties.optCode);
    if (properties.optType === 'C') {
      builder.add(sourceFileId, {
        kind: 'flow-api-call',
        schemaPath: `${basePath}.optCode`,
        ...(optCode ? { rawValue: optCode } : { dynamic: true }),
      });
    } else if (optCode) {
      builder.add(sourceFileId, {
        kind: 'flow-page-binding',
        schemaPath: `${basePath}.optCode`,
        ...(builder.hasFile(optCode) ? { targetFileId: optCode } : { rawValue: optCode }),
      });
    }
    const binding = parseBindingRecord(properties.optParam);
    if (binding) {
      for (const key of ['pageId', 'viewPageId'] as const) {
        const pageId = staticReferenceText(binding[key]);
        if (pageId) {
          builder.add(sourceFileId, {
            kind: 'flow-page-binding',
            schemaPath: `${basePath}.optParam.${key}`,
            ...(builder.hasFile(pageId) ? { targetFileId: pageId } : { rawValue: pageId }),
          });
        }
      }
    }
    const subFlowCode = staticReferenceText(properties.subFlowCode);
    if (subFlowCode) {
      builder.add(sourceFileId, {
        kind: 'sub-flow',
        schemaPath: `${basePath}.subFlowCode`,
        rawValue: subFlowCode,
      });
    }
  });
}

/** API 文档对外路由（fetch-url 比对用）。 */
function collectApiRoutes(content: Record<string, unknown>): string[] {
  const meta = isRecord(content.meta) ? content.meta : {};
  const routes = [
    text(content.routeUrl),
    text(content.path),
    text(content.url),
    text(meta.routeUrl),
    text(meta.path),
  ];
  return routes.filter((route): route is string => Boolean(route));
}

export function collectFileReferences(
  input: CollectFileReferencesInput,
): Promise<FileReferenceReport> {
  return scanFileReferences(input);
}

/** 查询选中文件直接调用的工作区接口，按被调用接口分组。 */
export function collectApiReferences(
  input: CollectFileReferencesInput,
): Promise<FileReferenceReport> {
  return scanFileReferences(input, 'api');
}

export function collectPageReferences(
  input: CollectFileReferencesInput,
): Promise<FileReferenceReport> {
  return scanFileReferences(input, 'page');
}

export function collectFlowReferences(
  input: CollectFileReferencesInput,
): Promise<FileReferenceReport> {
  return scanFileReferences(input, 'flow');
}

async function scanFileReferences(
  { tree, readFile, targetFileId }: CollectFileReferencesInput,
  outgoing?: FileDependencyType,
): Promise<FileReferenceReport> {
  const files = flattenFiles(tree).filter(
    (file) =>
      !outgoing || file.id === targetFileId || matchesDependencyType(file.fileType, outgoing),
  );
  const builder = new ReportBuilder(files);

  const contents = await Promise.all(
    files.map(async (file) => {
      try {
        const content: unknown = await readFile(file.id);
        if (outgoing && file.id === targetFileId && !isRecord(content))
          throw createDisplayError(() =>
            i18n.t('references.invalidSourceDocument', { ns: 'pluginFiles' }),
          );
        return { file, content: isRecord(content) ? content : undefined };
      } catch (error) {
        if (outgoing && file.id === targetFileId) throw error;
        return { file, content: undefined };
      }
    }),
  );

  // 后端 id → 本地文件映射：call-module 的 optApiId 指向 API 文档 id，
  // 子流程 subFlowCode 指向流程代码（attrs.moduleId，兜底文档 id）。
  const apiIdToFileId = new Map<string, string>();
  const flowCodeToFileId = new Map<string, string>();
  const apiRoutesByFileId = new Map<string, string[]>();
  for (const { file, content } of contents) {
    if (!content) continue;
    if (file.fileType === 'api') {
      const docId = text(content.id);
      if (docId) apiIdToFileId.set(docId, file.id);
      apiRoutesByFileId.set(file.id, collectApiRoutes(content));
    } else if (file.fileType === 'flow') {
      const attrs = isRecord(content.attrs) ? content.attrs : {};
      const flowCode = text(attrs.moduleId) ?? text(content.id);
      if (flowCode) flowCodeToFileId.set(flowCode, file.id);
    }
  }

  for (const { file, content } of contents) {
    if (!content) continue;
    if (outgoing && file.id !== targetFileId) continue;
    if (file.fileType === 'page' || file.fileType === 'mobile') {
      const moduleFileIdByNodeId = new Map<string, string>();
      collectPageModelMap(content, moduleFileIdByNodeId);
      walkPageDocument({ builder, sourceFileId: file.id, moduleFileIdByNodeId }, content, '$');
    } else if (file.fileType === 'api') {
      walkApiDocument(builder, file.id, content);
    } else if (file.fileType === 'flow') {
      walkFlowDocument(builder, file.id, content);
    }
  }

  // 第二遍收尾：把按原始值暂存的引用解析到具体目标文件。
  // fetch-url 按路由匹配 API 文件；api-sub-call / flow-start / sub-flow 按 id 映射。
  const routeIndex = [...apiRoutesByFileId.entries()].flatMap(([fileId, routes]) =>
    routes.map((route) => ({ fileId, normalized: normalizeRoutePath(route) })),
  );
  builder.resolveRawValues((entry) => {
    const rawValue = entry.rawValue;
    if (!rawValue) return undefined;
    if (entry.kind === 'fetch-url') {
      const normalized = normalizeRoutePath(rawValue);
      if (!normalized) return undefined;
      return routeIndex.find(
        (route) =>
          route.normalized === normalized ||
          route.normalized.endsWith(`/${normalized}`) ||
          normalized.endsWith(`/${route.normalized}`),
      )?.fileId;
    }
    if (entry.kind === 'api-sub-call' || entry.kind === 'flow-api-call') {
      return (
        apiIdToFileId.get(rawValue) ??
        files.find((file) => file.id === rawValue && file.fileType === 'api')?.id
      );
    }
    if (entry.kind === 'flow-start' || entry.kind === 'sub-flow') {
      return (
        flowCodeToFileId.get(rawValue) ??
        files.find((file) => file.id === rawValue && file.fileType === 'flow')?.id
      );
    }
    return undefined;
  });

  return outgoing
    ? builder.buildDependencies(targetFileId, files.length, outgoing)
    : builder.build(targetFileId, files.length);
}
