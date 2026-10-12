import {
  MCP_ACTIVITY_MAX_STRING_LENGTH,
  MCP_ACTIVITY_MAX_TARGETS,
  type McpActivityEventV1,
  type McpActivityTarget,
  type McpDatabaseActivityAction,
  type McpFileActivityAction,
  type McpFileSurface,
} from '@shenbi/locode-mcp-activity';

import type { LocodeArtifactService } from './artifactService.js';
import {
  LOCODE_ARTIFACT_COMMIT_TOOL_NAME,
  LOCODE_ARTIFACT_RESOLVE_UNCERTAIN_TOOL_NAME,
  LOCODE_ARTIFACT_PUBLISH_TOOL_NAME,
  LOCODE_DB_CREATE_DRAFT_TABLE_TOOL_NAME,
  LOCODE_DB_DELETE_TABLE_ROWS_TOOL_NAME,
  LOCODE_DB_INSERT_TABLE_ROWS_TOOL_NAME,
  LOCODE_DB_PUBLISH_TABLE_TOOL_NAME,
  LOCODE_DB_REVERT_TABLE_TOOL_NAME,
  LOCODE_DB_SAVE_DRAFT_TABLE_COLUMNS_TOOL_NAME,
  LOCODE_DB_SAVE_METADATA_RELATION_TOOL_NAME,
  LOCODE_DB_SEED_MOCK_DATA_TOOL_NAME,
  LOCODE_DB_SYNC_METADATA_TOOL_NAME,
  LOCODE_DB_UPDATE_TABLE_ROWS_TOOL_NAME,
  LOCODE_DB_UPDATE_METADATA_COLUMNS_TOOL_NAME,
  LOCODE_DICTIONARY_CREATE_TOOL_NAME,
  LOCODE_DICTIONARY_UPDATE_TOOL_NAME,
  LOCODE_FILE_OPERATION_COMMIT_TOOL_NAME,
  LOCODE_MENU_COMMIT_TOOL_NAME,
  LOCODE_PERMISSION_COMMIT_TOOL_NAME,
  LOCODE_API_SAVE_CONTRACT_METADATA_TOOL_NAME,
  LOCODE_TEST_SAVE_API_TEST_CASES_TOOL_NAME,
  LOCODE_TEST_SAVE_PAGE_TEST_CASES_TOOL_NAME,
  resolveLegacyLocodeToolName,
  resolveLocodeToolWireName,
} from './toolDefinitions.js';
import { createId, isRecord, normalizeString } from './utils.js';
import { sanitizeLocodeMcpMessage } from './outputSanitizer.js';
import { LocodeWorkspaceCommitError } from './workspaceCommitFailure.js';
import { readLocodePartialWriteDetails, type LocodePartialWriteDetails } from './partialWrite.js';
import { sha256Hex } from './sha256.js';

export interface LocodeToolExecutionResult {
  result: unknown;
  activity?: McpActivityEventV1;
}

export interface McpWriteActivityContext {
  operationId: string;
  toolName: string;
}

const WRITE_TOOLS = new Set([
  LOCODE_ARTIFACT_COMMIT_TOOL_NAME,
  LOCODE_ARTIFACT_RESOLVE_UNCERTAIN_TOOL_NAME,
  LOCODE_ARTIFACT_PUBLISH_TOOL_NAME,
  LOCODE_DB_CREATE_DRAFT_TABLE_TOOL_NAME,
  LOCODE_DB_SAVE_DRAFT_TABLE_COLUMNS_TOOL_NAME,
  LOCODE_DB_PUBLISH_TABLE_TOOL_NAME,
  LOCODE_DB_REVERT_TABLE_TOOL_NAME,
  LOCODE_DB_SYNC_METADATA_TOOL_NAME,
  LOCODE_DB_SAVE_METADATA_RELATION_TOOL_NAME,
  LOCODE_DB_INSERT_TABLE_ROWS_TOOL_NAME,
  LOCODE_DB_UPDATE_TABLE_ROWS_TOOL_NAME,
  LOCODE_DB_UPDATE_METADATA_COLUMNS_TOOL_NAME,
  LOCODE_DICTIONARY_CREATE_TOOL_NAME,
  LOCODE_DICTIONARY_UPDATE_TOOL_NAME,
  LOCODE_DB_DELETE_TABLE_ROWS_TOOL_NAME,
  LOCODE_DB_SEED_MOCK_DATA_TOOL_NAME,
  LOCODE_MENU_COMMIT_TOOL_NAME,
  LOCODE_PERMISSION_COMMIT_TOOL_NAME,
  LOCODE_FILE_OPERATION_COMMIT_TOOL_NAME,
  LOCODE_TEST_SAVE_API_TEST_CASES_TOOL_NAME,
  LOCODE_TEST_SAVE_PAGE_TEST_CASES_TOOL_NAME,
  LOCODE_API_SAVE_CONTRACT_METADATA_TOOL_NAME,
]);

