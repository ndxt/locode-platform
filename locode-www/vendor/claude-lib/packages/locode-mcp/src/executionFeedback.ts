import {
  LOCODE_ARTIFACT_PUBLISH_TOOL_NAME,
  LOCODE_ARTIFACT_RESOLVE_UNCERTAIN_TOOL_NAME,
  LOCODE_GATEWAY_RUN_TOOL_NAME,
  LOCODE_PERMISSION_COMMIT_TOOL_NAME,
  LOCODE_MENU_COMMIT_TOOL_NAME,
  resolveLegacyLocodeToolName,
} from './toolDefinitions.js';
import { isRecord } from './utils.js';
import {
  isProjectVersionWriteTool,
  LOCODE_FILE_VERSION_RESTORE_TOOL_NAME,
} from './projectVersionTools.js';

/** Diagnostic results must be failures in both embedded and external MCP transports. */
export function isLocodeExecutionFailure(toolName: string, result: unknown): boolean {
  if (!isRecord(result)) return false;
  const name = resolveLegacyLocodeToolName(toolName);
  if (isProjectVersionWriteTool(name))
    return (
      result.preview !== true && (result.state !== 'SUCCEEDED' || result.commandVerified !== true)
    );
  if (name === LOCODE_FILE_VERSION_RESTORE_TOOL_NAME) return result.ok !== true || !result.stageId;
  if (name === LOCODE_PERMISSION_COMMIT_TOOL_NAME || name === LOCODE_MENU_COMMIT_TOOL_NAME)
    return result.status !== 'completed';
  if (
    name === LOCODE_ARTIFACT_PUBLISH_TOOL_NAME ||
    name === LOCODE_ARTIFACT_RESOLVE_UNCERTAIN_TOOL_NAME
  )
    return result.ok !== true;
  if (name !== LOCODE_GATEWAY_RUN_TOOL_NAME) return false;
  return (
    typeof result.error === 'string' ||
    result.executionAttempted === false ||
    (typeof result.status === 'number' && result.status >= 400) ||
    (typeof result.businessCode === 'number' && result.businessCode !== 0)
  );
}
