import { FILE_VERSION_COMMANDS as IDS } from '@shenbi/editor-plugin-app-settings';
import type { FileContent, FileType } from '@shenbi/editor-core';
import {
  backendDraftToGatewayDocument,
  buildGatewayExtProps,
  buildGatewaySchemaProps,
  gatewayDocumentToBackendFlow,
  getGatewayRouteUrl,
  NODE_CONTRACTS,
  type GatewayDocumentSchema,
} from '@shenbi/editor-plugin-gateway';
import {
  backendFormatToFlowDocument,
  extractFlowAttrs,
  flowDocumentToBackendFormat,
  FLOW_NODE_TYPES,
  type FlowDocumentSchema,
} from '@shenbi/editor-plugin-workflow';
import {
  assertWorkflowFlowSaveIntent,
  bindWorkflowFlowSaveIntent,
  validatePageStaticDocument,
  type PageSchema,
} from '@shenbi/schema';
import type { LocodeApiClient } from './client';
import { splitPageSchemaForDraft } from './page-draft-payload';
import { mergeLocodePageDraftToSchema } from './runtime-api';

type NativeRecord = Record<string, unknown>;
export type FileVersionKind = 'page' | 'api' | 'flow';
export interface ActiveFileVersionDocument {
  fileId: string;
  fileType: FileType;
  fileName: string;
  /** Changes whenever the active tab changes, including A → B → A. */
  activation: number;
  document: FileContent;
  readOnlyReason?: string | undefined;
}
export interface FileVersionCommandHost {
  client: LocodeApiClient;
  applicationId: string;
  topUnit?: string | undefined;
  getActiveDocument: () => ActiveFileVersionDocument | undefined;
  getActiveFile: () => Omit<ActiveFileVersionDocument, 'document'> | undefined;
  resolveNativeId: (fileId: string) => Promise<string | undefined>;
  replaceDocument: (
    fileId: string,
    expectedDocument: string,
    content: FileContent,
  ) => Promise<void>;
}

export function isFileVersionScopeActive(
  captured: { projectId: string; vfs: unknown },
  active: unknown,
  workspace: { projectId: string; vfs: unknown },
): boolean {
  return (
    active === captured &&
    workspace.projectId === captured.projectId &&
    workspace.vfs === captured.vfs
  );
}

function record(value: unknown): NativeRecord {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new Error('请选择包含单个对象的 JSON 文件');
  }
  return value as NativeRecord;
}
function parseRecord(value: unknown): NativeRecord {
  return record(typeof value === 'string' ? JSON.parse(value) : value);
}
function kindForFileType(fileType: FileType): FileVersionKind {
  if (fileType === 'page' || fileType === 'mobile') return 'page';
  if (fileType === 'api' || fileType === 'flow') return fileType;
  throw new Error('版本管理目前支持页面、接口和流程');
}
function sameValue(left: unknown, right: unknown): boolean {
  if (Object.is(left, right)) return true;
  if (Array.isArray(left) || Array.isArray(right)) {
    return (
      Array.isArray(left) &&
      Array.isArray(right) &&
      left.length === right.length &&
      left.every((value, index) => sameValue(value, right[index]))
    );
  }
  if (!left || !right || typeof left !== 'object' || typeof right !== 'object') return false;
  const a = left as NativeRecord;
  const b = right as NativeRecord;
  const keys = Object.keys(a).filter((key) => a[key] !== undefined);
  return (
    keys.length === Object.keys(b).filter((key) => b[key] !== undefined).length &&
    keys.every((key) => Object.prototype.hasOwnProperty.call(b, key) && sameValue(a[key], b[key]))
  );
}

