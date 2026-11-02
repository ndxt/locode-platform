import { formatValidationIssue } from '../diagnostics/validation-message';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import type {
  BottomPanelTabRenderContext,
  PluginFileSystemService,
} from '@shenbi/editor-plugin-api';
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

  it('passes only existing current-file diagnostics to contributed problems content and badge', () => {
    const diagnostic = {
      level: 'error' as const,
      code: 'INVALID_FILE',
      messageKey: 'validation.reportText',
      params: { text: '保留的文件问题' },
      target: { path: '' },
    };
    useDiagnosticStore.getState().replaceFileDiagnostics('db-1', { generic: [diagnostic] });
    useDiagnosticStore.getState().replaceFileDiagnostics('other-db', {
      generic: [
        {
          ...diagnostic,
          id: 'other-error',
          file: { id: 'other-db', type: 'tableDesign' },
        },
      ],
    });
    const renderProblems = vi.fn((context: BottomPanelTabRenderContext) => (
      <div>{context.diagnostics?.[0] ? formatValidationIssue(context.diagnostics[0]) : null}</div>
    ));
    const badgeCount = vi.fn(
      (context: BottomPanelTabRenderContext) => context.diagnostics?.length ?? 0,
    );
    render(
      <Console
        activeFile={{ fileId: 'db-1', docType: 'tableDesign' }}
        panelContext={{ file: { id: 'db-1', type: 'tableDesign' } }}
        selectedTab="problems"
        tabs={[{ id: 'problems', label: '问题', render: renderProblems, badgeCount }]}
      />,
    );
    expect(screen.getByRole('tab', { name: '问题 1' })).toBeInTheDocument();
    expect(screen.getByText('保留的文件问题')).toBeInTheDocument();
    expect(renderProblems.mock.calls.at(-1)?.[0].diagnostics).toEqual([diagnostic]);
    expect(badgeCount.mock.calls.at(-1)?.[0].diagnostics).toEqual([diagnostic]);
  });

  it('没有活动文件和插件标签时只展示文件资源', () => {
    render(<Console />);

    expect(screen.getAllByRole('tab').map((tab) => tab.textContent)).toEqual(['文件资源']);
    expect(screen.getByRole('tab', { name: '文件资源' })).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByRole('navigation', { name: '当前目录路径' })).toBeInTheDocument();
  });

  it('问题面板的文件尚未加载时展示中文提示', () => {
    render(
      <Console
        selectedTab="problems"
        panelContext={{ file: { id: 'pending-page', type: 'page' } }}
      />,
    );

    expect(screen.getByText('尚未选择活动文件。')).toBeInTheDocument();
  });

  it('Debug 页在 page 文件下渲染页面调试视图', () => {
    render(<Console activeFile={{ fileId: 'page-1', docType: 'page', fileName: 'Page 1' }} />);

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
        activeFile={{ fileId: 'page-1', docType: 'page', fileName: 'Page 1' }}
        resourceCommandExecutor={execute}
      />,
    );
    expect(await screen.findByText('目录中的文件.txt')).toBeInTheDocument();
    expect(screen.getByRole('navigation', { name: '当前目录路径' })).toBeInTheDocument();
    expect(execute).toHaveBeenCalledWith('locode.projectFiles.listFolder', { folderId: 'root' });
  });

  it('Debug 页在 api 文件下沿用网关执行视图', () => {
    render(<Console activeFile={{ fileId: 'api-1', docType: 'api', fileName: 'API 1' }} />);

    fireEvent.click(screen.getByText('调试'));
    expect(screen.getByRole('toolbar', { name: '调试控制栏' })).toBeInTheDocument();
    expect(screen.getByRole('region', { name: '运行结果' })).toBeInTheDocument();
  });

  it('网关执行开始时会自动切换到 Debug 页', () => {
    render(<Console activeFile={{ fileId: 'page-1', docType: 'page', fileName: 'Page 1' }} />);

    act(() => {
      useExecutionStore.setState({ isRunning: true });
    });

    expect(screen.getByText(/No action trace yet.|暂无动作轨迹/)).toBeInTheDocument();
  });

  it('日志与状态页由插件展示后台日志，宿主不生成模拟记录', () => {
    const context = { file: { id: 'api-1', type: 'api', name: 'API 1' } };
    const renderLogs = vi.fn(() => <div>后台接口日志</div>);
    render(
      <Console
        selectedTab="output"
        activeFile={{ fileId: 'api-1', docType: 'api', fileName: 'API 1' }}
        panelContext={context}
        tabs={[{ id: 'output', label: '日志与状态', docTypes: ['api'], render: renderLogs }]}
      />,
    );
    expect(screen.getByText('后台接口日志')).toBeInTheDocument();
    expect(renderLogs).toHaveBeenCalledWith({ ...context, diagnostics: [] });
    expect(screen.queryByText('获取用户信息')).not.toBeInTheDocument();
    expect(screen.queryByText('超时')).not.toBeInTheDocument();
  });

  it('缺少日志插件时提示连接后台且不展示模拟日志', () => {
    render(<Console selectedTab="output" activeFile={{ fileId: 'api-1', docType: 'api' }} />);
    expect(screen.getByText('请启用运行与监控插件并连接后台后查看接口日志。')).toBeInTheDocument();
    expect(screen.queryByText('获取用户信息')).not.toBeInTheDocument();
  });

  it('接口日志插件挂载时仍保留定时任务状态，并使用后台接口 ID', async () => {
    const listRuns = vi.fn(async () => []);
    render(
      <Console
        selectedTab="output"
        activeFile={{ fileId: 'local-api-file', docType: 'api', taskType: 'T' }}
        panelContext={{
          environment: {
            pluginContext: {
              filesystem: {
                queryFileOptions: () => [
                  { rawValue: 'local-api-file', remoteId: 'backend-api', label: 'Timer' },
                ],
              } as PluginFileSystemService,
            },
          },
        }}
        jobController={{ listRuns, cancel: vi.fn(), trigger: vi.fn() }}
        tabs={[{ id: 'output', label: '日志与状态', render: () => <div>后台接口日志</div> }]}
      />,
    );
    await waitFor(() => expect(listRuns).toHaveBeenCalledWith('backend-api'));
    expect(screen.getByText('后台接口日志')).toBeInTheDocument();
    expect(screen.getByText('任务状态')).toBeInTheDocument();
    expect(listRuns).not.toHaveBeenCalledWith('local-api-file');
  });
  it.each(['page', 'mobile', 'api', 'flow'])(
    'shows every %s issue and routes its exact target',
    async (type) => {
      const issues = ['error', 'warning', 'info'].map((level, index) => ({
        level: level as 'error' | 'warning' | 'info',
        code: `rule.${index}`,
        messageKey: 'validation.reportText',
        params: { text: `problem ${index}` },
        target: { path: `/nodes/${index}`, nodeId: `node-${index}` },
      }));
      useDiagnosticStore.getState().replaceFileDiagnostics('current', { document: issues });
      useDiagnosticStore.getState().replaceFileDiagnostics('elsewhere', {
        document: [{ ...issues[0]!, params: { text: 'unrelated' } }],
      });
      const locate = vi.fn();
      render(
        <Console
          activeFile={{ fileId: 'current', docType: type }}
          selectedTab="problems"
          onLocateDiagnostic={locate}
        />,
      );
      expect(screen.getAllByRole('row')).toHaveLength(4);
      expect(screen.queryByText('unrelated')).not.toBeInTheDocument();
      fireEvent.click(screen.getAllByRole('button', { name: '定位' })[1]!);
      expect(locate).toHaveBeenCalledWith(issues[1]);
    },
  );
});
