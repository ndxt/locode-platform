import { erText, ErDisplayError, erMessage } from './i18n';
import { normalizeDatabaseIdentifier, tableIdentityKey } from './table-identity';
import { canPublishTable } from './compare-kind';
import {
  assessTableStructure,
  getTableStructureStatusLabel,
  getTableStructureStatusDescription,
} from './table-structure-status';
import type {
  DatabaseCompareResult,
  DatabaseSchemaBundle,
  DatabaseTablePublishPreview,
  DatabaseTablePublishReceipt,
  DraftPublishStatus,
  TableStructureStatus,
} from './types';

export type TableOperation = 'sync' | 'revert' | 'publish';
export interface TableOperationRow {
  key: string;
  resourceId?: string;
  /** Physical database import: also associate this shared table with the current group. */
  associate?: boolean;
  metadataTableId?: string;
  completed?: boolean;
  tableName: string;
  label: string;
  tableId?: string;
  pendingDraft: boolean;
  status: string;
  structureStatus?: TableStructureStatus;
  publicationStatus?: DraftPublishStatus;
  publishStatusCheckError?: string;
  pendingRebuild?: boolean;
  eligible: boolean;
  reason: string;
}
export type TableOperationPhase =
  | 'previewing'
  | 'ready'
  | 'running'
  | 'checking'
  | 'success'
  | 'skipped'
  | 'failed'
  | 'uncertain';
export interface TableOperationResult {
  phase: TableOperationPhase;
  message: string;
  publicationReceipt?: DatabaseTablePublishReceipt;
}
export const tableOperationKey = (name: string, resourceId?: string) =>
  resourceId ? tableIdentityKey(resourceId, name) : normalizeDatabaseIdentifier(name);

export function defaultTableOperationSelection(
  rows: TableOperationRow[],
  operation: TableOperation,
  explicitTableKey?: string,
): string[] {
  return rows
    .filter(
      (row) =>
        row.eligible &&
        (explicitTableKey
          ? row.key === explicitTableKey
          : operation !== 'sync' ||
            row.structureStatus === 'db_meta_different' ||
            row.structureStatus === 'metadata_missing'),
    )
    .map((row) => row.key);
}

