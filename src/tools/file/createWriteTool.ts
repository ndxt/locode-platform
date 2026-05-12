import { randomUUID } from 'node:crypto'
import type { PermissionDecision } from '../../protocol/permissions.js'
import { isPlanFilePath, isPlanModeActive } from '../../runtime/planMode.js'
import type { RuntimeTool } from '../types.js'
import { toolError, toolResult } from '../types.js'
import { structuredPatch } from './diff.js'

type WriteInput = {
  file_path?: string
  content?: string
}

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
      const parsed = input as WriteInput
      if (!parsed.file_path || parsed.content === undefined) {
        return toolError('Write failed: file_path and content are required.')
      }
      const workspace = context.container.adapters.workspace
      const fullPath = await workspace.resolvePath(parsed.file_path, context.container.cwd)
      const isPlanFileWrite = isPlanModeActive(context.container) && isPlanFilePath(context.container, fullPath)
      if (isPlanModeActive(context.container) && !isPlanFileWrite) {
        return toolError(
          `Plan mode is active. Write is only allowed for the plan file: ${context.container.planMode.planFilePath}`,
        )
      }
      const current = await workspace.readTextWithMetadata(fullPath)
      if (current.exists && !context.container.fileState.get(fullPath)) {
        return toolError('File exists and has not been read yet. Read it before overwriting.')
      }
      const patch = structuredPatch(current.content, parsed.content)
      const mode = current.exists ? 'update' : 'create'
      let decision: PermissionDecision
      if (isPlanFileWrite) {
        decision = { behavior: 'allow' }
      } else {
        decision = yield* context.container.permissionChannel.request({
          requestId: randomUUID(),
          toolUseId: context.toolUseId,
          toolName: 'Write',
          input: parsed,
          message: `${mode === 'create' ? 'Create' : 'Overwrite'} ${fullPath}`,
          preview: patch,
          agentId: context.agentId,
        })
      }
      if (decision.behavior === 'deny') {
        return toolError(decision.message ?? 'User rejected write.')
      }
      const content =
        decision.behavior === 'allow_with_modified_content'
          ? decision.newContent
          : parsed.content
      const beforeCommit = await workspace.readTextWithMetadata(fullPath)
      if (
        current.exists &&
        beforeCommit.exists &&
        beforeCommit.mtimeMs > current.mtimeMs &&
        beforeCommit.contentHash !== current.contentHash
      ) {
        return toolError('File changed while waiting for permission. Read it again before writing.')
      }
      const result = await workspace.writeTextAtomic(fullPath, content, {
        encoding: beforeCommit.encoding,
        lineEndings: beforeCommit.lineEndings,
        expectedMtimeMs: beforeCommit.exists ? beforeCommit.mtimeMs : undefined,
        expectedContentHash: beforeCommit.exists ? beforeCommit.contentHash : undefined,
        createDirs: true,
      })
      context.container.fileState.set(fullPath, {
        content,
        timestamp: result.mtimeMs,
        contentHash: result.contentHash,
      })
      yield {
        type: 'file_write_applied',
        toolUseId: context.toolUseId,
        filePath: fullPath,
        mode,
        structuredPatch: patch,
      }
      return toolResult(`The file ${fullPath} has been written successfully.`, {
        filePath: fullPath,
        structuredPatch: patch,
      })
    },
  }
}
