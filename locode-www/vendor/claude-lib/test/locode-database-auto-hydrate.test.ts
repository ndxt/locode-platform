import { describe, expect, it, vi } from 'vitest';
import {
  autoHydrateLocodeDatabaseContext,
  normalizeDatabaseResources,
  resolveLocodeDatabaseMcpActiveFile,
  selectLocodeDatabaseAutoHydrateResource,
} from '../packages/locode-bridge/src/locodeDatabaseAutoHydrate.js';

const firstResource = { serviceId: 'svc-first', serviceName: 'First DB' };
const defaultResource = { serviceId: 'svc-default', serviceName: 'Default DB', asDefault: 'T' };
const firstDocument = { docId: 'doc-first', docName: 'First design', resourceId: 'svc-first' };
const secondDocument = { docId: 'doc-second', docName: 'Second design', resourceId: 'svc-first' };

function bridgeFor(resources: unknown[], documents: unknown[], activeFile?: object) {
  const executeCommand = vi.fn(async (commandId: string, payload?: unknown) => {
    if (commandId === 'locode.database.listResources') return { resources };
    if (commandId === 'locode.database.listTableDesignDocuments') return { documents };
    if (commandId === 'locode.database.openResourceDraft') {
      const input = payload as { docId?: string; resource?: typeof firstResource };
      return {
        fileId: input.docId ?? '__db_resource__svc-first__context',
        resource: input.resource ?? firstResource,
        document: { docId: input.docId },
      };
    }
    throw new Error(`Unexpected command: ${commandId}`);
  });
  return {
    executeCommand,
    getActiveFile: () => activeFile,
    refreshWorkspace: vi.fn(),
    refreshWorkspaceFiles: vi.fn(),
  };
}

