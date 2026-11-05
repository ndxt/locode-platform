import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { BottomPanelTabRenderContext } from '@shenbi/editor-plugin-api';
import { changeLanguage } from '@shenbi/i18n';
import type { PageSchema } from '@shenbi/schema';
import type { FlowDocumentSchema } from '@shenbi/editor-plugin-workflow';
import type { GatewayDocumentSchema } from '@shenbi/editor-plugin-gateway';
import { FileVersionPanel } from '../../../packages/editor-plugins/app-settings/src/FileVersionPanel';
import { FileVersionPreview } from '../../../packages/editor-plugins/app-settings/src/FileVersionPreview';
import { createProjectVersionPlugin } from '../../../packages/editor-plugins/app-settings/src/version-plugin';
import {
  FILE_VERSION_COMMANDS as IDS,
  downloadFileVersion,
  fileVersionJson,
} from '../../../packages/editor-plugins/app-settings/src/file-version-commands';
import { PROJECT_VERSION_COMMANDS } from '../../../packages/editor-plugins/app-settings/src/version-commands';

vi.mock(
  '../../../packages/editor-plugins/app-settings/src/file-version-commands',
  async (original) => ({
    ...(await original<object>()),
    downloadFileVersion: vi.fn(),
  }),
);

const latest = 'a'.repeat(40);
const old = 'b'.repeat(40);
const nativeHistory = '{\n\t"pageId":"source-id",\n\t"pageContent":"historical"\n}';
const nativeCurrent = '{\n\t"pageId":"source-id",\n\t"pageContent":"unsaved latest"\n}';
const page = {
  id: 'file',
  body: { id: 'root', component: 'Typography.Text', children: '历史页面标题' },
};
const sourceDirectory = dirname(fileURLToPath(import.meta.url));
const workflowStyles = readFileSync(
  resolve(sourceDirectory, '../../../packages/editor-plugins/workflow/src/styles/flow.css'),
  'utf8',
);
const gatewayStyles = readFileSync(
  resolve(sourceDirectory, '../../../packages/editor-plugins/gateway/src/styles/gateway.css'),
  'utf8',
);
const versionStyles = readFileSync(
  resolve(sourceDirectory, '../../../packages/editor-plugins/app-settings/src/version-style.css'),
  'utf8',
);

function provideCanvasGeometry() {
  vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockImplementation(function (
    this: HTMLElement,
  ) {
    if (this.classList.contains('react-flow__handle')) return 16;
    if (this.classList.contains('react-flow__node')) {
      const card = this.querySelector<HTMLElement>('.flow-node');
      if (card) return Number.parseFloat(card.style.getPropertyValue('--flow-node-width'));
      const group = this.querySelector<HTMLElement>('.flow-group-node');
      if (group) return Number.parseFloat(group.style.width);
      return 200;
    }
    return 800;
  });
  vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockImplementation(function (
    this: HTMLElement,
  ) {
    if (this.classList.contains('react-flow__handle')) return 16;
    if (this.classList.contains('react-flow__node')) {
      const card = this.querySelector<HTMLElement>('.flow-node');
      if (card) return Number.parseFloat(card.style.getPropertyValue('--flow-node-height'));
      const group = this.querySelector<HTMLElement>('.flow-group-node');
      if (group) return Number.parseFloat(group.style.height);
      return 60;
    }
    return 400;
  });
  vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(800);
  vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(400);
  vi.stubGlobal(
    'DOMMatrixReadOnly',
    class {
      m22 = 1;
    },
  );
  vi.stubGlobal(
    'ResizeObserver',
    class {
      private frames = new Set<number>();
      constructor(private callback: ResizeObserverCallback) {}
      observe(target: Element) {
        const frame = window.requestAnimationFrame(() => {
          this.frames.delete(frame);
          this.callback(
            [{ target, contentRect: { width: 800, height: 400 } } as ResizeObserverEntry],
            this as unknown as ResizeObserver,
          );
        });
        this.frames.add(frame);
      }
      unobserve() {}
      disconnect() {
        for (const frame of this.frames) window.cancelAnimationFrame(frame);
        this.frames.clear();
      }
    },
  );
}

