import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { BottomPanelTabRenderContext } from '@shenbi/editor-plugin-api';
import { changeLanguage } from '@shenbi/i18n';
import { FlowReleasePanel } from '../../../packages/editor-plugins/app-settings/src/FlowReleasePanel';
import {
  FLOW_RELEASE_COMMANDS as RELEASE,
  FLOW_RELEASE_PANEL_ID,
  type FlowReleaseVersion,
} from '../../../packages/editor-plugins/app-settings/src/flow-release-commands';
import { FILE_VERSION_COMMANDS as FILE } from '../../../packages/editor-plugins/app-settings/src/file-version-commands';
import { createProjectVersionPlugin } from '../../../packages/editor-plugins/app-settings/src/version-plugin';
import { getConsoleTabIds } from '../../../packages/editor-ui/src/ui/console-tabs';

// The shared preview already has real canvas isolation coverage in file-version-panel.test.tsx.
vi.mock('../../../packages/editor-plugins/app-settings/src/FileVersionPreview', () => ({
  FileVersionPreview: ({ document }: { document: unknown }) => (
    <div data-testid="flow-definition-preview">{JSON.stringify(document)}</div>
  ),
}));

const historical = JSON.stringify({ flowCode: 'native-file', flowVersion: 1, flowJsonDesc: {} });
const current = JSON.stringify({
  flowCode: 'native-file',
  flowVersion: 0,
  flowJsonDesc: { current: 1 },
});
const proposed = JSON.stringify({
  flowCode: 'native-file',
  flowVersion: 0,
  flowJsonDesc: { adopted: 1 },
});
const document = { id: 'file', type: 'workflow-flow', nodes: [], edges: [] };

function host() {
  let versions: FlowReleaseVersion[] = [
    {
      flowVersion: 1,
      flowState: 'B',
      flowPublishTime: '2026-10-08 09:00:00',
      lastUpdator: 'admin',
    },
  ];
  const definition = vi.fn(
    async (payload: { fileId: string; flowVersion: number }): Promise<unknown> => ({
      ...payload,
      flowCode: `native-${payload.fileId}`,
      content: historical,
      document,
    }),
  );
  const replace = vi.fn(async (): Promise<unknown> => ({ applied: true, fileId: 'file' }));
  const publish = vi.fn(async (payload: { fileId: string }): Promise<unknown> => {
    const flowVersion = versions.length + 1;
    versions = [{ flowVersion, flowState: 'B' }, ...versions];
    return { ...payload, flowCode: `native-${payload.fileId}`, flowVersion, unchanged: false };
  });
  const execute = vi.fn(async (command: string, payload: unknown): Promise<unknown> => {
    const input = payload as { fileId: string; flowVersion: number };
    if (command === RELEASE.history)
      return { fileId: input.fileId, flowCode: `native-${input.fileId}`, versions };
    if (command === RELEASE.definition) return definition(input);
    if (command === RELEASE.publish) return publish(input);
    if (command === FILE.current)
      return {
        fileId: input.fileId,
        fileType: 'flow',
        fileName: '审批.flow.json',
        content: current,
        document,
      };
    if (command === FILE.preview)
      return { content: proposed, document: { ...document, imported: 1 } };
    if (command === FILE.replace) return replace();
    throw new Error(command);
  });
  const context: BottomPanelTabRenderContext = {
    file: { id: 'file', name: '审批.flow.json', type: 'flow', isDirty: true },
    environment: {
      pluginContext: {
        backend: { applicationId: 'fixture', request: vi.fn() },
        commands: { execute },
      },
    },
  };
  return { context, execute, definition, replace, publish };
}

beforeEach(async () => {
  await changeLanguage('zh-CN');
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
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  await changeLanguage('zh-CN');
});

