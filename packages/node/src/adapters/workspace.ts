import path from 'node:path'
import type { WorkspaceAdapter } from '@local/claude-code-agent-core/adapters/types'
import { createWorkspaceFileIO } from './workspaceFileIO.js'
import {
  isSameWorkspacePath,
  resolveWorkspacePath,
} from './workspacePaths.js'
import { createWorkspaceSearch } from './workspaceSearch.js'

export { isSameWorkspacePath } from './workspacePaths.js'

export interface NodeWorkspaceAdapterOptions {
  useRipgrep?: boolean
  maxSearchResults?: number
}

export function createNodeWorkspaceAdapter(
  cwd: string,
  options: NodeWorkspaceAdapterOptions = {},
): WorkspaceAdapter {
  const root = path.resolve(cwd)
  const useRipgrep = options.useRipgrep !== false

  async function resolvePath(input: string, base = root): Promise<string> {
    return resolveWorkspacePath(input, base)
  }

  const fileIO = createWorkspaceFileIO(resolvePath)
  const search = createWorkspaceSearch({
    root,
    useRipgrep,
    maxSearchResults: options.maxSearchResults,
    resolvePath,
  })

  return {
    cwd: () => root,
    resolvePath,
    isSamePath(a, b) {
      return isSameWorkspacePath(a, b)
    },
    ...fileIO,
    ...search,
  }
}
