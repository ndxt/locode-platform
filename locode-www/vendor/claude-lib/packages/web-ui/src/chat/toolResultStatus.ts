import type { ToolTimelineItem } from './types.js';

/** Classify runtime evidence, never infer success or execution from result prose. */
export function toolResultStatus(isError: boolean, errorCode?: string): ToolTimelineItem['status'] {
  if (!isError) return 'succeeded';
  if (errorCode === 'TOOL_READ_BACKOFF' || errorCode === 'TOOL_RETRY_BACKOFF') return 'deferred';
  return 'error';
}

export function isFinishedToolStatus(status: ToolTimelineItem['status']): boolean {
  return ['succeeded', 'error', 'deferred', 'incomplete'].includes(status);
}
