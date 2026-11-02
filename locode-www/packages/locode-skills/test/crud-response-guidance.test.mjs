import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { URL } from 'node:url';
import test from 'node:test';

const example = new URL(
  '../../../skills/locode-api/references/examples/delete.api.json',
  import.meta.url,
);
const readDelete = async () => JSON.parse(await readFile(example, 'utf8'));

test('the bundled delete example returns platform state without echoing its write dataset', async () => {
  const document = await readDelete();
  assert.deepEqual(
    document.nodes.map((node) => node.kind),
    ['start', 'update', 'end'],
  );
  const end = document.nodes.find((node) => node.kind === 'end');
  assert.equal(end.config.resultType, 'state');
  assert.equal(Object.hasOwn(end.config, 'returnData'), false);
  assert.equal(document.edges.length, 2);
});

test('the bundled delete example projects only declared primary-key parameters into the write', async () => {
  const document = await readDelete();
  const update = document.nodes.find((node) => node.kind === 'update');
  const keys = Object.keys(document.params);
  assert.ok(keys.length > 0);
  assert.equal(update.config.updateType, 'delete');
  assert.equal(update.config.data.__type__, 'template');
  assert.deepEqual(Object.keys(update.config.data.value).sort(), keys.sort());
  for (const key of keys) {
    assert.equal(update.config.data.value[key], `=__request_params.${key}`);
  }
});

test('the default get example keeps its flat successful record without promising a successful root null', async () => {
  const document = JSON.parse(
    await readFile(
      new URL('../../../skills/locode-api/references/examples/get.api.json', import.meta.url),
      'utf8',
    ),
  );
  assert.deepEqual(
    document.nodes.map((node) => node.kind),
    ['start', 'query', 'end'],
  );
  const end = document.nodes.find((node) => node.kind === 'end');
  const query = document.nodes.find((node) => node.kind === 'query');
  assert.equal(query.config.queryType, 'get');
  assert.equal(end.config.resultType, 'data');
  assert.deepEqual(end.config.returnData, { __type__: 'variable', value: query.id });
  const response = document.extProps.responses.find((item) => item.statusCode === '200');
  assert.equal(response.schema.type, 'object');
  assert.equal(response.schema.properties.data.type, 'object');
  assert.notEqual(response.schema.properties.data.nullable, true);
});
