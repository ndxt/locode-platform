import type { BackgroundTask } from '@shenbi/editor-ui';

export interface CanvasBusyState {
  token: number;
  message: string;
}

export interface CanvasBusyStatus {
  message: string;
  progressText?: string;
  progressPercent?: number;
}

function clampProgressPercent(value: number): number {
  return Math.max(0, Math.min(100, value));
}

export function buildCanvasBusyStatus(
  databaseDiffTask: BackgroundTask | undefined,
  localBusyState: CanvasBusyState | null,
): CanvasBusyStatus | null {
  if (databaseDiffTask?.kind === 'database-diff' && databaseDiffTask.status === 'running') {
    if (databaseDiffTask.total > 0) {
      const current = Math.max(0, Math.min(databaseDiffTask.current, databaseDiffTask.total));
      return {
        message: databaseDiffTask.message ?? databaseDiffTask.title,
        progressText: `${current}/${databaseDiffTask.total}`,
        progressPercent: clampProgressPercent((current / databaseDiffTask.total) * 100),
      };
    }

    return {
      message: databaseDiffTask.message ?? databaseDiffTask.title,
    };
  }

  if (localBusyState) {
    return {
      message: localBusyState.message,
    };
  }

  return null;
}
