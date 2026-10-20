import { describe, expect, it, vi } from 'vitest';
import type { PluginContext } from '@shenbi/editor-plugin-api';
import { captureDataScopeWriteContext, createDataScope } from './data-scope-backend';

const record = {
  optScopeCode: '',
  moduleId: 'business',
  scopeName: 'scope',
  filterCondition: '1=1',
  scopeMemo: '',
};
describe('data scope task epoch', () => {
  it('retains the original BIGINT string after form validation', async () => {
    const request = vi.fn(async () => record);
    const context = {
      backend: {
        applicationId: 'app',
        captureProjectGeneration: () => '9007199254740993',
        request,
      },
    } as unknown as PluginContext;
    const task = captureDataScopeWriteContext(context);
    await Promise.resolve();
    await createDataScope(task, record);
    expect(request).toHaveBeenCalledWith(
      '/dde/optScope',
      expect.objectContaining({ headers: { 'X-Project-Generation': '9007199254740993' } }),
    );
  });
  it('blocks a delayed form submission if the epoch changed during validation', async () => {
    let generation = '1';
    const request = vi.fn();
    const context = {
      backend: { applicationId: 'app', captureProjectGeneration: () => generation, request },
    } as unknown as PluginContext;
    const task = captureDataScopeWriteContext(context);
    generation = '2';
    await expect(createDataScope(task, record)).rejects.toThrow();
    expect(request).not.toHaveBeenCalled();
  });
  it('does not submit a task after the backend identity is replaced', async () => {
    const request = vi.fn();
    const context = {
      backend: { applicationId: 'old', captureProjectGeneration: () => '1', request },
    } as unknown as PluginContext;
    const task = captureDataScopeWriteContext(context);
    context.backend = { applicationId: 'new', captureProjectGeneration: () => '1', request };
    await expect(createDataScope(task, record)).rejects.toThrow();
    expect(request).not.toHaveBeenCalled();
  });
});