function host(
  options: {
    empty?: boolean;
    previewError?: boolean;
    flow?: { original: string; definition: string; current: string };
    markdown?: { historical: string; current: string; docType?: 'requirement' | 'plan' };
  } = {},
) {
  const execute = vi.fn(async (id: string, payload?: unknown): Promise<unknown> => {
    if (id === IDS.history)
      return {
        kind: options.markdown ? 'document' : options.flow ? 'flow' : 'page',
        sourceId: 'source-id',
        branch: 'development',
        commits: options.empty
          ? []
          : [
              { commitId: latest, message: '最新对象版本', path: 'draft/pages/source-id.json' },
              { commitId: old, message: '之前版本', path: 'draft/pages/source-id.json' },
            ],
      };
    if (id === PROJECT_VERSION_COMMANDS.file)
      return {
        text: options.markdown
          ? JSON.stringify({
              docId: 'source-id',
              docType: options.markdown.docType ?? 'requirement',
              docContent: options.markdown.historical,
            })
          : (options.flow?.original ?? nativeHistory),
      };
    if (id === IDS.preview) {
      if (options.previewError) throw new Error('对象类型不匹配');
      if (options.markdown) {
        const input = payload as { content: string; format: string };
        const content =
          input.format === 'native' ? JSON.parse(input.content).docContent : input.content;
        return { document: content, content };
      }
      return {
        document: options.flow ? { nodes: [], edges: [] } : page,
        content: options.flow?.definition ?? (payload as { content: string }).content,
      };
    }
    if (id === IDS.current)
      return {
        fileId: 'file',
        docType: options.markdown
          ? (options.markdown.docType ?? 'requirement')
          : options.flow
            ? 'flow'
            : 'page',
        fileName: options.markdown
          ? '需求.md'
          : options.flow
            ? '独立审批.flow.json'
            : '申请.page.json',
        kind: options.markdown ? 'document' : options.flow ? 'flow' : 'page',
        sourceId: 'source-id',
        content: options.markdown?.current ?? options.flow?.current ?? nativeCurrent,
        document: options.markdown?.current ?? page,
      };
    if (id === IDS.replace) return { applied: true, fileId: 'file' };
    if (id === IDS.commit)
      return {
        fileId: 'file',
        state: 'SUCCEEDED',
        commitId: latest,
        syncStatus: 'REMOTE_VERIFIED',
      };
    throw new Error(`${id}: ${JSON.stringify(payload)}`);
  });
  const context: BottomPanelTabRenderContext = {
    file: {
      id: 'file',
      type: options.markdown
        ? (options.markdown.docType ?? 'requirement')
        : options.flow
          ? 'flow'
          : 'page',
      name: options.markdown ? '需求.md' : options.flow ? '独立审批.flow.json' : '申请.page.json',
      isDirty: true,
    },
    environment: {
      pluginContext: {
        commands: { execute },
        backend: { applicationId: 'fixture', request: vi.fn() },
      },
    },
  };
  return { execute, context };
}

beforeEach(() => {
  vi.stubGlobal(
    'DOMMatrixReadOnly',
    class {
      m22 = 1;
    },
  );
  const computedStyle = window.getComputedStyle;
  vi.spyOn(window, 'getComputedStyle').mockImplementation((element) => computedStyle(element));
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  );
  vi.stubGlobal(
    'matchMedia',
    vi.fn(() => ({
      matches: false,
      addListener() {},
      removeListener() {},
      addEventListener() {},
      removeEventListener() {},
    })),
  );
});
afterEach(async () => {
  cleanup();
  await act(
    async () => new Promise<void>((resolve) => window.requestAnimationFrame(() => resolve())),
  );
  vi.clearAllMocks();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  await changeLanguage('zh-CN');
});