export function createMcpWriteActivityContext(
  service: LocodeArtifactService,
  requestedName: string,
  input: unknown,
): McpWriteActivityContext | undefined {
  const name = resolveLegacyLocodeToolName(requestedName);
  if (!isMcpPersistentWriteToolCall(name, input)) return undefined;
  const parsed = isRecord(input) ? input : {};
  const stageId = normalizeString(parsed.stageId);
  const catalogCode =
    (name === LOCODE_DICTIONARY_CREATE_TOOL_NAME || name === LOCODE_DICTIONARY_UPDATE_TOOL_NAME) &&
    normalizeString(parsed.catalogCode);
  const operationId = stageId
    ? `${service.applicationId}:${name}:${stageId}`
    : catalogCode
      ? `${service.applicationId}:${name}:dictionary:${encodeURIComponent(catalogCode)}:${createId('operation')}`
      : `${service.applicationId}:${name}:${createId('operation')}`;
  return { operationId, toolName: resolveLocodeToolWireName(requestedName) };
}

export function isMcpPersistentWriteToolCall(requestedName: string, input: unknown): boolean {
  const name = resolveLegacyLocodeToolName(requestedName);
  return WRITE_TOOLS.has(name) && isConfirmedWrite(name, input);
}

export async function reportMcpActivityStarted(
  service: LocodeArtifactService,
  context: McpWriteActivityContext,
): Promise<McpActivityEventV1> {
  return await service.recordMcpActivity({
    eventId: `${context.operationId}:started`,
    operationId: context.operationId,
    phase: 'started',
    occurredAt: new Date().toISOString(),
    toolName: context.toolName,
    targets: [],
  });
}

export async function reportMcpActivitySucceeded(
  service: LocodeArtifactService,
  context: McpWriteActivityContext,
  requestedName: string,
  input: unknown,
  result: unknown,
): Promise<McpActivityEventV1> {
  const targets = normalizeActivityTargets(buildActivityTargets(requestedName, input, result));
  const workspace = buildWorkspaceCheckpoint(requestedName, result);
  return await service.recordMcpActivity({
    eventId: `${context.operationId}:succeeded`,
    operationId: context.operationId,
    phase: 'succeeded',
    occurredAt: new Date().toISOString(),
    toolName: context.toolName,
    ...(workspace ? { workspace } : {}),
    targets,
    ...(targets.length ? { primaryTargetId: targets[targets.length - 1]!.targetId } : {}),
  });
}

export async function reportMcpPartialActivitySucceeded(
  service: LocodeArtifactService,
  context: McpWriteActivityContext,
  requestedName: string,
  input: unknown,
  partial: LocodePartialWriteDetails,
): Promise<McpActivityEventV1 | undefined> {
  const targets = normalizeActivityTargets(
    buildActivityTargets(requestedName, input, partial.result),
  );
  if (targets.length === 0) return undefined;
  const signature = sha256Hex(
    targets
      .map((target) => target.targetId)
      .sort()
      .join('\0'),
  ).slice(0, 12);
  return await service.recordMcpActivity({
    eventId: `${context.operationId}:partial-succeeded:${signature}`,
    operationId: context.operationId,
    phase: 'succeeded',
    occurredAt: new Date().toISOString(),
    toolName: context.toolName,
    targets,
    primaryTargetId: targets[targets.length - 1]!.targetId,
  });
}

