import { erText } from './i18n';
import { compareDatabaseSchemas } from './compare';
import { useDatabaseErStore } from './store';
import type {
  DatabaseResourceDraftOpenResult,
  DatabaseResourceSummary,
  DatabaseSchemaBundle,
} from './types';
import { describeIncompleteSchemaRead } from './components/er-canvas-startup';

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
  fileId: string;
  execute: (commandId: string, payload?: unknown) => unknown | Promise<unknown>;
  /** Whether the editor request still belongs to the active workspace. */
  isActive: () => boolean;
  /** Resource summary merged with the latest update result. */
  resource: DatabaseResourceSummary;
  debugSourcePrefix?: string;
  onWarning?: (message: string) => void;
}

/**
 * Refreshes the active design's members of the updated resource. Resource-only
 * contexts retain their complete resource read without a duplicate diff scan.
 */
export async function refreshLocodeResourceDraftAfterResourceUpdate(
  options: RefreshLocodeResourceDraftOptions,
): Promise<void> {
  if (!options.isActive()) {
    return;
  }
  try {
    const store = useDatabaseErStore.getState();
    const document = store.documentsByFileId[options.fileId];
    if (document?.docId || document?.resources?.length) {
      const resourceId = options.resource.serviceId;
      const defaultResourceId =
        document.resources?.length === 1
          ? document.resources[0]!.resourceId
          : document.locodeResource?.serviceId;
      const bundle = (await options.execute('locode.database.refreshTables', {
        fileId: options.fileId,
        resourceIds: document.resources?.map((ref) => ref.resourceId) ?? [resourceId],
        targets: document.nodes
          .filter((node) => (node.data.resourceId ?? defaultResourceId) === resourceId)
          .map((node) => ({ resourceId, tableName: node.data.tableName })),
      })) as DatabaseSchemaBundle | undefined;
      const current = useDatabaseErStore.getState();
      const currentDocument = current.documentsByFileId[options.fileId];
      if (
        !options.isActive() ||
        current.activeDatabaseId !== options.fileId ||
        !currentDocument ||
        currentDocument.docId !== document.docId
      )
        return;
      if (!bundle) {
        options.onWarning?.(erText('ui.failedToLoadDatabaseComparisonResults2'));
        return;
      }
      current.setCompareResult(
        options.fileId,
        compareDatabaseSchemas(currentDocument, bundle.metadata, {
          draftSnapshot: bundle.draft,
          physicalDrift: bundle.physicalDrift,
          scannedAt: bundle.scannedAt,
          debugDifferences: true,
          debugSource: `${options.debugSourcePrefix ?? 'resourceEditor.refreshDraft'}:refreshTables`,
        }),
      );
      const warning = describeIncompleteSchemaRead(bundle, currentDocument.resources);
      if (warning) options.onWarning?.(warning);
      return;
    }
    const refreshedDraft = (await options.execute('locode.database.openResourceDraft', {
      resource: options.resource,
      openTab: false,
      refreshSchemaBundle: true,
    })) as DatabaseResourceDraftOpenResult | undefined;

    if (
      !options.isActive() ||
      !refreshedDraft ||
      useDatabaseErStore.getState().activeDatabaseId !== store.activeDatabaseId
    ) {
      return;
    }

    const warning = applyResourceDraftResultToStore(refreshedDraft, {
      ...(options.debugSourcePrefix ? { debugSourcePrefix: options.debugSourcePrefix } : {}),
    });
    if (warning) {
      options.onWarning?.(warning);
    }
  } catch (cause) {
    if (options.isActive()) {
      options.onWarning?.(cause instanceof Error ? cause.message : String(cause));
    }
  }
}
