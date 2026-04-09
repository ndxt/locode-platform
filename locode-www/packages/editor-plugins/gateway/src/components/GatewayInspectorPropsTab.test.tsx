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
  it('renders document config in the inspector when no gateway node is selected', () => {
    setGatewayInspectorState({
      fileId: 'api-1',
      selectedNode: null,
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
        selection: {},
        editing: {},
      })}</>,
    );

    expect(screen.getByText('接口配置')).toBeInTheDocument();
    expect(screen.getByRole('textbox', { name: 'routeUrl' })).toHaveValue('/orders');
  });
});
