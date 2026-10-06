import { erText } from '../i18n';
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
  if (!result) return { reason: erText('ui.loadingDatabaseMetadataPleaseWait') };
  if (matches.length > 1)
    return {
      reason: erText('ui.multipleMetadataEntriesExistForThisTableNameCheckTheMetadataRegistration'),
    };
  const metadata = matches[0];
  if (!metadata?.id?.trim()) {
    return {
      reason: erText('ui.thisTableHasNoValidMetadataRegistrationSoItsRecordsCannotBe'),
    };
  }
  const physical = result.physicalDrift.tables.find(
    (table) => normalizeDatabaseIdentifier(table.tableName) === name,
  );
  if (physical?.status === 'metadata_missing_in_physical') {
    return {
      metadata,
      reason: erText('ui.metadataIsRegisteredButThePhysicalTableWasNotFoundCheckThe'),
    };
  }
  return { metadata, tableId: metadata.id.trim() };
}
