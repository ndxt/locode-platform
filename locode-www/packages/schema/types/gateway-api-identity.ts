/** Native F_OPT_API_DRAFT/F_OPT_API_INFO identity capacity; graph node IDs are separate. */
export const GATEWAY_API_ID_MAX_LENGTH = 32;

/** Normalize supplied API identity once at the input boundary; generation remains separate. */
export function normalizeGatewayApiId(value: unknown): string {
  const id = typeof value === 'string' ? value.trim() : undefined;
  if (id === undefined || id.length > GATEWAY_API_ID_MAX_LENGTH) {
    throw Object.assign(
      new Error(
        `API id must be a string of at most ${GATEWAY_API_ID_MAX_LENGTH} characters after trimming. No file or native API was saved.`,
      ),
      { code: 'LOCODE_API_ID_INVALID', target: '/id', maxLength: GATEWAY_API_ID_MAX_LENGTH },
    );
  }
  return id;
}
