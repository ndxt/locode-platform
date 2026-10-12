import type { LocodeAgentActiveFile } from './plugin.js';
import { isLocodeDatabaseSnapshotReference } from './locodeWorkspaceAdapter.js';

const LIST_DATABASE_RESOURCES_COMMAND = 'locode.database.listResources';
const LIST_TABLE_DESIGN_DOCUMENTS_COMMAND = 'locode.database.listTableDesignDocuments';
const OPEN_DATABASE_RESOURCE_DRAFT_COMMAND = 'locode.database.openResourceDraft';

export interface LocodeDatabaseTargetSelection {
  resourceId?: string | undefined;
  docId?: string | undefined;
}

export interface LocodeDatabaseAutoHydrateBridge {
  executeCommand(commandId: string, payload?: unknown): Promise<unknown> | unknown;
  getActiveFile?: (() => LocodeAgentActiveFile | undefined) | undefined;
  /** A prior developer choice, never an automatically discovered hidden snapshot. */
  getSelectedDatabaseTarget?: (() => LocodeDatabaseTargetSelection | undefined) | undefined;
  refreshWorkspace?: (() => Promise<void> | void) | undefined;
  refreshWorkspaceFiles?: (() => Promise<void> | void) | undefined;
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
  draftFileId?: string | undefined;
  resourceId?: string | undefined;
  resourceIds?: string[] | undefined;
}

export interface LocodeDatabaseSelectionRequired {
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
  selectionSource: 'active-document' | 'developer-selection' | 'single-candidate';
}

export type LocodeDatabaseAutoHydrateResult =
  | LocodeAutoHydratedDatabaseContext
  | LocodeDatabaseSelectionRequired;

export async function autoHydrateLocodeDatabaseContext(
  bridge: LocodeDatabaseAutoHydrateBridge,
): Promise<LocodeDatabaseAutoHydrateResult | undefined> {
  const resources = normalizeDatabaseResources(
    await bridge.executeCommand(LIST_DATABASE_RESOURCES_COMMAND),
  );
  if (!resources.length) return undefined;

  const documents = normalizeDatabaseDocuments(
    await bridge.executeCommand(LIST_TABLE_DESIGN_DOCUMENTS_COMMAND),
  );
  const activeFile = bridge.getActiveFile?.();
  const activeDocument = isLocodeDatabaseDesignFile(activeFile)
    ? documents.find(
        (document) =>
          document.docId === activeFile?.fileId || document.draftFileId === activeFile?.fileId,
      )
    : undefined;
  const priorSelection = bridge.getSelectedDatabaseTarget?.();
  const requestedDocId = activeDocument?.docId ?? normalizeString(priorSelection?.docId);
  const document = requestedDocId
    ? documents.find((candidate) => candidate.docId === requestedDocId)
    : documents.length === 1
      ? documents[0]
      : undefined;
  const activeResourceIds = activeDocument ? documentResourceIds(activeDocument) : [];
  const priorResourceId =
    !activeDocument || priorSelection?.docId === activeDocument.docId
      ? normalizeString(priorSelection?.resourceId)
      : undefined;
  const requestedResourceId =
    (activeResourceIds.length === 1 ? activeResourceIds[0] : undefined) ?? priorResourceId;
  const resource = requestedResourceId
    ? resources.find((candidate) => candidate.serviceId === requestedResourceId)
    : selectLocodeDatabaseAutoHydrateResource(resources);

  const candidates = {
    resources: resources.map(({ serviceId, serviceName, asDefault }) => ({
      serviceId,
      ...(serviceName ? { serviceName } : {}),
      ...(asDefault ? { asDefault } : {}),
    })),
    documents,
  };
  if (!resource) {
    return {
      selectionRequired: 'resource',
      ...candidates,
      ...(document ? { docId: document.docId } : {}),
    };
  }
  if (!document) {
    return { selectionRequired: 'document', resourceId: resource.serviceId, ...candidates };
  }

  const opened = await bridge.executeCommand(OPEN_DATABASE_RESOURCE_DRAFT_COMMAND, {
    resource: resource.resource,
    docId: document.docId,
    openTab: false,
  });
  const result = asRecord(opened);
  const fileId = normalizeString(result?.fileId);
  const openedDocument = asRecord(result?.document);
  if (!fileId || normalizeString(openedDocument?.docId) !== document.docId) {
    throw new Error('The opened database design document does not match the selected docId.');
  }
  const context: LocodeAutoHydratedDatabaseContext = {
    fileId,
    ...(document.docName ? { fileName: document.docName } : {}),
    ...(normalizeString(result?.filePath) ? { filePath: normalizeString(result?.filePath) } : {}),
    fileType: 'db',
    resourceId: resource.serviceId,
    docId: document.docId,
    selectionSource: activeDocument
      ? 'active-document'
      : priorSelection
        ? 'developer-selection'
        : 'single-candidate',
  };
  await bridge.refreshWorkspace?.();
  await bridge.refreshWorkspaceFiles?.();
  return context;
}