describe('locode database AI context selection', () => {
  it('does not choose the default or first database when more than one is available', () => {
    const resources = normalizeDatabaseResources({ resources: [firstResource, defaultResource] });
    expect(selectLocodeDatabaseAutoHydrateResource(resources)).toBeUndefined();
  });

  it('does not treat a hidden resource context as the developer choosing a database', () => {
    const resources = normalizeDatabaseResources({ resources: [firstResource, defaultResource] });
    expect(
      selectLocodeDatabaseAutoHydrateResource(resources, {
        fileId: '__db_resource__svc-default__context',
        fileType: 'db',
      }),
    ).toBeUndefined();
  });

  it('returns database candidates and makes no draft-open call for an unresolved choice', async () => {
    const bridge = bridgeFor([firstResource, defaultResource], [firstDocument]);
    const result = await autoHydrateLocodeDatabaseContext(bridge);
    expect(result).toMatchObject({
      selectionRequired: 'resource',
      resources: [firstResource, defaultResource],
      documents: [firstDocument],
    });
    expect(bridge.executeCommand.mock.calls.map(([command]) => command)).toEqual([
      'locode.database.listResources',
      'locode.database.listTableDesignDocuments',
    ]);
    expect(bridge.refreshWorkspace).not.toHaveBeenCalled();
  });

  it('requires a separate document choice even when the only database is already known', async () => {
    const bridge = bridgeFor([firstResource], [firstDocument, secondDocument]);
    const result = await autoHydrateLocodeDatabaseContext(bridge);
    expect(result).toMatchObject({
      selectionRequired: 'document',
      resourceId: 'svc-first',
      documents: [firstDocument, secondDocument],
    });
    expect(bridge.executeCommand).not.toHaveBeenCalledWith(
      'locode.database.openResourceDraft',
      expect.anything(),
    );
  });

  it('reuses the actual active design document rather than another document for the same database', async () => {
    const bridge = bridgeFor([firstResource, defaultResource], [firstDocument, secondDocument], {
      fileId: 'doc-second',
      fileType: 'db',
    });
    const result = await autoHydrateLocodeDatabaseContext(bridge);
    expect(bridge.executeCommand).toHaveBeenCalledWith('locode.database.openResourceDraft', {
      resource: firstResource,
      docId: 'doc-second',
      openTab: false,
    });
    expect(result).toMatchObject({
      fileId: 'doc-second',
      resourceId: 'svc-first',
      docId: 'doc-second',
      selectionSource: 'active-document',
    });
  });

  it('automatically binds a unique database and a unique design document without conflating their IDs', async () => {
    const bridge = bridgeFor([firstResource], [firstDocument]);
    const result = await autoHydrateLocodeDatabaseContext(bridge);
    expect(bridge.executeCommand).toHaveBeenCalledWith('locode.database.openResourceDraft', {
      resource: firstResource,
      docId: 'doc-first',
      openTab: false,
    });
    expect(result).toMatchObject({
      fileId: 'doc-first',
      resourceId: 'svc-first',
      docId: 'doc-first',
      selectionSource: 'single-candidate',
    });
  });

  it('keeps an unresolved choice out of the MCP active-file fallback', () => {
    expect(
      resolveLocodeDatabaseMcpActiveFile({ fileId: 'home', fileType: 'page' }, {
        selectionRequired: 'document',
        resources: [firstResource],
        documents: [firstDocument, secondDocument],
        resourceId: 'svc-first',
      } as never),
    ).toBeUndefined();
    expect(
      resolveLocodeDatabaseMcpActiveFile(
        { fileId: 'doc-first', fileType: 'db' },
        {
          selectionRequired: 'resource',
          resources: [firstResource, defaultResource],
          documents: [firstDocument],
        },
      ),
    ).toBeUndefined();
  });

  it('reuses a developer target after leaving the design tab, with fresh candidate validation', async () => {
    const bridge = bridgeFor([firstResource, defaultResource], [firstDocument, secondDocument]);
    const result = await autoHydrateLocodeDatabaseContext({
      ...bridge,
      getSelectedDatabaseTarget: () => ({ resourceId: 'svc-first', docId: 'doc-second' }),
    });
    expect(result).toMatchObject({
      resourceId: 'svc-first',
      docId: 'doc-second',
      selectionSource: 'developer-selection',
    });
    expect(
      resolveLocodeDatabaseMcpActiveFile({ fileId: 'home', fileType: 'page' }, result),
    ).toMatchObject({ fileId: 'doc-second' });
  });

  it('does not replace a deleted prior document with the remaining document for the same database', async () => {
    const bridge = bridgeFor([firstResource], [firstDocument]);
    const result = await autoHydrateLocodeDatabaseContext({
      ...bridge,
      getSelectedDatabaseTarget: () => ({ resourceId: 'svc-first', docId: 'deleted-doc' }),
    });
    expect(result).toMatchObject({ selectionRequired: 'document', resourceId: 'svc-first' });
    expect(bridge.executeCommand).not.toHaveBeenCalledWith(
      'locode.database.openResourceDraft',
      expect.anything(),
    );
  });

  it("does not reuse another document's database choice for an active document with multiple resources", async () => {
    const multiResourceDocument = {
      docId: 'multi-doc',
      docName: 'Multi-resource design',
      resources: [{ resourceId: 'svc-first' }, { resourceId: 'svc-default' }],
    };
    const bridge = bridgeFor(
      [firstResource, defaultResource],
      [firstDocument, multiResourceDocument],
      {
        fileId: 'multi-doc',
        fileType: 'db',
      },
    );
    const result = await autoHydrateLocodeDatabaseContext({
      ...bridge,
      getSelectedDatabaseTarget: () => ({ resourceId: 'svc-first', docId: 'doc-first' }),
    });
    expect(result).toMatchObject({ selectionRequired: 'resource', docId: 'multi-doc' });
    expect(bridge.executeCommand).not.toHaveBeenCalledWith(
      'locode.database.openResourceDraft',
      expect.anything(),
    );
  });

  it('requires a design document when a resource exists but no document has been created', async () => {
    const bridge = bridgeFor([firstResource], []);
    expect(await autoHydrateLocodeDatabaseContext(bridge)).toMatchObject({
      selectionRequired: 'document',
      resourceId: 'svc-first',
      documents: [],
    });
    expect(bridge.executeCommand).not.toHaveBeenCalledWith(
      'locode.database.openResourceDraft',
      expect.anything(),
    );
  });

  it('refuses a draft-open response for a different document', async () => {
    const bridge = bridgeFor([firstResource], [firstDocument]);
    bridge.executeCommand.mockImplementation(async (commandId: string) => {
      if (commandId === 'locode.database.listResources') return { resources: [firstResource] };
      if (commandId === 'locode.database.listTableDesignDocuments')
        return { documents: [firstDocument] };
      return { fileId: 'other-file', document: { docId: 'other-doc' } };
    });
    await expect(autoHydrateLocodeDatabaseContext(bridge)).rejects.toThrow('selected docId');
    expect(bridge.refreshWorkspace).not.toHaveBeenCalled();
  });

  it('does not use incomplete document discovery as proof that only one design exists', async () => {
    const bridge = bridgeFor([firstResource], [firstDocument, { docName: 'Missing identity' }]);
    await expect(autoHydrateLocodeDatabaseContext(bridge)).rejects.toThrow('incomplete');
    expect(bridge.executeCommand).not.toHaveBeenCalledWith(
      'locode.database.openResourceDraft',
      expect.anything(),
    );
  });

  it('does not expose a stale or unverified active design as an implicit tool target', () => {
    expect(
      resolveLocodeDatabaseMcpActiveFile({ fileId: 'doc-first', fileType: 'db' }, undefined),
    ).toBeUndefined();
    expect(
      resolveLocodeDatabaseMcpActiveFile(
        { fileId: 'doc-second', fileType: 'db' },
        {
          fileId: 'doc-first',
          fileType: 'db',
          resourceId: 'svc-first',
          docId: 'doc-first',
          selectionSource: 'active-document',
        },
      ),
    ).toBeUndefined();
  });

  it('does not use an unproven hidden snapshot as an implicit MCP mutation target', () => {
    expect(
      resolveLocodeDatabaseMcpActiveFile(
        { fileId: '__db_resource__svc-default__context', fileType: 'db' },
        undefined,
      ),
    ).toBeUndefined();
    expect(
      resolveLocodeDatabaseMcpActiveFile({ fileId: 'home', fileType: 'page' }, {
        fileId: '__db_resource__svc-default__context',
        fileType: 'db',
      } as never),
    ).toBeUndefined();
  });

  it('leaves tasks without database resources available and avoids unnecessary document lookup', async () => {
    const bridge = bridgeFor([], []);
    expect(await autoHydrateLocodeDatabaseContext(bridge)).toBeUndefined();
    expect(bridge.executeCommand.mock.calls.map(([command]) => command)).toEqual([
      'locode.database.listResources',
    ]);
  });
});
