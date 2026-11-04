import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { App } from 'antd';
import type { PluginContext, PluginFSTreeNode } from '@shenbi/editor-plugin-api';
import { FlowPageBindingField } from './FlowPageBindingField';
import { FlowBusinessOptionsProvider } from './FlowBusinessField';
import { createFlowManagementPlugin } from '../plugin';
import { clearFlowInspectorState, setFlowInspectorState } from '../flow-store';

afterEach(() => {
  cleanup();
  clearFlowInspectorState();
});

function fixture(useInspector = false) {
  const roots: PluginFSTreeNode[] = [
    {
      id: 'existing',
      name: '工作流办理页',
      type: 'file',
      docType: 'page',
      path: '/工作流办理页.page.json',
    },
  ];
  const createFile = vi.fn().mockResolvedValue('created-task-page');
  const onOptCodeChange = vi.fn();
  const context: PluginContext = {
    filesystem: {
      listTree: vi.fn(async () => roots),
      queryFileOptions: (type) =>
        type === 'api'
          ? [
              { rawValue: 'editor-node', runtimeId: 'published-submit-api', label: '业务审批提交' },
              { rawValue: 'unsynced-node', label: '尚未同步接口' },
            ]
          : [],
      createFile,
      readFile: vi.fn().mockResolvedValue({}),
      writeFile: vi.fn(),
      deleteFile: vi.fn(),
    },
  };
  if (useInspector) {
    setFlowInspectorState({
      mode: 'definition',
      fileId: 'approval-flow',
      selectedNode: {
        id: 'approval-node',
        type: 'flowNode',
        position: { x: 0, y: 0 },
        data: {
          nodeType: 'commonly',
          label: 'Approval',
          properties: {
            optCode: 'existing-page',
            optParam: JSON.stringify({ approve: { mode: 'F' } }),
          },
        },
      },
      onNodePropertiesChange: (_id, patch) => onOptCodeChange(patch.optCode),
    });
  }
  const inspector = createFlowManagementPlugin().contributes?.inspectorTabs?.find(
    (tab) => tab.id === 'flow.props',
  );
  render(
    <App>
      {useInspector ? (
        inspector!.render({ selection: {}, editing: {}, environment: { pluginContext: context } })
      ) : (
        <FlowBusinessOptionsProvider pluginContext={context}>
          <FlowPageBindingField
            value={JSON.stringify({ approve: { mode: 'F' } })}
            onChange={vi.fn()}
            onOptCodeChange={onOptCodeChange}
          />
        </FlowBusinessOptionsProvider>
      )}
    </App>,
  );
  return { roots, createFile, onOptCodeChange };
}

async function openDialog() {
  fireEvent.click(screen.getByRole('button', { name: '生成并绑定办理页（脚手架）' }));
  const title = await screen.findByText('生成工作流办理页');
  return within(title.closest('[role="dialog"]')! as HTMLElement);
}

describe('task-page scaffold creation', () => {
  it('receives filesystem and API options through the real inspector contribution', async () => {
    const f = fixture(true);
    const dialog = await openDialog();
    fireEvent.change(dialog.getByRole('combobox', { name: /提交 API/ }), {
      target: { value: 'published-submit-api' },
    });
    fireEvent.click(dialog.getByRole('button', { name: /创\s*建/ }));
    await waitFor(() => expect(f.createFile).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(f.onOptCodeChange).toHaveBeenCalledWith('created-task-page'));
  });
  it('selects an existing runtime API, creates a named page and binds its returned identity', async () => {
    const f = fixture();
    const dialog = await openDialog();
    const create = dialog.getByRole('button', { name: /创\s*建/ });
    expect(create).toBeDisabled();
    expect(dialog.getByRole('textbox', { name: '页面名称' })).toHaveValue('工作流办理页 2');
    expect(dialog.queryByRole('option', { name: '尚未同步接口' })).toBeNull();
    fireEvent.change(dialog.getByRole('textbox', { name: '页面名称' }), {
      target: { value: '审批宏办理-改进验收' },
    });
    fireEvent.change(dialog.getByRole('combobox', { name: /提交 API/ }), {
      target: { value: 'published-submit-api' },
    });
    fireEvent.click(create);
    await waitFor(() => expect(f.createFile).toHaveBeenCalledTimes(1));
    expect(f.createFile).toHaveBeenCalledWith(
      '审批宏办理-改进验收',
      'page',
      expect.objectContaining({ name: '审批宏办理-改进验收' }),
    );
    expect(JSON.stringify(f.createFile.mock.calls[0]![2])).toContain('published-submit-api');
    expect(JSON.stringify(f.createFile.mock.calls[0]![2])).not.toContain('editor-node');
    await waitFor(() => expect(f.onOptCodeChange).toHaveBeenCalledWith('created-task-page'));
  });

  it('keeps the dialog open and does not create a duplicate root filename', async () => {
    const f = fixture();
    const dialog = await openDialog();
    fireEvent.change(dialog.getByRole('textbox', { name: '页面名称' }), {
      target: { value: '工作流办理页' },
    });
    fireEvent.change(dialog.getByRole('combobox', { name: /提交 API/ }), {
      target: { value: 'published-submit-api' },
    });
    fireEvent.click(dialog.getByRole('button', { name: /创\s*建/ }));
    await screen.findByText('工作区根目录已有同名文件，请更换页面名称');
    expect(f.createFile).not.toHaveBeenCalled();
    expect(f.onOptCodeChange).not.toHaveBeenCalled();
    expect(screen.getByRole('dialog')).toBeTruthy();
  });
});

