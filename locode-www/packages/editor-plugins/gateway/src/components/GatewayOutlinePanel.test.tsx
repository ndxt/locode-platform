import React from 'react';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { i18n } from '@shenbi/i18n';
import { useDiagnosticStore } from '@shenbi/editor-ui';
import { GatewayOutlinePanel } from './GatewayOutlinePanel';
import { clearGatewaySidebarState, setGatewaySidebarState } from './gateway-sidebar-state';
import { NODE_CONTRACTS, type GatewayNode, type GatewayNodeKind } from '../types';

function node(id: string, kind: GatewayNodeKind, label: string): GatewayNode {
  return { id, type: kind, position: { x: 0, y: 0 }, data: { kind, label, config: {} } };
}

beforeEach(async () => {
  await i18n.changeLanguage('zh-CN');
});

afterEach(() => {
  cleanup();
  clearGatewaySidebarState();
  useDiagnosticStore.getState().clearAllDiagnostics();
});

it('shows every visible problem level in the node badge', () => {
  const fileId = 'mixed-level-api';
  setGatewaySidebarState({ fileId, nodes: [node('query', 'query', 'Query')], edges: [] });
  useDiagnosticStore.getState().replaceFileDiagnostics(fileId, {
    document: (['error', 'warning', 'info'] as const).map((level) => ({
      code: `test.${level}`,
      level,
      messageKey: 'validation.reportText',
      params: { text: `${level} detail` },
      target: { path: '/nodes/0/config/tableId', nodeId: 'query' },
    })),
  });
  render(<GatewayOutlinePanel />);

  const row = screen.getByText('Query').closest('button') as HTMLButtonElement;
  expect(within(row).getByText('3')).toBeInTheDocument();
  expect(row).toHaveAttribute('title', 'error detail');
  expect(useDiagnosticStore.getState().getFileDiagnostics(fileId)).toHaveLength(3);
});

it('counts actual nodes once and groups all nodes by their contract type and color', async () => {
  const select = vi.fn();
  const nodes = [
    node('start', 'start', '开始'),
    node('branch', 'branch', '判断'),
    node('first', 'script', '校验一'),
    node('second', 'script', '校验二'),
    node('orphan', 'script', '未连接校验'),
  ];
  setGatewaySidebarState({
    fileId: 'summary-api',
    nodes,
    edges: [
      { id: 'a', source: 'start', target: 'branch' },
      { id: 'b', source: 'branch', target: 'first' },
      { id: 'c', source: 'first', target: 'branch' },
    ],
    onSelectNode: select,
  });
  render(<GatewayOutlinePanel />);
  const trigger = screen.getByRole('button', { name: '节点统计（5）' });
  expect(trigger).toHaveTextContent('5');
  expect(screen.queryByText('执行大纲')).not.toBeInTheDocument();
  expect(
    within(trigger.closest('.sidebar-search') as HTMLElement).getByRole('textbox', {
      name: '搜索节点名称',
    }),
  ).toBeInTheDocument();
  expect(screen.queryByRole('dialog', { name: '节点统计' })).not.toBeInTheDocument();
  fireEvent.mouseEnter(trigger);
  expect(await screen.findByRole('tooltip', { name: '点击查看节点统计' })).toBeInTheDocument();
  expect(screen.queryByRole('dialog', { name: '节点统计' })).not.toBeInTheDocument();
  fireEvent.mouseLeave(trigger);
  fireEvent.click(trigger);
  const summary = await screen.findByRole('dialog', { name: '节点统计' });
  expect(within(summary).getAllByRole('button', { expanded: false })).toHaveLength(3);
  expect(within(summary).queryByRole('button', { name: '未连接校验' })).not.toBeInTheDocument();
  const scriptHeading = within(summary).getByRole('button', { name: /JS 脚本/ });
  expect(scriptHeading).toHaveTextContent('3');
  expect(within(scriptHeading).getByText('JS 脚本').closest('.ant-tag')).toHaveStyle({
    color: NODE_CONTRACTS.script.color,
  });
  expect(scriptHeading).toHaveAttribute('aria-expanded', 'false');
  expect(scriptHeading.querySelector('.gateway-outline-summary__group svg')).toBeInTheDocument();
  fireEvent.click(scriptHeading);
  expect(scriptHeading).toHaveAttribute('aria-expanded', 'true');
  const orphanRow = within(summary).getByRole('button', { name: '未连接校验' });
  expect(orphanRow.querySelector('svg')).not.toBeInTheDocument();
  fireEvent.click(orphanRow);
  expect(select).toHaveBeenCalledExactlyOnceWith('orphan');
  expect(trigger).toHaveAttribute('aria-expanded', 'false');
  fireEvent.mouseLeave(trigger);
  fireEvent.click(trigger);
  await waitFor(() =>
    expect(
      within(screen.getByRole('dialog', { name: '节点统计' })).getByRole('button', {
        name: /JS 脚本/,
      }),
    ).toHaveAttribute('aria-expanded', 'false'),
  );
  act(() => setGatewaySidebarState({ fileId: 'summary-api', nodes: nodes.slice(0, 2), edges: [] }));
  expect(screen.getByRole('button', { name: '节点统计（2）' })).toHaveTextContent('2');
});

