import '@testing-library/jest-dom/vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { AgentNavigationCard } from './AgentNavigationCard';
import type { AgentNavigationTarget } from './agent-runtime-client';
import { CapabilityStore } from './capability-store';
import { AssistantPageWorkspace } from './assistant-page-workspace';

class ResizeObserverStub {
  observe() {}
  unobserve() {}
  disconnect() {}
}
globalThis.ResizeObserver ??= ResizeObserverStub as typeof ResizeObserver;
afterEach(cleanup);

it('selects a real object ID and opens once while the other known parameter is preserved', async () => {
  const open = vi.fn().mockResolvedValue(undefined);
  render(
    <AgentNavigationCard
      target={{
        ...target,
        inputSchema: {
          ...target.inputSchema,
          properties: {
            projectId: { type: 'string', enum: ['P1', 'P2'] },
            view: { type: 'string' },
          },
        },
        parameterOptions: {
          projectId: [
            { value: 'P1', label: '同名项目 / 一部 [P1]' },
            { value: 'P2', label: '同名项目 / 二部 [P2]' },
          ],
        },
      }}
      onOpen={open}
    />,
  );
  fireEvent.mouseDown(screen.getByLabelText('projectId'));
  fireEvent.click(screen.getByText('同名项目 / 二部 [P2]'));
  fireEvent.click(screen.getByRole('button', { name: '打开页面：项目详情' }));
  await waitFor(() => expect(open).toHaveBeenCalledOnce());
  expect(open.mock.calls[0]![0].parameterValues).toEqual({ projectId: 'P2', view: 'summary' });
});
const target: AgentNavigationTarget = {
  source: 'page',
  id: 'details',
  pageId: 'details',
  applicationId: 'app',
  title: '项目详情',
  definitionDigest: 'a'.repeat(64),
  params: { view: 'summary' },
  parameterValues: { view: 'summary' },
  inputSchema: {
    type: 'object',
    properties: {
      projectId: { type: 'string', title: '项目 ID' },
      view: { type: 'string', title: '视图' },
    },
    required: ['projectId'],
    additionalProperties: false,
  },
};

it('offers a restored report action only when this workspace can run it', () => {
  const workspace = new AssistantPageWorkspace();
  const onOpen = vi.fn();
  const openProposal: AgentNavigationTarget = {
    ...target,
    pageAction: { mode: 'open', actionId: 'query', values: {} },
  };
  const { rerender } = render(<AgentNavigationCard target={openProposal} onOpen={onOpen} />);
  const button = screen.getByRole('button', { name: /应用并查询/ });
  expect(button).toBeDisabled();
  expect(screen.getByText(/此入口未连接业务工作区/)).toBeVisible();
  fireEvent.click(button);
  expect(onOpen).not.toHaveBeenCalled();

  rerender(<AgentNavigationCard target={openProposal} pageWorkspace={workspace} onOpen={onOpen} />);
  expect(button).toBeEnabled();
  workspace.register('tab', {
    pageId: target.pageId,
    definitionDigest: target.definitionDigest,
    actions: ['query'],
    instance: { revision: 0, snapshot: () => ({}), execute: vi.fn() },
  });
  act(() => workspace.select('tab'));
  const currentProposal: AgentNavigationTarget = {
    ...target,
    pageAction: {
      mode: 'current',
      actionId: 'query',
      values: {},
      bindingId: workspace.capture()!.bindingId,
    },
  };
  rerender(
    <AgentNavigationCard target={currentProposal} pageWorkspace={workspace} onOpen={onOpen} />,
  );
  expect(button).toBeEnabled();
  act(() => workspace.select(undefined));
  expect(button).toBeDisabled();
  expect(screen.getByText(/请重新提出查询/)).toBeVisible();

  const otherWorkspace = new AssistantPageWorkspace();
  rerender(
    <AgentNavigationCard target={currentProposal} pageWorkspace={otherWorkspace} onOpen={onOpen} />,
  );
  expect(button).toBeDisabled();
  expect(onOpen).not.toHaveBeenCalled();
});

it('fills only the missing page parameter and opens once without a save or confirmation step', async () => {
  const open = vi.fn().mockResolvedValue(undefined);
  render(<AgentNavigationCard target={target} onOpen={open} />);
  expect(screen.getByRole('button', { name: '打开页面：项目详情' })).toBeDisabled();
  expect(screen.queryByLabelText('view')).not.toBeInTheDocument();
  fireEvent.change(screen.getByLabelText('projectId'), { target: { value: 'P100' } });
  fireEvent.click(screen.getByRole('button', { name: '打开页面：项目详情' }));
  await waitFor(() => expect(open).toHaveBeenCalledOnce());
  expect(open.mock.calls[0]![0].parameterValues).toEqual({ projectId: 'P100', view: 'summary' });
  expect(screen.queryByText(/保存|确认提交/)).not.toBeInTheDocument();
});

it('keeps nested arrays, false, zero and null while filling a missing page key', async () => {
  const open = vi.fn().mockResolvedValue(undefined);
  const known = { filter: { ids: ['A', 'B'] }, enabled: false, count: 0, note: null };
  render(
    <AgentNavigationCard
      target={{
        ...target,
        parameterValues: known,
        inputSchema: {
          type: 'object',
          properties: {
            projectId: { type: 'string' },
            filter: {
              type: 'object',
              properties: { ids: { type: 'array', items: { type: 'string' } } },
              additionalProperties: false,
            },
            enabled: { type: 'boolean' },
            count: { type: 'number' },
            note: { type: ['string', 'null'] },
          },
          required: ['projectId'],
          additionalProperties: false,
        },
      }}
      onOpen={open}
    />,
  );
  fireEvent.change(screen.getByLabelText('projectId'), { target: { value: 'selected' } });
  fireEvent.click(screen.getByRole('button', { name: '打开页面：项目详情' }));
  await waitFor(() => expect(open).toHaveBeenCalledOnce());
  expect(open.mock.calls[0]![0].parameterValues).toEqual({ ...known, projectId: 'selected' });
});

