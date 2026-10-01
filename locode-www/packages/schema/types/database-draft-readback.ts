function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function parseOptionalJsonObject(value: unknown): Record<string, unknown> | undefined {
  if (isRecord(value)) return value;
  if (typeof value !== 'string') return undefined;
  try {
    const parsed: unknown = JSON.parse(value);
    return isRecord(parsed) ? parsed : undefined;
  } catch {
    return undefined;
  }
}

/** Backend-added fields are allowed; every submitted field and array entry must survive. */
function containsExpected(expected: unknown, actual: unknown, key?: string): boolean {
  if (Array.isArray(expected)) {
    return (
      Array.isArray(actual) &&
      expected.length === actual.length &&
      expected.every((value, index) => containsExpected(value, actual[index], key))
    );
  }
  if (isRecord(expected)) {
    return (
      isRecord(actual) &&
      Object.entries(expected).every(
        ([field, value]) =>
          Object.hasOwn(actual, field) && containsExpected(value, actual[field], field),
      )
    );
  }
  if (
    typeof expected === 'string' &&
    typeof actual === 'string' &&
    ['columnName', 'indexName', 'indexFields', 'tableName'].includes(key ?? '')
  ) {
    return expected.trim().toUpperCase() === actual.trim().toUpperCase();
  }
  return Object.is(expected, actual);
}

export function assertDatabaseDraftReadback(
  expected: Record<string, unknown>,
  actual: unknown,
): asserts actual is Record<string, unknown> {
  const definition = isRecord(actual) ? parseOptionalJsonObject(actual.metadataJson) : undefined;
  if (
    !isRecord(actual) ||
    actual.tableId !== expected.tableId ||
    ['serviceId'].some((key) => expected[key] !== undefined && actual[key] !== expected[key]) ||
    (expected.tableName !== undefined &&
      !containsExpected(expected.tableName, actual.tableName, 'tableName')) ||
    !Array.isArray(definition?.columns) ||
    !definition.columns.every(isRecord) ||
    !containsExpected(expected.metadataJson, definition)
  ) {
    throw new Error(
      'Database draft readback is incomplete or differs from the saved intent. Read the draft before retrying; do not replay the write.',
    );
  }
}
