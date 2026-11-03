/** @vitest-environment jsdom */
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type {
  CanvasRendererHostRuntime,
  CanvasRendererRenderContext,
  PluginContext,
} from '@shenbi/editor-plugin-api';
import { FlowEditor } from './FlowEditor';
import { RendererDocumentProvider } from '@shenbi/editor-core';
import { createDefaultFlowDocument } from '../flow-document';
import type { FlowDocumentSchema } from '../types';
import { FLOW_HOST_COMMAND_IDS } from '../flow-host-adapter';
import { useEffect, useMemo, useState } from 'react';
import { backendFormatToFlowDocument, flowDocumentToBackendFormat } from '../flow-backend-format';
import { bindWorkflowFlowSaveIntent } from '@shenbi/schema';
import { getFlowInspectorState } from '../flow-store';
import { setFlowContextSnapshot } from './flow-context-data';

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
  it('uses the host saved state after saving while this flow tab was inactive', async () => {
    const initial = createDefaultFlowDocument('flow-save-while-inactive', 'Inactive save');
    const provider = new RendererDocumentProvider({ fileId: initial.id, docType: 'flow' });
    const app = render(
      <FlowEditor
        fileId={initial.id}
        documentSchema={initial}
        documentContext={provider}
        isDirty={false}
      />,
    );
    await waitFor(() => expect(provider.getWorkingDocument()).toMatchObject({ id: initial.id }));
    await act(async () =>
      provider.replaceWorkingDocument({
        ...(provider.getWorkingDocument() as FlowDocumentSchema),
        attrs: { ...initial.attrs, flowDesc: 'Saved while inactive' },
      }),
    );
    await act(async () => provider.save());
    const saved = structuredClone(provider.getDocument()!) as FlowDocumentSchema;
    expect(provider.getState().isDirty).toBe(true);
    app.unmount();
    const resumed = new RendererDocumentProvider({
      fileId: initial.id,
      docType: 'flow',
      initialContent: saved,
    });
    const markDirty = vi.spyOn(resumed, 'markDirty');
    render(
      <FlowEditor
        fileId={initial.id}
        documentSchema={saved}
        documentContext={resumed}
        isDirty={false}
      />,
    );
    await waitFor(() =>
      expect(resumed.getWorkingDocument()).toMatchObject({
        attrs: { flowDesc: 'Saved while inactive' },
      }),
    );
    expect(resumed.getState().isDirty).toBe(false);
    expect(markDirty.mock.calls.some(([dirty]) => dirty)).toBe(false);
    expect(resumed.getState().canUndo).toBe(true);
    act(() => resumed.undo());
    expect(resumed.getState().isDirty).toBe(true);
    act(() => resumed.redo());
    expect(resumed.getState().isDirty).toBe(false);
  });

  it('adopts external saved content before confirming its history baseline', async () => {
    const initial = createDefaultFlowDocument('flow-external-saved-body', 'External saved flow');
    const provider = new RendererDocumentProvider({
      fileId: initial.id,
      docType: 'flow',
      initialContent: initial,
    });
    const markDirty = vi.spyOn(provider, 'markDirty');
    function Host({ content }: { content: FlowDocumentSchema }) {
      useEffect(() => {
        provider.notifySaved(content);
      }, [content]);
      return <FlowEditor fileId={initial.id} documentSchema={content} documentContext={provider} />;
    }
    const app = render(<Host content={initial} />);
    await waitFor(() => expect(provider.getWorkingDocument()).toMatchObject({ id: initial.id }));
    markDirty.mockClear();
    const server = { ...initial, attrs: { ...initial.attrs, flowDesc: 'Selected server content' } };
    act(() => {
      provider.replaceDocument(server);
      app.rerender(<Host content={server} />);
    });
    expect(provider.getWorkingDocument()).toMatchObject({
      attrs: { flowDesc: 'Selected server content' },
    });
    expect(provider.getState().isDirty).toBe(false);
    expect(markDirty.mock.calls.some(([dirty]) => dirty)).toBe(false);
  });

  it('keeps module context broadcasts scoped to the current flow module', async () => {
    const initial = createDefaultFlowDocument('flow-context-scope', 'Scoped flow');
    initial.attrs.moduleId = 'module-context-scope';
    const ownRoles = [{ roleCode: 'own-role', roleName: 'Own role' }];
    const execute = vi.fn(async (command: string) => {
      if (command === FLOW_HOST_COMMAND_IDS.getModuleContext)
        return { moduleId: initial.attrs.moduleId };
      if (command === FLOW_HOST_COMMAND_IDS.listRoles) return ownRoles;
      return [];
    });
    const provider = new RendererDocumentProvider({ fileId: initial.id, docType: 'flow' });
    render(
      <FlowEditor
        fileId={initial.id}
        documentSchema={initial}
        documentContext={provider}
        pluginContext={createPluginContext(execute)}
      />,
    );
    await waitFor(() => expect(provider.getWorkingDocument()).toMatchObject({ roles: ownRoles }));
    const before = structuredClone(provider.getWorkingDocument());
    act(() =>
      setFlowContextSnapshot('another-module', {
        variables: [],
        stages: [],
        roles: [{ roleCode: 'other-role', roleName: 'Other role' }],
        organizes: [],
      }),
    );
    expect(provider.getWorkingDocument()).toEqual(before);
    expect(provider.getState().isDirty).toBe(false);
  });

  it('does not restore an older body after stage synchronization finishes', async () => {
    const initial = createDefaultFlowDocument('flow-pending-save-replacement', 'Pending save');
    initial.attrs.moduleId = 'module-pending-save-replacement';
    initial.stages = [{ stageCode: 'review', stageName: 'Review', stageOrder: 1 }];
    let release!: (value: unknown) => void;
    let holdStageRead = false;
    const execute = vi.fn(async (command: string) => {
      if (command === FLOW_HOST_COMMAND_IDS.getModuleContext)
        return { moduleId: initial.attrs.moduleId };
      if (command === FLOW_HOST_COMMAND_IDS.listStages) {
        if (holdStageRead)
          return new Promise((resolve) => {
            release = resolve;
          });
        return initial.stages;
      }
      return [];
    });
    const provider = new RendererDocumentProvider({ fileId: initial.id, docType: 'flow' });
    const pluginContext = createPluginContext(execute);
    const view = render(
      <FlowEditor
        fileId={initial.id}
        documentSchema={initial}
        documentContext={provider}
        pluginContext={pluginContext}
      />,
    );
    await waitFor(() =>
      expect(provider.getWorkingDocument()).toMatchObject({ stages: initial.stages }),
    );
    await act(async () =>
      provider.replaceWorkingDocument({
        ...(provider.getWorkingDocument() as FlowDocumentSchema),
        attrs: { ...initial.attrs, flowDesc: 'Before save' },
      }),
    );
    holdStageRead = true;
    let pendingSave!: Promise<void>;
    act(() => {
      pendingSave = provider.save();
    });
    await waitFor(() => expect(release).toBeTypeOf('function'));
    const server = { ...initial, attrs: { ...initial.attrs, flowDesc: 'Selected server content' } };
    provider.replaceDocument(server);
    view.rerender(
      <FlowEditor
        fileId={initial.id}
        documentSchema={server}
        documentContext={provider}
        pluginContext={pluginContext}
      />,
    );
    await waitFor(() =>
      expect(provider.getWorkingDocument()).toMatchObject({ attrs: server.attrs }),
    );
    await act(async () => {
      release(initial.stages);
      await pendingSave;
    });
    expect(provider.getDocument()).toMatchObject({ attrs: server.attrs });
    expect(provider.getWorkingDocument()).toMatchObject({ attrs: server.attrs });
  });

  it('preserves native flow identity through editing and publication save when workspace file identity differs', async () => {
    const fileId = 'workspace-entry-id';
    const initial = createDefaultFlowDocument('native-flow-code', 'Imported workflow');
    initial.attrs = { ...initial.attrs, flowCode: initial.id, moduleId: 'target-module' };
    const provider = new RendererDocumentProvider({ fileId, docType: 'flow' });
    render(
      <FlowEditor
        fileId={fileId}
        fileName="Imported workflow.flow.json"
        documentSchema={initial}
        documentContext={provider}
      />,
    );
    await waitFor(() =>
      expect(provider.getWorkingDocument()).toMatchObject({
        id: initial.id,
        attrs: { flowCode: initial.id },
      }),
    );
    expect(getFlowInspectorState().fileId).toBe(fileId);
    const working = provider.getWorkingDocument() as FlowDocumentSchema;
    await act(async () =>
      provider.replaceWorkingDocument({
        ...working,
        attrs: { ...working.attrs, flowDesc: 'Edited before publication' },
      }),
    );
    await act(async () => provider.save());
    const saved = provider.getDocument() as FlowDocumentSchema;
    expect(saved).toMatchObject({
      id: initial.id,
      attrs: { flowCode: initial.id, flowDesc: 'Edited before publication' },
    });
    expect(provider.getState().isDirty).toBe(true);
    act(() => provider.notifySaved(structuredClone(saved)));
    expect(provider.getState().isDirty).toBe(false);
    await act(async () =>
      provider.replaceWorkingDocument({
        ...saved,
        attrs: { ...saved.attrs, flowDesc: 'New edit during save' },
      }),
    );
    act(() => provider.notifySaved(structuredClone(saved)));
    expect(provider.getState().isDirty).toBe(true);
    expect(provider.getWorkingDocument()).toMatchObject({
      attrs: { flowDesc: 'New edit during save' },
    });
    // The publisher saves the working draft through this same strict native writer boundary.
    const bound = bindWorkflowFlowSaveIntent(saved, { id: initial.id, moduleId: 'target-module' });
    expect(flowDocumentToBackendFormat(bound as unknown as FlowDocumentSchema).attrs).toMatchObject(
      { flowCode: initial.id },
    );
    expect(() =>
      bindWorkflowFlowSaveIntent(
        { ...saved, attrs: { ...saved.attrs, flowCode: 'conflicting-flow-code' } },
        { id: initial.id },
      ),
    ).toThrow(/FLOW_INTENT_CONFLICT \/attrs\/flowCode/);
  });

  it('keeps the workspace identity fallback for a new flow without authored content', async () => {
    const fileId = 'new-flow-file';
    const provider = new RendererDocumentProvider({ fileId, docType: 'flow' });
    render(
      <FlowEditor fileId={fileId} fileName="New workflow.flow.json" documentContext={provider} />,
    );
    await waitFor(() => expect(provider.getWorkingDocument()).toMatchObject({ id: fileId }));
    await act(async () => provider.save());
    expect(bindWorkflowFlowSaveIntent(provider.getDocument(), { id: fileId })).toMatchObject({
      id: fileId,
      attrs: { flowCode: fileId },
    });
  });
  it('keeps the host runtime through context rerenders and reveals diagnostics without modifying content', async () => {
    const initial = createDefaultFlowDocument('locate-draft', 'Locate draft');
    initial.nodes.push({
      id: 'isolated-task',
      type: 'commonly',
      x: 420,
      y: 260,
      properties: { nodeType: 'C', nodeName: 'Isolated task' },
    });
    const original = structuredClone(initial);
    const provider = new RendererDocumentProvider({ fileId: initial.id, docType: 'flow' });
    const requestInspectorTab = vi.fn();
    let runtime: CanvasRendererHostRuntime | null = null;
    const onCanvasRuntimeReady = vi.fn((value: CanvasRendererHostRuntime | null) => {
      runtime = value;
    });
    const context = {
      file: { id: initial.id, name: initial.name, type: 'flow' },
      environment: {},
      surface: {},
      canvasHost: { interaction: { requestInspectorTab } },
    } as unknown as CanvasRendererRenderContext;
    const view = render(
      <FlowEditor
        fileId={initial.id}
        documentSchema={initial}
        documentContext={provider}
        renderContext={context}
        onCanvasRuntimeReady={onCanvasRuntimeReady}
      />,
    );
    await waitFor(() => expect(runtime?.revealDiagnostic).toBeTypeOf('function'));
    const registeredRuntime = runtime;
    const registrationCount = onCanvasRuntimeReady.mock.calls.length;
    // AppShell creates a fresh context when a runtime registration updates its state.
    view.rerender(
      <FlowEditor
        fileId={initial.id}
        documentSchema={initial}
        documentContext={provider}
        renderContext={{ ...context }}
        onCanvasRuntimeReady={onCanvasRuntimeReady}
      />,
    );
    expect(onCanvasRuntimeReady).toHaveBeenCalledTimes(registrationCount);
    expect(runtime).toBe(registeredRuntime);
    const beforeReveal = structuredClone(provider.getWorkingDocument());
    await act(async () => {
      expect(
        await runtime!.revealDiagnostic!({
          code: 'FLOW_REQUIRED_PROPERTY',
          level: 'error',
          messageKey: 'validation.workflow.required',
          target: {
            path: '/nodes/2/properties/optCode',
            nodeId: 'isolated-task',
            fieldKey: 'optCode',
          },
        }),
      ).toBe('revealed');
    });
    expect(requestInspectorTab).toHaveBeenCalledWith('flow.props');
    await waitFor(() => expect(getFlowInspectorState().selectedNode?.id).toBe('isolated-task'));
    expect(provider.getWorkingDocument()).toEqual(beforeReveal);
    expect(initial).toEqual(original);
  });

  it('saves an incomplete definition without using diagnostics as a gate', async () => {
    const initial = createDefaultFlowDocument('unfinished', 'Unfinished draft');
    initial.edges = [];
    const provider = new RendererDocumentProvider({ fileId: initial.id, docType: 'flow' });
    render(<FlowEditor fileId={initial.id} documentSchema={initial} documentContext={provider} />);
    await waitFor(() => expect(provider.getWorkingDocument()).toMatchObject({ id: initial.id }));
    await expect(act(async () => provider.save())).resolves.toBeUndefined();
    expect(provider.getDocument()).toMatchObject({ id: initial.id, edges: [] });
  });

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
    const provider = new RendererDocumentProvider({ fileId: initial.id, docType: 'flow' });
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
        const next = new RendererDocumentProvider({ fileId: 'flow-native-echo', docType: 'flow' });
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
    const provider = new RendererDocumentProvider({ fileId, docType: 'flow' });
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
    const resumed = new RendererDocumentProvider({ fileId, docType: 'flow' });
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
      docType: 'flow',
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
            moduleId: undefined,
          },
        }),
      );
    });
  });

  it('uses the document identity and module when opening instances without file props', async () => {
    const execute = vi.fn(async () => []);
    render(
      <FlowEditor
        documentSchema={{
          id: 'flow-doc',
          name: '报销流程',
          type: 'workflow-flow',
          attrs: { moduleId: 'module-expense' },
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
            moduleId: 'module-expense',
          },
        }),
      );
    });
  });
});
