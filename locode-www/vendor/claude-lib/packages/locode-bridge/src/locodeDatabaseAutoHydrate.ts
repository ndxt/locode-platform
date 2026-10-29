import type { LocodeAgentActiveFile } from './plugin.js';
import { isLocodeDatabaseSnapshotReference } from './locodeWorkspaceAdapter.js';

const LIST_DATABASE_RESOURCES_COMMAND = 'locode.database.listResources';
const LIST_TABLE_DESIGN_DOCUMENTS_COMMAND = 'locode.database.listTableDesignDocuments';

export interface LocodeDatabaseTargetSelection {
  resourceId?: string | undefined;
  docId?: string | undefined;
  resourceSource?: LocodeDatabaseTargetSource;
  documentSource?: LocodeDatabaseTargetSource;
  resourceConflict?: string;
  documentConflict?: string;
}

/** Plan provenance may exist in saved choices; it never schedules or authorizes work. */
export type LocodeDatabaseTargetSource =
  | { kind: 'session' }
  | { kind: 'plan'; planDocId: string; planDigest: string };

export interface LocodeDatabaseTargetState {
  status: 'selected' | 'selection-required' | 'create-required' | 'unavailable' | 'invalid';
  id?: string;
  source?: LocodeDatabaseTargetSource | { kind: 'single-candidate' };
  reason?: string;
}

export interface LocodeDatabaseTargetResolution {
  resource: LocodeDatabaseTargetState;
  document: LocodeDatabaseTargetState;
  resources: Array<{ serviceId: string; serviceName?: string; asDefault?: string }>;
  documents: LocodeDatabaseDocumentCandidate[];
}

export interface LocodeDatabaseAutoHydrateBridge {
  executeCommand(
    commandId: string,
    payload?: unknown,
    signal?: AbortSignal,
  ): Promise<unknown> | unknown;
  /** Persisted developer choice; active files and default flags are not choices. */
  getSelectedDatabaseTarget?:
    | (() =>
        | LocodeDatabaseTargetSelection
        | undefined
        | Promise<LocodeDatabaseTargetSelection | undefined>)
    | undefined;
}

export interface LocodeDatabaseResourceCandidate {
  resource: Record<string, unknown>;
  serviceId: string;
  serviceName?: string | undefined;
  draftFileId?: string | undefined;
  asDefault?: string | undefined;
}

export interface LocodeDatabaseDocumentCandidate {
  docId: string;
  docName?: string | undefined;
  moduleId?: string | undefined;
  draftFileId?: string | undefined;
  resourceId?: string | undefined;
  resourceIds?: string[] | undefined;
}

export interface LocodeDatabaseSelectionRequired extends LocodeDatabaseTargetResolution {
  selectionRequired: 'resource' | 'document';
  resourceId?: string | undefined;
  docId?: string | undefined;
  resources: Array<{ serviceId: string; serviceName?: string; asDefault?: string }>;
  documents: LocodeDatabaseDocumentCandidate[];
}

export interface LocodeAutoHydratedDatabaseContext extends LocodeAgentActiveFile {
  fileId: string;
  resourceId: string;
  docId: string;
  selectionSource: 'developer-selection' | 'single-candidate';
  targets: LocodeDatabaseTargetResolution;
}

export type LocodeDatabaseAutoHydrateResult =
  | LocodeAutoHydratedDatabaseContext
  | LocodeDatabaseSelectionRequired;

export async function discoverLocodeDatabaseTargets(
  bridge: LocodeDatabaseAutoHydrateBridge,
  signal?: AbortSignal,
): Promise<LocodeDatabaseTargetResolution> {
  signal?.throwIfAborted();
  const resources = normalizeDatabaseResources(
    await bridge.executeCommand(LIST_DATABASE_RESOURCES_COMMAND, undefined, signal),
  );
  signal?.throwIfAborted();
  const documents = normalizeDatabaseDocuments(
    await bridge.executeCommand(LIST_TABLE_DESIGN_DOCUMENTS_COMMAND, undefined, signal),
  );
  signal?.throwIfAborted();
  const priorSelection = await bridge.getSelectedDatabaseTarget?.();
  signal?.throwIfAborted();
  return {
    resource: resolveTarget(
      resources.map((item) => item.serviceId),
      priorSelection?.resourceId,
      priorSelection?.resourceSource,
      priorSelection?.resourceConflict,
      'unavailable',
    ),
    document: resolveTarget(
      documents.map((item) => item.docId),
      priorSelection?.docId,
      priorSelection?.documentSource,
      priorSelection?.documentConflict,
      'create-required',
    ),
    resources: resources.map(({ serviceId, serviceName, asDefault }) => ({
      serviceId,
      ...(serviceName ? { serviceName } : {}),
      ...(asDefault ? { asDefault } : {}),
    })),
    documents,
  };
}

function resolveTarget(
  ids: string[],
  requested: string | undefined,
  source: LocodeDatabaseTargetSource | undefined,
  conflict: string | undefined,
  empty: 'unavailable' | 'create-required',
): LocodeDatabaseTargetState {
  if (conflict || (requested && !ids.includes(requested)))
    return {
      status: 'invalid',
      ...(requested ? { id: requested } : {}),
      ...(source ? { source } : {}),
      reason:
        conflict ?? 'The explicitly selected target is no longer in this application catalog.',
    };
  if (requested) return { status: 'selected', id: requested, ...(source ? { source } : {}) };
  if (ids.length === 1)
    return { status: 'selected', id: ids[0]!, source: { kind: 'single-candidate' } };
  return { status: ids.length ? 'selection-required' : empty };
}

