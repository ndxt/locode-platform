import assert from 'node:assert/strict';
import test from 'node:test';
import { validatePageStaticDocument, type PageSchema } from '@shenbi/schema';
import { splitPageSchemaForDraft, mergeLocodePageDraftToSchema } from '../src/pageDraft.js';
import { projectApplicationContext } from '../src/contextProjection.js';

test('workspace metadata and onRefresh survive native draft split/readback without changing old pages', () => {
  const page: PageSchema = {
    id: 'contracts',
    name: 'Contracts',
    body: { component: 'Container', children: [] },
    workspace: { title: '{{ params.contractCode }}', dirty: '{{ state.changed }}' },
    lifecycle: { onRefresh: [{ type: 'refreshTabs', target: { key: 'contracts' } }] },
  };
  const split = splitPageSchemaForDraft(page);
  const read = mergeLocodePageDraftToSchema({
    pageId: page.id,
    pageName: page.name,
    pageDefinition: JSON.stringify(split.pageDefinition),
    dataStructure: JSON.stringify(split.dataStructure),
  });
  assert.deepEqual(read, page);
  assert.equal(validatePageStaticDocument(read, { checks: ['schema'] }).ok, true);
  const legacy: PageSchema = {
    id: 'legacy',
    name: 'Legacy',
    body: { component: 'Container', children: [] },
  };
  assert.equal(splitPageSchemaForDraft(legacy).pageDefinition.workspace, undefined);
  assert.equal(validatePageStaticDocument(legacy, { checks: ['schema'] }).ok, true);
});

test('context projection exposes only normalized workspace settings, never the remaining appSetUp', () => {
  const context = {
    application: {
      applicationId: 'app',
      appName: 'App',
      raw: {
        appSetUp: {
          privateConfig: 'not-for-context',
          workspace: { mode: 'tabs', menuOverrides: { menu1: { open: 'new' } } },
        },
      },
    },
    modules: [],
    artifacts: [],
    defaultModuleIds: {},
    skills: [],
    skillBundle: { bundleVersion: 'test' },
  } as unknown as Parameters<typeof projectApplicationContext>[0];
  const result = projectApplicationContext(context, { offset: 0, limit: 50 });
  assert.equal(result.application.workspace.mode, 'tabs');
  assert.deepEqual(result.application.workspace.menuOverrides, { menu1: { open: 'new' } });
  assert.equal(JSON.stringify(result).includes('not-for-context'), false);
  context.application.raw.appSetUp = JSON.stringify(context.application.raw.appSetUp);
  assert.equal(
    projectApplicationContext(context, { offset: 0, limit: 50 }).application.workspace.mode,
    'tabs',
  );
});
