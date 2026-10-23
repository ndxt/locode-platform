import React from 'react';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it } from 'vitest';
import { changeLanguage } from '@shenbi/i18n';
import type { SidebarTabRenderContext } from '@shenbi/editor-plugin-api';
import { FlowOutlinePanel } from './FlowOutlinePanel';
import { createDefaultFlowDocument } from '../flow-document';
import { publishFlowDocument } from '../flow-store';

afterEach(cleanup);

it('keeps the plain node count in the search extension up to date without a heading row', async () => {
  await changeLanguage('zh-CN');
  const document = createDefaultFlowDocument('outline-count', '流程统计');
  publishFlowDocument(document.id, document);
  const context = { file: { id: document.id } } as SidebarTabRenderContext;
  render(<FlowOutlinePanel context={context} />);
  const searchBar = screen
    .getByRole('textbox', { name: '搜索节点名称' })
    .closest('.sidebar-search')!;
  expect(screen.queryByText('执行大纲')).not.toBeInTheDocument();
  expect(searchBar.querySelector('.flow-outline__count')).toHaveTextContent(
    String(document.nodes.length),
  );
  expect(searchBar.querySelector('.ant-tag')).not.toBeInTheDocument();
  act(() => publishFlowDocument(document.id, { ...document, nodes: document.nodes.slice(0, 1) }));
  expect(searchBar.querySelector('.flow-outline__count')).toHaveTextContent('1');
  act(() => publishFlowDocument(document.id, { ...document, nodes: [] }));
  expect(searchBar.querySelector('.flow-outline__count')).toHaveTextContent('0');
});

it('filters node names while retaining focus actions and the total count, then clears on file changes', async () => {
  await changeLanguage('zh-CN');
  const original = createDefaultFlowDocument('outline-search', '搜索流程');
  const document = {
    ...original,
    nodes: original.nodes.map((node, index) => ({
      ...node,
      properties: { ...node.properties, nodeName: index === 0 ? 'Receipt Review' : 'Archive' },
    })),
  };
  publishFlowDocument(document.id, document);
  const context = { file: { id: document.id } } as SidebarTabRenderContext;
  const { rerender } = render(<FlowOutlinePanel context={context} />);
  const input = screen.getByRole('textbox', { name: '搜索节点名称' });
  fireEvent.change(input, { target: { value: '  REVIEW ' } });
  const row = screen.getByRole('button', { name: /Receipt Review/ });
  expect(screen.queryByRole('button', { name: /Archive/ })).not.toBeInTheDocument();
  expect(input.closest('.sidebar-search')?.querySelector('.flow-outline__count')).toHaveTextContent(
    String(document.nodes.length),
  );
  fireEvent.click(row);
  expect(row).toHaveAttribute('aria-pressed', 'true');
  fireEvent.change(input, { target: { value: '不存在' } });
  expect(screen.getByText('未找到匹配的节点')).toBeInTheDocument();
  fireEvent.change(input, { target: { value: '' } });
  expect(screen.getAllByRole('button', { pressed: false }).length).toBe(document.nodes.length - 1);
  fireEvent.change(input, { target: { value: 'Review' } });
  const other = createDefaultFlowDocument('outline-other', '其他流程');
  publishFlowDocument(other.id, other);
  rerender(<FlowOutlinePanel context={{ file: { id: other.id } } as SidebarTabRenderContext} />);
  expect(screen.getByRole('textbox', { name: '搜索节点名称' })).toHaveValue('');
});
