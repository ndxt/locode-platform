import type { PermissionDecision } from '../../protocol/permissions.js';
import { randomUUID } from '../../runtime/ids.js';
import { isPlanModeActive } from '../../runtime/planMode.js';
import type { RuntimeTool } from '../types.js';
import { toolError, toolResult } from '../types.js';

type CreateDirectoryInput = {
  path?: string;
  recursive?: boolean;
};

export function createDirectoryTool(): RuntimeTool {
  return {
    name: 'CreateDirectory',
    description: [
      'Creates a directory in the local workspace.',
      'Use this for empty directories instead of writing placeholder files such as README.md or .gitkeep.',
      'The path is one exact path; glob patterns are not supported.',
      'recursive defaults to true so parent directories are created as needed.',
    ].join(' '),
    inputSchema: {
      type: 'object',
      properties: {
        path: {
          type: 'string',
          description: 'Exact absolute or workspace-relative directory path to create.',
        },
        recursive: {
          type: 'boolean',
          description: 'Whether to create missing parent directories. Defaults to true.',
        },
      },
      required: ['path'],
      additionalProperties: false,
    },
    async *execute(input, context) {
      context.services.abortSignal.throwIfAborted();
      const parsed = input as CreateDirectoryInput;
      if (typeof parsed.path !== 'string' || parsed.path.length === 0) {
        return toolError('CreateDirectory failed: path is required.');
      }
      if (parsed.recursive !== undefined && typeof parsed.recursive !== 'boolean') {
        return toolError('CreateDirectory failed: recursive must be a boolean when provided.');
      }
      if (containsUnsafePathSyntax(parsed.path)) {
        return toolError(
          'CreateDirectory failed: path must be one exact path. Glob patterns and control characters are not supported.',
        );
      }
      if (isPlanModeActive(context.services)) {
        return toolError(
          'Plan mode is active. CreateDirectory is not allowed while planning; only the plan file may be written.',
        );
      }

      const workspace = context.services.workspace;
      if (!workspace.createDirectory) {
        return toolError(
          'CreateDirectory failed: workspace adapter does not support creating directories.',
        );
      }

      const recursive = parsed.recursive ?? true;
      const fullPath = await workspace.resolvePath(parsed.path, context.services.currentDirectory);
      const current = await workspace.stat(fullPath);
      context.services.abortSignal.throwIfAborted();
      if (current.exists) {
        if (current.isDirectory) {
          return toolResult(`Directory ${fullPath} already exists.`, {
            path: fullPath,
            recursive,
            existed: true,
          });
        }
        return toolError(`CreateDirectory failed: path exists and is not a directory: ${fullPath}`);
      }

      const decision: PermissionDecision = yield* context.services.permissionChannel.request({
        requestId: randomUUID(),
        toolUseId: context.toolUseId,
        toolName: 'CreateDirectory',
        input: parsed,
        message: `Create directory ${fullPath}`,
        preview: {
          kind: 'directory_create',
          path: fullPath,
          recursive,
        },
        agentId: context.agentId,
      });
      context.services.abortSignal.throwIfAborted();
      if (decision.behavior === 'deny') {
        return toolError(decision.message ?? 'User rejected directory creation.');
      }

      const releaseWriter = await context.acquireWorkspaceWriter?.([fullPath]);
      try {
        context.services.abortSignal.throwIfAborted();
        const beforeCreate = await workspace.stat(fullPath);
        context.services.abortSignal.throwIfAborted();
        if (beforeCreate.exists) {
          if (beforeCreate.isDirectory) {
            return toolResult(`Directory ${fullPath} already exists.`, {
              path: fullPath,
              recursive,
              existed: true,
            });
          }
          return toolError(
            `CreateDirectory failed: path exists and is not a directory: ${fullPath}`,
          );
        }

        try {
          await workspace.createDirectory(fullPath, { recursive });
        } catch (error) {
          return toolError(
            `CreateDirectory failed: ${error instanceof Error ? error.message : String(error)}`,
            error,
            errorCode(error),
          );
        }
        await context.services.activateSkillsForPaths?.([fullPath]);
        yield {
          type: 'directory_create_applied',
          toolUseId: context.toolUseId,
          path: fullPath,
          recursive,
        };
        return {
          ...toolResult(`Directory ${fullPath} has been created successfully.`, {
            path: fullPath,
            recursive,
          }),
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
