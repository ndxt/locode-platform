import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';

const skillsRoot = resolve(dirname(fileURLToPath(import.meta.url)), '../../../skills');
const pageId = 'BackendPage_v2-20260928';

function fixture() {
  return {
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
