import type { OntologyTransitionInput } from './ontologyTransitionDraft.js';

export interface OntologyGenerationCandidate {
  candidateId: string;
  category: string;
  content: Record<string, unknown>;
  contentHash: string;
  revision: number;
  status: string;
  reviews?: Array<{ contentHash: string; decision: string; user: string }>;
}

/** Local generation view only; never imports candidate contents into a published definition. */
export function selectOntologyGenerationCandidates(
  base: OntologyTransitionInput,
  candidates: OntologyGenerationCandidate[],
) {
  const input = structuredClone(base);
  const seen = new Set<string>();
  for (const candidate of candidates) {
    const review = candidate.reviews?.at(-1);
    if (!candidate.candidateId || seen.has(candidate.candidateId) || candidate.status !== 'accepted' ||
        !Number.isInteger(candidate.revision) || candidate.revision < 1 || !candidate.contentHash ||
        review?.decision !== 'accepted' || review.contentHash !== candidate.contentHash || !review.user) {
      throw new Error('Each selected candidate needs a current accepted review');
    }
    seen.add(candidate.candidateId);
    const category = candidate.category;
    if (category !== 'actions' && category !== 'lifecycles')
      throw new Error('Transition generation selects only action and lifecycle candidates');
    const items = input[category] ?? [];
    if (typeof candidate.content?.id !== 'string' || !candidate.content.id ||
        items.some(item => item.id === candidate.content.id))
      throw new Error('Candidate identity is missing or conflicts with an existing model element');
    // Structural projection validation follows; a candidate action need not have a published implementation.
    (input[category] as unknown[]) = [...items, structuredClone(candidate.content)];
  }
  return {
    input,
    candidateEvidence: candidates.map(candidate => ({
      candidateId: candidate.candidateId, revision: candidate.revision, contentHash: candidate.contentHash,
    })),
  };
}
