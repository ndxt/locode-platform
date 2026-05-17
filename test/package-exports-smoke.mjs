import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const runtimePackageName = '@local/claude-code-agent-runtime'
const corePackageName = '@local/claude-code-agent-core'
const webPackageName = '@local/claude-code-agent-web'
const webUiPackageName = '@local/claude-code-agent-web-ui'

const coreExports = importExportKeys(corePackageName)
assert(coreExports.includes('createClaudeCodeAgentRuntime'))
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

const webUiExports = importExportKeys(webUiPackageName)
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
