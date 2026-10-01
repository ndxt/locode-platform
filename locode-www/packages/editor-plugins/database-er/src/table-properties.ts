import { normalizeDatabaseIdentifier } from './table-identity';
import type { TableBusinessProperties, TablePropertyValues } from './types';

export const tableBusinessPropertyKeys = [
  'deleteTagField',
  'checkVersionField',
  'fulltextSearch',
  'writeOptLog',
] as const;

/** Keep the four MetaTable configuration fields on both live and saved snapshots. */
export function readTableBusinessProperties(
  value: Record<string, unknown>,
): TableBusinessProperties {
  return Object.fromEntries(
    tableBusinessPropertyKeys
      .filter((key) => typeof value[key] === 'string')
      .map((key) => [key, value[key]]),
  );
}

export function toTablePropertyValues(
  table: {
    resourceId?: string | undefined;
    tableName: string;
    tableLabelName?: string | undefined;
    tableComment?: string | undefined;
  } & TableBusinessProperties,
): TablePropertyValues {
  return {
    ...(table.resourceId ? { resourceId: table.resourceId } : {}),
    tableName: normalizeDatabaseIdentifier(table.tableName),
    tableLabelName: table.tableLabelName ?? '',
    tableComment: table.tableComment ?? '',
    deleteTagField: table.deleteTagField ?? '',
    checkVersionField: table.checkVersionField ?? '',
    fulltextSearch: table.fulltextSearch === 'T' ? 'T' : 'F',
    writeOptLog: table.writeOptLog === 'T' ? 'T' : 'F',
  };
}
