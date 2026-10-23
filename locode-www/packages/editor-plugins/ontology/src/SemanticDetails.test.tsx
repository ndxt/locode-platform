import React from 'react';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { ActionDetails, ModelEvidence, PolicyDetails } from './SemanticDetails';
import { lifecycleGraph } from './lifecycle-graph';
import { LifecycleGraph } from './LifecycleGraph';
import { rows } from './model-graph';

const model = JSON.parse(
  readFileSync(
    resolve(
      import.meta.dirname,
      '../../../../../locode-platform-core/src/test/resources/ontology/fixtures/ontology-typical.json',
    ),
    'utf8',
  ),
);

describe('business semantics from the canonical fixture', () => {
  it('shows action conditions and outcomes without inventing an implementation', () => {
    render(<ActionDetails model={model} action={model.actions[1]} />);
    expect(screen.getByText("status == 'draft'")).toBeTruthy();
    expect(screen.getByText(/status → submitted/)).toBeTruthy();
    expect(screen.getByText(/ORDER_APPROVAL/)).toBeTruthy();
    expect(screen.getByText(/规则导入/)).toBeTruthy();
  });
  it('shows an absent association without inferring implementation status or manufacturing an error', () => {
    const action = { ...model.actions[0] };
    delete action.implementation;
    render(<ActionDetails model={model} action={action} />);
    const line = screen.getByText(/实现：/, { exact: false });
    expect(line.textContent).toContain('未绑定实现');
    expect(line.textContent).toContain('模型发布不表示业务可执行');
    expect(line.className).not.toContain('text-red-600');
  });
  it('renders data and property restrictions alongside action permission', () => {
    render(<PolicyDetails policy={model.policies[0]} />);
    expect(screen.getByText(/ORDER_REGION_SCOPE/)).toBeTruthy();
    expect(screen.getByText(/order_viewer、order_manager/)).toBeTruthy();
    expect(screen.getByText(/发现定义、读取数据/)).toBeTruthy();
    expect(screen.getByText(/不代表任何角色均可访问/)).toBeTruthy();
  });
  it('does not turn inferred or absent evidence into approval', () => {
    const view = render(<ModelEvidence model={model} collection="objects" id="orderItem" />);
    expect(screen.getByText(/待确认推断/)).toBeTruthy();
    expect(screen.getByText(/从订单拆分明细行/)).toBeTruthy();
    expect(screen.queryByRole('button')).toBeNull();
    view.rerender(<ModelEvidence model={model} collection="objects" id="missing" />);
    expect(screen.getByText('未记录来源与核验状态')).toBeTruthy();
  });
  it('draws only declared transitions, with enum labels and no mutation', () => {
    const before = JSON.stringify(model);
    const graph = lifecycleGraph(model, model.lifecycles[0]);
    expect(graph.nodes.map((node) => node.data.label)).toEqual([
      '草稿（初始）',
      '待审批',
      '已批准',
      '已驳回',
    ]);
    expect(graph.edges).toHaveLength(3);
    expect(graph.edges[0].label).toBe('提交订单');
    expect(JSON.stringify(model)).toBe(before);
  });
  it('does not resolve ambiguous or cross-object action references', () => {
    const broken = { ...model, actions: [{ id: 'order.submit', target: 'other' }] };
    expect(lifecycleGraph(broken, model.lifecycles[0]).edges[0].data.action).toBeUndefined();
    const duplicated = { ...model, actions: [...rows(model.actions), model.actions[1]] };
    expect(lifecycleGraph(duplicated, model.lifecycles[0]).edges[0].data.action).toBeUndefined();
  });
  it('selects a transition and reveals its actual action conditions', () => {
    render(<LifecycleGraph model={model} lifecycle={model.lifecycles[0]} />);
    fireEvent.change(screen.getByLabelText('状态转换'), { target: { value: 'transition:0:0' } });
    expect(screen.getByText("status == 'draft'")).toBeTruthy();
    expect(screen.getByText(/转换角色：未声明/)).toBeTruthy();
  });
});
