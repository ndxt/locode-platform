import assert from 'node:assert/strict';
import test from 'node:test';
import { validatePageStaticDocument, type PageSchema } from '@shenbi/schema';
import { splitPageSchemaForDraft, mergeLocodePageDraftToSchema } from '../src/pageDraft.js';
import { projectApplicationContext } from '../src/contextProjection.js';
import { LocodeArtifactService } from '../src/artifactService.js';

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

test('file reads summarize workspace declarations and nested navigation using the current tools', async () => {
  const page: PageSchema = {
    id: 'contracts',
    name: 'Contracts',
    workspace: { title: '{{ params.contractCode }}', dirty: '{{ state.changed }}' },
    lifecycle: { onRefresh: [{ type: 'callMethod', name: 'query' }] },
    methods: {
      open: {
        body: [
          {
            type: 'navigate',
            to: { pageId: 'details', workspace: { target: 'tab', title: 'Contract' } },
          },
        ],
      },
    },
    body: {
      id: 'refresh',
      component: 'Button',
      events: { onClick: [{ type: 'refreshTabs', target: { key: 'contracts' } }] },
    },
  };
  const split = splitPageSchemaForDraft(page);
  const service = new LocodeArtifactService({
    applicationId: 'app1',
    projectGeneration: '7',
    baseUrl: 'https://fixture.test',
    fetchImpl: async (url) => {
      const path = new URL(String(url)).pathname;
      const data = path.endsWith('/app/workspace/app1/snapshot')
        ? {
            mode: 'v2',
            generation: '7',
            revision: '1',
            fileTree: { version: 1, applicationId: 'app1', nodes: [], tombstones: [] },
          }
        : path.endsWith('/page/info/draft/contracts')
          ? {
              applicationId: 'app1',
              pageId: page.id,
              pageName: page.name,
              ...split,
            }
          : undefined;
      assert.ok(data, `Unexpected request: ${path}`);
      return Response.json({ code: 0, data });
    },
  });
  const result = await service.readFile({ fileId: page.id, fileType: 'page' });
  assert.deepEqual(result.content, page);
  assert.deepEqual(result.workspace, {
    hasRefreshHandler: true,
    hasDirtyDeclaration: true,
    hasDynamicTitle: true,
    requiresApplicationWorkspaceTest: true,
    actions: [
      {
        path: 'methods.open.body[0]',
        type: 'navigate',
        pageId: 'details',
        workspace: { target: 'tab', title: 'Contract' },
      },
      { path: 'node.refresh.events.onClick[0]', type: 'refreshTabs', target: { key: 'contracts' } },
    ],
  });
});
