import { normalizeDatabaseIdentifier, tableIdentityKey } from './table-identity';
import { canPublishTable } from './compare-kind';
import type {
  DatabaseCompareResult,
  DatabaseSchemaBundle,
  DatabaseTablePublishPreview,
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
}
export const tableOperationKey = (name: string, resourceId?: string) =>
  resourceId ? tableIdentityKey(resourceId, name) : normalizeDatabaseIdentifier(name);

// Callers freeze the database/view/selection scope before showing the review dialog.
export function buildTableOperationRows(
  comparison: DatabaseCompareResult,
  operation: TableOperation,
): TableOperationRow[] {
  if (comparison.byResource)
    return Object.entries(comparison.byResource).flatMap(([resourceId, part]) =>
      buildTableOperationRows(part, operation).map((row) => ({
        ...row,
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
  return [...keys].map((key) => {
    const table = compared.get(key);
    const draft = drafts.get(key);
    const meta = metadata.get(key);
    const real = physical.get(key);
    const publishStatus = draft?.publishStatus ?? table?.publishStatus;
    const pendingDraft = publishStatus === 'N' || publishStatus === 'W';
    // Type Z is a metadata-only placeholder, not a physical table.
    const physicalExists = Boolean(real?.physicalTable && real.physicalTable.tableType !== 'Z');
    const kind =
      meta && real?.status === 'metadata_missing_in_physical'
        ? 'physical_missing'
        : (table?.compareKind ?? (draft ? 'draft_only' : meta ? 'metadata_only' : 'physical_only'));
    const tableId = draft?.id ?? table?.draftTableId;
    const completed =
      operation === 'publish' || operation === 'revert'
        ? publishStatus === 'S'
        : kind === 'physical_missing'
          ? // 物理表已被删除：反向工程的完成态是"已标记待重建"（草稿回到新建 N），
            // 物理表在重建发布前仍缺失属预期，不能按 matched 核验。
            publishStatus === 'N'
          : Boolean(meta && real?.status === 'matched');
    const eligible =
      operation === 'publish'
        ? Boolean(tableId && canPublishTable(kind, publishStatus))
        : operation === 'revert'
          ? Boolean(meta && publishStatus !== 'S')
          : // 反向工程对物理表已删除的表也可执行：服务端会标记待重建而不报错。
            physicalExists || Boolean(meta);
    const status =
      kind === 'physical_missing'
        ? publishStatus === 'N'
          ? '待重建'
          : '物理表缺失'
        : publishStatus === 'N'
          ? '未发布'
          : publishStatus === 'W'
            ? '待发布更新'
            : kind === 'physical_only'
              ? '仅物理表'
              : real?.status === 'different'
                ? '物理结构有变化'
                : publishStatus === 'S'
                  ? '已发布'
                  : '无草稿';
    const reason = eligible
      ? ''
      : operation === 'sync'
        ? '没有物理表与元数据，无需反向工程'
        : operation === 'revert'
          ? !meta
            ? '新建草稿没有正式元数据，保留并跳过'
            : '没有待撤销变更'
          : !tableId
            ? '没有表结构草稿'
            : kind === 'physical_missing'
              ? '物理表已删除，请先反向工程标记重建'
              : publishStatus === 'S'
                ? '没有待发布变更'
                : '请先处理物理表与元数据差异';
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
      status,
      eligible,
      reason,
    };
  });
}

export function normalizeTablePublishPreview(value: unknown): DatabaseTablePublishPreview {
  const preview = value as DatabaseTablePublishPreview | undefined;
  if (
    !preview ||
    typeof preview.fingerprint !== 'string' ||
    !preview.fingerprint ||
    !Array.isArray(preview.sql)
  )
    throw new Error('未取得完整的发布预览，请检查服务端版本并重新预览。');
  return preview;
}

export interface TableOperationService {
  assertReady(): void;
  read(): Promise<TableOperationRow[]>;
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
      report({ phase: 'checking', message: '核对已确认的 SQL' });
      const currentPreview = await service.preview(row);
      if (
        !confirmedPreview?.fingerprint ||
        currentPreview.fingerprint !== confirmedPreview.fingerprint
      ) {
        return { phase: 'failed', message: '草稿、正式基线或元数据已变化，请重新预览并确认。' };
      }
    }
    service.assertReady();
    report({ phase: 'running', message: operation === 'publish' ? '正在发布' : '正在同步' });
    writeStarted = true;
    const bundle = await service.write(row, confirmedPreview);
    writeReturned = true;
    report({ phase: 'checking', message: '核对服务端结果' });
    const rows = bundle ? service.accept(bundle) : await service.read();
    if (!completed(rows, row)) throw new Error('服务端尚未确认操作完成');
    return {
      phase: 'success',
      message:
        operation === 'publish' && confirmedPreview?.sql.length === 0
          ? '已发布元数据，无需执行 DDL'
          : '已完成并核对',
    };
  } catch (error) {
    // Metadata readback cannot confirm that a physical table was added to this design/group.
    if (row.associate || (error as { code?: string })?.code === 'DATABASE_IMPORT_INCOMPLETE')
      return { phase: 'failed', message: errorMessage(error) };
    if ((error as { code?: string })?.code === 'DATABASE_TARGET_PROTECTED')
      // 本地编辑保护（未保存的表结构/设计文件修改）不允许静默跳过：明确判为失败，
      // 提示操作人员先保存；保存确认后可用面板的"仅重试失败项"继续执行。
      return {
        phase: 'failed',
        message: `发布被本地编辑保护阻止（${errorMessage(error)}）。请先保存文档中的未保存修改（Ctrl+S），确认保存后再重试发布。`,
      };
    if ((error as { committed?: boolean })?.committed)
      return { phase: 'success', message: `操作已成功，但刷新失败：${errorMessage(error)}` };
    if (!writeStarted) return { phase: 'failed', message: errorMessage(error) };
    report({ phase: 'checking', message: '请求异常，正在核对服务端状态' });
    try {
      const rows = await service.read();
      if (completed(rows, row)) return { phase: 'success', message: '已核实服务端操作成功' };
    } catch {
      /* Keep the write outcome uncertain if readback is unavailable. */
    }
    return {
      phase: !writeReturned && isDefiniteRejection(error) ? 'failed' : 'uncertain',
      message: errorMessage(error),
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
          ? { phase: 'success', message: '已核实服务端操作成功' }
          : result,
      ];
    }),
  ) as Record<string, TableOperationResult>;
}
