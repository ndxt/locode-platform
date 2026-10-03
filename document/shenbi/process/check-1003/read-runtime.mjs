import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import { dirname, resolve } from 'node:path';

assert(process.argv[2] && process.argv[3], 'Explicit manifest and current build proof required');
const manifestPath = resolve(process.argv[2]);
const manifest = JSON.parse(await readFile(manifestPath, 'utf8'));
assert.equal(manifest.kind, 'local_acceptance_manifest');
assert.equal(manifest.frozen, true);
assert.equal(manifest.resourceScope.applicationId, 'SC6FB2');
const buildProofPath = resolve(process.argv[3]);
const buildProof = JSON.parse(await readFile(buildProofPath, 'utf8'));
const repo = manifest.referencePolicy.actualRepositoryRoot;
const sessions = JSON.parse(
  await readFile(
    `C:/Users/codef/.locode/agent-acceptance-private/${manifest.runId}/sessions.json`,
    'utf8',
  ),
);
assert.equal(sessions.developer.userCode, 'Up2s66wx');
assert.equal(sessions.developer.topUnit, manifest.environment.actualTopUnit);
const sha = (bytes) => createHash('sha256').update(bytes).digest('hex');
const checks = [];
async function get(origin, route, auth = false) {
  assert.equal(new URL(origin).hostname, 'localhost');
  const response = await fetch(origin + route, {
    headers: auth ? { 'x-auth-token': sessions.developer.token } : {},
    redirect: 'error',
    signal: AbortSignal.timeout(15000),
  });
  const raw = await response.text();
  assert.equal(response.status, 200, `Runtime read failed: ${route}`);
  return { raw, status: response.status, contentType: response.headers.get('content-type') };
}
for (const origin of [
  manifest.environment.backendOrigin,
  manifest.environment.ideOrigin,
  manifest.environment.portalOrigin,
]) {
  const prefix = origin === manifest.environment.backendOrigin ? '/apis' : '/apis/locode';
  const response = await get(origin, prefix + '/sys/auth/currentUser', true);
  const value = JSON.parse(response.raw);
  assert.equal(value.code, 0);
  assert.equal(value.data.userCode, sessions.developer.userCode);
  checks.push({
    kind: 'authenticated-current-user',
    origin,
    httpStatus: response.status,
    businessCode: value.code,
    userCode: value.data.userCode,
    sessionReused: true,
    result: 'passed',
  });
}
for (const origin of [manifest.environment.agentOrigin, manifest.environment.ideOrigin]) {
  const health = JSON.parse((await get(origin, '/api/agent/health')).raw);
  assert.equal(health.ok, true);
  checks.push({ kind: 'agent-health', origin, result: 'passed' });
  const options = JSON.parse((await get(origin, '/api/agent/model/options')).raw);
  const serialized = JSON.stringify(options);
  assert(
    serialized.includes('zhipu') &&
      serialized.includes('glm-5.3') &&
      serialized.includes('anthropic'),
  );
  // The public endpoint may grow fields; persist only the frozen names, never arbitrary payloads.
  checks.push({
    kind: 'public-model-options',
    origin,
    result: 'passed',
    containsFrozenProvider: true,
    containsFrozenModel: true,
    containsFrozenApiFormat: true,
  });
}
for (const [origin, route] of [
  [manifest.environment.ideOrigin, '/src/main.tsx'],
  [manifest.environment.ideOrigin, '/src/locode/useLocodePreviewHost.tsx'],
  [manifest.environment.portalOrigin, '/src/main.tsx'],
]) {
  const response = await get(origin, route);
  assert(/javascript/.test(response.contentType ?? ''));
  checks.push({
    kind: 'affected-vite-module',
    origin,
    route,
    transformedSha256: sha(response.raw),
    result: 'passed',
  });
}
const sourcePaths = [
  'locode-platform-core/src/main/java/net/locode/platform/ontology/validation/OntologySourceScope.java',
  'locode-www/vendor/claude-lib/packages/core/src/runtime/batchProgress.ts',
  'locode-www/vendor/claude-lib/packages/core/src/runtime/batchDatabaseAllocation.ts',
  'locode-www/vendor/claude-lib/packages/core/src/tools/todo/createTodoWriteTool.ts',
  'locode-www/vendor/claude-lib/packages/core/src/tools/file/createEditTool.ts',
  'locode-www/vendor/claude-lib/packages/core/src/tools/types.ts',
  'locode-www/vendor/claude-lib/packages/core/src/vendor/claude-code-core/QueryEngine.ts',
  'locode-www/vendor/claude-lib/packages/core/src/vendor/claude-code-core/toolExecution.ts',
  'locode-www/vendor/claude-lib/packages/locode-mcp/src/ontologyVerification.ts',
  'locode-www/vendor/claude-lib/packages/locode-mcp/src/runtimeTools.ts',
  'locode-www/packages/agent-pi/src/runtime.ts',
  'locode-www/skills/locode/SKILL.md',
  'locode-www/skills/locode-db/SKILL.md',
  'locode-www/skills/locode-db/references/validation-rules.md',
  'locode-www/skills/locode/references/durable-task-workflow.md',
];
const sourceHashes = await Promise.all(
  sourcePaths.map(async (path) => ({ path, sha256: sha(await readFile(resolve(repo, path))) })),
);
const evidence = {
  kind: 'independent_runtime_readiness',
  runId: manifest.runId,
  observedAt: new Date().toISOString(),
  method: 'GET-only',
  result: 'passed',
  checks,
  gitHead: execFileSync('git', ['rev-parse', 'HEAD'], { cwd: repo, encoding: 'utf8' }).trim(),
  buildProofRef: buildProofPath.replaceAll('\\', '/'),
  buildProofSha256: sha(await readFile(buildProofPath)),
  buildProof,
  sourceHashes,
  sourceDigest: sha(JSON.stringify(sourceHashes)),
  browserSessionConfiguration: 'unverified; requires separate current UI observation',
  noNewLogin: true,
  noModelProbe: true,
  businessWrites: 0,
  businessAcceptance: 'unverified',
  secretEnvironmentFilesExcluded: true,
};
const output = resolve(
  dirname(manifestPath),
  `runtime-readiness-${Date.now()}-${randomUUID().slice(0, 8)}.json`,
);
const bytes = JSON.stringify(evidence, null, 2) + '\n';
await writeFile(output, bytes);
console.log(
  JSON.stringify({ output, sha256: sha(bytes), checks: checks.length, result: evidence.result }),
);
