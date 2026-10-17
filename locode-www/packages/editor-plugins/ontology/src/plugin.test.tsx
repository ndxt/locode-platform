import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { CanvasRendererRenderContext } from '@shenbi/editor-plugin-api';
import { createOntologyStudioPlugin } from './plugin';

describe('ontology studio plugin', () => {
  it.each([undefined, { refreshed: true }])(
    'checks the host acknowledgement of remote refresh: %j',
    async (result) => {
      const execute = vi.fn(async () => result);
      const remoteBody = {
        $schema: 'locode.business-ontology/v1',
        displayName: '远端新',
        objects: [],
        scope: { applicationId: 'app', moduleId: 'module', topUnit: 'unit' },
      };
      const request = vi.fn(async (path: string) => {
        if (path.includes('/revisions/')) return { '': 1 };
        if (path.includes('/snapshot'))
          return {
            applicationId: 'app',
            revision: 'r1',
            generation: '7',
            fileTree: { nodes: [{ id: 'model', remoteId: 'doc-1', fileType: 'ontology' }] },
          };
        if (path.includes('/document/') || path === '/app/ontology/draft/app/module')
          return remoteBody;
        if (path.includes('/validate/')) return [];
        throw new Error(`Unexpected request: ${path}`);
      });
      const plugin = createOntologyStudioPlugin();
      const renderer = plugin.contributes!.canvasRenderers![0]!;
      render(
        <>
          {plugin.contributes!.bottomPanelTabs![1]!.render({
            file: { id: 'model', type: 'ontology' },
          })}
          {renderer.render({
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
                  captureProjectGeneration: () => '7',
                },
              },
            },
          } as unknown as CanvasRendererRenderContext)}
        </>,
      );
      // The saved file diverges from the backend body, so clicking the
      // technical check resolves it through the host refresh bridge instead
      // of failing outright.
      fireEvent.click(screen.getByRole('button', { name: '技术检查' }));
      if (result) await screen.findByText(/正在自动同步/);
      else
        expect((await screen.findByRole('alert')).textContent).toContain('当前宿主未完成远端同步');
      expect(execute).toHaveBeenCalledWith('workspace.refreshRemote');
    },
  );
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
    fireEvent.click(await screen.findByRole('button', { name: '打开版本与发布' }));
    expect(execute).toHaveBeenCalledTimes(1);
    expect(execute).toHaveBeenCalledWith('workbench.openView', { viewId: 'project-version' });
    expect(request).not.toHaveBeenCalled();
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
    ]);
    expect(plugin.contributes?.bottomPanelTabs?.[1]?.statusText).toBeUndefined();
    expect(plugin.contributes?.diagnosticProviders?.[0]?.fileTypes).toEqual(['ontology']);
  });
});
