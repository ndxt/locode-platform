import assert from 'node:assert/strict';
import test from 'node:test';
import type { PageSchema, SchemaNode } from '@shenbi/schema';
import { reconcileOntologyPageDraft } from '../src/ontologyPageReconcile.js';

const fixture = (): PageSchema => ({
  id: 'page',
  name: '评审',
  body: {
    id: 'form',
    component: 'Form',
    props: { layout: 'vertical' },
    children: [
      {
        id: 'quantity',
        component: 'Form.Item',
        props: { name: 'quantity', required: false },
        children: [{ id: 'input', component: 'InputNumber' }],
      },
      {
        id: 'unit',
        component: 'Form.Item',
        props: { name: 'unit' },
        children: [{ id: 'unit-input', component: 'Input' }],
      },
    ],
  },
});
const children = (page: PageSchema) => (page.body as SchemaNode).children as SchemaNode[];

test('model requiredness updates retain manual layout, node order and input styling', () => {
  const base = fixture(),
    edited = fixture(),
    next = fixture();
  (edited.body as SchemaNode).props!.layout = 'horizontal';
  children(edited)[0].style = { width: 240 };
  children(edited).reverse();
  children(next)[0].props!.required = true;
  const before = JSON.stringify([base, edited, next]);
  const result = reconcileOntologyPageDraft(base, edited, next);
  assert.equal(result.ready, true);
  assert.equal((result.page.body as SchemaNode).props!.layout, 'horizontal');
  assert.deepEqual(
    children(result.page).map((node) => node.id),
    ['unit', 'quantity'],
  );
  assert.deepEqual(children(result.page)[1].style, { width: 240 });
  assert.equal(children(result.page)[1].props!.required, true);
  assert.equal(JSON.stringify([base, edited, next]), before);
});

test('same-field disagreement retains human value and blocks automatic acceptance', () => {
  const base = fixture(),
    edited = fixture(),
    next = fixture();
  children(edited)[0].props!.label = '人工标签';
  children(next)[0].props!.label = '模型标签';
  const result = reconcileOntologyPageDraft(base, edited, next);
  assert.equal(result.ready, false);
  assert.deepEqual(result.conflicts, ['/body/children/id=quantity/props/label']);
  assert.equal(children(result.page)[0].props!.label, '人工标签');
});

test('removing a manually edited field raises a conflict; unchanged removal and new nodes merge', () => {
  const base = fixture(),
    edited = fixture(),
    next = fixture();
  children(edited)[0].props!.label = '手工';
  (next.body as SchemaNode).children = [{ id: 'new', component: 'Input' }];
  const result = reconcileOntologyPageDraft(base, edited, next);
  assert.equal(result.ready, false);
  assert.deepEqual(result.conflicts, ['/body/children/id=quantity']);
  assert.deepEqual(
    children(result.page).map((node) => node.id),
    ['quantity', 'new'],
  );
});

test('validation only reminds while mismatched page identities still reject merging', () => {
  const base = fixture(),
    edited = fixture(),
    next = fixture();
  children(edited)[0].visible = false;
  const result = reconcileOntologyPageDraft(base, edited, next);
  assert.equal(result.ready, true);
  assert.equal(
    result.validation.some((issue) => issue.code === 'page.nodeFieldUnsupported'),
    true,
  );
  assert.throws(
    () => reconcileOntologyPageDraft(base, { ...edited, id: 'other' }, next),
    /同一页面/,
  );
});
