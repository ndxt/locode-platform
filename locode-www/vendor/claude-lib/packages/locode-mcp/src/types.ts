import type { DocType, ValidationIssue } from '@shenbi/schema';

export type LocodeArtifactType = Exclude<DocType, 'dict' | 'menu' | 'react-page-module'>;

export interface LocodeApplicationInfo {
  applicationId?: string;
  appName?: string;
  topUnit?: string;
  tenantName?: string;
  raw: Record<string, unknown>;
}

export interface LocodeModuleInfo {
  moduleId: string;
  applicationId: string;
  moduleName: string;
  preModuleId?: string;
  moduleType?: string;
  orderInd?: number;
  topUnit?: string;
  raw: Record<string, unknown>;
}

export interface LocodeArtifactRef {
  fileId: string;
  docType: LocodeArtifactType;
  name: string;
  /** Fresh native reads may explicitly clear a previously observed module assignment. */
  moduleId?: string | undefined;
  path?: string;
  routeUrl?: string;
  raw: Record<string, unknown>;
}

export type LocodeArtifactSummary = Omit<LocodeArtifactRef, 'raw'>;

export interface LocodeArtifactInput {
  /** Embedded VFS read baseline, retained through staging and commit. */
  expectedNodeRevision?: string;
  expectedContentRevision?: string;
  docType: LocodeArtifactType;
  content?: Record<string, unknown>;
  source?: string;
  modules?: Record<string, string>;
  fileId?: string;
  name?: string;
  moduleId?: string;
  path?: string;
  deviationReason?: string;
}

export interface LocodeDesignDocumentStageInput {
  name: string;
  moduleId: string;
  path?: string;
  expectedNoDesignDocuments: true;
}

export interface LocodeDesignDocumentSummary {
  docId: string;
  applicationId: string;
  docType: 'tableDesign';
  docName?: string;
  moduleId?: string;
}

export interface LocodeArtifactValidationIssue {
  artifactIndex: number;
  severity: 'error' | 'warning';
  code?: string;
  target?: string;
  message: string;
}

export interface LocodeArtifactValidationResult {
  ok: boolean;
  issues: LocodeArtifactValidationIssue[];
  /** Authoritative source snapshots returned by native preview; no shared table is written. */
  normalizedContents?: Array<{ artifactIndex: number; content: Record<string, unknown> }>;
  /** Shared definition checks are reminders and never determine whether the operation is allowed. */
  diagnostics?: Array<{ artifactIndex: number; issues: ValidationIssue[] }>;
  /** Advisory business metadata audit, separate from structural validity or runtime proof. */
  contractAudit?: import('./businessContractAudit.js').BusinessContractAudit[];
}

export interface LocodeStageResult extends LocodeArtifactValidationResult {
  stageId?: string;
  artifacts: Array<{
    artifactIndex: number;
    docType: LocodeArtifactType;
    fileId: string;
    name: string;
    moduleId?: string;
    operation: 'create' | 'update';
    path?: string;
  }>;
}

export interface LocodeCommitResult {
  stageId: string;
  status?: 'completed';
  replayed?: boolean;
  expiresAt?: string;
  revision?: string;
  committed: Array<{
    fileId: string;
    path?: string;
    docType: LocodeArtifactType;
    name: string;
    moduleId?: string;
    operation: 'create' | 'update';
    result: unknown;
    published: boolean;
    publishResult: unknown;
  }>;
  warnings?: string[];
}

interface LocodeWorkspaceNotCommittedProofBase {
  status: 'not-committed';
  applicationId: string;
  operationId: string;
  transactionId: string;
  clientId: string;
  baseRevision: string;
  generation: string;
  requestDigest: string;
  fingerprint: string;
  fenced: true;
  proofRevision: string;
  resolvedAt: string;
  resolvedBy: string;
  nodeId: string;
  remoteId: string;
}

export type LocodeWorkspaceNotCommittedProof = LocodeWorkspaceNotCommittedProofBase &
  (
    | { docType: 'api' }
    | {
        docType: 'plan';
      }
  );

