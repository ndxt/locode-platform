import { isMarkdownDocType } from '@shenbi/schema';
import { backendDraftToGatewayDocument } from './gatewayDraft.js';
import { backendFormatToFlowDocument } from './flowDraft.js';
import { mergeLocodePageDraftToSchema } from './pageDraft.js';
import type { LocodeArtifactInput, LocodeArtifactRef } from './types.js';
import type { FileVersionKind } from './projectVersionService.js';
import { isRecord } from './utils.js';

type RecordValue = Record<string, unknown>;
type CurrentFile = { ref: LocodeArtifactRef; content?: RecordValue; source?: string };
const protectedMetadata = [
  'id',
  'name',
  'applicationId',
  'topUnit',
  'sourceId',
  'moduleId',
  'pageId',
  'optApiId',
  'flowCode',
  'docId',
  'docType',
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

function object(value: unknown): RecordValue {
  if (!isRecord(value)) throw new Error('File version must contain a JSON object.');
  return value;
}
function jsonColumn(value: unknown): RecordValue {
  return object(typeof value === 'string' ? JSON.parse(value) : value);
}
function preserve(target: RecordValue, current: RecordValue, keys: readonly string[]) {
  for (const key of keys) {
    if (Object.hasOwn(current, key)) target[key] = structuredClone(current[key]);
    else delete target[key];
  }
}

/** Restore content only. Native ownership, file location and semantic member IDs stay distinct. */
export function fileVersionRestorationArtifact(
  kind: FileVersionKind,
  body: RecordValue,
  current: CurrentFile,
): LocodeArtifactInput {
  const { ref } = current;
  const identity = {
    fileId: ref.fileId,
    docType: ref.docType,
    name: ref.name,
    ...(ref.moduleId ? { moduleId: ref.moduleId } : {}),
  };
  if (kind === 'document' && isMarkdownDocType(ref.docType)) {
    if (body.docType !== ref.docType || typeof body.docContent !== 'string')
      throw new Error('Historical Markdown type/content does not match the target.');
    return { ...identity, source: body.docContent };
  }
  let content: RecordValue;
  if (kind === 'page') {
    if (!['page', 'mobile'].includes(ref.docType))
      throw new Error('File version restoration supports PageSchema and mobile pages.');
    const definition = jsonColumn(body.pageDefinition);
    if (!('body' in definition) && !(isRecord(definition.page) && 'body' in definition.page))
      throw new Error('Historical page has no body.');
    content = mergeLocodePageDraftToSchema(body) as unknown as RecordValue;
  } else if (kind === 'api') {
    const flow = jsonColumn(body.dataOptDescJson);
    if (!Array.isArray(flow.nodes) || !Array.isArray(flow.edges))
      throw new Error('Historical API has no nodes or edges.');
    content = backendDraftToGatewayDocument(
      {
        ...body,
        dataOptDescJson: flow,
        ...(body.schemaProps == null ? {} : { schemaProps: jsonColumn(body.schemaProps) }),
        ...(body.extProps == null ? {} : { extProps: jsonColumn(body.extProps) }),
      },
      { id: ref.fileId, name: ref.name },
    ) as unknown as RecordValue;
  } else if (kind === 'flow') {
    const flow = { ...body, ...jsonColumn(body.flowJsonDesc) };
    if (!Array.isArray(flow.nodeList) || !Array.isArray(flow.transList))
      throw new Error('Historical flow has no nodeList or transList.');
    content = backendFormatToFlowDocument(flow, ref.fileId, ref.name) as unknown as RecordValue;
  } else {
    if (body.docType !== ref.docType) throw new Error('Historical document type differs.');
    // Archives store JSON as a value, not an encoded JSON string.
    content = structuredClone(object(body.docContent));
  }
  const target = object(current.content);
  // PageSchema.state belongs to the restored design, together with its bindings.
  preserve(
    content,
    target,
    kind === 'page' ? protectedMetadata.filter((key) => key !== 'state') : protectedMetadata,
  );
  const container = kind === 'api' ? 'meta' : kind === 'flow' ? 'attrs' : undefined;
  if (container) {
    const metadata = isRecord(content[container]) ? { ...content[container] } : {};
    const currentMetadata = isRecord(target[container]) ? target[container] : {};
    preserve(
      metadata,
      currentMetadata,
      protectedMetadata.filter((key) => key !== 'id' && key !== 'name'),
    );
    if (ref.moduleId) metadata.moduleId = ref.moduleId;
    else delete metadata.moduleId;
    if (kind === 'flow') metadata.flowName = currentMetadata.flowName ?? ref.name;
    content[container] = metadata;
  }
  if (kind === 'page') preserve(content, target, ['surface']);
  if (kind === 'flow') preserve(content, target, ['roles', 'variables', 'organizes', 'stages']);
  if (ref.docType === 'ontology') {
    preserve(content, target, [
      'scope',
      'ontologyId',
      'x-ontology-group',
      'version',
      'displayName',
    ]);
    delete content['x-design-review'];
  }
  if (ref.docType === 'tableDesign') {
    // Here both values are native V2 envelopes; graph identity belongs to the target.
    preserve(object(content.graph), object(target.graph), ['id', 'name']);
  }
  return { ...identity, content };
}
