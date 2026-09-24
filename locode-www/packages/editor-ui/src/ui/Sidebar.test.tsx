import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';
import { Sidebar } from './Sidebar';
import {
  createBuiltinSidebarTabs,
  resolveSidebarTabs,
  type SidebarTabContribution,
} from './sidebar-tabs';
import { useDiagnosticStore } from '../store/diagnosticStore';

describe('Sidebar', () => {
  beforeEach(() => {
    useDiagnosticStore.setState({ files: {} });
  });

  it('默认使用内置 tabs（fallback）', () => {
    render(<Sidebar />);

    resolveSidebarTabs().forEach((tab) => {
      expect(screen.getByText(tab.label)).toBeInTheDocument();
    });
  });

  it('支持按 id 覆盖内置 tab', () => {
    const tabs: SidebarTabContribution[] = [
      {
        id: 'data',
        label: '数据源',
        order: 30,
        render: () => <div>自定义数据面板</div>,
      },
    ];

    render(<Sidebar tabs={tabs} />);

    fireEvent.click(screen.getByText('数据源'));
    expect(screen.getByText('自定义数据面板')).toBeInTheDocument();
    expect(screen.queryByText('Data')).toBeNull();
  });

  it('支持新增自定义 tab', () => {
    const tabs: SidebarTabContribution[] = [
      {
        id: 'assets',
        label: 'Assets',
        order: 99,
        render: () => <div>Assets Panel</div>,
      },
    ];

    render(<Sidebar tabs={tabs} />);

    fireEvent.click(screen.getByText('Assets'));
    expect(screen.getByText('Assets Panel')).toBeInTheDocument();
  });

  it('页面静态诊断不显示侧栏数字、节点红框，原始诊断仍保留', () => {
    useDiagnosticStore.getState().replaceFileDiagnostics('page-1', {
      'provider.page': [
        {
          id: 'node-1',
          level: 'error',
          code: 'GATEWAY_FILE_NOT_FOUND',
          message: 'Gateway file does not exist: attendance-approve',
          file: { id: 'page-1', type: 'page', name: 'Page 1' },
          chain: {
            reference: 'gateway.attendance-approve',
            scope: 'event:Button#onClick',
            page: 'Page 1',
          },
          anchors: {
            fileId: 'page-1',
            nodeId: 'body.0.children.3',
            fieldKey: 'gatewayFileId',
          },
        },
        {
          id: 'method-1',
          level: 'error',
          code: 'GATEWAY_FILE_REQUIRED',
          message: 'Gateway file is required',
          file: { id: 'page-1', type: 'page', name: 'Page 1' },
          chain: {
            reference: '',
            scope: 'method:handleBatchApprove',
            page: 'Page 1',
          },
          anchors: {
            fileId: 'page-1',
            methodKey: 'handleBatchApprove',
            actionPath: '0.else.0.onOk.1',
            fieldKey: 'gatewayFileId',
          },
        },
        {
          id: 'method-2',
          level: 'error',
          code: 'GATEWAY_FILE_NOT_FOUND',
          message: 'Gateway file does not exist: attendance-batch-reject',
          file: { id: 'page-1', type: 'page', name: 'Page 1' },
          chain: {
            reference: 'gateway.attendance-batch-reject',
            scope: 'method:handleBatchReject',
            page: 'Page 1',
          },
          anchors: {
            fileId: 'page-1',
            methodKey: 'handleBatchReject',
            actionPath: '0.else.0.onOk.1',
            fieldKey: 'gatewayFileId',
          },
        },
      ],
    });

    const tabs = createBuiltinSidebarTabs();
    const outlineLabel = tabs.find((tab) => tab.id === 'outline')?.label;
    const contextLabel = tabs.find((tab) => tab.id === 'sidebar-data')?.label;
    const componentsLabel = tabs.find((tab) => tab.id === 'components')?.label;

    render(
      <Sidebar
        tabs={tabs}
        activeFile={{ id: 'page-1', name: 'Page 1', type: 'page' }}
        treeNodes={[{ id: 'body.0.children.3', type: 'Table', name: '考勤表格' }]}
      />,
    );

    const outlineTab = screen.getByText(outlineLabel ?? 'Outline').closest('div');
    const contextTab = screen.getByText(contextLabel ?? 'Context').closest('div');
    const componentsTab = screen.getByText(componentsLabel ?? 'Components').closest('div');

    expect(outlineTab).not.toHaveTextContent('1');
    expect(contextTab).not.toHaveTextContent('2');
    expect(componentsTab).not.toHaveTextContent('1');
    expect(componentsTab).not.toHaveTextContent('2');

    fireEvent.click(screen.getByText(outlineLabel ?? 'Outline'));
    const outlineNodeRow = screen.getByText('考勤表格').closest('div');
    expect(outlineNodeRow?.className).not.toContain('border-red-500/');
    expect(useDiagnosticStore.getState().getFileDiagnostics('page-1')).toHaveLength(3);
  });

  it('在缺少 activeFile 时也会隐藏页面 Outline 和 Context badge', () => {
    useDiagnosticStore.getState().replaceFileDiagnostics('page-schema-1', {
      'provider.page': [
        {
          id: 'node-1',
          level: 'error',
          code: 'GATEWAY_FILE_NOT_FOUND',
          message: 'Gateway file does not exist: attendance-approve',
          file: { id: 'page-schema-1', type: 'page', name: 'Page 1' },
          chain: {
            reference: 'gateway.attendance-approve',
            scope: 'event:Button#onClick',
            page: 'Page 1',
          },
          anchors: {
            fileId: 'page-schema-1',
            nodeId: 'body.0',
            fieldKey: 'gatewayFileId',
          },
        },
        {
          id: 'method-1',
          level: 'error',
          code: 'GATEWAY_FILE_REQUIRED',
          message: 'Gateway file is required',
          file: { id: 'page-schema-1', type: 'page', name: 'Page 1' },
          chain: {
            reference: '',
            scope: 'method:handleBatchApprove',
            page: 'Page 1',
          },
          anchors: {
            fileId: 'page-schema-1',
            methodKey: 'handleBatchApprove',
            actionPath: '0',
            fieldKey: 'gatewayFileId',
          },
        },
      ],
    });

    const tabs = createBuiltinSidebarTabs();
    const outlineLabel = tabs.find((tab) => tab.id === 'outline')?.label;
    const contextLabel = tabs.find((tab) => tab.id === 'sidebar-data')?.label;

    render(
      <Sidebar
        tabs={tabs}
        treeNodes={[{ id: 'body.0', type: 'Table', name: '考勤表格' }]}
        pluginContext={
          {
            document: {
              getSchema: () => ({ id: 'page-schema-1', name: 'Page 1', body: [] }),
            },
          } as any
        }
      />,
    );

    expect(screen.getByText(outlineLabel ?? 'Outline').closest('div')).not.toHaveTextContent('1');
    expect(screen.getByText(contextLabel ?? 'Context').closest('div')).not.toHaveTextContent('1');
  });
});
