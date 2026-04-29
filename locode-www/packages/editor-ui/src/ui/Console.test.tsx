import { act, fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';
import { Console } from './Console';
import { useExecutionStore } from '../store/executionStore';
import { usePageDebugStore } from '../store/pageDebugStore';
import { useDiagnosticStore } from '../store/diagnosticStore';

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

  useDiagnosticStore.setState({
    files: {},
  });
}

describe('Console', () => {
  beforeEach(() => {
    resetStores();
  });

  it('Debug 页在 page 文件下渲染页面调试视图', () => {
    render(<Console activeFile={{ fileId: 'page-1', fileType: 'page', fileName: 'Page 1' }} />);

    fireEvent.click(screen.getByText('调试'));
    expect(screen.getByText(/No action trace yet.|暂无动作轨迹/)).toBeInTheDocument();
  });

  it('Debug 页在 api 文件下沿用网关执行视图', () => {
    render(<Console activeFile={{ fileId: 'api-1', fileType: 'api', fileName: 'API 1' }} />);

    fireEvent.click(screen.getByText('调试'));
    expect(screen.getByText('准备就绪')).toBeInTheDocument();
  });

  it('网关执行开始时会自动切换到 Debug 页', () => {
    render(<Console activeFile={{ fileId: 'page-1', fileType: 'page', fileName: 'Page 1' }} />);

    act(() => {
      useExecutionStore.setState({ isRunning: true });
    });

    expect(screen.getByText(/No action trace yet.|暂无动作轨迹/)).toBeInTheDocument();
  });

  it('Problems 页会展示当前文件诊断链路与计数', () => {
    useDiagnosticStore.getState().replaceFileDiagnostics('page-1', {
      'provider.page': [
        {
          id: 'diag-1',
          level: 'error',
          code: 'SET_STATE_KEY_NOT_FOUND',
          message: 'setState key does not exist: loadingX',
          file: {
            id: 'page-1',
            type: 'page',
            name: 'Page 1',
          },
          schemaPath: 'methods.query.body[0].key',
          chain: {
            reference: 'state.loadingX',
            scope: 'method:query',
            page: 'Page 1',
          },
        },
      ],
    });

    render(<Console activeFile={{ fileId: 'page-1', fileType: 'page', fileName: 'Page 1' }} />);

    expect(screen.getByText('问题')).toBeInTheDocument();
    expect(screen.getByText('state.loadingX -> method:query -> Page 1')).toBeInTheDocument();
    expect(screen.getByText('setState key does not exist: loadingX')).toBeInTheDocument();
    expect(screen.getByText('methods.query.body[0].key')).toBeInTheDocument();
  });

  it('文件资源页会展示资源视图并支持切换列表', () => {
    render(<Console activeFile={{ fileId: 'page-1', fileType: 'page', fileName: 'Page 1' }} />);

    fireEvent.click(screen.getByText('文件资源'));
    expect(screen.getByText('上传文件')).toBeInTheDocument();
    expect(screen.getByText('原始数据')).toBeInTheDocument();

    fireEvent.click(screen.getByLabelText('列表视图'));
    expect(screen.getByText(/全部资源，共 \d+ 项，已按最近更新排序/)).toBeInTheDocument();
    expect(screen.getByText('类型')).toBeInTheDocument();
  });

  it('文件资源页支持按资源类型切换', () => {
    render(<Console activeFile={{ fileId: 'page-1', fileType: 'page', fileName: 'Page 1' }} />);

    fireEvent.click(screen.getByText('文件资源'));
    fireEvent.click(screen.getByRole('button', { name: '图片' }));

    expect(screen.getByText('avatar.jpg')).toBeInTheDocument();
    expect(screen.queryByText('原始数据')).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: '回收站' }));
    expect(screen.getByText('回收站暂无资源')).toBeInTheDocument();
  });

  it('文件资源页支持更多操作菜单', () => {
    render(<Console activeFile={{ fileId: 'page-1', fileType: 'page', fileName: 'Page 1' }} />);

    fireEvent.click(screen.getByText('文件资源'));
    fireEvent.click(screen.getByLabelText('原始数据 更多操作'));

    expect(screen.getByRole('menuitem', { name: '预览' })).toBeInTheDocument();
    expect(screen.getByRole('menuitem', { name: '下载' })).toBeInTheDocument();

    fireEvent.click(screen.getByRole('menuitem', { name: '预览' }));
    expect(screen.getByText('预览：原始数据')).toBeInTheDocument();
  });
});
