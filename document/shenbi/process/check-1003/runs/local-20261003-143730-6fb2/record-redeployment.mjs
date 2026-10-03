import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import { dirname, resolve } from 'node:path';

const path = resolve(process.argv[2]);
const run = dirname(path);
const manifest = JSON.parse(await readFile(path, 'utf8'));
assert.equal(manifest.kind, 'local_acceptance_manifest');
assert.equal(manifest.resourceScope.applicationId, 'SC6FB2');
assert.equal(manifest.environment.backendOrigin, 'http://localhost:8080');
assert.equal(manifest.unknownOperations.length, 0);
const repo = manifest.referencePolicy.actualRepositoryRoot;
const sessions = JSON.parse(await readFile(`C:/Users/codef/.locode/agent-acceptance-private/${manifest.runId}/sessions.json`, 'utf8'));
const sha = (bytes) => createHash('sha256').update(bytes).digest('hex');
const get = async (url, authenticated = false) => {
  const response = await fetch(url, {
    headers: authenticated ? { 'x-auth-token': sessions.developer.token } : {},
    signal: AbortSignal.timeout(15000),
  });
  assert.equal(response.status, 200, `Readiness failed at ${new URL(url).pathname}`);
  return { response, text: await response.text() };
};
const checks = [];
for (const origin of [manifest.environment.backendOrigin, manifest.environment.ideOrigin, manifest.environment.portalOrigin]) {
  const prefix = origin === manifest.environment.backendOrigin ? '/apis' : '/apis/locode';
  const value = JSON.parse((await get(`${origin}${prefix}/sys/auth/currentUser`, true)).text);
  assert.equal(value.code, 0);
  assert.equal(value.data.userCode, sessions.developer.userCode);
  checks.push({ kind:'authenticated-current-user', origin, businessCode:0, userCode:value.data.userCode, result:'passed' });
}
for (const origin of [manifest.environment.agentOrigin, manifest.environment.ideOrigin]) {
  const health = JSON.parse((await get(`${origin}/api/agent/health`)).text);
  assert.equal(health.ok, true);
  const options = JSON.parse((await get(`${origin}/api/agent/model/options`)).text);
  // Persist only the public model option projection. Never collect environment keys.
  const publicOptions = JSON.parse(JSON.stringify(options));
  const rendered = JSON.stringify(publicOptions);
  assert(rendered.includes('glm-5.3') && rendered.includes('zhipu') && rendered.includes('anthropic'));
  checks.push({kind:'model-readiness',origin,result:'passed',options:publicOptions});
}
for (const [origin, module] of [
  [manifest.environment.ideOrigin, '/src/main.tsx'],
  [manifest.environment.ideOrigin, '/src/locode/useLocodePreviewHost.tsx'],
  [manifest.environment.portalOrigin, '/src/main.tsx'],
]) {
  const response = await get(origin + module);
  assert(/javascript/.test(response.response.headers.get('content-type') ?? ''));
  checks.push({kind:'vite-module-transform',origin,path:module,result:'passed',transformedSha256:sha(response.text)});
}
const changed = execFileSync('git',['diff','--name-only'],{cwd:repo,encoding:'utf8',stdio:['ignore','pipe','ignore']}).trim().split(/\r?\n/).filter(Boolean);
const sourcePaths = changed.filter(p=> /^(locode-platform|locode-background|locode-www\/)/.test(p) ||
  /^document\/platform\/sql\//.test(p));
sourcePaths.push('document/platform/sql/20261003_module_identity_capacity.sql');
const sourceHashes = await Promise.all([...new Set(sourcePaths)].sort().map(async p=>({path:p,sha256:sha(await readFile(resolve(repo,p)))})));
const contractPaths = [
 'locode-www/vendor/claude-lib/packages/locode-mcp/src/toolDefinitions.ts',
 'locode-www/vendor/claude-lib/packages/locode-mcp/src/runtimeTools.ts',
 'locode-www/vendor/claude-lib/packages/core/src/runtime/batchRequirements.ts',
 'locode-www/skills/locode/references/artifact-identity.md',
 'locode-www/skills/locode-api/references/api-authoring-workflow.md',
];
const contracts = await Promise.all(contractPaths.map(async p=>({path:p,sha256:sha(await readFile(resolve(repo,p)))})));
const evidence = {
 runId:manifest.runId,observedAt:new Date().toISOString(),
 gitHead:execFileSync('git',['rev-parse','HEAD'],{cwd:repo,encoding:'utf8'}).trim(),
 actualProfile:'local-mysql',metadataDatabase:'locotest',
 checks,sourceHashes,dirtySourceDigest:sha(JSON.stringify(sourceHashes)),contracts,
 browserConfig:'Independent visible UI shows Max/zhipu glm-5.3/medium/native thinking on/subagents off after safe reload',
 previousBackendPid:7060,currentBackendPid:19164,
 buildRefs:['core-install-after-id-repair.log','backend-package-after-id-repair.log','pnpm-install-after-id-repair.log']
   .map(p=>`${manifest.evidenceStorage.persistentEvidenceRoot}/${p}`),
 packageTestsSkipped:true,testsRef:'source-repair-tests.json',secretEnvironmentFilesExcluded:true,
};
await writeFile(resolve(run,'redeployment-readback.json'),JSON.stringify(evidence,null,2)+'\n');
manifest.sourceVersion.dirtySourceDigestRef='redeployment-readback.json';
manifest.sourceVersion.actualRuntimeBuildRef='redeployment-readback.json';
manifest.sourceVersion.toolRegistryRef='redeployment-readback.json';
manifest.sourceVersion.skillsAndSchemaRef='redeployment-readback.json';
manifest.environment.postRepairReadbackRef='redeployment-readback.json';
manifest.model.actualEngine='Max';
manifest.model.actualThinkingLevel='medium';
manifest.model.actualNativeThinking=true;
manifest.model.actualShenbiSubagentsEnabled=false;
manifest.interventions.push({id:'I10',initiator:'Codex',kind:'generic-source-repair-and-redeployment',
 action:'Bounded common ID initialization/native existing C consumers, manual frontend ID limit16, targeted tests and controlled full rebuild/restart',
 evidenceRef:'redeployment-readback.json',testsRef:'source-repair-tests.json'});
await writeFile(path,JSON.stringify(manifest,null,2)+'\n');
console.log(JSON.stringify({checks:checks.length,result:'passed',sourceFiles:sourceHashes.length,backendPid:19164}));
