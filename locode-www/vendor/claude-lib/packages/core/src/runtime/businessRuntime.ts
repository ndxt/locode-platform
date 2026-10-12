/** Transport into the existing authenticated application business runtime.
 * Credentials and the current person belong to the host, never model arguments.
 */
export interface BusinessRuntimeAdapter {
  request(input: {
    method: 'GET' | 'POST' | 'PUT' | 'DELETE';
    /** An allowlisted relative runtime route selected by the service. */
    path: string;
    body?: unknown;
    signal?: AbortSignal;
  }): Promise<unknown>;
}

/** A read-only summary of the authenticated person's active tasks in one application. */
export interface PersonalTaskSummary {
  totalTasks: number | null;
  observedTasks: number;
  summaryComplete: boolean;
  itemsTruncated: boolean;
  typeSummaryTruncated: boolean;
  byType: Array<{ type: string; count: number }>;
  tasks: Array<{ type: string; node: string }>;
}

/**
 * Runtime service contract for querying tasks. Implementations derive the person and
 * application from the authenticated host session; model arguments cannot select either.
 */
export interface PersonalTaskQueryService {
  list(input: {
    applicationId: string;
    topUnit: string;
    userId: string;
    headers: Headers;
    policyDigest: string;
    signal?: AbortSignal;
  }): Promise<PersonalTaskSummary>;
}
