import React from 'react';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { CanvasRendererRenderContext } from '@shenbi/editor-plugin-api';
import { createOntologyStudioPlugin } from './plugin';

describe('ontology studio plugin', () => {
  it('checks the raw current document without a remote refresh or extra read', async () => {
    const execute = vi.fn(async () => ({ refreshed: true }));
    const content = {
      $schema: 'locode.business-ontology/v1',
      objects: [],
      scope: { applicationId: 'app', moduleId: 'module', topUnit: 'unit' },
    };
    const request = vi.fn(async () => ({
      rulesVersion: 'tracking-1',
      inputHash: 'input',
      generation: '7',
      draftRevisions: { '': 1 },
      definition: content,
      diagnostics: [],
      sources: [{ fileId: 'model', name: 'model', group: '', definition: content }],
    }));
    const plugin = createOntologyStudioPlugin();
    render(
      <>
        {plugin.contributes!.bottomPanelTabs![1]!.render({
          file: { id: 'model', type: 'ontology' },
        })}
        {plugin.contributes!.canvasRenderers![0]!.render({
          file: { id: 'model', isDirty: true },
          content,
          surface: {},
          environment: {
            pluginContext: {
              commands: { execute },
              backend: {
                applicationId: 'app',
                topUnit: 'unit',
                request,
                captureProjectGeneration: () => '7',
              },
            },
          },
        } as unknown as CanvasRendererRenderContext)}
      </>,
    );
    fireEvent.click(screen.getByRole('button', { name: '技术检查' }));
    await screen.findByText(/此修订没有诊断/);
    expect(request).toHaveBeenCalledExactlyOnceWith('/app/ontology/draft/validate/app/module', {
      method: 'POST',
      body: { fileId: 'model', content: JSON.stringify(content, null, 2), expectedGeneration: '7' },
    });
    expect(execute).not.toHaveBeenCalled();
  });
  it('routes version-context recovery through the existing workbench command', async () => {
    const execute = vi.fn(async () => {});
    const request = vi.fn(async () => {});
    const plugin = createOntologyStudioPlugin();
    render(
      <>
        {plugin.contributes!.bottomPanelTabs![1]!.render({
          file: { id: 'model', type: 'ontology' },
        })}
        {plugin.contributes!.canvasRenderers![0]!.render({
          file: { id: 'model', isDirty: false },
          content: {
            $schema: 'locode.business-ontology/v1',
            objects: [],
            scope: { applicationId: 'app', moduleId: 'module', topUnit: 'unit' },
          },
          surface: {},
          environment: {
            pluginContext: {
              commands: { execute },
              backend: {
                applicationId: 'app',
                topUnit: 'unit',
                request,
                captureProjectGeneration: () => {
                  throw Object.assign(new Error('项目版本上下文尚未加载'), {
                    code: 'PROJECT_GENERATION_REQUIRED',
                  });
                },
              },
            },
          },
        } as unknown as CanvasRendererRenderContext)}
      </>,
    );
    fireEvent.click(screen.getByRole('button', { name: '技术检查' }));
    const versionButton = await screen.findByRole('button', { name: '打开版本与发布' });
    await act(async () => {
      fireEvent.click(versionButton);
    });
    expect(execute).toHaveBeenCalledTimes(1);
    expect(execute).toHaveBeenCalledWith('workbench.openView', { viewId: 'project-version' });
    expect(request).toHaveBeenCalledExactlyOnceWith('/app/workspace/app/snapshot');
  });
  it('edits model files without a separate navigation entry', () => {
    const plugin = createOntologyStudioPlugin();
    expect(plugin.contributes?.activityBarItems ?? []).toEqual([]);
    expect(plugin.contributes?.primaryPanels ?? []).toEqual([]);
    expect(plugin.contributes?.workbenchViews ?? []).toEqual([]);
    expect(plugin.contributes?.canvasRenderers?.[0]?.fileTypes).toEqual(['ontology']);
    expect(plugin.contributes?.bottomPanelTabs?.map((tab) => tab.label)).toEqual([
      '设计',
      '校验与发布',
      '问题',
    ]);
    expect(plugin.contributes?.bottomPanelTabs?.[1]?.statusText).toBeUndefined();
    expect(plugin.contributes?.diagnosticProviders?.[0]?.fileTypes).toEqual(['ontology']);
  });
});
