import { DOC_TYPE_EXTENSIONS, isDocType } from '@shenbi/schema';
import { LocodeBackendError, type LocodeBackendClient } from './client.js';
import { LocodeDatabaseService } from './databaseService.js';
import { artifactDiffDigest } from './artifactDiff.js';
import { backendDraftToGatewayDocument } from './gatewayDraft.js';
import { extractList, isRecord, parseOptionalJsonObject } from './utils.js';
import {
  locodeApiWriterRelativePath,
  parseLocodeApiWriterWorkOrder,
  type LocodeApiWriterWorkOrder,
} from './apiWriterWorkOrder.js';

export interface LocodeApiWriterContext {
  applicationId: string;
  generation: string;
  topUnit: string;
  module: Record<string, unknown>;
  target: LocodeApiWriterWorkOrder['target'];
  artifacts: Array<{ fileId: string; docType: string; values: Record<string, unknown> }>;
  databases: Array<{
    resourceId: string;
    metadataTableId: string;
    metadataFingerprint: string;
    columns: Record<string, unknown>[];
    relations: Record<string, unknown>[];
  }>;
}

/** Fresh authenticated reads only. No cached application context, arbitrary routes or business data. */
export async function readLocodeApiWriterContext(
  client: LocodeBackendClient,
  applicationId: string,
  input: unknown,
): Promise<LocodeApiWriterContext> {
  const order = parseLocodeApiWriterWorkOrder(input);
  if (order.applicationId !== applicationId)
    throw new Error('API work-order application scope mismatch.');
  const encoded = encodeURIComponent(applicationId);
  const readScope = async () => {
    const [application, modules, snapshot] = await Promise.all([
      client.request<unknown>(`/app/info/${encoded}`),
      client.request<unknown>(`/app/module/list/${encoded}`),
      client.request<unknown>(`/app/workspace/${encoded}/snapshot`),
    ]);
    if (
      !isRecord(application) ||
      application.applicationId !== applicationId ||
      application.generation !== order.generation ||
      typeof application.topUnit !== 'string' ||
      !application.topUnit
    )
      throw new Error('API work-order native application, tenant or project generation changed.');
    const rows = extractList(modules);
    if (!Array.isArray(modules) && !rows.length)
      throw new Error('A complete native module inventory is required.');
    if (
      rows.some((row) => !isRecord(row) || row.applicationId !== applicationId) ||
      new Set(rows.map((row) => (row as Record<string, unknown>).moduleId)).size !== rows.length
    )
      throw new Error('Native module inventory has mismatched or ambiguous identity.');
    const module = rows.find((row) => isRecord(row) && row.moduleId === order.moduleId);
    if (!isRecord(module) || !['O', 'C'].includes(String(module.moduleType)))
      throw new Error('Create the actual business permission module before delegating the API.');
    if (!isRecord(snapshot) || snapshot.mode !== 'v2' || snapshot.generation !== order.generation)
      throw new Error('A current native Workspace V2 generation is required.');
    const manifest = parseOptionalJsonObject(snapshot.fileTree);
    if (
      !manifest ||
      manifest.applicationId !== applicationId ||
      !Array.isArray(manifest.nodes) ||
      !manifest.nodes.every(isRecord)
    )
      throw new Error('Native workspace identity is invalid.');
    const nodes = manifest.nodes as Record<string, unknown>[];
    if (new Set(nodes.map((node) => node.id)).size !== nodes.length)
      throw new Error('Native workspace node identity is ambiguous.');
    verifyTarget(order, nodes);
    const targetDraft = await client
      .request<unknown>(`/dde/info/draft/${encodeURIComponent(order.target.fileId)}`)
      .catch((error: unknown) => {
        if (
          error instanceof LocodeBackendError &&
          (error.httpStatus === 404 ||
            (error.httpStatus === 200 &&
              error.failureKind === 'business' &&
              error.businessCode === 404))
        )
          return null;
        throw error;
      });
    if (order.target.mode === 'create') {
      if (targetDraft !== null)
        throw new Error('The native create API draft already exists or absence is unproven.');
    } else if (
      !isRecord(targetDraft) ||
      targetDraft.optApiId !== order.target.fileId ||
      targetDraft.applicationId !== applicationId ||
      targetDraft.moduleId !== order.moduleId
    ) {
      throw new Error('The native API edit target identity or module differs from its binding.');
    }
    for (const dependency of order.artifactDependencies) requireNode(nodes, dependency);
    return { application, module, nodes };
  };
  const before = await readScope();
  const artifacts: LocodeApiWriterContext['artifacts'] = [];
  if (order.artifactDependencies.length) {
    const response = await client.request<unknown>(`/app/workspace/${encoded}/contents:batch`, {
      method: 'POST',
      body: order.artifactDependencies.map((item) => ({
        remoteId: item.fileId,
        docType: item.docType,
        contentRevision: item.contentRevision,
      })),
    });
    if (
      !isRecord(response) ||
      response.applicationId !== applicationId ||
      !Array.isArray(response.items) ||
      response.items.length !== order.artifactDependencies.length
    )
      throw new Error(
        'Native dependency read did not return the exact requested application artifacts.',
      );
    for (const dependency of order.artifactDependencies) {
      const matches = response.items.filter(
        (item) => isRecord(item) && item.remoteId === dependency.fileId,
      );
      const item = matches[0];
      if (
        matches.length !== 1 ||
        !isRecord(item) ||
        item.status !== 'ok' ||
        item.docType !== dependency.docType ||
        item.nodeRevision !== dependency.nodeRevision ||
        item.contentRevision !== dependency.contentRevision ||
        !isRecord(item.draft)
      )
        throw new Error('API dependency identity or version changed during read.');
      const draft = item.draft;
      if (
        draft.applicationId !== applicationId ||
        (dependency.docType === 'api' ? draft.optApiId : draft.docId) !== dependency.fileId
      )
        throw new Error('API dependency draft identity differs from its native binding.');
      const content =
        dependency.docType === 'api'
          ? backendDraftToGatewayDocument(draft, {
              id: dependency.fileId,
              name: String(draft.optName ?? dependency.fileId),
            })
          : parseOptionalJsonObject(draft.docContent);
      if (!content) throw new Error('API dependency has no readable structured contract.');
      artifacts.push({
        fileId: dependency.fileId,
        docType: dependency.docType,
        values: Object.fromEntries(
          dependency.pointers.map((pointer) => [pointer, readPointer(content, pointer)]),
        ),
      });
    }
  }
  // A new reader uses the existing DB resolver without carrying prior per-service caches.
  const databaseService = new LocodeDatabaseService({
    applicationId,
    client,
    getApplicationInfo: async () => ({
      applicationId,
      topUnit: String(before.application.topUnit),
      raw: before.application,
    }),
    expectedGeneration: () => order.generation,
  });
  const databases: LocodeApiWriterContext['databases'] = [];
  for (const dependency of order.databaseDependencies) {
    const read = await databaseService.readContext({
      resourceId: dependency.resourceId,
      tableId: dependency.metadataTableId,
    });
    const table = read.tableContext;
    if (
      read.resource.serviceId !== dependency.resourceId ||
      !table?.hasMetadata ||
      table.metadataTableId !== dependency.metadataTableId ||
      table.columnsSource !== 'metadata' ||
      table.rawTable.tableId !== dependency.metadataTableId ||
      table.rawTable.serviceId !== dependency.resourceId ||
      !table.columns.length ||
      table.columns.some(
        (column) =>
          column.tableId !== dependency.metadataTableId ||
          typeof column.propertyName !== 'string' ||
          !column.propertyName,
      )
    )
      throw new Error('API database dependency needs actual metadata identity and property names.');
    if (read.issues.length)
      throw new Error(
        'API selected database relationship context is incomplete; resolve the reported metadata read issues.',
      );
    const relations = (read.context.relations ?? [])
      .filter(
        (relation) =>
          relation.parentTableId === dependency.metadataTableId ||
          relation.childTableId === dependency.metadataTableId,
      )
      .map((relation) => ({ ...relation }));
    const fingerprint = await apiWriterMetadataFingerprint({
      resourceId: dependency.resourceId,
      metadataTableId: dependency.metadataTableId,
      rawTable: table.rawTable,
      columns: table.columns,
      relations,
    });
    if (dependency.metadataFingerprint && fingerprint !== dependency.metadataFingerprint)
      throw new Error(
        'API database metadata changed; refresh its fingerprint and reviewed work order.',
      );
    const columns = dependency.properties.map((property) => {
      const matches = table.columns.filter((column) => column.propertyName === property);
      if (matches.length !== 1)
        throw new Error('A selected API metadata property is missing or ambiguous.');
      return matches[0]!;
    });
    databases.push({
      resourceId: dependency.resourceId,
      metadataTableId: dependency.metadataTableId,
      metadataFingerprint: fingerprint,
      columns,
      relations,
    });
  }
  const after = await readScope();
  if (
    (await artifactDiffDigest(before.module)) !== (await artifactDiffDigest(after.module)) ||
    before.application.topUnit !== after.application.topUnit
  )
    throw new Error('API module or tenant changed during context read.');
  const context = {
    applicationId,
    generation: order.generation,
    topUnit: String(after.application.topUnit),
    module: after.module,
    target: order.target,
    artifacts,
    databases,
  };
  if (JSON.stringify(context).length > 18_000)
    throw new Error(
      'Selected API context exceeds 18000 characters; narrow selected pointers/properties without truncating rules.',
    );
  return structuredClone(context);
}

