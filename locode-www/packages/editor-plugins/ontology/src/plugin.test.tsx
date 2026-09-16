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
                backend: { applicationId: 'app', topUnit: 'unit', request: vi.fn() },
              },
            },
          } as unknown as CanvasRendererRenderContext)}
        </>,
      );
      fireEvent.click(screen.getByRole('button', { name: '同步远端模型' }));
      expect(execute).toHaveBeenCalledWith('workspace.refreshRemote');
      if (result) await screen.findByText(/远端同步已完成/);
      else
        expect((await screen.findByRole('alert')).textContent).toContain('当前宿主未完成远端同步');
    },
  );
  it('edits model files without a separate navigation entry', () => {
    const plugin = createOntologyStudioPlugin();
    expect(plugin.contributes?.activityBarItems ?? []).toEqual([]);
    expect(plugin.contributes?.primaryPanels ?? []).toEqual([]);
    expect(plugin.contributes?.workbenchViews ?? []).toEqual([]);
    expect(plugin.contributes?.canvasRenderers?.[0]?.fileTypes).toEqual(['ontology']);
  });
});
