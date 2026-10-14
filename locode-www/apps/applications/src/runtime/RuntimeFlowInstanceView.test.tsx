import '@testing-library/jest-dom/vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { RuntimeFlowInstanceView } from './RuntimeFlowInstanceView';
import { applicationsText } from '../i18n';
import { RuntimeAccessBoundary } from './access-feedback/RuntimeAccessBoundary';
import { LocodeApiError } from '../../../locode-shell/src/locode/client';
import { accessFeedbackText } from './access-feedback/access-feedback-text';
import { message } from 'antd';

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
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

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

  it.each([
    ['HTTP 403', { httpStatus: 403 }],
    ['HTTP 200 with business 403', { httpStatus: 200, businessCode: 403 }],
  ] as const)(
    'handles %s as a terminal local graph failure and retains the page input',
    async (_scenario, codes) => {
      const rawMessage = 'No auth: private workflow role';
      getInstanceGraph.mockRejectedValueOnce(
        new LocodeApiError(rawMessage, 403, { code: 403, message: rawMessage }, codes),
      );
      const warning = vi.spyOn(message, 'warning').mockImplementation(() => undefined as never);
      render(
        <RuntimeAccessBoundary fetcher={vi.fn()} pageName="流程实例图">
          {() => (
            <div>
              <input aria-label="未提交说明" defaultValue="保留原表单" />
              <RuntimeFlowInstanceView flowInstId="denied" />
            </div>
          )}
        </RuntimeAccessBoundary>,
      );
      fireEvent.change(screen.getByLabelText('未提交说明'), {
        target: { value: '用户在图外编辑的内容' },
      });
      await waitFor(() =>
        expect(renderView.mock.lastCall?.[0].data).toEqual({
          error: accessFeedbackText('operationForbidden'),
        }),
      );
      expect(renderView.mock.lastCall?.[0].emptyText).toBe(
        accessFeedbackText('operationForbidden'),
      );
      expect(screen.queryByTestId('runtime-access-feedback')).not.toBeInTheDocument();
      expect(screen.getByLabelText('未提交说明')).toHaveValue('用户在图外编辑的内容');
      expect(warning).toHaveBeenCalledOnce();
      expect(screen.queryByText(rawMessage)).not.toBeInTheDocument();
      expect(
        renderView.mock.calls.some(
          ([props]) => props.data?.error === rawMessage || props.emptyText === rawMessage,
        ),
      ).toBe(false);
    },
  );

  it('retains ordinary HTTP 500 graph feedback and leaves the page mounted', async () => {
    const rawMessage = 'Workflow graph storage unavailable';
    getInstanceGraph.mockRejectedValueOnce(
      new LocodeApiError(rawMessage, 500, { code: 500, message: rawMessage }),
    );
    const warning = vi.spyOn(message, 'warning').mockImplementation(() => undefined as never);
    render(
      <RuntimeAccessBoundary fetcher={vi.fn()}>
        {() => <RuntimeFlowInstanceView flowInstId="failed" />}
      </RuntimeAccessBoundary>,
    );
    await waitFor(() => expect(renderView.mock.lastCall?.[0].data).toEqual({ error: rawMessage }));
    expect(renderView.mock.lastCall?.[0].emptyText).toBe(rawMessage);
    expect(screen.queryByTestId('runtime-access-feedback')).not.toBeInTheDocument();
    expect(warning).not.toHaveBeenCalled();
  });
});
