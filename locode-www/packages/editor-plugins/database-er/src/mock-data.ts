import { createEmptyDatabaseDocument } from './document';
import type { DatabaseERDocument, DatabaseType } from './types';

export interface MockDatabaseResource {
  name: string;
  type: DatabaseType;
  content: DatabaseERDocument;
}

function createMockResource(name: string, type: DatabaseType): MockDatabaseResource {
  return {
    name,
    type,
    content: createEmptyDatabaseDocument(name, type),
  };
}

export function createMockDatabaseResources(): MockDatabaseResource[] {
  return [
    createMockResource('本地 PostgreSQL', 'postgresql'),
    createMockResource('生产 MySQL', 'mysql'),
    createMockResource('集成 Oracle', 'oracle'),
  ];
}
