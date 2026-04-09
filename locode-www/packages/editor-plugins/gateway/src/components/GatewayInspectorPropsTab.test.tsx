import React from 'react';
import '@testing-library/jest-dom/vitest';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { createGatewayInspectorPropsTab } from './GatewayInspectorPropsTab';
import { clearGatewayInspectorState, setGatewayInspectorState } from './gateway-inspector-state';

afterEach(() => {
  cleanup();
  clearGatewayInspectorState();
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
});
