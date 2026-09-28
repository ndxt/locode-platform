import type { BatchCheck, BatchItem, BatchProgress } from './batchProgress.js';
import { orderedBatchItems } from './batchDependencies.js';
import { requirementChecks } from './batchRequirements.js';
import { canonical, valueAtPointer } from './batchValues.js';

/** Read-local projections only; never persist or inject a second full upstream document. */
export type ReferenceValues = Map<string, { fingerprint: string; values: Map<string, unknown> }>;
const key = (reference: NonNullable<BatchCheck['equalsFrom']>) =>
  `${reference.source ?? 'actual'}:${reference.pointer}`;

export function batchChecks(batch: BatchProgress, item: BatchItem): BatchCheck[] {
  return [...item.checks, ...requirementChecks(batch, item.path)].filter(
    (check, index, all) =>
      all.findIndex((value) => canonical(value) === canonical(check)) === index,
  );
}

export function referenceReadOrder(batch: BatchProgress, selected: BatchItem[]): BatchItem[] {
  const requiringValues = selected.filter((item) =>
    batchChecks(batch, item).some((check) => check.equalsFrom),
  );
  const ancestors = orderedBatchItems(batch, requiringValues, true);
  return orderedBatchItems(batch, [...new Set([...selected, ...ancestors])]);
}

export function captureReferenceValues(
  batch: BatchProgress,
  item: BatchItem,
  evidence: { actual: unknown; identity?: Record<string, string> },
  snapshot: ReferenceValues,
): void {
  if (
    item.status !== 'completed' ||
    item.concern ||
    item.blocker ||
    !item.verification?.fingerprint
  )
    return;
  const values = new Map<string, unknown>();
  for (const target of batch.items) {
    for (const check of batchChecks(batch, target)) {
      const reference = check.equalsFrom;
      if (reference?.target !== item.path) continue;
      values.set(
        key(reference),
        structuredClone(
          valueAtPointer(
            reference.source === 'identity' ? evidence.identity : evidence.actual,
            reference.pointer,
          ),
        ),
      );
    }
  }
  snapshot.set(item.path, { fingerprint: item.verification.fingerprint, values });
}

export function resolveReferenceChecks(
  batch: BatchProgress,
  item: BatchItem,
  checks: BatchCheck[],
  snapshot: ReferenceValues,
) {
  const resolved: Array<Omit<BatchCheck, 'equalsFrom'>> = [];
  const errors: string[] = [];
  for (const check of checks) {
    const reference = check.equalsFrom;
    if (!reference) {
      resolved.push(check);
      continue;
    }
    const source = batch.items.find((candidate) => candidate.path === reference.target);
    const current = snapshot.get(reference.target);
    const value = current?.values.get(key(reference));
    if (!item.dependencies?.includes(reference.target)) {
      errors.push(
        `Reference at ${check.pointer} requires a registered upstream dependency: ${reference.target}.`,
      );
    } else if ('equals' in check || 'contains' in check) {
      errors.push(`Reference at ${check.pointer} cannot be combined with literal predicates.`);
    } else if (
      source?.status !== 'completed' ||
      source.concern ||
      source.blocker ||
      !current ||
      current.fingerprint !== source.verification?.fingerprint ||
      value === undefined
    ) {
      errors.push(
        `Reference at ${check.pointer} is missing or unavailable in a fresh verified read: ${reference.target}#${reference.pointer}.`,
      );
    } else {
      resolved.push({ pointer: check.pointer, equals: structuredClone(value) });
    }
  }
  return { checks: resolved, errors };
}
