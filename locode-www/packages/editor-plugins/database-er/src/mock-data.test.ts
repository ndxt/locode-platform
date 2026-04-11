import { describe, expect, it } from 'vitest';
import { createMockDatabaseResources, isMockDatabaseDocument, rehydrateMockDatabaseDocument } from './mock-data';

describe('mock database resources', () => {
  it('marks built-in resources as code-backed mock documents', () => {
    const resources = createMockDatabaseResources();

    expect(resources).toHaveLength(3);
    expect(resources.every((resource) => isMockDatabaseDocument(resource.content))).toBe(true);
    expect(resources.every((resource) => resource.content.mockResourceVersion === 'mock-db-v1')).toBe(true);
  });

  it('rehydrates mock documents back to the code baseline while preserving file identity', () => {
    const [resource] = createMockDatabaseResources();
    const mutatedDocument = {
      ...resource.content,
      id: 'mock-file-id',
      name: '生产 MySQL',
      nodes: resource.content.nodes.slice(0, 2),
      groups: resource.content.groups.slice(0, 1),
      edges: [],
    };

    const hydratedDocument = rehydrateMockDatabaseDocument(mutatedDocument);

    expect(hydratedDocument.id).toBe('mock-file-id');
    expect(hydratedDocument.name).toBe('生产 MySQL');
    expect(hydratedDocument.nodes.length).toBeGreaterThan(mutatedDocument.nodes.length);
    expect(hydratedDocument.edges.length).toBeGreaterThan(0);
    expect(hydratedDocument.groups).toHaveLength(2);
  });

  it('recognizes legacy mock documents by name and type even before mock metadata existed', () => {
    const [resource] = createMockDatabaseResources();
    const legacyDocument = {
      ...resource.content,
      mockResourceKey: undefined,
      mockResourceVersion: undefined,
    };

    expect(isMockDatabaseDocument(legacyDocument)).toBe(true);
    expect(rehydrateMockDatabaseDocument(legacyDocument).mockResourceKey).toBeDefined();
  });
});
