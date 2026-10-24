import React from 'react';
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { useDiagnosticStore } from '@shenbi/editor-ui';
import { GatewayContextPanel } from './GatewayContextPanel';
import { clearGatewaySidebarState, setGatewaySidebarState } from './gateway-sidebar-state';

afterEach(() => {
  cleanup();
  clearGatewaySidebarState();
  useDiagnosticStore.getState().clearAllDiagnostics();
});

describe('GatewayContextPanel', () => {
  it('shows context without repeating or regrouping the file problem report', () => {
    useDiagnosticStore.getState().replaceFileDiagnostics('api-1', {
      gateway: [
        {
          level: 'error',
          code: 'gateway.nodeConfigRequired',
          messageKey: 'validation.gateway.nodeConfigRequired',
          params: { node: 'query', field: 'tableId' },
          target: { path: '/nodes/0/config/tableId', nodeId: 'query', fieldKey: 'tableId' },
        },
        {
          level: 'error',
          code: 'gateway.metaFieldRequired',
          messageKey: 'validation.gateway.metaFieldRequired',
          params: { field: 'routeUrl' },
          target: { path: '/meta/routeUrl', fieldKey: 'routeUrl' },
        },
      ],
    });

    setGatewaySidebarState({
      fileId: 'api-1',
      documentName: 'demo.api.json',
      nodes: [
        {
          id: 'query',
          position: { x: 0, y: 0 },
          data: {
            kind: 'query',
            label: '元数据查询',
            config: {
              tableId: 'legacy-table',
              queryType: 'get',
            },
          },
        },
      ] as any,
      edges: [],
    });

    render(<GatewayContextPanel />);

    expect(screen.getByText('在线节点上下文')).toBeInTheDocument();
    expect(document.querySelector('.gateway-context__badge')).toBeNull();
    expect(document.querySelector('.gateway-context__group--error')).toBeNull();
    expect(useDiagnosticStore.getState().getFileDiagnostics('api-1')).toHaveLength(2);
  });
});