function graphIds(values: unknown[], key: string): Set<string> {
  const ids = new Set<string>();
  for (const value of values) {
    const node = record(value);
    if (
      typeof node[key] !== 'string' ||
      !(node[key] as string).trim() ||
      ids.has(node[key] as string)
    ) {
      throw new Error('JSON 节点或连线标识缺失或重复');
    }
    ids.add(node[key] as string);
  }
  return ids;
}
function validateGraph(document: NativeRecord, kind: 'api' | 'flow'): NativeRecord {
  const nodes = document.nodes as unknown[];
  const edges = document.edges as unknown[];
  if (!Array.isArray(nodes) || !Array.isArray(edges)) throw new Error('JSON 缺少节点或连线');
  if (kind === 'flow' && !nodes.length) throw new Error('流程 JSON 不能为空节点图');
  if (kind === 'flow') {
    for (const key of ['variables', 'stages', 'roles', 'organizes']) {
      if (document[key] === undefined) continue;
      if (!Array.isArray(document[key])) throw new Error('流程 JSON 上下文格式无效');
      for (const row of document[key] as unknown[]) record(row);
    }
  }
  const ids = graphIds(nodes, 'id');
  if (kind === 'flow' && Array.isArray(document.groups)) {
    for (const id of graphIds(document.groups, 'id')) {
      if (ids.has(id)) throw new Error('JSON 节点或分组标识重复');
      ids.add(id);
    }
  }
  graphIds(edges, 'id');
  for (const value of nodes) {
    const node = record(value);
    if (kind === 'api') {
      if (
        typeof node.kind !== 'string' ||
        !Object.prototype.hasOwnProperty.call(NODE_CONTRACTS, node.kind) ||
        typeof node.label !== 'string' ||
        !node.config ||
        typeof node.config !== 'object' ||
        Array.isArray(node.config)
      ) {
        throw new Error('接口 JSON 节点格式无效');
      }
      const position = record(node.position);
      if (!Number.isFinite(position.x) || !Number.isFinite(position.y))
        throw new Error('接口 JSON 节点位置无效');
    } else if (
      typeof node.type !== 'string' ||
      !(FLOW_NODE_TYPES as readonly string[]).includes(node.type) ||
      !node.properties ||
      typeof node.properties !== 'object' ||
      Array.isArray(node.properties) ||
      !Number.isFinite(node.x) ||
      !Number.isFinite(node.y)
    )
      throw new Error('流程 JSON 节点格式无效');
  }
  for (const value of edges) {
    const edge = record(value);
    const source = edge[kind === 'api' ? 'source' : 'startNodeId'];
    const target = edge[kind === 'api' ? 'target' : 'endNodeId'];
    if (
      typeof source !== 'string' ||
      typeof target !== 'string' ||
      !ids.has(source) ||
      !ids.has(target)
    ) {
      throw new Error('JSON 连线引用了不存在的节点');
    }
  }
  return document;
}

/** Decode only declared native JSON columns. Script/template strings stay opaque. */
export function fileVersionToDocument(kind: FileVersionKind, value: unknown): NativeRecord {
  const raw = record(value);
  if (kind === 'page') {
    if (
      'optApiId' in raw ||
      'flowCode' in raw ||
      raw.type === 'api-gateway' ||
      raw.type === 'workflow-flow'
    ) {
      throw new Error('JSON 对象类型与当前页面不一致');
    }
    const definition = 'pageDefinition' in raw ? parseRecord(raw.pageDefinition) : raw;
    if (!('body' in definition) && !(definition.page && 'body' in record(definition.page))) {
      throw new Error('页面 JSON 缺少 body');
    }
    const doc =
      'pageDefinition' in raw ? mergeLocodePageDraftToSchema(raw) : (raw as unknown as PageSchema);
    const validation = validatePageStaticDocument(doc, { checks: ['schema'] });
    if (!validation.ok) throw new Error('页面 JSON 结构无效');
    return doc as unknown as NativeRecord;
  }
  if (kind === 'api') {
    if ('pageId' in raw || 'flowCode' in raw || raw.type === 'workflow-flow' || 'body' in raw) {
      throw new Error('JSON 对象类型与当前接口不一致');
    }
    if (raw.type === 'api-gateway') {
      if (!Array.isArray(raw.nodes) || !Array.isArray(raw.edges))
        throw new Error('接口 JSON 缺少节点或连线');
      return validateGraph(raw, 'api');
    }
    if (!('dataOptDescJson' in raw)) throw new Error('接口 JSON 缺少 dataOptDescJson');
    const flow = parseRecord(raw.dataOptDescJson);
    if (!Array.isArray(flow.nodes) || !Array.isArray(flow.edges))
      throw new Error('接口 JSON 缺少节点或连线');
    graphIds(flow.nodes, 'id');
    graphIds(flow.edges, 'id');
    const decoded = {
      ...raw,
      dataOptDescJson: flow,
      ...('schemaProps' in raw && raw.schemaProps != null
        ? { schemaProps: parseRecord(raw.schemaProps) }
        : {}),
      ...('extProps' in raw && raw.extProps != null ? { extProps: parseRecord(raw.extProps) } : {}),
    };
    return validateGraph(backendDraftToGatewayDocument(decoded) as unknown as NativeRecord, 'api');
  }
  if ('pageId' in raw || 'optApiId' in raw || raw.type === 'api-gateway' || 'body' in raw) {
    throw new Error('JSON 对象类型与当前流程不一致');
  }
  if (raw.type === 'workflow-flow') {
    if (!Array.isArray(raw.nodes) || !Array.isArray(raw.edges))
      throw new Error('流程 JSON 缺少节点或连线');
    return validateGraph(raw, 'flow');
  }
  const flow = 'flowJsonDesc' in raw ? parseRecord(raw.flowJsonDesc) : raw;
  const data = {
    ...raw,
    ...flow,
    // A native archive also contains the actual published/draft node rows.
    ...(!Array.isArray(flow.nodeList) && Array.isArray(raw.nodeList)
      ? { nodeList: raw.nodeList }
      : {}),
    ...(!Array.isArray(flow.transList) && Array.isArray(raw.transList)
      ? { transList: raw.transList }
      : {}),
  };
  if (!Array.isArray(data.nodeList) || !Array.isArray(data.transList)) {
    throw new Error('流程 JSON 缺少 nodeList 或 transList');
  }
  if (!data.nodeList.length) throw new Error('流程 JSON 不能为空节点图');
  const ids = graphIds(data.nodeList, 'nodeId');
  graphIds(data.transList, 'transId');
  for (const value of data.nodeList) {
    const node = record(value);
    if (
      typeof node.nodeType !== 'string' ||
      !['A', 'C', 'D', 'S', 'E', 'F', 'R'].includes(node.nodeType)
    ) {
      throw new Error('流程 JSON 节点类型无效');
    }
  }
  for (const value of data.transList) {
    const edge = record(value);
    if (
      typeof edge.startNodeId !== 'string' ||
      typeof edge.endNodeId !== 'string' ||
      !ids.has(edge.startNodeId) ||
      !ids.has(edge.endNodeId)
    ) {
      throw new Error('流程 JSON 连线引用了不存在的节点');
    }
  }
  return validateGraph(backendFormatToFlowDocument(data) as unknown as NativeRecord, 'flow');
}