export async function reportMcpActivityFailed(
  service: LocodeArtifactService,
  context: McpWriteActivityContext,
  error: unknown,
  requestedName?: string,
  input?: unknown,
  partial?: LocodePartialWriteDetails,
): Promise<McpActivityEventV1> {
  const targets =
    partial && requestedName
      ? normalizeActivityTargets(buildActivityTargets(requestedName, input, partial.result))
      : [];
  const baseMessage = sanitizeLocodeMcpMessage(error);
  const partialMessage = partial
    ? `；已确认成功 ${partial.completedCount} 项${partial.failureTarget ? `，失败目标：${partial.failureTarget}` : ''}`
    : '';
  const message = truncateActivityText(`${baseMessage}${partialMessage}`);
  const signature = sha256Hex(
    `${message}\0${targets
      .map((target) => target.targetId)
      .sort()
      .join('\0')}`,
  ).slice(0, 12);
  return await service.recordMcpActivity({
    eventId: `${context.operationId}:failed:${signature}`,
    operationId: context.operationId,
    phase: 'failed',
    occurredAt: new Date().toISOString(),
    toolName: context.toolName,
    targets,
    ...(targets.length ? { primaryTargetId: targets[targets.length - 1]!.targetId } : {}),
    failure: {
      message,
      ...(partial
        ? { code: 'PARTIAL_WRITE' }
        : error instanceof LocodeWorkspaceCommitError
          ? { code: error.diagnostic.code }
          : {}),
    },
  });
}

export async function resolveMcpPartialWriteDetails(
  service: LocodeArtifactService,
  requestedName: string,
  input: unknown,
  error: unknown,
): Promise<LocodePartialWriteDetails | undefined> {
  const fromError = readLocodePartialWriteDetails(error);
  if (fromError) return fromError;
  if (resolveLegacyLocodeToolName(requestedName) !== LOCODE_ARTIFACT_COMMIT_TOOL_NAME) {
    return undefined;
  }
  const parsed = isRecord(input) ? input : {};
  const stageId = normalizeString(parsed.stageId);
  return stageId ? await service.readMcpArtifactStagePartialResult(stageId) : undefined;
}

function isConfirmedWrite(name: string, input: unknown): boolean {
  const parsed = isRecord(input) ? input : {};
  if (name === LOCODE_ARTIFACT_RESOLVE_UNCERTAIN_TOOL_NAME) return parsed.confirmResolve === true;
  if (
    name === LOCODE_DB_CREATE_DRAFT_TABLE_TOOL_NAME ||
    name === LOCODE_DB_SAVE_DRAFT_TABLE_COLUMNS_TOOL_NAME ||
    name === LOCODE_DB_REVERT_TABLE_TOOL_NAME ||
    name === LOCODE_DB_SYNC_METADATA_TOOL_NAME ||
    name === LOCODE_DB_SAVE_METADATA_RELATION_TOOL_NAME ||
    name === LOCODE_DB_INSERT_TABLE_ROWS_TOOL_NAME ||
    name === LOCODE_DB_UPDATE_TABLE_ROWS_TOOL_NAME ||
    name === LOCODE_DB_UPDATE_METADATA_COLUMNS_TOOL_NAME ||
    name === LOCODE_DICTIONARY_CREATE_TOOL_NAME ||
    name === LOCODE_DICTIONARY_UPDATE_TOOL_NAME ||
    name === LOCODE_DB_DELETE_TABLE_ROWS_TOOL_NAME ||
    name === LOCODE_DB_SEED_MOCK_DATA_TOOL_NAME
  ) {
    return parsed.confirmWrite === true;
  }
  if (name === LOCODE_DB_PUBLISH_TABLE_TOOL_NAME || name === LOCODE_ARTIFACT_PUBLISH_TOOL_NAME)
    return parsed.confirmPublish === true;
  return true;
}

