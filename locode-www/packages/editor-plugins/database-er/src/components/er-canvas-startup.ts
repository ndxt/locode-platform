import { isMockDatabaseDocument } from '../mock-data';
import type { DatabaseCompareResult, DatabaseERDocument } from '../types';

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