function documentFields(kind: FileVersionKind, document: NativeRecord): NativeRecord {
  if (kind === 'page') {
    return {
      ...splitPageSchemaForDraft(document as unknown as PageSchema),
      pageName: document.name,
    };
  }
  if (kind === 'api') {
    const doc = document as unknown as GatewayDocumentSchema;
    return {
      optName: doc.name,
      dataOptDescJson: gatewayDocumentToBackendFlow(doc),
      schemaProps: buildGatewaySchemaProps(doc, {}),
      extProps: buildGatewayExtProps(doc, {}),
      routeUrl: getGatewayRouteUrl(doc),
      taskType: doc.meta?.taskType ?? 'G',
      ...Object.fromEntries(
        [
          'taskCron',
          'requestBodyType',
          'optDesc',
          'exitWhenError',
          'logLevel',
          'apiTag',
          'fakeData',
        ].map((key) => [key, (doc.meta as unknown as NativeRecord | undefined)?.[key]]),
      ),
    };
  }
  const doc = assertWorkflowFlowSaveIntent(document) as unknown as FlowDocumentSchema;
  return {
    ...extractFlowAttrs(doc),
    flowName: doc.name,
    flowJsonDesc: flowDocumentToBackendFormat(doc),
  };
}

/** Overlay live editor changes onto native BODY without rewriting unchanged JSON strings. */
export function currentFileVersionNative(
  kind: FileVersionKind,
  native: NativeRecord,
  document: NativeRecord,
  nativeId: string,
): NativeRecord {
  const baseline = documentFields(kind, fileVersionToDocument(kind, native));
  const working = documentFields(
    kind,
    kind === 'flow'
      ? bindWorkflowFlowSaveIntent(document, {
          id: nativeId,
          ...(typeof native.moduleId === 'string' ? { moduleId: native.moduleId } : {}),
        })
      : document,
  );
  const result = structuredClone(native);
  for (const key of new Set([...Object.keys(baseline), ...Object.keys(working)])) {
    if (sameValue(baseline[key], working[key])) continue;
    if (working[key] === undefined) delete result[key];
    else result[key] = working[key];
  }
  if (kind === 'flow' && !sameValue(baseline.flowJsonDesc, working.flowJsonDesc)) {
    const definition = record(working.flowJsonDesc);
    for (const [list, key] of [
      ['nodeList', 'nodeId'],
      ['transList', 'transId'],
    ] as const) {
      const previous = new Map(
        (Array.isArray(native[list]) ? native[list] : []).map((row) => {
          const value = record(row);
          return [value[key], value];
        }),
      );
      result[list] = (definition[list] as NativeRecord[]).map((row) => ({
        ...previous.get(row[key]),
        ...row,
        flowCode: native.flowCode,
        flowVersion: native.flowVersion ?? 0,
      }));
    }
    const start = (definition.nodeList as NativeRecord[]).find((node) => node.nodeType === 'A');
    if (start) result.firstNodeId = start.nodeId;
  }
  if (result.sourceId == null) result.sourceId = nativeId;
  return result;
}

