import React, { useState } from 'react';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  DEFAULT_GATEWAY_DEBUG_DRAFT,
  useExecutionStore,
  type GatewayDebugDraft,
  type GatewayDebugTarget,
} from '../store/executionStore';
import { ExecutionOutput } from './ExecutionOutput';
import { GatewayDebugRequestForm } from './GatewayDebugRequestForm';

function resetExecutionStore() {
  useExecutionStore.setState({
    isRunning: false,
    lastResult: null,
    activeExecutionTargetKey: '',
    lastResultTargetKey: '',
    showOutput: false,
    openTestPanelId: 0,
    directExecuteId: 0,
    debugTarget: null,
    debugDraft: DEFAULT_GATEWAY_DEBUG_DRAFT,
    lastRequestParams: { query: '{}', body: '{}' },
    focusedNodeId: null,
    runTargetNodeId: null,
    responseSchemaApplyRequest: null,
  });
}

function createTarget(overrides: Partial<GatewayDebugTarget> = {}): GatewayDebugTarget {
  return {
    fileId: 'api-1',
    fileName: 'Demo API',
    taskType: 'G',
    method: 'GET',
    path: '/demo',
    requestBodyType: 'obj',
    canRun: true,
    ...overrides,
  };
}

function ControlledDebugForm({
  target,
  initialDraft = DEFAULT_GATEWAY_DEBUG_DRAFT,
  onRun = vi.fn(),
}: {
  target: GatewayDebugTarget;
  initialDraft?: GatewayDebugDraft | undefined;
  onRun?: (draft: GatewayDebugDraft) => void;
}) {
  const [draft, setDraft] = useState(initialDraft);
  return (
    <GatewayDebugRequestForm
      target={target}
      draft={draft}
      onDraftChange={(patch) => setDraft((current) => ({ ...current, ...patch }))}
      onRun={onRun}
    />
  );
}

