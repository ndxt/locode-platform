import React, { StrictMode } from 'react';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { FlowCanvasNode, FlowInstanceGraphResult, InstanceGraphViewProps } from '../types';
import { getFlowInspectorState, getPublishedFlowDocument } from '../flow-store';
import { FLOW_HOST_COMMAND_IDS } from '../flow-host-adapter';
import { InstanceGraphView } from './InstanceGraphView';

const downloadInstance = vi.hoisted(() => vi.fn());
vi.mock('../flow-export', async (original) => ({
  ...(await original<typeof import('../flow-export')>()),
  downloadFlowJsonFile: downloadInstance,
}));

// Keep graph conversion and lifecycle real; replace only the browser canvas.
vi.mock('./InstanceCanvas', () => ({
  InstanceCanvas: ({ nodes }: { nodes: FlowCanvasNode[] }) => (
    <div data-testid="canvas">{nodes.map((node) => node.id).join(',')}</div>
  ),
}));

afterEach(() => {
  cleanup();
  downloadInstance.mockClear();
});

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason: Error) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

function result(id: string): FlowInstanceGraphResult {
  return {
    flowInstId: id,
    flowCode: 'flow-test',
    flow: { nodeList: [{ nodeId: id, nodeCode: id, nodeName: id, nodeType: 'A' }], transList: [] },
  };
}

function props(execute: ReturnType<typeof vi.fn>, id = 'instance-a'): InstanceGraphViewProps {
  return {
    pluginContext: { commands: { execute } },
    tab: { fileId: 'instance-graph-test', params: { flowInstId: id, flowCode: 'flow-test' } },
  } as unknown as InstanceGraphViewProps;
}

describe('InstanceGraphView loading', () => {
  it('downloads the loaded runtime snapshot from the instance page', async () => {
    const execute = vi.fn(async () => result('instance-a'));
    render(<InstanceGraphView {...props(execute)} />);
    await waitFor(() => expect(screen.getByTestId('canvas').textContent).toContain('instance-a'));
    fireEvent.click(screen.getByRole('button', { name: '下载实例 JSON' }));
    expect(downloadInstance).toHaveBeenCalledWith(
      expect.objectContaining({
        kind: 'instance',
        flowInstId: 'instance-a',
        graph: expect.objectContaining({ nodes: [expect.objectContaining({ id: 'instance-a' })] }),
      }),
      expect.stringContaining('instance-a'),
    );
  });

  it.each([false, true])('loads on first mount (StrictMode=%s)', async (strict) => {
    const execute = vi.fn(async () => result('instance-a'));
    const view = <InstanceGraphView {...props(execute)} />;
    render(strict ? <StrictMode>{view}</StrictMode> : view);
    await waitFor(() => expect(screen.getByTestId('canvas').textContent).toContain('instance-a'));
    expect(execute).toHaveBeenCalledWith(FLOW_HOST_COMMAND_IDS.getInstanceGraph, {
      flowInstId: 'instance-a',
      flowCode: 'flow-test',
    });
  });

  it('reports a missing instance id without requesting data', () => {
    const execute = vi.fn();
    render(<InstanceGraphView {...props(execute, '  ')} />);
    expect(screen.getByRole('alert').textContent).toContain('flowInstId');
    expect(execute).not.toHaveBeenCalled();
  });

  it.each(['success', 'error'] as const)(
    'ignores a late %s after switching instances',
    async (outcome) => {
      const old = deferred<FlowInstanceGraphResult>();
      const execute = vi.fn((_command, payload) =>
        payload.flowInstId === 'instance-a' ? old.promise : Promise.resolve(result('instance-b')),
      );
      const view = render(<InstanceGraphView {...props(execute)} />);
      view.rerender(<InstanceGraphView {...props(execute, 'instance-b')} />);
      await waitFor(() => expect(screen.getByTestId('canvas').textContent).toContain('instance-b'));
      await act(async () => {
        if (outcome === 'success') old.resolve(result('instance-a'));
        else old.reject(new Error('old instance failed'));
      });
      expect(screen.getByTestId('canvas').textContent).toContain('instance-b');
      expect(screen.getByTestId('canvas').textContent).not.toContain('instance-a');
      expect(screen.queryByRole('alert')).toBeNull();
    },
  );

  it('ignores a pending response after unmount', async () => {
    const pending = deferred<FlowInstanceGraphResult>();
    const execute = vi.fn(() => pending.promise);
    const view = render(<InstanceGraphView {...props(execute)} />);
    view.unmount();
    const previous = getPublishedFlowDocument('instance-graph-test');
    await act(async () => pending.resolve(result('after-unmount')));
    expect(getPublishedFlowDocument('instance-graph-test')).toBe(previous);
  });

  it('preserves runtime-only manual refresh', async () => {
    const execute = vi.fn(async () => result('instance-a'));
    render(<InstanceGraphView {...props(execute)} />);
    await waitFor(() => expect(screen.getByTestId('canvas').textContent).toContain('instance-a'));
    await act(async () => {
      await getFlowInspectorState().onInstanceRefresh?.();
    });
    expect(execute).toHaveBeenLastCalledWith(FLOW_HOST_COMMAND_IDS.getInstanceGraph, {
      flowInstId: 'instance-a',
      flowCode: 'flow-test',
      runtimeOnly: true,
    });
  });
});