/** A content comparison fingerprint, never a publication version or permission grant. */
export function apiWriterMetadataFingerprint(input: {
  resourceId: string;
  metadataTableId: string;
  rawTable: Record<string, unknown>;
  columns: Record<string, unknown>[];
  relations?: Record<string, unknown>[];
}): Promise<string> {
  return artifactDiffDigest({
    ...input,
    columns: [...input.columns].sort((left, right) =>
      String(left.propertyName).localeCompare(String(right.propertyName)),
    ),
    relations: [...(input.relations ?? [])].sort((left, right) =>
      String(left.relationId).localeCompare(String(right.relationId)),
    ),
  });
}

function requireNode(
  nodes: Record<string, unknown>[],
  expected: {
    fileId: string;
    docType: string;
    nodeRevision: string;
    contentRevision: string;
  },
) {
  const matches = nodes.filter((node) => node.type === 'file' && node.remoteId === expected.fileId);
  const node = matches[0];
  if (
    matches.length !== 1 ||
    !node ||
    node.docType !== expected.docType ||
    node.nodeRevision !== expected.nodeRevision ||
    node.contentRevision !== expected.contentRevision
  )
    throw new Error('API native target/dependency identity or version changed.');
  return node;
}

function verifyTarget(order: LocodeApiWriterWorkOrder, nodes: Record<string, unknown>[]) {
  const path = locodeApiWriterRelativePath(order.target.path);
  const aliases = nodes.filter(
    (node) =>
      node.id === order.target.fileId ||
      node.remoteId === order.target.fileId ||
      nativePath(node, nodes) === path,
  );
  if (!order.target.base.exists) {
    if (aliases.length)
      throw new Error('The reviewed create target now exists or aliases a sibling node.');
    const parentPath = path.slice(0, path.lastIndexOf('/')) || '/';
    if (
      parentPath !== '/' &&
      !nodes.some((node) => node.type === 'directory' && nativePath(node, nodes) === parentPath)
    )
      throw new Error('Create the actual target directory before delegating the API.');
    return;
  }
  const node = requireNode(nodes, {
    fileId: order.target.fileId,
    docType: 'api',
    ...order.target.base,
  });
  if (
    aliases.length !== 1 ||
    aliases[0] !== node ||
    node.name !== order.target.name ||
    nativePath(node, nodes) !== path
  )
    throw new Error('API target path/name or sibling identity differs from the reviewed binding.');
}

