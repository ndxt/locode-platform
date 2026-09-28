import { LOCODE_GATEWAY_RUN_TOOL_NAME, resolveLegacyLocodeToolName } from './toolDefinitions.js';
import { isRecord } from './utils.js';

/** Gateway execution returns diagnostic values even when the backend request fails. */
export function isGatewayRunFailure(toolName: string, result: unknown): boolean {
  if (resolveLegacyLocodeToolName(toolName) !== LOCODE_GATEWAY_RUN_TOOL_NAME || !isRecord(result)) {
    return false;
  }
  return (
    typeof result.error === 'string' || (typeof result.status === 'number' && result.status >= 400)
  );
}
