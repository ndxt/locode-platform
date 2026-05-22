import { isMockDatabaseDocument } from '../mock-data';
import type { DatabaseCompareResult, DatabaseERDocument } from '../types';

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