function bindingFixture(initial: unknown = '', pages: Record<string, unknown> = {}) {
  const onChange = vi.fn();
  const readFile = vi.fn(async (id: string) => {
    if (!(id in pages)) throw new Error('Page unavailable');
    return pages[id];
  });
  const context: PluginContext = {
    filesystem: {
      listTree: vi.fn(async () => []),
      queryFileOptions: (type) =>
        type === 'page'
          ? Object.keys(pages).map((id) => ({ rawValue: id, runtimeId: id, label: id }))
          : [{ rawValue: 'api-node', runtimeId: 'submit-api', label: '提交 API' }],
      readFile,
      createFile: vi.fn(async (_name, _type, content) => {
        pages['new-task-page'] = content;
        return 'new-task-page';
      }),
      writeFile: vi.fn(),
      deleteFile: vi.fn(),
    },
  };
  function Harness({
    input,
    page,
    revision = 0,
  }: {
    input: unknown;
    page: string;
    revision?: number;
  }) {
    const [value, setValue] = React.useState(input);
    const [optCode, setOptCode] = React.useState(page);
    React.useEffect(() => setValue(input), [input, revision]);
    React.useEffect(() => setOptCode(page), [page]);
    return (
      <App>
        <FlowBusinessOptionsProvider pluginContext={context}>
          <FlowPageBindingField
            value={value}
            optCode={optCode}
            onChange={(next) => {
              onChange(next);
              setValue(next);
            }}
            onOptCodeChange={setOptCode}
          />
        </FlowBusinessOptionsProvider>
      </App>
    );
  }
  const view = render(<Harness input={initial} page="business" />);
  let revision = 0;
  return {
    ...view,
    onChange,
    readFile,
    context,
    reopen: (input: unknown, page = 'business') =>
      view.rerender(<Harness input={input} page={page} revision={++revision} />),
    latest: () => {
      const value = onChange.mock.lastCall?.[0];
      return typeof value === 'string' ? JSON.parse(value) : value;
    },
  };
}