describe('GatewayDebugRequestForm', () => {
  beforeEach(() => {
    window.localStorage.clear();
    resetExecutionStore();
  });

  afterEach(() => {
    window.localStorage.clear();
    resetExecutionStore();
  });

  it('根据接口类型只展示对应参数区', async () => {
    const { rerender } = render(<ControlledDebugForm target={createTarget()} />);

    expect(await screen.findByLabelText('Query Params Key')).toBeInTheDocument();
    expect(screen.queryByLabelText('Body JSON')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'URL Params' })).not.toBeInTheDocument();

    rerender(<ControlledDebugForm target={createTarget({ taskType: 'P', method: 'POST' })} />);
    expect(await screen.findByLabelText('Body JSON Key')).toBeInTheDocument();
    expect(screen.queryByLabelText('Timer Params')).not.toBeInTheDocument();

    rerender(
      <ControlledDebugForm
        target={createTarget({ taskType: 'P', method: 'POST', requestBodyType: 'file' })}
      />,
    );
    expect(screen.getByLabelText('File')).toBeInTheDocument();
    expect(screen.queryByLabelText('Body JSON Key')).not.toBeInTheDocument();

    rerender(<ControlledDebugForm target={createTarget({ taskType: 'T', method: 'TIMER' })} />);
    expect(await screen.findByRole('button', { name: 'Timer Params' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Query Params' })).not.toBeInTheDocument();

    rerender(<ControlledDebugForm target={createTarget({ taskType: 'M', method: 'MESSAGE' })} />);
    expect(await screen.findByRole('button', { name: 'Message JSON' })).toBeInTheDocument();

    rerender(<ControlledDebugForm target={createTarget({ taskType: 'S', method: 'MODULE' })} />);
    expect(await screen.findByRole('button', { name: 'Module Params' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Query Params' }));
    expect(await screen.findByLabelText('Query Params Key')).toBeInTheDocument();
  });

  it('只校验当前接口可见输入', () => {
    const onRun = vi.fn();
    render(
      <ControlledDebugForm
        target={createTarget({ taskType: 'G', method: 'GET' })}
        initialDraft={{
          ...DEFAULT_GATEWAY_DEBUG_DRAFT,
          body: '{bad body json',
          query: '{"id":"1"}',
        }}
        onRun={onRun}
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: /开始运行/ }));

    expect(onRun).toHaveBeenCalledTimes(1);
  });

  it('JSON 和 Key-Value 模式可以互转编辑', () => {
    render(
      <ControlledDebugForm
        target={createTarget()}
        initialDraft={{
          ...DEFAULT_GATEWAY_DEBUG_DRAFT,
          query: '{"page":1}',
        }}
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Key-Value' }));
    fireEvent.change(screen.getByLabelText('Query Params Value'), {
      target: { value: '2' },
    });
    fireEvent.click(screen.getByRole('button', { name: '添加参数' }));
    fireEvent.blur(screen.getAllByLabelText('Query Params Key')[1], {
      target: { value: 'keyword' },
    });
    fireEvent.change(screen.getAllByLabelText('Query Params Value')[1], {
      target: { value: 'demo' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'JSON' }));

    const queryValue = JSON.parse(
      (screen.getByLabelText('Query Params') as HTMLTextAreaElement).value,
    );
    expect(queryValue).toEqual({ page: 2, keyword: 'demo' });
  });

  it('默认使用 Key-Value，并支持键盘连续录入', async () => {
    render(<ControlledDebugForm target={createTarget()} />);

    const firstKeyInput = await screen.findByLabelText('Query Params Key');
    expect(firstKeyInput).toHaveValue('param1');
    await waitFor(() => {
      expect(document.activeElement).toBe(firstKeyInput);
    });
    expect((firstKeyInput as HTMLInputElement).selectionStart).toBe(0);
    expect((firstKeyInput as HTMLInputElement).selectionEnd).toBe('param1'.length);

    fireEvent.click(screen.getByRole('button', { name: '添加参数' }));
    const keyInputs = await screen.findAllByLabelText('Query Params Key');
    await waitFor(() => {
      expect(document.activeElement).toBe(keyInputs[1]);
    });
    expect(keyInputs[1]).toHaveValue('param2');
    expect((keyInputs[1] as HTMLInputElement).selectionStart).toBe(0);
    expect((keyInputs[1] as HTMLInputElement).selectionEnd).toBe('param2'.length);

    const valueInputs = screen.getAllByLabelText('Query Params Value');
    valueInputs[0].focus();
    fireEvent.keyDown(valueInputs[0], { key: 'Tab' });

    await waitFor(() => {
      expect(document.activeElement).toBe(keyInputs[1]);
    });
  });

  it('POST 和 PUT 支持 Request Body 与 FormData 切换', async () => {
    render(<ControlledDebugForm target={createTarget({ taskType: 'P', method: 'POST' })} />);

    expect(await screen.findByLabelText('Body JSON Key')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'FormData' }));
    expect(await screen.findByLabelText('FormData Key')).toBeInTheDocument();

    fireEvent.blur(screen.getByLabelText('FormData Key'), {
      target: { value: 'name' },
    });
    fireEvent.change(screen.getByLabelText('FormData Value'), {
      target: { value: 'demo' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'JSON' }));

    const formDataValue = JSON.parse(
      (screen.getByLabelText('FormData') as HTMLTextAreaElement).value,
    );
    expect(formDataValue).toEqual({ name: 'demo' });

    fireEvent.click(screen.getByRole('button', { name: 'Request Body' }));
    expect(await screen.findByLabelText('Body JSON Key')).toBeInTheDocument();
  });

  it('Key-Value 键名未显式失焦时运行也会使用最新参数', async () => {
    const onRun = vi.fn();
    render(<ControlledDebugForm target={createTarget()} onRun={onRun} />);

    fireEvent.change(await screen.findByLabelText('Query Params Key'), {
      target: { value: 'sort' },
    });
    fireEvent.change(screen.getByLabelText('Query Params Value'), {
      target: { value: 'addTime' },
    });

    fireEvent.click(screen.getByRole('button', { name: '添加参数' }));
    await waitFor(() => {
      expect(screen.getAllByLabelText('Query Params Key')).toHaveLength(2);
    });
    fireEvent.change(screen.getAllByLabelText('Query Params Key')[1], {
      target: { value: 'order' },
    });
    fireEvent.change(screen.getAllByLabelText('Query Params Value')[1], {
      target: { value: 'desc' },
    });

    fireEvent.click(screen.getByRole('button', { name: '添加参数' }));
    await waitFor(() => {
      expect(screen.getAllByLabelText('Query Params Key')).toHaveLength(3);
    });
    fireEvent.change(screen.getAllByLabelText('Query Params Key')[2], {
      target: { value: 'pageNo' },
    });
    fireEvent.change(screen.getAllByLabelText('Query Params Value')[2], {
      target: { value: '1' },
    });

    fireEvent.click(screen.getByRole('button', { name: /开始运行/ }));

    expect(onRun).toHaveBeenCalledTimes(1);
    expect(JSON.parse(onRun.mock.calls[0]![0].query)).toEqual({
      sort: 'addTime',
      order: 'desc',
      pageNo: 1,
    });
  });

  it('历史下拉支持选择、单条删除、清空，并按接口分组', async () => {
    const { rerender } = render(<ControlledDebugForm target={createTarget()} />);

    fireEvent.blur(await screen.findByLabelText('Query Params Key'), {
      target: { value: 'id' },
    });
    fireEvent.change(screen.getByLabelText('Query Params Value'), {
      target: { value: '1' },
    });
    fireEvent.click(screen.getByRole('button', { name: '保存历史' }));

    expect(screen.getByRole('combobox', { name: '调试历史' }).children).toHaveLength(2);

    fireEvent.click(screen.getByRole('button', { name: '删除选中历史' }));
    expect(screen.getByRole('combobox', { name: '调试历史' }).children).toHaveLength(1);

    fireEvent.click(screen.getByRole('button', { name: '保存历史' }));
    fireEvent.click(screen.getByRole('button', { name: '清空当前接口历史' }));
    expect(screen.getByRole('combobox', { name: '调试历史' }).children).toHaveLength(1);

    fireEvent.click(screen.getByRole('button', { name: '保存历史' }));
    rerender(<ControlledDebugForm target={createTarget({ fileId: 'api-2', path: '/other' })} />);

    expect(screen.getByRole('combobox', { name: '调试历史' }).children).toHaveLength(1);
  });

  it('执行输出左侧直接展示参数输入，结果区移到右侧', async () => {
    useExecutionStore.setState({
      debugTarget: createTarget({ fileId: 'api-header', path: '/header' }),
      debugDraft: DEFAULT_GATEWAY_DEBUG_DRAFT,
    });

    render(<ExecutionOutput />);

    const header = screen.getByRole('toolbar', { name: '调试控制栏' });
    const buttons = within(header).getAllByRole('button');

    expect(buttons[0]).toHaveAttribute('aria-label', '开始运行');
    expect(within(header).getByRole('combobox', { name: '调试历史' })).toBeInTheDocument();
    expect(screen.queryByText(/准备就绪/)).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '当前步骤数据' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '全部节点数据' })).not.toBeInTheDocument();
    expect(screen.getByRole('region', { name: '运行结果' })).toBeInTheDocument();
    expect(screen.getAllByRole('combobox', { name: '调试历史' })).toHaveLength(1);
    expect(await screen.findByLabelText('Query Params Key')).toBeInTheDocument();
  });

  it('成功结果可以发出应用 Response 类型事件', () => {
    useExecutionStore.setState({
      debugTarget: createTarget({ fileId: 'api-response', path: '/response' }),
      lastResult: {
        status: 200,
        data: { id: 1, name: 'demo' },
        logs: [],
        duration: 18,
      },
    });

    render(<ExecutionOutput />);

    const header = screen.getByRole('toolbar', { name: '调试控制栏' });
    const resultPanel = screen.getByRole('region', { name: '运行结果' });

    expect(within(header).getAllByRole('button')[0]).toHaveAttribute('aria-label', '开始运行');
    expect(within(header).getByRole('combobox', { name: '调试历史' })).toBeInTheDocument();
    expect(within(header).queryByText(/HTTP 200/)).not.toBeInTheDocument();
    expect(within(resultPanel).getByText(/HTTP 200/)).toBeInTheDocument();
    expect(within(resultPanel).getByLabelText('返回数据')).toHaveTextContent('"id": 1');
    expect(
      within(resultPanel).queryByText('最终 HTTP 返回数据 (Response Payload)'),
    ).not.toBeInTheDocument();
    expect(within(resultPanel).queryByText(/Variables Snapshot/)).not.toBeInTheDocument();
    expect(within(resultPanel).queryByText('Response 类型预览')).not.toBeInTheDocument();
    expect(within(resultPanel).queryByText('Execution Trace')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: '设为 Response 类型' }));

    const request = useExecutionStore.getState().responseSchemaApplyRequest;
    expect(request?.fileId).toBe('api-response');
    expect(request?.schema.kind).toBe('object');
    expect(request?.schema.properties?.id?.kind).toBe('number');
    expect(request?.schema.properties?.name?.kind).toBe('string');
  });

  it('运行结果区域可以拖动调整宽度', () => {
    useExecutionStore.setState({
      debugTarget: createTarget({ fileId: 'api-resize', path: '/resize' }),
      lastResult: {
        status: 200,
        data: { ok: true },
        logs: [],
        duration: 12,
      },
    });

    render(<ExecutionOutput />);

    const resizer = screen.getByRole('separator', { name: '调整运行结果宽度' });
    const splitPane = resizer.parentElement as HTMLElement;
    vi.spyOn(splitPane, 'getBoundingClientRect').mockReturnValue({
      x: 0,
      y: 0,
      left: 0,
      right: 1000,
      top: 0,
      bottom: 320,
      width: 1000,
      height: 320,
      toJSON: () => ({}),
    });

    expect(splitPane.style.getPropertyValue('--resizable-split-right-width')).toBe('430px');

    fireEvent.mouseDown(resizer, { clientX: 570 });
    fireEvent.mouseMove(window, { clientX: 500 });

    expect(splitPane.style.getPropertyValue('--resizable-split-right-width')).toBe('500px');

    fireEvent.mouseMove(window, { clientX: 900 });

    expect(splitPane.style.getPropertyValue('--resizable-split-right-width')).toBe('320px');

    fireEvent.mouseUp(window);
  });
});