function buildActivityTargets(name: string, input: unknown, result: unknown): McpActivityTarget[] {
  name = resolveLegacyLocodeToolName(name);
  const parsedInput = isRecord(input) ? input : {};
  const parsedResult = isRecord(result) ? result : {};
  if (name === LOCODE_ARTIFACT_PUBLISH_TOOL_NAME) {
    const status = isRecord(parsedResult.status) ? parsedResult.status : {};
    if (
      parsedResult.ok !== true ||
      parsedResult.writeAttempted !== true ||
      parsedResult.readback !== 'observed' ||
      status.status !== 'published' ||
      status.hasPublishedVersion !== true ||
      typeof parsedInput.expectedDraftDigest !== 'string' ||
      status.draftDigest !== parsedInput.expectedDraftDigest ||
      status.publishedDigest !== parsedInput.expectedDraftDigest ||
      parsedResult.fileId !== parsedInput.fileId ||
      parsedResult.fileType !== parsedInput.fileType
    )
      return [];
    const surface = toFileSurface(parsedResult.fileType);
    return surface ? fileTarget(parsedResult.fileId, surface, 'published') : [];
  }
  if (name === LOCODE_ARTIFACT_COMMIT_TOOL_NAME) {
    const committed = Array.isArray(parsedResult.committed) ? parsedResult.committed : [];
    return committed.flatMap((value): McpActivityTarget[] => {
      if (!isRecord(value)) return [];
      const fileId = normalizeString(value.fileId);
      const surface = toFileSurface(value.fileType);
      const operation = value.operation === 'create' ? 'created' : 'updated';
      if (!fileId || !surface) return [];
      return [
        {
          targetId: `file:${fileId}`,
          kind: 'file',
          fileId,
          surface,
          action: value.published === true ? 'published' : operation,
          ...(normalizeString(value.name) ? { label: normalizeString(value.name) } : {}),
        },
      ];
    });
  }
  if (name === LOCODE_TEST_SAVE_API_TEST_CASES_TOOL_NAME) {
    return fileTarget(parsedInput.fileId, 'api', 'test-saved');
  }
  if (name === LOCODE_TEST_SAVE_PAGE_TEST_CASES_TOOL_NAME) {
    const stats = isRecord(parsedResult.stats) ? parsedResult.stats : undefined;
    const surface: McpFileSurface = stats?.targetFileType === 'mobile' ? 'mobile' : 'page';
    return fileTarget(parsedInput.fileId, surface, 'test-saved');
  }
  if (name === LOCODE_API_SAVE_CONTRACT_METADATA_TOOL_NAME) {
    return fileTarget(parsedResult.workspaceNodeId ?? parsedInput.fileId, 'api', 'updated');
  }
  if (name === LOCODE_MENU_COMMIT_TOOL_NAME) {
    const committed = Array.isArray(parsedResult.committed) ? parsedResult.committed : [];
    return committed.flatMap((value, index): McpActivityTarget[] => {
      if (!isRecord(value)) return [];
      const action = value.action === 'sort' ? 'moved' : value.action;
      if (!['create', 'update', 'delete', 'move'].includes(String(action))) return [];
      const menuId = normalizeString(value.moduleId);
      return [
        {
          targetId: `menu:${menuId ?? index}`,
          kind: 'menu',
          action:
            action === 'create'
              ? 'created'
              : action === 'update'
                ? 'updated'
                : action === 'delete'
                  ? 'deleted'
                  : 'moved',
          ...(menuId ? { menuId } : {}),
          ...(normalizeString(value.parentId)
            ? { parentMenuId: normalizeString(value.parentId) }
            : {}),
          ...(normalizeString(value.moduleName)
            ? { label: normalizeString(value.moduleName) }
            : {}),
        },
      ];
    });
  }
  if (name === LOCODE_FILE_OPERATION_COMMIT_TOOL_NAME) {
    const committed = Array.isArray(parsedResult.committed) ? parsedResult.committed : [];
    return committed.flatMap((value, index): McpActivityTarget[] => {
      if (!isRecord(value)) return [];
      const nodeId = normalizeString(value.nodeId);
      const action = String(value.action);
      if (!['rename', 'move', 'copy', 'mkdir', 'rmdir'].includes(action)) return [];
      const targetAction =
        action === 'rename'
          ? 'renamed'
          : action === 'move'
            ? 'moved'
            : action === 'copy'
              ? 'copied'
              : action === 'mkdir'
                ? 'mkdir'
                : 'rmdir';
      const createdNodeIds = Array.isArray(value.createdNodeIds)
        ? value.createdNodeIds.flatMap((item) =>
            normalizeString(item) ? [normalizeString(item)!] : [],
          )
        : [];
      const targetNodeIds =
        action === 'rmdir'
          ? []
          : (action === 'copy' || action === 'mkdir') && createdNodeIds.length
            ? createdNodeIds
            : nodeId
              ? [nodeId]
              : [];
      if (targetNodeIds.length === 0 && !normalizeString(value.targetParentPath)) return [];
      return (targetNodeIds.length ? targetNodeIds : [undefined]).map(
        (targetNodeId, targetIndex) => ({
          targetId: `workspace-node:${targetNodeId ?? `${index}:${targetIndex}`}`,
          kind: 'workspace-node' as const,
          action: targetAction,
          ...(targetNodeId ? { nodeId: targetNodeId } : {}),
          ...(normalizeString(value.targetParentPath)
            ? { parentPath: normalizeString(value.targetParentPath) }
            : {}),
          ...(normalizeString(value.nodeName) ? { label: normalizeString(value.nodeName) } : {}),
        }),
      );
    });
  }
  return buildDatabaseTargets(name, parsedInput, parsedResult);
}

