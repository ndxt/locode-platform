import assert from 'node:assert/strict';
import test from 'node:test';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import { generatePageTemplate } from '../../../skills/locode-page/scripts/generate-page-template.mjs';
import { createSkillsBundle } from '../src/manifest.mjs';

const list = {
  pageId: 'contracts-list',
  pageKind: 'list',
  primaryKey: 'contractCode',
  entityName: '合同',
  fields: [{ name: 'contractCode', type: 'string' }],
  apis: { query: 'contracts-query' },
};
test('workspace list generation is opt-in and refreshes with the current query state', () => {
  const legacy = generatePageTemplate(list);
  assert.equal(legacy.workspace, undefined);
  assert.equal(legacy.lifecycle.onRefresh, undefined);
  const page = generatePageTemplate({ ...list, workspace: { title: '合同列表' } });
  assert.deepEqual(page.lifecycle.onRefresh, [{ type: 'callMethod', name: 'query' }]);
  assert.deepEqual(page.lifecycle.onMount, legacy.lifecycle.onMount);
  assert.equal(page.workspace.title, '合同列表');
});
test('workspace guidance is present in the actual portable skill bundle', () => {
  const bundle = createSkillsBundle();
  const page = bundle.filesBySkill
    .get('locode-page')
    .find((file) => file.relativePath === 'references/workspace-tabs.md');
  const flow = bundle.filesBySkill
    .get('locode-flow')
    .find((file) => file.relativePath === 'references/nodes/nav/refreshtabs.md');
  assert.ok(page);
  assert.ok(flow);
  assert.ok(flow.content.includes('skill://locode-flow/references/usage/nav/refreshtabs.md'));
});

test('form generation notifies its opener only after a successful save, before going back', () => {
  const spec = {
    ...list,
    pageId: 'contracts-form',
    pageKind: 'form',
    navigationMode: 'route',
    apis: { save: 'contracts-save', detail: 'contracts-detail' },
  };
  const legacy = generatePageTemplate(spec);
  const page = generatePageTemplate({ ...spec, workspace: { notifyOnSave: 'opener' } });
  const save = page.methods.handleSubmit.body.find((action) => action.type === 'callGateway');
  const refresh = save.onSuccess.findIndex((action) => action.type === 'refreshTabs');
  const back = save.onSuccess.findIndex((action) => action.type === 'navigate');
  assert.ok(refresh >= 0 && back > refresh);
  assert.deepEqual(save.onSuccess[refresh], { type: 'refreshTabs', target: 'opener' });
  assert.equal(JSON.stringify(legacy).includes('refreshTabs'), false);
});

test('portable offline validators accept new workspace actions and reject malformed declarations', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'locode-workspace-validator-'));
  const pagePath = path.join(dir, 'workspace.page.json');
  const root = fileURLToPath(new URL('../../../', import.meta.url));
  const run = (skill) =>
    spawnSync(
      process.execPath,
      [
        path.join(
          root,
          'skills',
          skill,
          'scripts',
          skill === 'locode-page' ? 'validate-page-json.mjs' : 'validate-flow-json.mjs',
        ),
        pagePath,
      ],
      { encoding: 'utf8' },
    );
  try {
    const page = {
      id: 'workspace-example',
      name: 'Workspace example',
      workspace: { title: '{{ params.code }}', dirty: '{{ state.changed }}' },
      lifecycle: { onRefresh: [{ type: 'refreshTabs', target: { key: 'contracts' } }] },
      body: { id: 'root', component: 'Container', children: [] },
    };
    fs.writeFileSync(pagePath, JSON.stringify(page));
    for (const skill of ['locode-page', 'locode-flow']) {
      const result = run(skill);
      assert.equal(result.status, 0, result.stderr);
    }
    fs.writeFileSync(pagePath, JSON.stringify({ ...page, workspace: { dirty: 'yes' } }));
    assert.notEqual(run('locode-page').status, 0);
    fs.writeFileSync(
      pagePath,
      JSON.stringify({
        ...page,
        lifecycle: { onRefresh: [{ type: 'refreshTabs', target: { all: true } }] },
      }),
    );
    assert.notEqual(run('locode-flow').status, 0);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
