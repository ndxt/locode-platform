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
});
