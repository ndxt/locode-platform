import { readLocodePartialWriteDetails } from './partialWrite.js';
import { sanitizeLocodeMcpMessage, sanitizeLocodeMcpOutput } from './outputSanitizer.js';
import {
  LOCODE_FLOW_UPDATE_MODULE_CONTEXT_TOOL_NAME,
  LOCODE_FLOW_UPDATE_ORGANIZATION_DICTIONARY_TOOL_NAME,
  resolveLegacyLocodeToolName,
} from './toolDefinitions.js';

/** Same model-visible recovery evidence for embedded tools and external MCP clients. */
export function flowModuleContextFailure(name: string, error: unknown): unknown | undefined {
  name = resolveLegacyLocodeToolName(name);
  if (
    name !== LOCODE_FLOW_UPDATE_MODULE_CONTEXT_TOOL_NAME &&
    name !== LOCODE_FLOW_UPDATE_ORGANIZATION_DICTIONARY_TOOL_NAME
  )
    return undefined;
  const partial = readLocodePartialWriteDetails(error);
  if (!partial) return undefined;
  return sanitizeLocodeMcpOutput({
    code: 'FLOW_CONTEXT_WRITE_UNVERIFIED',
    message: sanitizeLocodeMcpMessage(error),
    completedCount: partial.completedCount,
    ...(partial.failureTarget ? { failureTarget: partial.failureTarget } : {}),
    result: partial.result,
    recovery: 'read-native-context-without-replay',
  });
}
