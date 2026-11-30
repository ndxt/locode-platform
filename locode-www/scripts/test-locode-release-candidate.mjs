import { existsSync } from 'node:fs';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { spawn, execFileSync, spawnSync } from 'node:child_process';
import { createServer } from 'node:http';
import { mkdtemp, mkdir, readFile, realpath, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { isAbsolute, join, relative, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import test from 'node:test';
import {
  createSkillsBundle,
  digestSkillFiles,
  readSkillSourceFiles,
} from '../packages/locode-skills/src/manifest.mjs';

// Run against two locally packed tarballs installed in a fresh directory outside this repository:
// LOCODE_MCP_TEST_INSTALL_ROOT=/tmp/locode-candidate node --test scripts/test-locode-release-candidate.mjs
const applicationId = 'candidate-app';
const topUnit = 'candidate-tenant';
const downloadBytes = Buffer.from([0x50, 0x4b, 0x03, 0x04, 0xff, 0xfe]);
const tools = {
  context: 'context_get',
  read: 'file_read',
  search: 'file_search',
  tree: 'file_tree_list',
  skillList: 'skill_list',
  skillRead: 'skill_read',
  layout: 'flow_layout',
  validate: 'artifact_validate',
  diff: 'artifact_diff',
  stage: 'artifact_stage',
  commit: 'artifact_commit',
  publish: 'artifact_publish',
  resolveUncertain: 'artifact_resolve_uncertain',
  run: 'gateway_run',
  menuStage: 'menu_stage',
  menuCommit: 'menu_commit',
};

test('installed release candidates preserve the Workspace V2 contract over real stdio', async (t) => {
  assert.ok(process.env.LOCODE_MCP_TEST_INSTALL_ROOT, 'Set LOCODE_MCP_TEST_INSTALL_ROOT');
  const installRoot = await realpath(resolve(process.env.LOCODE_MCP_TEST_INSTALL_ROOT));
  const repositoryRoot = fileURLToPath(new URL('../', import.meta.url));
  const location = relative(repositoryRoot, installRoot);
  assert.ok(location.startsWith('..') || isAbsolute(location), 'Use an install outside the repo');
  const packageRoot = join(installRoot, 'node_modules/@locode2/mcp');
  const skillsRoot = join(installRoot, 'node_modules/@locode2/skills');
  for (const directory of [packageRoot, skillsRoot]) {
    assert.equal(
      await realpath(directory),
      directory,
      'Workspace symlinks cannot validate a release',
    );
  }
  const packageJson = JSON.parse(await readFile(join(packageRoot, 'package.json'), 'utf8'));
  const skillPackage = JSON.parse(await readFile(join(skillsRoot, 'package.json'), 'utf8'));
  const expectedMcp = JSON.parse(
    await readFile(new URL('../packages/locode-mcp/package.json', import.meta.url), 'utf8'),
  );
  const expectedSkills = JSON.parse(
    await readFile(new URL('../packages/locode-skills/package.json', import.meta.url), 'utf8'),
  );
  assert.equal(packageJson.version, expectedMcp.version);
  assert.equal(skillPackage.version, expectedSkills.version);
  assert.equal(packageJson.dependencies['@locode2/skills'], expectedSkills.version);
  assert.equal(JSON.stringify(packageJson.dependencies).includes('workspace:'), false);
  // Compare against canonical source, not another generated dist that could be equally stale.
  const canonicalSkills = createSkillsBundle();
  const installedManifest = JSON.parse(
    await readFile(join(skillsRoot, 'dist/skills-manifest.json'), 'utf8'),
  );
  assert.deepEqual(installedManifest, canonicalSkills.manifest);
  for (const skill of canonicalSkills.manifest.skills) {
    const installedFiles = readSkillSourceFiles(join(skillsRoot, 'dist/skills', skill.name));
    assert.equal(digestSkillFiles(installedFiles), skill.digest, `Stale bundle: ${skill.name}`);
    assert.deepEqual(
      installedFiles.map((file) => file.relativePath),
      canonicalSkills.filesBySkill.get(skill.name).map((file) => file.relativePath),
      `Missing or extra bundled resources: ${skill.name}`,
    );
  }
  const cli = join(packageRoot, 'dist/cli.cjs');
  const fixtureRoot = await mkdtemp(join(tmpdir(), 'locode-release-stdio-'));
  t.after(() => rm(fixtureRoot, { recursive: true, force: true }));
  // Exercise the installed native-skill installer without touching the real user's home.
  const installedSkills = await import(pathToFileURL(join(skillsRoot, 'dist/index.mjs')).href);
  const skillHome = join(fixtureRoot, 'skill-home');
  await installedSkills.installSkills({ client: 'codex', home: skillHome, cwd: fixtureRoot });
  const installation = await installedSkills.inspectInstallation({
    client: 'codex',
    home: skillHome,
    cwd: fixtureRoot,
  });
  assert.equal(installation.ok, true, JSON.stringify(installation));
  assert.equal(installation.bundleVersion, expectedSkills.version);
  for (const skill of canonicalSkills.manifest.skills) {
    const entry = installation.installed.find((item) => item.name === skill.name);
    assert.ok(entry?.current, `Native skill not current: ${skill.name}`);
    assert.equal(entry.digest, skill.digest);
    assert.equal(
      digestSkillFiles(readSkillSourceFiles(join(skillHome, '.agents/skills', skill.name))),
      skill.digest,
    );
  }
  await assertInstalledGatewayContracts(skillsRoot, skillHome, fixtureRoot);
  const artifactRoot = join(fixtureRoot, 'local-artifacts');
  await mkdir(join(artifactRoot, 'API'), { recursive: true });
  const backend = createBackend();
  await new Promise((resolveListen) => backend.server.listen(0, '127.0.0.1', resolveListen));
  t.after(() => {
    backend.server.closeAllConnections();
    backend.server.close();
  });
  const env = Object.fromEntries(
    Object.entries(process.env).filter(
      ([name]) => !name.startsWith('LOCODE_') && name !== 'NODE_PATH',
    ),
  );
  Object.assign(env, {
    LOCODE_BASE_URL: `http://127.0.0.1:${backend.server.address().port}`,
    LOCODE_API_PREFIX: '/api',
    LOCODE_AUTH_MODE: 'bearer',
    LOCODE_AUTH_TOKEN: 'loc_pat_candidate.fake',
    LOCODE_APPLICATION_ID: applicationId,
    LOCODE_MCP_STATE_DIR: join(fixtureRoot, 'state'),
    LOCODE_MCP_LOCAL_ARTIFACT_ROOT: artifactRoot,
    LOCODE_MCP_STATUS_URL: '',
    LOCODE_MCP_STATUS_SCOPE: '',
  });
  const version = execFileSync(process.execPath, [cli, '--version'], {
    cwd: installRoot,
    env,
    encoding: 'utf8',
    timeout: 20_000,
  });
  assert.ok(version.includes(expectedMcp.version));
  const doctor = execFileSync(process.execPath, [cli, 'doctor', '--offline'], {
    cwd: installRoot,
    env,
    encoding: 'utf8',
    timeout: 20_000,
  });
  assert.match(doctor, /ok.*@locode2\/skills/);

  const ontologySkill = join(skillsRoot, 'dist/skills/locode-ontology/SKILL.md');
  const originalSkill = await readFile(ontologySkill);
  try {
    await writeFile(
      ontologySkill,
      Buffer.concat([originalSkill, Buffer.from('\nchanged fixture\n')]),
    );
    const damaged = spawnSync(process.execPath, [cli, 'doctor', '--offline'], {
      cwd: installRoot,
      env,
      encoding: 'utf8',
      timeout: 20_000,
    });
    assert.equal(damaged.status, 1);
    assert.match(damaged.stdout, /missing.*@locode2\/skills/);
  } finally {
    await writeFile(ontologySkill, originalSkill);
  }

  const child = spawn(process.execPath, [cli, 'serve'], {
    cwd: installRoot,
    env,
    stdio: ['pipe', 'pipe', 'pipe'],
  });
  t.after(() => child.kill());
  const rpc = createRpcClient(child);
  const initialized = await rpc.request('initialize', {
    protocolVersion: '2025-06-18',
    capabilities: {},
    clientInfo: { name: 'release-candidate-test', version: '1.0.0' },
  });
  assert.equal(initialized.serverInfo.version, expectedMcp.version);
  rpc.notify('notifications/initialized', {});
  const listed = await rpc.request('tools/list', {});
  const names = new Set(listed.tools.map((tool) => tool.name));
  assert.equal(
    [...names].some((name) => /^(?:mcp__locode_)?test(?:__|_)/.test(name)),
    false,
    'Retired Test Center tools must not be advertised',
  );
  for (const [skill, path] of [
    ['locode', 'references/saved-test-workflow.md'],
    ['locode-api', 'references/api-test-workflow.md'],
  ]) {
    assert.equal(
      existsSync(join(skillsRoot, 'dist/skills', skill, path)),
      false,
      `Retired guide: ${path}`,
    );
  }
  for (const name of Object.values(tools)) assert.ok(names.has(name), `Missing tool ${name}`);
  assert.equal(
    [...names].some((name) => name.includes('application_map')),
    false,
    'Removed application-map tools must not be advertised',
  );
  for (const name of [
    'mcp__locode_db__update_metadata_columns',
    'mcp__locode_dictionary__create',
    'mcp__locode_dictionary__update',
  ])
    assert.ok(names.has(name), `Missing exact public tool name ${name}`);
  assert.deepEqual(
    listed.tools.find((tool) => tool.name === tools.run).inputSchema.properties.mode.enum,
    ['published', 'draft'],
  );
  assert.ok(
    listed.tools.find((tool) => tool.name === tools.stage).inputSchema.properties.localFiles,
  );
  assertLayoutInputSchema(listed.tools.find((tool) => tool.name === tools.layout).inputSchema);
  const skillList = await callTool(rpc, tools.skillList, {});
  assert.equal(skillList.bundleVersion, expectedSkills.version);
  assert.equal(skillList.skills.length, canonicalSkills.manifest.skills.length);
  assert.equal(
    skillList.skills.some((skill) => skill.name === 'locode-application-map'),
    false,
  );
  assert.deepEqual(
    skillList.skills,
    canonicalSkills.manifest.skills.map(({ resourceUri, ...skill }) => ({
      ...skill,
      uri: resourceUri,
      bundleVersion: expectedSkills.version,
    })),
    'MCP must advertise the canonical descriptions, digests and bundle version',
  );
  for (const skill of skillList.skills) {
    const read = await callTool(rpc, tools.skillRead, { name: skill.name });
    assert.equal(read.bundleVersion, expectedSkills.version);
    assert.equal(read.content, canonicalSkillText(canonicalSkills, skill.name, 'SKILL.md'));
  }
  for (const name of ['locode', 'locode-flow', 'locode-ontology']) {
    assert.ok(skillList.skills.some((skill) => skill.name === name));
  }
  const resources = await rpc.request('resources/list', {});
  for (const { name } of skillList.skills) {
    const uri = `locode://skills/${name}/SKILL.md`;
    const resource = resources.resources.find((entry) => entry.uri === uri);
    assert.ok(resource, `Missing skill resource ${name}`);
    const read = await rpc.request('resources/read', { uri: resource.uri });
    assert.equal(read.contents[0].text, canonicalSkillText(canonicalSkills, name, 'SKILL.md'));
  }
  for (const path of ['references/layout-workflow.md', 'scripts/workflow-layout.mjs']) {
    const expected = canonicalSkillText(canonicalSkills, 'locode-flow', path);
    const read = await callTool(rpc, tools.skillRead, { name: 'locode-flow', path });
    assert.equal(read.bundleVersion, expectedSkills.version);
    assert.equal(read.content, expected, `Missing installed layout guidance: ${path}`);
    const resource = await rpc.request('resources/read', {
      uri: `locode://skills/locode-flow/${path}`,
    });
    assert.equal(resource.contents[0].text, expected);
  }
  const flowGuide = canonicalSkillText(
    canonicalSkills,
    'locode-flow',
    'references/layout-workflow.md',
  );
  for (const term of ['flow_layout', 'optimize', 'rearrange', 'scope', 'manualRoutes', 'fixed'])
    assert.ok(flowGuide.includes(term), `Layout guidance missing ${term}`);
  assert.match(canonicalSkillText(canonicalSkills, 'locode', 'SKILL.md'), /`locode-flow`/);
  const flowEntry = canonicalSkillText(canonicalSkills, 'locode-flow', 'SKILL.md');
  assert.match(flowEntry, /flow_layout/);
  assert.match(flowEntry, /references\/layout-workflow\.md/);
  const layoutChecks = await checkPureLayout(rpc, backend);

  // Warm context before either write so immediate readback also tests cache invalidation.
  await callTool(rpc, tools.context, { applicationId });
  const largeText = 'candidate-request-response-data-'.repeat(5_000);
  for (const mode of ['inline', 'localFiles']) {
    const document = apiDocument('candidate-api', largeText);
    const relativePath = 'API/candidate-api.api.json';
    const localPath = join(artifactRoot, relativePath);
    assert.ok(Buffer.byteLength(JSON.stringify(document), 'utf8') > 64 * 1024);
    await writeFile(localPath, JSON.stringify(document));
    const input =
      mode === 'inline'
        ? { applicationId, artifacts: [{ docType: 'api', path: relativePath, content: document }] }
        : { applicationId, localFiles: [{ path: relativePath }] };
    const writesBeforeStage = backend.requests.filter(isMutation).length;
    for (const tool of [tools.validate, tools.diff]) {
      const result = await callTool(rpc, tool, input);
      assert.notEqual(result.ok, false, JSON.stringify(result.issues));
    }
    const stage = await callTool(rpc, tools.stage, input);
    assert.equal(stage.ok, true, JSON.stringify(stage.issues));
    assert.ok(stage.stageId);
    assert.equal(backend.requests.filter(isMutation).length, writesBeforeStage);
    // Stage owns a durable snapshot. Commit must never reread a changed source file.
    await writeFile(localPath, JSON.stringify(apiDocument(document.id, 'modified-after-stage')));
    const countBefore = backend.commits.length;
    const committed = await callTool(rpc, tools.commit, { applicationId, stageId: stage.stageId });
    assert.equal(backend.commits.length, countBefore + 1);
    assert.equal(committed.committed.length, 1);
    assert.equal(committed.committed[0].published, false);
    const operation = backend.commits.at(-1).operations.find((entry) => entry.kind === 'upsert');
    assert.equal(operation.publish, false);
    assert.equal(operation.draft.moduleId, `${applicationId}_common`);
    assert.deepEqual(operation.draft.schemaProps.gatewayEditorDocument, document);
    const context = await callTool(rpc, tools.context, { applicationId });
    assert.equal(
      context.artifactCounts.total,
      1,
      'Commit must invalidate the compact context cache',
    );
    assert.equal(context.artifactCounts.byType.api, 1);
    const search = await callTool(rpc, tools.search, {
      applicationId,
      query: document.id,
      docType: 'api',
    });
    assert.equal(search.total, 1);
    assert.equal(search.hasMore, false);
    const reference = search.results.find((entry) => entry.fileId === document.id);
    assert.ok(reference, 'Committed API must be present in immediate context read');
    const reread = await callTool(rpc, tools.read, { applicationId, path: reference.path });
    assert.equal(reread.content.metadata.largeText, largeText);
    const byNode = await callTool(rpc, tools.read, {
      applicationId,
      fileId: `node-${document.id}`,
      docType: 'api',
    });
    assert.equal(byNode.ref.fileId, document.id);
    assert.equal(byNode.content.metadata.largeText, largeText);
    const replay = await callTool(rpc, tools.commit, { applicationId, stageId: stage.stageId });
    assert.equal(replay.replayed, true);
    assert.equal(backend.commits.length, countBefore + 1);
    const draftCallsBefore = backend.requests.filter(
      (request) => request.path === `/dde/runDraft/${document.id}`,
    ).length;
    const draft = await callTool(rpc, tools.run, {
      applicationId,
      fileId: `node-${document.id}`,
      mode: 'draft',
      method: 'POST',
      body: { sample: true },
    });
    assert.equal(draft.status, 200);
    assert.equal(draft.executionAttempted, true);
    assert.equal(draft.businessCode, 0);
    assert.deepEqual(draft.data, { code: 0, data: { endpoint: 'draft' } });
    const executed = backend.requests.findLast(
      (request) => request.path === `/dde/runDraft/${document.id}`,
    );
    assert.equal(executed.headers['x-locode-application-id'], applicationId);
    assert.equal(executed.headers['x-locode-reference-kind'], 'resource');

    assert.equal(
      backend.requests.filter((request) => request.path === `/dde/runDraft/${document.id}`).length,
      draftCallsBefore + 1,
    );
    assert.equal(
      backend.requests.some((request) => request.path.includes('/dde/runDraft/node-')),
      false,
    );
    const defaultDraft = await callTool(rpc, tools.run, { applicationId, fileId: document.id });
    assert.equal(defaultDraft.status, 200);
    assert.equal(defaultDraft.executionAttempted, true);
    assert.deepEqual(defaultDraft.data, { code: 0, data: { endpoint: 'draft' } });
    assert.equal(
      backend.requests.filter((request) => request.path === `/dde/runDraft/${document.id}`).length,
      draftCallsBefore + 2,
    );
    const published = await callTool(rpc, tools.run, {
      applicationId,
      fileId: document.id,
      mode: 'published',
    });
    assert.equal(published.status, 200);
    assert.equal(published.executionAttempted, true);
    assert.equal(published.businessCode, 0);
    assert.deepEqual(published.data, { code: 0, data: { endpoint: 'published' } });
  }
  const download = await rpc.request('tools/call', {
    name: tools.run,
    arguments: {
      applicationId,
      fileId: 'candidate-api',
      mode: 'published',
      method: 'GET',
      query: { download: '1' },
    },
  });
  assert.notEqual(download.isError, true);
  const file = download.structuredContent.result.file;
  assert.equal(file.fileName, 'fixture.bin');
  assert.equal(file.mimeType, 'application/octet-stream');
  assert.equal(file.byteLength, downloadBytes.length);
  assert.equal(file.sha256, createHash('sha256').update(downloadBytes).digest('hex'));
  assert.equal(file.encoding, 'base64');
  assert.deepEqual(Buffer.from(file.base64, 'base64'), downloadBytes);
  assert.ok(!JSON.stringify(download.content).includes(file.base64));
  assert.equal(backend.downloads.length, 1);
  assert.deepEqual(
    backend.commits[0].operations.find((entry) => entry.kind === 'upsert').draft.schemaProps,
    backend.commits[1].operations.find((entry) => entry.kind === 'upsert').draft.schemaProps,
    'Inline and localFiles must preserve exactly the same API document',
  );
  const aliasStage = await callTool(rpc, tools.stage, {
    applicationId,
    artifacts: [
      {
        docType: 'api',
        fileId: 'node-candidate-api',
        content: apiDocument('node-candidate-api', largeText),
      },
    ],
  });
  assert.equal(aliasStage.ok, true, JSON.stringify(aliasStage.issues));
  const writesBeforeAlias = backend.commits.length;
  await callTool(rpc, tools.commit, { applicationId, stageId: aliasStage.stageId });
  assert.equal(backend.commits.length, writesBeforeAlias + 1);
  const aliasWrite = backend.commits.at(-1).operations.find((entry) => entry.kind === 'upsert');
  assert.equal(aliasWrite.remoteId, 'candidate-api');
  assert.equal(aliasWrite.node.id, 'node-candidate-api');
  assert.equal(aliasWrite.draft.schemaProps.gatewayEditorDocument.id, 'candidate-api');
  const aliasReplay = await callTool(rpc, tools.commit, {
    applicationId,
    stageId: aliasStage.stageId,
  });
  assert.equal(aliasReplay.replayed, true);
  assert.equal(backend.commits.length, writesBeforeAlias + 1);

  const menuStart = backend.requests.length;
  for (const operation of [
    {
      action: 'create',
      moduleId: 'candidate-menu',
      moduleName: 'Candidate menu',
      parentId: null,
    },
    { action: 'delete', moduleId: 'candidate-menu' },
  ]) {
    const stage = await callTool(rpc, tools.menuStage, { applicationId, operations: [operation] });
    assert.equal(stage.ok, true, JSON.stringify(stage.issues));
    const commit = await callTool(rpc, tools.menuCommit, { applicationId, stageId: stage.stageId });
    assert.equal(commit.status, 'completed');
    const mutationCount = backend.requests.filter(isMutation).length;
    const replay = await callTool(rpc, tools.menuCommit, { applicationId, stageId: stage.stageId });
    assert.equal(replay.replayed, true);
    assert.equal(backend.requests.filter(isMutation).length, mutationCount);
  }
  const menuWrites = backend.requests.slice(menuStart).filter(isMutation);
  assert.deepEqual(
    menuWrites.map((request) => [request.method, request.path]),
    [
      ['PUT', `/app/module/menu/${applicationId}`],
      ['PUT', `/app/module/menu/${applicationId}`],
    ],
  );
  assert.equal(
    backend.requests.some((request) => isMutation(request) && request.path.includes('/publish/')),
    false,
    'Draft commits and menu changes must not invoke a domain publisher',
  );
  const contractChecks = await checkVersionFourContracts(rpc, backend);
  assert.deepEqual(backend.unexpected, []);
  t.diagnostic(
    JSON.stringify({
      mcp: packageJson.version,
      skills: skillPackage.version,
      skillCount: skillList.skills.length,
      workspaceCommits: backend.commits.length,
      largeArtifactBytes: Buffer.byteLength(largeText),
      menuWrites: menuWrites.length,
      autoPublishRequests: 0,
      canonicalSkillDigests: canonicalSkills.manifest.skills.length,
      nativeSkillDigests: installation.installed.length,
      layoutChecks,
      contractChecks,
    }),
  );
});

async function checkVersionFourContracts(rpc, backend) {
  const first = await callTool(rpc, tools.tree, { applicationId, limit: 1 });
  assert.equal('flatNodes' in first, false);
  assert.equal(first.nodes.length, 1);
  assert.ok(first.nodePage.matched > 1);
  const nodes = [...first.nodes];
  let offset = first.nodePage.nextOffset;
  while (offset !== null) {
    const page = await callTool(rpc, tools.tree, {
      applicationId,
      limit: 1,
      offset,
      expectedRevision: first.workspaceSync.revision,
    });
    nodes.push(...page.nodes);
    offset = page.nodePage.nextOffset;
  }
  assert.equal(nodes.length, first.nodePage.matched);
  assert.equal(new Set(nodes.map((node) => node.id)).size, nodes.length);
  assert.ok(nodes.every((node) => !('children' in node)));

  const original = await callTool(rpc, tools.read, {
    applicationId,
    fileId: 'candidate-api',
    docType: 'api',
  });
  const proposal = structuredClone(original.content);
  proposal.name = 'Reviewed candidate';
  proposal.metadata = { largeText: 'replacement'.repeat(20_000), enabled: false, count: 0 };
  const input = {
    applicationId,
    artifacts: [{ fileId: 'candidate-api', docType: 'api', content: proposal }],
    limit: 1,
  };
  const diffResponse = await callTool(rpc, tools.diff, input);
  assert.equal(diffResponse.applicationId, applicationId);
  const diffResult = diffResponse.result;
  const [diff] = diffResult;
  assert.equal(diff.changed, true);
  assert.ok(diff.changePage.total > 1);
  const expectedSnapshots = diffResult.map(({ snapshot }) => ({
    baseDigest: snapshot.baseDigest,
    proposedDigest: snapshot.proposedDigest,
  }));
  const changes = [...diff.changes];
  offset = diff.changePage.nextOffset;
  while (offset !== null) {
    const response = await callTool(rpc, tools.diff, { ...input, offset, expectedSnapshots });
    const [page] = response.result;
    assert.deepEqual(page.snapshot, diff.snapshot);
    changes.push(...page.changes);
    offset = page.changePage.nextOffset;
  }
  assert.equal(changes.length, diff.changePage.total);
  assert.equal(new Set(changes.map((change) => change.path)).size, changes.length);
  assert.ok(changes.every((change) => !('before' in change) && !('after' in change)));
  assert.ok(changes.some((change) => change.afterValue?.kind === 'boolean'));
  assert.ok(Buffer.byteLength(JSON.stringify(changes)) < 8_000);

  const publicationInput = { applicationId, fileId: 'candidate-api', docType: 'api' };
  const writesBeforePreview = backend.requests.filter(isMutation).length;
  const preview = await callTool(rpc, tools.publish, publicationInput);
  assert.equal(preview.ok, true, JSON.stringify(preview));
  assert.equal(preview.writeAttempted, false);
  assert.equal(preview.requiresConfirmation, true);
  assert.equal(backend.requests.filter(isMutation).length, writesBeforePreview);
  const staleResponse = await rpc.request('tools/call', {
    name: tools.publish,
    arguments: {
      ...publicationInput,
      confirmPublish: true,
      expectedDraftDigest: 'stale-digest',
    },
  });
  assert.equal(staleResponse.isError, true);
  const stale = staleResponse.structuredContent.result;
  assert.equal(stale.ok, false);
  assert.equal(stale.writeAttempted, false);
  assert.equal(backend.requests.filter(isMutation).length, writesBeforePreview);
  const published = await callTool(rpc, tools.publish, {
    ...publicationInput,
    confirmPublish: true,
    expectedDraftDigest: preview.status.draftDigest,
  });
  assert.equal(published.ok, true, JSON.stringify(published));
  assert.equal(published.readback, 'observed');
  assert.equal(published.status.publishedDigest, preview.status.draftDigest);
  assert.equal(backend.requests.filter(isMutation).length, writesBeforePreview + 1);
  const write = backend.requests.findLast((request) => request.path.includes('/publish/'));
  assert.equal(write.headers['x-project-generation'], '7');
  assert.deepEqual(write.body, { expectedDraftDigest: preview.status.draftDigest });

  const uncertain = await callTool(rpc, tools.stage, {
    applicationId,
    artifacts: [{ docType: 'api', content: apiDocument('candidate-uncertain', 'uncertain') }],
  });
  assert.equal(uncertain.ok, true, JSON.stringify(uncertain));
  backend.behavior.loseNextCommit = true;
  backend.behavior.hideReceipts = true;
  const before = backend.commits.length;
  for (let attempt = 0; attempt < 2; attempt++) {
    const failure = await rpc.request('tools/call', {
      name: tools.commit,
      arguments: { applicationId, stageId: uncertain.stageId },
    });
    assert.equal(failure.isError, true);
    assert.match(JSON.stringify(failure), /read-before-retry/);
    assert.equal(backend.commits.length, before + 1, 'Unknown commits must never replay POST');
  }
  const writesBeforeResolution = backend.requests.filter(isMutation).length;
  const resolution = await callTool(rpc, tools.resolveUncertain, {
    applicationId,
    stageId: uncertain.stageId,
  });
  assert.equal(resolution.status, 'unknown');
  assert.equal(resolution.writeAttempted, false);
  assert.equal(backend.requests.filter(isMutation).length, writesBeforeResolution);
  backend.behavior.hideReceipts = false;
  const recovered = await callTool(rpc, tools.commit, {
    applicationId,
    stageId: uncertain.stageId,
  });
  assert.equal(recovered.status, 'completed');
  assert.equal(backend.commits.length, before + 1);
  assert.equal(backend.requests.filter(isMutation).length, writesBeforeResolution);
  const readback = await callTool(rpc, tools.read, {
    applicationId,
    fileId: 'candidate-uncertain',
    docType: 'api',
  });
  assert.equal(readback.content.metadata.largeText, 'uncertain');
  return {
    treeNodes: nodes.length,
    diffChanges: changes.length,
    explicitPublishes: 1,
    uncertainPosts: 1,
  };
}

function canonicalSkillText(bundle, name, path) {
  const file = bundle.filesBySkill.get(name)?.find((entry) => entry.relativePath === path);
  assert.ok(file, `Canonical skill resource missing: ${name}/${path}`);
  return file.content.toString('utf8');
}

async function assertInstalledGatewayContracts(skillsRoot, skillHome, fixtureRoot) {
  const nativeReferences = join(skillHome, '.agents/skills/locode-api/references');
  const definition = await readFile(
    join(nativeReferences, 'nodes/gateway-data-proc/define-data.md'),
    'utf8',
  );
  const usage = await readFile(
    join(nativeReferences, 'usage/gateway-data-proc/define-data.md'),
    'utf8',
  );
  assert.match(definition, /`input`: [^\n]*; any/);
  assert.match(definition, /`output`: [^\n]*; any/);
  assert.match(usage, /object, array or scalar/);
  assert.match(usage, /prior node's output to this node's `input`/);
  assert.equal(
    existsSync(join(skillsRoot, 'dist/skills/locode-api/scripts/validate-api-json.mjs')),
    false,
  );

  const fixture = async (name) =>
    JSON.parse(
      await readFile(
        new URL(`../packages/schema/validation/fixtures/${name}.api.json`, import.meta.url),
        'utf8',
      ),
    );
  const currentPhase = await fixture('current-phase');
  const bodyLookup = await fixture('body-lookup');
  const oldPaging = structuredClone(currentPhase);
  oldPaging.nodes[1].config.pageNo = { __type__: 'variable', value: '__request_params.current' };
  const badMap = structuredClone(bodyLookup);
  badMap.nodes[1].config.queryParams = 'not-a-map';
  const badTemplate = structuredClone(bodyLookup);
  badTemplate.nodes[1].config.queryParams.recordCode.value = '=__request_body.[';
  const cases = [
    [currentPhase, []],
    [bodyLookup, []],
    [oldPaging, ['gateway.paginationPageNoReference']],
    [badMap, ['gateway.queryParamsObjectRequired']],
    [badTemplate, ['gateway.parameterExpressionMalformed']],
  ];
  const script = join(skillsRoot, 'dist/skills/locode/scripts/validate-locode-json.mjs');
  for (const [index, [content, codes]] of cases.entries()) {
    const path = join(fixtureRoot, `installed-validation-${index}.api.json`);
    await writeFile(path, JSON.stringify(content));
    const report = JSON.parse(
      execFileSync(process.execPath, [script, path], {
        encoding: 'utf8',
        cwd: fixtureRoot,
        timeout: 20_000,
      }),
    );
    assert.deepEqual(report.failures, []);
    assert.equal(report.files, 1);
    assert.equal(report.issueCount, codes.length);
    assert.deepEqual(
      report.reports[0].issues.map((entry) => entry.code),
      codes,
    );
  }
}

function assertLayoutInputSchema(schema) {
  assert.deepEqual(schema.required, ['document']);
  assert.equal(schema.additionalProperties, false);
  assert.deepEqual(schema.properties.operation.enum, ['optimize', 'rearrange', 'route']);
  assert.deepEqual(schema.properties.manualRoutes.enum, ['preserve', 'reset']);
  const scopes = schema.properties.scope.oneOf;
  assert.equal(scopes.length, 2);
  const all = scopes.find((entry) => entry.properties.type.const === 'all');
  const selection = scopes.find((entry) => entry.properties.type.const === 'selection');
  assert.ok(all);
  assert.ok(selection);
  for (const entry of [all, selection]) {
    assert.deepEqual(entry.required, ['type']);
    assert.equal(entry.additionalProperties, false);
  }
  for (const name of ['nodeIds', 'groupIds', 'stageIds']) {
    assert.equal(selection.properties[name].type, 'array');
    assert.equal(selection.properties[name].items.type, 'string');
    assert.equal(selection.properties[name].uniqueItems, true);
  }
  for (const collection of ['nodes', 'groups', 'stages']) {
    const layout = schema.properties.document.properties[collection].items.properties.layout;
    assert.equal(layout.properties.version.const, 1);
    assert.deepEqual(layout.properties.mode.enum, ['auto', 'manual']);
    assert.equal(layout.properties.fixed.type, 'boolean');
    assert.deepEqual(layout.required, ['version', 'mode']);
    assert.equal(layout.additionalProperties, false);
  }
}

async function checkPureLayout(rpc, backend) {
  const requestCount = backend.requests.length;
  const commitCount = backend.commits.length;
  const source = {
    id: 'candidate-layout',
    name: '发布候选布局',
    type: 'workflow-flow',
    attrs: { moduleId: 'business', flowDesc: '保留业务信息' },
    nodes: [
      { id: 'start', type: 'start', x: 0, y: 0, properties: { nodeName: '开始' } },
      {
        id: 'work',
        type: 'auto',
        x: 0,
        y: 0,
        properties: { nodeName: '办理', optType: 'S', optParam: 'return true' },
      },
      { id: 'end', type: 'end', x: 0, y: 0, properties: { nodeName: '结束' } },
    ],
    edges: [
      { id: 'a', startNodeId: 'start', endNodeId: 'work', properties: { transName: '开始办理' } },
      { id: 'b', startNodeId: 'work', endNodeId: 'end', properties: { transName: '完成' } },
    ],
    variables: [{ name: 'business', token: 'caller-owned-data' }],
    viewport: { x: 19, y: 23, zoom: 0.7 },
  };
  const result = await callTool(rpc, tools.layout, {
    document: source,
    direction: 'vertical',
    operation: 'rearrange',
    scope: { type: 'all' },
    manualRoutes: 'preserve',
  });
  assert.equal(result.status, 'candidate');
  assert.ok(result.changes.nodeIds.length > 0);
  assert.ok(Array.isArray(result.protection));
  assert.ok(Number.isFinite(result.metrics.before.area));
  assert.ok(Number.isFinite(result.metrics.after.area));
  assert.equal(result.quality.nodeOverlaps, 0);
  assert.equal(result.quality.edgeNodeHits, 0);
  assert.deepEqual(
    result.quality.issues.filter((issue) => issue.severity === 'error'),
    [],
  );
  assert.deepEqual(result.document.attrs, { ...source.attrs, layoutDirection: 'vertical' });
  assert.deepEqual(result.document.variables, source.variables);
  assert.deepEqual(result.document.viewport, source.viewport);
  assert.deepEqual(
    result.document.nodes.map(({ id, type, properties }) => ({ id, type, properties })),
    source.nodes.map(({ id, type, properties }) => ({ id, type, properties })),
  );
  assert.deepEqual(
    result.document.edges.map(({ id, startNodeId, endNodeId, properties }) => ({
      id,
      startNodeId,
      endNodeId,
      properties,
    })),
    source.edges,
  );

  const legacy = structuredClone(result.document);
  for (const node of legacy.nodes) delete node.layout;
  const protectedResult = await callTool(rpc, tools.layout, { document: legacy });
  assert.equal(protectedResult.status, 'unchanged');
  assert.deepEqual(protectedResult.document, legacy);
  assert.deepEqual(protectedResult.changes.nodeIds, []);
  for (const node of legacy.nodes)
    assert.ok(
      protectedResult.protection.some((entry) => entry.kind === 'node' && entry.id === node.id),
    );

  const fixed = structuredClone(result.document);
  const fixedNode = fixed.nodes.find((node) => node.id === 'work');
  fixedNode.layout = { version: 1, mode: 'auto', fixed: true };
  const fixedResult = await callTool(rpc, tools.layout, {
    document: fixed,
    operation: 'rearrange',
    scope: { type: 'selection', nodeIds: ['work'] },
    manualRoutes: 'reset',
  });
  assert.notEqual(fixedResult.status, 'blocked', JSON.stringify(fixedResult.quality.issues));
  assert.deepEqual(
    fixedResult.document.nodes,
    fixed.nodes,
    'Fixed and outside nodes must stay exact',
  );
  assert.deepEqual(fixedResult.document.viewport, fixed.viewport);
  assert.deepEqual(fixedResult.changes.nodeIds, []);
  assert.ok(
    fixedResult.protection.some(
      (entry) => entry.kind === 'node' && entry.id === 'work' && entry.reason === 'fixed',
    ),
  );

  const manual = structuredClone(result.document);
  for (const edge of manual.edges) edge.layout.mode = 'manual';
  const routed = await callTool(rpc, tools.layout, { document: manual, operation: 'route' });
  assert.notEqual(routed.status, 'blocked', JSON.stringify(routed.quality.issues));
  assert.deepEqual(routed.document.nodes, manual.nodes);
  assert.deepEqual(routed.document.edges, manual.edges);
  assert.deepEqual(routed.changes.nodeIds, []);

  const blocked = await callTool(rpc, tools.layout, {
    document: legacy,
    operation: 'rearrange',
    scope: { type: 'selection', nodeIds: ['missing'] },
  });
  assert.equal(blocked.status, 'blocked');
  assert.deepEqual(blocked.document, legacy, 'An unknown selection must not fall back to all');
  assert.equal(backend.commits.length, commitCount, 'A layout candidate must never commit');
  assert.equal(
    backend.requests.length,
    requestCount,
    'Layout previews must not access the backend',
  );
  return { calls: 5, version: result.version, backendRequests: 0, backendWrites: 0 };
}

function apiDocument(id, largeText) {
  return {
    id,
    name: id,
    type: 'api-gateway',
    meta: { taskType: 'P', routeUrl: `/${id}`, requestBodyType: 'obj' },
    nodes: [
      {
        id: 'start',
        kind: 'start',
        label: 'Start',
        position: { x: 0, y: 0 },
        config: { httpMethod: 'POST', path: `/${id}` },
      },
      {
        id: 'end',
        kind: 'end',
        label: 'End',
        position: { x: 300, y: 0 },
        config: { resultType: 'data', returnData: { ok: true } },
      },
    ],
    edges: [
      {
        id: 'start-end',
        source: 'start',
        sourceHandle: 'request',
        target: 'end',
        targetHandle: 'result',
      },
    ],
    metadata: { largeText },
  };
}

function isMutation(request) {
  return ['POST', 'PUT', 'PATCH', 'DELETE'].includes(request.method);
}

function createBackend() {
  const requests = [];
  const downloads = [];
  const unexpected = [];
  const commits = [];
  const drafts = new Map();
  const receipts = new Map();
  const publication = new Map();
  const behavior = { loseNextCommit: false, hideReceipts: false };
  const modules = new Map([
    [
      `${applicationId}_common`,
      {
        applicationId,
        moduleId: `${applicationId}_common`,
        moduleName: '通用模块',
        moduleType: 'C',
      },
    ],
  ]);
  const application = { applicationId, topUnit, appName: 'Candidate test', generation: '7' };
  let revision = 0;
  let menuRevision = 0;
  const fileTree = { version: 1, applicationId, updatedAt: '', nodes: [], tombstones: [] };
  const server = createServer(async (request, response) => {
    const path = new URL(request.url, 'http://localhost').pathname.replace(/^\/api/, '');
    const method = request.method;
    let text = '';
    for await (const chunk of request) text += chunk;
    const body = text ? JSON.parse(text) : undefined;
    requests.push({ method, path, body, headers: request.headers });
    response.setHeader('Content-Type', 'application/json');
    const send = (data) => response.end(JSON.stringify({ code: 0, data }));
    if (path === '/sys/auth/userTenants')
      return send([{ topUnit, tenantName: 'Candidate tenant' }]);
    if (path === '/app/info') return send({ list: [application], pageDesc: { totalRows: 1 } });
    if (path === `/app/info/${applicationId}`) return send(application);
    if (path === `/app/module/list/${applicationId}`) return send([...modules.values()]);
    if (path === `/app/module/menu/${applicationId}`) {
      if (method === 'PUT') {
        assert.equal(request.headers['x-project-generation'], '7');
        assert.equal(body.expectedFingerprint, `menu-${menuRevision}`);
        for (const id of body.deleteModuleIds) modules.delete(id);
        for (const patch of body.updates) Object.assign(modules.get(patch.moduleId), patch);
        for (const row of body.creates) modules.set(row.moduleId, row);
        menuRevision++;
      } else assert.equal(method, 'GET');
      return send({
        applicationId,
        fingerprint: `menu-${menuRevision}`,
        modules: [...modules.values()].filter((row) => row.moduleType === 'O'),
      });
    }
    if (path === `/app/workspace/${applicationId}/snapshot`) {
      return send({ mode: 'v2', revision: String(revision), generation: '7', fileTree });
    }
    if (path === `/app/workspace/${applicationId}/commit` && method === 'POST') {
      assert.equal(body.expectedGeneration, '7');
      assert.equal(body.baseRevision, String(revision));
      commits.push(body);
      for (const operation of body.operations) {
        if (operation.node) {
          const id =
            operation.node.type === 'file' ? `node-${operation.node.remoteId}` : operation.node.id;
          fileTree.nodes = [
            ...fileTree.nodes.filter((node) => node.id !== id),
            { ...operation.node, id },
          ];
        }
        if (operation.draft) drafts.set(operation.remoteId, operation.draft);
      }
      const receipt = {
        status: 'committed',
        applicationId,
        operationId: body.operationId,
        transactionId: body.transactionId,
        generation: '7',
        revision: String(++revision),
        fileTree,
        artifacts: body.operations
          .filter((operation) => operation.draft)
          .map((operation) => ({
            nodeId: `node-${operation.remoteId}`,
            remoteId: operation.remoteId,
            docType: operation.docType,
            moduleId: operation.draft.moduleId,
          })),
      };
      receipts.set(body.operationId, structuredClone(receipt));
      if (behavior.loseNextCommit) {
        behavior.loseNextCommit = false;
        response.destroy();
        return;
      }
      return send(receipt);
    }
    if (path.startsWith(`/app/workspace/${applicationId}/operations/`)) {
      const operationId = path.split('/').at(-1);
      const result = behavior.hideReceipts ? undefined : receipts.get(operationId);
      return send({
        applicationId,
        operationId,
        status: result ? 'committed' : 'unknown',
        generation: '7',
        currentRevision: String(revision),
        ...(result ? { result } : { reason: 'OUTCOME_UNKNOWN' }),
      });
    }
    if (path === '/dde/info/publication-status')
      return send(
        [...drafts.keys()].map((id) => ({
          optApiId: id,
          status: publication.has(id) ? 'published' : 'unpublished',
          hasPublishedVersion: publication.has(id),
          draftDigest: `candidate-digest-${id}`,
          publishedDigest: publication.get(id) ?? null,
          contentRevision: String(revision),
        })),
      );
    if (path.startsWith('/dde/info/publish/') && method === 'POST') {
      const id = path.split('/').at(-1);
      assert.equal(body.expectedDraftDigest, `candidate-digest-${id}`);
      publication.set(id, body.expectedDraftDigest);
      return send({ optApiId: id });
    }
    if (path === '/dde/info/draft/query') return send([...drafts.values()]);
    if (
      path === '/page/info/draft/query' ||
      path === '/flow/define/draft/query' ||
      path === `/app/document/list/${applicationId}`
    )
      return send([]);
    if (path.startsWith('/dde/info/draft/')) {
      const draft = drafts.get(path.slice('/dde/info/draft/'.length));
      if (draft) return send(draft);
      response.statusCode = 404;
      return response.end(JSON.stringify({ code: 404, message: 'Unknown draft' }));
    }
    if (
      path === '/dde/run/candidate-api' &&
      new URL(request.url, 'http://localhost').searchParams.get('download') === '1'
    ) {
      downloads.push(path);
      response.setHeader('Content-Type', 'application/octet-stream');
      response.setHeader('Content-Disposition', 'attachment; filename="fixture.bin"');
      return response.end(downloadBytes);
    }
    if (path.startsWith('/dde/runDraft/')) return send({ endpoint: 'draft' });
    if (path.startsWith('/dde/run/')) return send({ endpoint: 'published' });
    if (path.startsWith('/dde/info/') && drafts.has(path.split('/').at(-1)))
      return send(drafts.get(path.split('/').at(-1)));
    unexpected.push({ method, path });
    response.statusCode = 500;
    response.end(JSON.stringify({ code: 500, message: `Unexpected request ${method} ${path}` }));
  });
  return { server, requests, downloads, unexpected, commits, behavior };
}

async function callTool(rpc, name, args) {
  const result = await rpc.request('tools/call', { name, arguments: args });
  assert.notEqual(result.isError, true, `${name}: ${JSON.stringify(result)}`);
  return result.structuredContent.result;
}

function createRpcClient(child) {
  let nextId = 0;
  let stdout = '';
  let stderr = '';
  const pending = new Map();
  const fail = (error) => {
    for (const waiter of pending.values()) {
      clearTimeout(waiter.timer);
      waiter.reject(error);
    }
    pending.clear();
  };
  child.stderr.on('data', (chunk) => {
    stderr = `${stderr}${chunk}`.slice(-8_000);
  });
  child.stdout.on('data', (chunk) => {
    stdout += chunk;
    for (;;) {
      const newline = stdout.indexOf('\n');
      if (newline < 0) break;
      const line = stdout.slice(0, newline).trim();
      stdout = stdout.slice(newline + 1);
      if (!line) continue;
      let message;
      try {
        message = JSON.parse(line);
      } catch (error) {
        fail(error);
        child.kill();
        return;
      }
      const waiter = pending.get(message.id);
      if (!waiter) continue;
      pending.delete(message.id);
      clearTimeout(waiter.timer);
      if (message.error) waiter.reject(new Error(JSON.stringify(message.error)));
      else waiter.resolve(message.result);
    }
  });
  child.once('error', fail);
  child.once('exit', (code, signal) => fail(new Error(`MCP exited ${code}/${signal}: ${stderr}`)));
  return {
    request(method, params) {
      const id = ++nextId;
      return new Promise((resolveRequest, reject) => {
        const timer = setTimeout(() => {
          pending.delete(id);
          reject(new Error(`Timeout: ${method}: ${stderr}`));
        }, 30_000);
        pending.set(id, { resolve: resolveRequest, reject, timer });
        child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', id, method, params })}\n`);
      });
    },
    notify(method, params) {
      child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', method, params })}\n`);
    },
  };
}
