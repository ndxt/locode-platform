import type { LocodeAgentActiveFile } from './plugin.js';
import { isLocodeDatabaseSnapshotReference } from './locodeWorkspaceAdapter.js';

const LIST_DATABASE_RESOURCES_COMMAND = 'locode.database.listResources';
const OPEN_DATABASE_RESOURCE_DRAFT_COMMAND = 'locode.database.openResourceDraft';

export interface LocodeDatabaseAutoHydrateBridge {
  executeCommand(commandId: string, payload?: unknown): Promise<unknown> | unknown;
  getActiveFile?: (() => LocodeAgentActiveFile | undefined) | undefined;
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

export interface LocodeAutoHydratedDatabaseContext extends LocodeAgentActiveFile {
  fileId: string;
  serviceId?: string | undefined;
  serviceName?: string | undefined;
}

export async function autoHydrateLocodeDatabaseContext(
  bridge: LocodeDatabaseAutoHydrateBridge,
): Promise<LocodeAutoHydratedDatabaseContext | undefined> {
  const resources = normalizeDatabaseResources(
    await bridge.executeCommand(LIST_DATABASE_RESOURCES_COMMAND),
  );
  const selected = selectLocodeDatabaseAutoHydrateResource(resources, bridge.getActiveFile?.());
  if (!selected) {
    return undefined;
  }

  const opened = await bridge.executeCommand(OPEN_DATABASE_RESOURCE_DRAFT_COMMAND, {
    resource: selected.resource,
    openTab: false,
  });
  const activeFile = databaseContextFromDraftOpenResult(opened, selected);
  if (!activeFile) {
    return undefined;
  }

  await bridge.refreshWorkspace?.();
  await bridge.refreshWorkspaceFiles?.();
  return activeFile;
}

export function selectLocodeDatabaseAutoHydrateResource(
  resources: readonly LocodeDatabaseResourceCandidate[],
  activeFile?: LocodeAgentActiveFile | undefined,
): LocodeDatabaseResourceCandidate | undefined {
  if (resources.length === 0) {
    return undefined;
  }

  const activeFileId = normalizeString(activeFile?.fileId);
  const activeServiceId = serviceIdFromActiveFile(activeFile);
  const activeMatchedResource = resources.find(
    (resource) =>
      (activeFileId && resource.draftFileId === activeFileId) ||
      (activeServiceId && resource.serviceId === activeServiceId),
  );
  if (activeMatchedResource) {
    return activeMatchedResource;
  }

  return resources.find((resource) => resource.asDefault?.toUpperCase() === 'T') ?? resources[0];
}

export function resolveLocodeDatabaseMcpActiveFile(
  activeFile: LocodeAgentActiveFile | undefined,
  autoHydratedDatabaseContext: LocodeAgentActiveFile | undefined,
): LocodeAgentActiveFile | undefined {
  if (isLocodeDatabaseActiveFile(activeFile)) {
    return activeFile;
  }
  return autoHydratedDatabaseContext;
}

export function isLocodeDatabaseActiveFile(activeFile: LocodeAgentActiveFile | undefined): boolean {
  return (
    activeFile?.fileType === 'db' ||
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
  return rawResources
    .map((item) => {
      const resource = asRecord(item);
      if (!resource) {
        return undefined;
      }
      const serviceId = normalizeString(resource.serviceId);
      if (!serviceId) {
        return undefined;
      }
      const serviceName = normalizeString(resource.serviceName);
      const draftFileId = normalizeString(resource.draftFileId);
      const asDefault = normalizeString(resource.asDefault);
      return {
        resource,
        serviceId,
        ...(serviceName ? { serviceName } : {}),
        ...(draftFileId ? { draftFileId } : {}),
        ...(asDefault ? { asDefault } : {}),
      } satisfies LocodeDatabaseResourceCandidate;
    })
    .filter(isLocodeDatabaseResourceCandidate);
}

function isLocodeDatabaseResourceCandidate(
  value: LocodeDatabaseResourceCandidate | undefined,
): value is LocodeDatabaseResourceCandidate {
  return Boolean(value);
}

function databaseContextFromDraftOpenResult(
  value: unknown,
  selected: LocodeDatabaseResourceCandidate,
): LocodeAutoHydratedDatabaseContext | undefined {
  const result = asRecord(value);
  const fileId = normalizeString(result?.fileId);
  if (!fileId) {
    return undefined;
  }
  const resultResource = asRecord(result?.resource);
  const serviceId = normalizeString(resultResource?.serviceId) ?? selected.serviceId;
  const serviceName =
    normalizeString(resultResource?.serviceName) ??
    selected.serviceName ??
    normalizeString(result?.fileName);

  return {
    fileId,
    ...(serviceName ? { fileName: serviceName, serviceName } : {}),
    ...(isLocodeDatabaseSnapshotReference(fileId) ? { filePath: `/${fileId}.db.json` } : {}),
    fileType: 'db',
    serviceId,
  };
}

function serviceIdFromActiveFile(
  activeFile: LocodeAgentActiveFile | undefined,
): string | undefined {
  return (
    serviceIdFromDatabaseSnapshotReference(activeFile?.fileId) ??
    serviceIdFromDatabaseSnapshotReference(activeFile?.fileName) ??
    serviceIdFromDatabaseSnapshotReference(activeFile?.filePath)
  );
}

function serviceIdFromDatabaseSnapshotReference(value: string | undefined): string | undefined {
  const normalized = normalizeString(value);
  if (!normalized) {
    return undefined;
  }
  const fileName = normalized
    .replace(/\\/g, '/')
    .split('/')
    .filter(Boolean)
    .at(-1)
    ?.replace(/\.db\.json$/i, '');
  const match = /^__db_resource__(.+?)__(?:context|table__)/.exec(fileName ?? '');
  return match?.[1];
}

function normalizeString(value: unknown): string | undefined {
  if (typeof value !== 'string') {
    return undefined;
  }
  const normalized = value.trim();
  return normalized ? normalized : undefined;
}

function asRecord(value: unknown): Record<string, unknown> | undefined {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : undefined;
}
