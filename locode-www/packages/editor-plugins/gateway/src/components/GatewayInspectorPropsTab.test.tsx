import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { formatValidationIssue, Inspector, useDiagnosticStore } from '@shenbi/editor-ui';
import {
  createGatewayInspectorLogicTab,
  createGatewayInspectorPropsTab,
} from './GatewayInspectorPropsTab';
import { clearGatewayInspectorState, setGatewayInspectorState } from './gateway-inspector-state';
import type { GatewayNode } from '../types';

afterEach(() => {
  cleanup();
  clearGatewayInspectorState();
  useDiagnosticStore.getState().clearAllDiagnostics();
});

describe('GatewayInspectorPropsTab', () => {
  function createGatewayNode(
    kind: GatewayNode['data']['kind'],
    config: Record<string, unknown>,
  ): GatewayNode {
    return {
      id: `node-${kind}`,
      type: kind,
      position: { x: 0, y: 0 },
      data: {
        kind,
        label: kind,
        config,
      },
    } as GatewayNode;
  }

  it('将当前接口模块传入创建流程节点的选项命令', async () => {
    const execute = vi.fn(async () => ({ options: [{ value: 'flow-1', label: '审批流程' }] }));
    setGatewayInspectorState({
      fileId: 'api-inspector-flow',
      documentMeta: { moduleId: 'business-approval' },
      selectedNode: createGatewayNode('create-flow', { flowCode: 'flow-1' }),
      onUpdateNodeConfig: vi.fn(),
    });
    render(
      <>
        {createGatewayInspectorPropsTab().render({
          selection: {},
          editing: {},
          environment: { pluginContext: { commands: { execute } } as any },
        })}
      </>,
    );
    await screen.findByRole('option', { name: '审批流程' });
    expect(execute).toHaveBeenCalledWith('locode.flow.listGatewayFlowOptions', {
      fileId: 'api-inspector-flow',
      moduleId: 'business-approval',
    });
  });

  it('未选中 Gateway 节点时在属性栏渲染接口配置', () => {
    setGatewayInspectorState({
      fileId: 'api-1',
      documentMeta: {
        taskType: 'G',
        routeUrl: '/orders',
        requestBodyType: 'obj',
        logLevel: 3,
        exitWhenError: false,
      },
      onDocumentMetaChange: vi.fn(),
    });

    const tab = createGatewayInspectorPropsTab();
    render(
      <>
        {tab.render({
          selection: {
            selectedNode: {
              id: 'node-script',
              component: 'Gateway.Script',
              props: {
                scriptType: 'js',
                scriptText: 'return 1;',
              },
            },
          },
          editing: {},
        })}
      </>,
    );

    expect(screen.getByText('接口配置')).toBeInTheDocument();
    expect(screen.getByRole('textbox', { name: 'routeUrl' })).toHaveValue('/orders');
    expect(screen.queryByRole('textbox', { name: 'scriptText' })).not.toBeInTheDocument();
  });

  it('选中 Gateway 节点时在属性栏渲染节点配置并通过 code 弹窗回写节点属性', async () => {
    const onUpdateNodeConfig = vi.fn();
    setGatewayInspectorState({
      fileId: 'api-1',
      selectedNode: createGatewayNode('script', {
        scriptType: 'js',
        scriptText: 'return 1;',
      }),
      onUpdateNodeConfig,
      documentMeta: {
        taskType: 'G',
        routeUrl: '/orders',
        requestBodyType: 'obj',
        logLevel: 3,
        exitWhenError: false,
      },
      onDocumentMetaChange: vi.fn(),
    });

    const tab = createGatewayInspectorPropsTab();
    render(
      <>
        {tab.render({
          selection: {},
          editing: {},
        })}
      </>,
    );

    const scriptText = screen.getByRole('textbox', { name: 'scriptText' });
    expect(scriptText).toHaveValue('return 1;');
    expect(scriptText).toHaveAttribute('readonly');
    expect(screen.queryByRole('textbox', { name: 'routeUrl' })).not.toBeInTheDocument();

    fireEvent.focus(scriptText);
    expect(screen.getByTestId('monaco-dialog')).toHaveAttribute('data-language', 'javascript');

    fireEvent.change(screen.getByLabelText('monaco-editor'), {
      target: { value: 'return 2;' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'OK' }));

    await waitFor(() => {
      expect(onUpdateNodeConfig).toHaveBeenCalledWith(
        'node-script',
        expect.objectContaining({
          scriptType: 'js',
          scriptText: 'return 2;',
        }),
      );
    });
  });

  it('API 文件未选中节点时仍显示 Gateway 属性和高级 tabs', () => {
    setGatewayInspectorState({
      fileId: 'api-1',
      documentMeta: {
        taskType: 'G',
        routeUrl: '/orders',
        requestBodyType: 'obj',
        logLevel: 3,
        exitWhenError: false,
      },
      onDocumentMetaChange: vi.fn(),
    });

    render(
      <Inspector
        activeFile={{ id: 'api-1', type: 'api' }}
        tabs={[createGatewayInspectorPropsTab(), createGatewayInspectorLogicTab()]}
      />,
    );

    expect(screen.getByText('属性')).toBeInTheDocument();
    expect(screen.getByText('高级')).toBeInTheDocument();
    expect(screen.getByText('接口配置')).toBeInTheDocument();
    expect(screen.getByRole('textbox', { name: 'routeUrl' })).toHaveValue('/orders');
  });

  it('Gateway 高级页只显示节点 props JSON 并回写节点配置', () => {
    const onUpdateNodeConfig = vi.fn();
    setGatewayInspectorState({
      fileId: 'api-1',
      selectedNode: createGatewayNode('script', {
        scriptType: 'js',
        scriptText: 'return 1;',
      }),
      onUpdateNodeConfig,
    });

    const tab = createGatewayInspectorLogicTab();
    render(
      <>
        {tab.render({
          selection: {},
          editing: {},
        })}
      </>,
    );

    expect(screen.queryByText('逻辑条件')).not.toBeInTheDocument();
    const editor = screen.getByLabelText('属性 JSON');
    expect(editor).toHaveValue(
      JSON.stringify(
        {
          scriptType: 'js',
          scriptText: 'return 1;',
          name: 'script',
        },
        null,
        2,
      ),
    );

    fireEvent.change(editor, {
      target: {
        value: JSON.stringify({
          scriptType: 'js',
          scriptText: 'return 2;',
          name: '执行脚本',
        }),
      },
    });
    fireEvent.blur(editor);

    expect(onUpdateNodeConfig).toHaveBeenCalledWith(
      'node-script',
      {
        scriptType: 'js',
        scriptText: 'return 2;',
      },
      { label: '执行脚本' },
    );
  });

  it('接口配置中的枚举下拉显示国际化标签，但回写原始值', () => {
    const onDocumentMetaChange = vi.fn();
    setGatewayInspectorState({
      fileId: 'api-1',
      documentMeta: {
        taskType: 'G',
        routeUrl: '/orders',
        requestBodyType: 'obj',
        logLevel: 1,
        exitWhenError: false,
      },
      onDocumentMetaChange,
    });

    const tab = createGatewayInspectorPropsTab();
    render(
      <>
        {tab.render({
          selection: {},
          editing: {},
        })}
      </>,
    );

    expect(screen.getByRole('option', { name: '错误日志' })).toBeInTheDocument();
    expect(screen.getByRole('option', { name: '信息日志' })).toBeInTheDocument();
    expect(screen.getByRole('option', { name: '调试日志' })).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText('logLevel'), { target: { value: 'number:7' } });

    expect(onDocumentMetaChange).toHaveBeenCalledWith(
      expect.objectContaining({
        logLevel: 7,
      }),
    );
  });

  it('接口配置不显示 Logic JSON 区块', () => {
    setGatewayInspectorState({
      fileId: 'api-1',
      documentMeta: {
        taskType: 'G',
        routeUrl: '/orders',
        requestBodyType: 'obj',
        logLevel: 1,
        exitWhenError: false,
      },
      onDocumentMetaChange: vi.fn(),
    });

    const tab = createGatewayInspectorPropsTab();
    render(
      <>
        {tab.render({
          selection: {},
          editing: {},
        })}
      </>,
    );

    expect(screen.queryByText('LOGIC JSON')).not.toBeInTheDocument();
  });

  it('接口属性仅在对应输入框下显示元信息字段错误，不显示聚合汇总', () => {
    useDiagnosticStore.getState().replaceFileDiagnostics('api-1', {
      gateway: [
        {
          level: 'error',
          code: 'gateway.metaFieldRequired',
          messageKey: 'validation.gateway.metaFieldRequired',
          params: { field: 'routeUrl' },
          target: { path: '/meta/routeUrl', fieldKey: 'routeUrl' },
        },
        {
          level: 'error',
          code: 'gateway.startNodeCount',
          messageKey: 'validation.reportText',
          params: { text: 'interface-wide-problem-only-in-console' },
          target: { path: '/nodes' },
        },
      ],
    });

    setGatewayInspectorState({
      fileId: 'api-1',
      documentMeta: {
        taskType: 'G',
        routeUrl: '',
        requestBodyType: 'obj',
        logLevel: 1,
        exitWhenError: false,
      },
      onDocumentMetaChange: vi.fn(),
    });

    const tab = createGatewayInspectorPropsTab();
    render(
      <>
        {tab.render({
          selection: {},
          editing: {},
        })}
      </>,
    );

    expect(screen.getByTitle('routeUrl')).toHaveTextContent('路由地址 *');
    expect(screen.getByRole('textbox', { name: 'routeUrl' })).toHaveClass('border-red-400/70');

    const issues = useDiagnosticStore.getState().getFileDiagnostics('api-1');
    expect(issues).toHaveLength(2);
    expect(screen.getAllByText(formatValidationIssue(issues[0]!))).toHaveLength(1);
    expect(screen.queryByText('interface-wide-problem-only-in-console')).not.toBeInTheDocument();
  });
});
