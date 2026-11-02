import type { WorkspaceAdapter } from '../adapters/types.js';
import type { SubagentAccess } from '../protocol/subagents.js';

export class SubagentWorkspaceError extends Error {
  constructor(
    readonly code: 'AGENT_WRITE_SCOPE_VIOLATION' | 'AGENT_WORKSPACE_CAS_UNAVAILABLE',
    message: string,
  ) {
    super(message);
    this.name = 'SubagentWorkspaceError';
  }
}

export function toolAllowedForWorkspaceCapabilities(
  toolName: string,
  workspace: WorkspaceAdapter,
): boolean {
  if (toolName === 'CreateDirectory') {
    return Boolean(
      workspace.createDirectory && workspace.capabilities?.atomicCreateDirectoryCas === true,
    );
  }
  if (toolName === 'Delete') {
    return Boolean(workspace.deleteFile && workspace.capabilities?.atomicDeleteCas === true);
  }
  if (toolName === 'Move') {
    return Boolean(workspace.movePath && workspace.capabilities?.atomicMoveCas === true);
  }
  return true;
}

export async function resolveSubagentWriteScopes(
  workspace: WorkspaceAdapter,
  cwd: string,
  scopes: string[],
): Promise<string[]> {
  const root = normalize(await workspace.resolvePath(cwd, cwd));
  const resolved = await Promise.all(
    scopes.map((scope) => workspace.resolvePath(scope, cwd).then(normalize)),
  );
  for (const scope of resolved) {
    if (!inside(root, scope)) {
      throw new SubagentWorkspaceError(
        'AGENT_WRITE_SCOPE_VIOLATION',
        `Sub-agent write scope is outside the workspace: ${scope}`,
      );
    }
  }
  const ordered = [...new Set(resolved)].sort(
    (left, right) => left.length - right.length || left.localeCompare(right),
  );
  return ordered.filter(
    (scope, index) => !ordered.slice(0, index).some((parent) => inside(parent, scope)),
  );
}

export async function createScopedWorkspaceAdapter(
  workspace: WorkspaceAdapter,
  cwd: string,
  access: SubagentAccess,
  scopes: string[],
  signal?: AbortSignal,
): Promise<WorkspaceAdapter> {
  if (access === 'write' && workspace.capabilities?.atomicWriteCas !== true) {
    throw new SubagentWorkspaceError(
      'AGENT_WORKSPACE_CAS_UNAVAILABLE',
      'This workspace cannot guarantee atomic compare-and-swap writes for a background agent.',
    );
  }
  const root = normalize(await workspace.resolvePath(cwd, cwd));
  const resolvedScopes = await resolveSubagentWriteScopes(workspace, cwd, scopes);
  const assertWrite = async (path: string): Promise<string> => {
    if (signal?.aborted) {
      throw Object.assign(new Error(String(signal.reason ?? 'Sub-agent canceled.')), {
        name: 'AbortError',
      });
    }
    if (access !== 'write') {
      throw new SubagentWorkspaceError(
        'AGENT_WRITE_SCOPE_VIOLATION',
        'Read-only sub-agent attempted to modify the workspace.',
      );
    }
    const resolved = normalize(await workspace.resolvePath(path, cwd));
    assertSubagentWritePath(root, resolvedScopes, resolved);
    return resolved;
  };

  return {
    ...(workspace.capabilities ? { capabilities: workspace.capabilities } : {}),
    ...(workspace.resolveFileIdentity
      ? { resolveFileIdentity: workspace.resolveFileIdentity.bind(workspace) }
      : {}),
    cwd: () => workspace.cwd(),
    resolvePath: (path, base) => workspace.resolvePath(path, base),
    ...(workspace.isSamePath ? { isSamePath: workspace.isSamePath.bind(workspace) } : {}),
    stat: workspace.stat.bind(workspace),
    readTextRange: workspace.readTextRange.bind(workspace),
    readTextWithMetadata: workspace.readTextWithMetadata.bind(workspace),
    listDir: workspace.listDir.bind(workspace),
    glob: workspace.glob.bind(workspace),
    grep: workspace.grep.bind(workspace),
    writeTextAtomic: async (path, content, options) => {
      const resolved = await assertWrite(path);
      if (signal?.aborted)
        throw Object.assign(new Error(String(signal.reason ?? 'Sub-agent canceled.')), {
          name: 'AbortError',
        });
      return workspace.writeTextAtomic(resolved, content, options);
    },
    createDirectory: async (path, options) => {
      const resolved = await assertWrite(path);
      if (!workspace.createDirectory || workspace.capabilities?.atomicCreateDirectoryCas !== true) {
        throw casUnavailable('directory creation', resolved);
      }
      return workspace.createDirectory(resolved, options);
    },
    deleteFile: async (path, options) => {
      const resolved = await assertWrite(path);
      if (!workspace.deleteFile || workspace.capabilities?.atomicDeleteCas !== true) {
        throw casUnavailable('delete', resolved);
      }
      return workspace.deleteFile(resolved, options);
    },
    movePath: async (source, destination, options) => {
      const resolvedSource = await assertWrite(source);
      const resolvedDestination = await assertWrite(destination);
      if (!workspace.movePath || workspace.capabilities?.atomicMoveCas !== true) {
        throw casUnavailable('move', `${resolvedSource} -> ${resolvedDestination}`);
      }
      return workspace.movePath(resolvedSource, resolvedDestination, options);
    },
  };
}

/** The same delegated path rule is used before permission and at the actual mutation. */
export function assertSubagentWritePath(root: string, scopes: string[], path: string): void {
  const resolved = normalize(path);
  if (
    !inside(normalize(root), resolved) ||
    !scopes.some((scope) => inside(normalize(scope), resolved))
  ) {
    throw new SubagentWorkspaceError(
      'AGENT_WRITE_SCOPE_VIOLATION',
      `Sub-agent write is outside its delegated scope: ${resolved}`,
    );
  }
}

function casUnavailable(operation: string, path: string): SubagentWorkspaceError {
  return new SubagentWorkspaceError(
    'AGENT_WORKSPACE_CAS_UNAVAILABLE',
    `Atomic compare-and-swap is unavailable for ${operation}: ${path}`,
  );
}

function normalize(value: string): string {
  let normalized = value.replaceAll('\\', '/').replace(/\/+$/, '');
  // Workspace paths on Windows are case-insensitive. Drive-letter paths are a
  // reliable signal without changing semantics for case-sensitive virtual FSes.
  if (/^[A-Za-z]:\//.test(normalized)) normalized = normalized.toLocaleLowerCase('en-US');
  return normalized;
}

function inside(scope: string, path: string): boolean {
  return path === scope || path.startsWith(`${scope}/`);
}
