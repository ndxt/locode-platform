import React from 'react';
import { act, fireEvent, render, screen, within, waitFor } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import type {
  CanvasRendererDocumentContext,
  CanvasRendererRenderContext,
  InspectorTabRenderContext,
} from '@shenbi/editor-plugin-api';
import { createOntologyStudioPlugin } from './plugin';
import { OntologySessionStore } from './session-store';
import { ModelDialogs } from './ModelDialogs';
import { searchModel } from './model-edit';
const model = {
  $schema: 'locode.business-ontology/v1',
  ontologyId: 'orders',
  displayName: '申请模型',
  scope: { applicationId: 'app', topUnit: 'unit', moduleId: 'app_common' },
  version: { number: 1, state: 'draft', baseVersion: 0 },
  objects: [
    {
      id: 'order',
      displayName: '申请单',
      key: { properties: ['id'], source: { kind: 'manual' } },
      properties: [
        { id: 'id', displayName: '单号', type: 'string' },
        {
          id: 'amount',
          displayName: '数量',
          type: 'number',
          scale: 2,
          unit: '升',
          required: true,
          source: { kind: 'manual' },
          constraints: [{ rule: 'gt', value: 0 }],
          'x-business': { confirmed: true },
        },
      ],
    },
  ],
  links: [],
  actions: [{ id: 'submit', target: 'order', 'x-rule': '禁止自审' }],
  lifecycles: [{ id: 'approval', object: 'order', initial: 'draft' }],
  provenance: { 'x-evidence': ['requirements'] },
  'x-custom': { keep: true },
};

function setup(readOnly = false, content: object | string = model) {
  let undo!: () => void;
  let redo!: () => void;
  let save!: () => void | Promise<void>;
  const replaceDocument = vi.fn();
  const context: CanvasRendererDocumentContext = {
    markDirty: vi.fn(),
    replaceDocument,
    onSaveRequest: (handler) => {
      save = handler;
      return () => {};
    },
    onUndoRequest: (handler) => {
      undo = handler;
      return () => {};
    },
    onRedoRequest: (handler) => {
      redo = handler;
      return () => {};
    },
    reportUndoRedoState: vi.fn(),
  };
  const store = new OntologySessionStore();
  const plugin = createOntologyStudioPlugin(store);
  const renderFile = (id: string, value: object | string) => (
    <>
      {plugin.contributes!.canvasRenderers![0]!.render({
        file: { id },
        content: value,
        document: context,
        surface: { readOnly },
        environment: {},
        canvasHost: { interaction: {} },
      } as CanvasRendererRenderContext)}
      {plugin.contributes!.bottomPanelTabs![0]!.render({ file: { id, type: 'ontology' } })}
      {plugin.contributes!.inspectorTabs![0]!.render({ file: { id } } as InspectorTabRenderContext)}
    </>
  );
  const view = render(renderFile('first', content));
  return {
    ...view,
    store,
    renderFile,
    context,
    replaceDocument,
    latest: () => replaceDocument.mock.calls.at(-1)![0] as typeof model,
    undo: () => act(() => undo()),
    redo: () => act(() => redo()),
    save: () => act(() => save()),
  };
}
it('uses the host Inspector and batches consecutive input as one undo preserving unknown rules', () => {
  const app = setup();
  act(() => app.store.acquire('first').update({ selected: ['objects:0'] }));
  const input = screen.getByLabelText('名称');
  fireEvent.focus(input);
  fireEvent.change(input, { target: { value: '出库' } });
  fireEvent.change(input, { target: { value: '出库申请' } });
  fireEvent.blur(input);
  expect(app.latest()).toEqual({
    ...model,
    objects: [{ ...model.objects[0], displayName: '出库申请' }],
  });
  app.undo();
  expect(app.latest()).toEqual(model);
  app.redo();
  expect(app.latest().objects[0]?.displayName).toBe('出库申请');
});
it('field click opens title-free console content, and view changes keep selection and field state', async () => {
  const app = setup();
  fireEvent.click(await screen.findByTitle('数量 · amount · 点击编辑'));
  const panel = screen.getByRole('region', { name: '字段编辑面板' });
  expect(within(panel).getByRole('grid', { name: '对象字段' })).toBeTruthy();
  expect(within(panel).queryByText('申请单', { exact: true })).toBeNull();
  expect(within(panel).queryByRole('button', { name: '新增字段', exact: true })).toBeNull();
  expect(within(panel).queryByRole('button', { name: /关闭/ })).toBeNull();
  expect(within(panel).getByRole('button', { name: '继续新增字段' })).toBeTruthy();
  expect(app.store.acquire('first').get().drawer).toEqual({ object: 0, property: 1 });
  const before = app.store.acquire('first').get();
  fireEvent.click(screen.getByText('高级规则 · JSON'));
  expect(screen.getByLabelText('文档 JSON')).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: '返回模型画布' }));
  expect(app.store.acquire('first').get().drawer).toEqual(before.drawer);
  expect(app.replaceDocument).not.toHaveBeenCalled();
});
it('keeps adding fields from the console content without a duplicate title action', async () => {
  const app = setup();
  fireEvent.click(await screen.findByTitle('数量 · amount · 点击编辑'));
  const panel = screen.getByRole('region', { name: '字段编辑面板' });
  fireEvent.click(within(panel).getByRole('button', { name: '继续新增字段' }));
  expect(app.latest().objects[0]?.properties).toHaveLength(3);
  expect(app.latest().objects[0]?.properties.at(-1)).toMatchObject({
    id: expect.stringMatching(/^field_/),
    type: 'string',
  });
  app.undo();
  expect(app.latest()).toEqual(model);
});
it('creation picker cancellation does not edit, and choosing an object creates one undoable draft', async () => {
  const app = setup();
  fireEvent.click(screen.getByRole('button', { name: '新增', exact: true }));
  let dialog = screen.getByRole('dialog');
  fireEvent.keyDown(dialog, { key: 'Escape' });
  expect(app.replaceDocument).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button', { name: '新增', exact: true }));
  dialog = screen.getByRole('dialog');
  fireEvent.click(within(dialog).getByRole('option', { name: /新增对象/ }));
  expect(app.replaceDocument).toHaveBeenCalledTimes(1);
  expect(app.latest().objects[1]).toMatchObject({
    id: expect.stringMatching(/^object_/),
    key: { properties: [] },
    properties: [],
  });
  expect(screen.queryByRole('dialog')).toBeNull();
  app.undo();
  expect(app.latest()).toEqual(model);
});
it('keeps invalid source available, blocks saving it, and allows undo back to model', () => {
  const app = setup();
  fireEvent.click(screen.getByText('高级规则 · JSON'));
  fireEvent.change(screen.getByLabelText('文档 JSON'), { target: { value: '{invalid' } });
  expect(() => app.save()).toThrow();
  expect((screen.getByRole('button', { name: '返回模型画布' }) as HTMLButtonElement).disabled).toBe(
    true,
  );
  app.undo();
  expect(app.latest()).toEqual(model);
});
it('retains unknown field extensions when configuring precision and name', () => {
  const change = vi.fn();
  render(
    <ModelDialogs
      model={model}
      dialog={{
        kind: 'property-config',
        object: 0,
        property: 1,
        entry: model.objects[0]!.properties[1]!,
      }}
      readOnly={false}
      onChange={change}
      onClose={vi.fn()}
      onReveal={vi.fn()}
    />,
  );
  fireEvent.change(screen.getByLabelText('名称'), { target: { value: '申请量' } });
  fireEvent.click(screen.getByRole('button', { name: '确定' }));
  expect(change.mock.calls[0]![0].objects[0].properties[1]).toEqual({
    ...model.objects[0]!.properties[1],
    displayName: '申请量',
  });
});
it('read-only models allow browsing but cannot edit fields or create definitions', async () => {
  const app = setup(true);
  act(() => app.store.acquire('first').update({ selected: ['objects:0'] }));
  expect((screen.getByLabelText('名称') as HTMLInputElement).disabled).toBe(true);
  expect(
    (screen.getByRole('button', { name: '新增', exact: true }) as HTMLButtonElement).disabled,
  ).toBe(true);
  fireEvent.click(screen.getByRole('button', { name: /编辑属性/ }));
  await waitFor(() => expect(screen.getByLabelText('对象字段')).toBeTruthy());
  const panel = screen.getByRole('region', { name: '字段编辑面板' });
  expect(within(panel).queryByRole('button', { name: /新增字段|继续新增字段/ })).toBeNull();
  expect(app.replaceDocument).not.toHaveBeenCalled();
});
it('search distinguishes objects from precise field targets', () => {
  expect(searchModel(model, '数量')).toEqual([
    { target: 'objects:0:properties:1', label: '申请单 / 数量', kind: '字段' },
  ]);
  expect(searchModel(model, '申请')).toEqual([
    { target: 'objects:0', label: '申请单', kind: '对象' },
  ]);
});

