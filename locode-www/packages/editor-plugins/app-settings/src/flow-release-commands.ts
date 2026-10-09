export const FLOW_RELEASE_COMMANDS = {
  history: 'locode.flowRelease.history',
  definition: 'locode.flowRelease.definition',
  publish: 'locode.flowRelease.publish',
} as const;

export const FLOW_RELEASE_PANEL_ID = 'flow-release';

export interface FlowReleaseVersion {
  flowVersion: number;
  flowState: string;
  flowName?: string;
  flowPublishTime?: string | number | null;
  lastUpdateTime?: string | number | null;
  lastUpdator?: string | null;
  /** Directory label for the recorded author; never substitutes the current user. */
  lastUpdatorLabel?: string | null;
}

export interface FlowReleaseHistory {
  fileId: string;
  flowCode: string | null;
  versions: FlowReleaseVersion[];
}

export interface FlowReleaseDefinition {
  fileId: string;
  flowCode: string;
  flowVersion: number;
  content: string;
  document: unknown;
}

export interface FlowReleaseResult {
  fileId: string;
  flowCode: string;
  flowVersion: number;
  unchanged: boolean;
}
