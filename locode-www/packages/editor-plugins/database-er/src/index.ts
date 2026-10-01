export { databaseErPlugin, createDatabaseErPlugin } from './plugin';
export { DatabaseSidebarPanel } from './panels/DatabaseSidebarPanel';
export type { DatabaseSidebarPanelProps } from './panels/DatabaseSidebarPanel';
export {
  applyResourceDraftResultToStore,
  refreshLocodeResourceDraftAfterResourceUpdate,
} from './apply-resource-draft-result';
export type {
  ApplyResourceDraftResultOptions,
  RefreshLocodeResourceDraftOptions,
} from './apply-resource-draft-result';
export {
  DatabaseResourceEditorHost,
  OPEN_RESOURCE_EDITOR_COMMAND_ID,
  requestDatabaseResourceEditor,
} from './components/DatabaseResourceEditorHost';
export type {
  DatabaseResourceEditorResult,
  OpenDatabaseResourceEditorPayload,
} from './components/DatabaseResourceEditorHost';
export {
  createBlankDatabaseDocument,
  createEmptyDatabaseDocument,
  normalizeDatabaseDocument,
} from './document';
export {
  cloneDatabaseSchemaBundle,
  cloneDraftDatabaseSnapshot,
  cloneMetadataDatabaseSnapshot,
  clonePhysicalDatabaseSnapshot,
  cloneRemoteDatabaseSnapshot,
  createDatabaseSchemaBundle,
  createDatabaseSchemaApplyRequest,
  createEmptyDraftDatabaseSnapshot,
  createEmptyMetadataDatabaseSnapshot,
  createEmptyPhysicalDatabaseSnapshot,
  createEmptyPhysicalDriftResult,
  normalizeDatabaseSchemaReadResponseDto,
  syncDocumentWithSchemaBundle,
  toRemoteDatabaseSnapshot,
} from './adapters';
export { computePhysicalDrift } from './compare';
export {
  mapBackendDatabaseTypeToDatabaseType,
  normalizeBackendDatabaseType,
  normalizeDatabaseResourceSummary,
} from './resource-adapters';
export * from './types';

export { tableIdentityKey, requireTableIdentity } from './table-identity';
export type { DatabaseTableReference, DatabaseDesignResource } from './table-identity';
export { migrateTableDesign } from './table-design-migration';
export type { TableDesignV2, TableDesignTable } from './table-design-migration';
export type { DatabaseTablePublishPreview } from './types';

export { aggregateResourceBundles } from './resource-partitions';

export { DatabaseEditSessions } from './edit-sessions';

export { serializeDesignDocument } from './design-document-save';
export {
  readTableBusinessProperties,
  tableBusinessPropertyKeys,
  toTablePropertyValues,
} from './table-properties';