it('starts a fresh input batch when typing after undo without leaving the field', () => {
  const app = setup();
  act(() => app.store.acquire('first').update({ selected: ['objects:0'] }));
  const input = screen.getByLabelText('名称');
  fireEvent.focus(input);
  fireEvent.input(input, { target: { value: '第一次' } });
  app.undo();
  expect(app.latest()).toEqual(model);
  fireEvent.input(input, { target: { value: '第二' } });
  fireEvent.input(input, { target: { value: '第二次' } });
  app.undo();
  expect(app.latest()).toEqual(model);
});

it('does not apply a rename if the dialog closes during its final reference check', async () => {
  let finish!: (value: []) => void;
  const loadSources = vi
    .fn()
    .mockResolvedValueOnce([])
    .mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          finish = resolve;
        }),
    );
  const change = vi.fn();
  const view = render(
    <ModelDialogs
      model={model}
      fileId="first"
      dialog={{ kind: 'rename', target: 'actions:0' }}
      readOnly={false}
      loadSources={loadSources}
      onChange={change}
      onClose={vi.fn()}
      onReveal={vi.fn()}
    />,
  );
  await waitFor(() =>
    expect((screen.getByRole('button', { name: '确定' }) as HTMLButtonElement).disabled).toBe(
      false,
    ),
  );
  fireEvent.change(screen.getByLabelText('新 ID'), { target: { value: 'submit2' } });
  fireEvent.click(screen.getByRole('button', { name: '确定' }));
  expect(loadSources).toHaveBeenCalledTimes(2);
  view.unmount();
  await act(async () => finish([]));
  expect(change).not.toHaveBeenCalled();
});

it('field panel follows the selected object and prompts when selection is cleared', () => {
  const app = setup();
  act(() =>
    app.store
      .acquire('first')
      .update({ selected: ['objects:0'], drawer: { object: 0, property: 1 } }),
  );
  expect(screen.getByRole('grid', { name: '对象字段' })).toBeTruthy();
  act(() => app.store.acquire('first').update({ selected: [] }));
  expect(screen.queryByRole('grid', { name: '对象字段' })).toBeNull();
  expect(screen.getByText('选择对象后编辑字段')).toBeTruthy();
});
