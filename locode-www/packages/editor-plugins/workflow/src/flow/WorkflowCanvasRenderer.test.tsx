/** @vitest-environment jsdom */
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { RendererDocumentProvider } from '@shenbi/editor-core';
import type {
  CanvasRendererHostRuntime,
  CanvasRendererRenderContext,
} from '@shenbi/editor-plugin-api';
import { validateWorkflow } from '@shenbi/schema';
import { backendFormatToFlowDocument } from '../flow-backend-format';
import { createDefaultFlowDocument, normalizeFlowDocument } from '../flow-document';
import { WorkflowCanvasRenderer } from './WorkflowCanvasRenderer';

afterEach(cleanup);

describe('workflow document presentation', () => {
  it('keeps empty graphs and missing node values in the existing working document', () => {
    const empty = createDefaultFlowDocument('empty');
    empty.nodes = [];
    empty.name = '';
    expect(normalizeFlowDocument(empty).name).toBe('');
    expect(normalizeFlowDocument(empty).nodes).toEqual([]);
    const missing = normalizeFlowDocument({
      ...empty,
      nodes: [{ type: 'commonly', properties: {} }],
    });
    expect(missing.nodes[0].id).toBeUndefined();
    expect(missing.nodes[0].properties).toEqual({});
  });

  it('edits and saves an unrenderable node in JSON without replacing its kind or hiding its report', async () => {
    const content = backendFormatToFlowDocument({
      nodeList: [{ nodeId: 'n', nodeType: 'UNKNOWN' }],
      transList: [],
    });
    const original = structuredClone(content);
    const provider = new RendererDocumentProvider({ fileId: content.id, fileType: 'flow' });
    const onRuntimeReady = vi.fn<(runtime: CanvasRendererHostRuntime | null) => void>();
    const context = {
      content,
      file: { id: content.id, name: content.name, type: 'flow' },
      surface: {},
      environment: {},
      canvasHost: { interaction: { onRuntimeReady } },
      document: provider,
    } as CanvasRendererRenderContext;
    render(<WorkflowCanvasRenderer context={context} />);
    const textarea = screen.getByRole('textbox');
    expect(JSON.parse((textarea as HTMLTextAreaElement).value)).toEqual(original);
    const issues = validateWorkflow(content);
    expect(issues.some((issue) => issue.target.path === '/nodes/0/type')).toBe(true);
    expect(onRuntimeReady.mock.calls.at(-1)?.[0]?.revealDiagnostic?.(issues[0]!)).toBe(
      'unsupported',
    );
    const changed = { ...content, attrs: { ...content.attrs, flowDesc: 'Kept unknown node' } };
    fireEvent.change(textarea, { target: { value: JSON.stringify(changed) } });
    await waitFor(() => expect(provider.getWorkingDocument()).toEqual(changed));
    await act(async () => provider.save());
    expect(provider.getDocument()).toEqual(changed);
    expect(content).toEqual(original);
  });
});
