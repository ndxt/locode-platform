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
  dbSnapshotFileId?: string;
  metaSnapshotFileId?: string;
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

  return {
    applicationId,
    fileId,
    ...(typeof record.dbSnapshotFileId === 'string' && record.dbSnapshotFileId.trim()
      ? { dbSnapshotFileId: record.dbSnapshotFileId.trim() }
      : {}),
    ...(typeof record.metaSnapshotFileId === 'string' && record.metaSnapshotFileId.trim()
      ? { metaSnapshotFileId: record.metaSnapshotFileId.trim() }
      : {}),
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

export function getLocodeDatabaseDraftFileName(serviceId: string): string {
  return `${INTERNAL_DRAFT_FILE_PREFIX}${sanitizeFileToken(serviceId)}`;
}

export function getLocodeDatabaseDbSnapshotFileName(serviceId: string): string {
  return `${getLocodeDatabaseDraftFileName(serviceId)}__db`;
}

export function getLocodeDatabaseMetaSnapshotFileName(serviceId: string): string {
  return `${getLocodeDatabaseDraftFileName(serviceId)}__meta`;
}

export function isLocodeDatabaseSnapshotFileName(name: string): boolean {
  return (
    name.startsWith(INTERNAL_DRAFT_FILE_PREFIX) &&
    (name.endsWith('__db') || name.endsWith('__meta'))
  );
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
  return bindings.find((binding) => binding.fileId === fileId);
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
