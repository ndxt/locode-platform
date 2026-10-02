import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { PluginContext } from '@shenbi/editor-plugin-api';
import { VersionWorkbenchView } from '../../../packages/editor-plugins/app-settings/src/VersionWorkbenchView';
import {
  PROJECT_VERSION_COMMANDS as IDS,
  versionImportUpdateKeys,
} from '../../../packages/editor-plugins/app-settings/src/version-commands';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});
describe('project version workbench', () => {
  const key = { kind: 'page', portableKey: 'page-source' };
  const source = {
    uploadId: 'upload',
    nodes: [],
    objects: [{ objectKey: key, sourceKey: { pageId: 'source' } }],
  };
  const diagnostic = {
    severity: 'ERROR',
    code: 'update_confirmation_required',
    sourceKey: { kind: 'page', sourceKey: { pageId: 'source' } },
    message: '需确认更新',
  };
  it('resolves confirmation keys by native kind and key without confirming unrelated objects', () => {
    expect(versionImportUpdateKeys(source, { diagnostics: [diagnostic] })).toEqual([key]);
    expect(
      versionImportUpdateKeys(source, {
        diagnostics: [
          { ...diagnostic, sourceKey: { kind: 'api', sourceKey: { pageId: 'source' } } },
        ],
      }),
    ).toEqual([]);
  });
  it('requires a selected update confirmation and re-plans with the original project counters before execution', async () => {
    const computedStyle = window.getComputedStyle;
    vi.spyOn(window, 'getComputedStyle').mockImplementation((element) => computedStyle(element));
    vi.stubGlobal(
      'ResizeObserver',
      class {
        observe() {}
        unobserve() {}
        disconnect() {}
      },
    );
    vi.stubGlobal(
      'matchMedia',
      vi.fn(() => ({
        matches: false,
        addListener() {},
        removeListener() {},
        addEventListener() {},
        removeEventListener() {},
      })),
    );
    const execute = vi.fn(async (command: string, payload?: unknown) => {
      if (command === IDS.pending) return null;
      if (command === IDS.status) return { enabled: false };
      if (command === IDS.history || command === IDS.releases) return [];
      if (command === IDS.upload) return source;
      if (command === IDS.targetOptions)
        return { generation: '4', projectRevision: '9', directories: [], resources: [] };
      if (command === IDS.importPlan) {
        const body = payload as { confirmedUpdateKeys: unknown[] };
        return {
          planId: body.confirmedUpdateKeys.length ? 'confirmed' : 'initial',
          fingerprint: 'hash',
          expectedGeneration: '4',
          expectedRevision: '9',
          canExecute: Boolean(body.confirmedUpdateKeys.length),
          diagnostics: body.confirmedUpdateKeys.length ? [] : [diagnostic],
          actions: [
            {
              sourceKey: { kind: 'page', key: { pageId: 'source' } },
              decision: body.confirmedUpdateKeys.length ? 'UPDATE' : 'REUSE',
              mappingMode: 'CREATED',
            },
          ],
        };
      }
      if (command === IDS.import)
        return { state: 'SUCCEEDED', operationId: 'original', dbApplied: true, generation: '5' };
      throw new Error(command);
    });
    const context = {
      backend: { applicationId: 'B' },
      commands: { execute },
    } as unknown as PluginContext;
    const view = render(<VersionWorkbenchView pluginContext={context} />);
    fireEvent.click(screen.getByRole('tab', { name: '导入模块' }));
    await screen.findByText('选择项目 ZIP 包');
    const input = view.container.querySelector('input[type="file"]') as HTMLInputElement;
    fireEvent.change(input, {
      target: { files: [new File(['zip'], 'project.zip', { type: 'application/zip' })] },
    });
    await screen.findByText('预览导入计划');
    fireEvent.click(screen.getByText('预览导入计划'));
    const update = await screen.findByLabelText('更新 page / page-source');
    expect(screen.getByRole('button', { name: '确认添加到当前项目' })).toBeDisabled();
    fireEvent.click(update);
    fireEvent.click(screen.getByText('确认所选更新并重新预检'));
    await waitFor(() =>
      expect(screen.getByRole('button', { name: '确认添加到当前项目' })).toBeEnabled(),
    );
    const plans = execute.mock.calls.filter(([command]) => command === IDS.importPlan);
    expect(plans.map(([, payload]) => payload)).toEqual([
      {
        uploadId: 'upload',
        selection: { mode: 'ALL', nodeIds: [], objectKeys: [] },
        targetDirectoryId: null,
        moduleBindings: [],
        resourceBindings: [],
        confirmedUpdateKeys: [],
        expectedRevision: '9',
        expectedGeneration: '4',
      },
      {
        uploadId: 'upload',
        selection: { mode: 'ALL', nodeIds: [], objectKeys: [] },
        targetDirectoryId: null,
        moduleBindings: [],
        resourceBindings: [],
        confirmedUpdateKeys: [key],
        expectedRevision: '9',
        expectedGeneration: '4',
      },
    ]);
    fireEvent.click(screen.getByRole('button', { name: '确认添加到当前项目' }));
    await waitFor(() =>
      expect(execute).toHaveBeenCalledWith(
        IDS.import,
        expect.objectContaining({ plan: expect.objectContaining({ planId: 'confirmed' }) }),
      ),
    );
    expect(execute.mock.calls.filter(([command]) => command === IDS.targetOptions)).toHaveLength(1);
  });
});
