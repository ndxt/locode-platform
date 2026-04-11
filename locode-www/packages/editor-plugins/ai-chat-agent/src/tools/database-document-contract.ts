import {
  createBlankDatabaseDocument,
  normalizeDatabaseDocument,
} from '../../../database-er/src/document';
import type { DatabaseERDocument, DatabaseType } from '../../../database-er/src/types';

function sanitizeDatabaseDocumentId(name: string): string {
  const normalized = name
    .trim()
    .replace(/[^a-zA-Z0-9_-]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '');
  return normalized ? `db-${normalized}` : `db-${Date.now()}`;
}

function createLegacyShadowModelErrorMessage(fallbackName: string): Error {
  return new Error(
    [
      'Legacy shadow model payload is no longer supported.',
      'Model tasks must write real DatabaseERDocument objects with id, name, databaseType, nodes, edges, and groups.',
      `Database document skeleton example:\n${createDatabaseDocumentRepairHint(fallbackName)}`,
    ].join('\n'),
  );
}

export function createDatabaseDocumentSkeleton(
  name = '未命名数据库',
  databaseType: DatabaseType = 'mysql',
): Record<string, unknown> {
  const document = createBlankDatabaseDocument(name, databaseType);
  return {
    ...document,
    id: sanitizeDatabaseDocumentId(name),
  };
}

export function createDatabaseDocumentRepairHint(
  name = '业务数据库',
  databaseType: DatabaseType = 'mysql',
): string {
  return JSON.stringify(createDatabaseDocumentSkeleton(name, databaseType), null, 2);
}

export function normalizeDatabaseDocumentContent(
  content: Record<string, unknown>,
  fallbackName = '业务数据库',
): DatabaseERDocument {
  if (
    Object.prototype.hasOwnProperty.call(content, 'fields')
    || Object.prototype.hasOwnProperty.call(content, 'indexes')
    || Object.prototype.hasOwnProperty.call(content, 'displayName')
  ) {
    throw createLegacyShadowModelErrorMessage(fallbackName);
  }

  const name =
    typeof content.name === 'string' && content.name.trim()
      ? content.name.trim()
      : fallbackName;
  const id =
    typeof content.id === 'string' && content.id.trim()
      ? content.id.trim()
      : sanitizeDatabaseDocumentId(name);

  return normalizeDatabaseDocument({
    ...content,
    id,
    name,
  }, fallbackName);
}
