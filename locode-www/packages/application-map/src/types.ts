export const APPLICATION_MAP_SCHEMA_VERSION = 2 as const;

export type ApplicationMapSyncStatus = 'planned' | 'in-sync' | 'unreviewed' | 'drift' | 'missing';
export type ApplicationMapOrigin = 'manual' | 'scan' | 'ai';

export interface ApplicationMapPoint {
  x: number;
  y: number;
}

export interface ApplicationMapViewport extends ApplicationMapPoint {
  zoom: number;
}

export interface ApplicationMapApiContract {
  method?: string | undefined;
  path?: string | undefined;
  requestSummary?: string | undefined;
  responseSummary?: string | undefined;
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

export type ApplicationMapEvidenceRole = 'trigger' | 'api' | 'data' | 'component' | 'surface';

/** Machine-readable scan evidence. It is deliberately not exposed as an editable specification. */
export interface ApplicationMapObservedEvidence {
  id: string;
  role: ApplicationMapEvidenceRole;
  sourceKey: string;
  type?: string | undefined;
  refId?: string | undefined;
  fileId?: string | undefined;
  path?: string | undefined;
  schemaPath?: string | undefined;
  label?: string | undefined;
}

export interface ApplicationMapObservedComponent {
  id: string;
  kind:
    | 'form'
    | 'table'
    | 'details'
    | 'list'
    | 'tabs'
    | 'chart'
    | 'statistic'
    | 'embedded-page'
    | 'other';
  label: string;
  sourceKey: string;
  fileId?: string | undefined;
  schemaPath?: string | undefined;
}

export interface ApplicationMapObservedFacts {
  fingerprint: string;
  scannedAt: string;
  title?: string | undefined;
  descriptionMarkdown?: string | undefined;
  components?: ApplicationMapObservedComponent[] | undefined;
  evidence?: ApplicationMapObservedEvidence[] | undefined;
  metadata?: Record<string, unknown> | undefined;
}

export interface ApplicationMapFeaturePoint {
  id: string;
  title: string;
  descriptionMarkdown: string;
  origin: ApplicationMapOrigin;
  /** Planned implementation dependencies. Scanner evidence stays in observed.evidence. */
  implementationResourceIds?: string[] | undefined;
  binding?: ApplicationMapSourceBinding | undefined;
  observed?: ApplicationMapObservedFacts | undefined;
  syncStatus: ApplicationMapSyncStatus;
}

/** A stable, editable item inside one entry-scoped menu tree. */
export interface ApplicationMapMenuItem {
  id: string;
  parentItemId?: string | undefined;
  title: string;
  descriptionMarkdown: string;
  origin: ApplicationMapOrigin;
  binding?: ApplicationMapSourceBinding | undefined;
  observed?: ApplicationMapObservedFacts | undefined;
  syncStatus: ApplicationMapSyncStatus;
}

export type ApplicationMapNodeKind = 'application' | 'entry' | 'menu' | 'surface';
/** All three values are persisted composite interaction surfaces in schema v2. */
export type ApplicationMapSurfaceKind = 'page' | 'modal' | 'drawer';
export type ApplicationMapPresentation = 'page' | 'modal' | 'drawer';

interface ApplicationMapBaseNode {
  id: string;
  title: string;
  descriptionMarkdown: string;
  position: ApplicationMapPoint;
  binding?: ApplicationMapSourceBinding | undefined;
  observed?: ApplicationMapObservedFacts | undefined;
  syncStatus: ApplicationMapSyncStatus;
  collapsed?: boolean | undefined;
}

export interface ApplicationMapTopologyNode extends ApplicationMapBaseNode {
  kind: 'application' | 'entry';
}

export interface ApplicationMapMenuNode extends ApplicationMapBaseNode {
  kind: 'menu';
  /** Pre-order is the persisted display order; parentItemId supplies the hierarchy. */
  items: ApplicationMapMenuItem[];
}

export interface ApplicationMapSurfaceNode extends ApplicationMapBaseNode {
  kind: 'surface';
  surfaceKind: ApplicationMapSurfaceKind;
  /** Extensible primary business-page classification such as list, form, or detail. */
  pageType?: string | undefined;
  features: ApplicationMapFeaturePoint[];
}

export type ApplicationMapNode =
  | ApplicationMapTopologyNode
  | ApplicationMapMenuNode
  | ApplicationMapSurfaceNode;

export type ApplicationMapRelation = 'contains' | 'routes' | 'opens' | 'navigates' | 'custom';

export interface ApplicationMapEdge {
  id: string;
  source: string;
  target: string;
  relation: ApplicationMapRelation;
  sourceFeatureId?: string | undefined;
  sourceMenuItemId?: string | undefined;
  label?: string | undefined;
  /** Legacy read compatibility; new edges derive presentation from the target surfaceKind. */
  presentation?: ApplicationMapPresentation | undefined;
  origin: ApplicationMapOrigin;
  sourceKey?: string | undefined;
  syncStatus?: ApplicationMapSyncStatus | undefined;
}

export interface ApplicationMapImplementationResource {
  id: string;
  kind: 'api';
  title: string;
  descriptionMarkdown?: string | undefined;
  origin?: ApplicationMapOrigin | undefined;
  /** Planned resources may be unbound until an artifact is generated. */
  binding?: ApplicationMapSourceBinding | undefined;
  contract?: ApplicationMapApiContract | undefined;
  observed?: ApplicationMapObservedFacts | undefined;
  syncStatus: ApplicationMapSyncStatus;
}

export interface ApplicationMapDiagnostic {
  id: string;
  severity: 'info' | 'warning' | 'error';
  code: string;
  message: string;
  nodeId?: string | undefined;
  featureId?: string | undefined;
  menuItemId?: string | undefined;
  resourceId?: string | undefined;
  sourceKey?: string | undefined;
}

export interface ApplicationMapUnlinkedResource {
  id: string;
  name: string;
  type: string;
  path?: string | undefined;
}

export interface ApplicationMapGraphV2 {
  id: string;
  applicationId: string;
  name: string;
  layoutDirection: 'horizontal' | 'vertical';
  viewport: ApplicationMapViewport;
  nodes: ApplicationMapNode[];
  edges: ApplicationMapEdge[];
  implementationResources: ApplicationMapImplementationResource[];
  ignoredSourceKeys: string[];
  diagnostics: ApplicationMapDiagnostic[];
  unlinkedResources: ApplicationMapUnlinkedResource[];
}

export type ApplicationMapGraph = ApplicationMapGraphV2;

export interface ApplicationMapBaselineV2 {
  version: number;
  confirmedAt: string;
  confirmedBy: string;
  graph: ApplicationMapGraphV2;
}

export type ApplicationMapBaseline = ApplicationMapBaselineV2;

export interface ApplicationMapStateV2 {
  schemaVersion: typeof APPLICATION_MAP_SCHEMA_VERSION;
  revision: number;
  draft: ApplicationMapGraphV2;
  baseline?: ApplicationMapBaselineV2 | undefined;
  updatedAt?: string | undefined;
  updatedBy?: string | undefined;
}

export type ApplicationMapState = ApplicationMapStateV2;

export interface ApplicationMapSaveRequest {
  expectedRevision: number;
  schemaVersion: typeof APPLICATION_MAP_SCHEMA_VERSION;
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
  addedFeatureIds: string[];
  removedFeatureIds: string[];
  changedFeatureIds: string[];
  addedMenuItemIds: string[];
  removedMenuItemIds: string[];
  changedMenuItemIds: string[];
  addedEdgeIds: string[];
  removedEdgeIds: string[];
  changedEdgeIds: string[];
  addedResourceIds: string[];
  removedResourceIds: string[];
  changedResourceIds: string[];
}
