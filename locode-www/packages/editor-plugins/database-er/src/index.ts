export { databaseErPlugin, createDatabaseErPlugin } from './plugin';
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
export { createEmptyDatabaseDocument, normalizeDatabaseDocument } from './document';
export {
  cloneDatabaseSchemaBundle,
  cloneDraftDatabaseSnapshot,
  cloneMetadataDatabaseSnapshot,
  clonePhysicalDatabaseSnapshot,
  createDatabaseSchemaBundle,
  createEmptyDraftDatabaseSnapshot,
  createEmptyMetadataDatabaseSnapshot,
  createEmptyPhysicalDatabaseSnapshot,
  syncDocumentWithSchemaBundle,
} from './adapters';
export { computePhysicalDrift } from './compare';
export {
  resolveTableStructureStatus,
  getTableStructureStatusLabel,
  getTableStructureStatusDescription,
} from './table-structure-status';
export {
  mapBackendDatabaseTypeToDatabaseType,
  normalizeBackendDatabaseType,
  normalizeDatabaseResourceSummary,
  resolveDatabaseResourceBackendType,
} from './resource-adapters';
export * from './types';

export { tableIdentityKey, normalizeDatabaseIdentifier } from './table-identity';
export type { DatabaseDesignResource } from './table-identity';
export { migrateTableDesign } from './table-design-migration';
export type { TableDesignV2, TableDesignTable } from './table-design-migration';
export type { DatabaseTablePublishPreview } from './types';

export { aggregateResourceBundles } from './resource-partitions';

export { DatabaseEditSessions } from './edit-sessions';

export {
  applyWrittenSchemaBundle,
  serializeDesignDocument,
  serializeTableDesignColumn,
  serializeTableDesignSource,
} from './design-document-save';
export {
  readTableBusinessProperties,
  tableBusinessPropertyKeys,
  toTablePropertyValues,
} from './table-properties';
