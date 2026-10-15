import { LocodeBackendError } from './client.js';
import { sanitizeLocodeMcpMessage } from './outputSanitizer.js';
import { isRecord } from './utils.js';

export interface WorkspaceCommitDiagnostic {
  code: string;
  message: string;
  stageId: string;
  applicationId: string;
  outcome: 'rejected' | 'unknown';
  recovery:
    | 'read-diff-restage'
    | 'select-module-restage'
    | 'repair-artifact-restage'
    | 'read-before-retry';
  guidance: string;
  operationId?: string;
  transactionId?: string;
  baseRevision?: string;
  currentRevision?: string;
  nodeId?: string;
  remoteId?: string;
  fileType?: string;
  moduleId?: string;
  field?: string;
  causeCode?: string;
  businessCode?: number;
  conflicts?: Array<Record<string, string>>;
}

export class LocodeWorkspaceCommitError extends Error {
  constructor(readonly diagnostic: WorkspaceCommitDiagnostic) {
    super(`${diagnostic.code}: ${diagnostic.message} ${diagnostic.guidance}`);
    this.name = 'LocodeWorkspaceCommitError';
  }
}

function text(value: unknown): string | undefined {
  return typeof value === 'string' && value.trim() ? value.trim() : undefined;
}

function backendDetails(payload: unknown): Record<string, unknown> | undefined {
  if (!isRecord(payload)) return undefined;
  const data = isRecord(payload.data) ? payload.data : undefined;
  const nested = isRecord(data?.object)
    ? data.object
    : isRecord(payload.object)
      ? payload.object
      : undefined;
  return nested ?? data ?? payload;
}

/** Expose only recovery metadata, never draft bodies, SQL, tokens or arbitrary backend payloads. */
export function workspaceCommitFailure(
  error: unknown,
  stageId: string,
  applicationId: string,
  request: Record<string, unknown>,
): LocodeWorkspaceCommitError {
  if (error instanceof LocodeWorkspaceCommitError) return error;
  const backend = error instanceof LocodeBackendError ? error : undefined;
  const detail = backendDetails(backend?.payload);
  const cause = isRecord(detail?.cause) ? detail.cause : undefined;
  const backendCode = text(detail?.code);
  const causeCode = text(cause?.code);
  // A gateway/server failure is not proof that the atomic commit was rolled back.
  const rejected =
    detail?.status === 'rejected' ||
    detail?.status === 'conflict' ||
    (backend?.httpStatus !== undefined && backend.httpStatus >= 400 && backend.httpStatus < 500) ||
    (backend?.failureKind === 'business' &&
      backend.businessCode !== undefined &&
      ((backend.businessCode >= 400 && backend.businessCode < 500) || backend.businessCode >= 600));
  const stale =
    rejected &&
    (backendCode
      ? [
          'WORKSPACE_CONFLICT',
          'WORKSPACE_VERSION_CONFLICT',
          'WORKSPACE_REVISION_AHEAD',
          'WORKSPACE_HISTORY_EXPIRED',
          'WORKSPACE_RECONCILIATION_CONFLICT',
          'WORKSPACE_DESIGN_DISCOVERY_STALE',
          'WORKSPACE_DESIGN_DOCUMENT_EXISTS',
        ].includes(backendCode)
      : backend?.httpStatus === 409 || backend?.businessCode === 409);
  const moduleFailure = rejected && /MODULE/.test(causeCode ?? backendCode ?? '');
  const recovery = !rejected
    ? 'read-before-retry'
    : stale
      ? 'read-diff-restage'
      : moduleFailure
        ? 'select-module-restage'
        : 'repair-artifact-restage';
  const designDiscoveryChanged =
    backendCode === 'WORKSPACE_DESIGN_DISCOVERY_STALE' ||
    backendCode === 'WORKSPACE_DESIGN_DOCUMENT_EXISTS';
  const guidance = designDiscoveryChanged
    ? '表设计候选已变化；先重新读取当前应用完整原生表设计文档列表。已有文档时选择实际文档，不要重复创建；候选仍为零时才重新审阅创建意图并暂存。保留原 stageId、fileId 和回执。'
    : recovery === 'read-before-retry'
      ? '提交结果尚未确认；先按原 operationId 只读回执并按原 fileId 回读。保留 stageId 和冻结请求；已提交不重放，回执未知或不匹配时禁止重放或重新创建。'
      : recovery === 'read-diff-restage'
        ? '保留已暂存内容；重新读取文件树和远端草稿，比较并选择保留内容后，以原 fileId 重新暂存。不要重复提交过期 stage。'
        : recovery === 'select-module-restage'
          ? '保留内容和原 fileId；从当前应用选择有效业务模块，重新校验、比较并暂存。'
          : '保留内容和原 fileId；修复所示文件问题后，重新读取、校验、比较并暂存。';
  const diagnostic: WorkspaceCommitDiagnostic = {
    code: stale
      ? 'WORKSPACE_STAGE_STALE'
      : (backendCode ?? (rejected ? 'WORKSPACE_COMMIT_REJECTED' : 'WORKSPACE_COMMIT_UNCERTAIN')),
    message: sanitizeLocodeMcpMessage(error),
    stageId,
    applicationId,
    outcome: rejected ? 'rejected' : 'unknown',
    recovery,
    guidance,
  };
  for (const key of [
    'operationId',
    'transactionId',
    'baseRevision',
    'currentRevision',
    'nodeId',
    'remoteId',
    'fileType',
    'moduleId',
    'field',
  ] as const) {
    const value =
      text(detail?.[key]) ??
      text(cause?.[key]) ??
      (['operationId', 'transactionId', 'baseRevision'].includes(key)
        ? text(request[key])
        : undefined);
    if (value) diagnostic[key] = value;
  }
  if (backendCode && stale) diagnostic.causeCode = backendCode;
  if (causeCode) diagnostic.causeCode = causeCode;
  if (typeof detail?.businessCode === 'number') diagnostic.businessCode = detail.businessCode;
  else if (backend?.businessCode !== undefined) diagnostic.businessCode = backend.businessCode;
  if (Array.isArray(detail?.conflicts)) {
    diagnostic.conflicts = detail.conflicts.filter(isRecord).map((conflict) => {
      const safe: Record<string, string> = {};
      for (const key of ['nodeId', 'remoteId', 'fileType', 'field', 'expected', 'actual']) {
        const value = text(conflict[key]);
        if (value) safe[key] = value;
      }
      return safe;
    });
  }
  return new LocodeWorkspaceCommitError(diagnostic);
}
