import { describe, expect, it, vi } from 'vitest';
import {
  autoHydrateLocodeDatabaseContext,
  normalizeDatabaseResources,
  resolveLocodeDatabaseMcpActiveFile,
  selectLocodeDatabaseAutoHydrateResource,
} from '../packages/locode-bridge/src/locodeDatabaseAutoHydrate.js';

describe('locode database AI context auto hydrate', () => {
  it('selects active database before default and first resources', () => {
    const resources = normalizeDatabaseResources({
      resources: [
        {
          serviceId: 'svc-first',
          serviceName: 'First DB',
          draftFileId: '__db_resource__svc-first__context',
        },
        {
          serviceId: 'svc-active',
          serviceName: 'Active DB',
          draftFileId: '__db_resource__svc-active__context',
        },
        {
          serviceId: 'svc-default',
          serviceName: 'Default DB',
          asDefault: 'T',
          draftFileId: '__db_resource__svc-default__context',
        },
      ],
    });

    expect(
      selectLocodeDatabaseAutoHydrateResource(resources, {
        fileId: '__db_resource__svc-active__context',
        fileType: 'db',
      })?.serviceId,
    ).toBe('svc-active');
    expect(
      selectLocodeDatabaseAutoHydrateResource(resources, {
        filePath: '/__db_resource__svc-active__context.db.json',
        fileType: 'db',
      })?.serviceId,
    ).toBe('svc-active');
  });

  it('selects the default resource and falls back to the first resource', () => {
    const resources = normalizeDatabaseResources({
      resources: [
        { serviceId: 'svc-first', serviceName: 'First DB' },
        { serviceId: 'svc-default', serviceName: 'Default DB', asDefault: 'T' },
      ],
    });

    expect(selectLocodeDatabaseAutoHydrateResource(resources)?.serviceId).toBe('svc-default');
    expect(
      selectLocodeDatabaseAutoHydrateResource(
        normalizeDatabaseResources({
          resources: [
            { serviceId: 'svc-first', serviceName: 'First DB' },
            { serviceId: 'svc-second', serviceName: 'Second DB' },
          ],
        }),
      )?.serviceId,
    ).toBe('svc-first');
  });

  it('opens only the selected default database resource without opening a tab', async () => {
    const defaultResource = { serviceId: 'svc-default', serviceName: 'Default DB', asDefault: 'T' };
    const executeCommand = vi.fn(async (commandId: string, payload?: unknown) => {
      if (commandId === 'locode.database.listResources') {
        return {
          resources: [{ serviceId: 'svc-first', serviceName: 'First DB' }, defaultResource],
        };
      }
      if (commandId === 'locode.database.openResourceDraft') {
        return {
          fileId: '__db_resource__svc-default__context',
          resource: defaultResource,
          document: { id: '__db_resource__svc-default__context' },
          payload,
        };
      }
      throw new Error(`Unexpected command: ${commandId}`);
    });
    const refreshWorkspace = vi.fn();
    const refreshWorkspaceFiles = vi.fn();

    const result = await autoHydrateLocodeDatabaseContext({
      executeCommand,
      refreshWorkspace,
      refreshWorkspaceFiles,
    });

    expect(executeCommand).toHaveBeenCalledWith('locode.database.listResources');
    expect(executeCommand).toHaveBeenCalledWith('locode.database.openResourceDraft', {
      resource: defaultResource,
      openTab: false,
    });
    expect(refreshWorkspace).toHaveBeenCalledTimes(1);
    expect(refreshWorkspaceFiles).toHaveBeenCalledTimes(1);
    expect(result).toMatchObject({
      fileId: '__db_resource__svc-default__context',
      fileName: 'Default DB',
      filePath: '/__db_resource__svc-default__context.db.json',
      fileType: 'db',
      serviceId: 'svc-default',
    });
  });

  it('uses auto-hydrated database context as MCP fallback only for non-DB active files', () => {
    const fallback = {
      fileId: '__db_resource__svc-default__context',
      fileName: 'Default DB',
      fileType: 'db',
    };

    expect(
      resolveLocodeDatabaseMcpActiveFile({ fileId: 'home', fileType: 'page' }, fallback)?.fileId,
    ).toBe('__db_resource__svc-default__context');
    expect(
      resolveLocodeDatabaseMcpActiveFile(
        { fileId: '__db_resource__svc-active__context', fileType: 'db' },
        fallback,
      )?.fileId,
    ).toBe('__db_resource__svc-active__context');
    expect(
      resolveLocodeDatabaseMcpActiveFile({ fileId: 'home', fileType: 'page' }, undefined),
    ).toBeUndefined();
  });
});
