import type { PluginPersistenceService } from '@shenbi/editor-plugin-api';
import type {
  BackendDatabaseType,
  DatabaseResourceSummary,
} from '@shenbi/editor-plugin-database-er';

const LOCODE_DATABASE_DRAFT_NAMESPACE = 'locode.database';
const LOCODE_DATABASE_DRAFT_KEY_PREFIX = 'draft-bindings';
const INTERNAL_DRAFT_FILE_PREFIX = '__db_resource__';

export interface LocodeDatabaseDraftBinding extends DatabaseResourceSummary {
  applicationId: string;
  fileId: string;
  contextSnapshotFileId?: string;
  tableContextFileIds?: Record<string, string>;
  updatedAt: string;
}

function getBindingsKey(applicationId: string): string {
  return `${LOCODE_DATABASE_DRAFT_KEY_PREFIX}:${applicationId}`;
}

function sanitizeFileToken(value: string): string {
  return value.replace(/[^\w.-]+/g, '_');
}

function normalizeBinding(
  value: unknown,
  applicationId: string,
): LocodeDatabaseDraftBinding | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return null;
  }

  const record = value as Record<string, unknown>;
  const fileId =
    typeof record.fileId === 'string' && record.fileId.trim() ? record.fileId.trim() : undefined;
  const serviceId =
    typeof record.serviceId === 'string' && record.serviceId.trim()
      ? record.serviceId.trim()
      : undefined;
  const serviceName =
    typeof record.serviceName === 'string' && record.serviceName.trim()
      ? record.serviceName.trim()
      : undefined;

  if (!fileId || !serviceId || !serviceName) {
    return null;
  }

  const tableContextFileIds = normalizeTableContextFileIds(record.tableContextFileIds);

  return {
    applicationId,
    fileId,
    ...(typeof record.contextSnapshotFileId === 'string' && record.contextSnapshotFileId.trim()
      ? { contextSnapshotFileId: record.contextSnapshotFileId.trim() }
      : {}),
    ...(tableContextFileIds ? { tableContextFileIds } : {}),
    serviceId,
    serviceName,
    ...(typeof record.dbtype === 'string' ? { dbtype: record.dbtype as BackendDatabaseType } : {}),
    ...(typeof record.serviceUrl === 'string' ? { serviceUrl: record.serviceUrl } : {}),
    ...(typeof record.serviceDesc === 'string' ? { serviceDesc: record.serviceDesc } : {}),
    ...(typeof record.asDefault === 'string' ? { asDefault: record.asDefault } : {}),
    updatedAt:
      typeof record.updatedAt === 'string' && record.updatedAt.trim()
        ? record.updatedAt.trim()
        : new Date(0).toISOString(),
  };
}

function normalizeTableContextFileIds(value: unknown): Record<string, string> | undefined {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return undefined;
  }
  const entries = Object.entries(value as Record<string, unknown>)
    .map(([key, fileId]) => [
      key.trim(),
      typeof fileId === 'string' && fileId.trim() ? fileId.trim() : undefined,
    ])
    .filter((entry): entry is [string, string] => Boolean(entry[0] && entry[1]));
  if (entries.length === 0) {
    return undefined;
  }
  return Object.fromEntries(entries);
}

function getLocodeDatabaseResourceFilePrefix(serviceId: string): string {
  return `${INTERNAL_DRAFT_FILE_PREFIX}${sanitizeFileToken(serviceId)}`;
}

export function getLocodeDatabaseAiContextFileName(serviceId: string): string {
  return `${getLocodeDatabaseResourceFilePrefix(serviceId)}__context`;
}

export function getLocodeDatabaseAiTableContextFileName(
  serviceId: string,
  tableKey: string,
): string {
  return `${getLocodeDatabaseResourceFilePrefix(serviceId)}__table__${sanitizeFileToken(tableKey)}`;
}

export function isLocodeDatabaseSnapshotFileName(name: string): boolean {
  return name.startsWith(INTERNAL_DRAFT_FILE_PREFIX);
}

export async function listLocodeDatabaseDraftBindings(
  persistence: PluginPersistenceService,
  applicationId: string,
): Promise<LocodeDatabaseDraftBinding[]> {
  const stored = await persistence.getJSON<unknown[]>(
    LOCODE_DATABASE_DRAFT_NAMESPACE,
    getBindingsKey(applicationId),
  );
  if (!Array.isArray(stored)) {
    return [];
  }
  return stored
    .map((item) => normalizeBinding(item, applicationId))
    .filter((item): item is LocodeDatabaseDraftBinding => Boolean(item));
}

export async function upsertLocodeDatabaseDraftBinding(
  persistence: PluginPersistenceService,
  binding: LocodeDatabaseDraftBinding,
): Promise<void> {
  const existing = await listLocodeDatabaseDraftBindings(persistence, binding.applicationId);
  const nextBindings = existing.filter((item) => item.serviceId !== binding.serviceId);
  nextBindings.push(binding);
  await persistence.setJSON(
    LOCODE_DATABASE_DRAFT_NAMESPACE,
    getBindingsKey(binding.applicationId),
    nextBindings,
  );
}

export async function findLocodeDatabaseDraftBindingByServiceId(
  persistence: PluginPersistenceService,
  applicationId: string,
  serviceId: string,
): Promise<LocodeDatabaseDraftBinding | undefined> {
  const bindings = await listLocodeDatabaseDraftBindings(persistence, applicationId);
  return bindings.find((binding) => binding.serviceId === serviceId);
}

export async function findLocodeDatabaseDraftBindingByFileId(
  persistence: PluginPersistenceService,
  applicationId: string,
  fileId: string,
): Promise<LocodeDatabaseDraftBinding | undefined> {
  const bindings = await listLocodeDatabaseDraftBindings(persistence, applicationId);
  return bindings.find(
    (binding) =>
      binding.fileId === fileId ||
      binding.contextSnapshotFileId === fileId ||
      Object.values(binding.tableContextFileIds ?? {}).includes(fileId),
  );
}

export async function removeLocodeDatabaseDraftBindingByServiceId(
  persistence: PluginPersistenceService,
  applicationId: string,
  serviceId: string,
): Promise<void> {
  const bindings = await listLocodeDatabaseDraftBindings(persistence, applicationId);
  const nextBindings = bindings.filter((binding) => binding.serviceId !== serviceId);
  await persistence.setJSON(
    LOCODE_DATABASE_DRAFT_NAMESPACE,
    getBindingsKey(applicationId),
    nextBindings,
  );
}
