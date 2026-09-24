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
  it('hides static node diagnostics on context groups', () => {
    useDiagnosticStore.getState().replaceFileDiagnostics('api-1', {
      gateway: [
        {
          id: 'diag-command-enum',
          level: 'error',
          code: 'GW_COMMAND_ENUM_SELECTED_VALUE_MISSING',
          message: '当前选择的数据不存在或无可用数据，请重新选择',
          file: { id: 'api-1', type: 'api', name: 'demo.api.json' } as any,
          anchors: {
            fileId: 'api-1',
            nodeId: 'query',
            fieldKey: 'tableId',
          },
          chain: {
            reference: 'api-1',
            scope: 'gateway',
            page: 'demo.api.json',
          },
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
    expect(useDiagnosticStore.getState().getFileDiagnostics('api-1')).toHaveLength(1);
  });
});
