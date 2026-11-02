import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
// Exercise the packages from their actual workspace consumer, whose manifest declares them.
const consumerDir = path.resolve(rootDir, 'packages/locode-bridge');
const runtimePackageName = '@local/claude-code-agent-runtime';
const corePackageName = '@local/claude-code-agent-core';
const webPackageName = '@local/claude-code-agent-web';
const webUiPackageName = '@local/claude-code-agent-web-ui';

const coreExports = importExportKeys(corePackageName);
assert(coreExports.includes('createClaudeCodeAgentRuntime'));
assert(coreExports.includes('PermissionChannel'));
assert(coreExports.includes('requestTurnLimitExtension'));
assert(coreExports.includes('AGENT_TURN_LIMIT_PERMISSION_NAME'));
assert(coreExports.includes('clipCompactText'));
assert(coreExports.includes('COMPACT_FILE_REFERENCE_POLICY'));
assert(coreExports.includes('hasSkillInstructions'));
assert(coreExports.includes('skillInstructionMetadata'));
assert(coreExports.includes('projectResourceMessages'));
assert(coreExports.includes('measureModelContext'));
assert(coreExports.includes('formatToolInputValidationIssue'));
assert(coreExports.includes('isSkillReferenceUri'));
assert(coreExports.includes('isInternalRecoveryPrompt'));
for (const name of ['resolveSubagentBudget', 'projectAgentDefinitions', 'formatAgentDefinitions'])
  assert(coreExports.includes(name));
assert(coreExports.includes('ToolLoopGuard'));
assert(!coreExports.includes('ToolFailureGuard'));
assert(coreExports.includes('createToolSearchTool'));
assert(coreExports.includes('partitionDelegationToolCalls'));
for (const name of [
  'batchReport',
  'batchSummary',
  'persistBatch',
  'restoreBatch',
  'verifyBatchTargets',
  'businessProgressArtifactFingerprint',
  'artifactPublicationEvidence',
  'ResearchSourceCatalog',
  'createModelResearchSearchProvider',
])
  assert(coreExports.includes(name));
assert(coreExports.includes('createAnthropicCompatibleModelAdapter'));
assert(coreExports.includes('createModelAdapter'));
assert(coreExports.includes('createOpenAICompatibleModelAdapter'));
assert(!coreExports.includes('createNodeWorkspaceAdapter'));
assert(!coreExports.includes('createLocalStorageAdapter'));
assert(!coreExports.includes('createFileSystemAgentProvider'));
assertImportFails(`${corePackageName}/vendor/claude-code-core/QueryEngine`);
assertImportFails(`${corePackageName}/tools/createToolPool`);
assertImportFails(`${corePackageName}/runtime/ClaudeCodeRuntime`);

const nodeExports = importExportKeys(runtimePackageName);
assert(nodeExports.includes('createNodeResearchSourceService'));
assert(nodeExports.includes('createZhipuResearchSearchProvider'));
assert(nodeExports.includes('createModelAdapter'));
assert(nodeExports.includes('createNodeWorkspaceAdapter'));
assert(nodeExports.includes('createLocalStorageAdapter'));
assert(nodeExports.includes('createFileSystemAgentProvider'));

const browserExports = importExportKeys(runtimePackageName, ['--conditions=browser']);
assert(browserExports.includes('createClaudeCodeAgentRuntime'));
assert(browserExports.includes('PermissionChannel'));
assert(browserExports.includes('requestTurnLimitExtension'));
assert(browserExports.includes('AGENT_TURN_LIMIT_PERMISSION_NAME'));
assert(browserExports.includes('clipCompactText'));
assert(browserExports.includes('COMPACT_FILE_REFERENCE_POLICY'));
assert(browserExports.includes('hasSkillInstructions'));
assert(browserExports.includes('skillInstructionMetadata'));
assert(browserExports.includes('projectResourceMessages'));
assert(browserExports.includes('measureModelContext'));
assert(browserExports.includes('formatToolInputValidationIssue'));
assert(browserExports.includes('isSkillReferenceUri'));
assert(browserExports.includes('isInternalRecoveryPrompt'));
for (const name of ['resolveSubagentBudget', 'projectAgentDefinitions', 'formatAgentDefinitions'])
  assert(browserExports.includes(name));
