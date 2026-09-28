export const MCP_ACTIVITY_SCHEMA_VERSION = 1 as const;
export const MCP_ACTIVITY_MAX_TARGETS = 50;
export const MCP_ACTIVITY_MAX_STRING_LENGTH = 1_024;

export type McpActivityPhase = 'started' | 'succeeded' | 'failed';

export interface McpActivitySource {
  clientId: string;
  clientName?: string;
  transport: 'stdio' | 'browser' | 'http';
}

export interface McpWorkspaceCheckpoint {
  changeId: string;
  revision: string;
  updatedAt: string;
  reason: 'file-tree-manifest-updated';
}

export type McpActivityFocusTarget =
  | { kind: 'schema-node'; id: string }
  | { kind: 'gateway-node'; id: string }
  | { kind: 'database-table'; tableName: string; tableId?: string; resourceId?: string }
  | { kind: 'database-relation'; sourceTable: string; targetTable: string; resourceId?: string };

export type McpFileSurface = 'page' | 'mobile' | 'api' | 'flow' | 'react-page';
export type McpFileActivityAction =
  | 'created'
  | 'updated'
  | 'published'
  | 'test-saved'
  | 'swagger-saved'
  | 'copied'
  | 'moved'
  | 'renamed';

export interface McpFileActivityTarget {
  targetId: string;
  kind: 'file';
  fileId: string;
  surface: McpFileSurface;
  action: McpFileActivityAction;
  label?: string;
  focus?: Extract<McpActivityFocusTarget, { kind: 'schema-node' | 'gateway-node' }>;
}

export type McpDatabaseActivityAction =
  | 'draft-created'
  | 'draft-reverted'
  | 'columns-updated'
  | 'published'
  | 'metadata-synced'
  | 'relation-updated'
  | 'rows-inserted'
  | 'rows-updated'
  | 'rows-deleted'
  | 'mock-seeded';

export interface McpDatabaseActivityTarget {
  targetId: string;
  kind: 'database';
  resourceId: string;
  action: McpDatabaseActivityAction;
  label?: string;
  tableId?: string;
  tableName?: string;
  affectedRows?: number;
  relation?: { sourceTable: string; targetTable: string };
  focus?: Extract<McpActivityFocusTarget, { kind: 'database-table' | 'database-relation' }>;
}

export type McpMenuActivityAction = 'created' | 'updated' | 'deleted' | 'moved';

export interface McpMenuActivityTarget {
  targetId: string;
  kind: 'menu';
  action: McpMenuActivityAction;
  menuId?: string;
  parentMenuId?: string;
  label?: string;
}

export type McpWorkspaceNodeActivityAction =
  | 'copied'
  | 'moved'
  | 'renamed'
  | 'mkdir'
  | 'rmdir'
  | 'deleted';

export interface McpWorkspaceNodeActivityTarget {
  targetId: string;
  kind: 'workspace-node';
  action: McpWorkspaceNodeActivityAction;
  nodeId?: string;
  fileId?: string;
  path?: string;
  parentPath?: string;
  label?: string;
}

export type McpActivityTarget =
  | McpFileActivityTarget
  | McpDatabaseActivityTarget
  | McpMenuActivityTarget
  | McpWorkspaceNodeActivityTarget;

export interface McpActivityFailure {
  message: string;
  code?: string;
}

export interface McpActivityEventV1 {
  schemaVersion: 1;
  eventId: string;
  operationId: string;
  phase: McpActivityPhase;
  applicationId: string;
  statusScope: string;
  occurredAt: string;
  toolName: string;
  source?: McpActivitySource;
  workspace?: McpWorkspaceCheckpoint;
  targets: McpActivityTarget[];
  primaryTargetId?: string;
  failure?: McpActivityFailure;
}

export interface McpActivityUpdateV1 extends McpActivityEventV1 {
  type: 'mcp-activity';
  sequence: number;
  detectedAt: number;
  expiresAt: number;
}

export interface ParseMcpActivityOptions {
  applicationId?: string;
  statusScope?: string;
}

export class McpActivityValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'McpActivityValidationError';
  }
}

const EVENT_KEYS = new Set([
  'schemaVersion',
  'eventId',
  'operationId',
  'phase',
  'applicationId',
  'statusScope',
  'occurredAt',
  'toolName',
  'source',
  'workspace',
  'targets',
  'primaryTargetId',
  'failure',
]);

