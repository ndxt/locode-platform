import assert from 'node:assert/strict';
import { test } from 'node:test';
import { app } from '../src/server.ts';
import { createProxyMcpAdapter } from '../../../packages/web/src/proxyMcp.ts';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { createWebSkillRegistry } from '../src/webSkillRegistry.ts';

test('conditional skill references are listed and read back from the canonical source', async () => {
  const selectedPaths = [
    'locode/references/artifact-identity.md',
    'locode-domain-knowledge-curation/references/authoring.md',
    'locode-domain-knowledge-curation/references/maintenance.md',
    'locode/references/cross-domain-acceptance.md',
    'locode/assets/plan-template.md',
    'locode-api/references/semantic-acceptance.md',
    'locode-db/references/semantic-acceptance.md',
    'locode-page/references/semantic-acceptance.md',
    'locode-flow/references/semantic-acceptance.md',
    'locode-flow/references/approval-flow-patterns.md',
    'locode-flow/references/examples/approval-flow.flow.json',
    'locode-flow/references/examples/approval-task.page.json',
    'locode-api/references/usage/gateway-workflow/submit-flow.md',
    'locode-api/references/batch-contract-audit.md',
    'locode-api/references/api-contract-workflow.md',
    'locode-api/references/api-authoring-workflow.md',
    'locode-api/references/api-contract-metadata.md',
    'locode-page/references/recipes/context-schema.md',
    'locode-page/references/metadata-reference-fields.md',
    'locode-page/references/usage/data-entry/select.md',
    'locode-api/references/usage/gateway-database/sql-run.md',
    'locode-flow/references/usage/state/callmodulemethod.md',
    'locode-mobile/references/usage/feedback/pull-to-refresh.md',
    'locode-mobile/references/runtime-rules.md',
    'locode-mobile/references/route-workflow.md',
    'locode-mobile/references/form-rules.md',
    'locode-react-page/references/runtime-bridge.md',
    'locode-react-page/references/project-modules.md',
    'locode-react-page/references/live-workflow.md',
    'locode-react-page/references/examples/basic.page.tsx',
    'locode/references/live-mcp-progressive-workflow.md',
    'locode-db/references/offline-workflow.md',
    'locode-flow/references/action-workflow.md',
    'locode-flow/references/definition-workflow.md',
    'locode-flow/references/instance-workflow.md',
    'locode-ontology/references/objects-actions.md',
    'locode-ontology/references/context-generation.md',
    'locode-ontology/references/reviewed-generation.md',
  ];
  const listed = await app.request('/api/agent/skill-resources');
  assert.equal(listed.status, 200);
  const { resources } = (await listed.json()) as { resources: Array<{ uri: string }> };
  const uris = new Set(resources.map(({ uri }) => uri));
  for (const path of selectedPaths) {
    const uri = `skill://${path}`;
    assert.ok(uris.has(uri), `Missing advertised resource: ${uri}`);
    const response = await app.request('/api/agent/skill-resource', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ uri }),
    });
    assert.equal(response.status, 200);
    const payload = (await response.json()) as { resource: string };
    const source = await readFile(
      new URL(`../../../../../skills/${path}`, import.meta.url),
      'utf8',
    );
    assert.equal(payload.resource.replaceAll('\r\n', '\n'), source.replaceAll('\r\n', '\n'));
  }
});

test('agent MCP resources include generated Web skill resources', async () => {
  const response = await app.request('/api/agent/mcp/resources');
  assert.equal(response.status, 200);
  const payload = (await response.json()) as {
    resources?: Array<{ uri: string }>;
  };
  const uris = new Set(payload.resources?.map((resource) => resource.uri));
  assert.ok(uris.has('skill://_catalog.md'));
  assert.ok(uris.has('skill://_instructions/AGENTS.md'));
  assert.ok(uris.has('skill://locode-api/SKILL.md'));
  assert.ok(uris.has('skill://locode-api/references/_index.md'));
  assert.ok(uris.has('skill://locode-api/references/api-gateway-schema.md'));
});

