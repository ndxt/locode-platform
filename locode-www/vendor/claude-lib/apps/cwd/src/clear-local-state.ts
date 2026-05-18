import { rm } from 'node:fs/promises'
import path from 'node:path'
import process from 'node:process'

const root = process.cwd()
const targets = [
  path.join(root, 'logs'),
  path.join(root, '.agent-runtime', 'sessions'),
]

for (const target of targets) {
  assertInsideRoot(root, target)
  await rm(target, { recursive: true, force: true })
  console.log(`removed: ${target}`)
}

console.log('local logs and sessions cleared')

function assertInsideRoot(rootDir: string, target: string): void {
  const relative = path.relative(rootDir, target)
  if (!relative || relative.startsWith('..') || path.isAbsolute(relative)) {
    throw new Error(`Refusing to remove path outside project root: ${target}`)
  }
}
