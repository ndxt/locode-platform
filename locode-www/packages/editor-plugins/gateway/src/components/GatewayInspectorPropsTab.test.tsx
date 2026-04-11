import React from 'react';
import '@testing-library/jest-dom/vitest';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { useDiagnosticStore } from '@shenbi/editor-ui';
import { createGatewayInspectorPropsTab } from './GatewayInspectorPropsTab';
import { clearGatewayInspectorState, setGatewayInspectorState } from './gateway-inspector-state';

afterEach(() => {
  cleanup();
  clearGatewayInspectorState();
  useDiagnosticStore.getState().clearAllDiagnostics();
});

describe('GatewayInspectorPropsTab', () => {
  it('始终在属性栏渲染接口配置，不切到节点配置', () => {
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
      <>{tab.render({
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
      })}</>,
    );

    expect(screen.getByText('接口配置')).toBeInTheDocument();
    expect(screen.getByRole('textbox', { name: 'routeUrl' })).toHaveValue('/orders');
    expect(screen.queryByRole('textbox', { name: 'scriptText' })).not.toBeInTheDocument();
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
      <>{tab.render({
        selection: {},
        editing: {},
      })}</>,
    );

    expect(screen.getByRole('option', { name: '错误日志' })).toBeInTheDocument();
    expect(screen.getByRole('option', { name: '信息日志' })).toBeInTheDocument();
    expect(screen.getByRole('option', { name: '调试日志' })).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText('logLevel'), { target: { value: 'number:7' } });

    expect(onDocumentMetaChange).toHaveBeenCalledWith(expect.objectContaining({
      logLevel: 7,
    }));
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
      <>{tab.render({
        selection: {},
        editing: {},
      })}</>,
    );

    expect(screen.queryByText('LOGIC JSON')).not.toBeInTheDocument();
  });

  it('接口级真实诊断会落到具体字段，并显示必填星号与错误文案', () => {
    useDiagnosticStore.getState().replaceFileDiagnostics('api-1', {
      gateway: [{
        id: 'diag-route-url',
        level: 'error',
        code: 'GW_META_ROUTE_REQUIRED',
        message: 'HTTP 接口必须配置路由地址',
        file: { id: 'api-1', name: 'demo.api.json' },
        anchors: {
          fileId: 'api-1',
          fieldKey: 'routeUrl',
        },
      }],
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
      <>{tab.render({
        selection: {},
        editing: {},
      })}</>,
    );

    expect(screen.getByTitle('routeUrl')).toHaveTextContent('路由地址 *');
    expect(screen.getByRole('textbox', { name: 'routeUrl' })).toHaveClass('border-red-400/70');
    expect(screen.getByText('HTTP 接口必须配置路由地址')).toBeInTheDocument();
  });
});
