import type { RuntimeTool, ToolExecutionResult } from '@local/claude-code-agent-runtime/browser';
import type { LocodeAgentActiveFile } from './plugin.js';

export const LOCODE_DB_SYNC_METADATA_TOOL_NAME = 'mcp__locode_db__sync_metadata';

const SYNC_SINGLE_TABLE_COMMAND = 'locode.database.syncSingleTableMetadata';
const SYNC_TABLES_COMMAND = 'locode.database.syncTables';

export interface LocodeDatabaseMcpToolBridge {
  executeCommand(commandId: string, payload?: unknown): Promise<unknown> | unknown;
  getActiveFile?: (() => LocodeAgentActiveFile | undefined) | undefined;
  refreshWorkspace?:
    | ((input: {
        fileId: string;
        tableNames: string[];
        syncResult: unknown;
      }) => Promise<unknown> | unknown)
    | undefined;
}

type SyncMetadataInput = {
  fileId?: unknown;
  tableNames?: unknown;
};

export function createLocodeDatabaseMcpTools(
  bridge?: LocodeDatabaseMcpToolBridge | undefined,
): RuntimeTool[] {
  if (!bridge?.executeCommand) return [];
  return [createSyncMetadataTool(bridge)];
}

function createSyncMetadataTool(bridge: LocodeDatabaseMcpToolBridge): RuntimeTool {
  return {
    name: LOCODE_DB_SYNC_METADATA_TOOL_NAME,
    description:
      'Synchronize Locode database metadata for existing physical tables through the editor host. Use this for physical_only DB tables before generating metadata-backed CRUD work; it calls the ER/host metadata sync workflow, not local file creation.',
    inputSchema: {
      type: 'object',
      properties: {
        fileId: {
          type: 'string',
          description:
            'Optional DB resource file id, hidden DB AI context file id, or hidden DB table context file id. Defaults to the active DB file.',
        },
        tableNames: {
          type: 'array',
          items: { type: 'string' },
          minItems: 1,
          description: 'Physical table names to reverse-sync into platform metadata.',
        },
      },
      required: ['tableNames'],
      additionalProperties: false,
    },
    async *execute(input, context) {
      const parsed = input as SyncMetadataInput;
      const tableNames = normalizeTableNames(parsed.tableNames);
      if (tableNames.length === 0) {
        return toolError(
          `${LOCODE_DB_SYNC_METADATA_TOOL_NAME} failed: tableNames must be a non-empty string array.`,
        );
      }

      const activeFile = bridge.getActiveFile?.();
      const fileId = normalizeString(parsed.fileId) ?? normalizeString(activeFile?.fileId);
      if (!fileId) {
        return toolError(
          `${LOCODE_DB_SYNC_METADATA_TOOL_NAME} failed: fileId is required when the active file is not a DB resource or hidden DB AI context file.`,
          { tableNames },
        );
      }

      const permission = yield* context.services.permissionChannel.request({
        requestId: createRequestId(),
        toolUseId: context.toolUseId,
        toolName: LOCODE_DB_SYNC_METADATA_TOOL_NAME,
        input: { fileId, tableNames },
        message: `同步 ${tableNames.join(', ')} 的数据库元数据？`,
        preview: {
          fileId,
          tableNames,
          command: tableNames.length === 1 ? SYNC_SINGLE_TABLE_COMMAND : SYNC_TABLES_COMMAND,
        },
        agentId: context.agentId,
      });
      if (permission.behavior === 'deny') {
        return toolError(permission.message ?? 'User rejected database metadata sync.', {
          fileId,
          tableNames,
        });
      }

      try {
        const syncResult = await executeSyncCommand(bridge, fileId, tableNames);
        const refreshResult = await bridge.refreshWorkspace?.({
          fileId,
          tableNames,
          syncResult,
        });
        return buildSyncResult(fileId, tableNames, syncResult, refreshResult);
      } catch (error) {
        return toolError(`${LOCODE_DB_SYNC_METADATA_TOOL_NAME} failed: ${errorToMessage(error)}`, {
          fileId,
          tableNames,
        });
      }
    },
  };
}

