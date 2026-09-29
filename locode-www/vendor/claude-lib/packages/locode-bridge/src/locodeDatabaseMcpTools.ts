import type { RuntimeTool, ToolExecutionResult } from '@local/claude-code-agent-runtime/browser';
import { DATABASE_DRAFT_INDEXES_SCHEMA, normalizeDatabaseDraftIndexes } from '@shenbi/schema';
import type { LocodeAgentActiveFile } from './plugin.js';

export const LOCODE_DB_SYNC_METADATA_TOOL_NAME = 'mcp__locode_db__sync_metadata';
export const LOCODE_DB_CREATE_DRAFT_TABLE_TOOL_NAME = 'mcp__locode_db__create_draft_table';
export const LOCODE_DB_SAVE_DRAFT_TABLE_COLUMNS_TOOL_NAME =
  'mcp__locode_db__save_draft_table_columns';
export const LOCODE_DB_SAVE_METADATA_RELATION_TOOL_NAME = 'mcp__locode_db__save_metadata_relation';
export const LOCODE_DB_PREVIEW_PUBLISH_TABLE_SQL_TOOL_NAME =
  'mcp__locode_db__preview_publish_table_sql';
export const LOCODE_DB_REVERT_TABLE_TOOL_NAME = 'mcp__locode_db__revert_table';
export const LOCODE_DB_PUBLISH_TABLE_TOOL_NAME = 'mcp__locode_db__publish_table';

const SYNC_SINGLE_TABLE_COMMAND = 'locode.database.syncSingleTableMetadata';
const SYNC_TABLES_COMMAND = 'locode.database.syncTables';
const CREATE_DRAFT_TABLE_COMMAND = 'locode.database.createDraftTable';
const SAVE_DRAFT_TABLE_COLUMNS_COMMAND = 'locode.database.saveDraftTableColumns';
const SAVE_METADATA_RELATION_COMMAND = 'locode.database.saveMetadataRelation';
const PREVIEW_PUBLISH_TABLE_SQL_COMMAND = 'locode.database.previewPublishTableSql';
const PUBLISH_TABLE_COMMAND = 'locode.database.publishTable';
const READ_CACHED_SCHEMA_BUNDLE_COMMAND = 'locode.database.readCachedSchemaBundle';

export interface LocodeDatabaseMcpToolBridge {
  executeCommand(commandId: string, payload?: unknown): Promise<unknown> | unknown;
  getActiveFile?: (() => LocodeAgentActiveFile | undefined) | undefined;
  refreshWorkspace?:
    | ((input: {
        fileId: string;
        tableNames?: string[];
        tableName?: string;
        tableId?: string;
        operation?: string;
        syncResult?: unknown;
        result?: unknown;
      }) => Promise<unknown> | unknown)
    | undefined;
}

type SyncMetadataInput = {
  fileId?: unknown;
  tableNames?: unknown;
};

type CreateDraftTableInput = {
  fileId?: unknown;
  tableName?: unknown;
  tableLabelName?: unknown;
  tableComment?: unknown;
  columns?: unknown;
  indexes?: unknown;
  position?: unknown;
};

type SaveDraftTableColumnsInput = {
  fileId?: unknown;
  tableName?: unknown;
  columns?: unknown;
  indexes?: unknown;
};

type SaveMetadataRelationInput = {
  fileId?: unknown;
  relationId?: unknown;
  relationName?: unknown;
  parentTableName?: unknown;
  parentTableId?: unknown;
  childTableName?: unknown;
  childTableId?: unknown;
  referenceColumns?: unknown;
  relationComment?: unknown;
};

type PublishTableInput = {
  fileId?: unknown;
  tableId?: unknown;
  tableName?: unknown;
};

type ColumnPayload = Record<string, unknown>;
type ReferenceColumnPayload = { parentColumn: string; childColumn: string };

interface DraftTableIdentity {
  tableId: string;
  tableName?: string;
}