describe('single object version panel', () => {
  it.each([null, false, 37, '{"literal":"JSON-looking string"}'])(
    'shows archived JSON scalar %j without treating strings as encoded JSON objects',
    (value) => {
      render(<FileVersionPreview document={value} docType="ontoCandidate" />);
      expect(screen.getByLabelText('设计文档只读预览')).toHaveTextContent(JSON.stringify(value));
    },
  );

  it('opens with the native default, discards canceled edits, and submits the reviewed note once', async () => {
    const { context, execute } = host({ empty: true });
    render(<FileVersionPanel context={context} />);
    const commit = await screen.findByRole('button', { name: '创建版本' });
    await waitFor(() => expect(commit).toBeEnabled());
    fireEvent.click(commit);
    const note = await screen.findByRole('textbox', { name: '提交备注' });
    expect(note).toHaveValue('Commit page: source-id');
    fireEvent.change(note, { target: { value: '未提交说明' } });
    fireEvent.click(screen.getByRole('button', { name: /取\s*消/ }));
    expect(execute.mock.calls.filter(([command]) => command === IDS.commit)).toHaveLength(0);
    fireEvent.click(commit);
    const reopened = await screen.findByRole('textbox', { name: '提交备注' });
    expect(reopened).toHaveValue('Commit page: source-id');
    expect(reopened).toHaveAttribute('maxlength', '2000');
    fireEvent.change(reopened, { target: { value: '确认审批状态更新' } });
    fireEvent.click(screen.getByRole('button', { name: '确认提交' }));
    expect(await screen.findByText('已创建当前文档版本 aaaaaaaa 并推送到远程')).toBeInTheDocument();
    expect(execute.mock.calls.filter(([command]) => command === IDS.commit)).toEqual([
      [IDS.commit, { fileId: 'file', note: '确认审批状态更新' }],
    ]);
    expect(execute.mock.calls.filter(([command]) => command === IDS.history)).toHaveLength(2);
    expect(execute.mock.calls.some(([command]) => command === IDS.current)).toBe(false);
  });

  it('keeps an incomplete operation available for checking and retrying the original commit', async () => {
    const { context, execute } = host({ empty: true });
    const original = execute.getMockImplementation()!;
    execute.mockImplementation(async (id, payload) => {
      if (id === IDS.commit)
        return { state: 'FAILED', commitId: latest, error: { detail: '远程推送失败' } };
      return original(id, payload);
    });
    render(<FileVersionPanel context={context} />);
    const commit = await screen.findByRole('button', { name: '创建版本' });
    await waitFor(() => expect(commit).toBeEnabled());
    fireEvent.click(commit);
    fireEvent.click(await screen.findByRole('button', { name: '确认提交' }));
    expect(await screen.findByText('远程推送失败')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '核对并重试创建版本' })).toBeEnabled();
    expect(screen.getByText(/原创建版本操作尚未完成/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: '核对并重试创建版本' }));
    await waitFor(() =>
      expect(execute.mock.calls.filter(([command]) => command === IDS.commit)).toEqual([
        [IDS.commit, { fileId: 'file', note: 'Commit page: source-id' }],
        [IDS.commit, { fileId: 'file' }],
      ]),
    );
  });

  it('dismisses an open commit review when the active file changes', async () => {
    const { context, execute } = host({ empty: true });
    const view = render(<FileVersionPanel context={context} />);
    const create = screen.getByRole('button', { name: '创建版本' });
    await waitFor(() => expect(create).toBeEnabled());
    fireEvent.click(create);
    fireEvent.change(await screen.findByRole('textbox', { name: '提交备注' }), {
      target: { value: '只用于旧文件' },
    });
    view.rerender(
      <FileVersionPanel context={{ ...context, file: { ...context.file!, id: 'other-file' } }} />,
    );
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(execute.mock.calls.some(([id]) => id === IDS.commit)).toBe(false);
  });

  it('allows ending only a failed commit that the host can verify has no local version', async () => {
    const { context, execute } = host({ empty: true });
    const original = execute.getMockImplementation()!;
    let tracking = true;
    execute.mockImplementation(async (id, payload) => {
      if (id === IDS.history)
        return {
          branch: 'development',
          commits: [],
          pendingCommit: tracking,
          canDismissFailedCommit: tracking,
        };
      if (id === IDS.dismissCommit) {
        tracking = false;
        return { dismissed: true };
      }
      return original(id, payload);
    });
    render(<FileVersionPanel context={context} />);
    const dismiss = await screen.findByRole('button', { name: '结束失败跟踪' });
    await waitFor(() => expect(dismiss).toBeEnabled());
    fireEvent.click(dismiss);
    expect(
      await screen.findByText('已结束未提交的失败操作跟踪，可以重新创建当前文档版本。'),
    ).toBeInTheDocument();
    expect(execute).toHaveBeenCalledWith(IDS.dismissCommit, { fileId: 'file', confirmed: true });
    expect(screen.queryByRole('button', { name: '结束失败跟踪' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: '创建版本' })).toBeEnabled();
  });

  it('refreshes fixed labels and an open replacement review without loading or applying again', async () => {
    await changeLanguage('zh-CN');
    const plugin = createProjectVersionPlugin();
    const bottomTab = plugin.contributes!.bottomPanelTabs![0]!;
    const workbenchView = plugin.contributes!.workbenchViews![0]!;
    const renderView = workbenchView.render;
    const { context, execute } = host({
      markdown: { historical: '# 来源中文正文', current: '# 当前未保存正文' },
    });
    render(<FileVersionPanel context={context} />);
    const restore = await screen.findByRole('button', { name: '恢复选择版本' });
    await waitFor(() => expect(restore).toBeEnabled());
    fireEvent.click(restore);
    await screen.findByRole('button', { name: '确认替换工作副本' });
    const callsBeforeLocale = execute.mock.calls.length;

    await act(async () => changeLanguage('en-US'));

    expect(bottomTab.label).toBe('Version management');
    expect(workbenchView.label).toBe('Save to Git');
    expect(workbenchView.render).toBe(renderView);
    expect(screen.getByRole('button', { name: 'Replace working copy' })).toBeEnabled();
    expect(screen.getByText('Replace the current object: 需求.md')).toBeInTheDocument();
    expect(
      screen.getByText(
        `Git commit ${latest} will replace the latest content, including unsaved changes.`,
      ),
    ).toBeInTheDocument();
    expect(execute).toHaveBeenCalledTimes(callsBeforeLocale);
    expect(execute.mock.calls.some(([command]) => command === IDS.replace)).toBe(false);
    expect(context.file).toMatchObject({ name: '需求.md', isDirty: true });
    fireEvent.click(screen.getByRole('tab', { name: 'Content to adopt' }));
    expect(screen.getByText('# 来源中文正文')).toBeInTheDocument();
  });

  it('contributes the permanent version tab for every file type', () => {
    const contribution = createProjectVersionPlugin().contributes?.bottomPanelTabs?.[0];
    expect(contribution).toMatchObject({
      id: 'file-version',
      label: '版本管理',
      order: 100,
    });
    expect(contribution?.docTypes).toBeUndefined();
  });

  it('keeps the version tab safe without an active file or for an unsupported file type', () => {
    const { execute, context } = host();
    const emptyContext = { ...context };
    delete emptyContext.file;
    const view = render(<FileVersionPanel context={emptyContext} />);
    expect(screen.getByText('请打开需要管理版本的设计文件')).toBeInTheDocument();
    expect(execute).not.toHaveBeenCalled();
    view.rerender(
      <FileVersionPanel context={{ ...context, file: { ...context.file!, type: 'react-page' } }} />,
    );
    expect(screen.getByText('当前文件类型暂不支持单文件版本操作')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '导出当前内容' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '从 JSON 导入' })).not.toBeInTheDocument();
    expect(execute).not.toHaveBeenCalled();
  });

  it('does not preview a history response after the active file becomes unsupported', async () => {
    const { execute, context } = host();
    const view = render(<FileVersionPanel context={context} />);
    await act(async () => {
      view.rerender(
        <FileVersionPanel
          context={{ ...context, file: { ...context.file!, type: 'react-page' } }}
        />,
      );
    });
    expect(screen.getByText('当前文件类型暂不支持单文件版本操作')).toBeInTheDocument();
    expect(execute.mock.calls.map(([command]) => command)).toEqual([IDS.history]);
  });

  it('automatically reads the newest object commit and downloads exact historic text or fresh unsaved current text', async () => {
    const { execute, context } = host();
    render(<FileVersionPanel context={context} />);
    await screen.findByText('历史页面标题');
    expect(execute).toHaveBeenCalledWith(IDS.history, { fileId: 'file', limit: 100 });
    expect(execute).toHaveBeenCalledWith(PROJECT_VERSION_COMMANDS.file, {
      commitId: latest,
      path: 'draft/pages/source-id.json',
    });
    fireEvent.click(screen.getByRole('button', { name: '下载选择版本' }));
    expect(downloadFileVersion).toHaveBeenCalledWith(nativeHistory, '申请.page-aaaaaaaa', 'page');
    fireEvent.click(screen.getByRole('button', { name: '导出当前内容' }));
    await waitFor(() =>
      expect(downloadFileVersion).toHaveBeenCalledWith(nativeCurrent, '申请.page.json', 'page'),
    );
    expect(execute.mock.calls.filter(([id]) => id === IDS.current)).toHaveLength(1);
    expect(execute.mock.calls.filter(([id]) => id === IDS.replace)).toHaveLength(0);
  });

  it('requires an explicit confirmation and sends the original current content guard while only replacing a work copy', async () => {
    const { execute, context } = host();
    render(<FileVersionPanel context={context} />);
    await screen.findByText('历史页面标题');
    fireEvent.click(screen.getByRole('button', { name: '恢复选择版本' }));
    await screen.findByRole('button', { name: '确认替换工作副本' });
    expect(execute.mock.calls.filter(([id]) => id === IDS.replace)).toHaveLength(0);
    expect(screen.getByText(/包括未保存的改动/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: '确认替换工作副本' }));
    await waitFor(() =>
      expect(execute).toHaveBeenCalledWith(IDS.replace, {
        fileId: 'file',
        content: nativeHistory,
        expectedContent: nativeCurrent,
        format: 'native',
        confirmed: true,
      }),
    );
    await screen.findByText('已替换当前对象的工作副本，请核对并保存。');
    expect(
      execute.mock.calls.filter(([id]) => id === PROJECT_VERSION_COMMANDS.restore),
    ).toHaveLength(0);
  });

  it('fills the resized console through the complete preview and JSON height chain while sizing confirmation separately', async () => {
    const { context, execute } = host();
    const panel = (height: number) => (
      <>
        <style>{versionStyles}</style>
        <div data-testid="console-content" style={{ height }}>
          <FileVersionPanel context={context} />
        </div>
      </>
    );
    const view = render(panel(920));
    await screen.findByText('历史页面标题');
    const expectFill = () => {
      expect(view.container.querySelector('.file-version-panel')).toHaveStyle({
        display: 'flex',
        flexDirection: 'column',
        boxSizing: 'border-box',
        height: '100%',
        minHeight: '0',
        overflow: 'auto',
      });
      expect(view.container.querySelector('.file-version-panel__loading')).toHaveStyle({
        display: 'flex',
        flexGrow: '1',
        minHeight: '280px',
      });
      for (const selector of [
        '.file-version-panel__loading-content',
        '.file-version-tabs',
        '.file-version-tabs > .ant-tabs-content-holder',
      ])
        expect(view.container.querySelector(selector)).toHaveStyle({
          flexGrow: '1',
          minHeight: '0',
        });
      for (const selector of [
        '.file-version-tabs > .ant-tabs-content-holder > .ant-tabs-content',
        '.file-version-tabs .ant-tabs-tabpane-active',
        '.file-version-preview',
        '.file-version-page',
      ])
        expect(view.container.querySelector(selector)).toHaveStyle({
          height: '100%',
          minHeight: '0',
        });
    };
    expectFill();
    view.rerender(panel(260));
    expect(screen.getByTestId('console-content')).toHaveStyle({ height: '260px' });
    expectFill();
    view.rerender(panel(1320));
    expect(screen.getByTestId('console-content')).toHaveStyle({ height: '1320px' });
    expectFill();
    fireEvent.click(screen.getByRole('tab', { name: '原始 JSON' }));
    await waitFor(() =>
      expect(view.container.querySelector('.version-file-text')).toHaveTextContent('historical'),
    );
    expect(view.container.querySelector('.version-file-text')).toHaveStyle({
      height: '100%',
      maxHeight: 'none',
      boxSizing: 'border-box',
    });
    fireEvent.click(screen.getByRole('button', { name: '恢复选择版本' }));
    await screen.findByRole('button', { name: '确认替换工作副本' });
    expect(document.querySelector('.file-version-replacement')).toHaveStyle({
      display: 'flex',
      flexDirection: 'column',
      height: 'clamp(320px, 65vh, 680px)',
    });
    expect(document.querySelector('.file-version-replacement .file-version-tabs')).toHaveStyle({
      flexGrow: '1',
      minHeight: '0',
    });
    expect(execute.mock.calls.filter(([id]) => id === IDS.replace)).toHaveLength(0);
  });

  it('can download a history body when visual conversion is unavailable and rejects a mismatched import without replacing anything', async () => {
    const { execute, context } = host({ previewError: true });
    const view = render(<FileVersionPanel context={context} />);
    await screen.findByText('对象类型不匹配');
    await waitFor(() => expect(screen.getByRole('button', { name: '下载选择版本' })).toBeEnabled());
    fireEvent.click(screen.getByRole('button', { name: '下载选择版本' }));
    expect(downloadFileVersion).toHaveBeenCalledWith(nativeHistory, '申请.page-aaaaaaaa', 'page');
    const file = new File([nativeHistory], 'external.json', { type: 'application/json' });
    Object.defineProperty(file, 'text', { value: async () => nativeHistory });
    fireEvent.change(view.container.querySelector('input[type=file]')!, {
      target: { files: [file] },
    });
    await waitFor(() =>
      expect(execute.mock.calls.filter(([id]) => id === IDS.current)).toHaveLength(1),
    );
    expect(execute.mock.calls.filter(([id]) => id === IDS.replace)).toHaveLength(0);
    expect(screen.queryByRole('button', { name: '确认替换工作副本' })).not.toBeInTheDocument();
  });

  it('supports importing a single JSON without Git history and requires confirmation', async () => {
    const { execute, context } = host({ empty: true });
    const view = render(<FileVersionPanel context={context} />);
    await screen.findByText('当前对象尚无 Git 历史；仍可导出当前内容或导入文件');
    const file = new File([nativeHistory], 'external.json', { type: 'application/json' });
    Object.defineProperty(file, 'text', { value: async () => nativeHistory });
    fireEvent.change(view.container.querySelector('input[type=file]')!, {
      target: { files: [file] },
    });
    await screen.findByRole('button', { name: '确认替换工作副本' });
    fireEvent.click(screen.getByRole('button', { name: /取\s*消/ }));
    expect(execute.mock.calls.filter(([id]) => id === IDS.replace)).toHaveLength(0);
  });

  it('rejects non-object JSON rather than importing a collection or invalid text', () => {
    expect(() => fileVersionJson('[]')).toThrow('单个对象');
    expect(() => fileVersionJson('null')).toThrow('单个对象');
    expect(() => fileVersionJson('not JSON')).toThrow();
  });

  it.each(['requirement', 'plan'] as const)(
    'downloads %s Markdown history and current unsaved text as .md',
    async (docType) => {
      const historical = '# requirement\r\n\n{"body":"text, not a page"}';
      const current = '# unsaved\n';
      const { context } = host({ markdown: { historical, current, docType } });
      render(<FileVersionPanel context={context} />);
      await waitFor(() =>
        expect(screen.getByRole('button', { name: '下载选择版本' })).toBeEnabled(),
      );
      fireEvent.click(screen.getByRole('button', { name: '下载选择版本' }));
      expect(downloadFileVersion).toHaveBeenCalledWith(historical, '需求-aaaaaaaa', docType);
      fireEvent.click(screen.getByRole('button', { name: '导出当前内容' }));
      await waitFor(() =>
        expect(downloadFileVersion).toHaveBeenCalledWith(current, '需求.md', docType),
      );
      expect(screen.getByRole('button', { name: '导入 Markdown' })).toBeInTheDocument();
    },
  );

  it('allows importing empty Markdown with no Git history and only replaces after confirmation', async () => {
    const { context, execute } = host({
      empty: true,
      markdown: { historical: '', current: '# unsaved' },
    });
    const view = render(<FileVersionPanel context={context} />);
    await screen.findByText('当前对象尚无 Git 历史；仍可导出当前内容或导入文件');
    const file = new File([''], 'empty.md', { type: 'text/markdown' });
    Object.defineProperty(file, 'text', { value: async () => '' });
    fireEvent.change(view.container.querySelector('input[type=file]')!, {
      target: { files: [file] },
    });
    await screen.findByRole('button', { name: '确认替换工作副本' });
    expect(execute).toHaveBeenCalledWith(IDS.preview, {
      fileId: 'file',
      content: '',
      format: 'markdown',
      forReplacement: true,
    });
    expect(execute.mock.calls.filter(([id]) => id === IDS.replace)).toHaveLength(0);
    fireEvent.click(screen.getByRole('button', { name: '确认替换工作副本' }));
    await waitFor(() =>
      expect(execute).toHaveBeenCalledWith(IDS.replace, {
        fileId: 'file',
        expectedContent: '# unsaved',
        content: '',
        format: 'markdown',
        confirmed: true,
      }),
    );
  });

  it.each(['tableDesign', 'ontology', 'ontoCandidate'])(
    'previews %s design content without mounting an editable canvas',
    (docType) => {
      render(
        <FileVersionPreview
          docType={docType}
          document={{ objects: [{ id: 'original' }], extra: true }}
        />,
      );
      expect(screen.getByLabelText('设计文档只读预览')).toHaveTextContent('original');
      expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
    },
  );

  it('renders real registered Container and Ant Design controls without running page business behavior', async () => {
    const fetcher = vi.fn(() => Promise.reject(new Error('history preview must not request data')));
    vi.stubGlobal('fetch', fetcher);
    vi.stubGlobal('__fileVersionPreviewBusiness', 0);
    const script = {
      type: 'script' as const,
      code: 'globalThis.__fileVersionPreviewBusiness += 1;',
    };
    const document: PageSchema = {
      id: 'history-native-page',
      state: { caption: { default: '历史申请表定义' } },
      lifecycle: { onLoad: [script], onMount: [script], onUnmount: [script] },
      watchers: [{ watch: 'state.caption', immediate: true, handler: [script] }],
      dataSources: { history: { api: { url: '/must-not-load-history-data' }, auto: true } },
      body: {
        id: 'native-container',
        component: 'Container',
        props: { direction: 'column', gap: 12 },
        children: [
          { id: 'title', component: 'Typography.Title', children: '{{state.caption}}' },
          {
            id: 'form',
            component: 'Form',
            children: [
              {
                id: 'reason',
                component: 'Form.Item',
                props: { label: '请假理由' },
                children: {
                  id: 'reason-input',
                  component: 'Input',
                  props: { placeholder: '历史字段' },
                },
              },
            ],
          },
          {
            id: 'submit',
            component: 'Button',
            children: '历史提交按钮',
            events: {
              onClick: [script, { type: 'callGateway', gatewayFileId: 'must-not-execute-api' }],
            },
          },
          { id: 'nested-module', component: 'Model' },
        ],
      },
    };
    const original = JSON.stringify(document);
    const view = render(<FileVersionPreview document={document} docType="page" />);
    expect(screen.getByText('历史申请表定义')).toBeInTheDocument();
    expect(screen.getByPlaceholderText('历史字段')).toBeInTheDocument();
    expect(screen.getByText('请假理由')).toBeInTheDocument();
    expect(screen.getByText('请选择页面模块')).toBeInTheDocument();
    expect(view.container.querySelector('[data-shenbi-node-id="native-container"]')).toHaveStyle({
      display: 'flex',
      flexDirection: 'column',
      gap: '12px',
    });
    expect(view.container.querySelector('[inert]')).toHaveStyle({ pointerEvents: 'none' });
    expect(screen.queryByText(/未知组件/)).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: '历史提交按钮' }));
    expect(fetcher).not.toHaveBeenCalled();
    expect(Reflect.get(globalThis, '__fileVersionPreviewBusiness')).toBe(0);
    expect(JSON.stringify(document)).toBe(original);
    view.unmount();
    expect(fetcher).not.toHaveBeenCalled();
    expect(Reflect.get(globalThis, '__fileVersionPreviewBusiness')).toBe(0);
  });

  it('downloads host-projected flow definitions and confirms import without saving or adopting foreign contexts', async () => {
    const original = JSON.stringify({
      flowCode: 'source-id',
      flowJsonDesc: { nodeList: [], transList: [], variables: [{ name: 'foreign-context' }] },
      roles: [{ roleCode: 'foreign-context' }],
      publishTime: 'foreign-metadata',
    });
    const definition = '{\n\t"flowCode":"source-id",\n\t"flowJsonDesc":"definition only"\n}';
    const current = '{\n\t"flowCode":"source-id",\n\t"flowJsonDesc":"unsaved definition"\n}';
    const { context, execute } = host({ flow: { original, definition, current } });
    const view = render(<FileVersionPanel context={context} />);
    await waitFor(() => expect(screen.getByRole('button', { name: '下载选择版本' })).toBeEnabled());
    expect(screen.getByText(/需要迁移这些配置时/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: '下载选择版本' }));
    expect(downloadFileVersion).toHaveBeenCalledWith(definition, '独立审批.flow-aaaaaaaa', 'flow');
    fireEvent.click(screen.getByRole('button', { name: '导出当前内容' }));
    await waitFor(() =>
      expect(downloadFileVersion).toHaveBeenCalledWith(current, '独立审批.flow.json', 'flow'),
    );
    const incoming = new File([original], 'foreign.flow.json', { type: 'application/json' });
    Object.defineProperty(incoming, 'text', { value: async () => original });
    fireEvent.change(view.container.querySelector('input[type=file]')!, {
      target: { files: [incoming] },
    });
    await screen.findByRole('button', { name: '确认替换工作副本' });
    expect(execute.mock.calls.filter(([id]) => id === IDS.replace)).toHaveLength(0);
    expect(screen.getAllByText(/需要迁移这些配置时/)).toHaveLength(2);
    fireEvent.click(screen.getByRole('tab', { name: '待采用内容' }));
    await waitFor(() =>
      expect(document.querySelector('.ant-modal pre.version-file-text')?.textContent).toBe(
        definition,
      ),
    );
    expect(screen.queryByText(/foreign-context|foreign-metadata/)).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: '确认替换工作副本' }));
    await waitFor(() =>
      expect(execute).toHaveBeenCalledWith(IDS.replace, {
        fileId: 'file',
        expectedContent: current,
        content: definition,
        format: 'native',
        confirmed: true,
      }),
    );
    const permittedCommands: string[] = [...Object.values(IDS), PROJECT_VERSION_COMMANDS.file];
    expect(execute.mock.calls.every(([id]) => permittedCommands.includes(id))).toBe(true);
    expect(downloadFileVersion).not.toHaveBeenCalledWith(
      original,
      expect.anything(),
      expect.anything(),
    );
  });

  it('keeps history flow download disabled when definition projection is unavailable', async () => {
    const { context } = host({
      previewError: true,
      flow: {
        original: '{"roles":[{"roleCode":"foreign-context"}]}',
        definition: '{}',
        current: '{}',
      },
    });
    render(<FileVersionPanel context={context} />);
    await screen.findByText('对象类型不匹配');
    expect(screen.getByRole('button', { name: '下载选择版本' })).toBeDisabled();
    expect(screen.getByRole('button', { name: '恢复选择版本' })).toBeDisabled();
    expect(downloadFileVersion).not.toHaveBeenCalled();
  });

  it('ignores history and file reads that complete after the active object changes', async () => {
    let completeHistory!: (value: unknown) => void;
    let completeText!: (value: string) => void;
    const original = host({ empty: true });
    original.execute.mockImplementation(async (id) => {
      if (id === IDS.history)
        return new Promise((resolve) => {
          completeHistory = resolve;
        });
      throw new Error(id);
    });
    const view = render(<FileVersionPanel context={original.context} />);
    const file = new File([nativeHistory], 'external.json', { type: 'application/json' });
    Object.defineProperty(file, 'text', {
      value: () =>
        new Promise<string>((resolve) => {
          completeText = resolve;
        }),
    });
    fireEvent.change(view.container.querySelector('input[type=file]')!, {
      target: { files: [file] },
    });
    const next = host({ empty: true });
    next.context.file = { id: 'next-file', type: 'page', name: '另一页面' };
    view.rerender(<FileVersionPanel context={next.context} />);
    completeHistory({ branch: 'old-branch', commits: [{ commitId: old, path: 'old.json' }] });
    completeText(nativeHistory);
    await screen.findByText('当前对象尚无 Git 历史；仍可导出当前内容或导入文件');
    expect(screen.queryByText('开发分支：old-branch')).not.toBeInTheDocument();
    expect(
      original.execute.mock.calls.filter(([id]) => id === IDS.current || id === IDS.preview),
    ).toHaveLength(0);
    expect(
      next.execute.mock.calls.filter(([id]) => id === IDS.current || id === IDS.preview),
    ).toHaveLength(0);
  });

  it('renders API history with the formal Gateway nodes and ports without executing or editing it', async () => {
    provideCanvasGeometry();
    const fetcher = vi.fn(() => Promise.reject(new Error('history must not load API metadata')));
    vi.stubGlobal('fetch', fetcher);
    const document: GatewayDocumentSchema = {
      id: 'history-api',
      type: 'api-gateway',
      name: '历史查询接口',
      viewport: { x: 10, y: 20, zoom: 1 },
      nodes: [
        {
          id: 'start',
          kind: 'start',
          label: '历史接口开始',
          position: { x: 40, y: 100 },
          config: {},
        },
        {
          id: 'query',
          kind: 'query',
          label: '历史接口查询',
          position: { x: 320, y: 100 },
          config: { expression: 'opaque source + 1', tableId: 'must-not-load-metadata' },
        },
        { id: 'end', kind: 'end', label: '历史接口返回', position: { x: 600, y: 100 }, config: {} },
      ],
      edges: [
        {
          id: 'start-query',
          source: 'start',
          sourceHandle: 'request',
          target: 'query',
          targetHandle: 'params',
        },
        {
          id: 'query-end',
          source: 'query',
          sourceHandle: 'result',
          target: 'end',
          targetHandle: 'result',
        },
      ],
    };
    const before = JSON.stringify(document);
    const view = render(
      <>
        <style>{versionStyles + gatewayStyles}</style>
        <div style={{ height: 640 }}>
          <FileVersionPreview docType="api" document={document} />
        </div>
      </>,
    );
    await screen.findByText('历史接口查询');
    expect(view.container.querySelector('.gateway-definition-view')).toHaveStyle({
      display: 'grid',
      height: '100%',
      minHeight: '0',
      gridTemplateRows: 'minmax(0, 1fr)',
    });
    expect(view.container.querySelector('.file-version-preview')).toHaveStyle({
      height: '100%',
      minHeight: '0',
    });
    expect(view.container.querySelector('.gateway-definition-view__canvas')).toHaveStyle({
      position: 'relative',
      height: '100%',
      overflow: 'hidden',
    });
    expect(view.container.querySelector('.gateway-canvas')).toHaveStyle({
      position: 'relative',
      height: '100%',
    });
    const node = view.container.querySelector<HTMLElement>('.react-flow__node[data-id="query"]')!;
    expect(node.querySelector('.gateway-node')).not.toBeNull();
    expect(
      node.querySelector('.gateway-node__handle--input[data-handleid="params"]'),
    ).not.toBeNull();
    expect(
      node.querySelector('.gateway-node__handle--output[data-handleid="result"]'),
    ).not.toBeNull();
    expect(node).toHaveStyle({ transform: 'translate(320px,100px)' });
    expect(node).not.toHaveClass('draggable');
    await waitFor(() =>
      expect(
        view.container.querySelector('.react-flow__edge[data-id="start-query"]'),
      ).not.toBeNull(),
    );
    expect(view.container.querySelector('svg[aria-label="历史版本节点与连线"]')).toBeNull();
    fireEvent.click(node);
    await screen.findByText(/opaque source \+ 1/);
    const outsideKeydown = vi.fn();
    window.addEventListener('keydown', outsideKeydown);
    fireEvent.keyDown(node, { key: 'Delete' });
    fireEvent.keyDown(node, { key: 's', ctrlKey: true });
    expect(outsideKeydown).not.toHaveBeenCalled();
    window.removeEventListener('keydown', outsideKeydown);
    expect(view.container.querySelector('.react-flow__node[data-id="query"]')).not.toBeNull();
    expect(screen.queryByTitle('运行此步骤')).toBeNull();
    expect(screen.queryByTitle('更多操作')).toBeNull();
    expect(screen.queryByTitle(/运行接口|执行接口/)).toBeNull();
    expect(view.container.querySelector('.gateway-node__handle-plus')).toBeNull();
    fireEvent.click(screen.getByTitle('抓手工具（H）'));
    fireEvent.click(screen.getByTitle('放大'));
    expect(fetcher).not.toHaveBeenCalled();
    expect(JSON.stringify(document)).toBe(before);
    view.unmount();
    expect(fetcher).not.toHaveBeenCalled();
  });

  it('renders workflow history with the formal definition canvas and keeps interactions local and read-only', async () => {
    provideCanvasGeometry();
    const fetcher = vi.fn(() =>
      Promise.reject(new Error('history must not load workflow context')),
    );
    vi.stubGlobal('fetch', fetcher);
    const document: FlowDocumentSchema = {
      id: 'history-flow',
      name: '历史审批流程',
      type: 'workflow-flow',
      attrs: { flowName: '历史审批流程', layoutDirection: 'horizontal' },
      layout: { version: 1, direction: 'horizontal', engineVersion: '1.1.0' },
      viewport: { x: 10, y: 20, zoom: 1 },
      nodes: [
        {
          id: 'start',
          type: 'start',
          x: 32,
          y: 100,
          properties: { nodeName: '历史开始', stageCode: 'review' },
        },
        {
          id: 'review',
          type: 'commonly',
          x: 160,
          y: 84,
          properties: {
            nodeName: '历史审批节点',
            stageCode: 'review',
            groupId: 'history-group',
            expression: 'opaque source + 1',
            optId: 'must-not-execute-api',
          },
        },
        {
          id: 'end',
          type: 'end',
          x: 400,
          y: 100,
          properties: { nodeName: '历史结束', stageCode: 'review' },
        },
      ],
      edges: [
        {
          id: 'start-review',
          startNodeId: 'start',
          endNodeId: 'review',
          properties: { transName: '历史流转' },
          layout: {
            version: 1,
            mode: 'manual',
            sourcePort: { side: 'right', offset: 0.5, mode: 'manual' },
            targetPort: { side: 'left', offset: 0.5, mode: 'manual' },
            points: [
              { x: 64, y: 116 },
              { x: 120, y: 116 },
              { x: 120, y: 113 },
              { x: 160, y: 113 },
            ],
          },
        },
        {
          id: 'review-end',
          startNodeId: 'review',
          endNodeId: 'end',
          properties: {},
        },
      ],
      groups: [
        {
          id: 'history-group',
          name: '历史审批分组',
          x: 120,
          y: 40,
          width: 240,
          height: 160,
          entryNodeId: 'review',
          exits: [{ id: 'group-exit', nodeId: 'review' }],
        },
      ],
      stages: [
        {
          stageCode: 'review',
          stageName: '当前上下文审批阶段',
          laneX: 0,
          laneWidth: 560,
          laneY: 0,
          laneHeight: 260,
        },
      ],
    };
    const before = JSON.stringify(document);
    const view = render(
      <>
        <style>{versionStyles + workflowStyles}</style>
        <div style={{ height: 640 }}>
          <FileVersionPreview docType="flow" document={document} />
        </div>
      </>,
    );
    await waitFor(() =>
      expect(view.container.querySelector('.flow-node--commonly')).not.toBeNull(),
    );
    expect(view.container.querySelector('.flow-definition-view')).toHaveStyle({
      display: 'grid',
      height: '100%',
      minHeight: '0',
      gridTemplateRows: 'minmax(0, 1fr)',
    });
    expect(view.container.querySelector('.file-version-preview')).toHaveStyle({
      height: '100%',
      minHeight: '0',
    });
    expect(view.container.querySelector('.flow-definition-view__canvas')).toHaveStyle({
      position: 'relative',
      display: 'flex',
      height: '100%',
      overflow: 'hidden',
    });
    expect(view.container.querySelector('.flow-canvas')).toHaveStyle({
      position: 'relative',
      flexGrow: '1',
    });
    const card = view.container.querySelector<HTMLElement>('.flow-node--commonly')!;
    const terminal = view.container.querySelector<HTMLElement>('.flow-node--start')!;
    expect(card.style.getPropertyValue('--flow-node-width')).toBe('136px');
    expect(card.style.getPropertyValue('--flow-node-height')).toBe('58px');
    expect(terminal.style.getPropertyValue('--flow-node-width')).toBe('32px');
    expect(terminal.style.getPropertyValue('--flow-node-height')).toBe('32px');
    expect(card).toHaveAttribute('data-layout-direction', 'horizontal');
    expect(view.container.querySelector('.react-flow__node[data-id="review"]')).toHaveStyle({
      transform: 'translate(160px,84px)',
    });
    expect(view.container.querySelector('.flow-group-node')).toHaveTextContent('历史审批分组');
    expect(view.container.querySelector('.flow-group-background')).not.toBeNull();
    expect(screen.getByTitle('当前上下文审批阶段')).toBeInTheDocument();
    await waitFor(() =>
      expect(
        view.container.querySelector('.react-flow__edge[data-id="start-review"] .flow-edge__path'),
      ).toHaveAttribute(
        'd',
        'M 64,116 L 118.5,116 Q 120,116 120,114.5 L 120,114.5 Q 120,113 121.5,113 L 160,113',
      ),
    );
    expect(view.container.querySelector('svg[aria-label="历史版本节点与连线"]')).toBeNull();
    expect(view.container.querySelector('.react-flow__node[data-id="review"]')).not.toHaveClass(
      'draggable',
    );
    fireEvent.click(card);
    await screen.findByText(/opaque source \+ 1/);
    const outsideKeydown = vi.fn();
    window.addEventListener('keydown', outsideKeydown);
    fireEvent.keyDown(card, { key: 'Delete' });
    fireEvent.keyDown(card, { key: 'z', ctrlKey: true });
    expect(outsideKeydown).not.toHaveBeenCalled();
    window.removeEventListener('keydown', outsideKeydown);
    expect(view.container.querySelector('.flow-node--commonly')).not.toBeNull();
    expect(screen.getByTitle('整理选中部分')).toBeDisabled();
    expect(view.container.querySelector('.flow-node__port-dragger')).toBeNull();
    expect(view.container.querySelector('.flow-edge__segment-handle')).toBeNull();
    expect(
      screen.queryByRole('button', { name: /删除阶段|拖拽调整阶段|保存|运行流程/ }),
    ).toBeNull();
    fireEvent.click(screen.getByTitle('抓手工具（H）'));
    expect(view.container.querySelector('.flow-canvas--pan')).not.toBeNull();
    fireEvent.click(screen.getByTitle('放大'));
    expect(fetcher).not.toHaveBeenCalled();
    expect(JSON.stringify(document)).toBe(before);
    view.unmount();
    expect(fetcher).not.toHaveBeenCalled();
    expect(JSON.stringify(document)).toBe(before);
  });
});
