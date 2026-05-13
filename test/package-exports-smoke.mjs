import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const packageName = '@local/claude-code-agent-runtime'

const nodeExports = importRootExportKeys()
assert(nodeExports.includes('createNodeWorkspaceAdapter'))
assert(nodeExports.includes('createLocalStorageAdapter'))
assert(nodeExports.includes('createFileSystemAgentProvider'))

const browserExports = importRootExportKeys('--conditions=browser')
assert(browserExports.includes('createClaudeCodeAgentRuntime'))
assert(browserExports.includes('createMemoryStorageAdapter'))
assert(!browserExports.includes('createNodeWorkspaceAdapter'))
assert(!browserExports.includes('createLocalStorageAdapter'))
assert(!browserExports.includes('createFileSystemAgentProvider'))

console.log('Package exports smoke passed.')

function importRootExportKeys(...nodeArgs) {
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
