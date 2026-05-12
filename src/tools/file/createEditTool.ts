import { randomUUID } from 'node:crypto'
import type { PermissionDecision } from '../../protocol/permissions.js'
import type { FileEdit } from '../../protocol/tools.js'
import { isPlanFilePath, isPlanModeActive } from '../../runtime/planMode.js'
import type { RuntimeTool } from '../types.js'
import { toolError, toolResult } from '../types.js'
import {
  applyEditsToFile,
  findActualString,
  getPatchForEdit,
} from './editSemantics.js'

type EditInput = {
  file_path?: string
  old_string?: string
  new_string?: string
  replace_all?: boolean
}

export function createEditTool(): RuntimeTool {
  return {
    name: 'Edit',
    description: 'Performs exact string replacement in a text file. The file must be read first.',
    inputSchema: {
      type: 'object',
      properties: {
        file_path: { type: 'string' },
        old_string: { type: 'string' },
        new_string: { type: 'string' },
        replace_all: { type: 'boolean' },
      },
      required: ['file_path', 'old_string', 'new_string'],
      additionalProperties: false,
    },
    async *execute(input, context) {
      const parsed = input as EditInput
      if (!parsed.file_path || parsed.old_string === undefined || parsed.new_string === undefined) {
        return toolError('Edit failed: file_path, old_string, and new_string are required.')
      }
      if (parsed.old_string === parsed.new_string) {
        return toolError('No changes to make: old_string and new_string are exactly the same.')
      }
      const workspace = context.container.adapters.workspace
      const fullPath = await workspace.resolvePath(parsed.file_path, context.container.cwd)
      const isPlanFileEdit = isPlanModeActive(context.container) && isPlanFilePath(context.container, fullPath)
      if (isPlanModeActive(context.container) && !isPlanFileEdit) {
        return toolError(
          `Plan mode is active. Edit is only allowed for the plan file: ${context.container.planMode.planFilePath}`,
        )
      }
      const priorRead = context.container.fileState.get(fullPath)
      if (!priorRead || priorRead.isPartialView) {
        return toolError('File has not been read yet. Read it first before writing to it.')
      }

      const current = await workspace.readTextWithMetadata(fullPath)
      if (!current.exists) return toolError('File does not exist.')
      if (current.mtimeMs > priorRead.timestamp && current.contentHash !== priorRead.contentHash) {
        return toolError('File has been modified since read. Read it again before editing.')
      }
      const actualOldString = findActualString(current.content, parsed.old_string)
      if (!actualOldString) {
        return toolError(`String to replace not found in file.\nString: ${parsed.old_string}`)
      }
      const matches = current.content.split(actualOldString).length - 1
      if (matches > 1 && !parsed.replace_all) {
        return toolError(
          `Found ${matches} matches of the string to replace, but replace_all is false. Provide more context or set replace_all to true.`,
        )
      }
      const { patch, updatedFile } = getPatchForEdit({
        fileContents: current.content,
        oldString: actualOldString,
        newString: parsed.new_string,
        replaceAll: parsed.replace_all ?? false,
      })
      yield {
        type: 'file_edit_preview',
        toolUseId: context.toolUseId,
        filePath: fullPath,
        oldString: actualOldString,
        newString: parsed.new_string,
        replaceAll: parsed.replace_all ?? false,
        structuredPatch: patch,
      }
      let decision: PermissionDecision
      if (isPlanFileEdit) {
        decision = { behavior: 'allow' }
      } else {
        decision = yield* context.container.permissionChannel.request({
          requestId: randomUUID(),
          toolUseId: context.toolUseId,
          toolName: 'Edit',
          input: parsed,
          message: `Edit ${fullPath}`,
          preview: patch,
          agentId: context.agentId,
        })
      }
      if (decision.behavior === 'deny') {
        return toolError(decision.message ?? 'User rejected edit.')
      }

      const commit = await resolveEditedContent(decision, {
        filePath: fullPath,
        oldContent: current.content,
        defaultContent: updatedFile,
      })
      const beforeCommit = await workspace.readTextWithMetadata(fullPath)
      if (
        beforeCommit.exists &&
        beforeCommit.mtimeMs > current.mtimeMs &&
        beforeCommit.contentHash !== current.contentHash
      ) {
        return toolError('File changed while waiting for permission. Read it again before editing.')
      }
      const result = await workspace.writeTextAtomic(fullPath, commit.content, {
        encoding: beforeCommit.encoding,
        lineEndings: beforeCommit.lineEndings,
        expectedMtimeMs: beforeCommit.mtimeMs,
        expectedContentHash: beforeCommit.contentHash,
        createDirs: true,
      })
      context.container.fileState.set(fullPath, {
        content: commit.content,
        timestamp: result.mtimeMs,
        contentHash: result.contentHash,
      })
      yield {
        type: 'file_edit_applied',
        toolUseId: context.toolUseId,
        filePath: fullPath,
        structuredPatch: patch,
        userModified: commit.userModified,
      }
      return toolResult(`The file ${fullPath} has been updated successfully.`, {
        filePath: fullPath,
        structuredPatch: patch,
        userModified: commit.userModified,
      })
    },
  }
}

async function resolveEditedContent(
  decision: PermissionDecision,
  context: { filePath: string; oldContent: string; defaultContent: string },
): Promise<{ content: string; userModified: boolean }> {
  if (decision.behavior === 'allow_with_modified_content') {
    if (decision.filePath !== context.filePath) {
      throw new Error('Modified content path does not match requested edit path.')
    }
    return { content: decision.newContent, userModified: true }
  }
  if (decision.behavior === 'allow_with_modified_edits') {
    return {
      content: applyEditsToFile(context.oldContent, decision.edits as FileEdit[]),
      userModified: true,
    }
  }
  if (decision.behavior === 'allow' && typeof decision.updatedInput === 'object') {
    return { content: context.defaultContent, userModified: decision.userModified ?? false }
  }
  return { content: context.defaultContent, userModified: false }
}
