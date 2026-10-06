import assert from 'node:assert/strict';
import test from 'node:test';
import {
  compareResources,
  flattenResources,
  parseTranslationJson,
} from './check-i18n-resources.mjs';

test('checks nested keys and parameter sets, allowing grammatical plural forms', () => {
  assert.deepEqual(flattenResources({ tools: { run: 'Run' } }), { 'tools.run': 'Run' });
  assert.deepEqual(
    compareResources(
      { items: '{{count}} 项' },
      { items_one: '{{count}} item', items_other: '{{count}} items' },
    ),
    [],
  );
});

test('reports missing translations and mismatched parameters', () => {
  const errors = compareResources(
    { failed: '失败：{{message}}', missing: '缺失' },
    { failed: 'Failed: {{reason}}' },
  );
  assert.ok(errors.some((error) => error.includes('missing in the other language')));
  assert.ok(errors.some((error) => error.includes('interpolation parameters differ')));
});

test('rejects unexpected Chinese in English and empty leaves', () => {
  const errors = compareResources(
    { title: '标题', action: '动作' },
    { title: '中文漏译', action: '' },
  );
  assert.ok(errors.some((error) => error.includes('unexpected Chinese')));
  assert.ok(errors.some((error) => error.includes('nonempty string')));
});

test('allows only an exact documented canonical example', () => {
  const allowed = [
    { key: 'example', value: 'capital(1)="壹"', reason: 'Canonical formula output' },
  ];
  assert.deepEqual(
    compareResources({ example: 'capital(1)="壹"' }, { example: 'capital(1)="壹"' }, allowed),
    [],
  );
  assert.ok(
    compareResources({ example: '例子' }, { example: '说明仍未翻译' }, allowed).some((error) =>
      error.includes('unexpected Chinese'),
    ),
  );
});

test('rejects duplicate keys before JSON can silently overwrite translations', () => {
  assert.throws(
    () => parseTranslationJson('{"title":"First","title":"Second"}'),
    /Duplicate translation key: title/,
  );
  assert.throws(
    () => parseTranslationJson('{"nested":{"label":"First","label":"Second"}}'),
    /Duplicate translation key: label/,
  );
  assert.deepEqual(
    parseTranslationJson('{"first":{"label":"First"},"second":{"label":"Second"}}'),
    { first: { label: 'First' }, second: { label: 'Second' } },
  );
});
