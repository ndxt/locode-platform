import { isProjectCounter } from './workspace-sync-protocol';

export type ProjectVersionTrackingScope = {
  environment: string;
  topUnit: string;
  userCode: string;
  applicationId: string;
  projectIdentity: string;
};
export function isProjectVersionTrackingScope(
  scope: ProjectVersionTrackingScope,
  applicationId: string,
): boolean {
  return (
    scope.applicationId === applicationId &&
    [scope.environment, scope.applicationId, scope.userCode, scope.topUnit].every(
      (value) => typeof value === 'string' && value.trim() !== '',
    ) &&
    /^[A-Za-z0-9_-]{22}$/.test(scope.projectIdentity)
  );
}
export function projectVersionTrackingKey(
  scope: ProjectVersionTrackingScope,
  fileId?: string,
): string {
  return `locode:project-version:${JSON.stringify([
    scope.environment,
    scope.topUnit,
    scope.userCode,
    scope.applicationId,
    scope.projectIdentity,
    ...(fileId === undefined ? [] : [fileId]),
  ])}`;
}

/** Table design preparation writes content, without replacing the editor epoch. */
export function isProjectImportDesignReceipt(
  receipt: Record<string, unknown>,
  expectedGeneration: string,
  expectedRevision: unknown,
): boolean {
  if (
    !isProjectCounter(expectedRevision) ||
    !isProjectCounter(receipt.appliedRevision) ||
    receipt.dbApplied !== true ||
    receipt.changed !== true ||
    receipt.operationType !== 'IMPORT' ||
    receipt.stage !== 'IMPORT_DESIGN' ||
    receipt.state !== 'SUCCEEDED' ||
    receipt.phase !== 'COMPLETED' ||
    receipt.expectedGeneration !== expectedGeneration ||
    receipt.generation !== expectedGeneration ||
    receipt.appliedGeneration !== expectedGeneration ||
    receipt.expectedRevision !== expectedRevision ||
    BigInt(receipt.appliedRevision) <= BigInt(expectedRevision)
  )
    return false;
  for (const nested of [receipt.result, receipt.checkpoint]) {
    if (!nested || typeof nested !== 'object' || Array.isArray(nested)) continue;
    const evidence = nested as Record<string, unknown>;
    for (const key of [
      'stage',
      'changed',
      'expectedRevision',
      'expectedGeneration',
      'appliedRevision',
      'appliedGeneration',
      'generation',
    ]) {
      if (Object.hasOwn(evidence, key) && evidence[key] !== receipt[key]) return false;
    }
  }
  return true;
}

/** A known original no-op receipt keeps both frozen project counters unchanged. */
export function isUnchangedProjectVersionReceipt(
  receipt: Record<string, unknown>,
  expectedGeneration: string,
  expectedRevision: unknown,
): boolean {
  if (
    !isProjectCounter(expectedRevision) ||
    receipt.dbApplied !== true ||
    receipt.changed !== false ||
    !['IMPORT', 'RESTORE'].includes(String(receipt.operationType)) ||
    !['RUNNING', 'NEEDS_REVIEW', 'FAILED', 'SUCCEEDED'].includes(String(receipt.state)) ||
    !['DB_APPLIED', 'LOCAL_COMMITTED', 'BRANCH_PUSHED', 'REMOTE_VERIFIED', 'COMPLETED'].includes(
      String(receipt.phase),
    ) ||
    receipt.expectedGeneration !== expectedGeneration ||
    receipt.generation !== expectedGeneration ||
    receipt.appliedGeneration !== expectedGeneration ||
    receipt.expectedRevision !== expectedRevision ||
    receipt.appliedRevision !== expectedRevision
  )
    return false;
  for (const nested of [receipt.result, receipt.checkpoint]) {
    if (!nested || typeof nested !== 'object' || Array.isArray(nested)) continue;
    const evidence = nested as Record<string, unknown>;
    if (
      (Object.hasOwn(evidence, 'changed') && evidence.changed !== false) ||
      (Object.hasOwn(evidence, 'appliedRevision') &&
        evidence.appliedRevision !== expectedRevision) ||
      (Object.hasOwn(evidence, 'appliedGeneration') &&
        evidence.appliedGeneration !== expectedGeneration) ||
      (Object.hasOwn(evidence, 'generation') && evidence.generation !== expectedGeneration)
    )
      return false;
  }
  return true;
}
