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
    expect(selectLocodeDatabaseAutoHydrateResource(resources)).toBeUndefined();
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

  it('does not infer either target from an active design document', async () => {
    const bridge = bridgeFor([firstResource, defaultResource], [firstDocument, secondDocument], {
      fileId: 'doc-second',
      docType: 'tableDesign',
    });
    const result = await autoHydrateLocodeDatabaseContext(bridge);
    expect(result).toMatchObject({
      resource: { status: 'selection-required' },
      document: { status: 'selection-required' },
    });
    expect(bridge.executeCommand).not.toHaveBeenCalledWith(
      'locode.database.openResourceDraft',
      expect.anything(),
    );
  });

  it('automatically binds a unique database and a unique design document without conflating their IDs', async () => {
    const bridge = bridgeFor([firstResource], [firstDocument]);
    const result = await autoHydrateLocodeDatabaseContext(bridge);
    expect(bridge.executeCommand.mock.calls.every(([command]) => command.includes('.list'))).toBe(
      true,
    );
    expect(result).toMatchObject({
      fileId: 'doc-first',
      resourceId: 'svc-first',
      docId: 'doc-first',
      selectionSource: 'single-candidate',
    });
  });

  it('keeps an unresolved choice out of the MCP active-file fallback', () => {
    expect(
      resolveLocodeDatabaseMcpActiveFile({ fileId: 'home', docType: 'page' }, {
        selectionRequired: 'document',
        resources: [firstResource],
        documents: [firstDocument, secondDocument],
        resourceId: 'svc-first',
      } as never),
    ).toBeUndefined();
    expect(
      resolveLocodeDatabaseMcpActiveFile(
        { fileId: 'doc-first', docType: 'tableDesign' },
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
      resolveLocodeDatabaseMcpActiveFile({ fileId: 'home', docType: 'page' }, result),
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

  it('retains the explicit independent targets when viewing a multi-resource document', async () => {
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
        docType: 'tableDesign',
      },
    );
    const result = await autoHydrateLocodeDatabaseContext({
      ...bridge,
      getSelectedDatabaseTarget: () => ({ resourceId: 'svc-first', docId: 'doc-first' }),
    });
    expect(result).toMatchObject({ resourceId: 'svc-first', docId: 'doc-first' });
    expect(bridge.executeCommand.mock.calls.every(([command]) => command.includes('.list'))).toBe(
      true,
    );
  });

  it('requires a design document when a resource exists but no document has been created', async () => {
    const bridge = bridgeFor([firstResource], []);
    expect(await autoHydrateLocodeDatabaseContext(bridge)).toMatchObject({
      selectionRequired: 'document',
      resourceId: 'svc-first',
      documents: [],
      document: { status: 'create-required' },
    });
    expect(bridge.executeCommand).not.toHaveBeenCalledWith(
      'locode.database.openResourceDraft',
      expect.anything(),
    );
  });

  it('projects the native candidate identity without opening or modifying its document', async () => {
    const bridge = bridgeFor([firstResource], [firstDocument]);
    bridge.executeCommand.mockImplementation(async (commandId: string) => {
      if (commandId === 'locode.database.listResources') return { resources: [firstResource] };
      if (commandId === 'locode.database.listTableDesignDocuments')
        return { documents: [firstDocument] };
      return { fileId: 'other-file', document: { docId: 'other-doc' } };
    });
    expect(await autoHydrateLocodeDatabaseContext(bridge)).toMatchObject({
      docId: 'doc-first',
      fileId: 'doc-first',
    });
    expect(bridge.executeCommand.mock.calls.every(([command]) => command.includes('.list'))).toBe(
      true,
    );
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

  it('keeps a confirmed target independent of the currently viewed ER tab', () => {
    expect(
      resolveLocodeDatabaseMcpActiveFile(
        { fileId: 'doc-first', docType: 'tableDesign' },
        undefined,
      ),
    ).toBeUndefined();
    expect(
      resolveLocodeDatabaseMcpActiveFile(
        { fileId: 'doc-second', docType: 'tableDesign' },
        {
          fileId: 'doc-first',
          docType: 'tableDesign',
          resourceId: 'svc-first',
          docId: 'doc-first',
          selectionSource: 'developer-selection',
          targets: {} as never,
        },
      ),
    ).toMatchObject({ docId: 'doc-first' });
  });

  it('does not use an unproven hidden snapshot as an implicit MCP mutation target', () => {
    expect(
      resolveLocodeDatabaseMcpActiveFile(
        { fileId: '__db_resource__svc-default__context', docType: 'tableDesign' },
        undefined,
      ),
    ).toBeUndefined();
    expect(
      resolveLocodeDatabaseMcpActiveFile({ fileId: 'home', docType: 'page' }, {
        fileId: '__db_resource__svc-default__context',
        docType: 'tableDesign',
      } as never),
    ).toBeUndefined();
  });

  it('reports both independent empty catalogs without creating a document or database', async () => {
    const bridge = bridgeFor([], []);
    expect(await autoHydrateLocodeDatabaseContext(bridge)).toMatchObject({
      resource: { status: 'unavailable' },
      document: { status: 'create-required' },
    });
    expect(bridge.executeCommand.mock.calls.map(([command]) => command)).toEqual([
      'locode.database.listResources',
      'locode.database.listTableDesignDocuments',
    ]);
  });
});
