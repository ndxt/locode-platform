import type {
  MetadataColumn,
  MetadataIndex,
  MetadataJson,
  MetadataRecord,
  MetadataTable,
} from './types';

export function ensureMetadataJson(formData?: MetadataTable): MetadataJson {
  const target = formData ?? {};
  if (!target.metadataJson) {
    target.metadataJson = {
      columns: Array.from({ length: 5 }, (_, index) => ({
        key: index + 1,
        index: index + 1,
        fieldType: 'string',
        maxLength: '32',
      })),
      indexes: [],
    };
  }
  target.metadataJson.columns = (target.metadataJson.columns ?? []).map((item, index) => ({
    key: item.key ?? index + 1,
    index: item.index ?? index + 1,
    ...item,
  }));
  target.metadataJson.indexes = target.metadataJson.indexes ?? [];
  return target.metadataJson;
}

export function syncRow<T extends MetadataRecord>(list: T[], row?: MetadataRecord): T[] {
  if (!row) return [...list];
  const index = list.findIndex(
    (item) => item === row || item.key === row.key || item.index === row.index,
  );
  if (index > -1) {
    const target = list[index];
    if (target) {
      Object.assign(target, row);
    }
  }
  return [...list];
}

export function normalizeColumns(columns: MetadataColumn[] = []): MetadataColumn[] {
  return columns.map((item, index) => ({ key: item.key ?? index + 1, index: index + 1, ...item }));
}

export function normalizeIndexes(indexes: MetadataIndex[] = []): MetadataIndex[] {
  return indexes.map((item, index) => ({ key: item.key ?? index + 1, index: index + 1, ...item }));
}

export function stringifyValue(value: unknown): string {
  if (value === undefined || value === null) return '';
  return typeof value === 'string' ? value : JSON.stringify(value);
}
