import { isMockDatabaseDocument } from '../mock-data';
import type { DatabaseCompareResult, DatabaseERDocument } from '../types';

/** Let loading feedback reach a painted frame before preparing a large ER graph. */
export function waitForErCanvasPaint(): Promise<void> {
  return new Promise((resolve) => {
    let frame: number | undefined;
    const finish = () => {
      clearTimeout(timeout);
      if (frame !== undefined) cancelAnimationFrame(frame);
      resolve();
    };
    // Hidden documents can suspend animation frames; do not suspend data loading.
    const timeout = setTimeout(finish, 50);
    if (typeof requestAnimationFrame === 'function') {
      frame = requestAnimationFrame(() => {
        frame = requestAnimationFrame(finish);
      });
    }
  });
}

export interface ErCanvasResourceLoadState {
  fileId: string;
  token: number;
  status: 'loading' | 'ready' | 'error';
  message?: string;
}

function isDatabaseAiContextContent(
  value: unknown,
): value is { type: 'database-er-ai-context' | 'database-er-ai-table-context' } {
  return (
    Boolean(value) &&
    typeof value === 'object' &&
    ((value as { type?: unknown }).type === 'database-er-ai-context' ||
      (value as { type?: unknown }).type === 'database-er-ai-table-context')
  );
}

export function shouldDeferInitialCompareDisplay(options: {
  hasFileId: boolean;
  hasAutoDiffRun: boolean;
  document: DatabaseERDocument;
  compareResult: DatabaseCompareResult | undefined;
}) {
  if (!options.hasFileId || options.compareResult || options.hasAutoDiffRun) {
    return false;
  }
  return !isMockDatabaseDocument(options.document);
}

export function shouldRefreshLocodeResourceFromExternalContent(options: {
  hasFileId: boolean;
  isLocodeResourceFile: boolean;
  hasCommandAccess: boolean;
  content: unknown;
  previousContent: unknown;
}) {
  if (!options.hasFileId || !options.isLocodeResourceFile || !options.hasCommandAccess) {
    return false;
  }
  if (isDatabaseAiContextContent(options.content)) {
    return false;
  }
  return options.previousContent !== options.content;
}
