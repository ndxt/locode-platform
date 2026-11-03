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
  fireEvent.click(screen.getByRole('button', { name: '生成工作流办理页（脚手架）' }));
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