const PROTECTED_METADATA = [
  'applicationId',
  'topUnit',
  'sourceId',
  'moduleId',
  'pageId',
  'optApiId',
  'flowCode',
  'flowVersion',
  'creator',
  'createTime',
  'createdBy',
  'createdAt',
  'lastUpdator',
  'lastUpdateTime',
  'lastRunTime',
  'nextRunTime',
  'updateTime',
  'updatedAt',
  'publishTime',
  'flowPublishTime',
  'publishedTime',
  'publishUser',
  'flowState',
  'optStatus',
  'state',
  'status',
  'deleted',
  'isDeleted',
  'version',
  'publishVersion',
] as const;

function keepCurrentIdentity(
  incoming: NativeRecord,
  current: NativeRecord,
  native: NativeRecord,
  kind: FileVersionKind,
): NativeRecord {
  const result = structuredClone(incoming);
  for (const key of ['id', 'name', ...PROTECTED_METADATA]) {
    if (Object.prototype.hasOwnProperty.call(current, key)) result[key] = current[key];
    else delete result[key];
  }
  const container = kind === 'api' ? 'meta' : kind === 'flow' ? 'attrs' : undefined;
  if (container) {
    const target =
      current[container] && typeof current[container] === 'object'
        ? record(current[container])
        : {};
    const metadata =
      result[container] && typeof result[container] === 'object' ? record(result[container]) : {};
    result[container] = { ...metadata };
    for (const key of PROTECTED_METADATA) {
      if (Object.prototype.hasOwnProperty.call(target, key))
        (result[container] as NativeRecord)[key] = target[key];
      else if (key === 'moduleId' && typeof native.moduleId === 'string')
        (result[container] as NativeRecord)[key] = native.moduleId;
      else delete (result[container] as NativeRecord)[key];
    }
    if (kind === 'flow')
      (result[container] as NativeRecord).flowName = target.flowName ?? current.name;
  }
  if (kind === 'page' && current.surface !== undefined) result.surface = current.surface;
  if (kind === 'flow') {
    for (const key of ['roles', 'variables', 'organizes', 'stages']) {
      if (key in current) result[key] = structuredClone(current[key]);
      else delete result[key];
    }
  }
  return result;
}

/** Fastjson PrettyFormat whitespace; quoted scripts/templates are never rewritten. */
function prettyNativeJson(value: NativeRecord): string {
  const formatted = JSON.stringify(value, null, '\t');
  let quoted = false;
  let escaped = false;
  let result = '';
  for (let index = 0; index < formatted.length; index += 1) {
    const char = formatted[index]!;
    result += char;
    if (quoted) {
      if (escaped) escaped = false;
      else if (char === '\\') escaped = true;
      else if (char === '"') quoted = false;
    } else if (char === '"') quoted = true;
    else if (char === ':' && formatted[index + 1] === ' ') index += 1;
  }
  return result;
}

/** Single-flow files carry the definition; module context is maintained separately. */
export function projectFileVersionDefinition(kind: FileVersionKind, value: unknown): NativeRecord {
  const result = structuredClone(record(value));
  if (kind !== 'flow') return result;
  for (const key of ['variables', 'stages', 'roles', 'organizes']) delete result[key];
  if ('flowJsonDesc' in result) {
    const definition = structuredClone(parseRecord(result.flowJsonDesc));
    for (const key of ['variables', 'stages', 'roles', 'organizes']) delete definition[key];
    result.flowJsonDesc =
      typeof result.flowJsonDesc === 'string' ? prettyNativeJson(definition) : definition;
  }
  return result;
}