export interface LocodeArtifactResolutionResult {
  ok: boolean;
  fileId: string;
  baseRevision: string;
  generation: string;
  stageId: string;
  applicationId: string;
  operationId: string;
  status: 'committed' | 'not-committed' | 'unknown';
  requestDigest: string;
  writeAttempted: boolean;
  requiresConfirmation: boolean;
  reason?: string;
  proof?: LocodeWorkspaceNotCommittedProof;
  commit?: LocodeCommitResult;
  stageState: 'uncertain' | 'completed' | 'closed-not-committed';
  nextAction:
    | 'none'
    | 'confirm-resolution'
    | 'read-original-receipt'
    | 'read-diff-stage-new-intent';
}

export type LocodeMenuOperationAction = 'create' | 'update' | 'delete' | 'move' | 'sort';

export interface LocodeMenuOperation {
  action: LocodeMenuOperationAction;
  moduleId?: string;
  moduleName?: string;
  parentId?: string | null;
  pageCode?: string | null;
  orderInd?: number;
  iconUri?: string | null;
  visible?: boolean;
  index?: number;
  orderedModuleIds?: string[];
  deviationReason?: string;
}

export interface LocodeMenuItem {
  moduleId: string;
  applicationId: string;
  moduleName: string;
  parentId: string | null;
  pageCode?: string | null;
  iconUri?: string | null;
  orderInd: number | string | null;
  visible: boolean;
  raw: Record<string, unknown>;
  children?: LocodeMenuItem[];
}

export interface LocodeMenuTreeResult {
  application: LocodeApplicationInfo;
  fingerprint: string;
  menus: LocodeMenuItem[];
}

export interface LocodeMenuSnapshot {
  applicationId: string;
  fingerprint: string;
  modules: Record<string, unknown>[];
}

export interface LocodeMenuOperationIssue {
  operationIndex: number;
  severity: 'error' | 'warning';
  message: string;
}

export interface LocodeMenuValidationResult {
  ok: boolean;
  issues: LocodeMenuOperationIssue[];
}

export interface LocodeMenuOperationPreview {
  operationIndex: number;
  action: LocodeMenuOperationAction;
  moduleId?: string;
  moduleName?: string;
  parentId?: string | null;
  orderInd?: number | string | null;
  pageCode?: string | null;
  cascade?: {
    menuIds: string[];
    pageIds: string[];
    apiIds: string[];
  };
}

export interface LocodeMenuStageResult extends LocodeMenuValidationResult {
  stageId?: string;
  expectedFingerprint?: string;
  preview: LocodeMenuOperationPreview[];
}

export interface LocodeMenuCommitResult {
  stageId: string;
  status: 'completed' | 'uncertain';
  snapshot?: LocodeMenuSnapshot;
  readbackOnly?: boolean;
  recovery?: { kind: 'read-before-retry'; applicationId: string };
  replayed?: boolean;
  expiresAt?: string;
  committed: LocodeMenuOperationPreview[];
  warnings?: string[];
}

export type LocodeFileOperationAction = 'rename' | 'move' | 'copy' | 'mkdir' | 'rmdir';

export interface LocodeFileOperation {
  action: LocodeFileOperationAction;
  nodeId?: string;
  path?: string;
  newName?: string;
  targetParentId?: string | null;
  targetParentPath?: string;
  afterNodeId?: string | null;
}

export interface LocodeFileTreeNode {
  id: string;
  type: 'directory' | 'file';
  name: string;
  parentId: string | null;
  path: string;
  docType?: LocodeArtifactType;
  remoteId?: string;
  sortOrder?: number;
}

export interface LocodeFileTreeInput {
  pathPrefix?: string;
  offset?: number;
  limit?: number;
  expectedRevision?: string;
}

export interface LocodeFileTreeResult {
  application: LocodeApplicationInfo;
  nodes: LocodeFileTreeNode[];
  nodePage: {
    total: number;
    matched: number;
    offset: number;
    limit: number;
    returned: number;
    hasMore: boolean;
    nextOffset: number | null;
  };
  workspaceSync: {
    mode: 'v1' | 'v2';
    revision?: string;
  };
}

export interface LocodeFileOperationIssue {
  operationIndex: number;
  severity: 'error' | 'warning';
  message: string;
}

export interface LocodeFileOperationValidationResult {
  ok: boolean;
  issues: LocodeFileOperationIssue[];
}

export interface LocodeFileOperationPreview {
  operationIndex: number;
  action: LocodeFileOperationAction;
  nodeId: string;
  nodeName: string;
  targetParentId?: string | null;
  targetParentPath?: string;
  newName?: string;
  createdNodeIds?: string[];
}