it('complete parameters need no empty form and duplicate clicks during revalidation do not open twice', async () => {
  let finish!: () => void;
  const open = vi.fn(
    () =>
      new Promise<void>((resolve) => {
        finish = resolve;
      }),
  );
  render(
    <AgentNavigationCard
      target={{ ...target, parameterValues: { projectId: 'P200', view: 'full' } }}
      onOpen={open}
    />,
  );
  expect(screen.queryByLabelText('projectId')).not.toBeInTheDocument();
  const button = screen.getByRole('button', { name: '打开页面：项目详情' });
  fireEvent.click(button);
  fireEvent.click(button);
  await waitFor(() => expect(open).toHaveBeenCalledOnce());
  finish();
  await waitFor(() => expect(button).not.toBeDisabled());
});

it('keeps menu navigation distinct and reports unsupported page parameters without opening', () => {
  const open = vi.fn();
  const menu = { ...target, source: 'menu' as const };
  delete menu.inputSchema;
  delete menu.parameterValues;
  const { rerender } = render(<AgentNavigationCard target={menu} onOpen={open} />);
  expect(screen.getByRole('button', { name: '进入菜单：项目详情' })).toBeEnabled();
  rerender(
    <AgentNavigationCard
      target={{ ...target, parameterIssue: '页面参数缺少类型声明' }}
      onOpen={open}
    />,
  );
  expect(screen.getByText('页面参数缺少类型声明')).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: /打开页面/ })).not.toBeInTheDocument();
  expect(open).not.toHaveBeenCalled();
});

it('autosaves without another button and opening waits for edits made during a pending save', async () => {
  let finish!: (value: AgentNavigationTarget) => void;
  const save = vi
    .fn()
    .mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          finish = resolve;
        }),
    )
    .mockImplementation(async (value) => ({ ...value, parameterRevision: 'r3' }));
  const open = vi.fn().mockResolvedValue(undefined);
  const initial = { ...target, navigationId: 'n1', parameterRevision: 'r1' };
  render(<AgentNavigationCard target={initial} onSave={save} onOpen={open} />);
  fireEvent.change(screen.getByLabelText('projectId'), { target: { value: 'P1' } });
  await waitFor(() => expect(save).toHaveBeenCalledOnce());
  fireEvent.change(screen.getByLabelText('projectId'), { target: { value: 'P2' } });
  fireEvent.click(screen.getByRole('button', { name: '打开页面：项目详情' }));
  expect(open).not.toHaveBeenCalled();
  await act(async () => finish({ ...save.mock.calls[0]![0], parameterRevision: 'r2' }));
  await waitFor(() => expect(open).toHaveBeenCalledOnce());
  expect(save).toHaveBeenCalledTimes(2);
  expect(save.mock.calls[1]![0]).toMatchObject({
    parameterRevision: 'r2',
    parameterValues: { projectId: 'P2', view: 'summary' },
  });
  expect(open.mock.calls[0]![0]).toMatchObject({
    parameterRevision: 'r3',
    parameterValues: { projectId: 'P2', view: 'summary' },
  });
});

it('failed autosave retains input and blocks opening until a successful retry', async () => {
  const save = vi.fn().mockRejectedValue(new Error('offline'));
  const open = vi.fn();
  render(<AgentNavigationCard target={target} onSave={save} onOpen={open} />);
  fireEvent.change(screen.getByLabelText('projectId'), { target: { value: 'P1' } });
  fireEvent.click(screen.getByRole('button', { name: '打开页面：项目详情' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('输入已保留');
  expect(screen.getByLabelText('projectId')).toHaveValue('P1');
  expect(open).not.toHaveBeenCalled();
  save.mockImplementation(async (value) => ({ ...value, parameterRevision: 'saved' }));
  fireEvent.click(screen.getByRole('button', { name: '打开页面：项目详情' }));
  await waitFor(() => expect(open).toHaveBeenCalledOnce());
});

it('returning before debounce restores only the same login/session/revision and never sends during unmount', async () => {
  const scope = new CapabilityStore(
    { userCode: 'A', topUnit: 't', applicationId: 'app', loginEpoch: '1' },
    vi.fn(),
  );
  const save = vi.fn().mockImplementation(async (value) => value);
  const initial = { ...target, navigationId: 'n1', parameterRevision: 'r1' };
  const props = { target: initial, scope, sessionId: 's1', onSave: save, onOpen: vi.fn() };
  const first = render(<AgentNavigationCard {...props} />);
  fireEvent.change(screen.getByLabelText('projectId'), { target: { value: 'P1' } });
  first.unmount();
  expect(save).not.toHaveBeenCalled();
  const second = render(<AgentNavigationCard {...props} busy />);
  expect(screen.getByText('P1')).toBeInTheDocument();
  second.unmount();
  const other = new CapabilityStore({ ...scope.scope, userCode: 'B', loginEpoch: '2' }, vi.fn());
  const third = render(<AgentNavigationCard {...props} scope={other} />);
  expect(screen.getByLabelText('projectId')).toHaveValue('');
  third.unmount();
  render(<AgentNavigationCard {...props} target={{ ...initial, parameterRevision: 'r2' }} />);
  expect(screen.getByLabelText('projectId')).toHaveValue('');
  expect(save).not.toHaveBeenCalled();
});
