import { describe, expect, it, vi } from 'vitest';
import type { PluginContext, PluginFileOption } from '@shenbi/editor-plugin-api';
import { isNavigableImplementation, revealImplementation } from './implementation-navigation';

const tracking = {
  kind: 'dde-api',
  optApiId: 'runtime-api',
  nodeId: 'record-node',
  gatewayFileId: 'preserved-file',
};
const option = {
  rawValue: 'editor-file',
  remoteId: 'runtime-api',
  label: 'API',
  status: 'available' as const,
};
const context = (options: PluginFileOption[] = [option]) =>
  ({
    commands: { execute: vi.fn(async () => ({ opened: true })) },
    filesystem: { queryFileOptions: vi.fn(() => options) },
  }) as unknown as PluginContext;

describe('implementation tracking navigation', () => {
  it('resolves a unique runtime identity to its editor file and forwards only an explicit node target', async () => {
    const host = context();
    const original = structuredClone(tracking);
    await revealImplementation(host, tracking);
    expect(host.filesystem!.queryFileOptions).toHaveBeenCalledWith('api');
    expect(host.commands!.execute).toHaveBeenCalledWith('engine.openResource', {
      fileId: 'editor-file',
      preview: false,
      focusTarget: { kind: 'gateway-node', id: 'record-node' },
    });
    expect(tracking).toEqual(original);
  });

  it('does not infer runtime identity from an editor file ID, path, label or unknown gateway hint', async () => {
    const host = context([{ rawValue: 'runtime-api', label: 'runtime-api', path: 'runtime-api' }]);
    await expect(revealImplementation(host, tracking)).rejects.toMatchObject({
      key: 'implementationNavigation.notFound',
    });
    expect(host.commands!.execute).not.toHaveBeenCalled();
    expect(
      isNavigableImplementation({
        kind: 'gateway-node',
        gatewayFileId: 'editor-file',
        nodeId: 'record-node',
      }),
    ).toBe(false);
    await expect(
      revealImplementation(host, { kind: 'gateway-node', gatewayFileId: 'editor-file' }),
    ).rejects.toMatchObject({ key: 'implementationNavigation.pending' });
  });

  it('refuses ambiguous, missing, stale and malformed mappings without guessing', async () => {
    for (const options of [
      [option, { ...option, rawValue: 'second-editor-file' }],
      [{ ...option, status: 'missing' as const }],
      [{ ...option, runtimeId: 'different-runtime-id' }],
    ]) {
      const host = context(options);
      await expect(revealImplementation(host, tracking)).rejects.toBeDefined();
      expect(host.commands!.execute).not.toHaveBeenCalled();
    }
    expect(isNavigableImplementation({ kind: 'dde-api', optApiId: ' ' })).toBe(false);
    expect(isNavigableImplementation({ kind: 'dde-api', optApiId: 'runtime-api', nodeId: 3 })).toBe(
      false,
    );
  });

  it('opens a file without inventing a node and reports unavailable or rejected host navigation', async () => {
    const host = context();
    await revealImplementation(host, { kind: 'dde-api', optApiId: 'runtime-api' });
    expect(host.commands!.execute).toHaveBeenCalledWith('engine.openResource', {
      fileId: 'editor-file',
      preview: false,
    });
    await expect(revealImplementation({}, tracking)).rejects.toMatchObject({
      key: 'implementationNavigation.unavailable',
    });
    host.commands!.execute = vi.fn(async () => ({ opened: false, reason: 'dirty' }));
    await expect(revealImplementation(host, tracking)).rejects.toMatchObject({
      key: 'implementationNavigation.openFailed',
      values: { reason: 'dirty' },
    });
  });
});