function normalizeActivityTargets(targets: McpActivityTarget[]): McpActivityTarget[] {
  const uniqueTargets = new Map<string, McpActivityTarget>();
  for (const target of targets) {
    // The most recent occurrence is the best representation of a repeatedly changed target.
    uniqueTargets.delete(target.targetId);
    uniqueTargets.set(target.targetId, target);
  }
  return [...uniqueTargets.values()].slice(-MCP_ACTIVITY_MAX_TARGETS);
}

function truncateActivityText(value: string): string {
  if (value.length <= MCP_ACTIVITY_MAX_STRING_LENGTH) return value;
  return `${value.slice(0, MCP_ACTIVITY_MAX_STRING_LENGTH - 1)}…`;
}

function buildDatabaseTargets(
  name: string,
  input: Record<string, unknown>,
  result: Record<string, unknown>,
): McpActivityTarget[] {
  const firstWritten =
    Array.isArray(result.written) && isRecord(result.written[0]) ? result.written[0] : undefined;
  const resourceId =
    normalizeString(result.resourceId) ??
    normalizeString(input.resourceId) ??
    normalizeString(firstWritten?.resourceId);
  if (!resourceId) return [];
  if (
    name === LOCODE_DB_CREATE_DRAFT_TABLE_TOOL_NAME ||
    name === LOCODE_DB_SAVE_DRAFT_TABLE_COLUMNS_TOOL_NAME ||
    name === LOCODE_DB_PUBLISH_TABLE_TOOL_NAME
  ) {
    const tableName = normalizeString(result.tableName) ?? normalizeString(input.tableName);
    const tableId = normalizeString(result.tableId) ?? normalizeString(input.tableId);
    const action: McpDatabaseActivityAction =
      name === LOCODE_DB_CREATE_DRAFT_TABLE_TOOL_NAME
        ? 'draft-created'
        : name === LOCODE_DB_SAVE_DRAFT_TABLE_COLUMNS_TOOL_NAME
          ? 'columns-updated'
          : 'published';
    return [databaseTableTarget(resourceId, action, tableName, tableId)];
  }
  if (name === LOCODE_DB_REVERT_TABLE_TOOL_NAME) {
    return (Array.isArray(result.result) ? result.result : []).flatMap((row) =>
      isRecord(row) && row.status === 'reverted'
        ? [
            databaseTableTarget(
              resourceId,
              'draft-reverted',
              normalizeString(row.tableName),
              normalizeString(row.draftTableId),
            ),
          ]
        : [],
    );
  }
  if (name === LOCODE_DB_UPDATE_METADATA_COLUMNS_TOOL_NAME) {
    const tableName = normalizeString(result.tableName) ?? normalizeString(input.tableName);
    const tableId = normalizeString(result.tableId) ?? normalizeString(input.tableId);
    return [databaseTableTarget(resourceId, 'columns-updated', tableName, tableId)];
  }
  if (name === LOCODE_DB_SYNC_METADATA_TOOL_NAME) {
    const tableNames = Array.isArray(input.tableNames)
      ? input.tableNames.flatMap((value) =>
          normalizeString(value) ? [normalizeString(value)!] : [],
        )
      : [];
    return tableNames.length
      ? tableNames.map((tableName) => databaseTableTarget(resourceId, 'metadata-synced', tableName))
      : [databaseTableTarget(resourceId, 'metadata-synced')];
  }
  if (name === LOCODE_DB_SAVE_METADATA_RELATION_TOOL_NAME) {
    const sourceTable =
      normalizeString(input.parentTableName) ?? normalizeString(input.parentTableId);
    const targetTable =
      normalizeString(input.childTableName) ?? normalizeString(input.childTableId);
    return [
      {
        targetId: `database:${resourceId}:relation:${sourceTable ?? 'source'}:${targetTable ?? 'target'}`,
        kind: 'database',
        resourceId,
        action: 'relation-updated',
        ...(sourceTable && targetTable
          ? {
              relation: { sourceTable, targetTable },
              focus: { kind: 'database-relation', resourceId, sourceTable, targetTable },
            }
          : {}),
      },
    ];
  }
  const actionByName = new Map<string, McpDatabaseActivityAction>([
    [LOCODE_DB_INSERT_TABLE_ROWS_TOOL_NAME, 'rows-inserted'],
    [LOCODE_DB_UPDATE_TABLE_ROWS_TOOL_NAME, 'rows-updated'],
    [LOCODE_DB_DELETE_TABLE_ROWS_TOOL_NAME, 'rows-deleted'],
    [LOCODE_DB_SEED_MOCK_DATA_TOOL_NAME, 'mock-seeded'],
  ]);
  const action = actionByName.get(name);
  if (!action) return [];
  const written = Array.isArray(result.written) ? result.written : [];
  return written.flatMap((value): McpActivityTarget[] => {
    if (!isRecord(value)) return [];
    return [
      databaseTableTarget(
        resourceId,
        action,
        normalizeString(value.tableName),
        normalizeString(value.tableId),
        typeof value.rowCount === 'number' ? value.rowCount : undefined,
      ),
    ];
  });
}

