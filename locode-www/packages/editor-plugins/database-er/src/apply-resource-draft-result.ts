import { erText } from './i18n';
import { compareDatabaseSchemas } from './compare';
import { useDatabaseErStore } from './store';
import type { DatabaseResourceDraftOpenResult, DatabaseResourceSummary } from './types';

export interface ApplyResourceDraftResultOptions {
  /**
   * Whether the opened draft becomes the active database in the store.
   * Defaults to `true`.
   */
  activate?: boolean;
  /**
   * Prefix for the compare debug source label. Defaults to
   * `database.openResourceDraft`.
   */
  debugSourcePrefix?: string;
}

/**
 * Applies a `locode.database.openResourceDraft` /
 * `locode.database.openTableDesignDocument` /
 * `locode.database.openTableDesignNode` result to the global database-er
 * store: document content, active database id, focused compare table, and
 * the compare result (or clears it when the schema scan failed).
 *
 * Returns a user-facing warning message when the physical scan failed, so
 * callers can surface it through their own notification channel while
 * keeping the original call ordering intact.
 */
export function applyResourceDraftResultToStore(
  result: DatabaseResourceDraftOpenResult,
  options?: ApplyResourceDraftResultOptions,
): string | undefined {
  const {
    setDocument,
    setActiveDatabaseId,
    setFocusedCompareTable,
    setCompareResult,
    clearCompareResult,
  } = useDatabaseErStore.getState();

  const nextDocument = result.document;
  setDocument(result.fileId, nextDocument);
  if (options?.activate ?? true) {
    setActiveDatabaseId(result.fileId);
  }
  setFocusedCompareTable(result.fileId, undefined);

  if (result.schemaBundle) {
    setCompareResult(
      result.fileId,
      compareDatabaseSchemas(nextDocument, result.schemaBundle.metadata, {
        draftSnapshot: result.schemaBundle.draft,
        physicalDrift: result.schemaBundle.physicalDrift,
        scannedAt: result.schemaBundle.scannedAt,
        debugDifferences: true,
        debugSource: `${options?.debugSourcePrefix ?? 'database.openResourceDraft'}:${
          result.schemaBundleSource ?? 'unknown'
        }`,
      }),
    );
  } else if (result.scanError) {
    clearCompareResult(result.fileId);
  }

  if (result.scanError) {
    return erText('ui.failedToLoadPhysicalTablesRetryLater', { value1: result.scanError });
  }

  return undefined;
}

export interface RefreshLocodeResourceDraftOptions {
  execute: (commandId: string, payload?: unknown) => unknown | Promise<unknown>;
  /** Whether the editor request still belongs to the active workspace. */
  isActive: () => boolean;
  /** Resource summary merged with the latest update result. */
  resource: DatabaseResourceSummary;
  debugSourcePrefix?: string;
  onWarning?: (message: string) => void;
}

/**
 * Re-opens a resource draft without opening a tab, applies the refreshed
 * result to the store, and enqueues a forced diff scan. Used after a
 * database resource connection is updated while its draft is active.
 */
export async function refreshLocodeResourceDraftAfterResourceUpdate(
  options: RefreshLocodeResourceDraftOptions,
): Promise<void> {
  if (!options.isActive()) {
    return;
  }
  const refreshedDraft = (await options.execute('locode.database.openResourceDraft', {
    resource: options.resource,
    openTab: false,
    refreshSchemaBundle: true,
  })) as DatabaseResourceDraftOpenResult | undefined;

  if (!options.isActive() || !refreshedDraft) {
    return;
  }

  const warning = applyResourceDraftResultToStore(refreshedDraft, {
    ...(options.debugSourcePrefix ? { debugSourcePrefix: options.debugSourcePrefix } : {}),
  });
  if (warning) {
    options.onWarning?.(warning);
  }

  void Promise.resolve(
    options.execute('locode.database.enqueueDiffScan', {
      fileId: refreshedDraft.fileId,
      force: true,
    }),
  ).catch(() => undefined);
}
