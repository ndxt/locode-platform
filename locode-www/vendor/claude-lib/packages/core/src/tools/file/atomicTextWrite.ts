import type { WorkspaceTextFile } from '../../adapters/types.js';
import type { FileWriteAppliedEvent } from '../../protocol/events.js';
import type { ToolServices } from '../types.js';
import { structuredPatch } from './diff.js';
import { refreshFileStateAfterWrite } from './refreshFileState.js';

export interface AtomicTextWriteInput {
  filePath: string;
  content: string;
  expected: WorkspaceTextFile;
  toolUseId: string;
  conflictMessage: string;
  createDirs?: boolean;
}

export interface AtomicTextWriteWarning {
  code: 'FILE_STATE_REFRESH_FAILED' | 'SKILL_REFRESH_FAILED';
  message: string;
}

export type AtomicTextWriteResult =
  | {
      ok: true;
      mode: 'create' | 'update';
      event: FileWriteAppliedEvent;
      committedSnapshot: WorkspaceTextFile;
      writeResult: Awaited<ReturnType<ToolServices['workspace']['writeTextAtomic']>>;
      postWriteWarnings: AtomicTextWriteWarning[];
    }
  | {
      ok: false;
      message: string;
      errorCode: 'AGENT_WRITE_CONFLICT';
    };

/**
 * Commits text against an immutable read snapshot. Permission remains the
 * caller's responsibility so trusted, already-authorized workflows can share
 * the same CAS, file-state, skill-refresh, and applied-event semantics as the
 * interactive Write tool without manufacturing a second approval request.
 */
export async function commitAtomicTextWrite(
  services: Pick<
    ToolServices,
    'workspace' | 'fileState' | 'activateSkillsForPaths' | 'checkpointFileIntent' | 'abortSignal'
  >,
  input: AtomicTextWriteInput,
): Promise<AtomicTextWriteResult> {
  services.abortSignal.throwIfAborted();
  const beforeCommit = await services.workspace.readTextWithMetadata(input.filePath);
  services.abortSignal.throwIfAborted();
  if (workspaceTextFileChanged(beforeCommit, input.expected)) {
    return {
      ok: false,
      message: input.conflictMessage,
      errorCode: 'AGENT_WRITE_CONFLICT',
    };
  }

  const mode = beforeCommit.exists ? 'update' : 'create';
  const patch = structuredPatch(beforeCommit.content, input.content);
  await services.checkpointFileIntent?.(input.filePath, input.content);
  services.abortSignal.throwIfAborted();
  try {
    const writeResult = await services.workspace.writeTextAtomic(input.filePath, input.content, {
      encoding: input.expected.encoding,
      lineEndings: input.expected.lineEndings,
      expectedMtimeMs: input.expected.exists ? input.expected.mtimeMs : undefined,
      expectedContentHash: input.expected.exists ? input.expected.contentHash : undefined,
      expectedVersion: input.expected.exists ? input.expected.version : undefined,
      expectedExists: input.expected.exists,
      createDirs: input.createDirs ?? true,
    });
    // The atomic workspace write above is the commit point. Post-write cache
    // and skill refreshes must not turn a durable write into a false failure:
    // callers need the exact committed snapshot so a follow-up repair cannot
    // accidentally overwrite a newer version.
    const postWriteWarnings: AtomicTextWriteWarning[] = [];
    try {
      await refreshFileStateAfterWrite(services, input.filePath, {
        content: input.content,
        timestamp: writeResult.mtimeMs,
        contentHash: writeResult.contentHash,
        version: writeResult.version,
      });
    } catch {
      postWriteWarnings.push({
        code: 'FILE_STATE_REFRESH_FAILED',
        message: 'The file was written, but the local file-state cache could not be refreshed.',
      });
    }
    try {
      await services.activateSkillsForPaths?.([input.filePath]);
    } catch {
      postWriteWarnings.push({
        code: 'SKILL_REFRESH_FAILED',
        message: 'The file was written, but related skill activation could not be refreshed.',
      });
    }
    return {
      ok: true,
      mode,
      event: {
        type: 'file_write_applied',
        toolUseId: input.toolUseId,
        filePath: input.filePath,
        mode,
        structuredPatch: patch,
      },
      committedSnapshot: {
        exists: true,
        content: input.content,
        encoding: input.expected.encoding,
        lineEndings: input.expected.lineEndings,
        mtimeMs: writeResult.mtimeMs,
        mode: input.expected.mode,
        contentHash: writeResult.contentHash,
        version: writeResult.version,
      },
      writeResult,
      postWriteWarnings,
    };
  } catch (error) {
    if (errorCode(error) === 'AGENT_WRITE_CONFLICT') {
      return {
        ok: false,
        message: input.conflictMessage,
        errorCode: 'AGENT_WRITE_CONFLICT',
      };
    }
    throw error;
  }
}

export function workspaceTextFileChanged(
  current: Pick<WorkspaceTextFile, 'exists' | 'content' | 'mtimeMs' | 'contentHash' | 'version'>,
  expected: Pick<WorkspaceTextFile, 'exists' | 'content' | 'mtimeMs' | 'contentHash' | 'version'>,
): boolean {
  if (current.exists !== expected.exists) return true;
  if (!current.exists) return false;
  if (current.version && expected.version && current.version !== expected.version) return true;
  if (current.contentHash && expected.contentHash && current.contentHash !== expected.contentHash)
    return true;
  if (current.content !== expected.content) return true;
  return (
    current.mtimeMs !== undefined &&
    expected.mtimeMs !== undefined &&
    current.mtimeMs !== expected.mtimeMs
  );
}

function errorCode(error: unknown): string | undefined {
  if (!error || typeof error !== 'object') return undefined;
  const value = (error as { code?: unknown }).code;
  return typeof value === 'string' ? value : undefined;
}
