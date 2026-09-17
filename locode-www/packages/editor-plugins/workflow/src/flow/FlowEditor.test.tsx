/** @vitest-environment jsdom */
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { PluginContext } from '@shenbi/editor-plugin-api';
import { FlowEditor } from './FlowEditor';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function createPluginContext(execute: ReturnType<typeof vi.fn>): PluginContext {
  return {
    commands: {
      execute,
    },
  } as unknown as PluginContext;
}

describe('FlowEditor', () => {
  it('opens the flow instance list from the canvas floating button', async () => {
    const execute = vi.fn(async () => ({ nodeId: 'flow-node', runtimeId: 'flow-1' }));
    render(
      <FlowEditor
        fileId="flow-node"
        fileName="请假审批.flow.json"
        pluginContext={createPluginContext(execute)}
      />,
    );

    const button = screen.getByRole('button', { name: '流程实例' });
    fireEvent.click(button);

    await waitFor(() => {
      expect(execute).toHaveBeenCalledWith(
        'workbench.openView',
        expect.objectContaining({
          viewId: 'workflow.instances',
          label: '「请假审批」流程实例',
          instanceId: 'flow:flow-1',
          params: {
            flowCode: 'flow-1',
            flowName: '请假审批',
          },
        }),
      );
    });
  });

  it('falls back to the document meta when opening instances without file props', async () => {
    const execute = vi.fn(async () => ({}));
    render(
      <FlowEditor
        documentSchema={{
          id: 'flow-doc',
          name: '报销流程',
          type: 'workflow',
          attrs: {},
          nodes: [],
          edges: [],
        }}
        pluginContext={createPluginContext(execute)}
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: '流程实例' }));

    await waitFor(() => {
      expect(execute).toHaveBeenCalledWith(
        'workbench.openView',
        expect.objectContaining({
          viewId: 'workflow.instances',
          instanceId: 'flow:flow-doc',
          params: {
            flowCode: 'flow-doc',
            flowName: '报销流程',
          },
        }),
      );
    });
  });
});
