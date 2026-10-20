import type { FileStat } from '../../adapters/types.js';
import type { PermissionDecision } from '../../protocol/permissions.js';
import { randomUUID } from '../../runtime/ids.js';
import { isPlanModeActive } from '../../runtime/planMode.js';
import type { RuntimeTool, ToolServices } from '../types.js';
import { toolError, toolResult } from '../types.js';

type MoveInput = {
  source_path?: string;
  destination_path?: string;
};

export function createMoveTool(): RuntimeTool {
  return {
    name: 'Move',
    description: [
      'Moves or renames a file or directory in the local workspace.',
      'Use this for renames and moves instead of simulating them with Write plus Delete.',
      'source_path and destination_path are exact paths; glob patterns are not supported.',
      'The destination must not already exist.',
    ].join(' '),
    inputSchema: {
      type: 'object',
      properties: {
        source_path: {
          type: 'string',
          description: 'Exact absolute or workspace-relative source path to move or rename.',
        },
        destination_path: {
          type: 'string',
          description:
            'Exact absolute or workspace-relative destination path. It must not already exist.',
        },
      },
      required: ['source_path', 'destination_path'],
      additionalProperties: false,
    },
    async *execute(input, context) {
      context.services.abortSignal.throwIfAborted();
      const parsed = input as MoveInput;
      if (typeof parsed.source_path !== 'string' || parsed.source_path.length === 0) {
        return toolError('Move failed: source_path is required.');
      }
      if (typeof parsed.destination_path !== 'string' || parsed.destination_path.length === 0) {
        return toolError('Move failed: destination_path is required.');
      }
      if (
        containsUnsafePathSyntax(parsed.source_path) ||
        containsUnsafePathSyntax(parsed.destination_path)
      ) {
        return toolError(
          'Move failed: source_path and destination_path must be exact paths. Glob patterns and control characters are not supported.',
        );
      }
      if (isPlanModeActive(context.services)) {
        return toolError(
          'Plan mode is active. Move is not allowed while planning; only the plan file may be written.',
        );
      }

      const workspace = context.services.workspace;
      if (!workspace.movePath) {
        return toolError(
          'Move failed: workspace adapter does not support moving or renaming paths.',
        );
      }

      const sourcePath = await workspace.resolvePath(
        parsed.source_path,
        context.services.currentDirectory,
      );
      const destinationPath = await workspace.resolvePath(
        parsed.destination_path,
        context.services.currentDirectory,
      );
      if (isHiddenDatabaseContextPath(sourcePath) || isHiddenDatabaseContextPath(destinationPath)) {
        return toolError('Move failed: hidden DB AI context files cannot be moved or renamed.');
      }
      if (samePath(sourcePath, destinationPath, context.services)) {
        return toolError('Move failed: source_path and destination_path refer to the same path.');
      }

      const danger = await getDangerousMoveSourceReason(sourcePath, context.services);
      if (danger) return toolError(`Move failed: ${danger}`);

      const source = await workspace.stat(sourcePath);
      if (!source.exists)
        return toolError(`Move failed: source path does not exist: ${sourcePath}`);
      const destination = await workspace.stat(destinationPath);
      if (destination.exists) {
        return toolError(`Move failed: destination path already exists: ${destinationPath}`);
      }
      if (source.isDirectory && isSameOrAncestor(sourcePath, destinationPath)) {
        return toolError(
          'Move failed: cannot move a directory into itself or one of its descendants.',
        );
      }

      const destinationParent = dirnamePath(destinationPath);
      const parent = await workspace.stat(destinationParent);
      context.services.abortSignal.throwIfAborted();
      if (!parent.exists) {
        return toolError(
          `Move failed: destination parent directory does not exist: ${destinationParent}`,
        );
      }
      if (!parent.isDirectory) {
        return toolError(
          `Move failed: destination parent is not a directory: ${destinationParent}`,
        );
      }

      const mode = samePath(dirnamePath(sourcePath), destinationParent, context.services)
        ? 'rename'
        : 'move';
      const decision: PermissionDecision = yield* context.services.permissionChannel.request({
        requestId: randomUUID(),
        toolUseId: context.toolUseId,
        toolName: 'Move',
        input: parsed,
        message:
          mode === 'rename'
            ? `Rename ${source.isDirectory ? 'directory' : 'file'} ${sourcePath} to ${destinationPath}`
            : `Move ${source.isDirectory ? 'directory' : 'file'} ${sourcePath} to ${destinationPath}`,
        preview: {
          kind: 'move',
          mode,
          sourcePath,
          destinationPath,
          sourceKind: source.isDirectory ? 'directory' : 'file',
          overwrite: false,
        },
        agentId: context.agentId,
      });
      context.services.abortSignal.throwIfAborted();
      if (decision.behavior === 'deny') {
        return toolError(decision.message ?? 'User rejected move.');
      }

      const releaseWriter = await context.acquireWorkspaceWriter?.([sourcePath, destinationPath]);
      try {
        context.services.abortSignal.throwIfAborted();
        const beforeMoveSource = await workspace.stat(sourcePath);
        context.services.abortSignal.throwIfAborted();
        if (fileChangedSince(beforeMoveSource, source)) {
          return toolError(
            'Source path changed while waiting for permission. Inspect it again before moving.',
            { sourcePath, destinationPath },
            'AGENT_WRITE_CONFLICT',
          );
        }
        const beforeMoveDestination = await workspace.stat(destinationPath);
        context.services.abortSignal.throwIfAborted();
        if (beforeMoveDestination.exists) {
          return toolError(
            'Destination path appeared while waiting for permission. Inspect it before moving.',
            { sourcePath, destinationPath },
            'AGENT_WRITE_CONFLICT',
          );
        }
        const beforeMoveParent = await workspace.stat(destinationParent);
        context.services.abortSignal.throwIfAborted();
        if (!beforeMoveParent.exists || !beforeMoveParent.isDirectory) {
          return toolError(
            'Destination parent changed while waiting for permission. Inspect it before moving.',
            { sourcePath, destinationPath },
            'AGENT_WRITE_CONFLICT',
          );
        }

        try {
          await workspace.movePath(sourcePath, destinationPath, {
            expectedSourceExists: true,
            expectedSourceMtimeMs: beforeMoveSource.mtimeMs,
            expectedSourceVersion: beforeMoveSource.version,
            expectedDestinationExists: false,
          });
        } catch (error) {
          return toolError(
            `Move failed: ${error instanceof Error ? error.message : String(error)}`,
            error,
            errorCode(error),
          );
        }
        if (source.isDirectory) {
          context.services.fileState.clear();
        } else {
          context.services.fileState.delete(sourcePath);
          context.services.fileState.delete(destinationPath);
        }
        await context.services.activateSkillsForPaths?.([sourcePath, destinationPath]);
        yield {
          type: 'file_move_applied',
          toolUseId: context.toolUseId,
          sourcePath,
          destinationPath,
          sourceIsDirectory: source.isDirectory,
        };
        return {
          ...toolResult(
            `${source.isDirectory ? 'Directory' : 'File'} ${sourcePath} has been moved to ${destinationPath} successfully.`,
            {
              sourcePath,
              destinationPath,
              sourceIsDirectory: source.isDirectory,
              mode,
            },
          ),
          contextPatch: { refreshSkills: true },
        };
      } finally {
        releaseWriter?.();
      }
    },
  };
}

