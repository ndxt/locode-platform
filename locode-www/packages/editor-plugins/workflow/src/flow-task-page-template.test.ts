import { describe, expect, it } from 'vitest';
import type { SchemaNode } from '@shenbi/schema';
import { createTaskPageTemplate } from './flow-task-page-template';

function findNode(nodes: SchemaNode | SchemaNode[], id: string): SchemaNode | undefined {
  for (const node of Array.isArray(nodes) ? nodes : [nodes]) {
    if (node.id === id) return node;
    if (Array.isArray(node.children)) {
      const found = findNode(node.children, id);
      if (found) return found;
    }
  }
  return undefined;
}

describe('workflow task page scaffold contract', () => {
  it('requires a real selected submission API and emits native task parameter schemas', () => {
    expect(() => createTaskPageTemplate({ submitGatewayId: ' ' })).toThrow(
      '请选择工作区中的提交 API',
    );
    const template = createTaskPageTemplate({ submitGatewayId: 'selected-api', approvalMode: 'L' });
    expect(template.paramsSchema).toMatchObject({
      nodeInstId: { kind: 'string', required: true },
      flowInstId: { kind: 'string', required: true },
      userCode: { kind: 'string', required: true },
      grantor: { kind: 'string' },
      flowOptId: { kind: 'string' },
      mode: { kind: 'string', enum: ['form', 'view'] },
    });
    const result = findNode(template.body, 'form-item-result')!;
    expect(result.props).toMatchObject({ name: 'approvalResult', required: true });
    expect(findNode(template.body, 'select-result')!.props?.options).toEqual([
      { value: 'agree', label: '同意' },
      { value: 'reject', label: '不同意（按节点策略）' },
      { value: 'toStart', label: '退回发起人' },
    ]);
    expect(JSON.stringify(template)).not.toContain('"gatewayFileId":""');
    expect(template.lifecycle).toBeUndefined();
    expect(template.methods?.loadApprovals).toBeUndefined();
    expect(findNode(template.body, 'task-flow-instance')).toMatchObject({
      component: 'FlowInstanceView',
      props: { flowInstId: '{{ params.flowInstId }}' },
    });
  });

  it('ordinary tasks have remarks and submission, while F adds an optional user picker', () => {
    const ordinary = createTaskPageTemplate({ submitGatewayId: 'task-api', withFlowView: false });
    expect(findNode(ordinary.body, 'task-flow-instance')).toBeUndefined();
    expect(findNode(ordinary.body, 'form-item-opinion')?.props?.name).toBe('remark');
    expect(findNode(ordinary.body, 'form-item-result')).toBeUndefined();
    expect(findNode(ordinary.body, 'form-item-next-approver')).toBeUndefined();
    const dynamic = createTaskPageTemplate({ submitGatewayId: 'approval-api', approvalMode: 'F' });
    expect(findNode(dynamic.body, 'form-item-opinion')?.props?.name).toBe('approvalOpinion');
    expect(findNode(dynamic.body, 'input-next-approver')?.component).toBe('UserPicker');
    expect(findNode(dynamic.body, 'form-item-next-approver')?.props?.required).toBeUndefined();
    const button = findNode(dynamic.body, 'submit-button')!;
    expect(button.children).toBe('提交办理');
    expect(button.props).toMatchObject({
      loading: '{{ state.submitting }}',
      disabled: "{{ params.mode === 'view' || state.submitting }}",
    });
  });
});
