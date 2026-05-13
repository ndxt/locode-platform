import assert from 'node:assert/strict'
import { execSync } from 'node:child_process'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const packageNames = [
  '@local/claude-code-agent-core',
  '@local/claude-code-agent-runtime',
]

for (const packageName of packageNames) {
  const result = packDryRun(packageName)
  const files = result.files.map(file => file.path.replace(/\\/g, '/')).sort()
  assert(files.includes('package.json'), `${packageName} package.json is missing from pack output`)
  assert(files.some(file => file.startsWith('dist/')), `${packageName} has no dist files in pack output`)

  const forbidden = files.filter(file =>
    file.startsWith('src/') ||
    file.startsWith('test/') ||
    file.startsWith('packages/') ||
    file.startsWith('apps/') ||
    file === 'tsconfig.json' ||
    file.startsWith('tsconfig.') ||
    file.endsWith('.tsbuildinfo')
  )
  assert.deepEqual(forbidden, [], `${packageName} includes non-distribution files`)
}

console.log('Package pack smoke passed.')

function packDryRun(packageName) {
  const stdout = execSync(
    `pnpm --filter "${packageName}" pack --dry-run --json`,
    {
      cwd: rootDir,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'inherit'],
    },
  )
  return JSON.parse(stdout)
}