function databaseTableTarget(
  resourceId: string,
  action: McpDatabaseActivityAction,
  tableName?: string,
  tableId?: string,
  affectedRows?: number,
): McpActivityTarget {
  return {
    targetId: `database:${resourceId}:table:${tableName ?? tableId ?? 'all'}`,
    kind: 'database',
    resourceId,
    action,
    ...(tableId ? { tableId } : {}),
    ...(tableName ? { tableName } : {}),
    ...(affectedRows !== undefined ? { affectedRows } : {}),
    ...(tableName
      ? {
          focus: { kind: 'database-table', resourceId, tableName, ...(tableId ? { tableId } : {}) },
        }
      : {}),
  };
}

function fileTarget(
  value: unknown,
  surface: McpFileSurface,
  action: McpFileActivityAction,
): McpActivityTarget[] {
  const fileId = normalizeString(value);
  return fileId ? [{ targetId: `file:${fileId}`, kind: 'file', fileId, surface, action }] : [];
}

function toFileSurface(value: unknown): McpFileSurface | undefined {
  return ['page', 'mobile', 'api', 'flow', 'react-page'].includes(String(value))
    ? (value as McpFileSurface)
    : undefined;
}

function buildWorkspaceCheckpoint(name: string, result: unknown) {
  const resolvedName = resolveLegacyLocodeToolName(name);
  if (
    (resolvedName !== LOCODE_FILE_OPERATION_COMMIT_TOOL_NAME &&
      resolvedName !== LOCODE_ARTIFACT_COMMIT_TOOL_NAME &&
      resolvedName !== LOCODE_TEST_SAVE_API_TEST_CASES_TOOL_NAME &&
      resolvedName !== LOCODE_TEST_SAVE_PAGE_TEST_CASES_TOOL_NAME &&
      resolvedName !== LOCODE_API_SAVE_CONTRACT_METADATA_TOOL_NAME) ||
    !isRecord(result)
  )
    return undefined;
  const revision = normalizeString(result.revision);
  if (!revision) return undefined;
  return {
    changeId: `workspace:${revision}`,
    revision,
    updatedAt: new Date().toISOString(),
    reason: 'file-tree-manifest-updated' as const,
  };
}