export function selectLocodeDatabaseAutoHydrateResource(
  resources: readonly LocodeDatabaseResourceCandidate[],
  activeFile?: LocodeAgentActiveFile | undefined,
): LocodeDatabaseResourceCandidate | undefined {
  if (isLocodeDatabaseDesignFile(activeFile)) {
    const activeFileId = normalizeString(activeFile?.fileId);
    const matches = resources.filter((resource) => resource.draftFileId === activeFileId);
    if (matches.length === 1) return matches[0];
  }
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
    ['active-document', 'developer-selection', 'single-candidate'].includes(value.selectionSource),
  );
}

export function resolveLocodeDatabaseMcpActiveFile(
  activeFile: LocodeAgentActiveFile | undefined,
  databaseContext: LocodeDatabaseAutoHydrateResult | undefined,
): LocodeAgentActiveFile | undefined {
  if (!isLocodeSelectedDatabaseContext(databaseContext)) return undefined;
  if (
    isLocodeDatabaseDesignFile(activeFile) &&
    activeFile?.fileId !== databaseContext.fileId &&
    activeFile?.fileId !== databaseContext.docId
  )
    return undefined;
  return databaseContext;
}

export function isLocodeDatabaseActiveFile(activeFile: LocodeAgentActiveFile | undefined): boolean {
  return activeFile?.fileType === 'db' || isHiddenDatabaseContext(activeFile);
}

function isLocodeDatabaseDesignFile(activeFile: LocodeAgentActiveFile | undefined): boolean {
  return activeFile?.fileType === 'db' && !isHiddenDatabaseContext(activeFile);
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
      : [];
  return rawResources.flatMap((item) => {
    const resource = asRecord(item);
    const serviceId = normalizeString(resource?.serviceId);
    if (!resource || !serviceId) return [];
    const serviceName = normalizeString(resource.serviceName);
    const draftFileId = normalizeString(resource.draftFileId);
    const asDefault = normalizeString(resource.asDefault);
    return [{ resource, serviceId, serviceName, draftFileId, asDefault }];
  });
}

function normalizeDatabaseDocuments(value: unknown): LocodeDatabaseDocumentCandidate[] {
  const record = asRecord(value);
  if (!Array.isArray(record?.documents)) {
    throw new Error('The database design document candidate list is unavailable.');
  }
  const documents = record.documents;
  return documents.flatMap((item) => {
    const document = asRecord(item);
    const docId = normalizeString(document?.docId);
    if (!document || !docId) {
      throw new Error('The database design document candidate list is incomplete.');
    }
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
        draftFileId: normalizeString(document.draftFileId),
        resourceId: normalizeString(document.resourceId),
        ...(resourceIds.length ? { resourceIds: [...new Set(resourceIds)] } : {}),
      },
    ];
  });
}

function documentResourceIds(document: LocodeDatabaseDocumentCandidate): string[] {
  return [
    ...new Set([
      ...(document.resourceId ? [document.resourceId] : []),
      ...(document.resourceIds ?? []),
    ]),
  ];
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
