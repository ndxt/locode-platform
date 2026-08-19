import type { PermissionDecision } from '../../protocol/permissions.js';
import { isPlanFilePath, isPlanModeActive } from '../../runtime/planMode.js';
import { randomUUID } from '../../runtime/ids.js';
import type { RuntimeTool } from '../types.js';
import { toolError, toolResult } from '../types.js';
import { structuredPatch } from './diff.js';
import { refreshFileStateAfterWrite } from './refreshFileState.js';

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
      const priorRead = context.services.fileState.get(fullPath);
      if (current.exists && !priorRead) {
        return toolError('File exists and has not been read yet. Read it before overwriting.');
      }
      if (current.exists && priorRead?.isPartialView) {
        return toolError(
          'File exists and has only been partially read. Read the full file before overwriting.',
        );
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
      if (decision.behavior === 'deny') {
        return toolError(decision.message ?? 'User rejected write.');
      }
      const content =
        decision.behavior === 'allow_with_modified_content' ? decision.newContent : parsed.content;
      const beforeCommit = await workspace.readTextWithMetadata(fullPath);
      if (fileChangedSince(beforeCommit, current)) {
        return toolError(
          'File changed while waiting for permission. Read it again before writing.',
          { filePath: fullPath },
          'AGENT_WRITE_CONFLICT',
        );
      }
      const result = await workspace.writeTextAtomic(fullPath, content, {
        encoding: beforeCommit.encoding,
        lineEndings: beforeCommit.lineEndings,
        expectedMtimeMs: beforeCommit.exists ? beforeCommit.mtimeMs : undefined,
        expectedContentHash: beforeCommit.exists ? beforeCommit.contentHash : undefined,
        expectedVersion: beforeCommit.exists ? beforeCommit.version : undefined,
        expectedExists: beforeCommit.exists,
        createDirs: true,
      });
      await refreshFileStateAfterWrite(context.services, fullPath, {
        content,
        timestamp: result.mtimeMs,
        contentHash: result.contentHash,
        version: result.version,
      });
      await context.services.activateSkillsForPaths?.([fullPath]);
      yield {
        type: 'file_write_applied',
        toolUseId: context.toolUseId,
        filePath: fullPath,
        mode,
        structuredPatch: patch,
      };
      return {
        ...toolResult(`The file ${fullPath} has been written successfully.`, {
          filePath: fullPath,
          structuredPatch: patch,
        }),
        contextPatch: { refreshSkills: true },
      };
    },
  };
}

function fileChangedSince(
  beforeCommit: { exists: boolean; mtimeMs?: number; contentHash?: string; version?: string },
  current: { exists: boolean; mtimeMs?: number; contentHash?: string; version?: string },
): boolean {
  if (current.exists !== beforeCommit.exists) return true;
  if (!current.exists) return false;
  if (current.contentHash && beforeCommit.contentHash)
    return beforeCommit.contentHash !== current.contentHash;
  if (current.version && beforeCommit.version) return beforeCommit.version !== current.version;
  return (
    current.mtimeMs !== undefined &&
    beforeCommit.mtimeMs !== undefined &&
    beforeCommit.mtimeMs > current.mtimeMs
  );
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
