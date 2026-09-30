import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { createRequire } from 'node:module'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const runtimePackageName = '@local/claude-code-agent-runtime'
const corePackageName = '@local/claude-code-agent-core'
const webPackageName = '@local/claude-code-agent-web'
const webUiPackageName = '@local/claude-code-agent-web-ui'

const coreExports = importExportKeys(corePackageName)
assert(coreExports.includes('createClaudeCodeAgentRuntime'))
assert(coreExports.includes('PermissionChannel'))
assert(coreExports.includes('requestTurnLimitExtension'))
assert(coreExports.includes('AGENT_TURN_LIMIT_PERMISSION_NAME'))
assert(coreExports.includes('clipCompactText'))
assert(coreExports.includes('COMPACT_FILE_REFERENCE_POLICY'))
assert(coreExports.includes('hasSkillInstructions'))
assert(coreExports.includes('skillInstructionMetadata'))
assert(coreExports.includes('projectResourceMessages'))
assert(coreExports.includes('measureModelContext'))
assert(coreExports.includes('formatToolInputValidationIssue'))
assert(coreExports.includes('isSkillReferenceUri'))
assert(coreExports.includes('ToolLoopGuard'))
assert(!coreExports.includes('ToolFailureGuard'))
assert(coreExports.includes('createToolSearchTool'))
for (const name of ['batchReport', 'batchSummary', 'persistBatch', 'restoreBatch', 'verifyBatchTargets']) assert(coreExports.includes(name))
assert(coreExports.includes('createAnthropicCompatibleModelAdapter'))
assert(coreExports.includes('createModelAdapter'))
assert(coreExports.includes('createOpenAICompatibleModelAdapter'))
assert(!coreExports.includes('createNodeWorkspaceAdapter'))
assert(!coreExports.includes('createLocalStorageAdapter'))
assert(!coreExports.includes('createFileSystemAgentProvider'))
assertImportFails(`${corePackageName}/vendor/claude-code-core/QueryEngine`)
assertImportFails(`${corePackageName}/tools/createToolPool`)
assertImportFails(`${corePackageName}/runtime/ClaudeCodeRuntime`)

const nodeExports = importExportKeys(runtimePackageName)
assert(nodeExports.includes('createModelAdapter'))
assert(nodeExports.includes('createNodeWorkspaceAdapter'))
assert(nodeExports.includes('createLocalStorageAdapter'))
assert(nodeExports.includes('createFileSystemAgentProvider'))

const browserExports = importExportKeys(runtimePackageName, '--conditions=browser')
assert(browserExports.includes('createClaudeCodeAgentRuntime'))
assert(browserExports.includes('PermissionChannel'))
assert(browserExports.includes('requestTurnLimitExtension'))
assert(browserExports.includes('AGENT_TURN_LIMIT_PERMISSION_NAME'))
assert(browserExports.includes('clipCompactText'))
assert(browserExports.includes('COMPACT_FILE_REFERENCE_POLICY'))
assert(browserExports.includes('hasSkillInstructions'))
assert(browserExports.includes('skillInstructionMetadata'))
assert(browserExports.includes('projectResourceMessages'))
assert(browserExports.includes('measureModelContext'))
assert(browserExports.includes('formatToolInputValidationIssue'))
assert(browserExports.includes('isSkillReferenceUri'))
assert(browserExports.includes('ToolLoopGuard'))
assert(!browserExports.includes('ToolFailureGuard'))
assert(browserExports.includes('createToolSearchTool'))
for (const name of ['batchReport', 'batchSummary', 'persistBatch', 'restoreBatch', 'verifyBatchTargets']) assert(browserExports.includes(name))
assert(browserExports.includes('createMemoryStorageAdapter'))
assert(!browserExports.includes('createNodeWorkspaceAdapter'))
assert(!browserExports.includes('createLocalStorageAdapter'))
assert(!browserExports.includes('createFileSystemAgentProvider'))

const webExports = importExportKeys(webPackageName)
assert(webExports.includes('createIndexedDbWorkspaceAdapter'))
assert(webExports.includes('createIndexedDbStorageAdapter'))
assert(webExports.includes('createIndexedDbAttachmentServiceFactory'))
assert(webExports.includes('createProxyModelAdapter'))
assert(webExports.includes('listBrowserWorkspaceSkills'))
assert(webExports.includes('importBrowserSkillZip'))
assert(webExports.includes('createBrowserWorkspaceMemoryServiceFactory'))
assert(webExports.includes('listBrowserWorkspaceInstructionFiles'))

// Web UI is consumed by a browser bundler. Its workspace i18n dependency exports
// TypeScript source, so a bare Node import does not exercise the supported path.
// Resolve and bundle the complete public entry (including i18n), without externals.
const webUiExports = bundleBrowserExportKeys(webUiPackageName)
assert(webUiExports.includes('ChatPanel'))
assert(webUiExports.includes('WorkbenchLayout'))
assert(webUiExports.includes('SkillSidebar'))
assert(webUiExports.includes('InstructionsSidebar'))
assert(webUiExports.includes('createWebUiEventBus'))
assert(webUiExports.includes('reduceTimelineEvent'))

console.log('Package exports smoke passed.')

function importExportKeys(packageName, ...nodeArgs) {
  const code = [
    `const mod = await import(${JSON.stringify(packageName)});`,
    'console.log(JSON.stringify(Object.keys(mod).sort()));',
  ].join('\n')
  const stdout = execFileSync(
    process.execPath,
    [...nodeArgs, '--input-type=module', '-e', code],
    {
      cwd: rootDir,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'inherit'],
    },
  )
  return JSON.parse(stdout)
}

function bundleBrowserExportKeys(packageName) {
  const workspaceRequire = createRequire(path.resolve(rootDir, '../../apps/applications/package.json'))
  const viteRequire = createRequire(workspaceRequire.resolve('vite/package.json'))
  const { buildSync } = viteRequire('esbuild')
  const result = buildSync({
    absWorkingDir: rootDir,
    stdin: { contents: `export * from ${JSON.stringify(packageName)};`, resolveDir: rootDir },
    bundle: true,
    platform: 'browser',
    format: 'esm',
    conditions: ['browser'],
    write: false,
    metafile: true,
    logLevel: 'silent',
  })
  const entry = Object.values(result.metafile.outputs).find(output => output.entryPoint)
  assert(entry, 'Browser bundle must expose a public entry')
  return entry.exports
}

function assertImportFails(specifier) {
  const code = `await import(${JSON.stringify(specifier)});`
  try {
    execFileSync(process.execPath, ['--input-type=module', '-e', code], {
      cwd: rootDir,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
    })
  } catch {
    return
  }
  assert.fail(`Expected ${specifier} to be hidden by package exports`)
}
