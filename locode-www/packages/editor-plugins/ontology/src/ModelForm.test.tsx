import React from 'react';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type {
  CanvasRendererDocumentContext,
  CanvasRendererRenderContext,
} from '@shenbi/editor-plugin-api';
import { createOntologyStudioPlugin } from './plugin';
import { ModelForm } from './ModelForm';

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
    onRedoRequest: () => () => {},
    reportUndoRedoState: vi.fn(),
  };
  const renderer = createOntologyStudioPlugin().contributes!.canvasRenderers![0]!;
  const renderFile = (id: string, value: object | string) =>
    renderer.render({
      file: { id },
      content: value,
      document: context,
      surface: { readOnly },
    } as CanvasRendererRenderContext);
  const view = render(<>{renderFile('first', content)}</>);
  const formButton = screen.queryByRole('button', { name: '属性表单' });
  if (formButton) fireEvent.click(formButton);
  const latest = () => replaceDocument.mock.calls.at(-1)![0] as typeof model;
  return {
    ...view,
    latest,
    replaceDocument,
    undo: () => act(() => undo()),
    save: () =>
      act(() => {
        void save();
      }),
    renderFile,
  };
}

describe('model file form', () => {
  it.each([false, true])(
    'keeps unrelated relationship diagnostics while editing object details, readonly=%s',
    (readOnly) => {
      const source = {
        ...model,
        links: [{ id: 'unresolved', from: 'order', to: 'missing', cardinality: 'one-to-many' }],
      };
      const app = setup(readOnly, source);
      fireEvent.click(screen.getByRole('button', { name: '逻辑视图' }));
      fireEvent.click(screen.getByText('申请单', { selector: 'strong' }));
      expect(screen.getByRole('alert').textContent).toContain('端点不存在或不唯一');
      fireEvent.change(screen.getByLabelText('名称'), { target: { value: '出库申请' } });
      fireEvent.change(screen.getByLabelText('业务说明'), { target: { value: '申请出库' } });
      if (readOnly) {
        expect(app.replaceDocument).not.toHaveBeenCalled();
      } else {
        expect(app.latest()).toEqual({
          ...source,
          objects: [{ ...source.objects[0], displayName: '出库申请', description: '申请出库' }],
        });
        expect(screen.getByRole('alert').textContent).toContain('端点不存在或不唯一');
        app.undo();
        app.undo();
        expect(app.latest()).toEqual(source);
      }
    },
  );
  it('edits a policy condition through the layer with shared undo and preserves restrictions', () => {
    const source = {
      ...model,
      policies: [
        {
          id: 'approval',
          object: 'order',
          condition: 'status == 1',
          roles: ['reviewer'],
          operations: ['execute'],
          'x-rule': '禁止自审',
        },
      ],
    };
    const app = setup(false, source);
    fireEvent.click(screen.getByRole('button', { name: '逻辑视图' }));
    fireEvent.change(screen.getByLabelText('语义图层'), { target: { value: 'policies' } });
    fireEvent.change(screen.getByLabelText('选择图层元素'), { target: { value: 'policies:0' } });
    expect(app.replaceDocument).not.toHaveBeenCalled();
    fireEvent.change(screen.getByLabelText('权限条件表达式'), { target: { value: 'status == 2' } });
    expect(app.latest()).toEqual({
      ...source,
      policies: [{ ...source.policies[0], condition: 'status == 2' }],
    });
    app.undo();
    expect(app.latest()).toEqual(source);
  });
  it('navigates a relationship in read-only mode without changing its endpoints', () => {
    const app = setup(true, {
      ...model,
      objects: [...model.objects, { id: 'line', displayName: '明细', properties: [] }],
      links: [
        { id: 'lines', displayName: '包含', from: 'order', to: 'line', cardinality: 'one-to-many' },
      ],
    });
    fireEvent.click(screen.getByRole('button', { name: '逻辑视图' }));
    fireEvent.click(screen.getByText('申请单', { selector: 'strong' }));
    fireEvent.click(
      within(screen.getByLabelText('关联对象')).getByRole('button', { name: /明细/ }),
    );
    expect((screen.getByLabelText('名称') as HTMLInputElement).value).toBe('明细');
    expect(screen.getByLabelText('名称').hasAttribute('readonly')).toBe(true);
    expect(app.replaceDocument).not.toHaveBeenCalled();
  });
  it('locates an object by property name without creating a document edit', () => {
    const app = setup();
    fireEvent.click(screen.getByRole('button', { name: '逻辑视图' }));
    fireEvent.change(screen.getByLabelText('查找对象或属性'), { target: { value: '数量' } });
    fireEvent.click(screen.getByRole('button', { name: '定位：申请单' }));
    expect((screen.getByLabelText('名称') as HTMLInputElement).value).toBe('申请单');
    expect(screen.getByText('大于：0')).toBeTruthy();
    fireEvent.change(screen.getByLabelText('查找对象或属性'), {
      target: { value: '不存在的名称' },
    });
    expect(screen.getByText('没有匹配的对象或属性')).toBeTruthy();
    expect(app.replaceDocument).not.toHaveBeenCalled();
  });

  it('switches canvas tools with keyboard without intercepting text entry', () => {
    const app = setup();
    fireEvent.click(screen.getByRole('button', { name: '逻辑视图' }));
    fireEvent.keyDown(screen.getByLabelText('业务对象逻辑画布'), { key: 'h' });
    expect(
      screen
        .getByRole('button', { name: 'Hand Tool (H)' })
        .classList.contains('canvas-chrome-button--active'),
    ).toBe(true);
    fireEvent.keyDown(screen.getByLabelText('查找对象或属性'), { key: 'v' });
    expect(
      screen
        .getByRole('button', { name: 'Hand Tool (H)' })
        .classList.contains('canvas-chrome-button--active'),
    ).toBe(true);
    fireEvent.keyDown(screen.getByLabelText('业务对象逻辑画布'), { key: 'v' });
    expect(
      screen
        .getByRole('button', { name: 'Selection Tool (V)' })
        .classList.contains('canvas-chrome-button--active'),
    ).toBe(true);
    expect(app.replaceDocument).not.toHaveBeenCalled();
  });

  it('edits graph details through the shared document history without dropping business rules', () => {
    const app = setup();
    fireEvent.click(screen.getByRole('button', { name: '逻辑视图' }));
    fireEvent.click(screen.getByText('申请单', { selector: 'strong' }));
    fireEvent.change(screen.getByLabelText('名称'), { target: { value: '出库申请' } });
    expect(app.latest().objects[0].displayName).toBe('出库申请');
    expect(app.latest().actions).toEqual(model.actions);
    expect(app.latest().objects[0].properties).toEqual(model.objects[0].properties);
    app.undo();
    expect(app.latest()).toEqual(model);
  });

  it('opens and focuses a diagnostic target without modifying the document', () => {
    const onChange = vi.fn();
    const view = render(<ModelForm value={model} onChange={onChange} readOnly={false} />);
    const details = view.container.querySelector('details')!;
    details.open = false;
    view.rerender(
      <ModelForm
        value={model}
        onChange={onChange}
        readOnly={false}
        reveal={{ target: 'objects:0:properties:1', requestId: 1 }}
      />,
    );
    expect(details.open).toBe(true);
    expect((document.activeElement as HTMLElement).dataset.ontologyTarget).toBe(
      'objects:0:properties:1',
    );
    expect(onChange).not.toHaveBeenCalled();
  });
  it('offers canonical property types and retains incompatible precision until explicitly corrected', () => {
    const schema = JSON.parse(
      readFileSync(
        resolve(__dirname, '../../../../../document/model-design/ontology-schema-v1.json'),
        'utf8',
      ),
    );
    const app = setup();
    const amount = within(screen.getByRole('group', { name: '属性 amount' }));
    const types = Array.from((amount.getByLabelText('类型') as HTMLSelectElement).options)
      .map((option) => option.value)
      .filter(Boolean);
    expect(types).toEqual(schema.$defs.property.properties.type.enum);
    fireEvent.change(amount.getByLabelText('类型'), { target: { value: 'string' } });
    expect(amount.getByRole('alert').textContent).toContain('原规则未自动删除');
    expect(app.latest().objects[0]!.properties[1]!.scale).toBe(2);
    fireEvent.change(amount.getByLabelText('小数位数'), { target: { value: '' } });
    expect(app.latest().objects[0]!.properties[1]).not.toHaveProperty('scale');
    expect(app.latest().objects[0]!.properties[1]!.constraints).toEqual([{ rule: 'gt', value: 0 }]);
  });
  it('edits business fields without losing rules, sources, actions or extensions; JSON and undo use the same document', () => {
    const app = setup();
    fireEvent.change(screen.getByLabelText('对象名称'), { target: { value: '出库申请' } });
    const amount = within(screen.getByRole('group', { name: '属性 amount' }));
    fireEvent.change(amount.getByLabelText('单位'), { target: { value: '毫升' } });
    expect(app.latest().objects[0]!.properties[1]).toEqual({
      ...model.objects[0]!.properties[1],
      unit: '毫升',
    });
    expect(app.latest().actions).toEqual(model.actions);
    expect(app.latest().lifecycles).toEqual(model.lifecycles);
    expect(app.latest().provenance).toEqual(model.provenance);
    expect(app.latest()['x-custom']).toEqual(model['x-custom']);
    app.undo();
    expect((amount.getByLabelText('单位') as HTMLInputElement).value).toBe('升');
    fireEvent.click(screen.getByRole('button', { name: 'JSON', exact: true }));
    const changed = { ...app.latest(), 'x-json-note': '人工补充' };
    fireEvent.change(screen.getByRole('textbox', { name: '文档 JSON' }), {
      target: { value: JSON.stringify(changed) },
    });
    fireEvent.click(screen.getByRole('button', { name: '业务模型' }));
    fireEvent.change(screen.getByLabelText('模型名称'), { target: { value: '出库模型' } });
    app.save();
    expect(app.latest()).toMatchObject({ displayName: '出库模型', 'x-json-note': '人工补充' });
    expect(app.latest().version.state).toBe('draft');
  });

  it('creates explicit objects, properties and relations without inferring keys or cardinality', () => {
    const app = setup();
    const add = (
      kind: string,
      id: string,
      name: string,
      container: HTMLElement = document.body,
    ) => {
      const scope = within(container);
      fireEvent.change(scope.getByLabelText(`新${kind} ID`), { target: { value: id } });
      fireEvent.change(scope.getByLabelText(`新${kind}名称`), { target: { value: name } });
      fireEvent.submit(scope.getByRole('form', { name: `新增${kind}` }));
    };
    add('对象', 'line', '申请明细');
    const details = screen.getByText('申请明细 · line').closest('details')!;
    add('属性', 'lineId', '明细标识', details);
    expect(app.latest().objects[1]!.key.properties).toEqual([]);
    fireEvent.click(within(details).getByLabelText('主键属性'));
    add('关系', 'orderLines', '申请明细关系');
    expect(app.latest().links[0]).toMatchObject({ from: '', to: '', cardinality: '' });
    fireEvent.change(screen.getByLabelText('起始对象'), { target: { value: 'order' } });
    fireEvent.change(screen.getByLabelText('目标对象'), { target: { value: 'line' } });
    fireEvent.change(screen.getByLabelText('关系基数'), { target: { value: 'one-to-many' } });
    expect(app.latest().links[0]).toEqual({
      id: 'orderLines',
      displayName: '申请明细关系',
      from: 'order',
      to: 'line',
      cardinality: 'one-to-many',
    });
    add('对象', 'line', '重复');
    expect(screen.getByRole('alert').textContent).toContain('语义 ID 已存在');
    expect(app.latest().objects).toHaveLength(2);
  });

  it('keeps malformed models repairable in JSON and resets the editing view when switching files', () => {
    const app = setup(false, { ...model, objects: [null] });
    expect(screen.getByRole('alert').textContent).toContain('原始内容已保留');
    expect(app.replaceDocument).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'JSON', exact: true }));
    expect((screen.getByRole('textbox') as HTMLTextAreaElement).value).toBe(
      JSON.stringify({ ...model, objects: [null] }, null, 2),
    );
    app.rerender(<>{app.renderFile('second', { ...model, displayName: '第二个文件' })}</>);
    expect(screen.getByRole('button', { name: '逻辑视图' }).getAttribute('aria-pressed')).toBe(
      'true',
    );
    fireEvent.click(screen.getByRole('button', { name: '属性表单' }));
    expect((screen.getByLabelText('模型名称') as HTMLInputElement).value).toBe('第二个文件');
  });

  it('respects read-only mode in both views', () => {
    const app = setup(true);
    expect(screen.getByLabelText('模型名称').matches(':disabled')).toBe(true);
    expect(screen.getByRole('button', { name: '新增对象' }).matches(':disabled')).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: 'JSON', exact: true }));
    expect(screen.getByRole('textbox').hasAttribute('readonly')).toBe(true);
    app.undo();
    app.save();
    expect(app.replaceDocument).not.toHaveBeenCalled();
  });
});