export function parseMcpActivityEventV1(
  value: unknown,
  options: ParseMcpActivityOptions = {},
): McpActivityEventV1 {
  const input = objectAt(value, 'activity');
  assertKnownKeys(input, EVENT_KEYS, 'activity');
  if (input.schemaVersion !== MCP_ACTIVITY_SCHEMA_VERSION) {
    fail('activity.schemaVersion must be 1.');
  }
  const phase = enumAt(input.phase, ['started', 'succeeded', 'failed'] as const, 'activity.phase');
  const applicationId = stringAt(input.applicationId, 'activity.applicationId');
  const statusScope = stringAt(input.statusScope, 'activity.statusScope');
  if (options.applicationId && applicationId !== options.applicationId) {
    fail('activity.applicationId does not match the status envelope.');
  }
  if (options.statusScope && statusScope !== options.statusScope) {
    fail('activity.statusScope does not match the status envelope.');
  }
  const targetValues = input.targets;
  if (!Array.isArray(targetValues)) fail('activity.targets must be an array.');
  if (targetValues.length > MCP_ACTIVITY_MAX_TARGETS) {
    fail(`activity.targets cannot contain more than ${MCP_ACTIVITY_MAX_TARGETS} items.`);
  }
  const targets = targetValues.map((target, index) => parseTarget(target, index));
  const targetIds = new Set<string>();
  for (const target of targets) {
    if (targetIds.has(target.targetId)) fail(`Duplicate activity targetId: ${target.targetId}.`);
    targetIds.add(target.targetId);
  }
  const primaryTargetId = optionalStringAt(input.primaryTargetId, 'activity.primaryTargetId');
  if (primaryTargetId && !targetIds.has(primaryTargetId)) {
    fail('activity.primaryTargetId must identify one of activity.targets.');
  }
  const occurredAt = dateAt(input.occurredAt, 'activity.occurredAt');
  const source = input.source === undefined ? undefined : parseSource(input.source);
  const workspace = input.workspace === undefined ? undefined : parseWorkspace(input.workspace);
  const failure = input.failure === undefined ? undefined : parseFailure(input.failure);
  if (phase === 'failed' && !failure) fail('Failed activities must include activity.failure.');
  if (phase !== 'failed' && failure) fail('Only failed activities may include activity.failure.');
  return {
    schemaVersion: 1,
    eventId: stringAt(input.eventId, 'activity.eventId'),
    operationId: stringAt(input.operationId, 'activity.operationId'),
    phase,
    applicationId,
    statusScope,
    occurredAt,
    toolName: stringAt(input.toolName, 'activity.toolName'),
    ...(source ? { source } : {}),
    ...(workspace ? { workspace } : {}),
    targets,
    ...(primaryTargetId ? { primaryTargetId } : {}),
    ...(failure ? { failure } : {}),
  };
}

export function isMcpActivityEventV1(value: unknown): value is McpActivityEventV1 {
  try {
    parseMcpActivityEventV1(value);
    return true;
  } catch {
    return false;
  }
}

function parseTarget(value: unknown, index: number): McpActivityTarget {
  const path = `activity.targets[${index}]`;
  const target = objectAt(value, path);
  const kind = enumAt(
    target.kind,
    ['file', 'database', 'menu', 'workspace-node'] as const,
    `${path}.kind`,
  );
  if (kind === 'file') return parseFileTarget(target, path);
  if (kind === 'database') return parseDatabaseTarget(target, path);
  if (kind === 'menu') return parseMenuTarget(target, path);
  return parseWorkspaceNodeTarget(target, path);
}

function parseFileTarget(target: Record<string, unknown>, path: string): McpFileActivityTarget {
  assertKnownKeys(
    target,
    new Set(['targetId', 'kind', 'fileId', 'surface', 'action', 'label', 'focus']),
    path,
  );
  const focus =
    target.focus === undefined ? undefined : parseFileFocus(target.focus, `${path}.focus`);
  return {
    targetId: stringAt(target.targetId, `${path}.targetId`),
    kind: 'file',
    fileId: stringAt(target.fileId, `${path}.fileId`),
    surface: enumAt(
      target.surface,
      ['page', 'mobile', 'api', 'flow', 'react-page'] as const,
      `${path}.surface`,
    ),
    action: enumAt(
      target.action,
      [
        'created',
        'updated',
        'published',
        'test-saved',
        'swagger-saved',
        'copied',
        'moved',
        'renamed',
      ] as const,
      `${path}.action`,
    ),
    ...optionalLabel(target.label, `${path}.label`),
    ...(focus ? { focus } : {}),
  };
}

