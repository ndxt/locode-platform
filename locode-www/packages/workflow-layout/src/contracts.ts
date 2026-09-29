import type {
  WorkflowLayoutDirection,
  WorkflowLayoutDocument,
  WorkflowLayoutQuality,
} from './geometry.js';

export type WorkflowLayoutScope =
  | { type: 'all' }
  | {
      type: 'selection';
      nodeIds?: string[] | undefined;
      groupIds?: string[] | undefined;
      stageIds?: string[] | undefined;
    };
export interface WorkflowLayoutOptions {
  direction?: WorkflowLayoutDirection | undefined;
  mainPathEdgeIds?: string[] | undefined;
  operation?: 'optimize' | 'rearrange' | 'route' | undefined;
  scope?: WorkflowLayoutScope | undefined;
  manualRoutes?: 'preserve' | 'reset' | undefined;
}
export interface WorkflowLayoutProtection {
  id: string;
  kind: 'node' | 'group' | 'stage' | 'edge';
  reason: string;
}
export interface WorkflowLayoutChanges {
  nodeIds: string[];
  edgeIds: string[];
  groupIds: string[];
  stageIds: string[];
}
export interface WorkflowLayoutMetrics {
  area: number;
  width: number;
  height: number;
  crossings: number;
  bends: number;
  totalLength: number;
  localBalance: number;
  displacement: number;
  score: number;
}
export interface WorkflowLayoutResult<T extends WorkflowLayoutDocument = WorkflowLayoutDocument> {
  document: T;
  quality: WorkflowLayoutQuality;
  version: string;
  status: 'candidate' | 'unchanged' | 'blocked';
  changes: WorkflowLayoutChanges;
  protection: WorkflowLayoutProtection[];
  metrics: { before: WorkflowLayoutMetrics; after: WorkflowLayoutMetrics };
}
