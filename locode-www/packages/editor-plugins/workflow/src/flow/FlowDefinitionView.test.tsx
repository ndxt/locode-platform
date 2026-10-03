import React from 'react';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { WorkflowLayoutResult } from '@shenbi/workflow-layout';
import { requestFlowLayout } from '../flow-layout-client';
import type { FlowDocumentSchema } from '../types';
import { FlowDefinitionView } from './FlowDefinitionView';

vi.mock('../flow-layout-client', () => ({ requestFlowLayout: vi.fn() }));

const document: FlowDocumentSchema = {
  id: 'historical-flow',
  name: '历史流程',
  type: 'workflow-flow',
  attrs: {},
  nodes: [
    {
      id: 'business',
      type: 'commonly',
      x: 100,
      y: 100,
      properties: { nodeName: '历史业务', nodeType: 'C' },
    },
    { id: 'end', type: 'end', x: 100, y: 240, properties: { nodeName: '结束' } },
  ],
  edges: [{ id: 'legacy-edge', startNodeId: 'business', endNodeId: 'end', properties: {} }],
};

afterEach(() => {
  cleanup();
  vi.resetAllMocks();
  vi.unstubAllGlobals();
});

describe('FlowDefinitionView isolated browsing', () => {
  it('disposes a previous snapshot before a late local display routing result arrives', async () => {
    const pending: Array<{
      signal: AbortSignal;
      resolve: (result: WorkflowLayoutResult<FlowDocumentSchema>) => void;
    }> = [];
    vi.mocked(requestFlowLayout).mockImplementation(
      (_document, options) =>
        new Promise((resolve) => {
          pending.push({ signal: options.signal!, resolve });
        }),
    );
    const before = JSON.stringify(document);
    const { rerender } = render(<FlowDefinitionView document={document} />);
    await waitFor(() => expect(pending).toHaveLength(1));
    const second = {
      ...document,
      nodes: document.nodes.map((node) => ({ ...node, x: node.x + 200 })),
    };
    rerender(<FlowDefinitionView document={second} />);
    await waitFor(() => expect(pending).toHaveLength(2));
    expect(pending[0]!.signal.aborted).toBe(true);
    const node = await screen.findByTestId('rf__node-business');
    expect(node.style.transform).toContain('300px');
    await act(async () =>
      pending[0]!.resolve({
        document: { ...document, nodes: document.nodes.map((item) => ({ ...item, x: 900 })) },
      } as WorkflowLayoutResult<FlowDocumentSchema>),
    );
    expect(node.style.transform).toContain('300px');
    expect(JSON.stringify(document)).toBe(before);
  });

  it('keeps editing keys inside the viewer and never loads business context or changes the source', async () => {
    vi.mocked(requestFlowLayout).mockImplementation(() => new Promise(() => {}));
    const fetch = vi.fn();
    vi.stubGlobal('fetch', fetch);
    const outerKeyHandler = vi.fn();
    window.addEventListener('keydown', outerKeyHandler);
    const before = JSON.stringify(document);
    try {
      const { container } = render(<FlowDefinitionView document={document} />);
      const view = screen.getByLabelText('流程定义只读浏览');
      const node = await screen.findByTestId('rf__node-business');
      fireEvent.click(node);
      fireEvent.keyDown(view, { key: 'Delete', code: 'Delete' });
      const saveKey = new KeyboardEvent('keydown', {
        key: 's',
        ctrlKey: true,
        bubbles: true,
        cancelable: true,
      });
      fireEvent(view, saveKey);
      expect(saveKey.defaultPrevented).toBe(true);
      expect(outerKeyHandler).not.toHaveBeenCalled();
      expect(node).not.toHaveClass('draggable');
      expect(container.querySelector('.flow-node')).toBeInTheDocument();
      expect(container.querySelector('.flow-node__port-dragger')).not.toBeInTheDocument();
      expect(screen.getByLabelText('流程只读属性')).toHaveTextContent('历史业务');
      expect(fetch).not.toHaveBeenCalled();
      expect(JSON.stringify(document)).toBe(before);
    } finally {
      window.removeEventListener('keydown', outerKeyHandler);
    }
  });
});