describe('workflow publishing and runtime version history', () => {
  it('contributes a flow-only tab immediately after Problems and retains the ordinary version tab', async () => {
    const contributions = createProjectVersionPlugin().contributes!.bottomPanelTabs!;
    expect(contributions[0]!.id).toBe('file-version');
    const release = contributions.find((row) => row.id === FLOW_RELEASE_PANEL_ID)!;
    expect(release).toMatchObject({ label: '发布与历史', fileTypes: ['flow'], order: 10 });
    expect(getConsoleTabIds('flow', contributions)).toEqual([
      'problems',
      'flow-release',
      'resources',
      'file-version',
    ]);
    expect(getConsoleTabIds('page', contributions)).not.toContain(FLOW_RELEASE_PANEL_ID);
    expect(getConsoleTabIds(undefined, contributions)).toEqual(['resources']);
    await changeLanguage('en-US');
    expect(release.label).toBe('Publish and history');
  });

  it('publishes through the host and refreshes workflow versions after success', async () => {
    const h = host();
    render(<FlowReleasePanel context={h.context} />);
    await screen.findByText('版本 1');
    expect(screen.getByText('2026-10-08 09:00:00')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: '发布新版本' }));
    await screen.findByText('流程版本 2 已发布');
    await screen.findByText('版本 2');
    expect(h.publish).toHaveBeenCalledOnce();
    expect(h.execute).toHaveBeenCalledWith(RELEASE.publish, { fileId: 'file' });
    expect(h.execute.mock.calls.filter(([id]) => id === RELEASE.history)).toHaveLength(2);
    expect(h.execute.mock.calls.some(([id]) => id === FILE.replace)).toBe(false);
  });

  it('reports an unchanged published definition without inventing another history version', async () => {
    const h = host();
    h.publish.mockResolvedValue({
      fileId: 'file',
      flowCode: 'native-file',
      flowVersion: 1,
      unchanged: true,
    });
    render(<FlowReleasePanel context={h.context} />);
    await screen.findByText('版本 1');
    fireEvent.click(screen.getByRole('button', { name: '发布新版本' }));
    await screen.findByText('流程定义未变化，沿用已发布版本 1');
    expect(screen.queryByText('版本 2')).not.toBeInTheDocument();
  });

  it('shows the recorded author label and preserves complete unknown identifiers and empty authors', async () => {
    const h = host();
    const unknownAuthor = 'unresolved-author-with-a-complete-identity';
    h.execute.mockResolvedValueOnce({
      fileId: 'file',
      flowCode: 'native-file',
      versions: [
        {
          flowVersion: 3,
          flowState: 'B',
          lastUpdator: 'Uuxbgvbt',
          lastUpdatorLabel: '测试开发（UserD）',
        },
        { flowVersion: 2, flowState: 'C', lastUpdator: unknownAuthor },
        {
          flowVersion: 1,
          flowState: 'C',
          lastUpdator: null,
          lastUpdatorLabel: 'unrelated-current-user',
        },
      ],
    });
    render(<FlowReleasePanel context={h.context} />);
    await screen.findByText('测试开发（UserD）');
    expect(screen.getByText(unknownAuthor)).toBeInTheDocument();
    expect(screen.queryByText('Uuxbgvbt')).not.toBeInTheDocument();
    const emptyAuthorRow = screen.getByText('版本 1').closest('tr')!;
    expect(within(emptyAuthorRow).getAllByRole('cell', { name: '—' })).toHaveLength(2);
    expect(within(emptyAuthorRow).queryByText('测试开发（UserD）')).not.toBeInTheDocument();
    expect(screen.queryByText('unrelated-current-user')).not.toBeInTheDocument();
  });

  it.each(['lastUpdator', 'lastUpdatorLabel'] as const)(
    'rejects object-shaped %s values instead of rendering arbitrary JSON',
    async (field) => {
      const h = host();
      h.execute.mockResolvedValueOnce({
        fileId: 'file',
        flowCode: 'native-file',
        versions: [{ flowVersion: 1, flowState: 'B', [field]: { userCode: 'Uuxbgvbt' } }],
      });
      render(<FlowReleasePanel context={h.context} />);
      await screen.findByText('流程版本响应与当前文件不匹配或格式错误');
      expect(screen.queryByText('版本 1')).not.toBeInTheDocument();
    },
  );

  it('does not reload history for editor context changes and executes actions through the latest host', async () => {
    const h = host();
    const view = render(<FlowReleasePanel context={h.context} />);
    await screen.findByText('版本 1');
    const latestExecute = vi.fn(async (command: string, payload: unknown) =>
      h.execute(command, payload),
    );
    const pluginContext = h.context.environment!.pluginContext!;
    for (let revision = 0; revision < 3; revision += 1) {
      view.rerender(
        <FlowReleasePanel
          context={{
            ...h.context,
            file: { ...h.context.file!, name: `审批${revision}.flow.json`, isDirty: true },
            environment: {
              pluginContext: {
                ...pluginContext,
                backend: { ...pluginContext.backend! },
                selection: { getSelectedNodeId: () => `node-${revision}` },
                commands: { execute: latestExecute },
              },
            },
          }}
        />,
      );
    }
    expect(h.execute.mock.calls.filter(([id]) => id === RELEASE.history)).toHaveLength(1);
    expect(latestExecute).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: '发布新版本' })).not.toBeDisabled();

    fireEvent.click(screen.getByRole('button', { name: /刷\s*新/ }));
    await waitFor(() => expect(latestExecute).toHaveBeenCalledOnce());
    await waitFor(() =>
      expect(screen.getByRole('button', { name: '发布新版本' })).not.toBeDisabled(),
    );
    fireEvent.click(screen.getByRole('button', { name: '发布新版本' }));
    await screen.findByText('版本 2');
    expect(latestExecute.mock.calls.map(([id]) => id)).toEqual([
      RELEASE.history,
      RELEASE.publish,
      RELEASE.history,
    ]);
  });

  it('loads history when command access becomes available in the same project', async () => {
    const h = host();
    const unavailable = { ...h.context.environment!.pluginContext! };
    delete unavailable.commands;
    const view = render(
      <FlowReleasePanel context={{ ...h.context, environment: { pluginContext: unavailable } }} />,
    );
    await screen.findByText('当前宿主尚未提供流程发布与历史能力');
    expect(h.execute).not.toHaveBeenCalled();
    view.rerender(<FlowReleasePanel context={h.context} />);
    await screen.findByText('版本 1');
    expect(h.execute).toHaveBeenCalledOnce();
    expect(screen.queryByText('当前宿主尚未提供流程发布与历史能力')).not.toBeInTheDocument();
  });

  it.each(['application', 'workspace', 'tenant', 'user'] as const)(
    'rejects late history and reloads when the %s scope changes',
    async (change) => {
      const h = host();
      let resolveHistory!: (value: unknown) => void;
      h.execute.mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            resolveHistory = resolve;
          }),
      );
      const pluginContext = {
        ...h.context.environment!.pluginContext!,
        backend: {
          ...h.context.environment!.pluginContext!.backend!,
          topUnit: 'tenant-A',
          userCode: 'user-A',
        },
        workspace: { getWorkspaceId: () => 'workspace-A' },
      };
      const view = render(
        <FlowReleasePanel context={{ ...h.context, environment: { pluginContext } }} />,
      );
      await waitFor(() => expect(h.execute).toHaveBeenCalledOnce());
      const next = {
        ...pluginContext,
        backend: {
          ...pluginContext.backend,
          ...(change === 'application' ? { applicationId: 'other' } : {}),
          ...(change === 'tenant' ? { topUnit: 'tenant-B' } : {}),
          ...(change === 'user' ? { userCode: 'user-B' } : {}),
        },
        ...(change === 'workspace' ? { workspace: { getWorkspaceId: () => 'workspace-B' } } : {}),
      };
      view.rerender(
        <FlowReleasePanel context={{ ...h.context, environment: { pluginContext: next } }} />,
      );
      await screen.findByText('版本 1');
      await act(async () =>
        resolveHistory({
          fileId: 'file',
          flowCode: 'native-file',
          versions: [{ flowVersion: 99, flowState: 'B' }],
        }),
      );
      expect(screen.queryByText('版本 99')).not.toBeInTheDocument();
      expect(h.execute).toHaveBeenCalledTimes(2);
    },
  );

  it('previews a runtime snapshot and imports only the reviewed target projection with its current-content guard', async () => {
    const h = host();
    render(<FlowReleasePanel context={h.context} />);
    await screen.findByText('版本 1');
    fireEvent.click(screen.getByRole('button', { name: /预\s*览/ }));
    const preview = await screen.findByRole('dialog');
    expect(within(preview).getByText('流程版本 1 预览')).toBeInTheDocument();
    expect(within(preview).getByTestId('flow-definition-preview').textContent).toBe(
      JSON.stringify(document),
    );
    expect(h.execute.mock.calls.some(([id]) => id === FILE.current || id === FILE.replace)).toBe(
      false,
    );
    fireEvent.click(within(preview).getByRole('button', { name: 'Close' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());

    fireEvent.click(screen.getByRole('button', { name: /导\s*入/ }));
    const confirm = await screen.findByRole('button', { name: '确认导入工作副本' });
    expect(h.execute).toHaveBeenCalledWith(FILE.preview, {
      fileId: 'file',
      content: historical,
      format: 'native',
      forReplacement: true,
    });
    expect(h.replace).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('tab', { name: '当前最新内容' }));
    expect(screen.getByText(current)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('tab', { name: '待采用内容' }));
    expect(screen.getByText(proposed)).toBeInTheDocument();
    fireEvent.click(confirm);
    await screen.findByText('流程定义已导入当前编辑页面，可撤销，请核对并保存。');
    expect(h.execute).toHaveBeenCalledWith(FILE.replace, {
      fileId: 'file',
      expectedContent: current,
      content: proposed,
      format: 'native',
      confirmed: true,
    });
    expect(h.publish).not.toHaveBeenCalled();
  });

  it('keeps the import review open when the host rejects changed current content', async () => {
    const h = host();
    h.replace.mockRejectedValue(new Error('当前内容已经变化'));
    render(<FlowReleasePanel context={h.context} />);
    await screen.findByText('版本 1');
    fireEvent.click(screen.getByRole('button', { name: /导\s*入/ }));
    fireEvent.click(await screen.findByRole('button', { name: '确认导入工作副本' }));
    await screen.findByText('当前内容已经变化');
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    expect(
      screen.queryByText('流程定义已导入当前编辑页面，可撤销，请核对并保存。'),
    ).not.toBeInTheDocument();
  });

  it('ignores a late preview after switching A → B → A', async () => {
    const h = host();
    let resolveDefinition!: (value: unknown) => void;
    h.definition.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          resolveDefinition = resolve;
        }),
    );
    const view = render(<FlowReleasePanel context={h.context} />);
    await screen.findByText('版本 1');
    fireEvent.click(screen.getByRole('button', { name: /预\s*览/ }));
    await waitFor(() => expect(h.definition).toHaveBeenCalledOnce());
    view.rerender(
      <FlowReleasePanel context={{ ...h.context, file: { ...h.context.file, id: 'other' } }} />,
    );
    await waitFor(() =>
      expect(h.execute).toHaveBeenCalledWith(RELEASE.history, { fileId: 'other' }),
    );
    view.rerender(<FlowReleasePanel context={h.context} />);
    await waitFor(() =>
      expect(h.execute.mock.calls.filter(([id]) => id === RELEASE.history)).toHaveLength(3),
    );
    await act(async () =>
      resolveDefinition({
        fileId: 'file',
        flowCode: 'native-file',
        flowVersion: 1,
        content: historical,
        document,
      }),
    );
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(h.replace).not.toHaveBeenCalled();
  });

  it('keeps non-workflow contexts inert and explains host failures', async () => {
    const h = host();
    const view = render(
      <FlowReleasePanel context={{ ...h.context, file: { ...h.context.file, type: 'api' } }} />,
    );
    expect(screen.getByText('请打开需要发布的流程文件')).toBeInTheDocument();
    expect(h.execute).not.toHaveBeenCalled();
    view.rerender(<FlowReleasePanel context={{ file: h.context.file! }} />);
    await screen.findByText('当前宿主尚未提供流程发布与历史能力');
  });
});