function parseDatabaseTarget(
  target: Record<string, unknown>,
  path: string,
): McpDatabaseActivityTarget {
  assertKnownKeys(
    target,
    new Set([
      'targetId',
      'kind',
      'resourceId',
      'action',
      'label',
      'tableId',
      'tableName',
      'affectedRows',
      'relation',
      'focus',
    ]),
    path,
  );
  const affectedRows = optionalNonNegativeNumberAt(target.affectedRows, `${path}.affectedRows`);
  const relation =
    target.relation === undefined ? undefined : parseRelation(target.relation, `${path}.relation`);
  const focus =
    target.focus === undefined ? undefined : parseDatabaseFocus(target.focus, `${path}.focus`);
  return {
    targetId: stringAt(target.targetId, `${path}.targetId`),
    kind: 'database',
    resourceId: stringAt(target.resourceId, `${path}.resourceId`),
    action: enumAt(
      target.action,
      [
        'draft-created',
        'draft-reverted',
        'columns-updated',
        'published',
        'metadata-synced',
        'relation-updated',
        'rows-inserted',
        'rows-updated',
        'rows-deleted',
        'mock-seeded',
      ] as const,
      `${path}.action`,
    ),
    ...optionalLabel(target.label, `${path}.label`),
    ...optionalNamedString('tableId', target.tableId, `${path}.tableId`),
    ...optionalNamedString('tableName', target.tableName, `${path}.tableName`),
    ...(affectedRows !== undefined ? { affectedRows } : {}),
    ...(relation ? { relation } : {}),
    ...(focus ? { focus } : {}),
  };
}

function parseMenuTarget(target: Record<string, unknown>, path: string): McpMenuActivityTarget {
  assertKnownKeys(
    target,
    new Set(['targetId', 'kind', 'action', 'menuId', 'parentMenuId', 'label']),
    path,
  );
  return {
    targetId: stringAt(target.targetId, `${path}.targetId`),
    kind: 'menu',
    action: enumAt(
      target.action,
      ['created', 'updated', 'deleted', 'moved'] as const,
      `${path}.action`,
    ),
    ...optionalNamedString('menuId', target.menuId, `${path}.menuId`),
    ...optionalNamedString('parentMenuId', target.parentMenuId, `${path}.parentMenuId`),
    ...optionalLabel(target.label, `${path}.label`),
  };
}

function parseWorkspaceNodeTarget(
  target: Record<string, unknown>,
  path: string,
): McpWorkspaceNodeActivityTarget {
  assertKnownKeys(
    target,
    new Set(['targetId', 'kind', 'action', 'nodeId', 'fileId', 'path', 'parentPath', 'label']),
    path,
  );
  const result: McpWorkspaceNodeActivityTarget = {
    targetId: stringAt(target.targetId, `${path}.targetId`),
    kind: 'workspace-node',
    action: enumAt(
      target.action,
      ['copied', 'moved', 'renamed', 'mkdir', 'rmdir', 'deleted'] as const,
      `${path}.action`,
    ),
    ...optionalNamedString('nodeId', target.nodeId, `${path}.nodeId`),
    ...optionalNamedString('fileId', target.fileId, `${path}.fileId`),
    ...optionalNamedString('path', target.path, `${path}.path`),
    ...optionalNamedString('parentPath', target.parentPath, `${path}.parentPath`),
    ...optionalLabel(target.label, `${path}.label`),
  };
  if (!result.nodeId && !result.fileId && !result.path && !result.parentPath) {
    fail(`${path} must include nodeId, fileId, path, or parentPath.`);
  }
  return result;
}

function parseFileFocus(
  value: unknown,
  path: string,
): Extract<McpActivityFocusTarget, { kind: 'schema-node' | 'gateway-node' }> {
  const focus = objectAt(value, path);
  assertKnownKeys(focus, new Set(['kind', 'id']), path);
  return {
    kind: enumAt(focus.kind, ['schema-node', 'gateway-node'] as const, `${path}.kind`),
    id: stringAt(focus.id, `${path}.id`),
  };
}

function parseDatabaseFocus(
  value: unknown,
  path: string,
): Extract<McpActivityFocusTarget, { kind: 'database-table' | 'database-relation' }> {
  const focus = objectAt(value, path);
  const kind = enumAt(focus.kind, ['database-table', 'database-relation'] as const, `${path}.kind`);
  if (kind === 'database-table') {
    assertKnownKeys(focus, new Set(['kind', 'tableName', 'tableId', 'resourceId']), path);
    return {
      kind,
      tableName: stringAt(focus.tableName, `${path}.tableName`),
      ...optionalNamedString('tableId', focus.tableId, `${path}.tableId`),
      ...optionalNamedString('resourceId', focus.resourceId, `${path}.resourceId`),
    };
  }
  assertKnownKeys(focus, new Set(['kind', 'sourceTable', 'targetTable', 'resourceId']), path);
  return {
    kind,
    ...optionalNamedString('resourceId', focus.resourceId, `${path}.resourceId`),
    sourceTable: stringAt(focus.sourceTable, `${path}.sourceTable`),
    targetTable: stringAt(focus.targetTable, `${path}.targetTable`),
  };
}