assert(browserExports.includes('ToolLoopGuard'));
assert(!browserExports.includes('ToolFailureGuard'));
assert(browserExports.includes('createToolSearchTool'));
assert(browserExports.includes('partitionDelegationToolCalls'));
for (const name of [
  'batchReport',
  'batchSummary',
  'persistBatch',
  'restoreBatch',
  'verifyBatchTargets',
  'businessProgressArtifactFingerprint',
  'artifactPublicationEvidence',
  'ResearchSourceCatalog',
  'createModelResearchSearchProvider',
])
  assert(browserExports.includes(name));
assert(browserExports.includes('createMemoryStorageAdapter'));
assert(!browserExports.includes('createNodeWorkspaceAdapter'));
assert(!browserExports.includes('createLocalStorageAdapter'));
assert(!browserExports.includes('createFileSystemAgentProvider'));
assert(!browserExports.includes('createNodeResearchSourceService'));
assert(!browserExports.includes('createZhipuResearchSearchProvider'));

const webExports = importExportKeys(webPackageName);
assert(webExports.includes('createIndexedDbWorkspaceAdapter'));
assert(webExports.includes('createIndexedDbStorageAdapter'));
assert(webExports.includes('createIndexedDbAttachmentServiceFactory'));
assert(webExports.includes('createProxyModelAdapter'));
assert(webExports.includes('listBrowserWorkspaceSkills'));
assert(webExports.includes('importBrowserSkillZip'));
assert(webExports.includes('createBrowserWorkspaceMemoryServiceFactory'));
assert(webExports.includes('listBrowserWorkspaceInstructionFiles'));

// Web UI is consumed by a browser bundler. Its workspace i18n dependency exports
// TypeScript source, so a bare Node import does not exercise the supported path.
// Resolve and bundle the complete public entry (including i18n), without externals.
const webUiExports = await bundleBrowserExportKeys(webUiPackageName);
assert(webUiExports.includes('ChatPanel'));
assert(webUiExports.includes('WorkbenchLayout'));
assert(webUiExports.includes('SkillSidebar'));
assert(webUiExports.includes('InstructionsSidebar'));
assert(webUiExports.includes('createWebUiEventBus'));
assert(webUiExports.includes('reduceTimelineEvent'));
assert(webUiExports.includes('appendRuntimeEvents'));

