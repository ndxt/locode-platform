import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { ModelDialogs } from './ModelDialogs';
import {
  selectedDefinitions,
  remapDefinitions,
  definitionReferences,
  deleteDefinitions,
  deleteProperty,
  propertyReferences,
  pasteDefinitions,
} from './model-selection';

const model = {
  objects: [
    { id: 'first', displayName: '第一个', properties: [], 'x-original': 'first' },
    { id: 'second', displayName: '第二个', properties: [] },
  ],
  links: [
    { id: 'owns', displayName: '拥有', from: 'first', to: 'second', cardinality: 'one-to-many' },
  ],
  actions: [{ target: 'first' }],
  custom: { expression: 'first.name' },
};
it('copies internal relationships and maps only declared endpoints', () => {
  const fragment = selectedDefinitions(model, ['objects:0', 'objects:1']);
  expect(fragment.links).toEqual(model.links);
  expect(fragment.actions).toBeUndefined();
  const next = remapDefinitions(
    fragment,
    [
      { ...model.objects[0], id: 'firstCopy' },
      { ...model.objects[1], id: 'secondCopy' },
    ],
    [{ ...model.links[0], id: 'ownsCopy' }],
  );
  expect(next.links[0]).toMatchObject({ from: 'firstCopy', to: 'secondCopy' });
  expect(next.objects[0]?.['x-original']).toBe('first');
  expect(() => pasteDefinitions(model, JSON.stringify(fragment))).toThrow('无重复');
});
it('shows explicit reference and uncertain text paths, with no automatic cascading', () => {
  const hits = definitionReferences(model, ['objects:0']);
  expect(hits).toContainEqual(
    expect.objectContaining({ path: '$.links[0].from', kind: 'reference' }),
  );
  expect(hits).toContainEqual(
    expect.objectContaining({ path: '$.custom.expression', kind: 'text' }),
  );
  expect(() => deleteDefinitions(model, ['objects:0'])).toThrow('$.actions[0].target');
  const onChange = vi.fn();
  const onReveal = vi.fn();
  render(
    <ModelDialogs
      dialog={{ kind: 'delete', targets: ['objects:0'] }}
      model={model}
      readOnly={false}
      onChange={onChange}
      onClose={vi.fn()}
      onReveal={onReveal}
    />,
  );
  expect(screen.getByText('$.links[0].from')).toBeTruthy();
  expect((screen.getByRole('button', { name: '确认删除' }) as HTMLButtonElement).disabled).toBe(
    true,
  );
  fireEvent.click(screen.getAllByRole('button', { name: '定位' })[0]!);
  expect(onReveal).toHaveBeenCalledWith('links:0');
  expect(onChange).not.toHaveBeenCalled();
});

it('protects field references and refuses a dialog targeting a changed definition', () => {
  const source = {
    objects: [
      {
        id: 'order',
        key: { properties: ['quantity'] },
        properties: [{ id: 'quantity', displayName: '数量', type: 'number' }],
      },
    ],
  };
  expect(propertyReferences(source, 0, 0)).toContainEqual(
    expect.objectContaining({ path: '$.objects[0].key.properties[0]', kind: 'reference' }),
  );
  expect(() => deleteProperty(source, 0, 0)).toThrow('key.properties');
  const clean = { objects: [{ id: 'order', properties: [{ id: 'unused', displayName: '备用' }] }] };
  expect(deleteProperty(clean, 0, 0).objects[0]?.properties).toEqual([]);
  const props = {
    dialog: { kind: 'delete' as const, targets: ['objects:0'] },
    model: clean,
    readOnly: false,
    onChange: vi.fn(),
    onClose: vi.fn(),
    onReveal: vi.fn(),
  };
  const view = render(<ModelDialogs {...props} />);
  view.rerender(
    <ModelDialogs {...props} model={{ objects: [{ id: 'another', properties: [] }] }} />,
  );
  fireEvent.click(screen.getByRole('button', { name: '确认删除' }));
  expect(screen.getByText('目标定义已变化，请关闭弹框后重新核对')).toBeTruthy();
  expect(props.onChange).not.toHaveBeenCalled();
});