it('closes the summary when switching files and updates translated labels', async () => {
  const nodes = [node('script', 'script', '自定义节点名称')];
  setGatewaySidebarState({ fileId: 'first-api', nodes, edges: [] });
  render(<GatewayOutlinePanel />);
  fireEvent.click(screen.getByRole('button', { name: '节点统计（1）' }));
  expect(await screen.findByRole('dialog', { name: '节点统计' })).toBeInTheDocument();
  await act(() => i18n.changeLanguage('en-US'));
  expect(screen.getByRole('button', { name: 'Node summary (1)' })).toHaveAttribute(
    'aria-expanded',
    'true',
  );
  fireEvent.click(within(screen.getByRole('dialog', { name: 'Node summary' })).getByRole('button'));
  expect(
    within(screen.getByRole('dialog', { name: 'Node summary' })).getByText('自定义节点名称'),
  ).toBeInTheDocument();
  act(() => setGatewaySidebarState({ fileId: 'second-api', nodes: [], edges: [] }));
  expect(screen.getByRole('button', { name: 'Node summary (0)' })).toHaveAttribute(
    'aria-expanded',
    'false',
  );
});

it('searches summary nodes independently, expands matching groups and clears back to collapsed groups', async () => {
  const select = vi.fn();
  setGatewaySidebarState({
    fileId: 'summary-search-api',
    nodes: [
      node('receipt', 'script', 'Receipt Check'),
      node('other', 'script', 'Other Check'),
      node('query', 'sql-query', 'Receipt Query'),
    ],
    edges: [],
    onSelectNode: select,
  });
  render(<GatewayOutlinePanel />);
  const outlineSearch = screen.getByRole('textbox', { name: '搜索节点名称' });
  fireEvent.change(outlineSearch, { target: { value: 'Other' } });
  fireEvent.click(screen.getByRole('button', { name: '节点统计（3）' }));
  const summary = await screen.findByRole('dialog', { name: '节点统计' });
  const summarySearch = screen.getByRole('textbox', { name: '搜索统计节点' });
  fireEvent.change(summarySearch, { target: { value: '  RECEIPT ' } });
  expect(within(summary).getAllByRole('button', { expanded: true })).toHaveLength(2);
  expect(within(summary).getAllByRole('button', { pressed: false })).toHaveLength(2);
  expect(within(summary).queryByRole('button', { name: 'Other Check' })).not.toBeInTheDocument();
  expect(screen.getByRole('button', { name: '节点统计（3）' })).toHaveTextContent('3');
  expect(outlineSearch).toHaveValue('Other');
  fireEvent.change(summarySearch, { target: { value: '不存在' } });
  expect(within(summary).getByText('未找到匹配的节点')).toBeInTheDocument();
  fireEvent.change(summarySearch, { target: { value: '' } });
  expect(within(summary).getAllByRole('button', { expanded: false })).toHaveLength(2);
  fireEvent.change(summarySearch, { target: { value: 'Receipt Query' } });
  fireEvent.click(within(summary).getByRole('button', { name: 'Receipt Query' }));
  expect(select).toHaveBeenCalledExactlyOnceWith('query');
});

it('searches nodes without execution ancestors or duplicate references and restores the tree on clear', async () => {
  const select = vi.fn();
  const nodes = [
    node('start', 'start', 'Start'),
    node('prepare', 'script', 'Prepare'),
    node('receipt', 'script', 'Receipt Query'),
    node('orphan', 'script', 'Receipt Check'),
  ];
  setGatewaySidebarState({
    fileId: 'search-api',
    nodes,
    edges: [
      { id: 'a', source: 'start', target: 'prepare' },
      { id: 'b', source: 'prepare', target: 'receipt' },
      { id: 'c', source: 'receipt', target: 'prepare' },
      { id: 'd', source: 'start', target: 'receipt' },
    ],
    onSelectNode: select,
  });
  render(<GatewayOutlinePanel />);
  const input = screen.getByRole('textbox', { name: '搜索节点名称' });
  fireEvent.change(input, { target: { value: '  RECEIPT ' } });
  expect(screen.getAllByRole('button', { name: /Receipt/ })).toHaveLength(2);
  expect(screen.queryByRole('button', { name: /Prepare/ })).not.toBeInTheDocument();
  expect(screen.getByRole('button', { name: '节点统计（4）' })).toHaveTextContent('4');
  expect(select).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button', { name: /Receipt Query/ }));
  expect(select).toHaveBeenCalledExactlyOnceWith('receipt');
  fireEvent.change(input, { target: { value: '不存在' } });
  expect(screen.getByText('未找到匹配的节点')).toBeInTheDocument();
  fireEvent.change(input, { target: { value: '' } });
  expect(screen.getByRole('button', { name: 'Prepare JS 脚本' })).toBeInTheDocument();
  fireEvent.change(input, { target: { value: 'Receipt' } });
  await act(() => i18n.changeLanguage('en-US'));
  expect(screen.getByRole('textbox', { name: 'Search node names' })).toHaveValue('Receipt');
  act(() => setGatewaySidebarState({ fileId: 'other-api', nodes: [], edges: [] }));
  expect(screen.getByRole('textbox', { name: 'Search node names' })).toHaveValue('');
});
