/** @vitest-environment jsdom */
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { PluginContext } from '@shenbi/editor-plugin-api';
import { FlowEditor } from './FlowEditor';
import { RendererDocumentProvider } from '@shenbi/editor-core';
import { createDefaultFlowDocument } from '../flow-document';
import type { FlowDocumentSchema } from '../types';
import { FLOW_HOST_COMMAND_IDS } from '../flow-host-adapter';
import { useMemo, useState } from 'react';
import { backendFormatToFlowDocument } from '../flow-backend-format';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function createPluginContext(execute: ReturnType<typeof vi.fn>): PluginContext {
  return {
    commands: {
      execute,
    },
  } as unknown as PluginContext;
}

describe('FlowEditor', () => {
  it('keeps the authored business title through filename changes and working-document save', async () => {
    const initial = createDefaultFlowDocument('flow-filename-title', 'Business title');
    initial.nodes.splice(1, 0, {
      id: 'task',
      type: 'commonly',
      x: 120,
      y: 260,
      properties: { nodeName: 'Task', nodeCode: 'task', nodeType: 'C', optCode: 'NO' },
    });
    initial.edges = [
      { id: 'to-task', startNodeId: 'start-1', endNodeId: 'task', properties: {} },
      { id: 'to-end', startNodeId: 'task', endNodeId: 'end-1', properties: {} },
    ];
    const provider = new RendererDocumentProvider({ fileId: initial.id, fileType: 'flow' });
    const view = render(
      <FlowEditor
        fileId={initial.id}
        fileName="Stable filename"
        documentSchema={initial}
        documentContext={provider}
      />,
    );
    await waitFor(() =>
      expect(provider.getWorkingDocument()).toMatchObject({
        name: 'Business title',
        attrs: { flowName: 'Business title' },
      }),
    );
    view.rerender(
      <FlowEditor
        fileId={initial.id}
        fileName="Renamed filename"
        documentSchema={initial}
        documentContext={provider}
      />,
    );
    await waitFor(() =>
      expect(provider.getWorkingDocument()).toMatchObject({
        name: 'Business title',
        attrs: { flowName: 'Business title' },
      }),
    );
    await act(async () =>
      provider.replaceWorkingDocument({
        ...initial,
        attrs: { ...initial.attrs, flowDesc: 'Changed description' },
      }),
    );
    await act(async () => provider.save());
    expect(provider.getDocument()).toMatchObject({
      name: 'Business title',
      attrs: { flowName: 'Business title', flowDesc: 'Changed description' },
    });
    const renamedBusiness = {
      ...initial,
      name: 'New business title',
      attrs: { ...initial.attrs, flowName: 'New business title' },
    };
    await act(async () => provider.replaceWorkingDocument(renamedBusiness));
    await act(async () => provider.save());
    expect(provider.getDocument()).toMatchObject({
      name: 'New business title',
      attrs: { flowName: 'New business title' },
    });
  });
  it('retains attrs-only import history when the actual host echoes its native decoded document', async () => {
    const initial = backendFormatToFlowDocument(
      {
        flowCode: 'flow-native-echo',
        flowName: 'Native flow',
        moduleId: 'module-native-echo',
        flowDesc: 'Previous description',
        nodeList: [
          { nodeId: 'start', nodeType: 'A', nodeName: 'Start', x: 120, y: 120 },
          { nodeId: 'task', nodeType: 'C', nodeName: 'Task', x: 120, y: 260 },
          { nodeId: 'end', nodeType: 'F', nodeName: 'End', x: 120, y: 420 },
        ],
        transList: [
          { transId: 'first', startNodeId: 'start', endNodeId: 'task' },
          { transId: 'last', startNodeId: 'task', endNodeId: 'end' },
        ],
      },
      'flow-native-echo',
      'Native flow',
    );
    let provider!: RendererDocumentProvider;
    function HostEcho() {
      const [schema, setSchema] = useState(initial);
      const bridge = useMemo(() => {
        const next = new RendererDocumentProvider({ fileId: 'flow-native-echo', fileType: 'flow' });
        const replace = next.replaceDocument.bind(next);
        next.replaceDocument = (content) => {
          replace(content);
          setSchema(content as FlowDocumentSchema);
        };
        return next;
      }, []);
      provider = bridge;
      return (
        <FlowEditor fileId="flow-native-echo" documentSchema={schema} documentContext={bridge} />
      );
    }
    render(<HostEcho />);
    await waitFor(() =>
      expect(provider.getWorkingDocument()).toMatchObject({
        attrs: { flowDesc: 'Previous description' },
      }),
    );
    // Native decoding omits canonical defaults; the host echoes replacement into documentSchema.
    const imported = {
      ...initial,
      attrs: { ...initial.attrs, flowDesc: 'Imported description', flowClass: 'A' },
    };
    await act(async () => provider.replaceWorkingDocument(imported));
    await waitFor(() => {
      expect(provider.getWorkingDocument()).toMatchObject({
        attrs: { flowDesc: 'Imported description', flowClass: 'A' },
      });
      expect(provider.getState()).toMatchObject({ isDirty: true, canUndo: true, canRedo: false });
    });
    await act(async () => provider.undo());
    await waitFor(() =>
      expect(provider.getWorkingDocument()).toMatchObject({
        attrs: { flowDesc: 'Previous description' },
      }),
    );
    expect(provider.getState()).toMatchObject({ isDirty: false, canRedo: true });
    await act(async () => provider.redo());
    await waitFor(() =>
      expect(provider.getState()).toMatchObject({ isDirty: true, canUndo: true }),
    );
    await act(async () => provider.save());
    expect(provider.getDocument()).toMatchObject({
      attrs: { flowDesc: 'Imported description', flowClass: 'A' },
    });
  });
  it('keeps current context through definition replacement and skips unchanged stage writes on save', async () => {
    const stage = { stageCode: 'current-stage', stageName: 'Current stage', stageOrder: 1 };
    const execute = vi.fn(async (command: string) => {
      if (command === FLOW_HOST_COMMAND_IDS.getModuleContext)
        return { moduleId: 'module-stage-save-test' };
      if (command === FLOW_HOST_COMMAND_IDS.listStages) return [stage];
      return [];
    });
    const fileId = 'flow-current-context-save-test';
    const initial = createDefaultFlowDocument(fileId, 'Current');
    initial.attrs.moduleId = 'module-stage-save-test';
    initial.stages = [stage];
    initial.nodes.splice(1, 0, {
      id: 'task',
      type: 'commonly',
      x: 120,
      y: 260,
      properties: { nodeName: 'Task', nodeCode: 'task', nodeType: 'C', stageCode: 'current-stage' },
    });
    initial.edges = [
      {
        id: 'to-task',
        startNodeId: 'start-1',
        endNodeId: 'task',
        type: 'customLine',
        properties: {},
      },
      { id: 'to-end', startNodeId: 'task', endNodeId: 'end-1', type: 'customLine', properties: {} },
    ];
    const provider = new RendererDocumentProvider({ fileId, fileType: 'flow' });
    const view = render(
      <FlowEditor
        fileId={fileId}
        documentSchema={initial}
        documentContext={provider}
        pluginContext={createPluginContext(execute)}
      />,
    );
    await waitFor(() => expect(provider.getWorkingDocument()).toMatchObject({ stages: [stage] }));
    const before = provider.getWorkingDocument() as FlowDocumentSchema;
    await act(async () =>
      provider.replaceWorkingDocument({
        ...before,
        attrs: { ...before.attrs, flowDesc: 'Imported definition' },
      }),
    );
    await act(async () => provider.undo());
    expect((provider.getDocument() as FlowDocumentSchema).attrs.flowDesc).toBe(
      before.attrs.flowDesc,
    );
    const sessionDocument = provider.getDocument() as FlowDocumentSchema;
    view.unmount();
    const resumed = new RendererDocumentProvider({ fileId, fileType: 'flow' });
    render(
      <FlowEditor
        fileId={fileId}
        documentSchema={sessionDocument}
        documentContext={resumed}
        pluginContext={createPluginContext(execute)}
      />,
    );
    await waitFor(() =>
      expect(resumed.getWorkingDocument()).toMatchObject({
        stages: [stage],
        attrs: { flowDesc: before.attrs.flowDesc },
      }),
    );
    await act(async () => resumed.redo());
    await act(async () => resumed.save());
    expect(resumed.getDocument()).toMatchObject({
      stages: [stage],
      attrs: { flowDesc: 'Imported definition' },
    });
    expect(
      execute.mock.calls.filter(([command]) =>
        /\.(?:create|update|delete)(?:Stage|Role|Variable|Organize)$/.test(command),
      ),
    ).toEqual([]);
    const current = resumed.getWorkingDocument() as FlowDocumentSchema;
    await act(async () =>
      resumed.replaceWorkingDocument({
        ...current,
        stages: [{ ...stage, stageName: 'Intentional stage edit' }],
      }),
    );
    await act(async () => resumed.save());
    expect(execute).toHaveBeenCalledWith(
      FLOW_HOST_COMMAND_IDS.updateStage,
      expect.objectContaining({ stageCode: 'current-stage', stageName: 'Intentional stage edit' }),
    );
  });
  it('keeps host replacements in the live flow history and unsaved lifecycle', async () => {
    const provider = new RendererDocumentProvider({
      fileId: 'flow-version-host',
      fileType: 'flow',
    });
    const initial = createDefaultFlowDocument('flow-version-host', 'Current flow');
    render(
      <FlowEditor
        fileId="flow-version-host"
        fileName="Current flow"
        documentSchema={initial}
        documentContext={provider}
      />,
    );
    await waitFor(() =>
      expect(provider.getWorkingDocument()).toMatchObject({ name: 'Current flow' }),
    );
    const before = provider.getWorkingDocument() as FlowDocumentSchema;
    const replacement = { ...before, attrs: { ...before.attrs, flowDesc: 'Imported history' } };
    await act(async () => provider.replaceWorkingDocument(replacement));
    await waitFor(() => {
      expect((provider.getWorkingDocument() as FlowDocumentSchema).attrs.flowDesc).toBe(
        'Imported history',
      );
      expect(provider.getState()).toMatchObject({ isDirty: true, canUndo: true });
    });
    await act(async () => provider.undo());
    await waitFor(() =>
      expect((provider.getWorkingDocument() as FlowDocumentSchema).attrs.flowDesc).toBe(
        before.attrs.flowDesc,
      ),
    );
    expect((provider.getDocument() as FlowDocumentSchema).attrs.flowDesc).toBe(
      before.attrs.flowDesc,
    );
    expect(provider.getState()).toMatchObject({ isDirty: false, canRedo: true });
    await act(async () => provider.redo());
    await waitFor(() =>
      expect((provider.getWorkingDocument() as FlowDocumentSchema).attrs.flowDesc).toBe(
        'Imported history',
      ),
    );
    expect((provider.getDocument() as FlowDocumentSchema).attrs.flowDesc).toBe('Imported history');
    expect(provider.getState().isDirty).toBe(true);
  });
  it('opens the flow instance list from the canvas floating button', async () => {
    const execute = vi.fn(async () => ({ nodeId: 'flow-node', runtimeId: 'flow-1' }));
    render(
      <FlowEditor
        fileId="flow-node"
        fileName="请假审批.flow.json"
        pluginContext={createPluginContext(execute)}
      />,
    );

    const button = screen.getByRole('button', { name: '流程实例' });
    fireEvent.click(button);

    await waitFor(() => {
      expect(execute).toHaveBeenCalledWith(
        'workbench.openView',
        expect.objectContaining({
          viewId: 'workflow.instances',
          label: '「请假审批」流程实例',
          instanceId: 'flow:flow-1',
          params: {
            flowCode: 'flow-1',
            flowName: '请假审批',
          },
        }),
      );
    });
  });

  it('falls back to the document meta when opening instances without file props', async () => {
    const execute = vi.fn(async () => ({}));
    render(
      <FlowEditor
        documentSchema={{
          id: 'flow-doc',
          name: '报销流程',
          type: 'workflow',
          attrs: {},
          nodes: [],
          edges: [],
        }}
        pluginContext={createPluginContext(execute)}
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: '流程实例' }));

    await waitFor(() => {
      expect(execute).toHaveBeenCalledWith(
        'workbench.openView',
        expect.objectContaining({
          viewId: 'workflow.instances',
          instanceId: 'flow:flow-doc',
          params: {
            flowCode: 'flow-doc',
            flowName: '报销流程',
          },
        }),
      );
    });
  });
});
