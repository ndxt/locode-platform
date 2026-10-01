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
  if (!resource || !name) throw new Error('缺少数据库身份或表名');
  return JSON.stringify([resource, name]);
}
