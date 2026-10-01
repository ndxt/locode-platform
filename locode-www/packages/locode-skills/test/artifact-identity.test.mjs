import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';

const skillsRoot = resolve(dirname(fileURLToPath(import.meta.url)), '../../../skills');
const pageId = 'BackendPage_v2-20260928';
const apiId = 'tkr2I7vSr6c7P__dV1QbA';
const metadataId = 'MetaTable_Actual_20260928';

function fixture() {
  return {
    'approval.page.json': {
      id: pageId,
      name: '审批处理',
      body: { id: 'root', component: 'div' },
      methods: { query: { body: [{ type: 'callGateway', gatewayFileId: apiId }] } },
    },
    'todo.page.json': { id: 'TodoPage_22', name: '待办', body: { id: 'root', component: 'div' } },
    'query.api.json': {
      id: apiId,
      name: '查询',
      type: 'api-gateway',
      nodes: [
        { id: 'start', kind: 'start', config: { httpMethod: 'GET', path: '/records' } },
        { id: 'query', kind: 'query', config: { tableId: metadataId } },
        { id: 'end', kind: 'end' },
      ],
      edges: [],
    },
    'table.db.json': {
      id: '23c4fbc15b0644a188cfccf5f27a01a2',
      name: '结构',
      groups: [],
      edges: [],
      nodes: [
        {
          id: 'table:RECORDS',
          type: 'table',
          position: { x: 0, y: 0 },
          data: {
            tableName: 'RECORDS',
            columns: [
              {
                name: 'ROW_CODE',
                propertyName: 'rowCode',
                type: 'string',
                length: 32,
                isPrimaryKey: true,
                notNull: true,
              },
            ],
          },
        },
      ],
    },
    'menu.menu.json': {
      id: 'MenuWrapper_20260928',
      name: '菜单',
      type: 'permission-menu',
      menus: [
        {
          id: 'entry',
          parentId: null,
          name: '入口',
          order: 1,
          status: 'enabled',
          route: '/records',
          component: pageId,
          permission: 'records:view',
          visible: true,
          cache: false,
          external: false,
          externalUrl: '',
          openMode: 'internal',
          icon: 'icon-menu',
          remark: '',
        },
      ],
    },
    'approval.flow.json': {
      id: 'FlowCode_Actual-20260928',
      name: '流程',
      type: 'workflow-flow',
      attrs: {},
      edges: [],
      nodes: [
        { id: 'start', type: 'start', x: 0, y: 0, properties: { nodeType: 'A' } },
        {
          id: 'approve',
          type: 'commonly',
          x: 1,
          y: 0,
          properties: { nodeType: 'C', optCode: pageId, optType: 'A', roleType: 'NO' },
        },
        { id: 'end', type: 'end', x: 2, y: 0, properties: { nodeType: 'F' } },
      ],
    },
  };
}

async function validate(skill, files) {
  const root = await mkdtemp(join(tmpdir(), 'locode-identity-'));
  try {
    for (const [name, doc] of Object.entries(files))
      await writeFile(join(root, name), JSON.stringify(doc));
    const result = spawnSync(
      process.execPath,
      [
        join(skillsRoot, skill, 'scripts', `validate-${skill.replace('locode-', '')}-json.mjs`),
        root,
      ],
      { encoding: 'utf8' },
    );
    assert.equal(result.error, undefined);
    return { status: result.status, output: result.stdout + result.stderr };
  } finally {
    await rm(root, { recursive: true, force: true });
  }
}

test('cross-file validation preserves backend identities and keeps ER nodes distinct from metadata', async () => {
  const result = await validate('locode', fixture());
  assert.equal(result.status, 0, result.output);
  assert.match(result.output, /backend metadata identity.*not verified/i);
});

test('non-short flow and menu references cannot bypass missing-page checks', async () => {
  const files = fixture();
  files['menu.menu.json'].menus[0].component = 'missingPage_20260928';
  files['approval.flow.json'].nodes[1].properties.optCode = 'missingApproval_20260928';
  const result = await validate('locode', files);
  assert.equal(result.status, 1);
  assert.match(result.output, /component "missingPage_20260928" does not match/);
  assert.match(result.output, /optCode "missingApproval_20260928" does not match/);
});

test('duplicate documents, duplicate graph nodes and dangling API references still fail', async () => {
  const files = fixture();
  files['todo.page.json'].id = pageId;
  files['table.db.json'].nodes.push(structuredClone(files['table.db.json'].nodes[0]));
  files['approval.page.json'].methods.query.body[0].gatewayFileId = 'missingApi_20260928';
  const result = await validate('locode', files);
  assert.equal(result.status, 1);
  for (const message of [
    'duplicate document id',
    'duplicate DB table node id',
    'does not match any API id',
  ])
    assert.ok(result.output.includes(message), result.output);
});

test('DB identity validation is independent of a locodeResource marker', async () => {
  const doc = fixture()['table.db.json'];
  let result = await validate('locode-db', { 'table.db.json': doc });
  assert.equal(result.status, 0, result.output);
  doc.locodeResource = { serviceId: 'db-resource' };
  doc.id = '';
  result = await validate('locode-db', { 'table.db.json': doc });
  assert.equal(result.status, 1);
  assert.match(result.output, /DB document id must be/);
});

test('DB validator requires uppercase physical codes while retaining property names', async () => {
  const doc = fixture()['table.db.json'];
  let result = await validate('locode-db', { 'table.db.json': doc });
  assert.equal(result.status, 0, result.output);
  assert.equal(doc.nodes[0].data.columns[0].propertyName, 'rowCode');
  doc.nodes[0].data.tableName = 'Records';
  doc.nodes[0].data.columns[0].name = 'row_code';
  result = await validate('locode-db', { 'table.db.json': doc });
  assert.equal(result.status, 1);
  assert.match(result.output, /tableName must use an uppercase database code/);
  assert.match(result.output, /column row_code must use an uppercase database code/);
});

test('menu validator accepts backend identity and still rejects an empty identifier', async () => {
  const doc = fixture()['menu.menu.json'];
  let result = await validate('locode-menu', { 'menu.menu.json': doc });
  assert.equal(result.status, 0, result.output);
  doc.id = '';
  result = await validate('locode-menu', { 'menu.menu.json': doc });
  assert.equal(result.status, 1);
  assert.match(result.output, /menu document id must be/);
});

test('mobile validator accepts the actual page ID and still checks mobile structure', async () => {
  const doc = {
    id: pageId,
    name: '内容',
    surface: 'mobile',
    body: { id: 'root', component: 'div' },
  };
  let result = await validate('locode-mobile', { 'content.mobile.json': doc });
  assert.equal(result.status, 0, result.output);
  doc.surface = 'desktop';
  result = await validate('locode-mobile', { 'content.mobile.json': doc });
  assert.equal(result.status, 1);
  assert.match(result.output, /surface must be "mobile"/);
});

test('the explicit NO workflow operation does not become a page reference', async () => {
  const files = fixture();
  files['approval.flow.json'].nodes[1].properties.optCode = 'NO';
  const result = await validate('locode', files);
  assert.equal(result.status, 0, result.output);
});
