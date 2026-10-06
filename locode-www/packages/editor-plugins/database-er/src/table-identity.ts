import { ErDisplayError, erMessage } from './i18n';
export interface DatabaseDesignResource {
  resourceId: string;
  resourceName: string;
  databaseType?: string;
  available?: boolean;
}

export function normalizeDatabaseIdentifier(value: string): string {
  return value.trim().toUpperCase();
}

export function tableIdentityKey(resourceId: string, tableName: string): string {
  const resource = resourceId.trim();
  const name = normalizeDatabaseIdentifier(tableName);
  if (!resource || !name)
    throw new ErDisplayError(erMessage('ui.databaseIdentityOrTableNameIsMissing'));
  return JSON.stringify([resource, name]);
}
