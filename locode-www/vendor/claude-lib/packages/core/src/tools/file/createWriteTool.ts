import type { PermissionDecision } from '../../protocol/permissions.js';
import { isPlanFilePath, isPlanModeActive } from '../../runtime/planMode.js';
import { randomUUID } from '../../runtime/ids.js';
import type { RuntimeTool } from '../types.js';
import { toolError, toolResult } from '../types.js';
import { commitAtomicTextWrite } from './atomicTextWrite.js';
import { structuredPatch } from './diff.js';
import { incompleteReadError } from './incompleteReadError.js';
import { persistenceNotice } from './persistenceNotice.js';

type WriteInput = {
  file_path?: string;
  content?: string;
};

export function createWriteTool(): RuntimeTool {
  return {
    name: 'Write',
    description: 'Writes a complete file. Existing files must be read before being overwritten.',
    inputSchema: {
      type: 'object',
      properties: {
        file_path: { type: 'string' },
        content: { type: 'string' },
      },
      required: ['file_path', 'content'],
      additionalProperties: false,
    },
    async *execute(input, context) {
      context.services.abortSignal.throwIfAborted();
      const parsed = input as WriteInput;
      if (!parsed.file_path || parsed.content === undefined) {
        return toolError('Write failed: file_path and content are required.');
      }
      const workspace = context.services.workspace;
      const fullPath = await workspace.resolvePath(
        parsed.file_path,
        context.services.currentDirectory,
      );
      const isPlanFileWrite =
        isPlanModeActive(context.services) && isPlanFilePath(context.services, fullPath);
      if (isPlanModeActive(context.services) && !isPlanFileWrite) {
        return toolError(
          `Plan mode is active. Write is only allowed for the plan file: ${context.services.planMode.planFilePath}`,
        );
      }
      const current = await workspace.readTextWithMetadata(fullPath);
      context.services.abortSignal.throwIfAborted();
      const priorRead = context.services.fileState.get(fullPath);
      if (current.exists && !priorRead) {
        return toolError('File exists and has not been read yet. Read it before overwriting.');
      }
      if (current.exists && priorRead?.isPartialView) {
        return incompleteReadError(fullPath);
      }
      if (current.exists && priorRead && fileChangedSincePriorRead(current, priorRead)) {
        return toolError(
          'File changed after it was read. Read it again before overwriting.',
          { filePath: fullPath },
          'AGENT_WRITE_CONFLICT',
        );
      }
      const patch = structuredPatch(current.content, parsed.content);
      const mode = current.exists ? 'update' : 'create';
      let decision: PermissionDecision;
      if (isPlanFileWrite) {
        decision = { behavior: 'allow' };
      } else {
        decision = yield* context.services.permissionChannel.request({
          requestId: randomUUID(),
          toolUseId: context.toolUseId,
          toolName: 'Write',
          input: parsed,
          message: `${mode === 'create' ? 'Create' : 'Overwrite'} ${fullPath}`,
          preview: patch,
          agentId: context.agentId,
        });
      }
      context.services.abortSignal.throwIfAborted();
      if (decision.behavior === 'deny') {
        return toolError(decision.message ?? 'User rejected write.');
      }
      const content =
        decision.behavior === 'allow_with_modified_content' ? decision.newContent : parsed.content;
      // Permission can remain pending for minutes. Acquire the short writer
      // lease only after approval, immediately around the CAS commit.
      const committed = await (async () => {
        const releaseWriter = await context.acquireWorkspaceWriter?.([fullPath]);
        try {
          return await commitAtomicTextWrite(context.services, {
            filePath: fullPath,
            content,
            expected: current,
            toolUseId: context.toolUseId,
            conflictMessage: `File ${fullPath} changed while waiting for permission. Read it again before writing.`,
          });
        } finally {
          releaseWriter?.();
        }
      })();
      if (!committed.ok) {
        return toolError(committed.message, { filePath: fullPath }, committed.errorCode);
      }
      yield committed.event;
      const refreshSkills = !committed.postWriteWarnings.some(
        (warning) => warning.code === 'SKILL_REFRESH_FAILED',
      );
      return {
        ...toolResult(
          committed.writeResult.persistence
            ? `Workspace file ${fullPath} was written.${persistenceNotice(committed.writeResult.persistence)}`
            : `The file ${fullPath} has been written successfully.`,
          {
            filePath: fullPath,
            structuredPatch: patch,
            postWriteWarnings: committed.postWriteWarnings,
            ...(committed.writeResult.persistence
              ? { persistence: committed.writeResult.persistence }
              : {}),
          },
        ),
        ...(refreshSkills ? { contextPatch: { refreshSkills: true } } : {}),
      };
    },
  };
}

function fileChangedSincePriorRead(
  current: { content: string; mtimeMs?: number; contentHash?: string; version?: string },
  priorRead: { content: string; timestamp?: number; contentHash?: string; version?: string },
): boolean {
  if (current.contentHash && priorRead.contentHash)
    return current.contentHash !== priorRead.contentHash;
  if (current.version && priorRead.version) return current.version !== priorRead.version;
  if (current.content !== priorRead.content) return true;
  return (
    current.mtimeMs !== undefined &&
    priorRead.timestamp !== undefined &&
    current.mtimeMs > priorRead.timestamp
  );
}