describe('interactive node parameter editing', () => {
  it('retains new rows, empty string constants, whitespace, source changes, and reopened values', async () => {
    const f = bindingFixture();
    fireEvent.click(screen.getByRole('button', { name: '添加参数' }));
    expect(screen.getByRole('combobox', { name: '参数 1 名称' })).toHaveValue('');
    expect(f.latest().params).toEqual([{ name: '', from: 'const', expr: '' }]);
    fireEvent.change(screen.getByRole('combobox', { name: '参数 1 名称' }), {
      target: { value: 'orderId' },
    });
    fireEvent.change(screen.getByRole('textbox', { name: '参数 1 值' }), {
      target: { value: '  original  ' },
    });
    expect(f.latest().params[0].expr).toBe('  original  ');
    fireEvent.change(screen.getByRole('textbox', { name: '参数 1 值' }), { target: { value: '' } });
    expect(f.latest().params[0]).toEqual({ name: 'orderId', from: 'const', expr: '' });
    fireEvent.mouseDown(screen.getByRole('combobox', { name: '参数 1 来源' }));
    fireEvent.click(await screen.findByText('任务上下文'));
    expect(f.latest().params[0]).toEqual({ name: 'orderId', from: 'task', expr: '' });
    const saved = onChangeValue(f.onChange);
    f.reopen(saved);
    expect(screen.getByRole('combobox', { name: '参数 1 名称' })).toHaveValue('orderId');
    fireEvent.click(screen.getByRole('button', { name: '删除参数 1' }));
    expect(f.latest().params).toEqual([]);
    f.reopen(saved);
    expect(await screen.findByRole('combobox', { name: '参数 1 名称' })).toHaveValue('orderId');
  });

  it('offers only business parameters from both pages, without writing mappings or losing edits on page switches and read failure', async () => {
    const f = bindingFixture(
      JSON.stringify({ viewPageId: 'view', params: [{ name: '', from: 'const', expr: '' }] }),
      {
        business: {
          paramsSchema: {
            orderId: {
              kind: 'string',
              description: '订单标识',
              required: true,
              enum: ['one', 'two'],
            },
            flowInstId: { kind: 'string', description: '流程标识' },
            nodeInstId: { kind: 'string' },
            flowOptId: { kind: 'string' },
            userCode: { kind: 'string' },
          },
        },
        view: {
          paramsSchema: {
            report: { kind: 'number', description: '报表编号' },
            grantor: { kind: 'string' },
            taskId: { kind: 'string' },
            mode: { kind: 'string' },
          },
        },
        other: { paramsSchema: { otherKey: { kind: 'string' } } },
      },
    );
    expect(await screen.findByText(/订单标识/)).toHaveTextContent(
      '业务页 · string · 必填 · 订单标识 · ["one","two"]',
    );
    expect(await screen.findByText(/报表编号/)).toHaveTextContent('查看页 · number · 报表编号');
    expect(
      Array.from(f.container.querySelectorAll('[data-declared-parameter]')).map((element) =>
        element.getAttribute('data-declared-parameter'),
      ),
    ).toEqual(['orderId', 'report']);
    expect(screen.getByText('流程上下文参数自动传入，无需配置。')).toBeTruthy();
    fireEvent.mouseDown(screen.getByRole('combobox', { name: '参数 1 名称' }));
    await screen.findByRole('listbox');
    expect(
      Array.from(
        document.querySelectorAll('.ant-select-dropdown .ant-select-item-option-content'),
      ).map((option) => option.textContent),
    ).toEqual(['orderId', 'report']);
    expect(f.onChange).not.toHaveBeenCalled();
    fireEvent.keyDown(screen.getByRole('combobox', { name: '参数 1 名称' }), { key: 'Escape' });
    fireEvent.click(screen.getByRole('button', { name: '配置 orderId' }));
    expect(f.latest().params).toHaveLength(2);
    const saved = onChangeValue(f.onChange);
    f.reopen(saved, 'other');
    expect(await screen.findByRole('button', { name: '配置 otherKey' })).toBeTruthy();
    expect(screen.getByRole('combobox', { name: '参数 2 名称' })).toHaveValue('orderId');
    f.reopen(saved, 'missing');
    expect(await screen.findByText(/页面参数声明读取失败/)).toBeTruthy();
    expect(screen.getByRole('combobox', { name: '参数 2 名称' })).toHaveValue('orderId');
    expect(f.latest().params[1].expr).toBe('');
  });

  it('patches object and JSON-text bindings without removing unknown fields, sources, row extensions or typed constants', () => {
    const original = {
      extension: { nested: [false, 0, null] },
      approve: { mode: 'S', custom: 9, urge: { dailyLimit: '2', channel: 'custom' } },
      params: [
        { name: 'future', from: 'future-source', expr: { a: 1 }, custom: true },
        { name: 'typed', from: 'const', expr: [false, 0, null], custom: 'retain' },
        null,
      ],
    };
    const f = bindingFixture(original);
    fireEvent.change(screen.getByRole('combobox', { name: '打开方式' }), {
      target: { value: 'view' },
    });
    expect(onChangeValue(f.onChange)).toEqual({ ...original, mode: 'view' });
    fireEvent.change(screen.getByRole('combobox', { name: '参数 2 名称' }), {
      target: { value: 'renamed' },
    });
    expect(f.latest().params[1]).toEqual({ ...original.params[1], name: 'renamed' });
    fireEvent.click(screen.getByRole('checkbox', { name: /拒绝时必须填写审批意见/ }));
    expect(f.latest().approve).toEqual({ ...original.approve, opinionRequired: true });
    expect(f.latest().params[0]).toEqual(original.params[0]);
    expect(f.latest().params[2]).toBeNull();
    f.reopen(JSON.stringify(original));
    fireEvent.change(screen.getByRole('combobox', { name: '打开方式' }), {
      target: { value: 'view' },
    });
    expect(typeof onChangeValue(f.onChange)).toBe('string');
    expect(f.latest()).toEqual({ ...original, mode: 'view' });
  });

  it.each(['raw=value', '[1,2]', 'false'])(
    'preserves unsupported optParam %s until explicitly replaced in advanced JSON',
    (raw) => {
      const f = bindingFixture(raw);
      expect(f.onChange).not.toHaveBeenCalled();
      expect(screen.getByRole('button', { name: '添加参数' })).toBeDisabled();
      expect(screen.getByRole('switch', { name: '审批规则' })).toBeDisabled();
      fireEvent.click(screen.getByRole('button', { name: '高级 JSON' }));
      expect(screen.getByRole('textbox', { name: '高级 JSON' })).toHaveValue(raw);
    },
  );

  it('keeps invalid JSON drafts and applied state separate, applies full objects, and cancels without writing', async () => {
    const f = bindingFixture('{"extension":1}');
    fireEvent.click(screen.getByRole('button', { name: '高级 JSON' }));
    const editor = screen.getByRole('textbox', { name: '高级 JSON' });
    fireEvent.change(editor, { target: { value: '{"bad":' } });
    fireEvent.click(screen.getByRole('button', { name: /应\s*用/ }));
    expect(await screen.findByRole('alert')).toHaveTextContent('JSON 语法有误');
    expect(editor).toHaveValue('{"bad":');
    expect(f.onChange).not.toHaveBeenCalled();
    fireEvent.change(editor, { target: { value: '[1,2]' } });
    fireEvent.click(screen.getByRole('button', { name: /应\s*用/ }));
    expect(await screen.findByRole('alert')).toHaveTextContent('仅 JSON 对象可应用到表单');
    fireEvent.change(editor, {
      target: { value: '{"extension":2,"params":[{"name":"key","from":"const","expr":""}]}' },
    });
    fireEvent.click(screen.getByRole('button', { name: /应\s*用/ }));
    await waitFor(() =>
      expect(f.latest()).toEqual({
        extension: 2,
        params: [{ name: 'key', from: 'const', expr: '' }],
      }),
    );
    fireEvent.click(screen.getByRole('button', { name: '高级 JSON' }));
    fireEvent.change(screen.getByRole('textbox', { name: '高级 JSON' }), {
      target: { value: '{"discard":true}' },
    });
    fireEvent.click(screen.getByRole('button', { name: /取\s*消/ }));
    expect(f.onChange).toHaveBeenCalledTimes(1);
  });

  it('retains the advanced draft when an external undo replaces the applied value', async () => {
    const f = bindingFixture('{"extension":1}');
    fireEvent.click(screen.getByRole('button', { name: '高级 JSON' }));
    const editor = screen.getByRole('textbox', { name: '高级 JSON' });
    fireEvent.change(editor, { target: { value: '{"extension":2}' } });
    f.reopen('{"extension":"undo"}');
    expect(editor).toHaveValue('{"extension":2}');
    fireEvent.click(screen.getByRole('button', { name: /应\s*用/ }));
    expect(await screen.findByRole('alert')).toHaveTextContent('配置已更新');
    expect(f.onChange).not.toHaveBeenCalled();
  });

  it('removes only approve at the same top position and never offers an empty approval mode', () => {
    const original = {
      mode: 'view',
      extension: [1],
      params: [{ name: 'empty', from: 'const', expr: '' }],
      approve: { mode: 'S', custom: true },
    };
    const f = bindingFixture(JSON.stringify(original));
    const approval = screen.getByRole('combobox', { name: /审批方式/ });
    expect(within(approval).queryByRole('option', { name: /请选择/ })).toBeNull();
    const toggle = screen.getByRole('switch', { name: '审批规则' });
    const position = toggle.parentElement;
    expect(toggle).toBeChecked();
    fireEvent.click(toggle);
    expect(f.latest()).toEqual({
      mode: original.mode,
      extension: original.extension,
      params: original.params,
    });
    expect(screen.getByRole('switch', { name: '审批规则' }).parentElement).toBe(position);
    expect(toggle).not.toBeChecked();
    fireEvent.click(toggle);
    expect(f.latest().approve).toEqual({ mode: 'S' });
    expect(f.latest().params).toEqual(original.params);
  });

  it('binds a generated page and reloads its declarations, while a create failure keeps the original binding', async () => {
    const f = bindingFixture('', { business: { paramsSchema: {} } });
    const dialog = await openDialog();
    fireEvent.change(dialog.getByRole('combobox', { name: /提交 API/ }), {
      target: { value: 'submit-api' },
    });
    fireEvent.click(dialog.getByRole('button', { name: /创\s*建/ }));
    await waitFor(() => expect(f.readFile).toHaveBeenCalledWith('new-task-page'));
    expect(screen.getByRole('combobox', { name: '业务操作' })).toHaveValue('new-task-page');
    expect(
      await screen.findByText('所选页面未声明需手动配置的参数，可按需添加自定义参数。'),
    ).toBeTruthy();
    expect(f.container.querySelectorAll('[data-declared-parameter]')).toHaveLength(0);
    vi.mocked(f.context.filesystem!.createFile).mockRejectedValueOnce(new Error('Creation failed'));
    const nextDialog = await openDialog();
    fireEvent.change(nextDialog.getByRole('combobox', { name: /提交 API/ }), {
      target: { value: 'submit-api' },
    });
    fireEvent.click(nextDialog.getByRole('button', { name: /创\s*建/ }));
    expect(await screen.findByText('Creation failed')).toBeTruthy();
    expect(screen.getByRole('combobox', { name: '业务操作' })).toHaveValue('new-task-page');
  });
});

function onChangeValue(onChange: ReturnType<typeof vi.fn>) {
  return onChange.mock.lastCall?.[0];
}
