import React from 'react';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { App } from 'antd';
import { FLOW_HOST_COMMAND_IDS } from '../flow-host-adapter';
import { clearFlowInspectorState, setFlowInspectorState } from '../flow-store';
import type { InstanceOutlinePanelProps } from '../types';
import { InstanceOutlinePanel } from './InstanceOutlinePanel';

afterEach(() => {
  cleanup();
  clearFlowInspectorState();
});

describe('InstanceOutlinePanel business page action', () => {
  it.each([
    { state: 'N', label: '办理页面', pageId: 'handle-page', mode: 'form' },
    { state: 'C', label: '查看业务页面', pageId: 'view-page', mode: 'view' },
  ])('opens $mode page with task parameters for node state $state', async (testCase) => {
    setFlowInspectorState({ fileId: 'instance-outline', flowInstId: 'flow-1', mode: 'instance' });
    const execute = vi.fn(async (command: string) => {
      if (command === FLOW_HOST_COMMAND_IDS.listInstanceNodes)
        return [
          {
            flowInstId: 'flow-1',
            flowOptId: 'business-1',
            nodeInstId: 'node-inst-1',
            nodeId: 'node-1',
            nodeName: '业务处理',
            nodeState: testCase.state,
            userCode: 'u1',
            optParamsJson: {
              pageId: 'handle-page',
              viewPageId: 'view-page',
              params: [{ name: 'scene', from: 'const', expr: '  review  ' }],
            },
          },
        ];
      if (command === FLOW_HOST_COMMAND_IDS.getModuleContext) return {};
      if (command === 'workspace.openRuntimeResource') return { opened: true };
      return [];
    });
    const context = {
      environment: { pluginContext: { commands: { execute } } },
    } as unknown as InstanceOutlinePanelProps['context'];
    render(
      <App>
        <InstanceOutlinePanel context={context} />
      </App>,
    );
    fireEvent.click(await screen.findByRole('button', { name: testCase.label }));
    await waitFor(() =>
      expect(execute).toHaveBeenCalledWith('workspace.openRuntimeResource', {
        fileId: testCase.pageId,
        query: expect.objectContaining({
          nodeInstId: 'node-inst-1',
          flowOptId: 'business-1',
          mode: testCase.mode,
          scene: '  review  ',
        }),
      }),
    );
    expect(
      execute.mock.calls.some(([command]) => command === FLOW_HOST_COMMAND_IDS.listInstances),
    ).toBe(false);
  });
});
