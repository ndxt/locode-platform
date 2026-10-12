type IntegerType = 'integer' | 'long' | 'identity';

export function isMetadataIntegerType(type: unknown): type is IntegerType {
  return type === 'integer' || type === 'long' || type === 'identity';
}

/** Validate before transport; converting an unsafe Number to text cannot recover its digits. */
export function readExactInteger(
  value: unknown,
  type: IntegerType,
  label: string,
): string | number {
  const bits = type === 'integer' ? 32n : 64n;
  const min = -(1n << (bits - 1n));
  const max = (1n << (bits - 1n)) - 1n;
  const error = () =>
    new Error(
      `${label} requires a safe integer number or exact decimal integer string within the signed ${bits}-bit range. Unsafe JavaScript numbers cannot recover the original digits.`,
    );
  if (typeof value === 'number') {
    if (!Number.isSafeInteger(value)) throw error();
    const exact = BigInt(value);
    if (exact < min || exact > max) throw error();
    return value;
  }
  if (typeof value === 'string' && /^-?(?:0|[1-9]\d*)$/.test(value)) {
    const exact = BigInt(value);
    if (exact < min || exact > max || exact.toString() !== value) throw error();
    return value;
  }
  throw error();
}
