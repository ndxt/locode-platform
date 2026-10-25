/** Native F_OPT_API_DRAFT/F_OPT_API_INFO identity capacity; graph node IDs are separate. */
export const GATEWAY_API_ID_MAX_LENGTH = 32;

export function isGatewayApiId(value: unknown): value is string {
  return (
    typeof value === 'string' &&
    value.length > 0 &&
    value.length <= GATEWAY_API_ID_MAX_LENGTH &&
    value.trim() === value
  );
}

/** A storage constraint, not an advisory graph-validation gate. Never rewrite an identity. */
export function assertGatewayApiId(value: unknown): asserts value is string {
  if (!isGatewayApiId(value)) {
    throw Object.assign(
      new Error(
        `API id must be a non-empty stable ID of at most ${GATEWAY_API_ID_MAX_LENGTH} characters without surrounding whitespace. Keep the existing ID when editing; allocate a valid ID only for a new API. No file or native API was saved.`,
      ),
      { code: 'LOCODE_API_ID_INVALID', target: '/id', maxLength: GATEWAY_API_ID_MAX_LENGTH },
    );
  }
}
