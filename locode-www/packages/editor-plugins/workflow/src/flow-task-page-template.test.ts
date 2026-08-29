import { describe, expect, it } from 'vitest';
import { createTaskPageTemplate } from './flow-task-page-template';

/* eslint-disable @typescript-eslint/no-explicit-any */

function findById(node: any, id: string): any | undefined {
  if (!node || typeof node !== 'object') return undefined;
  if (node.id === id) return node;
  const children = node.children ?? node.body;
  if (Array.isArray(children)) {
    for (const child of children) {
      const found = findById(child, id);
      if (found) return found;
    }
  }
  return undefined;
}

describe('createTaskPageTemplate（R8：F 自由链"同意并转审"模板）', () => {
  it('默认模板：意见 + 结果 + 单提交按钮，无转审元素', () => {
    const template: any = createTaskPageTemplate();
    expect(findById(template.body[0], 'form-item-remark')).toBeTruthy();
    expect(findById(template.body[0], 'form-item-result')).toBeTruthy();
    expect(findById(template.body[0], 'submit-button')).toBeTruthy();
    expect(findById(template.body[0], 'form-item-next-approver')).toBeUndefined();
    expect(findById(template.body[0], 'transfer-button')).toBeUndefined();
    expect((template.methods as any).submitTransfer).toBeUndefined();
  });

  it('F 自由链模板：追加加签转审人字段与"同意并转审"按钮/方法', () => {
    const template: any = createTaskPageTemplate({ freeChain: true });
    const nextApproverItem = findById(template.body[0], 'form-item-next-approver');
    expect(nextApproverItem).toBeTruthy();
    expect(nextApproverItem.props.name).toBe('nextApprover');
    // E-5 升级：加签转审人用系统选人组件（值为 userCode）
    expect(nextApproverItem.children[0].component).toBe('UserPicker');

    const transferButton: any = findById(template.body[0], 'transfer-button');
    expect(transferButton).toBeTruthy();
    expect(transferButton.props.children).toBe('同意并转审');
    expect(transferButton.events.onClick[0].name).toBe('submitTransfer');

    const submitTransfer: any = (template.methods as any).submitTransfer;
    expect(submitTransfer).toBeTruthy();
    const gateway = submitTransfer.body.find((step: any) => step.type === 'callGateway');
    expect(gateway.data.approvalResult).toBe('agree');
    expect(gateway.data.nextApprover).toBe('{{ values.nextApprover }}');
    expect(gateway.data.approvalOpinion).toBe('{{ values.remark }}');
  });

  it('E-5：审批节点模板追加审批记录区块（state + onMount 拉取 + Table 渲染）', () => {
    const template: any = createTaskPageTemplate({ withApproveRecords: true });
    expect(template.state?.approvalRecords).toEqual({ type: 'array', default: [] });
    expect(template.lifecycle?.onMount?.[0]?.name).toBe('loadApprovals');
    const loadApprovals: any = template.methods.loadApprovals;
    expect(loadApprovals).toBeTruthy();
    const gateway = loadApprovals.body.find((step: any) => step.type === 'callGateway');
    expect(gateway.data.flowInstId).toBe('{{ params.flowInstId }}');
    expect(gateway.onSuccess[0]).toEqual({
      type: 'setState',
      key: 'approvalRecords',
      value: '{{ response }}',
    });
    const table: any = findById(template.body[0], 'approve-records-table');
    expect(table).toBeTruthy();
    expect(table.component).toBe('Table');
    expect(table.props.dataSource).toBe('{{ state.approvalRecords }}');
    expect(table.props.columns.map((column: any) => column.dataIndex)).toEqual([
      'userCode',
      'result',
      'opinion',
      'time',
    ]);
  });

  it('E-5：非审批节点模板不含审批记录区块', () => {
    const template: any = createTaskPageTemplate();
    expect(template.state).toBeUndefined();
    expect(template.lifecycle).toBeUndefined();
    expect((template.methods as any).loadApprovals).toBeUndefined();
    expect(findById(template.body[0], 'approve-records-table')).toBeUndefined();
  });
});