async function executeSyncCommand(
  bridge: LocodeDatabaseMcpToolBridge,
  fileId: string,
  tableNames: string[],
): Promise<unknown> {
  if (tableNames.length === 1) {
    return await bridge.executeCommand(SYNC_SINGLE_TABLE_COMMAND, {
      fileId,
      tableName: tableNames[0],
    });
  }
  return await bridge.executeCommand(SYNC_TABLES_COMMAND, {
    fileId,
    tableNames,
  });
}

function buildSyncResult(
  fileId: string,
  tableNames: string[],
  syncResult: unknown,
  refreshResult: unknown,
): ToolExecutionResult {
  const metadataTableIds = extractMetadataTableIds(syncResult, tableNames, refreshResult);
  const refreshedFileId = normalizeString(asRecord(refreshResult)?.fileId);
  const metadataLines = Object.entries(metadataTableIds).map(
    ([tableName, metadataTableId]) => `${tableName}: metadataTableId=${metadataTableId}`,
  );
  const content = [
    `Synchronized database metadata for ${tableNames.join(', ')}.`,
    refreshedFileId ? `Refreshed ER canvas file: ${refreshedFileId}.` : undefined,
    metadataLines.length ? `Resolved metadata tables:\n${metadataLines.join('\n')}` : undefined,
    'Re-read database-er-ai-context and the target database-er-ai-table-context before continuing.',
  ]
    .filter(Boolean)
    .join('\n');

  return toolResult(content, {
    fileId,
    tableNames,
    ...(refreshedFileId ? { refreshedFileId } : {}),
    metadataTableIds,
  });
}

function normalizeTableNames(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return Array.from(
    new Set(
      value
        .map((item) => (typeof item === 'string' ? item.trim() : ''))
        .filter((item) => item.length > 0),
    ),
  );
}

function normalizeString(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined;
  const normalized = value.trim();
  return normalized ? normalized : undefined;
}

function extractMetadataTableIds(
  syncResult: unknown,
  tableNames: string[],
  refreshResult: unknown,
): Record<string, string> {
  const resultSources = [asRecord(syncResult), asRecord(refreshResult)].filter(
    (source): source is Record<string, unknown> => Boolean(source),
  );
  const ids: Record<string, string> = {};
  for (const tableName of tableNames) {
    const metadataTableId = resultSources
      .map((source) => metadataIdFromSource(source, tableName))
      .find((candidate): candidate is string => Boolean(candidate));
    if (metadataTableId) {
      ids[tableName] = metadataTableId;
    }
  }
  return ids;
}

function sameTableName(left: unknown, right: string): boolean {
  return typeof left === 'string' && left.toLowerCase() === right.toLowerCase();
}

function metadataIdFromSource(
  source: Record<string, unknown>,
  tableName: string,
): string | undefined {
  const resultTables = Array.isArray(source.tables) ? source.tables : [];
  const resultTable = resultTables
    .map((table) => asRecord(table))
    .find((table) => sameTableName(table?.tableName, tableName));
  const schemaBundle = asRecord(source.schemaBundle) ?? source;
  const metadata = asRecord(schemaBundle.metadata);
  const metadataTables = Array.isArray(metadata?.tables) ? metadata.tables : [];
  const metadataTable = metadataTables
    .map((table) => asRecord(table))
    .find((table) => sameTableName(table?.tableName, tableName));
  return metadataIdFromResultTable(resultTable) ?? normalizeString(metadataTable?.id);
}

function metadataIdFromResultTable(table: Record<string, unknown> | undefined): string | undefined {
  if (!table) return undefined;
  const metadata = asRecord(table.metadata);
  return (
    normalizeString(table.metadataTableId) ??
    normalizeString(metadata?.id) ??
    normalizeString(metadata?.tableId)
  );
}

function asRecord(value: unknown): Record<string, unknown> | undefined {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : undefined;
}

function createRequestId(): string {
  return globalThis.crypto?.randomUUID?.() ?? `locode-db-sync-${Date.now()}`;
}

function errorToMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function toolResult(content: string, data?: unknown): ToolExecutionResult {
  return { content, data };
}

function toolError(content: string, data?: unknown): ToolExecutionResult {
  return { content, isError: true, data };
}