function nativePath(node: Record<string, unknown>, nodes: Record<string, unknown>[]) {
  const parts = [
    String(node.name) +
      (node.type === 'file' && isDocType(node.docType) ? DOC_TYPE_EXTENSIONS[node.docType] : ''),
  ];
  const visited = new Set<unknown>([node.id]);
  let parentId = node.parentId;
  while (parentId !== null && parentId !== undefined && parentId !== '') {
    if (visited.has(parentId)) throw new Error('Native workspace directory cycle.');
    visited.add(parentId);
    const parent = nodes.find((item) => item.id === parentId && item.type === 'directory');
    if (!parent) throw new Error('Native workspace directory parent is unavailable.');
    parts.unshift(String(parent.name));
    parentId = parent.parentId;
  }
  return `/${parts.join('/')}`;
}

function readPointer(value: unknown, pointer: string): unknown {
  let selected = value;
  if (pointer)
    for (const part of pointer.slice(1).split('/')) {
      const key = part.replaceAll('~1', '/').replaceAll('~0', '~');
      if (!selected || typeof selected !== 'object' || !Object.hasOwn(selected, key))
        throw new Error(
          'Selected API dependency pointer is unavailable; do not invent its contract.',
        );
      selected = (selected as Record<string, unknown>)[key];
    }
  return structuredClone(selected);
}
