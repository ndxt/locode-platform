import { i18n } from '@shenbi/i18n/core';
import {
  LOCODE_DICTIONARY_CREATE_TOOL_NAME,
  LOCODE_DICTIONARY_UPDATE_TOOL_NAME,
} from '@local/claude-code-agent-locode-mcp/browser';
import type { LocodeConfirmedWriteSuccessEvent } from './runtimeHost.js';

export const LOCODE_DICTIONARY_WORKBENCH_VIEW_ID = 'dictionary.dict';

export function isConfirmedDictionaryWrite(event: LocodeConfirmedWriteSuccessEvent): boolean {
  return (
    event.toolName === LOCODE_DICTIONARY_CREATE_TOOL_NAME ||
    event.toolName === LOCODE_DICTIONARY_UPDATE_TOOL_NAME
  );
}

export function resolveConfirmedDictionaryCatalogCode(
  event: LocodeConfirmedWriteSuccessEvent,
): string | undefined {
  for (const value of [event.result, event.input]) {
    if (!isRecord(value)) continue;
    const direct = normalizedString(value.catalogCode);
    if (direct) return direct;
    const catalog = isRecord(value.catalog)
      ? normalizedString(value.catalog.catalogCode)
      : undefined;
    if (catalog) return catalog;
  }
  return undefined;
}

export function buildConfirmedDictionaryRefreshPayload(
  event: LocodeConfirmedWriteSuccessEvent,
  refreshKey: string | number,
): Record<string, unknown> {
  const catalogCode = resolveConfirmedDictionaryCatalogCode(event);
  return {
    viewId: LOCODE_DICTIONARY_WORKBENCH_VIEW_ID,
    get label() {
      return i18n.t('bridge.dictionary', { ns: 'agentChat' });
    },
    preview: false,
    activate: false,
    params: {
      refreshKey,
      platformTitle: true,
      ...(catalogCode ? { catalogCode } : {}),
    },
  };
}

export async function publishConfirmedDictionaryWriteRefresh(
  event: LocodeConfirmedWriteSuccessEvent,
  executeCommand: (commandId: string, payload?: unknown) => Promise<unknown>,
  refreshKey: string | number = Date.now(),
): Promise<PromiseSettledResult<unknown>[]> {
  if (!isConfirmedDictionaryWrite(event)) return [];
  const catalogCode = resolveConfirmedDictionaryCatalogCode(event);
  const operationId = [
    'browser-agent',
    event.toolName,
    catalogCode ? encodeURIComponent(catalogCode) : 'dictionary',
    refreshKey,
  ].join(':');
  return await Promise.allSettled([
    executeCommand('mcpActivity.recordLocalActivity', {
      operationId,
      toolName: event.toolName,
      phase: 'succeeded',
    }),
    executeCommand('workbench.openView', buildConfirmedDictionaryRefreshPayload(event, refreshKey)),
  ]);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function normalizedString(value: unknown): string | undefined {
  return typeof value === 'string' && value.trim() ? value.trim() : undefined;
}
