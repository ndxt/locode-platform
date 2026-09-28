/** A canvas node, a design draft and a published metadata record are separate identities. */
export interface DatabaseTableReference {
  resourceId: string;
  tableName: string;
  nodeId?: string;
  draftTableId?: string;
  metadataTableId?: string;
}

export interface DatabaseDesignResource {
  resourceId: string;
  resourceName: string;
  databaseType?: string;
  available?: boolean;
}

export function tableIdentityKey(resourceId: string, tableName: string): string {
  if (!resourceId.trim() || !tableName.trim()) throw new Error('缺少数据库身份或表名');
  return JSON.stringify([resourceId.trim(), tableName.trim().toUpperCase()]);
}

export function requireTableIdentity<T extends { resourceId?: string; tableName: string }>(
  table: T,
  resources: readonly DatabaseDesignResource[],
): T & { resourceId: string } {
  const resourceId = table.resourceId;
  if (!resourceId || !resources.some((resource) => resource.resourceId === resourceId)) {
    throw new Error(`表 ${table.tableName} 缺少明确的数据库身份，请重新选择数据库`);
  }
  return { ...table, resourceId };
}
