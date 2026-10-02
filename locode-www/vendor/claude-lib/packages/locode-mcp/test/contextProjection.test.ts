import test from 'node:test';
import assert from 'node:assert/strict';
import { LocodeArtifactService } from '../src/artifactService.js';
import { executeLocodeArtifactTool } from '../src/toolHandlers.js';
import {
  LOCODE_CONTEXT_GET_TOOL_NAME,
  LOCODE_FILE_SEARCH_TOOL_NAME,
} from '../src/toolDefinitions.js';

function fixture() {
  const body = 'PRIVATE-DRAFT-BODY '.repeat(1000);
  const context = {
    application: {
      applicationId: 'app',
      appName: 'App',
      raw: { applicationDesc: 'Requirements', irrelevant: body },
    },
    modules: Array.from({ length: 103 }, (_, i) => ({
      moduleId: `m${String(i).padStart(3, '0')}`,
      applicationId: 'app',
      moduleName: `Module ${i}`,
      raw: { moduleDesc: `Requirement ${i}`, irrelevant: body },
    })),
    artifacts: Array.from({ length: 203 }, (_, i) => ({
      fileId: `f${String(i).padStart(3, '0')}`,
      fileType: 'api' as const,
      name: `API ${i}`,
      path: `apis/${i}.api.json`,
      moduleId: 'm000',
      routeUrl: `/api/${i}`,
      raw: { body },
    })).reverse(),
    defaultModuleIds: { api: 'app_common' },
    skills: ['locode', 'locode-api'],
    skillBundle: { bundleVersion: 'v1', skills: [], nativeInstallation: { irrelevant: body } },
  };
  const service = new LocodeArtifactService({
    projectGeneration: '7',
    baseUrl: 'https://locode.invalid',
    applicationId: 'app',
    authToken: 'test',
  });
  let reads = 0;
  service.getContext = async () => {
    reads++;
    return context;
  };
  return { service, context, reads: () => reads };
}

test('default context omits raw bodies without losing scope counts and discovery routes', async () => {
  const { service, context } = fixture();
  const result = (await executeLocodeArtifactTool(
    service,
    LOCODE_CONTEXT_GET_TOOL_NAME,
    {},
  )) as any;
  assert.equal(result.artifactCounts.total, 203);
  assert.equal(result.artifactCounts.byType.api, 203);
  assert.equal(result.modulePage.total, 103);
  assert.equal(result.modulePage.nextOffset, 50);
  assert.equal(result.application.hasDescription, true);
  assert.equal(result.defaultModuleIds.api, 'app_common');
  assert.match(result.discovery, /file_search.*file_read/);
  assert.ok(!JSON.stringify(result).includes('PRIVATE-DRAFT-BODY'));
  assert.ok(JSON.stringify(result).length < JSON.stringify(context).length * 0.1);
  assert.equal(context.artifacts[0]!.raw.body.length, 19000);
});

test('module pages enumerate the full stable denominator and opt-in preserves exact requirements', async () => {
  const { service } = fixture();
  const ids: string[] = [];
  for (const offset of [0, 50, 100]) {
    const result = (await executeLocodeArtifactTool(service, LOCODE_CONTEXT_GET_TOOL_NAME, {
      offset,
    })) as any;
    ids.push(...result.modules.map((m: any) => m.moduleId));
    assert.equal(result.modulePage.hasMore, offset < 100);
  }
  assert.equal(new Set(ids).size, 103);
  const target = (await executeLocodeArtifactTool(service, LOCODE_CONTEXT_GET_TOOL_NAME, {
    moduleId: 'm099',
    includeDescriptions: true,
  })) as any;
  assert.equal(target.modules.length, 1);
  assert.equal(target.modules[0].moduleDesc, 'Requirement 99');
  assert.equal(target.application.applicationDesc, 'Requirements');
  assert.equal(target.modulePage.nextOffset, null);
});

test('file search pages cover every ID, retain routing identity and exclude draft bodies', async () => {
  const { service } = fixture();
  const ids: string[] = [];
  for (const offset of [0, 100, 200]) {
    const result = await service.searchFiles({ offset, limit: 100 });
    assert.equal(result.total, 203);
    assert.equal(result.hasMore, offset < 200);
    ids.push(...result.results.map((r) => r.fileId));
    assert.ok(!JSON.stringify(result).includes('PRIVATE-DRAFT-BODY'));
    assert.equal(result.results[0]!.moduleId, 'm000');
  }
  assert.equal(new Set(ids).size, 203);
  assert.equal(ids[0], 'f000');
  assert.equal(ids.at(-1), 'f202');
  const filtered = await service.searchFiles({ query: '/api/202' });
  assert.equal(filtered.total, 1);
  assert.equal(filtered.results[0]!.fileId, 'f202');
  assert.equal(filtered.results[0]!.path, 'apis/202.api.json');
  assert.equal((await service.searchFiles({ offset: 500 })).nextOffset, null);
});

test('invalid paging is rejected before backend reads for both public tools', async () => {
  const { service, reads } = fixture();
  for (const name of [LOCODE_CONTEXT_GET_TOOL_NAME, LOCODE_FILE_SEARCH_TOOL_NAME]) {
    for (const input of [{ limit: 101 }, { limit: '10' }, { offset: -1 }, { offset: 0.5 }]) {
      await assert.rejects(executeLocodeArtifactTool(service, name, input), /offset|limit/);
    }
  }
  await assert.rejects(
    executeLocodeArtifactTool(service, LOCODE_CONTEXT_GET_TOOL_NAME, {
      includeDescriptions: 'yes',
    }),
    /boolean/,
  );
  assert.equal(reads(), 0);
});