export interface LocodeFileOperationStageResult extends LocodeFileOperationValidationResult {
  stageId?: string;
  preview: LocodeFileOperationPreview[];
  baseRevision?: string;
}

export interface LocodeFileOperationCommitResult {
  stageId: string;
  status?: 'completed';
  replayed?: boolean;
  expiresAt?: string;
  committed: LocodeFileOperationPreview[];
  revision?: string;
}

export interface LocodeFileSearchInput {
  query?: string;
  docType?: LocodeArtifactType;
  moduleId?: string;
  limit?: number;
  offset?: number;
}

export interface LocodeFileSearchResult {
  query?: string;
  docType?: LocodeArtifactType;
  moduleId?: string;
  total: number;
  offset: number;
  limit: number;
  hasMore: boolean;
  nextOffset: number | null;
  results: LocodeArtifactSummary[];
}

export interface LocodeArtifactDiffInput {
  artifacts: LocodeArtifactInput[];
  offset?: number;
  limit?: number;
  /** Same artifact order; required for subsequent pages, binding both compared contents. */
  expectedSnapshots?: Array<{ baseDigest: string; proposedDigest: string }>;
}

export interface LocodeArtifactDiffValue {
  kind: 'string' | 'number' | 'boolean' | 'null' | 'array' | 'object';
  value?: number | boolean | null;
  length?: number;
  preview?: string;
  truncated?: boolean;
}

export interface LocodeArtifactDiffChange {
  path: string;
  type: 'added' | 'removed' | 'changed';
  /** Workflow node or edge ID when this position identifies one element unambiguously. */
  elementId?: string;
  beforeValue?: LocodeArtifactDiffValue;
  afterValue?: LocodeArtifactDiffValue;
}

export interface LocodeArtifactDiffResult {
  artifactIndex: number;
  docType: LocodeArtifactType;
  fileId?: string;
  name?: string;
  path?: string;
  operation: 'update' | 'unknown';
  changed: boolean | null;
  baseReadback: 'observed' | 'unavailable';
  snapshot: { baseDigest: string | null; proposedDigest: string };
  readError?: { name: string; httpStatus?: number; businessCode?: number };
  changePage: {
    total: number | null;
    offset: number;
    limit: number;
    returned: number;
    nextOffset: number | null;
  };
  changes: LocodeArtifactDiffChange[];
}

export interface LocodeDatabaseResourceSummary {
  serviceId: string;
  serviceName?: string;
  dbtype?: string;
  serviceDesc?: string;
  asDefault?: string;
  raw: Record<string, unknown>;
}

export interface LocodeDatabaseTableOption {
  tableId: string;
  tableName: string;
  tableLabelName?: string;
  metadataTableId?: string;
  draftTableId?: string;
  hasMetadata?: boolean;
  hasDraft?: boolean;
  raw: Record<string, unknown>;
}

export interface LocodeDatabaseRelationContext {
  relationId: string;
  relationName: string;
  relationComment?: string;
  parentTableId: string;
  parentTableName?: string;
  childTableId: string;
  childTableName?: string;
  relationDetail: Record<string, string>;
}

export interface LocodeDatabaseResourceListResult {
  application: LocodeApplicationInfo;
  boundResources: LocodeDatabaseResourceSummary[];
  defaultResource?: LocodeDatabaseResourceSummary;
}

export interface LocodeDatabaseReadContextInput {
  resourceId?: string;
  tableId?: string;
  tableName?: string;
  tableKey?: string;
}

export interface LocodeDatabaseTableSelector {
  resourceId?: string;
  tableId?: string;
  tableName?: string;
  tableKey?: string;
}

export interface LocodeDatabaseReadContextResult {
  resource: LocodeDatabaseResourceSummary;
  context: {
    type: 'database-er-ai-context';
    version: 1;
    resourceId: string;
    resourceName?: string;
    tables: LocodeDatabaseTableOption[];
    relations?: LocodeDatabaseRelationContext[];
  };
  tableContext?: {
    type: 'database-er-ai-table-context';
    version: 1;
    tableId: string;
    tableName: string;
    tableLabelName?: string;
    columns: Record<string, unknown>[];
    columnsSource?: 'metadata' | 'draft';
    metadataTableId?: string;
    draftTableId?: string;
    draftFingerprint?: string;
    hasMetadata?: boolean;
    hasDraft?: boolean;
    metadataColumns?: Record<string, unknown>[];
    draftColumns?: Record<string, unknown>[];
    rawTable: Record<string, unknown>;
  };
  issues: string[];
}

