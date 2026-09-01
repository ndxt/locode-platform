import { describe, expect, it, vi } from 'vitest';
import {
  buildDictionaryWorkbenchRefreshPayload,
  isDictionaryWriteToolName,
  readDictionaryCatalogCodeFromOperationId,
  refreshDictionaryWorkbench,
} from './dictionary-mcp-refresh';

describe('dictionary MCP refresh', () => {
  it('recognizes only dictionary create and update writes', () => {
    expect(isDictionaryWriteToolName('mcp__locode_dictionary__create')).toBe(true);
    expect(isDictionaryWriteToolName('mcp__locode_dictionary__update')).toBe(true);
    expect(isDictionaryWriteToolName('mcp__locode_dictionary__read')).toBe(false);
  });

  it('opens the singleton dictionary workbench in the background with focus params', async () => {
    const execute = vi.fn(async (commandId: string, payload?: unknown) => {
      void commandId;
      void payload;
      return undefined;
    });

    await refreshDictionaryWorkbench(execute, {
      refreshKey: 'event-2',
      catalogCode: '  ATT_APPLY_TYPE  ',
    });

    expect(execute).toHaveBeenCalledWith(
      'workbench.openView',
      buildDictionaryWorkbenchRefreshPayload({
        refreshKey: 'event-2',
        catalogCode: 'ATT_APPLY_TYPE',
      }),
    );
    expect(execute.mock.calls[0]?.[1]).toEqual(
      expect.objectContaining({ activate: false, preview: false }),
    );
  });

  it('reads the encoded catalog code from the target-free dictionary activity convention', () => {
    expect(
      readDictionaryCatalogCodeFromOperationId(
        'app-1:mcp__locode_dictionary__create:dictionary:ATT%3AAPPLY:operation-1',
      ),
    ).toBe('ATT:APPLY');
    expect(readDictionaryCatalogCodeFromOperationId('app-1:other:operation-1')).toBeUndefined();
    expect(
      readDictionaryCatalogCodeFromOperationId(
        'app-1:mcp__locode_dictionary__update:dictionary:%E0%A4%A:operation-1',
      ),
    ).toBeUndefined();
  });
});