export function createLocodeDatabaseMcpTools(
  bridge?: LocodeDatabaseMcpToolBridge | undefined,
): RuntimeTool[] {
  if (!bridge?.executeCommand) return [];
  const factories = [
    createSyncMetadataTool,
    createCreateDraftTableTool,
    createSaveDraftTableColumnsTool,
    createSaveMetadataRelationTool,
    createPreviewPublishTableSqlTool,
    createPublishTableTool,
    createRevertTableTool,
  ];
  return factories.map((factory) => {
    const base = factory(bridge);
    const schema = base.inputSchema as {
      properties?: Record<string, unknown>;
      required?: string[];
    };
    return {
      ...base,
      inputSchema: {
        ...schema,
        type: 'object',
        additionalProperties: false,
        properties: {
          ...schema.properties,
          resourceId: {
            type: 'string',
            description:
              'Explicit database identity, required for all DB writes and multi-database documents.',
          },
        },
        required: [...(schema.required ?? []), 'resourceId'],
      },
      async *execute(input, context) {
        const resourceId = normalizeString(asRecord(input)?.resourceId);
        if (!resourceId)
          return toolError('resourceId is required; choose the database explicitly.');
        const warnings: string[] = [];
        let committed = false;
        const scoped: LocodeDatabaseMcpToolBridge = {
          ...bridge,
          executeCommand: async (command, payload) => {
            try {
              const result = await bridge.executeCommand(command, {
                ...asRecord(payload),
                resourceId,
              });
              if (command === READ_CACHED_SCHEMA_BUNDLE_COMMAND) {
                const partitions = asRecord(asRecord(result)?.byResource);
                return partitions ? partitions[resourceId] : result;
              }
              return result;
            } catch (error) {
              if (asRecord(error)?.committed === true) {
                committed = true;
                warnings.push(errorToMessage(error));
                return { committed: true };
              }
              throw error;
            }
          },
          refreshWorkspace: async (request) => {
            try {
              return await bridge.refreshWorkspace?.(request);
            } catch (error) {
              const warning = `Write completed; refresh failed: ${errorToMessage(error)}. Retry refresh, not the write.`;
              warnings.push(warning);
              return { warning };
            }
          },
        };
        const scopedContext = {
          ...context,
          services: {
            ...context.services,
            permissionChannel: {
              ...context.services.permissionChannel,
              request: (
                request: Parameters<typeof context.services.permissionChannel.request>[0],
              ) =>
                context.services.permissionChannel.request({
                  ...request,
                  input: { ...asRecord(request.input), resourceId },
                  preview: { ...asRecord(request.preview), resourceId },
                }),
            },
          },
        };
        const result = yield* factory(scoped).execute(input, scopedContext);
        return warnings.length
          ? {
              ...result,
              ...(committed ? { isError: false } : {}),
              content:
                (committed ? 'Write completed.' : result.content) +
                '\nWarning: ' +
                warnings.join('\n'),
              data: { result: result.data, committed, warnings },
            }
          : result;
      },
    };
  });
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
            'Optional actual ER file id, hidden DB AI context file id, or hidden DB table context file id; not the database resourceId/serviceId. Defaults to the active DB file.',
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

      const fileId = resolveFileId(bridge, parsed.fileId);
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

function createCreateDraftTableTool(bridge: LocodeDatabaseMcpToolBridge): RuntimeTool {
  return {
    name: LOCODE_DB_CREATE_DRAFT_TABLE_TOOL_NAME,
    description:
      'Create a Locode ER table-structure draft through the editor host. Use this in live Locode DB/ER context instead of creating local .db.json files or new directories.',
    inputSchema: {
      type: 'object',
      properties: {
        fileId: {
          type: 'string',
          description:
            'Optional actual ER file id, hidden DB AI context file id, or hidden DB table context file id; not the database resourceId/serviceId. Defaults to the active DB file.',
        },
        tableName: {
          type: 'string',
          description: 'Physical table name for the draft table.',
        },
        tableLabelName: {
          type: 'string',
          description: 'Business label shown in ER, usually Chinese.',
        },
        tableComment: {
          type: 'string',
          description: 'Optional table remark/comment.',
        },
        indexes: DATABASE_DRAFT_INDEXES_SCHEMA,
        columns: {
          type: 'array',
          minItems: 1,
          items: {
            type: 'object',
            additionalProperties: true,
          },
          description:
            'Draft columns using Locode ColumnDef/TableStruct metadata fields such as columnName, fieldLabelName, fieldType, maxLength, scale, primaryKey, mandatory, defaultValue, columnComment, and index.',
        },
        position: {
          type: 'object',
          properties: {
            x: { type: 'number' },
            y: { type: 'number' },
          },
          required: ['x', 'y'],
          additionalProperties: false,
          description: 'Optional ER canvas position.',
        },
      },
      required: ['tableName', 'tableLabelName', 'columns'],
      additionalProperties: false,
    },
    async *execute(input, context) {
      const parsed = input as CreateDraftTableInput;
      const fileId = resolveFileId(bridge, parsed.fileId);
      const tableName = normalizeString(parsed.tableName);
      const tableLabelName = normalizeString(parsed.tableLabelName);
      const tableComment = normalizeString(parsed.tableComment);
      const columns = normalizeColumns(parsed.columns);
      const position = normalizePosition(parsed.position);
      if (!fileId || !tableName || !tableLabelName || !columns?.length) {
        return toolError(
          `${LOCODE_DB_CREATE_DRAFT_TABLE_TOOL_NAME} failed: fileId, tableName, tableLabelName, and a non-empty columns array are required.`,
          { fileId, tableName, tableLabelName },
        );
      }

      const payload = {
        fileId,
        tableName,
        tableLabelName,
        ...(tableComment ? { tableComment } : {}),
        columns,
        ...(parsed.indexes !== undefined
          ? {
              indexes: normalizeDatabaseDraftIndexes(
                parsed.indexes,
                columns.map((column) => String(column.columnName ?? column.name ?? '')),
              ),
            }
          : {}),
        ...(position ? { position } : {}),
      };
      const permission = yield* context.services.permissionChannel.request({
        requestId: createRequestId(),
        toolUseId: context.toolUseId,
        toolName: LOCODE_DB_CREATE_DRAFT_TABLE_TOOL_NAME,
        input: payload,
        message: `创建表结构草稿 ${tableName}（${tableLabelName}）？`,
        preview: {
          fileId,
          tableName,
          tableLabelName,
          columnCount: columns.length,
          command: CREATE_DRAFT_TABLE_COMMAND,
        },
        agentId: context.agentId,
      });
      if (permission.behavior === 'deny') {
        return toolError(permission.message ?? 'User rejected draft table creation.', payload);
      }

      try {
        const createResult = await bridge.executeCommand(CREATE_DRAFT_TABLE_COMMAND, payload);
        if (createResult == null) {
          throw new Error(
            'No draft mutation was performed. Resolve a real ER or hidden DB context fileId; a database resourceId is not a fileId.',
          );
        }
        const refreshResult = await bridge.refreshWorkspace?.({
          fileId,
          tableName,
          tableNames: [tableName],
          operation: 'create_draft_table',
          result: createResult,
        });
        return buildDraftMutationResult({
          action: 'Created draft table',
          fileId,
          tableName,
          result: createResult,
          refreshResult,
        });
      } catch (error) {
        return toolError(
          `${LOCODE_DB_CREATE_DRAFT_TABLE_TOOL_NAME} failed: ${errorToMessage(error)}`,
          { fileId, tableName },
        );
      }
    },
  };
}

function createSaveDraftTableColumnsTool(bridge: LocodeDatabaseMcpToolBridge): RuntimeTool {
  return {
    name: LOCODE_DB_SAVE_DRAFT_TABLE_COLUMNS_TOOL_NAME,
    description:
      'Save complete columns and optional NORMAL/UNIQUE index definitions to an existing Locode ER table draft. Omitted indexes are preserved; publishing never drops omitted physical indexes. This writes the /res/table draft only; it does not publish the real physical table.',
    inputSchema: {
      type: 'object',
      properties: {
        fileId: {
          type: 'string',
          description:
            'Optional actual ER file id, hidden DB AI context file id, or hidden DB table context file id; not the database resourceId/serviceId. Defaults to the active DB file.',
        },
        tableName: {
          type: 'string',
          description: 'Physical table name whose draft columns should be replaced.',
        },
        indexes: DATABASE_DRAFT_INDEXES_SCHEMA,
        columns: {
          type: 'array',
          minItems: 1,
          items: {
            type: 'object',
            additionalProperties: true,
          },
          description:
            'Complete replacement draft column list using Locode ColumnDef/TableStruct metadata fields.',
        },
      },
      required: ['tableName', 'columns'],
      additionalProperties: false,
    },
    async *execute(input, context) {
      const parsed = input as SaveDraftTableColumnsInput;
      const fileId = resolveFileId(bridge, parsed.fileId);
      const tableName = normalizeString(parsed.tableName);
      const columns = normalizeColumns(parsed.columns);
      if (!fileId || !tableName || !columns?.length) {
        return toolError(
          `${LOCODE_DB_SAVE_DRAFT_TABLE_COLUMNS_TOOL_NAME} failed: fileId, tableName, and a non-empty columns array are required.`,
          { fileId, tableName },
        );
      }

      const payload = {
        fileId,
        tableName,
        columns,
        ...(parsed.indexes !== undefined
          ? {
              indexes: normalizeDatabaseDraftIndexes(
                parsed.indexes,
                columns.map((column) => String(column.columnName ?? column.name ?? '')),
              ),
            }
          : {}),
      };
      const permission = yield* context.services.permissionChannel.request({
        requestId: createRequestId(),
        toolUseId: context.toolUseId,
        toolName: LOCODE_DB_SAVE_DRAFT_TABLE_COLUMNS_TOOL_NAME,
        input: payload,
        message: `保存 ${tableName} 的表结构草稿字段？`,
        preview: {
          fileId,
          tableName,
          columnCount: columns.length,
          command: SAVE_DRAFT_TABLE_COLUMNS_COMMAND,
        },
        agentId: context.agentId,
      });
      if (permission.behavior === 'deny') {
        return toolError(permission.message ?? 'User rejected draft column save.', payload);
      }

      try {
        const saveResult = await bridge.executeCommand(SAVE_DRAFT_TABLE_COLUMNS_COMMAND, payload);
        if (saveResult == null) {
          throw new Error(
            'No draft mutation was performed. Resolve a real ER or hidden DB context fileId; a database resourceId is not a fileId.',
          );
        }
        const refreshResult = await bridge.refreshWorkspace?.({
          fileId,
          tableName,
          tableNames: [tableName],
          operation: 'save_draft_table_columns',
          result: saveResult,
        });
        return buildDraftMutationResult({
          action: 'Saved draft columns for',
          fileId,
          tableName,
          result: saveResult,
          refreshResult,
        });
      } catch (error) {
        return toolError(
          `${LOCODE_DB_SAVE_DRAFT_TABLE_COLUMNS_TOOL_NAME} failed: ${errorToMessage(error)}`,
          { fileId, tableName },
        );
      }
    },
  };
}

function createSaveMetadataRelationTool(bridge: LocodeDatabaseMcpToolBridge): RuntimeTool {
  return {
    name: LOCODE_DB_SAVE_METADATA_RELATION_TOOL_NAME,
    description:
      'Create or update a Locode metadata table relation through the editor host. Use this only for tables that have already been published or synchronized into metadata; it writes platform metadata/ER relations and does not create physical foreign keys or publish DDL.',
    inputSchema: {
      type: 'object',
      properties: {
        fileId: {
          type: 'string',
          description:
            'Optional actual ER file id, hidden DB AI context file id, or hidden DB table context file id; not the database resourceId/serviceId. Defaults to the active DB file.',
        },
        relationId: {
          type: 'string',
          description: 'Existing metadata relation id. Pass it to update a known relation.',
        },
        relationName: {
          type: 'string',
          description: 'Required metadata relation name.',
        },
        parentTableName: {
          type: 'string',
          description: 'Parent metadata table name. Required unless parentTableId is provided.',
        },
        parentTableId: {
          type: 'string',
          description: 'Parent metadata table id. Preferred when known.',
        },
        childTableName: {
          type: 'string',
          description: 'Child metadata table name. Required unless childTableId is provided.',
        },
        childTableId: {
          type: 'string',
          description: 'Child metadata table id. Preferred when known.',
        },
        referenceColumns: {
          type: 'array',
          minItems: 1,
          items: {
            type: 'object',
            properties: {
              parentColumn: { type: 'string' },
              childColumn: { type: 'string' },
            },
            required: ['parentColumn', 'childColumn'],
            additionalProperties: false,
          },
          description:
            'Column mapping from parent table columns to child table columns. The host saves this as relationDetail: { parentColumn: childColumn }.',
        },
        relationComment: {
          type: 'string',
          description: 'Optional relation comment.',
        },
      },
      required: ['relationName', 'referenceColumns'],
      additionalProperties: false,
    },
    async *execute(input, context) {
      const parsed = input as SaveMetadataRelationInput;
      const fileId = resolveFileId(bridge, parsed.fileId);
      const relationId = normalizeString(parsed.relationId);
      const relationName = normalizeString(parsed.relationName);
      const parentTableName = normalizeString(parsed.parentTableName);
      const parentTableId = normalizeString(parsed.parentTableId);
      const childTableName = normalizeString(parsed.childTableName);
      const childTableId = normalizeString(parsed.childTableId);
      const relationComment = normalizeString(parsed.relationComment);
      const referenceColumns = normalizeReferenceColumns(parsed.referenceColumns);
      if (
        !fileId ||
        !relationName ||
        (!parentTableName && !parentTableId) ||
        (!childTableName && !childTableId) ||
        referenceColumns.length === 0
      ) {
        return toolError(
          `${LOCODE_DB_SAVE_METADATA_RELATION_TOOL_NAME} failed: fileId, relationName, parent table, child table, and non-empty referenceColumns are required.`,
          { fileId, relationName, parentTableName, parentTableId, childTableName, childTableId },
        );
      }

      const tableNames = Array.from(
        new Set(
          [parentTableName ?? parentTableId, childTableName ?? childTableId].filter(
            (value): value is string => Boolean(value),
          ),
        ),
      );
      const relationDetail = Object.fromEntries(
        referenceColumns.map((item) => [item.parentColumn, item.childColumn]),
      );
      const commandPayload = {
        fileId,
        ...(relationId ? { relationId } : {}),
        relationName,
        ...(relationComment ? { relationComment } : {}),
        ...(parentTableName ? { parentTableName } : {}),
        ...(parentTableId ? { parentTableId } : {}),
        ...(childTableName ? { childTableName } : {}),
        ...(childTableId ? { childTableId } : {}),
        relationDetail,
      };
      const permissionPayload = {
        ...commandPayload,
        referenceColumns,
      };
      const permission = yield* context.services.permissionChannel.request({
        requestId: createRequestId(),
        toolUseId: context.toolUseId,
        toolName: LOCODE_DB_SAVE_METADATA_RELATION_TOOL_NAME,
        input: permissionPayload,
        message: `保存元数据关联关系 ${relationName}？`,
        preview: {
          fileId,
          relationName,
          tableNames,
          referenceColumns,
          command: SAVE_METADATA_RELATION_COMMAND,
        },
        agentId: context.agentId,
      });
      if (permission.behavior === 'deny') {
        return toolError(
          permission.message ?? 'User rejected metadata relation save.',
          permissionPayload,
        );
      }

      try {
        const saveResult = await bridge.executeCommand(
          SAVE_METADATA_RELATION_COMMAND,
          commandPayload,
        );
        const refreshResult = await bridge.refreshWorkspace?.({
          fileId,
          tableNames,
          operation: 'save_metadata_relation',
          result: saveResult,
        });
        return buildMetadataRelationResult({
          fileId,
          relationName,
          tableNames,
          result: saveResult,
          refreshResult,
        });
      } catch (error) {
        return toolError(
          `${LOCODE_DB_SAVE_METADATA_RELATION_TOOL_NAME} failed: ${errorToMessage(error)}`,
          commandPayload,
        );
      }
    },
  };
}

function createPreviewPublishTableSqlTool(bridge: LocodeDatabaseMcpToolBridge): RuntimeTool {
  return {
    name: LOCODE_DB_PREVIEW_PUBLISH_TABLE_SQL_TOOL_NAME,
    description:
      'Preview SQL for publishing a Locode table-structure draft. This is read-only and must be used before asking to publish the real physical table.',
    inputSchema: {
      type: 'object',
      properties: {
        fileId: {
          type: 'string',
          description:
            'Optional actual ER file id, hidden DB AI context file id, or hidden DB table context file id; not the database resourceId/serviceId. Defaults to the active DB file.',
        },
        tableId: {
          type: 'string',
          description: 'Draft table id. Preferred when known.',
        },
        tableName: {
          type: 'string',
          description:
            'Physical table name. Used to resolve the draft table id from the cached schema bundle when tableId is omitted.',
        },
      },
      additionalProperties: false,
    },
    async *execute(input) {
      yield* noToolEvents();
      const parsed = input as PublishTableInput;
      const fileId = resolveFileId(bridge, parsed.fileId);
      if (!fileId) {
        return toolError(
          `${LOCODE_DB_PREVIEW_PUBLISH_TABLE_SQL_TOOL_NAME} failed: fileId is required when the active file is not a DB resource or hidden DB AI context file.`,
        );
      }

      try {
        const identity = await resolveDraftTableIdentity(bridge, fileId, parsed);
        const sqlResult = await bridge.executeCommand(PREVIEW_PUBLISH_TABLE_SQL_COMMAND, {
          fileId,
          tableId: identity.tableId,
          ...(identity.tableName ? { tableName: identity.tableName } : {}),
        });
        const sql = extractSqlText(sqlResult);
        const preview = asRecord(sqlResult);
        if (!normalizeString(preview?.fingerprint))
          throw new Error('The server did not return a complete publication preview.');
        return toolResult(`Preview SQL for ${identity.tableName ?? identity.tableId}:\n${sql}`, {
          fileId,
          tableId: identity.tableId,
          ...(identity.tableName ? { tableName: identity.tableName } : {}),
          sql,
          fingerprint: preview!.fingerprint,
          metadataBefore: preview!.metadataBefore,
          metadataAfter: preview!.metadataAfter,
        });
      } catch (error) {
        return toolError(
          `${LOCODE_DB_PREVIEW_PUBLISH_TABLE_SQL_TOOL_NAME} failed: ${errorToMessage(error)}`,
          {
            fileId,
            tableId: normalizeString(parsed.tableId),
            tableName: normalizeString(parsed.tableName),
          },
        );
      }
    },
  };
}

function createPublishTableTool(bridge: LocodeDatabaseMcpToolBridge): RuntimeTool {
  return {
    name: LOCODE_DB_PUBLISH_TABLE_TOOL_NAME,
    description:
      'Publish a saved Locode table-structure draft to the real physical table. The tool previews SQL first, asks for confirmation, publishes, and refreshes the current table context.',
    inputSchema: {
      type: 'object',
      properties: {
        fileId: {
          type: 'string',
          description:
            'Optional actual ER file id, hidden DB AI context file id, or hidden DB table context file id; not the database resourceId/serviceId. Defaults to the active DB file.',
        },
        tableId: {
          type: 'string',
          description: 'Draft table id. Preferred when known.',
        },
        tableName: {
          type: 'string',
          description:
            'Physical table name. Used to resolve the draft table id from the cached schema bundle when tableId is omitted.',
        },
      },
      additionalProperties: false,
    },
    async *execute(input, context) {
      const parsed = input as PublishTableInput;
      const fileId = resolveFileId(bridge, parsed.fileId);
      if (!fileId) {
        return toolError(
          `${LOCODE_DB_PUBLISH_TABLE_TOOL_NAME} failed: fileId is required when the active file is not a DB resource or hidden DB AI context file.`,
        );
      }

      try {
        const identity = await resolveDraftTableIdentity(bridge, fileId, parsed);
        const sqlResult = await bridge.executeCommand(PREVIEW_PUBLISH_TABLE_SQL_COMMAND, {
          fileId,
          tableId: identity.tableId,
          ...(identity.tableName ? { tableName: identity.tableName } : {}),
        });
        const sql = extractSqlText(sqlResult);
        const preview = asRecord(sqlResult);
        if (!normalizeString(preview?.fingerprint))
          throw new Error('The server did not return a complete publication preview.');
        const payload = {
          fileId,
          fingerprint: preview!.fingerprint,
          tableId: identity.tableId,
          ...(identity.tableName ? { tableName: identity.tableName } : {}),
        };
        const permission = yield* context.services.permissionChannel.request({
          requestId: createRequestId(),
          toolUseId: context.toolUseId,
          toolName: LOCODE_DB_PUBLISH_TABLE_TOOL_NAME,
          input: payload,
          message: `发布表 ${identity.tableName ?? identity.tableId} 到真实数据库？`,
          preview: {
            ...payload,
            command: PUBLISH_TABLE_COMMAND,
            sql,
            metadataBefore: preview!.metadataBefore,
            metadataAfter: preview!.metadataAfter,
          },
          agentId: context.agentId,
        });
        if (permission.behavior === 'deny') {
          return toolError(permission.message ?? 'User rejected draft table publish.', payload);
        }

        const publishResult = await bridge.executeCommand(PUBLISH_TABLE_COMMAND, payload);
        const refreshResult = await bridge.refreshWorkspace?.({
          fileId,
          tableId: identity.tableId,
          ...(identity.tableName
            ? { tableName: identity.tableName, tableNames: [identity.tableName] }
            : {}),
          operation: 'publish_table',
          result: publishResult,
        });
        return buildPublishResult({
          fileId,
          tableId: identity.tableId,
          tableName: identity.tableName,
          sql,
          result: publishResult,
          refreshResult,
        });
      } catch (error) {
        return toolError(`${LOCODE_DB_PUBLISH_TABLE_TOOL_NAME} failed: ${errorToMessage(error)}`, {
          fileId,
          tableId: normalizeString(parsed.tableId),
          tableName: normalizeString(parsed.tableName),
        });
      }
    },
  };
}

function createRevertTableTool(bridge: LocodeDatabaseMcpToolBridge): RuntimeTool {
  return {
    name: LOCODE_DB_REVERT_TABLE_TOOL_NAME,
    description:
      'Preview and restore the complete table draft from formal metadata/baseline. Never executes DDL. New draft-only tables cannot be reverted.',
    inputSchema: {
      type: 'object',
      properties: {
        fileId: { type: 'string' },
        draftTableId: { type: 'string' },
        metadataTableId: { type: 'string' },
        tableName: { type: 'string' },
      },
      required: ['tableName'],
      additionalProperties: false,
    },
    async *execute(input, context) {
      const parsed = asRecord(input) ?? {};
      const fileId = resolveFileId(bridge, parsed.fileId);
      if (!fileId) return toolError('fileId is required.');
      try {
        const target = {
          fileId,
          tableName: normalizeString(parsed.tableName),
          draftTableId: normalizeString(parsed.draftTableId),
          metadataTableId: normalizeString(parsed.metadataTableId),
        };
        const preview = asRecord(
          await bridge.executeCommand('locode.database.previewRevert', target),
        );
        if (!preview?.fingerprint)
          return toolError(
            'Revert is unavailable; reverse-engineer a complete baseline first.',
            preview,
          );
        const payload = { ...target, fingerprint: preview.fingerprint };
        const permission = yield* context.services.permissionChannel.request({
          requestId: createRequestId(),
          toolUseId: context.toolUseId,
          toolName: LOCODE_DB_REVERT_TABLE_TOOL_NAME,
          input: payload,
          preview,
          message: `撤销 ${target.tableName} 的草稿变更？不会执行 DDL。`,
          agentId: context.agentId,
        });
        if (permission.behavior === 'deny')
          return toolError(permission.message ?? 'Revert denied.');
        const result = await bridge.executeCommand('locode.database.revertTable', payload);
        const refresh = await bridge.refreshWorkspace?.({
          fileId,
          operation: 'revert_table',
          result,
        });
        return toolResult('Draft restore completed; inspect refresh warnings before continuing.', {
          result,
          refresh,
        });
      } catch (error) {
        return toolError(errorToMessage(error));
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

async function resolveDraftTableIdentity(
  bridge: LocodeDatabaseMcpToolBridge,
  fileId: string,
  input: PublishTableInput,
): Promise<DraftTableIdentity> {
  const tableId = normalizeString(input.tableId);
  const tableName = normalizeString(input.tableName);
  if (tableId) {
    return {
      tableId,
      ...(tableName ? { tableName } : {}),
    };
  }
  if (!tableName) {
    throw new Error('tableId or tableName is required.');
  }

  const schemaBundle = await bridge.executeCommand(READ_CACHED_SCHEMA_BUNDLE_COMMAND, { fileId });
  const draftTable = findDraftTable(schemaBundle, tableName);
  const resolvedTableId = normalizeString(draftTable?.id);
  if (!resolvedTableId) {
    throw new Error(
      `No draft table id found for ${tableName}. Re-open or refresh the DB resource, or pass tableId explicitly.`,
    );
  }
  return { tableId: resolvedTableId, tableName };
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

function buildDraftMutationResult(input: {
  action: string;
  fileId: string;
  tableName: string;
  result: unknown;
  refreshResult: unknown;
}): ToolExecutionResult {
  const draftInfo = extractDraftTableInfo(input.tableName, input.result, input.refreshResult);
  const refreshedFileId = normalizeString(asRecord(input.refreshResult)?.fileId);
  const content = [
    `${input.action} ${input.tableName}.`,
    draftInfo?.id ? `Draft table id: ${draftInfo.id}.` : undefined,
    draftInfo?.publishStatus ? `Publish status: ${draftInfo.publishStatus}.` : undefined,
    refreshedFileId ? `Refreshed ER canvas file: ${refreshedFileId}.` : undefined,
    'Re-read database-er-ai-context and the target database-er-ai-table-context before continuing.',
  ]
    .filter(Boolean)
    .join('\n');
  return toolResult(content, {
    fileId: input.fileId,
    tableName: input.tableName,
    ...(refreshedFileId ? { refreshedFileId } : {}),
    ...(draftInfo?.id ? { draftTableId: draftInfo.id } : {}),
    ...(draftInfo?.publishStatus ? { publishStatus: draftInfo.publishStatus } : {}),
  });
}

function buildMetadataRelationResult(input: {
  fileId: string;
  relationName: string;
  tableNames: string[];
  result: unknown;
  refreshResult: unknown;
}): ToolExecutionResult {
  const relationSource = asRecord(asRecord(input.result)?.relation) ?? asRecord(input.result);
  const relationId = normalizeString(relationSource?.relationId);
  const parentTableName = normalizeString(relationSource?.parentTableName);
  const childTableName = normalizeString(relationSource?.childTableName);
  const refreshedFileId = normalizeString(asRecord(input.refreshResult)?.fileId);
  const content = [
    `Saved metadata relation ${input.relationName}.`,
    relationId ? `Relation id: ${relationId}.` : undefined,
    refreshedFileId ? `Refreshed ER canvas file: ${refreshedFileId}.` : undefined,
    'Re-read database-er-ai-context and the related database-er-ai-table-context files before continuing.',
  ]
    .filter(Boolean)
    .join('\n');
  return toolResult(content, {
    fileId: input.fileId,
    relationName: input.relationName,
    tableNames: input.tableNames,
    ...(relationId ? { relationId } : {}),
    ...(parentTableName ? { parentTableName } : {}),
    ...(childTableName ? { childTableName } : {}),
    ...(refreshedFileId ? { refreshedFileId } : {}),
  });
}

function buildPublishResult(input: {
  fileId: string;
  tableId: string;
  tableName?: string;
  sql: string;
  result: unknown;
  refreshResult: unknown;
}): ToolExecutionResult {
  const tableNames = input.tableName ? [input.tableName] : [];
  const metadataTableIds = input.tableName
    ? extractMetadataTableIds(input.result, tableNames, input.refreshResult)
    : {};
  const refreshedFileId = normalizeString(asRecord(input.refreshResult)?.fileId);
  const content = [
    `Published table ${input.tableName ?? input.tableId}.`,
    refreshedFileId ? `Refreshed ER canvas file: ${refreshedFileId}.` : undefined,
    input.tableName && metadataTableIds[input.tableName]
      ? `Resolved metadataTableId=${metadataTableIds[input.tableName]}.`
      : undefined,
    'Re-read database-er-ai-context and the target database-er-ai-table-context before continuing.',
  ]
    .filter(Boolean)
    .join('\n');
  return toolResult(content, {
    fileId: input.fileId,
    tableId: input.tableId,
    ...(input.tableName ? { tableName: input.tableName } : {}),
    ...(refreshedFileId ? { refreshedFileId } : {}),
    metadataTableIds,
    sql: input.sql,
  });
}

function normalizeColumns(value: unknown): ColumnPayload[] | undefined {
  if (!Array.isArray(value)) return undefined;
  const columns: ColumnPayload[] = [];
  for (const item of value) {
    const record = asRecord(item);
    if (!record) return undefined;
    const column = normalizeDraftColumn(record);
    if (!column) return undefined;
    columns.push(column);
  }
  return columns;
}

function normalizeReferenceColumns(value: unknown): ReferenceColumnPayload[] {
  if (!Array.isArray(value)) return [];
  const referenceColumns: ReferenceColumnPayload[] = [];
  const parentColumns = new Set<string>();
  const childColumns = new Set<string>();
  for (const item of value) {
    const record = asRecord(item);
    if (!record) continue;
    const parentColumn = pickString(record, ['parentColumn', 'parent', 'sourceColumn']);
    const childColumn = pickString(record, ['childColumn', 'child', 'targetColumn']);
    if (!parentColumn || !childColumn) continue;
    const parentKey = parentColumn.toUpperCase();
    const childKey = childColumn.toUpperCase();
    if (parentColumns.has(parentKey) || childColumns.has(childKey)) continue;
    parentColumns.add(parentKey);
    childColumns.add(childKey);
    referenceColumns.push({ parentColumn, childColumn });
  }
  return referenceColumns;
}

function normalizeDraftColumn(column: Record<string, unknown>): ColumnPayload | undefined {
  const name = pickString(column, ['name', 'columnName', 'propertyName', 'fieldName']);
  const type = pickString(column, ['type', 'fieldType', 'columnType']);
  if (!name || !type) return undefined;

  const fieldType = pickString(column, ['fieldType', 'type', 'columnType']) ?? type;
  const label = pickString(column, ['label', 'fieldLabelName']);
  const comment = pickString(column, ['comment', 'columnComment']);
  const length = pickNumber(column, ['length', 'maxLength', 'columnLength', 'column_length']);
  const scale = pickNumber(column, ['scale']);
  const isPrimaryKey = pickBoolean(column, ['isPrimaryKey', 'primaryKey']);
  const isForeignKey = pickBoolean(column, ['isForeignKey', 'foreignKey']);
  const notNull = pickBoolean(column, ['notNull', 'mandatory', 'isNotNull']);
  const autoIncrement = pickBoolean(column, ['autoIncrement', 'isAutoIncrement']);
  const defaultValue = normalizeDefaultValue(column.defaultValue);
  const propertyName = pickString(column, ['propertyName']);
  const index = pickNumber(column, ['index']);

  return {
    name,
    type,
    fieldType,
    ...(label ? { label } : {}),
    ...(comment ? { comment } : {}),
    ...(length !== undefined ? { length } : {}),
    ...(scale !== undefined ? { scale } : {}),
    ...(isPrimaryKey !== undefined ? { isPrimaryKey } : {}),
    ...(isForeignKey !== undefined ? { isForeignKey } : {}),
    ...(notNull !== undefined ? { notNull } : {}),
    ...(autoIncrement !== undefined ? { autoIncrement } : {}),
    ...(defaultValue !== undefined ? { defaultValue } : {}),
    ...(propertyName ? { propertyName } : {}),
    ...(index !== undefined ? { index } : {}),
  };
}

function normalizePosition(value: unknown): { x: number; y: number } | undefined {
  const record = asRecord(value);
  const x = record?.x;
  const y = record?.y;
  if (typeof x !== 'number' || typeof y !== 'number') return undefined;
  if (!Number.isFinite(x) || !Number.isFinite(y)) return undefined;
  return { x, y };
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

function resolveFileId(
  bridge: LocodeDatabaseMcpToolBridge,
  inputFileId: unknown,
): string | undefined {
  const activeFile = bridge.getActiveFile?.();
  return normalizeString(inputFileId) ?? normalizeString(activeFile?.fileId);
}

function normalizeString(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined;
  const normalized = value.trim();
  return normalized ? normalized : undefined;
}

function normalizeDefaultValue(value: unknown): string | undefined {
  if (typeof value === 'string') return value;
  if (typeof value === 'number' && Number.isFinite(value)) return String(value);
  if (typeof value === 'boolean') return String(value);
  return undefined;
}

function pickString(record: Record<string, unknown>, keys: readonly string[]): string | undefined {
  for (const key of keys) {
    const value = normalizeString(record[key]);
    if (value) return value;
  }
  return undefined;
}

function pickNumber(record: Record<string, unknown>, keys: readonly string[]): number | undefined {
  for (const key of keys) {
    const value = record[key];
    if (typeof value === 'number' && Number.isFinite(value)) return value;
    if (typeof value === 'string') {
      const parsed = Number(value.trim());
      if (Number.isFinite(parsed)) return parsed;
    }
  }
  return undefined;
}

function pickBoolean(
  record: Record<string, unknown>,
  keys: readonly string[],
): boolean | undefined {
  for (const key of keys) {
    const value = record[key];
    if (typeof value === 'boolean') return value;
    if (typeof value === 'number') {
      if (value === 1) return true;
      if (value === 0) return false;
    }
    if (typeof value === 'string') {
      const normalized = value.trim().toLowerCase();
      if (['true', 't', 'yes', 'y', '1'].includes(normalized)) return true;
      if (['false', 'f', 'no', 'n', '0'].includes(normalized)) return false;
    }
  }
  return undefined;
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

function extractDraftTableInfo(
  tableName: string,
  result: unknown,
  refreshResult: unknown,
): { id?: string; publishStatus?: string } | undefined {
  for (const source of [result, refreshResult]) {
    const table = findDraftTable(source, tableName);
    const id = normalizeString(table?.id);
    const publishStatus = normalizeString(table?.publishStatus);
    if (id || publishStatus)
      return { ...(id ? { id } : {}), ...(publishStatus ? { publishStatus } : {}) };
  }
  return undefined;
}

function findDraftTable(source: unknown, tableName: string): Record<string, unknown> | undefined {
  const sourceRecord = asRecord(source);
  const schemaBundle = asRecord(sourceRecord?.schemaBundle) ?? sourceRecord;
  const draft = asRecord(schemaBundle?.draft);
  const draftTables = Array.isArray(draft?.tables) ? draft.tables : [];
  return draftTables
    .map((table) => asRecord(table))
    .find((table): table is Record<string, unknown> =>
      Boolean(table && sameTableName(table.tableName, tableName)),
    );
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

function extractSqlText(sqlResult: unknown): string {
  if (typeof sqlResult === 'string') return sqlResult.trim();
  if (Array.isArray(sqlResult)) {
    return sqlResult
      .map((item) => String(item).trim())
      .filter(Boolean)
      .join('\n\n');
  }
  const record = asRecord(sqlResult);
  if (Array.isArray(record?.sql)) return record.sql.join('\n\n');
  const data = record?.data;
  if (typeof data === 'string') return data.trim();
  if (Array.isArray(data)) {
    return data
      .map((item) => String(item).trim())
      .filter(Boolean)
      .join('\n\n');
  }
  return String(sqlResult ?? '').trim();
}

function asRecord(value: unknown): Record<string, unknown> | undefined {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : undefined;
}

function createRequestId(): string {
  return globalThis.crypto?.randomUUID?.() ?? `locode-db-${Date.now()}`;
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

async function* noToolEvents(shouldYield = false): AsyncGenerator<never, void> {
  if (shouldYield) {
    yield undefined as never;
  }
}
