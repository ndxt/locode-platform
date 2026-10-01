import type { DatabaseCompareResult } from '../types';
import { normalizeDatabaseIdentifier } from '../table-identity';

/** Resolve from published metadata, never from a graph, physical or draft ID. */
export function resolveTableDataSource(
  result: DatabaseCompareResult | undefined,
  tableName: string,
) {
  const name = normalizeDatabaseIdentifier(tableName);
  const matches =
    result?.metadataSnapshot.tables.filter(
      (table) => normalizeDatabaseIdentifier(table.tableName) === name,
    ) ?? [];
  if (!result) return { reason: '正在读取数据库元数据，请稍候。' };
  if (matches.length > 1)
    return { reason: '表名对应多份元数据，暂时无法确定数据来源，请检查元数据登记。' };
  const metadata = matches[0];
  if (!metadata?.id?.trim()) {
    return {
      reason:
        '当前表尚未登记有效元数据，无法读取表数据。可通过“同步”预览并登记元数据；这不代表表内没有数据。',
    };
  }
  const physical = result.physicalDrift.tables.find(
    (table) => normalizeDatabaseIdentifier(table.tableName) === name,
  );
  if (physical?.status === 'metadata_missing_in_physical') {
    return {
      metadata,
      reason: '元数据已登记，但本次检查未找到对应的物理表，请检查数据库连接和表结构。',
    };
  }
  return { metadata, tableId: metadata.id.trim() };
}
