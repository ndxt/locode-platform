import { createBlankDatabaseDocument } from './document';
import type { DatabaseERDocument, DatabaseType } from './types';

export type MockDatabasePresetKey = 'local-postgresql' | 'production-mysql' | 'integration-oracle';

export const MOCK_DATABASE_RESOURCE_VERSION = 'mock-db-v2';

const MOCK_DATABASE_PRESETS: Array<{
  key: MockDatabasePresetKey;
  name: string;
  type: DatabaseType;
  legacyNames?: string[];
  createContent?: (name: string, type: DatabaseType) => DatabaseERDocument;
}> = [
  { key: 'local-postgresql', name: '本地 PostgreSQL', type: 'postgresql' },
  {
    key: 'production-mysql',
    name: '测试 MySQL',
    type: 'mysql',
    legacyNames: ['生产 MySQL'],
    createContent: createBlankDatabaseDocument,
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
  const createContent = preset?.createContent ?? createBlankDatabaseDocument;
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

export function createMockDatabaseResources(): MockDatabaseResource[] {
  return MOCK_DATABASE_PRESETS.map((preset) =>
    createMockResource(preset.key, preset.name, preset.type),
  );
}

function normalizeMockName(value: string) {
  return value
    .trim()
    .toLowerCase()
    .replace(/[\s_-]+/g, '');
}

function findMockPreset(key: string) {
  return MOCK_DATABASE_PRESETS.find((preset) => preset.key === key);
}

function inferMockPreset(
  document: Pick<DatabaseERDocument, 'name' | 'databaseType' | 'mockResourceKey'>,
) {
  if (document.mockResourceKey) {
    return findMockPreset(document.mockResourceKey);
  }

  const normalizedName = normalizeMockName(document.name);
  return MOCK_DATABASE_PRESETS.find(
    (preset) =>
      [preset.name, ...(preset.legacyNames ?? [])].some(
        (candidate) => normalizeMockName(candidate) === normalizedName,
      ) && (document.databaseType ? preset.type === document.databaseType : true),
  );
}

export function isMockDatabaseDocument(document: DatabaseERDocument | undefined): boolean {
  return Boolean(document && inferMockPreset(document));
}

export function rehydrateMockDatabaseDocument(document: DatabaseERDocument): DatabaseERDocument {
  const preset = inferMockPreset(document);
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
