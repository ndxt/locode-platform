import type { Entry, Source, Tag } from './types';

export type SubmissionStatus = 'reviewing' | 'ready' | 'publishing' | 'published' | 'no_release';
export type SubmissionProposal = 'add' | 'revise' | 'reuse';

export interface SubmissionItem {
  itemId: string;
  artifactRef: string;
  anchor: string;
  permission: string;
  proposal: SubmissionProposal;
  rationale: string;
  excerpt?: string;
  targetRef?: string;
  baseHash?: string;
  entry: Entry;
  sources: Source[];
  tagDefinitions?: Tag[];
}

export interface SubmissionDecision {
  decision: SubmissionProposal | 'reject' | 'pending';
  targetRef?: string;
  baseHash?: string;
  entry?: Entry;
  sources?: Source[];
  tagDefinitions?: Tag[];
  publishedRef?: string;
}

export interface SubmissionHeader {
  submissionId: string;
  applicationId: string;
  topUnit: string;
  creator: string;
  creatorName?: string;
  createTime: string | number;
  lastUpdator: string;
  lastUpdatorName?: string;
  lastUpdateTime: string | number;
  reviewer?: string;
  reviewerName?: string;
  reviewTime?: string | number;
  reviewComments?: string;
  statusCode: SubmissionStatus;
  revisionNo: number;
}

export interface SubmissionDetail extends SubmissionHeader {
  notes?: string;
  permission?: string;
  operationId?: string;
  releaseId: string;
  baseSubmissionId?: string;
  items: SubmissionItem[];
  decisions: Record<string, SubmissionDecision>;
}

export interface SubmissionApplication {
  eligible: boolean;
  releases: { releaseId: string; version: string; commitId: string }[];
  reason?: string;
  releaseId?: string;
  submissionId: string;
  lastPublished?: SubmissionHeader;
  latest?: SubmissionHeader;
  history: SubmissionHeader[];
  historyTotal: number;
}
