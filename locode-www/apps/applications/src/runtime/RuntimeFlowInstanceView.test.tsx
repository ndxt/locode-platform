import { act, cleanup, render, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { RuntimeFlowInstanceView } from './RuntimeFlowInstanceView';
import { applicationsText } from '../i18n';

const { getInstanceGraph, renderView } = vi.hoisted(() => ({
  getInstanceGraph: vi.fn(),
  renderView: vi.fn(),
}));
vi.mock('@shenbi/locode-runtime-components', () => ({
  FlowInstanceView: (props: unknown) => {
    renderView(props);
    return null;
  },
}));
vi.mock('../../../locode-shell/src/locode/flow-instance-resources', () => ({
  LocodeFlowInstanceApi: class {
    getInstanceGraph = getInstanceGraph;
  },
}));

describe('RuntimeFlowInstanceView', () => {
  beforeEach(() => vi.clearAllMocks());
  afterEach(cleanup);

  it('loads the bound instance snapshot intact and respects supplied snapshots', async () => {
    const snapshot = { flowInstId: 'one', flow: { nodeList: [], transList: [] }, nodeRecords: [] };
    getInstanceGraph.mockResolvedValue(snapshot);
    const view = render(<RuntimeFlowInstanceView flowInstId=" one " flowCode=" 001834 " />);
    expect(renderView.mock.lastCall?.[0].emptyText).toBe(applicationsText('loadingWorkflowGraph'));
    await waitFor(() => expect(renderView.mock.lastCall?.[0].data).toBe(snapshot));
    expect(renderView.mock.lastCall?.[0].emptyText).toBe(applicationsText('noWorkflowGraphData'));
    expect(getInstanceGraph).toHaveBeenCalledExactlyOnceWith({
      flowInstId: 'one',
      flowCode: '001834',
    });
    const supplied = { flowInstId: 'supplied', flow: { nodes: [], edges: [] } };
    view.rerender(<RuntimeFlowInstanceView flowInstId="two" data={supplied} />);
    expect(renderView.mock.lastCall?.[0].data).toBe(supplied);
    expect(renderView.mock.lastCall?.[0].emptyText).toBe(applicationsText('noWorkflowGraphData'));
    expect(getInstanceGraph).toHaveBeenCalledTimes(1);
  });

  it('hides previous data immediately and discards responses for an old instance', async () => {
    let finishOld!: (value: unknown) => void;
    let finishNew!: (value: unknown) => void;
    getInstanceGraph
      .mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            finishOld = resolve;
          }),
      )
      .mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            finishNew = resolve;
          }),
      );
    const view = render(<RuntimeFlowInstanceView flowInstId="old" />);
    view.rerender(<RuntimeFlowInstanceView flowInstId="new" />);
    await act(async () => finishOld({ flowInstId: 'old' }));
    expect(renderView.mock.lastCall?.[0].data).toBeUndefined();
    const current = { flowInstId: 'new', flow: { nodeList: [] } };
    await act(async () => finishNew(current));
    expect(renderView.mock.lastCall?.[0].data).toBe(current);
    view.rerender(<RuntimeFlowInstanceView />);
    expect(renderView.mock.lastCall?.[0].data).toBeUndefined();
  });

  it('shows an authorized API failure without substituting another definition', async () => {
    getInstanceGraph.mockRejectedValue(new Error('Access denied'));
    render(<RuntimeFlowInstanceView flowInstId="denied" />);
    await waitFor(() =>
      expect(renderView.mock.lastCall?.[0].data).toEqual({ error: 'Access denied' }),
    );
  });
});