test('the plan Markdown asset is identical through generic and MCP resource readers', async () => {
  const uri = 'skill://locode/assets/plan-template.md';
  const responses = await Promise.all(
    ['/api/agent/skill-resource', '/api/agent/mcp/resource'].map((endpoint) =>
      app.request(endpoint, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ uri }),
      }),
    ),
  );
  assert.ok(responses.every((response) => response.status === 200));
  const payloads = (await Promise.all(responses.map((response) => response.json()))) as Array<{
    resource: string;
  }>;
  assert.deepEqual(payloads[0], payloads[1]);
  const source = await readFile(
    new URL('../../../../../skills/locode/assets/plan-template.md', import.meta.url),
    'utf8',
  );
  assert.equal(payloads[0]!.resource.replaceAll('\r\n', '\n'), source.replaceAll('\r\n', '\n'));
  const index = await app.request('/api/agent/skill-resource', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ uri: 'skill://locode/references/_index.md' }),
  });
  assert.equal(index.status, 200);
  assert.match(
    ((await index.json()) as { resource: string }).resource,
    /skill:\/\/locode\/assets\/plan-template\.md/,
  );
});

test('asset indexing exposes only in-skill Markdown templates and keeps traversal and scripts unreadable', async () => {
  const skillRoot = resolve('fixture-skills', 'fixture');
  const paths = [
    'references/guide.md',
    'assets/plan-template.md',
    'assets/nested/example.md',
    'assets/image.png',
    'assets/run.ts',
    'scripts/setup.md',
    'assets/../../outside.md',
  ];
  const contents = new Map(paths.map((path) => [resolve(skillRoot, path), '# Fixture ' + path]));
  const reads: string[] = [];
  const globs: string[] = [];
  const registry = createWebSkillRegistry({
    provider: {
      listSkills: async () => [{ name: 'fixture', skillRoot }],
    } as never,
    workspace: {
      cwd: () => skillRoot,
      glob: async (pattern: string) => {
        globs.push(pattern);
        return pattern === 'references/**/*'
          ? ['references/guide.md']
          : paths.filter((path) => !path.startsWith('references/'));
      },
      stat: async (path: string) => ({ exists: contents.has(path), isFile: true }),
      readTextWithMetadata: async (path: string) => {
        reads.push(path);
        return { exists: contents.has(path), content: contents.get(path) ?? '' };
      },
    } as never,
    instructionFiles: [],
    locodeWwwRoot: skillRoot,
    server: 'fixture-skills',
  });
  const listed = await registry.listResources();
  const uris = new Set(listed.map((resource) => resource.uri));
  assert.ok(uris.has('skill://fixture/assets/plan-template.md'));
  assert.ok(uris.has('skill://fixture/assets/nested/example.md'));
  assert.ok(uris.has('skill://fixture/references/guide.md'));
  assert.ok(globs.includes('assets/**/*.md'));
  const asset = await registry.readResource('skill://fixture/assets/plan-template.md');
  assert.equal(asset.status, 200);
  assert.equal(asset.resource, '# Fixture assets/plan-template.md');
  for (const path of ['assets/image.png', 'assets/run.ts', 'scripts/setup.md']) {
    assert.equal(uris.has('skill://fixture/' + path), false);
    assert.equal((await registry.readResource('skill://fixture/' + path)).status, 404);
  }
  for (const path of [
    'assets/../../outside.md',
    'assets/%2e%2e/%2e%2e/outside.md',
    'assets/..\\..\\outside.md',
  ]) {
    assert.equal((await registry.readResource('skill://fixture/' + path)).status, 400);
  }
  assert.deepEqual(reads, [resolve(skillRoot, 'assets/plan-template.md')]);
});

