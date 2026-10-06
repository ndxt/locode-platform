import { act, fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { Console } from './Console';
import { DEFAULT_GATEWAY_DEBUG_DRAFT, useExecutionStore } from '../store/executionStore';
import { usePageDebugStore } from '../store/pageDebugStore';
import { useDiagnosticStore } from '../store/diagnosticStore';

function resetStores() {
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

  it('没有活动文件和插件标签时只展示文件资源', () => {
    render(<Console />);

    expect(screen.getAllByRole('tab').map((tab) => tab.textContent)).toEqual(['文件资源']);
    expect(screen.getByRole('tab', { name: '文件资源' })).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByRole('navigation', { name: '当前目录路径' })).toBeInTheDocument();
  });

  it('Debug 页在 page 文件下渲染页面调试视图', () => {
    render(<Console activeFile={{ fileId: 'page-1', fileType: 'page', fileName: 'Page 1' }} />);

    fireEvent.click(screen.getByText('调试'));
    expect(screen.getByText(/No action trace yet.|暂无动作轨迹/)).toBeInTheDocument();
  });

  it('文件资源标签挂载当前目录内容并透传后台命令', async () => {
    const execute = vi.fn(async (command: string) =>
      command === 'locode.projectFiles.loadLibrary'
        ? { libraryId: 'root', folderId: 'root', libraryName: '文件库' }
        : [{ fileId: 'document', folderId: 'root', fileName: '目录中的文件.txt' }],
    );
    render(
      <Console
        selectedTab="resources"
        activeFile={{ fileId: 'page-1', fileType: 'page', fileName: 'Page 1' }}
        resourceCommandExecutor={execute}
      />,
    );
    expect(await screen.findByText('目录中的文件.txt')).toBeInTheDocument();
    expect(screen.getByRole('navigation', { name: '当前目录路径' })).toBeInTheDocument();
    expect(execute).toHaveBeenCalledWith('locode.projectFiles.listFolder', { folderId: 'root' });
  });

  it('Debug 页在 api 文件下沿用网关执行视图', () => {
    render(<Console activeFile={{ fileId: 'api-1', fileType: 'api', fileName: 'API 1' }} />);

    fireEvent.click(screen.getByText('调试'));
    expect(screen.getByRole('toolbar', { name: '调试控制栏' })).toBeInTheDocument();
    expect(screen.getByRole('region', { name: '运行结果' })).toBeInTheDocument();
  });

  it('网关执行开始时会自动切换到 Debug 页', () => {
    render(<Console activeFile={{ fileId: 'page-1', fileType: 'page', fileName: 'Page 1' }} />);

    act(() => {
      useExecutionStore.setState({ isRunning: true });
    });

    expect(screen.getByText(/No action trace yet.|暂无动作轨迹/)).toBeInTheDocument();
  });

  it('页面问题标签保持可见，静态诊断列表隐藏且原始诊断保留', () => {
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

    render(
      <Console
        selectedTab="problems"
        problemFocusTick={1}
        activeFile={{ fileId: 'page-1', fileType: 'page', fileName: 'Page 1' }}
      />,
    );

    expect(screen.getByRole('tab', { name: /^问题/ })).toHaveAttribute('aria-selected', 'true');
    expect(screen.queryByText('setState key does not exist: loadingX')).not.toBeInTheDocument();
    expect(screen.queryByText('methods.query.body[0].key')).not.toBeInTheDocument();
    expect(screen.getByText('No problems in current file.')).toBeInTheDocument();
    expect(useDiagnosticStore.getState().getFileDiagnostics('page-1')).toHaveLength(1);
  });

  it('日志与状态页会展示默认错误记录详情', () => {
    render(<Console activeFile={{ fileId: 'api-1', fileType: 'api', fileName: 'API 1' }} />);

    fireEvent.click(screen.getByText('日志与状态'));

    expect(screen.getByText('历史执行记录')).toBeInTheDocument();
    expect(screen.getByText('基础信息')).toBeInTheDocument();
    expect(screen.getByText(/获取用户信息/)).toBeInTheDocument();
    expect(screen.getByText('调用下游服务 - user-service')).toBeInTheDocument();
    expect(screen.getAllByText('USER-SERVICE-500').length).toBeGreaterThan(0);
  });

  it('日志与状态页支持展开节点查看入参并折叠卸载数据', () => {
    render(<Console activeFile={{ fileId: 'api-1', fileType: 'api', fileName: 'API 1' }} />);

    fireEvent.click(screen.getByText('日志与状态'));
    fireEvent.click(screen.getByRole('button', { name: /请求参数/ }));

    expect(screen.getByText(/"query": \{/)).toBeInTheDocument();
    expect(screen.getAllByText(/"userId": 10086/).length).toBeGreaterThan(0);

    fireEvent.click(screen.getByRole('button', { name: /请求参数/ }));

    expect(screen.queryByText(/"query": \{/)).not.toBeInTheDocument();
  });

  it('日志与状态页支持在节点数据 tab 间切换', () => {
    render(<Console activeFile={{ fileId: 'api-1', fileType: 'api', fileName: 'API 1' }} />);

    fireEvent.click(screen.getByText('日志与状态'));

    expect(screen.getAllByText(/Connection refused/).length).toBeGreaterThan(0);

    fireEvent.click(screen.getByRole('button', { name: '入参' }));
    expect(screen.getByText(/"service": "user-service"/)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: '上下文' }));
    expect(screen.getByText(/"circuitBreaker": "closed"/)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: '错误' }));
    expect(screen.getAllByText('USER-SERVICE-500').length).toBeGreaterThan(0);
  });

  it('日志与状态页支持选择历史记录切换详情', () => {
    render(<Console activeFile={{ fileId: 'api-1', fileType: 'api', fileName: 'API 1' }} />);

    fireEvent.click(screen.getByText('日志与状态'));
    fireEvent.click(screen.getByText('req-8f7a3e1c'));

    expect(screen.getByText(/查询订单列表/)).toBeInTheDocument();
    expect(screen.getByText('/api/order/list')).toBeInTheDocument();
    expect(screen.getByText(/返回成功响应/)).toBeInTheDocument();
    expect(screen.getByText(/"total": 128/)).toBeInTheDocument();
  });

  it('日志与状态页支持状态筛选', () => {
    render(<Console activeFile={{ fileId: 'api-1', fileType: 'api', fileName: 'API 1' }} />);

    fireEvent.click(screen.getByText('日志与状态'));
    fireEvent.change(screen.getByLabelText('状态筛选'), { target: { value: 'timeout' } });

    expect(screen.getByText(/生成统计报表/)).toBeInTheDocument();
    expect(screen.getByText('/api/report/monthly')).toBeInTheDocument();
    expect(screen.getByText('GATEWAY-TIMEOUT')).toBeInTheDocument();
  });

  it('日志与状态页支持搜索请求 ID 或接口名', () => {
    render(<Console activeFile={{ fileId: 'api-1', fileType: 'api', fileName: 'API 1' }} />);

    fireEvent.click(screen.getByText('日志与状态'));
    fireEvent.change(screen.getByLabelText('搜索请求ID或接口名'), {
      target: { value: '查询订单' },
    });

    expect(screen.getByText(/查询订单列表/)).toBeInTheDocument();
    expect(screen.getAllByText('req-8f7a3e1c').length).toBeGreaterThan(0);
    expect(screen.queryByText(/获取用户信息/)).not.toBeInTheDocument();
  });

  it('日志与状态页支持清空本地模拟日志', () => {
    render(<Console activeFile={{ fileId: 'api-1', fileType: 'api', fileName: 'API 1' }} />);

    fireEvent.click(screen.getByText('日志与状态'));
    fireEvent.click(screen.getByRole('button', { name: '清空' }));

    expect(screen.getAllByText('暂无接口日志').length).toBeGreaterThan(0);
    expect(screen.queryByText(/获取用户信息/)).not.toBeInTheDocument();
  });
});