export interface LocodeDatabaseReadTableDataInput extends LocodeDatabaseTableSelector {
  query?: Record<string, unknown>;
  pageNo?: number;
  pageSize?: number;
}

export interface LocodeDatabaseReadTableDataResult {
  tableId: string;
  tableName?: string;
  rows: Record<string, unknown>[];
  pageNo: number;
  pageSize: number;
  total?: number;
}

export interface LocodeDatabaseInsertTableRowsInput extends LocodeDatabaseTableSelector {
  rows: Record<string, unknown>[];
  confirmWrite?: boolean;
}

export interface LocodeDatabaseUpdateTableRowInput {
  pk: Record<string, unknown>;
  values: Record<string, unknown>;
}

export interface LocodeDatabaseUpdateTableRowsInput extends LocodeDatabaseTableSelector {
  updates: LocodeDatabaseUpdateTableRowInput[];
  confirmWrite?: boolean;
}

export interface LocodeDatabaseDeleteTableRowsInput extends LocodeDatabaseTableSelector {
  keys: Record<string, unknown>[];
  confirmWrite?: boolean;
}

export interface LocodeDatabaseSeedMockTableInput extends LocodeDatabaseTableSelector {
  rows: Record<string, unknown>[];
}

export interface LocodeDatabaseSeedMockDataInput {
  resourceId?: string;
  tables: LocodeDatabaseSeedMockTableInput[];
  confirmWrite?: boolean;
}

export interface LocodeDatabaseDraftColumnInput {
  columnName?: string;
  fieldLabelName?: string;
  fieldType?: string;
  maxLength?: number;
  scale?: number;
  primaryKey?: boolean;
  mandatory?: boolean;
  defaultValue?: string | number | boolean | null;
  columnComment?: string;
  index?: number;
  [key: string]: unknown;
}

export interface LocodeDatabaseDraftTableCreateInput {
  resourceId?: string;
  tableName: string;
  tableLabelName: string;
  tableComment?: string;
  columns: LocodeDatabaseDraftColumnInput[];
  indexes?: import('@shenbi/schema').DatabaseDraftIndex[];
  position?: { x: number; y: number };
  confirmWrite?: boolean;
}

export interface LocodeDatabaseDraftTableColumnsSaveInput extends LocodeDatabaseTableSelector {
  expectedFingerprint: string;
  columns: LocodeDatabaseDraftColumnInput[];
  indexes?: import('@shenbi/schema').DatabaseDraftIndex[];
  confirmWrite?: boolean;
}

export interface LocodeDatabasePublishTableInput extends LocodeDatabaseTableSelector {
  confirmPublish?: boolean;
  fingerprint?: string;
}

export interface LocodeDatabaseMetadataSyncInput {
  resourceId?: string;
  tableNames: string[];
  confirmWrite?: boolean;
}

export interface LocodeDatabaseMetadataRelationSaveInput {
  resourceId?: string;
  relationId?: string;
  relationName: string;
  parentTableId?: string;
  parentTableName?: string;
  childTableId?: string;
  childTableName?: string;
  referenceColumns: Array<{ parentColumn: string; childColumn: string }>;
  relationComment?: string;
  confirmWrite?: boolean;
}

export type LocodeMetadataColumnBehaviorField =
  | 'autoCreateRule'
  | 'autoCreateCondition'
  | 'autoCreateParam'
  | 'referenceType'
  | 'referenceData'
  | 'checkRuleId'
  | 'checkRuleParams'
  | 'sensitiveType'
  | 'lazyFetch'
  | 'mandatory'
  | 'columnComment'
  | 'fieldLabelName';

export interface LocodeDatabaseMetadataColumnUpdate {
  columnName: string;
  autoCreateRule?: string | null;
  autoCreateCondition?: string | null;
  autoCreateParam?: string | null;
  referenceType?: string | null;
  referenceData?: string | null;
  checkRuleId?: string | null;
  checkRuleParams?: Record<string, unknown> | string | null;
  sensitiveType?: string | null;
  lazyFetch?: boolean | null;
  mandatory?: boolean | null;
  columnComment?: string | null;
  fieldLabelName?: string | null;
}

export interface LocodeDatabaseMetadataColumnsUpdateInput extends LocodeDatabaseTableSelector {
  updates: LocodeDatabaseMetadataColumnUpdate[];
  confirmWrite?: boolean;
}