export async function autoHydrateLocodeDatabaseContext(
  bridge: LocodeDatabaseAutoHydrateBridge,
): Promise<LocodeDatabaseAutoHydrateResult> {
  const targets = await discoverLocodeDatabaseTargets(bridge);
  const resourceId = targets.resource.status === 'selected' ? targets.resource.id : undefined;
  const docId = targets.document.status === 'selected' ? targets.document.id : undefined;
  if (!resourceId || !docId)
    return {
      ...targets,
      selectionRequired: resourceId ? 'document' : 'resource',
      ...(resourceId ? { resourceId } : {}),
      ...(docId ? { docId } : {}),
    };
  const document = targets.documents.find((item) => item.docId === docId)!;

  // A catalog identity is enough for context. Opening ER can refresh local snapshots;
  // discovery must not open, migrate, synchronize or otherwise write a design document.
  const context: LocodeAutoHydratedDatabaseContext = {
    fileId: document.draftFileId ?? docId,
    ...(document.docName ? { fileName: document.docName } : {}),
    docType: 'tableDesign',
    resourceId,
    docId,
    selectionSource:
      targets.resource.source?.kind === 'single-candidate' &&
      targets.document.source?.kind === 'single-candidate'
        ? 'single-candidate'
        : 'developer-selection',
    targets,
  };
  return context;
}

export function selectLocodeDatabaseAutoHydrateResource(
  resources: readonly LocodeDatabaseResourceCandidate[],
): LocodeDatabaseResourceCandidate | undefined {
  return resources.length === 1 ? resources[0] : undefined;
}

export function isLocodeSelectedDatabaseContext(
  value: LocodeDatabaseAutoHydrateResult | undefined,
): value is LocodeAutoHydratedDatabaseContext {
  return Boolean(
    value &&
    !('selectionRequired' in value) &&
    value.fileId &&
    value.resourceId &&
    value.docId &&
    ['developer-selection', 'single-candidate'].includes(value.selectionSource),
  );
}

export function resolveLocodeDatabaseMcpActiveFile(
  _activeFile: LocodeAgentActiveFile | undefined,
  databaseContext: LocodeDatabaseAutoHydrateResult | undefined,
): LocodeAgentActiveFile | undefined {
  if (!isLocodeSelectedDatabaseContext(databaseContext)) return undefined;
  // Viewing a different ER tab does not change the confirmed execution target.
  return databaseContext;
}

export function isLocodeDatabaseActiveFile(activeFile: LocodeAgentActiveFile | undefined): boolean {
  return activeFile?.docType === 'tableDesign' || isHiddenDatabaseContext(activeFile);
}

function isHiddenDatabaseContext(activeFile: LocodeAgentActiveFile | undefined): boolean {
  return (
    isLocodeDatabaseSnapshotReference(activeFile?.fileId) ||
    isLocodeDatabaseSnapshotReference(activeFile?.fileName) ||
    isLocodeDatabaseSnapshotReference(activeFile?.filePath)
  );
}

export function normalizeDatabaseResources(value: unknown): LocodeDatabaseResourceCandidate[] {
  const record = asRecord(value);
  const rawResources = Array.isArray(value)
    ? value
    : Array.isArray(record?.resources)
      ? record.resources
      : undefined;
  if (!rawResources) throw new Error('The database resource candidate list is unavailable.');
  const seen = new Set<string>();
  return rawResources.map((item) => {
    const resource = asRecord(item);
    const serviceId = normalizeString(resource?.serviceId);
    if (!resource || !serviceId || seen.has(serviceId))
      throw new Error('The database resource candidate list is incomplete or ambiguous.');
    seen.add(serviceId);
    const serviceName = normalizeString(resource.serviceName);
    const draftFileId = normalizeString(resource.draftFileId);
    const asDefault = normalizeString(resource.asDefault);
    return { resource, serviceId, serviceName, draftFileId, asDefault };
  });
}

function normalizeDatabaseDocuments(value: unknown): LocodeDatabaseDocumentCandidate[] {
  const record = asRecord(value);
  if (!Array.isArray(record?.documents)) {
    throw new Error('The database design document candidate list is unavailable.');
  }
  const documents = record.documents;
  const seen = new Set<string>();
  return documents.flatMap((item) => {
    const document = asRecord(item);
    const docId = normalizeString(document?.docId);
    if (!document || !docId || seen.has(docId)) {
      throw new Error('The database design document candidate list is incomplete.');
    }
    seen.add(docId);
    const resourceIds = Array.isArray(document.resources)
      ? document.resources.flatMap((ref) => {
          const resourceId = normalizeString(asRecord(ref)?.resourceId);
          return resourceId ? [resourceId] : [];
        })
      : [];
    return [
      {
        docId,
        docName: normalizeString(document.docName),
        moduleId: normalizeString(document.moduleId),
        draftFileId: normalizeString(document.draftFileId),
        resourceId: normalizeString(document.resourceId),
        ...(resourceIds.length ? { resourceIds: [...new Set(resourceIds)] } : {}),
      },
    ];
  });
}

function normalizeString(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined;
  return value.trim() || undefined;
}

function asRecord(value: unknown): Record<string, unknown> | undefined {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : undefined;
}