// Callers freeze the database/view/selection scope before showing the review dialog.
export function buildTableOperationRows(
  comparison: DatabaseCompareResult,
  operation: TableOperation,
): TableOperationRow[] {
  if (comparison.byResource)
    return Object.entries(comparison.byResource).flatMap(([resourceId, part]) =>
      buildTableOperationRows(part, operation).map((row) => ({
        ...row,
        get status() {
          return row.status;
        },
        get reason() {
          return row.reason;
        },
        resourceId,
        key: tableOperationKey(row.tableName, resourceId),
      })),
    );
  const resourceId = comparison.tables.find((table) => table.resourceId)?.resourceId;
  const drafts = new Map(
    comparison.draftSnapshot.tables.map((t) => [tableOperationKey(t.tableName), t]),
  );
  const metadata = new Map(
    comparison.metadataSnapshot.tables.map((t) => [tableOperationKey(t.tableName), t]),
  );
  const physical = new Map(
    comparison.physicalDrift.tables.map((t) => [tableOperationKey(t.tableName), t]),
  );
  const compared = new Map(comparison.tables.map((t) => [tableOperationKey(t.tableName), t]));
  const keys = new Set([
    ...compared.keys(),
    ...drafts.keys(),
    ...metadata.keys(),
    ...physical.keys(),
  ]);
  const rows = [...keys].map((key) => {
    const table = compared.get(key);
    const draft = drafts.get(key);
    const meta = metadata.get(key);
    const real = physical.get(key);
    const publishStatus = draft?.publishStatus ?? table?.publishStatus;
    const hasDraftTable = comparison.draftSnapshot.source !== 'document' && Boolean(draft);
    const assessment = assessTableStructure({
      draft: comparison.draftSnapshot.source === 'document' ? undefined : draft,
      metadata: meta,
      physical: real,
      comparison: table,
      draftReadStatus:
        comparison.draftSnapshot.source === 'document'
          ? 'incomplete'
          : comparison.draftSnapshot.readStatus,
      metadataReadStatus: comparison.metadataSnapshot.readStatus,
      draftTableReadStatus: comparison.draftSnapshot.tableReadStatus?.[key],
      metadataTableReadStatus: comparison.metadataSnapshot.tableReadStatus?.[key],
      physicalDrift: comparison.physicalDrift,
    });
    const structureStatus = table?.structureStatus ?? assessment.structureStatus;
    const pendingRebuild = assessment.pendingRebuild;
    const pendingDraft = publishStatus === 'N' || publishStatus === 'W';
    // Type Z is a metadata-only placeholder, not a physical table.
    const physicalExists = Boolean(real?.physicalTable && real.physicalTable.tableType !== 'Z');
    const kind =
      meta && real?.status === 'metadata_missing_in_physical'
        ? 'physical_missing'
        : (table?.compareKind ?? (draft ? 'draft_only' : meta ? 'metadata_only' : 'physical_only'));
    const tableId = draft?.id ?? table?.draftTableId;
    const completed =
      operation === 'publish'
        ? publishStatus === 'S' && structureStatus === 'synced'
        : operation === 'revert'
          ? publishStatus === 'S'
          : kind === 'physical_missing'
            ? // 物理表已被删除：反向工程的完成态是"已标记待重建"（草稿回到新建 N），
              // 物理表在重建发布前仍缺失属预期，不能按 matched 核验。
              pendingRebuild && publishStatus === 'N'
            : Boolean(meta && real?.status === 'matched');
    const eligible =
      operation === 'publish'
        ? Boolean(
            hasDraftTable &&
            tableId &&
            canPublishTable(kind, publishStatus, structureStatus, hasDraftTable),
          )
        : operation === 'revert'
          ? Boolean(meta && publishStatus !== 'S' && structureStatus !== 'unverified')
          : // 反向工程对物理表已删除的表也可执行：服务端会标记待重建而不报错。
            structureStatus !== 'unverified' && (physicalExists || Boolean(meta));
    const status = () => getTableStructureStatusLabel(structureStatus);
    const reason = () =>
      eligible
        ? ''
        : structureStatus === 'unverified' || structureStatus === 'db_meta_different'
          ? getTableStructureStatusDescription(structureStatus)
          : operation === 'sync'
            ? erText('ui.thereIsNoPhysicalTableOrMetadataReverseEngineeringIsUnnecessary')
            : operation === 'revert'
              ? !meta
                ? erText('ui.theNewDraftHasNoPublishedMetadataItIsPreservedAndSkipped')
                : erText('ui.noChangesToRevert')
              : !hasDraftTable || !tableId
                ? erText('ui.noTableDefinitionDraft')
                : publishStatus === 'S'
                  ? erText('ui.noChangesToPublish')
                  : erText('ui.resolvePhysicalTableAndMetadataDifferencesFirst');
    return {
      key: resourceId
        ? tableOperationKey(
            table?.tableName ?? draft?.tableName ?? meta?.tableName ?? real!.tableName,
            resourceId,
          )
        : key,
      ...(resourceId ? { resourceId } : {}),
      tableName: table?.tableName ?? draft?.tableName ?? meta?.tableName ?? real!.tableName,
      label:
        draft?.tableLabelName ?? meta?.tableLabelName ?? real?.physicalTable?.tableLabelName ?? '',
      ...(tableId ? { tableId } : {}),
      ...(meta?.id ? { metadataTableId: meta.id } : {}),
      completed,
      pendingDraft,
      structureStatus,
      ...(publishStatus ? { publicationStatus: publishStatus } : {}),
      ...(draft?.publishStatusCheckError
        ? { publishStatusCheckError: draft.publishStatusCheckError }
        : {}),
      pendingRebuild,
      get status() {
        return status();
      },
      eligible,
      get reason() {
        return reason();
      },
    };
  });
  return operation === 'sync'
    ? rows.filter((row) => row.structureStatus !== 'physical_only')
    : rows;
}

export function normalizeTablePublishPreview(value: unknown): DatabaseTablePublishPreview {
  const preview = value as DatabaseTablePublishPreview | undefined;
  if (
    !preview ||
    typeof preview.fingerprint !== 'string' ||
    !preview.fingerprint ||
    !Array.isArray(preview.sql)
  )
    throw new ErDisplayError(
      erMessage('ui.theCompletePublishingPreviewWasNotReceivedCheckTheServerVersionAnd'),
    );
  return preview;
}

export interface TableOperationService {
  assertReady(): void;
  read(targets?: TableOperationRow[]): Promise<TableOperationRow[]>;
  readDatabase?(resourceId: string): Promise<TableOperationRow[]>;
  preview(row: TableOperationRow): Promise<DatabaseTablePublishPreview>;
  write(
    row: TableOperationRow,
    preview?: DatabaseTablePublishPreview,
  ): Promise<DatabaseSchemaBundle | undefined>;
  accept(bundle: DatabaseSchemaBundle): TableOperationRow[];
}

const errorMessage = (error: unknown) => (error instanceof Error ? error.message : String(error));
function isDefiniteRejection(error: unknown) {
  const status = (error as { status?: number } | null)?.status;
  // Locode also exposes explicit business validation codes in the 700+ range.
  return (
    typeof status === 'number' &&
    ((status >= 400 && status < 500 && status !== 408) || status >= 600)
  );
}
function completed(rows: TableOperationRow[], row: TableOperationRow) {
  const current = rows.find((item) => item.key === row.key);
  return current?.completed === true;
}

