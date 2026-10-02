import { isProjectCounter } from './workspace-sync-protocol';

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