export interface LocodeMetadataColumnDiff {
  field: LocodeMetadataColumnBehaviorField;
  before: unknown;
  after: unknown;
}

export interface LocodeDatabaseMetadataColumnUpdateResultItem {
  columnName: string;
  endpoint: string;
  diff: LocodeMetadataColumnDiff[];
  before: Record<string, unknown>;
  merged: Record<string, unknown>;
  after?: Record<string, unknown>;
}

export interface LocodeDatabaseMetadataColumnsUpdateResult {
  operation: 'update_metadata_columns';
  confirmed: boolean;
  requiresConfirmation: boolean;
  resourceId: string;
  tableId: string;
  tableName?: string;
  columns: LocodeDatabaseMetadataColumnUpdateResultItem[];
  completedCount: number;
  issues: string[];
}

export interface LocodeDictionaryListInput {
  catalogCode?: string;
  catalogName?: string;
  pageNo?: number;
  pageSize?: number;
}

export interface LocodeDictionaryCatalogSummary {
  catalogCode: string;
  catalogName?: string;
  catalogType?: string;
  topUnit?: string;
  raw: Record<string, unknown>;
}

export interface LocodeDictionaryListResult {
  topUnit?: string;
  pageNo: number;
  pageSize: number;
  total?: number;
  catalogs: LocodeDictionaryCatalogSummary[];
}

export interface LocodeDictionaryReadInput {
  catalogCode: string;
}

export interface LocodeDictionaryEntry {
  dataCode: string;
  dataValue?: string;
  parentCode?: string;
  extraCode?: string;
  dataStatus?: 'T' | 'F' | string;
  dataStyle?: string;
  dataDesc?: string;
  dataOrder?: number;
  raw: Record<string, unknown>;
}

export interface LocodeDictionaryReadResult {
  catalogCode: string;
  entries: LocodeDictionaryEntry[];
}

export type LocodeDictionaryCatalogType = 'L' | 'T';

export interface LocodeDictionaryEntryInput {
  dataCode: string;
  dataValue?: string;
  parentCode?: string;
  extraCode?: string;
  dataStatus?: 'T' | 'F';
  dataDesc?: string;
  dataOrder?: number;
}

export interface LocodeDictionaryCreateInput {
  catalogCode: string;
  catalogName: string;
  catalogType: LocodeDictionaryCatalogType;
  catalogDesc?: string;
  entries?: LocodeDictionaryEntryInput[];
  confirmWrite?: boolean;
}

export interface LocodeDictionaryUpdateInput {
  catalogCode: string;
  catalogName?: string;
  catalogType?: LocodeDictionaryCatalogType;
  catalogDesc?: string;
  entries?: LocodeDictionaryEntryInput[];
  confirmWrite?: boolean;
}

export interface LocodeDictionaryMutationDiff {
  target: 'catalog' | 'entry';
  key: string;
  field: string;
  before: unknown;
  after: unknown;
}

export interface LocodeDictionaryAssociationResult {
  endpoint: string;
  resourceType: '2';
  associationType: 'W';
  associated: boolean;
  alreadyAssociated: boolean;
}

export interface LocodeDictionaryMutationResult {
  operation: 'create' | 'update';
  confirmed: boolean;
  requiresConfirmation: boolean;
  applicationId: string;
  topUnit?: string;
  catalogCode: string;
  endpoint: string;
  method: 'POST' | 'PUT';
  payload: Record<string, unknown>;
  diff: LocodeDictionaryMutationDiff[];
  created: boolean;
  updated: boolean;
  idempotent: boolean;
  association?: LocodeDictionaryAssociationResult;
  after?: LocodeDictionaryReadResult;
  completedCount: number;
  issues: string[];
}

export interface LocodeDatabaseDraftTableMutationResult {
  operation: 'create_draft_table' | 'save_draft_table_columns';
  confirmed: boolean;
  requiresConfirmation: boolean;
  resourceId: string;
  tableId?: string;
  tableName: string;
  tableLabelName?: string;
  endpoint: string;
  method: 'POST' | 'PUT';
  payload: Record<string, unknown>;
  draftTable?: Record<string, unknown>;
  issues: string[];
}

export interface LocodeDatabasePublishSqlPreviewResult {
  operation: 'preview_publish_table_sql';
  fingerprint: string;
  metadataBefore?: unknown;
  metadataAfter?: unknown;
  resourceId: string;
  tableId: string;
  tableName?: string;
  endpoint: string;
  method: 'GET';
  sql: string;
  sqlList: string[];
}

