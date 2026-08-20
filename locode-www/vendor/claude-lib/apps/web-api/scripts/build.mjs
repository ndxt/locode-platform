import fs from 'node:fs'
import path from 'node:path'
import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'

const require = createRequire(import.meta.url)
const currentDir = path.dirname(fileURLToPath(import.meta.url))
const appDir = path.resolve(currentDir, '..')
const workspaceRoot = path.resolve(appDir, '../..')
const locodeWwwRoot = path.resolve(workspaceRoot, '../..')
const distDir = path.join(appDir, 'dist')
const distSkillsDir = path.join(distDir, 'skills')

function resolveEsbuild() {
  const searchRoots = [workspaceRoot, locodeWwwRoot]
  const candidates = searchRoots.flatMap((root) => {
    const pnpmDir = path.join(root, 'node_modules', '.pnpm')
    if (!fs.existsSync(pnpmDir)) {
      return []
    }
    return fs
      .readdirSync(pnpmDir, { withFileTypes: true })
      .filter((entry) => entry.isDirectory() && entry.name.startsWith('esbuild@'))
      .map((entry) => path.join(pnpmDir, entry.name, 'node_modules', 'esbuild'))
      .filter((entry) => fs.existsSync(entry))
  })

  const selected = candidates.sort().reverse()[0]
  if (!selected) {
    throw new Error('Unable to locate esbuild in workspace node_modules/.pnpm')
  }

  return require(selected)
}

const esbuild = resolveEsbuild()

fs.rmSync(distDir, { recursive: true, force: true })
fs.mkdirSync(distDir, { recursive: true })

await esbuild.build({
  entryPoints: [path.join(appDir, 'src', 'server.ts')],
  outfile: path.join(distDir, 'server.mjs'),
  bundle: true,
  packages: 'bundle',
  platform: 'node',
  format: 'esm',
  target: 'node22',
  banner: {
    js: "import { createRequire as __createRequire } from 'node:module'; const require = __createRequire(import.meta.url);",
  },
  tsconfig: path.join(appDir, 'tsconfig.json'),
  logLevel: 'info',
})

fs.writeFileSync(
  path.join(distDir, 'server.cjs'),
  [
    "'use strict'",
    "import('./server.mjs')",
    "  .then(({ startServer }) => startServer())",
    '  .catch((error) => {',
    '    console.error(error)',
    '    process.exit(1)',
    '  })',
    '',
  ].join('\n'),
)

const envCandidates = [
  path.join(locodeWwwRoot, '.env.production'),
  path.join(locodeWwwRoot, '.env.local'),
  path.join(workspaceRoot, '.env.production'),
  path.join(workspaceRoot, '.env.local'),
]
const envSource = envCandidates.find((candidate) => fs.existsSync(candidate))
if (envSource) {
  fs.copyFileSync(envSource, path.join(distDir, '.env.local'))
  fs.copyFileSync(envSource, path.join(distDir, 'env.local'))
}

const skillsSource = path.join(locodeWwwRoot, 'skills')
if (fs.existsSync(skillsSource)) {
  fs.cpSync(skillsSource, distSkillsDir, { recursive: true })
}
