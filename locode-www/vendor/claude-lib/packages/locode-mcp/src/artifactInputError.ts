export const LOCODE_ARTIFACTS_REQUIRED_CODE = 'LOCODE_ARTIFACTS_REQUIRED' as const;

/**
 * Raised when an artifact batch cannot be safely interpreted as one or more
 * Locode artifacts. Keeping the stable code on the Error lets every runtime
 * surface the same failure without treating a malformed batch as a no-op.
 */
export class LocodeArtifactsRequiredError extends Error {
  readonly code = LOCODE_ARTIFACTS_REQUIRED_CODE;

  constructor(detail: string) {
    super(`${LOCODE_ARTIFACTS_REQUIRED_CODE}: ${detail}`);
    this.name = 'LocodeArtifactsRequiredError';
  }
}
