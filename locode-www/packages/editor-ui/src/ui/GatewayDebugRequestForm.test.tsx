import React, { useState } from 'react';
import { fireEvent, render, screen, within } from '@testing-library/react';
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

  it('根据接口类型只展示对应参数区', () => {
    const { rerender } = render(<ControlledDebugForm target={createTarget()} />);

    expect(screen.getByLabelText('Query Params')).toBeInTheDocument();
    expect(screen.queryByLabelText('Body JSON')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'URL Params' })).not.toBeInTheDocument();

    rerender(<ControlledDebugForm target={createTarget({ taskType: 'P', method: 'POST' })} />);
    expect(screen.getByLabelText('Body JSON')).toBeInTheDocument();
    expect(screen.queryByLabelText('Timer Params')).not.toBeInTheDocument();

    rerender(
      <ControlledDebugForm
        target={createTarget({ taskType: 'P', method: 'POST', requestBodyType: 'file' })}
      />,
    );
    expect(screen.getByLabelText('File')).toBeInTheDocument();
    expect(screen.queryByLabelText('Body JSON')).not.toBeInTheDocument();

    rerender(<ControlledDebugForm target={createTarget({ taskType: 'T', method: 'TIMER' })} />);
    expect(screen.getByLabelText('Timer Params')).toBeInTheDocument();
    expect(screen.queryByLabelText('Query Params')).not.toBeInTheDocument();

    rerender(<ControlledDebugForm target={createTarget({ taskType: 'M', method: 'MESSAGE' })} />);
    expect(screen.getByLabelText('Message JSON')).toBeInTheDocument();

    rerender(<ControlledDebugForm target={createTarget({ taskType: 'S', method: 'MODULE' })} />);
    expect(screen.getByLabelText('Module Params')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Query Params' }));
    expect(screen.getByLabelText('Query Params')).toBeInTheDocument();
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

  it('POST 和 PUT 支持 Request Body 与 FormData 切换', () => {
    render(<ControlledDebugForm target={createTarget({ taskType: 'P', method: 'POST' })} />);

    expect(screen.getByLabelText('Body JSON')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'FormData' }));
    expect(screen.getByLabelText('FormData')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Key-Value' }));
    fireEvent.click(screen.getByRole('button', { name: '添加参数' }));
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
    expect(screen.getByLabelText('Body JSON')).toBeInTheDocument();
  });

  it('历史下拉支持选择、单条删除、清空，并按接口分组', () => {
    const { rerender } = render(<ControlledDebugForm target={createTarget()} />);

    fireEvent.change(screen.getByLabelText('Query Params'), {
      target: { value: '{"id":"1"}' },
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

  it('执行输出左侧直接展示参数输入，结果区移到右侧', () => {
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
    expect(screen.getByLabelText('Query Params')).toBeInTheDocument();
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
});