export interface LocodeDatabasePublishTableResult {
  operation: 'publish_table';
  fingerprint: string;
  confirmed: boolean;
  requiresConfirmation: boolean;
  resourceId?: string;
  tableId: string;
  tableName?: string;
  endpoint: string;
  method: 'POST';
  sql: string;
  sqlList: string[];
  publishResult?: unknown;
  issues: string[];
}

export interface LocodeDatabaseMetadataSyncResult {
  operation: 'sync_metadata';
  confirmed: boolean;
  requiresConfirmation: boolean;
  resourceId: string;
  endpoint: string;
  method: 'POST';
  payload: { databaseId: string; tableNames: string[] };
  result?: unknown;
  issues: string[];
}

export interface LocodeDatabaseMetadataRelationSaveResult {
  operation: 'save_metadata_relation';
  confirmed: boolean;
  requiresConfirmation: boolean;
  resourceId: string;
  endpoint: string;
  method: 'POST' | 'PUT';
  payload: {
    relationId?: string;
    parentTableId: string;
    childTableId: string;
    relationName: string;
    relationDetail: Record<string, string>;
    relationComment?: string;
  };
  result?: unknown;
  issues: string[];
}

export interface LocodeDatabaseWritePreviewItem {
  tableId: string;
  tableName?: string;
  rowCount: number;
  rows: Record<string, unknown>[];
}

export interface LocodeDatabaseWriteResult {
  operation: 'insert' | 'update' | 'delete' | 'seed';
  confirmed: boolean;
  requiresConfirmation: boolean;
  preview: LocodeDatabaseWritePreviewItem[];
  issues: string[];
  written?: Array<{
    resourceId: string;
    tableId: string;
    tableName?: string;
    rowCount: number;
  }>;
}

export interface LocodeGatewayRunInput {
  fileId: string;
  mode?: 'published' | 'draft';
  method?: string;
  query?: Record<string, unknown>;
  body?: unknown;
}

export interface LocodeGatewayRunResult {
  fileId: string;
  mode?: 'published' | 'draft';
  /** Null when no method was supplied and the selected native definition could not resolve one. */
  method: string | null;
  /** Actual execution HTTP status; null when no execution response was received. */
  status: number | null;
  businessCode?: number;
  failureKind?: 'http' | 'business' | 'protocol' | 'transport';
  data: unknown;
  /** Complete bounded attachment; data is absent for a successful binary response. */
  file?: LocodeGatewayFile;
  duration: number;
  error?: unknown;
  /** True once execution was attempted; does not prove delivery or side effects. */
  executionAttempted: boolean;
  failurePhase?: 'contract-read' | 'input-validation' | 'execution';
}

/** At most 1 MiB (1048576) raw bytes; decode base64 and verify byteLength/sha256 before use. */
export interface LocodeGatewayFile {
  /** Sanitized basename; missing/invalid names use download.bin. Never an output path. */
  fileName: string;
  mimeType: string;
  byteLength: number;
  sha256: string;
  encoding: 'base64';
  /** External MCP: structuredContent.result.file.base64; embedded: ToolResult.data.file.base64. */
  base64: string;
}

export interface LocodeApiContractContextInput {
  fileId?: string;
  path?: string;
}

export interface LocodeApiContractContextResult {
  ref: LocodeArtifactRef;
  api: {
    fileId: string;
    name: string;
    method: string | null;
    path: string;
    taskType?: string;
    requestBodyType?: string;
  };
  requestRoot: 'query' | 'body' | null;
  requestParams: Record<string, unknown>;
  requestSchema: Record<string, unknown>;
  responseSchema: Record<string, unknown>;
  canonicalMetadata: Record<string, unknown>;
  agentForm: { supported: true } | { supported: false; path: string; reason: string };
  warnings: string[];
  nodeSchemas: Record<string, Record<string, unknown>>;
  schemaSources: Array<{
    nodeId: string;
    kind: string;
    source: string;
    tableId?: string;
    tableName?: string;
  }>;
  unresolvedNodes: Array<{
    nodeId: string;
    kind: string;
    reason: string;
  }>;
}

export interface LocodeApiContractSaveInput {
  fileId: string;
  reviewedMetadata: LocodeApiReviewedMetadata;
}

