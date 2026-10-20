import type { FileStat } from '../../adapters/types.js';
import type { PermissionDecision } from '../../protocol/permissions.js';
import { randomUUID } from '../../runtime/ids.js';
import { isPlanModeActive } from '../../runtime/planMode.js';
import type { RuntimeTool, ToolServices } from '../types.js';
import { toolError, toolResult } from '../types.js';

type DeleteInput = {
  file_path?: string;
  recursive?: boolean;
};

export function createDeleteTool(): RuntimeTool {
  return {
    name: 'Delete',
    description: [
      'Deletes a file or, when recursive is true, a directory from the local workspace.',
      'Use this for deletion instead of writing empty content with Write.',
      'The file_path is one exact path; glob patterns are not supported.',
      'Directories require recursive: true and explicit user permission.',
    ].join(' '),
    inputSchema: {
      type: 'object',
      properties: {
        file_path: {
          type: 'string',
          description:
            'Exact absolute or workspace-relative path to delete. Glob patterns are not supported.',
        },
        recursive: {
          type: 'boolean',
          description: 'Required and must be true to delete a directory tree.',
        },
      },
      required: ['file_path'],
      additionalProperties: false,
    },
    async *execute(input, context) {
      context.services.abortSignal.throwIfAborted();
      const parsed = input as DeleteInput;
      if (typeof parsed.file_path !== 'string' || parsed.file_path.length === 0) {
        return toolError('Delete failed: file_path is required.');
      }
      if (parsed.recursive !== undefined && typeof parsed.recursive !== 'boolean') {
        return toolError('Delete failed: recursive must be a boolean when provided.');
      }
      if (containsUnsafePathSyntax(parsed.file_path)) {
        return toolError(
          'Delete failed: file_path must be one exact path. Glob patterns and control characters are not supported.',
        );
      }
      if (isPlanModeActive(context.services)) {
        return toolError(
          'Plan mode is active. Delete is not allowed while planning; only the plan file may be written.',
        );
      }
      const workspace = context.services.workspace;
      if (!workspace.deleteFile) {
        return toolError('Delete failed: workspace adapter does not support deleting files.');
      }

      const recursive = parsed.recursive === true;
      const fullPath = await workspace.resolvePath(
        parsed.file_path,
        context.services.currentDirectory,
      );
      const danger = await getDangerousDeleteReason(fullPath, context.services);
      if (danger) return toolError(`Delete failed: ${danger}`);

      const current = await workspace.stat(fullPath);
      context.services.abortSignal.throwIfAborted();
      if (!current.exists) return toolError(`Delete failed: path does not exist: ${fullPath}`);
      if (current.isDirectory && !recursive) {
        return toolError(
          'Delete failed: path is a directory. Set recursive to true to delete a directory tree.',
        );
      }

      const decision: PermissionDecision = yield* context.services.permissionChannel.request({
        requestId: randomUUID(),
        toolUseId: context.toolUseId,
        toolName: 'Delete',
        input: parsed,
        message: current.isDirectory
          ? `Recursively delete directory ${fullPath}`
          : `Delete file ${fullPath}`,
        preview: {
          filePath: fullPath,
          kind: current.isDirectory ? 'directory' : 'file',
          recursive,
          size: current.size,
          warning: current.isDirectory
            ? 'This will delete the directory and all entries under it.'
            : undefined,
        },
        agentId: context.agentId,
      });
      context.services.abortSignal.throwIfAborted();
      if (decision.behavior === 'deny') {
        return toolError(decision.message ?? 'User rejected delete.');
      }

      const releaseWriter = await context.acquireWorkspaceWriter?.([fullPath]);
      try {
        context.services.abortSignal.throwIfAborted();
        const beforeDelete = await workspace.stat(fullPath);
        context.services.abortSignal.throwIfAborted();
        if (fileChangedSince(beforeDelete, current)) {
          return toolError(
            'Path changed while waiting for permission. Inspect it again before deleting.',
            { filePath: fullPath },
            'AGENT_WRITE_CONFLICT',
          );
        }

        await workspace.deleteFile(fullPath, {
          recursive,
          expectedExists: true,
          expectedMtimeMs: beforeDelete.mtimeMs,
          expectedVersion: beforeDelete.version,
        });
        context.services.fileState.delete(fullPath);
        await context.services.activateSkillsForPaths?.([fullPath]);
        yield {
          type: 'file_delete_applied',
          toolUseId: context.toolUseId,
          filePath: fullPath,
          recursive,
          isDirectory: current.isDirectory,
        };
        return {
          ...toolResult(
            `${current.isDirectory ? 'Directory' : 'File'} ${fullPath} has been deleted successfully.`,
            {
              filePath: fullPath,
              recursive,
              isDirectory: current.isDirectory,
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

async function getDangerousDeleteReason(
  filePath: string,
  services: Pick<ToolServices, 'workspace' | 'cwd'>,
): Promise<string | undefined> {
  const workspaceRoot = await services.workspace.resolvePath(
    services.workspace.cwd(),
    services.cwd,
  );
  if (isSameOrAncestor(filePath, workspaceRoot)) {
    return 'refusing to delete the workspace root or one of its parent directories.';
  }
  const normalized = normalizePath(filePath);
  if (isFilesystemRoot(normalized)) {
    return 'refusing to delete a filesystem root.';
  }
  if (isDirectChildOfRoot(normalized)) {
    return 'refusing to delete a direct child of a filesystem root.';
  }
  return undefined;
}

function isSameOrAncestor(candidatePath: string, descendantPath: string): boolean {
  const candidate = normalizePath(candidatePath);
  const descendant = normalizePath(descendantPath);
  if (candidate === descendant) return true;
  if (isFilesystemRoot(candidate)) return true;
  return descendant.startsWith(`${candidate}/`);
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
