export const APPLICATION_MAP_SCHEMA_VERSION = 1 as const;

export type ApplicationMapNodeKind =
  | 'application'
  | 'entry'
  | 'menu'
  | 'page'
  | 'module'
  | 'interaction'
  | 'api';

export type ApplicationMapInteractionKind = 'modal' | 'drawer' | 'confirm';

export type ApplicationMapRelation =
  | 'contains'
  | 'routes'
  | 'opens'
  | 'embeds'
  | 'navigates'
  | 'calls'
  | 'custom';

export type ApplicationMapSyncStatus = 'planned' | 'in-sync' | 'unreviewed' | 'drift' | 'missing';

export interface ApplicationMapPoint {
  x: number;
  y: number;
}

export interface ApplicationMapViewport extends ApplicationMapPoint {
  zoom: number;
}

export interface ApplicationMapFieldSpec {
  id: string;
  name: string;
  label?: string | undefined;
  type?: string | undefined;
  required?: boolean | undefined;
  description?: string | undefined;
}

export interface ApplicationMapAcceptanceCriterion {
  id: string;
  text: string;
}

export interface ApplicationMapApiContract {
  method?: string | undefined;
  path?: string | undefined;
  requestSummary?: string | undefined;
  responseSummary?: string | undefined;
}

export interface ApplicationMapNodeSpec {
  summaryMarkdown: string;
  implementationMarkdown: string;
  fields: ApplicationMapFieldSpec[];
  acceptanceCriteria: ApplicationMapAcceptanceCriterion[];
  api?: ApplicationMapApiContract | undefined;
}

export type ApplicationMapBindingType = 'application' | 'menu' | 'file' | 'schema-node' | 'action';

export interface ApplicationMapSourceBinding {
  type: ApplicationMapBindingType;
  refId: string;
  sourceKey: string;
  fileId?: string | undefined;
  path?: string | undefined;
  schemaPath?: string | undefined;
}

export interface ApplicationMapObservedFacts {
  fingerprint: string;
  scannedAt: string;
  title?: string | undefined;
  summary?: string | undefined;
  fields?: ApplicationMapFieldSpec[] | undefined;
  api?: ApplicationMapApiContract | undefined;
  metadata?: Record<string, unknown> | undefined;
}

export interface ApplicationMapNode {
  id: string;
  kind: ApplicationMapNodeKind;
  interactionKind?: ApplicationMapInteractionKind | undefined;
  title: string;
  position: ApplicationMapPoint;
  spec: ApplicationMapNodeSpec;
  binding?: ApplicationMapSourceBinding | undefined;
  observed?: ApplicationMapObservedFacts | undefined;
  syncStatus: ApplicationMapSyncStatus;
  collapsed?: boolean | undefined;
}

export interface ApplicationMapEdge {
  id: string;
  source: string;
  target: string;
  relation: ApplicationMapRelation;
  label?: string | undefined;
  origin: 'manual' | 'scan' | 'ai';
  sourceKey?: string | undefined;
  syncStatus?: ApplicationMapSyncStatus | undefined;
}

export interface ApplicationMapDiagnostic {
  id: string;
  severity: 'info' | 'warning' | 'error';
  code: string;
  message: string;
  nodeId?: string | undefined;
  sourceKey?: string | undefined;
}

export interface ApplicationMapUnlinkedResource {
  id: string;
  name: string;
  type: string;
  path?: string | undefined;
}

export interface ApplicationMapGraph {
  id: string;
  applicationId: string;
  name: string;
  layoutDirection: 'horizontal' | 'vertical';
  viewport: ApplicationMapViewport;
  showApiNodes: boolean;
  nodes: ApplicationMapNode[];
  edges: ApplicationMapEdge[];
  ignoredSourceKeys: string[];
  diagnostics: ApplicationMapDiagnostic[];
  unlinkedResources: ApplicationMapUnlinkedResource[];
}

export interface ApplicationMapBaseline {
  version: number;
  confirmedAt: string;
  confirmedBy: string;
  graph: ApplicationMapGraph;
}

export interface ApplicationMapState {
  schemaVersion: typeof APPLICATION_MAP_SCHEMA_VERSION;
  revision: number;
  draft: ApplicationMapGraph;
  baseline?: ApplicationMapBaseline | undefined;
  updatedAt?: string | undefined;
  updatedBy?: string | undefined;
}

export interface ApplicationMapSaveRequest {
  expectedRevision: number;
  draft: ApplicationMapGraph;
}

export interface ApplicationMapConfirmBaselineRequest {
  expectedRevision: number;
}

export interface ApplicationMapValidationIssue {
  severity: 'error' | 'warning';
  code: string;
  message: string;
  target?: string | undefined;
}

export interface ApplicationMapValidationResult {
  ok: boolean;
  issues: ApplicationMapValidationIssue[];
}

export interface ApplicationMapGraphDiff {
  addedNodeIds: string[];
  removedNodeIds: string[];
  changedNodeIds: string[];
  addedEdgeIds: string[];
  removedEdgeIds: string[];
  changedEdgeIds: string[];
}