// Used by both entry points. A write may have succeeded even when refreshing its response failed.
export async function executeTableOperation(
  service: TableOperationService,
  operation: TableOperation,
  row: TableOperationRow,
  confirmedPreview: DatabaseTablePublishPreview | undefined,
  report: (result: TableOperationResult) => void,
): Promise<TableOperationResult> {
  let writeStarted = false;
  let writeReturned = false;
  try {
    service.assertReady();
    if (!row.eligible) return { phase: 'skipped', message: row.reason };
    if (operation !== 'sync') {
      report({
        phase: 'checking',
        get message() {
          return erText('ui.verifyingConfirmedSQL');
        },
      });
      const currentPreview = await service.preview(row);
      if (
        !confirmedPreview?.fingerprint ||
        currentPreview.fingerprint !== confirmedPreview.fingerprint
      ) {
        return {
          phase: 'failed',
          get message() {
            return erText('ui.tablePreviewStateChanged');
          },
        };
      }
    }
    service.assertReady();
    report({
      phase: 'running',
      get message() {
        return operation === 'publish' ? erText('ui.publishing') : erText('ui.synchronizing');
      },
    });
    writeStarted = true;
    const bundle = await service.write(row, confirmedPreview);
    writeReturned = true;
    report({
      phase: 'checking',
      get message() {
        return erText('ui.verifyingServerResults');
      },
    });
    const rows = bundle ? service.accept(bundle) : await service.read([row]);
    if (!completed(rows, row))
      throw new ErDisplayError(erMessage('ui.theServerHasNotConfirmedOperationCompletion'));
    return {
      phase: 'success',
      get message() {
        return operation === 'publish' && confirmedPreview?.sql.length === 0
          ? erText('ui.metadataPublishedNoDDLRequired')
          : erText('ui.completedAndVerified');
      },
    };
  } catch (error) {
    // The host attaches only the server receipt matching the requested database and draft.
    // Keep partial execution evidence instead of reducing a SQL failure to a generic message.
    const publicationReceipt =
      operation === 'publish'
        ? (error as { publicationReceipt?: DatabaseTablePublishReceipt } | null)?.publicationReceipt
        : undefined;
    const details = publicationReceipt ? { publicationReceipt } : {};
    const publicationOutcomeUnknown =
      operation === 'publish' &&
      (error as { publicationOutcomeUnknown?: boolean } | null)?.publicationOutcomeUnknown === true;
    const message = publicationReceipt?.errors.length
      ? publicationReceipt.errors[0]!.split(/\r?\n/, 1)[0]!
      : errorMessage(error);
    if (publicationReceipt?.status === 'failed')
      // An explicit failure can include completed DDL. It is neither an unknown timeout nor
      // proof of rollback; retain the receipt and require a fresh preview for any retry.
      return { phase: 'failed', message, ...details };
    // Metadata readback cannot confirm that a physical table was added to this design/group.
    if (row.associate || (error as { code?: string })?.code === 'DATABASE_IMPORT_INCOMPLETE')
      return { phase: 'failed', message: errorMessage(error) };
    if ((error as { code?: string })?.code === 'DATABASE_TARGET_PROTECTED')
      // 本地编辑保护（未保存的表结构/设计文件修改）不允许静默跳过：明确判为失败，
      // 提示操作人员先保存；保存确认后可用面板的"仅重试失败项"继续执行。
      return {
        phase: 'failed',
        get message() {
          return erText(
            'ui.publishingIsBlockedByLocalEditProtectionSaveUnsavedDocumentChangesCtrl',
            { value1: errorMessage(error) },
          );
        },
      };
    if ((error as { committed?: boolean })?.committed)
      return {
        phase: 'success',
        get message() {
          return erText('ui.theOperationSucceededButRefreshingFailed', {
            value1: errorMessage(error),
          });
        },
      };
    if (!writeStarted) return { phase: 'failed', message, ...details };
    report({
      phase: 'checking',
      get message() {
        return erText('ui.requestErrorVerifyingServerStatus');
      },
    });
    try {
      const rows = await service.read([row]);
      if (completed(rows, row))
        return {
          phase: 'success',
          ...details,
          get message() {
            return erText('ui.serverOperationSuccessVerified');
          },
        };
    } catch {
      /* Keep the write outcome uncertain if readback is unavailable. */
    }
    return {
      phase:
        !publicationReceipt &&
        !publicationOutcomeUnknown &&
        !writeReturned &&
        isDefiniteRejection(error)
          ? 'failed'
          : 'uncertain',
      message,
      ...details,
    };
  }
}

export function reconcileTableOperationResults(
  results: Record<string, TableOperationResult>,
  rows: TableOperationRow[],
) {
  return Object.fromEntries(
    Object.entries(results).map(([key, result]) => {
      const row = rows.find((item) => item.key === key);
      return [
        key,
        result.phase === 'uncertain' && row && completed(rows, row)
          ? {
              ...result,
              phase: 'success',
              get message() {
                return erText('ui.serverOperationSuccessVerified');
              },
            }
          : result,
      ];
    }),
  ) as Record<string, TableOperationResult>;
}
