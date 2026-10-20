import {
  businessProgressEvidenceBindingFromBatch,
  type BatchProgress,
  type BusinessProgressEvidence,
} from '@local/claude-code-agent-core/browser';

/** Accept only this invocation's trusted host return; public tool inputs never reach this helper. */
export function bindBusinessAcceptanceEvidence(
  registered: BatchProgress,
  result: unknown,
  applicationId: string,
  generation: string,
): BatchProgress | undefined {
  if (!isRecord(result)) return;
  const targets = Array.isArray(result.targetResults) ? result.targetResults : [result];
  const batch = structuredClone(registered);
  let changed = false;
  for (const target of targets) {
    if (!isRecord(target) || !isRecord(target.acceptance)) continue;
    const proof = target.acceptance.evidence;
    const observation = target.acceptance.observation;
    if (
      !isRecord(proof) ||
      !isRecord(observation) ||
      proof.historical !== undefined ||
      !['runtime', 'published'].includes(String(proof.layer)) ||
      proof.source !== (proof.layer === 'runtime' ? 'test-run' : 'platform-readback') ||
      !['passed', 'failed'].includes(String(proof.state)) ||
      typeof proof.target !== 'string' ||
      typeof proof.evidenceId !== 'string' ||
      !proof.evidenceId ||
      typeof proof.checkedAt !== 'number' ||
      !Number.isSafeInteger(proof.checkedAt) ||
      proof.checkedAt < 0 ||
      observation.origin !== 'platform-host' ||
      observation.sourceId !== proof.evidenceId ||
      observation.completedAt !== proof.checkedAt ||
      observation.applicationId !== applicationId
    )
      continue;
    try {
      const binding = businessProgressEvidenceBindingFromBatch(
        batch,
        proof.target,
        applicationId,
        generation,
      );
      if (
        observation.generation !== binding.generation ||
        proof.fingerprint !== binding.fingerprint ||
        !sameChecks(proof.checks, binding.checks) ||
        !sameVersionMap(proof.dependencies, binding.dependencies) ||
        !sameVersionMap(observation.nativeIdentity, binding.identity) ||
        (binding.identity.fileId
          ? target.targetFileId !== binding.identity.fileId &&
            target.nativeTargetFileId !== binding.identity.fileId &&
            target.fileId !== binding.identity.fileId
          : target.resourceId !== binding.identity.resourceId ||
            target.tableId !== binding.identity.tableId)
      )
        continue;
      const evidence: BusinessProgressEvidence = {
        target: binding.target,
        layer: proof.layer as 'runtime' | 'published',
        source: proof.layer === 'runtime' ? 'test-run' : 'platform-readback',
        evidenceId: proof.evidenceId,
        fingerprint: binding.fingerprint,
        checkedAt: proof.checkedAt,
        state: proof.state as 'passed' | 'failed',
        checks: structuredClone(binding.checks),
        dependencies: { ...binding.dependencies },
      };
      batch.businessEvidence = [
        ...(batch.businessEvidence ?? []).filter(
          (entry) => entry.target !== evidence.target || entry.layer !== evidence.layer,
        ),
        evidence,
      ];
      changed = true;
    } catch {
      // A concurrent target/check/dependency change retains the receipt in tool output only.
    }
  }
  return changed ? batch : undefined;
}

function sameChecks(actual: unknown, expected: unknown): boolean {
  const canonical = (value: unknown): unknown =>
    Array.isArray(value)
      ? value.map(canonical)
      : isRecord(value)
        ? Object.fromEntries(
            Object.entries(value)
              .sort(([a], [b]) => a.localeCompare(b))
              .map(([key, item]) => [key, canonical(item)]),
          )
        : value;
  return JSON.stringify(canonical(actual)) === JSON.stringify(canonical(expected));
}

function sameVersionMap(actual: unknown, expected: object): boolean {
  if (!isRecord(actual)) return false;
  const entries = Object.entries(expected);
  return (
    Object.keys(actual).length === entries.length &&
    entries.every(([key, value]) => actual[key] === value)
  );
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}