export function createFileVersionCommandBindings(
  host: FileVersionCommandHost,
): Record<string, (payload?: unknown) => Promise<unknown>> {
  const active = (fileId: unknown): ActiveFileVersionDocument => {
    const doc = host.getActiveDocument();
    if (typeof fileId !== 'string' || !fileId || doc?.fileId !== fileId)
      throw new Error('当前文件已切换，请重新选择版本');
    kindForFileType(doc.fileType);
    return doc;
  };
  const activeFile = (fileId: unknown) => {
    const file = host.getActiveFile();
    if (typeof fileId !== 'string' || !fileId || file?.fileId !== fileId)
      throw new Error('当前文件已切换，请重新选择版本');
    kindForFileType(file.fileType);
    return file;
  };
  const load = async (fileId: unknown) => {
    const initial = active(fileId);
    const kind = kindForFileType(initial.fileType);
    const remoteId = await host.resolveNativeId(initial.fileId);
    const sourceId = remoteId ?? initial.fileId;
    const key = kind === 'page' ? 'pageId' : kind === 'api' ? 'optApiId' : 'flowCode';
    let native: NativeRecord | undefined;
    if (remoteId) {
      const response = record(
        await host.client.request(
          `/app/git/${encodeURIComponent(host.applicationId)}/object-current`,
          {
            query: { kind, sourceId },
          },
        ),
      );
      if (response.kind !== kind || response.sourceId !== sourceId)
        throw new Error('文件原生身份不一致');
      native = record(response.body);
      if (native.applicationId !== host.applicationId)
        throw new Error('文件原生身份不属于当前项目');
      if (native[key] !== sourceId) throw new Error('文件原生身份不一致');
    }
    const current = active(fileId);
    if (current.activation !== initial.activation || current.fileType !== initial.fileType)
      throw new Error('当前文件已切换，请重新选择版本');
    const document = record(current.document);
    const moduleId =
      kind === 'api'
        ? record(document.meta ?? {}).moduleId
        : kind === 'flow'
          ? record(document.attrs ?? {}).moduleId
          : document.moduleId;
    native ??= {
      [key]: sourceId,
      applicationId: host.applicationId,
      ...(host.topUnit ? { topUnit: host.topUnit } : {}),
      ...(typeof moduleId === 'string' ? { moduleId } : {}),
      ...(kind === 'flow' ? { flowVersion: 0 } : {}),
      ...documentFields(kind, document),
    };
    const content = prettyNativeJson(
      projectFileVersionDefinition(
        kind,
        currentFileVersionNative(kind, native, document, sourceId),
      ),
    );
    return { current, kind, sourceId, native, document, content };
  };
  return {
    [IDS.current]: async (payload) => {
      const loaded = await load(record(payload).fileId);
      return {
        fileId: loaded.current.fileId,
        fileType: loaded.current.fileType,
        fileName: loaded.current.fileName,
        kind: loaded.kind,
        sourceId: loaded.sourceId,
        content: loaded.content,
        document: loaded.document,
      };
    },
    [IDS.history]: async (payload) => {
      const input = record(payload);
      const initial = activeFile(input.fileId);
      const kind = kindForFileType(initial.fileType);
      const sourceId = await host.resolveNativeId(initial.fileId);
      const beforeRequest = activeFile(input.fileId);
      if (beforeRequest.activation !== initial.activation)
        throw new Error('当前文件已切换，请重新选择版本');
      if (!sourceId)
        return {
          fileId: initial.fileId,
          kind,
          sourceId: initial.fileId,
          branch: null,
          head: null,
          commits: [],
        };
      const result = record(
        await host.client.request(
          `/app/git/${encodeURIComponent(host.applicationId)}/object-history`,
          {
            query: { kind, sourceId, limit: 30 },
          },
        ),
      );
      const current = activeFile(input.fileId);
      if (current.activation !== initial.activation)
        throw new Error('当前文件已切换，请重新选择版本');
      if (result.kind !== kind || result.sourceId !== sourceId || !Array.isArray(result.commits))
        throw new Error('文件历史身份不一致');
      return { ...result, fileId: current.fileId };
    },
    [IDS.preview]: async (payload) => {
      const input = record(payload);
      const initial = activeFile(input.fileId);
      const kind = kindForFileType(initial.fileType);
      const projected = projectFileVersionDefinition(kind, parseRecord(input.content));
      return {
        document: fileVersionToDocument(kind, projected),
        content: kind === 'flow' ? prettyNativeJson(projected) : String(input.content),
      };
    },
    [IDS.replace]: async (payload) => {
      const input = record(payload);
      if (
        input.confirmed !== true ||
        typeof input.expectedContent !== 'string' ||
        typeof input.content !== 'string'
      ) {
        throw new Error('替换当前正文需要明确确认及原正文');
      }
      const loaded = await load(input.fileId);
      if (loaded.current.readOnlyReason) throw new Error(loaded.current.readOnlyReason);
      if (loaded.content !== input.expectedContent)
        throw new Error('当前正文已变化，请重新查看并确认');
      const replacement = keepCurrentIdentity(
        fileVersionToDocument(
          loaded.kind,
          projectFileVersionDefinition(loaded.kind, parseRecord(input.content)),
        ),
        loaded.document,
        loaded.native,
        loaded.kind,
      );
      await host.replaceDocument(
        loaded.current.fileId,
        JSON.stringify(loaded.document),
        replacement,
      );
      return { applied: true, fileId: loaded.current.fileId };
    },
  };
}