test('active engine Skill routes share resources and provide their own reader instructions', async () => {
  const [genericSkills, legacySkills, genericResources, legacyResources] = await Promise.all([
    app.request('/api/agent/skills'),
    app.request('/api/agent/mcp/skills'),
    app.request('/api/agent/skill-resources'),
    app.request('/api/agent/mcp/resources'),
  ]);
  assert.equal(genericSkills.status, 200);
  assert.equal(legacySkills.status, 200);
  const catalog = (await genericSkills.json()) as { skills: { name: string }[] };
  assert.deepEqual(catalog, await legacySkills.json());
  const curation = 'locode-domain-knowledge-curation';
  assert.ok(catalog.skills.some((skill) => skill.name === curation));
  assert.equal(genericResources.status, 200);
  assert.equal(legacyResources.status, 200);
  assert.deepEqual(await genericResources.json(), await legacyResources.json());

  const genericRead = await app.request('/api/agent/skill-resource', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ uri: 'skill://locode-api/SKILL.md' }),
  });
  assert.equal(genericRead.status, 200);
  assert.match(((await genericRead.json()) as { resource?: string }).resource ?? '', /locode-api/i);

  const [genericSkill, legacySkill] = await Promise.all([
    requestSkill('/api/agent/skill', curation),
    requestSkill('/api/agent/mcp/skill', curation),
  ]);
  assert.match(genericSkill.content ?? '', /ReadSkillResource/);
  assert.doesNotMatch(genericSkill.content ?? '', /exposed as MCP resources/);
  assert.match(legacySkill.content ?? '', /exposed as MCP resources/);
  for (const skill of [genericSkill, legacySkill]) {
    assert.ok(skill.content?.includes(`skill://${curation}/references/authoring.md`));
    assert.match(skill.content ?? '', /only when that route does not identify the needed file/);
    assert.doesNotMatch(skill.content ?? '', /compatibility fallback|_index\.md first/);
  }
  assert.match(legacySkill.content ?? '', /exact URI and omit server/);
});

test('MCP references resolve with omitted or advertised server and reject invented Skill servers', async () => {
  const uri = 'skill://locode-api/references/api-contract-workflow.md';
  const payloads: unknown[] = [];
  for (const server of [undefined, 'locode-skills', 'locode-api']) {
    const response = await app.request('/api/agent/mcp/resource', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ uri, server }),
    });
    assert.equal(response.status, server === 'locode-api' ? 404 : 200);
    payloads.push(await response.json());
  }
  assert.deepEqual(payloads[0], payloads[1]);
  assert.match((payloads[2] as { error: string }).error, /Unsupported MCP server/);
});

test('agent MCP resource can read catalog, index, real files, and directories', async () => {
  await assertReadable('skill://_catalog.md', 'Web Skill Catalog');
  await assertReadable('skill://locode-api/references/_index.md', 'api-gateway-schema.md');
  await assertReadable('skill://locode-api/references/api-gateway-schema.md', 'api-gateway');
  await assertReadable('skill://locode-api/references', 'api-gateway-schema.md');
});

test('agent MCP resource returns suggestions for guessed reference names', async () => {
  const response = await app.request('/api/agent/mcp/resource', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ uri: 'skill://locode-api/references/api-document-schema.md' }),
  });
  assert.equal(response.status, 404);
  const payload = (await response.json()) as {
    error?: string;
    suggestions?: Array<{ uri: string }>;
  };
  assert.equal(payload.error, 'Skill resource not found.');
  assert.ok(
    payload.suggestions?.some(
      (item) => item.uri === 'skill://locode-api/references/api-gateway-schema.md',
    ),
  );
});

test('agent MCP resource rejects traversal paths', async () => {
  const response = await app.request('/api/agent/mcp/resource', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ uri: 'skill://locode-db/../AGENTS.md' }),
  });
  assert.equal(response.status, 400);
});

test('proxy MCP read errors include sidecar suggestions', async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () =>
    new Response(
      JSON.stringify({
        error: 'Skill resource not found.',
        suggestions: [
          {
            uri: 'skill://locode-api/references/api-gateway-schema.md',
            reason: 'Use the actual locode-api reference file name.',
          },
        ],
      }),
      {
        status: 404,
        statusText: 'Not Found',
        headers: { 'content-type': 'application/json' },
      },
    );
  try {
    const adapter = createProxyMcpAdapter({ readEndpoint: '/api/agent/mcp/resource' });
    await assert.rejects(
      () => adapter.readResource('skill://locode-api/references/api-document-schema.md'),
      /api-gateway-schema\.md/,
    );
  } finally {
    globalThis.fetch = originalFetch;
  }
});

async function assertReadable(uri: string, expectedText: string): Promise<void> {
  const response = await app.request('/api/agent/mcp/resource', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ uri }),
  });
  assert.equal(response.status, 200);
  const payload = (await response.json()) as { resource?: string };
  assert.match(payload.resource ?? '', new RegExp(escapeRegExp(expectedText)));
}

async function requestSkill(endpoint: string, name: string): Promise<{ content?: string }> {
  const response = await app.request(endpoint, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ name }),
  });
  assert.equal(response.status, 200);
  return ((await response.json()) as { skill?: { content?: string } }).skill ?? {};
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}
