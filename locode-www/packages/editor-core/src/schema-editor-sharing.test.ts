import { expect, it } from 'vitest';
import type { PageSchema } from '@shenbi/schema';
import { History } from './history';
import * as editor from './schema-editor';

function freeze<T>(value: T): T {
  if (value && typeof value === 'object') {
    Object.freeze(value);
    for (const child of Object.values(value)) freeze(child);
  }
  return value;
}

const leaf = () => ({ component: 'Text', props: { text: 'before' } });
const fixture = (): PageSchema =>
  ({
    id: 'sharing',
    name: 'sharing',
    body: [
      {
        component: 'Container',
        children: [leaf(), leaf()],
        slots: { footer: leaf() },
        props: { title: leaf(), columns: [{ render: leaf(), editRender: leaf() }] },
        columns: [{ render: leaf(), editRender: leaf() }],
      },
      leaf(),
    ],
    dialogs: [leaf()],
  }) as PageSchema;

it.each([
  'body.0',
  'body.0.children.0',
  'body.0.slots.footer',
  'body.0.props.title',
  'body.0.props.columns.0.render',
  'body.0.props.columns.0.editRender',
  'body.0.columns.0.render',
  'body.0.columns.0.editRender',
  'dialogs.0',
])('copies only the changed path at %s and keeps undo references', (path) => {
  const before = freeze(fixture());
  const history = new History(before);
  const after = editor.patchSchemaNodeProps(before, path, { text: 'after' });
  expect(after).not.toBe(before);
  expect((after.body as unknown[])[1]).toBe((before.body as unknown[])[1]);
  expect(editor.getSchemaNodeByTreeId(after, path)?.props?.text).toBe('after');
  if (path.startsWith('body')) expect(after.dialogs).toBe(before.dialogs);
  else expect(after.body).toBe(before.body);
  history.push(after);
  expect(history.undo()).toBe(before);
  expect(history.redo()).toBe(after);
  expect(editor.patchSchemaNodeProps(after, path, { text: 'after' })).toBe(after);
});

it('all local patches preserve siblings and return the original schema on equal values', () => {
  const updates = [
    (s: PageSchema) => editor.patchSchemaNodeProps(s, 'body.0', { x: { y: [1, 2] } }),
    (s: PageSchema) => editor.patchSchemaNodeChildren(s, 'body.0', [leaf()]),
    (s: PageSchema) =>
      editor.patchSchemaNodeEvents(s, 'body.0', { onClick: [{ type: 'callMethod', name: 'run' }] }),
    (s: PageSchema) =>
      editor.patchSchemaNodeEventMeta(s, 'body.0', { onClick: { description: 'run' } }),
    (s: PageSchema) => editor.patchSchemaNodeStyle(s, 'body.0', { style: { color: 'red' } }),
    (s: PageSchema) => editor.patchSchemaNodeLogic(s, 'body.0', { show: false }),
    (s: PageSchema) => editor.patchSchemaNodeColumns(s, 'body.0', [{ title: 'x', render: leaf() }]),
  ];
  for (const update of updates) {
    const before = freeze(fixture());
    const after = freeze(update(before));
    expect(after).not.toBe(before);
    expect(after.dialogs).toBe(before.dialogs);
    expect((after.body as unknown[])[1]).toBe((before.body as unknown[])[1]);
    expect(update(after)).toBe(after);
  }
});

it('patches an object body and preserves deletion/no-op semantics', () => {
  const before = freeze({
    id: 'x',
    name: 'x',
    body: { ...leaf(), style: { color: 'red' } },
  } as PageSchema);
  const after = editor.patchSchemaNodeStyle(before, 'body', { style: null });
  expect(editor.getSchemaNodeByTreeId(after, 'body')).not.toHaveProperty('style');
  expect(editor.patchSchemaNodeStyle(after, 'body', { style: null })).toBe(after);
  expect(editor.patchSchemaNodeProps(after, 'body.missing', { x: 1 })).toBe(after);
});
