import { describe, expect, it } from 'vitest';
import { projectUnclassifiedFiles, UNCLASSIFIED_ROOT_ID } from './unclassified-files';

describe('unclassified file projection', () => {
  it('always exposes a virtual root', () => {
    expect(projectUnclassifiedFiles([], [])).toEqual([
      expect.objectContaining({
        id: UNCLASSIFIED_ROOT_ID,
        virtualKind: 'unclassified',
        parentId: null,
      }),
    ]);
  });
  it('keeps distinct remote identities and document types for duplicate names', () => {
    const items = ['a', 'b'].map((remoteId) => ({
      remoteId,
      name: '说明',
      fileType: 'document' as const,
      docType: 'ontology',
      proposedName: '说明',
      proposedPath: '/说明',
      pathConflict: false,
      hasLocalSnapshot: false,
    }));
    const nodes = projectUnclassifiedFiles(items, []);
    expect(nodes.slice(1).map((node) => node.id)).toEqual(['a', 'b']);
    expect(new Set(nodes.map((node) => node.path)).size).toBe(3);
    expect(nodes[2]).toMatchObject({ docType: 'ontology', parentId: UNCLASSIFIED_ROOT_ID });
    expect(
      projectUnclassifiedFiles(items, [{ ...nodes[1]!, parentId: 'folder' }])
        .slice(1)
        .map((node) => node.id),
    ).toEqual(['b']);
  });
});
