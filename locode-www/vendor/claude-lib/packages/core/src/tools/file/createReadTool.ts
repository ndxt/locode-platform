import { addLineNumbers } from '../../utils/lineNumbers.js';
import type { RuntimeTool } from '../types.js';
import { toolError, toolResult } from '../types.js';
import { persistenceNotice } from './persistenceNotice.js';

type ReadInput = {
  file_path?: string;
  offset?: number;
  limit?: number;
  pages?: string;
};

export function createReadTool(): RuntimeTool {
  return {
    name: 'Read',
    description:
      'Reads a file from the local workspace. Supports offset and limit for line ranges. Edit may follow a partial read when the workspace supplies a whole-file hash or version. Before overwriting with Write, read the whole file in one untruncated call; omit offset and limit. Separate partial reads do not combine into a full-file overwrite precondition.',
    inputSchema: {
      type: 'object',
      properties: {
        file_path: { type: 'string', description: 'Absolute or workspace-relative path to read' },
        offset: { type: 'number', description: '1-based line number to start reading from' },
        limit: { type: 'number', description: 'Number of lines to read' },
        pages: { type: 'string', description: 'Reserved for PDF page ranges' },
      },
      required: ['file_path'],
      additionalProperties: false,
    },
    async *execute(input, context) {
      const parsed = input as ReadInput;
      if (!parsed.file_path) return toolError('Read failed: file_path is required.');
      const fullPath = await context.services.workspace.resolvePath(
        parsed.file_path,
        context.services.currentDirectory,
      );
      const range = await context.services.workspace.readTextRange(fullPath, {
        offsetLine: parsed.offset ?? 1,
        limitLines: parsed.limit,
        signal: context.services.abortSignal,
      });
      context.services.fileState.set(fullPath, {
        content: range.content,
        timestamp: range.mtimeMs,
        contentHash: range.contentHash,
        version: range.version,
        offset: range.startLine,
        limit: parsed.limit,
        isPartialView: isPartialRead(range),
      });
      await context.services.activateSkillsForPaths?.([fullPath]);
      yield {
        type: 'file_read',
        toolUseId: context.toolUseId,
        filePath: fullPath,
        startLine: range.startLine,
        numLines: range.numLines,
        totalLines: range.totalLines,
        truncated: range.truncated,
      };
      const content = addLineNumbers(range.content, range.startLine);
      return {
        ...toolResult(content + persistenceNotice(range.persistence), {
          filePath: fullPath,
          startLine: range.startLine,
          numLines: range.numLines,
          totalLines: range.totalLines,
          version: range.version,
          truncated: range.truncated === true,
          ...(range.persistence ? { persistence: range.persistence } : {}),
        }),
        ...(range.contextSource === 'skill_reference'
          ? { contextSource: 'skill_reference' as const }
          : {}),
        contextPatch: { refreshSkills: true },
      };
    },
  };
}

function isPartialRead(range: {
  startLine: number;
  numLines: number;
  totalLines: number;
  truncated?: boolean;
}): boolean {
  return Boolean(
    range.startLine > 1 || range.truncated === true || range.numLines < range.totalLines,
  );
}