function parseSource(value: unknown): McpActivitySource {
  const source = objectAt(value, 'activity.source');
  assertKnownKeys(source, new Set(['clientId', 'clientName', 'transport']), 'activity.source');
  return {
    clientId: stringAt(source.clientId, 'activity.source.clientId'),
    ...optionalNamedString('clientName', source.clientName, 'activity.source.clientName'),
    transport: enumAt(
      source.transport,
      ['stdio', 'browser', 'http'] as const,
      'activity.source.transport',
    ),
  };
}

function parseWorkspace(value: unknown): McpWorkspaceCheckpoint {
  const workspace = objectAt(value, 'activity.workspace');
  assertKnownKeys(
    workspace,
    new Set(['changeId', 'revision', 'updatedAt', 'reason']),
    'activity.workspace',
  );
  if (workspace.reason !== 'file-tree-manifest-updated') {
    fail('activity.workspace.reason must be file-tree-manifest-updated.');
  }
  return {
    changeId: stringAt(workspace.changeId, 'activity.workspace.changeId'),
    revision: stringAt(workspace.revision, 'activity.workspace.revision'),
    updatedAt: dateAt(workspace.updatedAt, 'activity.workspace.updatedAt'),
    reason: 'file-tree-manifest-updated',
  };
}

function parseFailure(value: unknown): McpActivityFailure {
  const failure = objectAt(value, 'activity.failure');
  assertKnownKeys(failure, new Set(['message', 'code']), 'activity.failure');
  return {
    message: stringAt(failure.message, 'activity.failure.message'),
    ...optionalNamedString('code', failure.code, 'activity.failure.code'),
  };
}

function parseRelation(value: unknown, path: string): { sourceTable: string; targetTable: string } {
  const relation = objectAt(value, path);
  assertKnownKeys(relation, new Set(['sourceTable', 'targetTable']), path);
  return {
    sourceTable: stringAt(relation.sourceTable, `${path}.sourceTable`),
    targetTable: stringAt(relation.targetTable, `${path}.targetTable`),
  };
}

function objectAt(value: unknown, path: string): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value))
    fail(`${path} must be an object.`);
  return value as Record<string, unknown>;
}

function assertKnownKeys(value: Record<string, unknown>, allowed: Set<string>, path: string): void {
  for (const key of Object.keys(value)) {
    if (!allowed.has(key)) fail(`${path}.${key} is not allowed.`);
  }
}

function stringAt(value: unknown, path: string): string {
  if (typeof value !== 'string' || !value.trim()) fail(`${path} must be a non-empty string.`);
  const normalized = value.trim();
  if (normalized.length > MCP_ACTIVITY_MAX_STRING_LENGTH) fail(`${path} is too long.`);
  return normalized;
}

function optionalStringAt(value: unknown, path: string): string | undefined {
  return value === undefined ? undefined : stringAt(value, path);
}

function dateAt(value: unknown, path: string): string {
  const text = stringAt(value, path);
  if (!Number.isFinite(Date.parse(text))) fail(`${path} must be an ISO date string.`);
  return text;
}

function enumAt<T extends string>(value: unknown, values: readonly T[], path: string): T {
  if (typeof value !== 'string' || !values.includes(value as T)) {
    fail(`${path} must be one of: ${values.join(', ')}.`);
  }
  return value as T;
}

function optionalNamedString<K extends string>(
  key: K,
  value: unknown,
  path: string,
): { [P in K]?: string } {
  const normalized = optionalStringAt(value, path);
  return normalized ? ({ [key]: normalized } as { [P in K]?: string }) : {};
}

function optionalLabel(value: unknown, path: string): { label?: string } {
  return optionalNamedString('label', value, path);
}

function optionalNonNegativeNumberAt(value: unknown, path: string): number | undefined {
  if (value === undefined) return undefined;
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) {
    fail(`${path} must be a non-negative finite number.`);
  }
  return value;
}

function fail(message: string): never {
  throw new McpActivityValidationError(message);
}
