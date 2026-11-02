import type { WorkspacePersistenceEvidence } from '../../adapters/types.js';

/** Keep host facts visible in model-facing text as well as structured tool data. */
export function persistenceNotice(evidence: WorkspacePersistenceEvidence | undefined): string {
  return evidence ? `\nPersistence snapshot: ${JSON.stringify(evidence)}` : '';
}
