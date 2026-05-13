import path from 'node:path'
import process from 'node:process'

export function resolveWorkspacePath(input: string, base: string): string {
  return path.isAbsolute(input) ? path.resolve(input) : path.resolve(base, input)
}

export function isSameWorkspacePath(
  a: string,
  b: string,
  platform: NodeJS.Platform = process.platform,
): boolean {
  const left = path.resolve(a)
  const right = path.resolve(b)
  return platform === 'win32'
    ? left.toLowerCase() === right.toLowerCase()
    : left === right
}
