import { createEmptyDatabaseDocument } from './document';
import type { DatabaseERDocument, DatabaseType } from './types';

export type MockDatabasePresetKey = 'local-postgresql' | 'production-mysql' | 'integration-oracle';

export const MOCK_DATABASE_RESOURCE_VERSION = 'mock-db-v2';

const MOCK_DATABASE_PRESETS: Array<{
  key: MockDatabasePresetKey;
  name: string;
  type: DatabaseType;
  createContent?: (name: string, type: DatabaseType) => DatabaseERDocument;
}> = [
  { key: 'local-postgresql', name: '本地 PostgreSQL', type: 'postgresql' },
  {
    key: 'production-mysql',
    name: '测试 MySQL',
    type: 'mysql',
    createContent: createEmptyDatabaseDocument,
  },
  { key: 'integration-oracle', name: '集成 Oracle', type: 'oracle' },
];

export interface MockDatabaseResource {
  key: MockDatabasePresetKey;
  name: string;
  type: DatabaseType;
  content: DatabaseERDocument;
}

function createMockResource(
  key: MockDatabasePresetKey,
  name: string,
  type: DatabaseType,
): MockDatabaseResource {
  const preset = findMockPreset(key);
  const createContent = preset?.createContent ?? createEmptyDatabaseDocument;
  const content = createContent(name, type);
  return {
    key,
    name,
    type,
    content: {
      ...content,
      mockResourceKey: key,
      mockResourceVersion: MOCK_DATABASE_RESOURCE_VERSION,
    },
  };
}

function findMockPreset(key: string) {
  return MOCK_DATABASE_PRESETS.find((preset) => preset.key === key);
}

export function hasDatabaseResourceBinding(document: DatabaseERDocument): boolean {
  return Boolean(
    document.docId ||
    document.locodeResource ||
    document.resources?.length ||
    document.tableDesignSource ||
    document.nodes.some(
      (node) => node.data.resourceId || node.data.draftTableId || node.data.metadataTableId,
    ),
  );
}

function resolveMockPreset(document: DatabaseERDocument) {
  if (!document.mockResourceKey || hasDatabaseResourceBinding(document)) return undefined;
  return findMockPreset(document.mockResourceKey);
}

export function isMockDatabaseDocument(document: DatabaseERDocument | undefined): boolean {
  return Boolean(document && resolveMockPreset(document));
}

export function rehydrateMockDatabaseDocument(document: DatabaseERDocument): DatabaseERDocument {
  const preset = resolveMockPreset(document);
  if (!preset) {
    return document;
  }

  const nextDocument = createMockResource(
    preset.key,
    document.name,
    document.databaseType ?? preset.type,
  ).content;
  return {
    ...nextDocument,
    id: document.id,
    name: preset.name,
    databaseType: document.databaseType ?? preset.type,
  };
}
