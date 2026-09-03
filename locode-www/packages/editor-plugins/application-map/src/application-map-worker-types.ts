import type { ApplicationMapGraphDiff } from '@shenbi/application-map';
import type { ApplicationMapLayoutResult, ApplicationMapLayoutTopology } from './layout-protocol';

/** Schema-free records copied to the baseline diff Worker. Parallel arrays avoid per-record objects. */
export interface ApplicationMapCompactGraph {
  nodeIds: string[];
  nodeFingerprints: string[];
  featureIds: string[];
  featureFingerprints: string[];
  menuItemIds: string[];
  menuItemFingerprints: string[];
  edgeIds: string[];
  edgeFingerprints: string[];
  resourceIds: string[];
  resourceFingerprints: string[];
}

export interface ApplicationMapLayoutWorkerRequest {
  id: number;
  topology: ApplicationMapLayoutTopology;
  direction: 'horizontal' | 'vertical';
}

export interface ApplicationMapDiffWorkerRequest {
  id: number;
  before: ApplicationMapCompactGraph;
  after: ApplicationMapCompactGraph;
}

export type ApplicationMapLayoutWorkerResponse =
  ApplicationMapWorkerResponse<ApplicationMapLayoutResult>;
export type ApplicationMapDiffWorkerResponse =
  ApplicationMapWorkerResponse<ApplicationMapGraphDiff>;

export type ApplicationMapWorkerResponse<T> =
  | { id: number; ok: true; result: T }
  | { id: number; ok: false; error: string };