function errorCode(error: unknown): string | undefined {
  if (!error || typeof error !== 'object') return undefined;
  const code = (error as { code?: unknown }).code;
  return typeof code === 'string' && code.length > 0 ? code : undefined;
}

function containsUnsafePathSyntax(path: string): boolean {
  return path.includes('\0') || path.includes('\n') || path.includes('\r') || path.includes('*');
}

function fileChangedSince(next: FileStat, previous: FileStat): boolean {
  if (!next.exists || !previous.exists) return true;
  if (next.isFile !== previous.isFile || next.isDirectory !== previous.isDirectory) return true;
  if (next.version && previous.version) return next.version !== previous.version;
  if (next.mtimeMs !== undefined && previous.mtimeMs !== undefined)
    return next.mtimeMs !== previous.mtimeMs;
  return false;
}

async function getDangerousMoveSourceReason(
  sourcePath: string,
  services: Pick<ToolServices, 'workspace' | 'cwd'>,
): Promise<string | undefined> {
  const workspaceRoot = await services.workspace.resolvePath(
    services.workspace.cwd(),
    services.cwd,
  );
  if (isSameOrAncestor(sourcePath, workspaceRoot)) {
    return 'refusing to move the workspace root or one of its parent directories.';
  }
  const normalized = normalizePath(sourcePath);
  if (isFilesystemRoot(normalized)) {
    return 'refusing to move a filesystem root.';
  }
  if (isDirectChildOfRoot(normalized)) {
    return 'refusing to move a direct child of a filesystem root.';
  }
  return undefined;
}

