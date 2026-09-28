import type { LocodeGatewayRequestValidation } from './types.js';
import { isRecord } from './utils.js';

const jsonTypes = new Set(['object', 'array', 'string', 'number', 'integer', 'boolean', 'null']);

/** Root type/required-body check only. Never infer fields or parse a string body. */
export function validateGatewayRequestBody(
  body: unknown,
  requestBody: unknown,
  source: 'draft' | 'published',
  policy: 'contract' | 'negative-test',
): LocodeGatewayRequestValidation {
  const bodyType =
    body === undefined
      ? 'missing'
      : body === null
        ? 'null'
        : Array.isArray(body)
          ? 'array'
          : typeof body;
  const descriptor = isRecord(requestBody) ? requestBody : {};
  const schema = isRecord(descriptor.schema) ? descriptor.schema : {};
  const declared = typeof schema.type === 'string' ? [schema.type] : schema.type;
  const expectedTypes =
    Array.isArray(declared) &&
    declared.length > 0 &&
    declared.every((type) => typeof type === 'string' && jsonTypes.has(type))
      ? [...new Set(declared as string[])]
      : [];
  if (schema.nullable === true && expectedTypes.length > 0 && !expectedTypes.includes('null'))
    expectedTypes.push('null');
  const issues: string[] = [];
  if (body === undefined && descriptor.required === true) {
    issues.push('Required request body is missing.');
  } else if (
    body !== undefined &&
    expectedTypes.length > 0 &&
    !expectedTypes.some(
      (type) =>
        type === bodyType ||
        (type === 'integer' && typeof body === 'number' && Number.isInteger(body)),
    )
  ) {
    issues.push(
      `body must be ${expectedTypes.join(' or ')}; received ${bodyType}. Pass an object directly when required; JSON text is not automatically parsed.`,
    );
  }
  return {
    policy,
    source,
    bodyType,
    expectedTypes,
    outcome: issues.length > 0 ? 'failed' : expectedTypes.length > 0 ? 'passed' : 'not-declared',
    issues,
  };
}
