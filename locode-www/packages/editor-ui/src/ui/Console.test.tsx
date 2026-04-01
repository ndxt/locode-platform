import { act, fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';
import { Console } from './Console';
import { useExecutionStore } from '../store/executionStore';
import { usePageDebugStore } from '../store/pageDebugStore';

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

  usePageDebugStore.setState({
    files: {},
    nextFocusToken: 1,
  });
}

describe('Console', () => {
  beforeEach(() => {
    resetStores();
  });

  it('Debug 页在 page 文件下渲染页面调试视图', () => {
    render(
      <Console activeFile={{ fileId: 'page-1', fileType: 'page', fileName: 'Page 1' }} />,
    );

    fireEvent.click(screen.getByText('Debug'));
    expect(screen.getByText(/No action trace yet.|暂无动作轨迹/)).toBeInTheDocument();
  });

  it('Debug 页在 api 文件下沿用网关执行视图', () => {
    render(
      <Console activeFile={{ fileId: 'api-1', fileType: 'api', fileName: 'API 1' }} />,
    );

    fireEvent.click(screen.getByText('Debug'));
    expect(screen.getByText('准备就绪')).toBeInTheDocument();
  });

  it('网关执行开始时会自动切换到 Debug 页', () => {
    render(
      <Console activeFile={{ fileId: 'page-1', fileType: 'page', fileName: 'Page 1' }} />,
    );

    act(() => {
      useExecutionStore.setState({ isRunning: true });
    });

    expect(screen.getByText(/No action trace yet.|暂无动作轨迹/)).toBeInTheDocument();
  });
});
