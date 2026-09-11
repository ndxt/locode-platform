import { act, cleanup, renderHook, waitFor } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import type { PluginContext } from '@shenbi/editor-plugin-api';
import { useFlowHostAdapter } from './useFlowHostAdapter';

const state = vi.hoisted(() => ({ moduleId: 'module-a' }));
vi.mock('../flow-store', () => ({
  useFlowInspectorState: () => ({ fileId: 'flow' }),
  usePublishedFlowDocument: () => ({ attrs: { moduleId: state.moduleId } }),
  getFlowInspectorState: () => ({ fileId: 'flow' }),
  getPublishedFlowDocument: () => ({ attrs: { moduleId: state.moduleId } }),
}));
afterEach(cleanup);

it('keeps pending commands and responses bound to their business module when the active flow changes', async () => {
  state.moduleId = 'module-a';
  let resolveOld!: (value: unknown) => void;
  const execute = vi.fn(async (command: string, payload: { moduleId: string }) => {
    if (command === 'locode.flow.getModuleContext') {
      if (payload.moduleId === 'module-a')
        return await new Promise((resolve) => {
          resolveOld = resolve;
        });
      return { moduleId: payload.moduleId, applicationId: 'app' };
    }
    return [];
  });
  const context = { commands: { execute } } as unknown as PluginContext;
  const { result, rerender } = renderHook(() => useFlowHostAdapter(context));
  const oldDelete = result.current.deleteVariable;
  state.moduleId = 'module-b';
  rerender();
  await waitFor(() => expect(result.current.moduleId).toBe('module-b'));
  await act(async () => {
    resolveOld({ moduleId: 'module-a' });
  });
  expect(result.current.moduleId).toBe('module-b');
  await act(async () => {
    await oldDelete('old-variable');
    await result.current.deleteVariable('new-variable');
  });
  expect(execute).toHaveBeenCalledWith('locode.flow.deleteVariable', {
    code: 'old-variable',
    moduleId: 'module-a',
  });
  expect(execute).toHaveBeenCalledWith('locode.flow.deleteVariable', {
    code: 'new-variable',
    moduleId: 'module-b',
  });
});
