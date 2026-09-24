import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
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

  afterEach(() => {
    vi.useRealTimers();
  });

  it('Debug 页在 page 文件下渲染页面调试视图', () => {
    render(<Console activeFile={{ fileId: 'page-1', fileType: 'page', fileName: 'Page 1' }} />);

    fireEvent.click(screen.getByText('调试'));
    expect(screen.getByText(/No action trace yet.|暂无动作轨迹/)).toBeInTheDocument();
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

  it('页面静态诊断列表隐藏，旧 Problems 选中状态回退调试且原始诊断保留', () => {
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

    expect(screen.queryByText('问题')).not.toBeInTheDocument();
    expect(screen.queryByText('setState key does not exist: loadingX')).not.toBeInTheDocument();
    expect(screen.queryByText('methods.query.body[0].key')).not.toBeInTheDocument();
    expect(screen.getByRole('tab', { name: '调试' })).toHaveAttribute('aria-selected', 'true');
    expect(useDiagnosticStore.getState().getFileDiagnostics('page-1')).toHaveLength(1);
  });

  it('日志与状态页会展示默认错误记录详情', () => {
    render(<Console activeFile={{ fileId: 'page-1', fileType: 'page', fileName: 'Page 1' }} />);

    fireEvent.click(screen.getByText('日志与状态'));

    expect(screen.getByText('历史执行记录')).toBeInTheDocument();
    expect(screen.getByText('基础信息')).toBeInTheDocument();
    expect(screen.getByText(/获取用户信息/)).toBeInTheDocument();
    expect(screen.getByText('调用下游服务 - user-service')).toBeInTheDocument();
    expect(screen.getAllByText('USER-SERVICE-500').length).toBeGreaterThan(0);
  });

  it('日志与状态页支持展开节点查看入参并折叠卸载数据', () => {
    render(<Console activeFile={{ fileId: 'page-1', fileType: 'page', fileName: 'Page 1' }} />);

    fireEvent.click(screen.getByText('日志与状态'));
    fireEvent.click(screen.getByRole('button', { name: /请求参数/ }));

    expect(screen.getByText(/"query": \{/)).toBeInTheDocument();
    expect(screen.getAllByText(/"userId": 10086/).length).toBeGreaterThan(0);

    fireEvent.click(screen.getByRole('button', { name: /请求参数/ }));

    expect(screen.queryByText(/"query": \{/)).not.toBeInTheDocument();
  });

  it('日志与状态页支持在节点数据 tab 间切换', () => {
    render(<Console activeFile={{ fileId: 'page-1', fileType: 'page', fileName: 'Page 1' }} />);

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
    render(<Console activeFile={{ fileId: 'page-1', fileType: 'page', fileName: 'Page 1' }} />);

    fireEvent.click(screen.getByText('日志与状态'));
    fireEvent.click(screen.getByText('req-8f7a3e1c'));

    expect(screen.getByText(/查询订单列表/)).toBeInTheDocument();
    expect(screen.getByText('/api/order/list')).toBeInTheDocument();
    expect(screen.getByText(/返回成功响应/)).toBeInTheDocument();
    expect(screen.getByText(/"total": 128/)).toBeInTheDocument();
  });

  it('日志与状态页支持状态筛选', () => {
    render(<Console activeFile={{ fileId: 'page-1', fileType: 'page', fileName: 'Page 1' }} />);

    fireEvent.click(screen.getByText('日志与状态'));
    fireEvent.change(screen.getByLabelText('状态筛选'), { target: { value: 'timeout' } });

    expect(screen.getByText(/生成统计报表/)).toBeInTheDocument();
    expect(screen.getByText('/api/report/monthly')).toBeInTheDocument();
    expect(screen.getByText('GATEWAY-TIMEOUT')).toBeInTheDocument();
  });

  it('日志与状态页支持搜索请求 ID 或接口名', () => {
    render(<Console activeFile={{ fileId: 'page-1', fileType: 'page', fileName: 'Page 1' }} />);

    fireEvent.click(screen.getByText('日志与状态'));
    fireEvent.change(screen.getByLabelText('搜索请求ID或接口名'), {
      target: { value: '查询订单' },
    });

    expect(screen.getByText(/查询订单列表/)).toBeInTheDocument();
    expect(screen.getAllByText('req-8f7a3e1c').length).toBeGreaterThan(0);
    expect(screen.queryByText(/获取用户信息/)).not.toBeInTheDocument();
  });

  it('日志与状态页支持清空本地模拟日志', () => {
    render(<Console activeFile={{ fileId: 'page-1', fileType: 'page', fileName: 'Page 1' }} />);

    fireEvent.click(screen.getByText('日志与状态'));
    fireEvent.click(screen.getByRole('button', { name: '清空' }));

    expect(screen.getAllByText('暂无接口日志').length).toBeGreaterThan(0);
    expect(screen.queryByText(/获取用户信息/)).not.toBeInTheDocument();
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

  it('文件资源页支持点击文件夹进入和返回', () => {
    render(<Console activeFile={{ fileId: 'page-1', fileType: 'page', fileName: 'Page 1' }} />);

    fireEvent.click(screen.getByText('文件资源'));
    fireEvent.click(screen.getByText('素材库'));

    expect(screen.getByText('dashboard.png')).toBeInTheDocument();
    expect(screen.getByText('avatar.jpg')).toBeInTheDocument();
    expect(screen.queryByText('原始数据')).not.toBeInTheDocument();
    expect(screen.getByText('已进入文件夹：素材库')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: '返回全部资源' }));
    expect(screen.getByText('原始数据')).toBeInTheDocument();
  });

  it('文件资源页支持新建文件夹', () => {
    render(<Console activeFile={{ fileId: 'page-1', fileType: 'page', fileName: 'Page 1' }} />);

    fireEvent.click(screen.getByText('文件资源'));
    fireEvent.click(screen.getByRole('button', { name: '新建文件夹' }));
    fireEvent.change(screen.getByLabelText('文件夹名称'), { target: { value: '交付材料' } });
    fireEvent.click(screen.getByRole('button', { name: '确认' }));

    expect(screen.getByText('交付材料')).toBeInTheDocument();
    expect(screen.getByText('已新建文件夹：交付材料')).toBeInTheDocument();
  });

  it('文件资源页支持在当前文件夹中新建子文件夹', () => {
    render(<Console activeFile={{ fileId: 'page-1', fileType: 'page', fileName: 'Page 1' }} />);

    fireEvent.click(screen.getByText('文件资源'));
    fireEvent.click(screen.getByText('素材库'));
    fireEvent.click(screen.getByRole('button', { name: '新建文件夹' }));
    fireEvent.change(screen.getByLabelText('文件夹名称'), { target: { value: '子素材' } });
    fireEvent.click(screen.getByRole('button', { name: '确认' }));

    expect(screen.getByText('子素材')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: '返回全部资源' }));
    expect(screen.queryByText('子素材')).not.toBeInTheDocument();
    fireEvent.click(screen.getByText('素材库'));
    expect(screen.getByText('子素材')).toBeInTheDocument();
  });

  it('文件资源页支持模拟上传等待并完成', () => {
    vi.useFakeTimers();
    render(<Console activeFile={{ fileId: 'page-1', fileType: 'page', fileName: 'Page 1' }} />);

    fireEvent.click(screen.getByText('文件资源'));
    fireEvent.change(screen.getByLabelText('上传文件输入'), {
      target: {
        files: [new File(['hello'], '资料.unknown', { type: 'text/plain' })],
      },
    });

    expect(screen.getByText('资料.unknown')).toBeInTheDocument();
    expect(screen.getByText('上传中 0%')).toBeInTheDocument();

    act(() => {
      vi.advanceTimersByTime(1200);
    });

    expect(screen.getByText('上传完成：资料.unknown')).toBeInTheDocument();
    expect(screen.queryByText(/上传中/)).not.toBeInTheDocument();
  });

  it('文件资源页在回收站禁用上传和新建文件夹', () => {
    render(<Console activeFile={{ fileId: 'page-1', fileType: 'page', fileName: 'Page 1' }} />);

    fireEvent.click(screen.getByText('文件资源'));
    fireEvent.click(screen.getByRole('button', { name: '回收站' }));

    expect(screen.getByRole('button', { name: '上传文件' })).toBeDisabled();
    expect(screen.getByRole('button', { name: '新建文件夹' })).toBeDisabled();
  });

  it('文件资源页支持更多操作菜单', () => {
    render(<Console activeFile={{ fileId: 'page-1', fileType: 'page', fileName: 'Page 1' }} />);

    fireEvent.click(screen.getByText('文件资源'));
    fireEvent.click(screen.getByLabelText('原始数据 更多操作'));

    expect(screen.getByRole('menuitem', { name: '预览' })).toBeDisabled();
    expect(screen.getByRole('menuitem', { name: '下载' })).toBeInTheDocument();

    fireEvent.click(screen.getByRole('menuitem', { name: '下载' }));
    expect(screen.getByText('已开始下载：原始数据')).toBeInTheDocument();
  });

  it('文件资源页支持重命名资源', () => {
    render(<Console activeFile={{ fileId: 'page-1', fileType: 'page', fileName: 'Page 1' }} />);

    fireEvent.click(screen.getByText('文件资源'));
    fireEvent.click(screen.getByLabelText('原始数据 更多操作'));
    fireEvent.click(screen.getByRole('menuitem', { name: '重命名' }));
    fireEvent.change(screen.getByLabelText('资源名称'), { target: { value: '原始数据归档' } });
    fireEvent.click(screen.getByRole('button', { name: '确认' }));

    expect(screen.getByText('原始数据归档')).toBeInTheDocument();
    expect(screen.queryByText('原始数据')).not.toBeInTheDocument();
  });

  it('文件资源页支持移动资源到其他目录', () => {
    render(<Console activeFile={{ fileId: 'page-1', fileType: 'page', fileName: 'Page 1' }} />);

    fireEvent.click(screen.getByText('文件资源'));
    fireEvent.click(screen.getByLabelText('原始数据 更多操作'));
    fireEvent.click(screen.getByRole('menuitem', { name: '移动到' }));
    fireEvent.change(screen.getByLabelText('目标目录'), { target: { value: '/项目文件' } });
    fireEvent.click(screen.getByRole('button', { name: '确认' }));
    fireEvent.click(screen.getByRole('button', { name: '项目文件' }));

    expect(screen.getByText('原始数据')).toBeInTheDocument();
    expect(screen.getByText('已切换到项目文件')).toBeInTheDocument();
  });

  it('文件资源页删除资源后会进入回收站', () => {
    render(<Console activeFile={{ fileId: 'page-1', fileType: 'page', fileName: 'Page 1' }} />);

    fireEvent.click(screen.getByText('文件资源'));
    fireEvent.click(screen.getByLabelText('原始数据 更多操作'));
    fireEvent.click(screen.getByRole('menuitem', { name: '删除' }));

    expect(screen.getByRole('dialog', { name: '删除资源' })).toBeInTheDocument();
    expect(screen.getByText(/删除后可在回收站查看/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: '删除' }));

    expect(screen.queryByText('原始数据')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: '回收站' }));
    expect(screen.getByText('原始数据')).toBeInTheDocument();
  });
});
