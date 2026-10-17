import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { Inspector } from './Inspector';
import type { InspectorTabContribution } from './inspector-tabs';

const TestIcon = ({ size, className }: { size?: number; className?: string }) => (
  <svg aria-label="测试图标" width={size} height={size} className={className} />
);

describe('Inspector', () => {
  it.each(['api', 'flow', 'page', 'mobile', 'react-page', 'ontology'])(
    'copies the full active %s file ID from the shared header',
    async (type) => {
      const writeText = vi.fn().mockResolvedValue(undefined);
      const clipboardDescriptor = Object.getOwnPropertyDescriptor(navigator, 'clipboard');
      Object.defineProperty(navigator, 'clipboard', {
        configurable: true,
        value: { writeText },
      });
      try {
        const fileId = `${type}-remote-file-id-012345678901234567890123456789`;
        render(
          <Inspector
            activeFile={{ id: fileId, type }}
            selectedNode={{ id: 'selected-node-id', component: 'Input' }}
            tabs={[{ id: 'props', label: '属性', render: () => <div>属性内容</div> }]}
          />,
        );
        expect(screen.getByText(fileId)).toBeInTheDocument();
        fireEvent.click(screen.getByRole('button', { name: '复制文件ID', exact: true }));
        await waitFor(() => expect(writeText).toHaveBeenCalledExactlyOnceWith(fileId));
        expect(await screen.findByRole('button', { name: '已复制', exact: true })).toBeVisible();
      } finally {
        if (clipboardDescriptor) {
          Object.defineProperty(navigator, 'clipboard', clipboardDescriptor);
        } else {
          Reflect.deleteProperty(navigator, 'clipboard');
        }
      }
    },
  );

  it('默认不内置业务 tabs', () => {
    render(<Inspector />);

    expect(screen.queryByText('Props')).toBeNull();
    expect(screen.queryByText('Style')).toBeNull();
  });

  it('支持渲染插件注入 tab', () => {
    const tabs: InspectorTabContribution[] = [
      {
        id: 'events',
        label: '事件配置',
        order: 30,
        render: () => <div>自定义事件面板</div>,
      },
    ];

    render(<Inspector tabs={tabs} />);

    fireEvent.click(screen.getByText('事件配置'));
    expect(screen.getByText('自定义事件面板')).toBeInTheDocument();
  });

  it('支持新增自定义 tab', () => {
    const tabs: InspectorTabContribution[] = [
      {
        id: 'advanced',
        label: 'Advanced',
        order: 99,
        render: () => <div>Advanced Panel</div>,
      },
    ];

    render(<Inspector tabs={tabs} />);

    fireEvent.click(screen.getByText('Advanced'));
    expect(screen.getByText('Advanced Panel')).toBeInTheDocument();
  });

  it('支持渲染 tab 图标', () => {
    const tabs: InspectorTabContribution[] = [
      {
        id: 'props',
        label: '属性',
        icon: TestIcon,
        order: 10,
        render: () => <div>属性面板</div>,
      },
    ];

    render(<Inspector tabs={tabs} />);

    expect(screen.getByLabelText('测试图标')).toBeInTheDocument();
    expect(screen.getByText('属性面板')).toBeInTheDocument();
  });

  it('按 activeFile.type 过滤带 fileTypes 的 tab', () => {
    const tabs: InspectorTabContribution[] = [
      {
        id: 'page-only',
        label: '页面专属',
        fileTypes: ['page'],
        order: 10,
        render: () => <div>页面面板</div>,
      },
      {
        id: 'api-only',
        label: '接口专属',
        fileTypes: ['api'],
        order: 20,
        render: () => <div>接口面板</div>,
      },
    ];

    render(<Inspector activeFile={{ id: 'api-1', type: 'api' }} tabs={tabs} />);

    expect(screen.queryByText('页面专属')).toBeNull();
    expect(screen.getByText('接口专属')).toBeInTheDocument();
    expect(screen.getByText('接口面板')).toBeInTheDocument();
  });

  it('向插件 tab 透传选中节点 treeId 和事件辅助导航回调', () => {
    const onEventAssistNavigate = vi.fn();
    const tabs: InspectorTabContribution[] = [
      {
        id: 'events',
        label: '事件配置',
        order: 30,
        render: (context) => (
          <button
            type="button"
            onClick={() =>
              context.commands?.onEventAssistNavigate?.({ type: 'method', name: 'openDialog' })
            }
          >
            {context.selection.selectedNodeTreeId}
          </button>
        ),
      },
    ];

    render(
      <Inspector
        tabs={tabs}
        selectedNodeTreeId="body.0"
        onEventAssistNavigate={onEventAssistNavigate}
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: 'body.0' }));

    expect(onEventAssistNavigate).toHaveBeenCalledWith({ type: 'method', name: 'openDialog' });
  });

  it('向插件 tab 透传节点选择回调', () => {
    const onSelectNode = vi.fn();
    const tabs: InspectorTabContribution[] = [
      {
        id: 'props',
        label: '属性配置',
        order: 10,
        render: (context) => (
          <button type="button" onClick={() => context.selection.onSelectNode?.('cell-root')}>
            选择模板根节点
          </button>
        ),
      },
    ];

    render(<Inspector tabs={tabs} onSelectNode={onSelectNode} />);
    fireEvent.click(screen.getByRole('button', { name: '选择模板根节点' }));

    expect(onSelectNode).toHaveBeenCalledWith('cell-root');
  });
});