export interface LocodeApiReviewedMetadata {
  params?: Array<Record<string, unknown>>;
  requestBody?: Record<string, unknown> | null;
  responses?: Array<Record<string, unknown>>;
  optDesc?: string;
  /** Backend text column; JSON examples must be supplied as JSON text. */
  fakeData?: string;
}

export interface LocodeApiContractSaveResult {
  fileId: string;
  stageId: string;
  path?: string;
  revision?: string;
  method: string | null;
  routePath: string;
  canonicalMetadata: Record<string, unknown>;
  savedTo: 'draft';
  verified: true;
  workspaceSynced: boolean;
  workspaceNodeId?: string;
  warnings: string[];
  result: unknown;
}

export interface LocodePageWorkspaceSummary {
  hasRefreshHandler: boolean;
  hasDirtyDeclaration: boolean;
  hasDynamicTitle: boolean;
  actions: Array<{
    path: string;
    type: string;
    pageId?: string;
    workspace?: unknown;
    target?: unknown;
  }>;
  requiresApplicationWorkspaceTest: boolean;
}

export interface LocodeFlowListInstancesInput {
  [key: string]: unknown;
}

export interface LocodeFlowListInstancesResult {
  rows: Record<string, unknown>[];
  total: number;
  pageNo?: number;
  pageSize?: number;
}

export interface LocodeFlowGetInstanceGraphInput {
  flowInstId: string;
}

export interface LocodeFlowGetInstanceGraphResult {
  flowInstId: string;
  instance?: unknown;
  graph: unknown;
  nodes?: unknown;
}

export interface LocodeFlowListLogsInput {
  kind?: 'logs' | 'warnings' | 'node' | 'user';
  flowInstId?: string;
  nodeInstId?: string;
  userCode?: string;
}

export interface LocodeFlowListLogsResult {
  kind: 'logs' | 'warnings' | 'node' | 'user';
  logs: Record<string, unknown>[];
}

export interface LocodeFlowModuleContext {
  applicationId: string;
  moduleId: string;
  moduleName: string;
  commonModuleId?: string | null;
  fingerprint: string;
  variables: Record<string, unknown>[];
  stages: Record<string, unknown>[];
  roles: Record<string, unknown>[];
  organizes: Record<string, unknown>[];
}

export interface LocodeFlowAssignmentContextInput {
  moduleId: string;
  unitCode?: string;
  roleType?: 'XZ' | 'GW';
  roleCode?: string;
}

export interface LocodeFlowModuleContextUpdateInput {
  moduleId: string;
  kind: 'variable' | 'stage' | 'role' | 'organize';
  entries: Record<string, unknown>[];
  expectedFingerprint: string;
  confirmWrite?: boolean;
}

export interface LocodeFlowOrganizationDictionaryUpdateInput {
  moduleId: string;
  kind: 'rank' | 'station';
  entries: LocodeFlowOrganizationDictionaryEntry[];
  expectedFingerprint: string;
  confirmWrite?: boolean;
}

export interface LocodeFlowOrganizationDictionaryEntry {
  dataCode: string;
  dataValue?: string;
  parentCode?: string | null;
  extraCode?: string | null;
  dataStatus?: 'T' | 'F';
  dataDesc?: string | null;
  dataOrder?: number | null;
}

export interface LocodeFlowOrganizationDictionaryContext {
  catalogCode: string;
  topUnit: string;
  catalogStyle: 'F';
  catalogType: 'L' | 'T';
  entries: Array<LocodeFlowOrganizationDictionaryEntry & { dataStyle?: string }>;
  fingerprint: string;
}

export interface LocodeFlowAssignmentContext {
  applicationId: string;
  moduleId: string;
  topUnit: string;
  roleTypes: Record<string, string>;
  insideUnitExpressions: Record<string, string>;
  ranks: LocodeFlowOrganizationDictionaryContext;
  stations: LocodeFlowOrganizationDictionaryContext;
  units: Array<{ unitCode: string; unitName?: string; parentUnit?: string; unitStatus?: string }>;
  unitCode?: string;
  roleType?: 'XZ' | 'GW';
  roleCode?: string;
  candidates: Array<{
    userUnitId: string;
    userCode: string;
    unitCode: string;
    userRank?: string;
    userStation?: string;
    relType?: string;
  }>;
  requiresUnitSelection: boolean;
  candidateEvidence: string;
}
