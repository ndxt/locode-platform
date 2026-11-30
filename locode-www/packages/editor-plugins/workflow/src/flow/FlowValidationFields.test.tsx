import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { formatValidationIssue, useDiagnosticStore } from '@shenbi/editor-ui';
import { validateWorkflow } from '@shenbi/schema';
import { FlowPropsPanel } from '../components/FlowPropsPanel';
import { FlowBusinessField, FlowBusinessOptionsProvider } from '../components/FlowBusinessField';
import { FlowDeadlineField } from '../components/FlowDeadlineField';
import { createDefaultFlowDocument, flowDocumentToGraph } from '../flow-document';
import { clearFlowInspectorState, setFlowInspectorState } from '../flow-store';
import { FlowNodeConfigPanel } from './FlowNodeConfigPanel';

afterEach(() => {
  cleanup();
  clearFlowInspectorState();
  useDiagnosticStore.getState().clearAllDiagnostics();
});

describe('workflow property diagnostics', () => {
  it('shows node field messages from the report once, with no node summary or local validation', () => {
    const document = createDefaultFlowDocument('node-fields');
    document.nodes.push({
      id: 'task',
      type: 'commonly',
      x: 400,
      y: 200,
      properties: { optType: 'C' },
    });
    const selectedNode = flowDocumentToGraph(document).nodes.find((node) => node.id === 'task')!;
    const { container } = render(
      <FlowNodeConfigPanel
        fileId={document.id}
        document={document}
        selectedNode={selectedNode}
        onNodePropertiesChange={vi.fn()}
        onEdgePropertiesChange={vi.fn()}
        variant="inspector"
      />,
    );
    expect(container.querySelector('.flow-config__field-error')).toBeNull();
    const issues = validateWorkflow(document);
    act(() =>
      useDiagnosticStore.getState().replaceFileDiagnostics(document.id, { document: issues }),
    );
    for (const field of ['optCode', 'roleType']) {
      const issue = issues.find(
        (item) => item.target.nodeId === 'task' && item.target.fieldKey === field,
      )!;
      expect(screen.getAllByText(formatValidationIssue(issue))).toHaveLength(1);
      expect(
        screen.getByText(formatValidationIssue(issue)).closest('.flow-config__field'),
      ).not.toBeNull();
    }
    expect(container.querySelector('.flow-config__issues')).toBeNull();
    expect(useDiagnosticStore.getState().getFileDiagnostics(document.id)).toHaveLength(
      issues.length,
    );
  });

  it('keeps workflow property errors below their fields and clears the module error after selection', async () => {
    const document = createDefaultFlowDocument('workflow-fields');
    document.attrs.expireOpt = 'A';
    const issues = validateWorkflow(document);
    const moduleIssue = issues.find((item) => item.target.path === '/attrs/moduleId')!;
    const onAttrsChange = vi.fn<(patch: Record<string, unknown>) => void>();
    const request = vi.fn().mockResolvedValue([{ moduleId: 'inventory', moduleName: 'Inventory' }]);
    useDiagnosticStore.getState().replaceFileDiagnostics(document.id, { document: issues });
    setFlowInspectorState({ fileId: document.id, mode: 'definition', document, onAttrsChange });
    const { container } = render(
      <FlowPropsPanel pluginContext={{ backend: { applicationId: 'test-app', request } }} />,
    );
    const option = await screen.findByRole('option', { name: 'Inventory' });
    const select = option.closest('select')!;
    const moduleError = formatValidationIssue(moduleIssue);
    expect(select.value).toBe('');
    expect(select.selectedOptions[0]?.value).toBe('');
    expect(select.getAttribute('aria-invalid')).toBe('true');
    expect(screen.getByText(moduleError).parentElement).toBe(select.parentElement);
    for (const issue of issues.filter((item) => item.target.path.startsWith('/attrs/'))) {
      expect(screen.getAllByText(formatValidationIssue(issue))).toHaveLength(1);
      expect(
        screen.getByText(formatValidationIssue(issue)).closest('.flow-config__field'),
      ).not.toBeNull();
    }
    expect(container.querySelector('.flow-config__issues')).toBeNull();

    fireEvent.change(select, { target: { value: 'inventory' } });
    expect(onAttrsChange).toHaveBeenCalledExactlyOnceWith({ moduleId: 'inventory' });
    const [patch] = onAttrsChange.mock.calls[0]!;
    const updated = { ...document, attrs: { ...document.attrs, ...patch } };
    act(() => {
      setFlowInspectorState({
        fileId: document.id,
        mode: 'definition',
        document: updated,
        onAttrsChange,
      });
      useDiagnosticStore.getState().replaceFileDiagnostics(document.id, {
        document: validateWorkflow(updated),
      });
    });
    expect(select.value).toBe('inventory');
    expect(select.getAttribute('aria-invalid')).toBe('false');
    expect(screen.queryByText(moduleError)).toBeNull();
  });

  it.each(['parallel', 'branch'] as const)(
    'keeps %s transition errors on their condition input without a summary',
    (type) => {
      const document = createDefaultFlowDocument(`edge-fields-${type}`);
      document.nodes.push({ id: 'router', type, x: 200, y: 200, properties: {} });
      document.edges = [
        { id: 'into-router', startNodeId: 'start-1', endNodeId: 'router', properties: {} },
        { id: 'out', startNodeId: 'router', endNodeId: 'end-1', properties: {} },
      ];
      const issues = validateWorkflow(document);
      useDiagnosticStore.getState().replaceFileDiagnostics(document.id, { document: issues });
      const graph = flowDocumentToGraph(document);
      const { container } = render(
        <FlowNodeConfigPanel
          fileId={document.id}
          document={document}
          {...(type === 'branch'
            ? { selectedNode: graph.nodes.find((node) => node.id === 'router')! }
            : { selectedEdge: graph.edges.find((edge) => edge.id === 'out')! })}
          onNodePropertiesChange={vi.fn()}
          onEdgePropertiesChange={vi.fn()}
          variant="inspector"
        />,
      );
      const issue = issues.find((item) => item.target.edgeId === 'out')!;
      expect(screen.getAllByText(formatValidationIssue(issue))).toHaveLength(1);
      expect(
        screen.getByText(formatValidationIssue(issue)).closest('.flow-config__field'),
      ).not.toBeNull();
      expect(container.querySelector('.flow-config__issues')).toBeNull();
    },
  );

  it('does not invent deadline errors when no report field error is supplied', () => {
    const values = { limitType: 'F', inheritType: '2', expireOpt: 'A' };
    const { container, rerender } = render(
      <FlowDeadlineField values={values} showLimitType showInherit onChange={vi.fn()} />,
    );
    expect(container.querySelector('.flow-config__field-error')).toBeNull();
    rerender(
      <FlowDeadlineField
        values={values}
        showLimitType
        showInherit
        fieldError={(field) => (field === 'timeLimit' ? 'Report time limit message' : undefined)}
        onChange={vi.fn()}
      />,
    );
    expect(container.querySelectorAll('.flow-config__field-error')).toHaveLength(1);
    expect(screen.getByText('Report time limit message')).toBeTruthy();
  });

  it('does not diagnose a business reference from the available options', () => {
    const { container } = render(
      <FlowBusinessOptionsProvider
        pluginContext={{
          filesystem: {
            queryFileOptions: () => [{ rawValue: 'local', remoteId: 'known', label: 'Known' }],
          },
        }}
      >
        <FlowBusinessField source="api" value="external-reference" onChange={vi.fn()} />
      </FlowBusinessOptionsProvider>,
    );
    expect(container.querySelector('.flow-config__field-error')).toBeNull();
  });
});
