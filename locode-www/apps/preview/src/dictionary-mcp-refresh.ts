import { previewText } from './frontend-i18n';
import {
  LOCODE_DICTIONARY_CREATE_TOOL_NAME,
  LOCODE_DICTIONARY_UPDATE_TOOL_NAME,
} from '@local/claude-code-agent-locode-mcp/browser';

export interface DictionaryWorkbenchRefreshRequest {
  refreshKey: string | number;
  catalogCode?: string | undefined;
}

export function isDictionaryWriteToolName(toolName: string): boolean {
  return (
    toolName === LOCODE_DICTIONARY_CREATE_TOOL_NAME ||
    toolName === LOCODE_DICTIONARY_UPDATE_TOOL_NAME
  );
}

export function readDictionaryCatalogCodeFromOperationId(operationId: string): string | undefined {
  const marker = ':dictionary:';
  const markerIndex = operationId.indexOf(marker);
  if (markerIndex < 0) return undefined;
  const encodedCatalogCode = operationId
    .slice(markerIndex + marker.length)
    .split(':', 1)[0]
    ?.trim();
  if (!encodedCatalogCode) return undefined;
  try {
    return decodeURIComponent(encodedCatalogCode).trim() || undefined;
  } catch {
    return undefined;
  }
}

export function buildDictionaryWorkbenchRefreshPayload(
  request: DictionaryWorkbenchRefreshRequest,
): Record<string, unknown> {
  const catalogCode = request.catalogCode?.trim();
  return {
    viewId: 'dictionary.dict',
    get label() { return previewText('dataDictionary'); },
    preview: false,
    activate: false,
    params: {
      refreshKey: request.refreshKey,
      ...(catalogCode ? { catalogCode } : {}),
    },
  };
}

export async function refreshDictionaryWorkbench(
  executeCommand: (commandId: string, payload?: unknown) => Promise<unknown>,
  request: DictionaryWorkbenchRefreshRequest,
): Promise<void> {
  await executeCommand('workbench.openView', buildDictionaryWorkbenchRefreshPayload(request));
}
