import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Form, Input } from 'antd';
import { changeLanguage, useCurrentLocale } from '@shenbi/i18n';
import { RendererDocumentProvider } from '@shenbi/editor-core';
import { buildFlowPaletteAssets } from './palette';
import { FLOW_NODE_DEFINITIONS, type FlowCanvasNode } from './types';
import { getFlowNodePresentation } from './node-presentation';
import { workflowLayoutIssueText } from './layout-presentation';
import {
  FLOW_INSTANCE_NODE_STATE_OPTIONS,
  FLOW_INSTANCE_NODE_STATE_CONFIG,
} from './instance/instance-runtime';
import { useRefreshWorkflowFormErrors } from './form-locale';
import { workflowText } from './i18n';
import { FlowNodeConfigPanel } from './flow/FlowNodeConfigPanel';
import { FlowEditor } from './flow/FlowEditor';
import { createDefaultFlowDocument } from './flow-document';

afterEach(async () => {
  cleanup();
  await changeLanguage('zh-CN');
});

describe('workflow presentation locale and authored data', () => {
  it('translates palette metadata and live state labels without changing canonical definitions', async () => {
    const canonical = JSON.stringify(FLOW_NODE_DEFINITIONS);
    const codes = FLOW_INSTANCE_NODE_STATE_OPTIONS.map((option) => option.value);
    await changeLanguage('en-US');
    expect(buildFlowPaletteAssets()[0]?.assets[0]?.name).toBe('Start');
    const englishMacros = buildFlowPaletteAssets()
      .flatMap((group) => group.assets)
      .filter((asset) => asset.sourceType === 'workflow-approve-macro');
    expect(englishMacros.map((asset) => asset.name)).toEqual([
      'Parallel approval (macro)',
      'Sequential approval (macro)',
      'Dynamic approval (macro)',
    ]);
    expect(FLOW_INSTANCE_NODE_STATE_CONFIG.N?.text).toBe('In Progress');
    for (const definition of FLOW_NODE_DEFINITIONS) {
      const display = getFlowNodePresentation(definition);
      expect(display.label).not.toMatch(/[\u3400-\u9fff]/);
      expect(display.description).not.toMatch(/[\u3400-\u9fff]/);
      expect(display.defaultProperties).toBe(definition.defaultProperties);
    }
    const custom = { ...FLOW_NODE_DEFINITIONS[0]!, label: '用户自定义', description: '用户说明' };
    expect(getFlowNodePresentation(custom)).toMatchObject(custom);
    await changeLanguage('zh-CN');
    const chineseMacros = buildFlowPaletteAssets()
      .flatMap((group) => group.assets)
      .filter((asset) => asset.sourceType === 'workflow-approve-macro');
    expect(chineseMacros.map((asset) => asset.name)).toEqual([
      '并行审批（宏）',
      '逐层审批（宏）',
      '动态审批（宏）',
    ]);
    expect(chineseMacros.map((asset) => asset.type)).toEqual(
      englishMacros.map((asset) => asset.type),
    );
    expect(FLOW_INSTANCE_NODE_STATE_CONFIG.N?.text).toBe('办理中');
    expect(FLOW_INSTANCE_NODE_STATE_OPTIONS.map((option) => option.value)).toEqual(codes);
    expect(JSON.stringify(FLOW_NODE_DEFINITIONS)).toBe(canonical);
  });

  it('updates mounted property controls while retaining user labels and emitting no document patch', async () => {
    const node = {
      id: 'task',
      type: 'workflowNode',
      position: { x: 0, y: 0 },
      data: {
        nodeType: 'commonly',
        label: '用户环节',
        properties: { nodeName: '用户环节', nodeCode: 'TASK', nodeType: 'C', optCode: 'NO' },
      },
    } as FlowCanvasNode;
    const before = JSON.stringify(node);
    const patch = vi.fn();
    render(
      <FlowNodeConfigPanel
        selectedNode={node}
        onNodePropertiesChange={patch}
        onEdgePropertiesChange={patch}
      />,
    );
    expect(screen.getByLabelText('节点属性配置')).toBeTruthy();
    await act(() => changeLanguage('en-US'));
    expect(screen.getByLabelText('Node properties')).toBeTruthy();
    expect(screen.getByDisplayValue('用户环节')).toBeTruthy();
    expect(screen.getByText('Interactive operation')).toBeTruthy();
    expect(patch).not.toHaveBeenCalled();
    expect(JSON.stringify(node)).toBe(before);
  });

  it('projects coded layout diagnostics without rewriting the worker result', async () => {
    const issue = {
      code: 'FLOW_LAYOUT_NODE_OVERLAP',
      severity: 'warning' as const,
      nodeIds: ['用户节点'],
      edgeIds: [],
      message: '节点相互重叠。',
    };
    const before = JSON.stringify(issue);
    await changeLanguage('en-US');
    expect(workflowLayoutIssueText(issue)).toBe('Nodes overlap. (用户节点)');
    await changeLanguage('zh-CN');
    expect(workflowLayoutIssueText(issue)).toBe(issue.message);
    expect(JSON.stringify(issue)).toBe(before);
  });

  it('refreshes existing local form errors and retains an unrelated user draft', async () => {
    const submitted = vi.fn();
    function FormHarness() {
      useCurrentLocale();
      const [form] = Form.useForm();
      useRefreshWorkflowFormErrors(form);
      return (
        <Form form={form} onFinish={submitted} initialValues={{ draft: '用户草稿 source English' }}>
          <Form.Item
            name="required"
            rules={[{ required: true, message: workflowText('context.roleFallback') }]}
          >
            <Input aria-label="required" />
          </Form.Item>
          <Form.Item name="draft">
            <Input aria-label="draft" />
          </Form.Item>
          <button type="submit">Submit</button>
        </Form>
      );
    }
    render(<FormHarness />);
    fireEvent.click(screen.getByText('Submit'));
    await screen.findByText('角色');
    await act(() => changeLanguage('en-US'));
    await screen.findByText('Role');
    expect(screen.getByLabelText('draft')).toHaveProperty('value', '用户草稿 source English');
    expect(submitted).not.toHaveBeenCalled();
  });

  it('preserves the mounted workflow document, dirty state, and undo history on locale changes', async () => {
    const initial = createDefaultFlowDocument('locale-preservation', '业务流程 source English');
    const provider = new RendererDocumentProvider({ fileId: initial.id, docType: 'flow' });
    render(<FlowEditor fileId={initial.id} documentSchema={initial} documentContext={provider} />);
    await waitFor(() => expect(provider.getWorkingDocument()).toBeTruthy());
    const before = JSON.stringify(provider.getWorkingDocument());
    const state = provider.getState();
    await act(() => changeLanguage('en-US'));
    expect(JSON.stringify(provider.getWorkingDocument())).toBe(before);
    expect(provider.getState()).toMatchObject({
      isDirty: state.isDirty,
      canUndo: state.canUndo,
      canRedo: state.canRedo,
    });
    await act(() => changeLanguage('zh-CN'));
    expect(JSON.stringify(provider.getWorkingDocument())).toBe(before);
    expect(JSON.stringify(initial)).toContain('业务流程 source English');
  });
});