function samePath(a: string, b: string, services: Pick<ToolServices, 'workspace'>): boolean {
  return services.workspace.isSamePath?.(a, b) ?? normalizePath(a) === normalizePath(b);
}

function isSameOrAncestor(candidatePath: string, descendantPath: string): boolean {
  const candidate = normalizePath(candidatePath);
  const descendant = normalizePath(descendantPath);
  if (candidate === descendant) return true;
  if (isFilesystemRoot(candidate)) return true;
  return descendant.startsWith(`${candidate}/`);
}

function dirnamePath(value: string): string {
  const normalized = normalizePath(value);
  if (isFilesystemRoot(normalized)) return normalized;
  const index = normalized.lastIndexOf('/');
  if (index <= 0) return '/';
  if (/^[a-z]:\/[^/]+$/i.test(normalized)) return `${normalized.slice(0, 2)}/`;
  return normalized.slice(0, index);
}

function basenamePath(value: string): string {
  const normalized = normalizePath(value);
  const index = normalized.lastIndexOf('/');
  return index === -1 ? normalized : normalized.slice(index + 1);
}

function isHiddenDatabaseContextPath(value: string): boolean {
  const fileName = basenamePath(value).toLowerCase();
  return (
    fileName.startsWith('__db_resource__') &&
    (fileName.endsWith('.db.json') || /__(?:context|table__)/.test(fileName))
  );
}

function normalizePath(value: string): string {
  const slash = value.replace(/\\/g, '/').replace(/\/+/g, '/');
  const driveMatch = /^([A-Za-z]:)(?:\/(.*))?$/.exec(slash);
  if (driveMatch) {
    const drive = driveMatch[1].toLowerCase();
    const rest = (driveMatch[2] ?? '').replace(/^\/+|\/+$/g, '');
    return rest ? `${drive}/${rest}` : `${drive}/`;
  }
  if (slash.startsWith('/')) {
    const rest = slash.replace(/^\/+|\/+$/g, '');
    return rest ? `/${rest}` : '/';
  }
  return slash.replace(/\/+$/g, '');
}

function isFilesystemRoot(normalizedPath: string): boolean {
  return normalizedPath === '/' || /^[a-z]:\/$/.test(normalizedPath);
}

function isDirectChildOfRoot(normalizedPath: string): boolean {
  if (isFilesystemRoot(normalizedPath)) return false;
  if (normalizedPath.startsWith('/')) return normalizedPath.slice(1).split('/').length === 1;
  const driveMatch = /^[a-z]:\/(.+)$/.exec(normalizedPath);
  return driveMatch ? driveMatch[1].split('/').length === 1 : false;
}
