const DEFAULT_ROOT = '/workspace'

export function normalizeRoot(root = DEFAULT_ROOT): string {
  const normalized = normalizeAbsolutePath(root)
  return normalized === '/' ? DEFAULT_ROOT : normalized
}

export function normalizeAbsolutePath(input: string): string {
  const parts: string[] = []
  const normalized = input.replace(/\\/g, '/')
  for (const part of normalized.split('/')) {
    if (!part || part === '.') continue
    if (part === '..') {
      parts.pop()
      continue
    }
    parts.push(part)
  }
  return `/${parts.join('/')}`
}

export function resolveWorkspacePath(input: string, cwd: string, root: string): string {
  const normalizedRoot = normalizeRoot(root)
  const normalizedCwd = ensureInsideRoot(normalizeAbsolutePath(cwd), normalizedRoot)
  const raw = input.replace(/\\/g, '/')
  const resolved = raw.startsWith('/')
    ? normalizeAbsolutePath(raw)
    : normalizeAbsolutePath(`${normalizedCwd}/${raw}`)
  return ensureInsideRoot(resolved, normalizedRoot)
}

export function ensureInsideRoot(path: string, root: string): string {
  const normalizedRoot = normalizeRoot(root)
  const normalizedPath = normalizeAbsolutePath(path)
  if (normalizedPath === normalizedRoot || normalizedPath.startsWith(`${normalizedRoot}/`)) {
    return normalizedPath
  }
  throw new Error(`Path is outside the workspace: ${path}`)
}

export function isSameWorkspacePath(a: string, b: string): boolean {
  return normalizeAbsolutePath(a) === normalizeAbsolutePath(b)
}

export function dirname(input: string): string {
  const normalized = trimTrailingSlash(input)
  const index = normalized.lastIndexOf('/')
  return index <= 0 ? '/' : normalized.slice(0, index)
}

export function basename(input: string, ext = ''): string {
  const normalized = trimTrailingSlash(input)
  const index = normalized.lastIndexOf('/')
  const name = index === -1 ? normalized : normalized.slice(index + 1)
  return ext && name.endsWith(ext) ? name.slice(0, -ext.length) : name
}

export function extension(input: string): string {
  const name = basename(input)
  const index = name.lastIndexOf('.')
  return index <= 0 ? '' : name.slice(index).toLowerCase()
}

export function trimTrailingSlash(input: string): string {
  return input.replace(/\/+$/, '') || '/'
}

export function relativePath(from: string, to: string): string {
  const base = trimTrailingSlash(normalizeAbsolutePath(from))
  const target = normalizeAbsolutePath(to)
  if (target === base) return ''
  return target.startsWith(`${base}/`) ? target.slice(base.length + 1) : target
}

export function joinPath(...parts: string[]): string {
  return normalizeAbsolutePath(parts.join('/'))
}