const locodePackageName = '@local/claude-code-agent-locode-mcp';
const locodePackageDir = path.resolve(rootDir, 'packages/locode-mcp');
const locodeNodeExports = importExportKeys(locodePackageName, [], locodePackageDir);
const schemaExports = createRequire(path.join(locodePackageDir, 'package.json'))('@shenbi/schema');
assert.equal(typeof schemaExports.buildWorkflowApprovalFragment, 'function');
assert.deepEqual(schemaExports.WORKFLOW_APPROVAL_MODES, ['S', 'O', 'W', 'L', 'F']);
// Match the editor host's existing Skill manifest adapter; all remaining imports stay bundled.
const skillsPackageDir = path.resolve(rootDir, '../../packages/locode-skills');
const locodeBrowserExports = await bundleBrowserExportKeys(
  `${locodePackageName}/browser`,
  locodePackageDir,
  [
    {
      name: 'locode-host-skill-manifest',
      setup(build) {
        build.onResolve({ filter: /^@locode2\/skills$/ }, () => ({
          path: path.join(skillsPackageDir, 'dist/browser.mjs'),
        }));
        build.onResolve({ filter: /^virtual:locode-skills-manifest$/ }, () => ({
          path: 'manifest',
          namespace: 'locode-host',
        }));
        build.onLoad({ filter: /^manifest$/, namespace: 'locode-host' }, () => ({
          contents: readFileSync(path.join(skillsPackageDir, 'dist/skills-manifest.json'), 'utf8'),
          loader: 'json',
        }));
      },
    },
  ],
);
for (const name of [
  'LocodePermissionService',
  'LOCODE_CAPABILITY_METADATA',
  'LOCODE_FLOW_BUILD_APPROVAL_FRAGMENT_TOOL_NAME',
  'getLocodeCapabilityMetadata',
  'locodeToolEffects',
  'LOCODE_PERMISSION_READ_CONTEXT_TOOL_NAME',
  'LOCODE_PERMISSION_STAGE_TOOL_NAME',
  'LOCODE_PERMISSION_COMMIT_TOOL_NAME',
  'LocodeBusinessAcceptanceService',
  'LOCODE_RESEARCH_EXTRACT_TOOL_NAME',
  'LOCODE_RESEARCH_FETCH_TOOL_NAME',
  'LOCODE_RESEARCH_READ_TOOL_NAME',
  'LOCODE_RESEARCH_SEARCH_TOOL_NAME',
  'createLocodeResearchPlatformFileReader',
  'parseLocodeApiWriterWorkOrder',
  'LOCODE_API_WRITER_WORK_ORDER_SCHEMA',
]) {
  assert(locodeNodeExports.includes(name), `Missing Node Locode export ${name}`);
  assert(locodeBrowserExports.includes(name), `Missing browser Locode export ${name}`);
}
assert(!locodeBrowserExports.includes('FileStageRepository'));
assert(!locodeBrowserExports.includes('createLocodeResearchSourceService'));
assert(!locodeBrowserExports.includes('createLocodeBusinessMcpServer'));
assert(locodeNodeExports.includes('createLocodeResearchSourceService'));
assert(!locodeNodeExports.includes('createLocodeBusinessMcpServer'));
assert(!locodeNodeExports.includes('LOCODE_BUSINESS_TOOLS'));
assert(!locodeNodeExports.includes('LocodeBusinessRuntimeService'));
assert(locodeNodeExports.includes('createLocodeResearchRuntimeSearchProvider'));
assert(locodeBrowserExports.includes('createLocodeResearchRuntimeSearchProvider'));

console.log('Package exports smoke passed.');

function importExportKeys(packageName, nodeArgs = [], cwd = consumerDir) {
  const code = [
    `const mod = await import(${JSON.stringify(packageName)});`,
    'console.log(JSON.stringify(Object.keys(mod).sort()));',
  ].join('\n');
  const stdout = execFileSync(process.execPath, [...nodeArgs, '--input-type=module', '-e', code], {
    cwd,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'inherit'],
  });
  return JSON.parse(stdout);
}

async function bundleBrowserExportKeys(packageName, resolveDir = consumerDir, plugins = []) {
  const workspaceRequire = createRequire(
    path.resolve(rootDir, '../../apps/applications/package.json'),
  );
  const viteRequire = createRequire(workspaceRequire.resolve('vite/package.json'));
  const { build } = viteRequire('esbuild');
  const result = await build({
    absWorkingDir: rootDir,
    stdin: { contents: `export * from ${JSON.stringify(packageName)};`, resolveDir },
    bundle: true,
    platform: 'browser',
    format: 'esm',
    conditions: ['browser'],
    plugins,
    write: false,
    metafile: true,
    logLevel: 'silent',
  });
  const entry = Object.values(result.metafile.outputs).find((output) => output.entryPoint);
  assert(entry, 'Browser bundle must expose a public entry');
  return entry.exports;
}

function assertImportFails(specifier) {
  const code = `await import(${JSON.stringify(specifier)});`;
  try {
    execFileSync(process.execPath, ['--input-type=module', '-e', code], {
      cwd: consumerDir,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
    });
  } catch {
    return;
  }
  assert.fail(`Expected ${specifier} to be hidden by package exports`);
}
