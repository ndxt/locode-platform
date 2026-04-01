import { act, fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';
import { Console } from './Console';
import { useExecutionStore } from '../store/executionStore';
import { useRuntimeLogStore } from '../store/runtimeLogStore';

function resetStores() {
  useExecutionStore.setState({
    isRunning: false,
    lastResult: null,
    showOutput: false,
    openTestPanelId: 0,
    directExecuteId: 0,
    lastRequestParams: { query: '{}', body: '{}' },
    focusedNodeId: null,
    runTargetNodeId: null,
  });

  useRuntimeLogStore.setState({
    activeFile: null,
    files: {},
    nextErrorToken: 1,
  });
}

describe('Console', () => {
  beforeEach(() => {
    resetStores();
  });

  it('日志页在 page 文件下渲染通用请求日志视图', () => {
    render(
      <Console activeFile={{ fileId: 'page-1', fileType: 'page', fileName: 'Page 1' }} />,
    );

    fireEvent.click(screen.getByText('Logs'));
    expect(screen.getByText(/No logs for the current file|当前文件暂无联调日志/)).toBeInTheDocument();
  });

  it('日志页在 api 文件下沿用网关执行视图', () => {
    render(
      <Console activeFile={{ fileId: 'api-1', fileType: 'api', fileName: 'API 1' }} />,
    );

    fireEvent.click(screen.getByText('Logs'));
    expect(screen.getByText('准备就绪')).toBeInTheDocument();
  });

  it('网关执行开始时会自动切换到日志页', () => {
    render(
      <Console activeFile={{ fileId: 'page-1', fileType: 'page', fileName: 'Page 1' }} />,
    );

    act(() => {
      useExecutionStore.setState({ isRunning: true });
    });

    expect(screen.getByText(/No logs for the current file|当前文件暂无联调日志/)).toBeInTheDocument();
  });
});
