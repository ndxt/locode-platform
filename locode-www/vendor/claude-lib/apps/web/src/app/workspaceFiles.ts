import type { RuntimeHost } from '../runtimeHost.js'
import type { FileNode } from '@local/claude-code-agent-web-ui'

export async function loadTree(workspace: RuntimeHost['workspace'], path: string): Promise<FileNode[]> {
  const entries = await workspace.listDir(path)
  const nodes: FileNode[] = []
  for (const entry of entries) {
    nodes.push(entry.isDirectory
      ? { ...entry, children: await loadTree(workspace, entry.path) }
      : entry)
  }
  return nodes
}

export async function loadEditorFile(host: RuntimeHost, path: string): Promise<{
  path: string
  content: string
  lineEndings: 'LF' | 'CRLF'
} | undefined> {
  const fullPath = await host.workspace.resolvePath(path, host.workspace.cwd())
  const file = await host.workspace.readTextWithMetadata(fullPath)
  if (!file.exists) return undefined
  return {
    path: fullPath,
    content: file.content,
    lineEndings: file.lineEndings ?? 'LF',
  }
}

export function isSameOrChildPath(path: string, base: string): boolean {
  const normalizedPath = normalizeWorkspacePath(path)
  const normalizedBase = normalizeWorkspacePath(base)
  return normalizedPath === normalizedBase || normalizedPath.startsWith(`${normalizedBase}/`)
}

function normalizeWorkspacePath(path: string): string {
  return path.replace(/\\/g, '/').replace(/\/+/g, '/').replace(/\/+$/g, '')
}
