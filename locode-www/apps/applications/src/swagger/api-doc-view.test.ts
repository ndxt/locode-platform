import { describe, expect, it } from 'vitest';
import { getApiDocCallPath, parseApiDocView } from './api-doc-view';

function documentRecord(fields: Record<string, unknown> = {}) {
  return {
    optApiId: 'api-contract',
    optName: '正式接口',
    applicationId: 'AppCase',
    taskType: 'P',
    httpMethod: 'POST',
    routeUrl: null,
    gatewayUrl: null,
    runUrl: '/dde/run/api-contract',
    parameters: [],
    requestBody: null,
    responses: [],
    fakeData: null,
    warnings: [],
    ...fields,
  };
}

function freezeDeep(value: unknown): void {
  if (value && typeof value === 'object') {
    Object.values(value).forEach(freezeDeep);
    Object.freeze(value);
  }
}

describe('direct ApiDocView contract', () => {
  it('retains JSON Schema constraints and typed defaults/examples without mutating metadata', () => {
    const parameter = {
      paramName: 'tags',
      paramIn: 'query',
      type: 'array',
      defaultValue: [0, false, ''],
      example: [null, 1, true],
      minItems: 1,
      maxItems: 5,
      uniqueItems: true,
      contains: { const: 'accepted' },
      minContains: 1,
      prefixItems: [{ type: 'string', minLength: 2, maxLength: 8, pattern: '^[A-Z]+$' }],
      items: { oneOf: [{ type: 'integer', minimum: 0, maximum: 99 }, { type: 'boolean' }] },
      'x-domain-rule': { optional: false },
    };
    const schema = {
      $schema: 'https://json-schema.org/draft/2020-12/schema',
      $id: 'urn:request:contract',
      type: 'object',
      properties: {
        score: { type: 'number', exclusiveMinimum: 0, exclusiveMaximum: 10, multipleOf: 0.5 },
        enabled: { type: 'boolean', default: false, const: false },
        tags: { $ref: '#/$defs/tags' },
      },
      required: ['score'],
      additionalProperties: false,
      minProperties: 1,
      maxProperties: 3,
      dependentRequired: { enabled: ['score'] },
      if: { properties: { enabled: { const: true } } },
      then: { required: ['tags'] },
      else: { not: { required: ['tags'] } },
      $defs: { tags: { type: 'array', items: { type: 'string', enum: ['A', 'B'] } } },
      'x-domain-rule': { minimumAge: 0 },
    };
    const original = documentRecord({
      parameters: [parameter, { paramName: 'enabled', defaultValue: false, example: null }],
      requestBody: {
        contentType: 'application/json',
        schema,
        example: { score: 0.5, enabled: false },
      },
      responses: [{ statusCode: '200', contentType: 'application/json', schema, example: null }],
    });
    const snapshot = JSON.stringify(original);
    freezeDeep(original);

    const parsed = parseApiDocView(original);
    expect(parsed.parameters[0]).toEqual(parameter);
    expect(parsed.parameters[1]).toMatchObject({ defaultValue: false, example: null });
    expect(parsed.requestBody?.schema).toEqual(schema);
    expect(parsed.responses[0]?.schema).toEqual(schema);
    expect(parsed.responses[0]?.example).toBeNull();
    expect(JSON.stringify(original)).toBe(snapshot);

    expect(parsed.parameters[0]).not.toBe(parameter);
    expect(parsed.requestBody?.schema).not.toBe(schema);
    (parsed.requestBody?.schema as Record<string, unknown>)['x-domain-rule'] = { changed: true };
    expect(JSON.stringify(original)).toBe(snapshot);
  });

  it('keeps schemas and false/null examples when media types are undeclared and reports the gap', () => {
    const parsed = parseApiDocView(
      documentRecord({
        requestBody: { schema: { type: 'boolean' }, example: false },
        responses: [{ statusCode: '204', schema: { type: 'null' }, example: null }],
      }),
    );
    expect(parsed.requestBody?.schema).toEqual({ type: 'boolean' });
    expect(parsed.requestBody?.example).toBe(false);
    expect(parsed.requestBody?.contentType).toBeUndefined();
    expect(parsed.responses[0]?.schema).toEqual({ type: 'null' });
    expect(parsed.responses[0]?.example).toBeNull();
    expect(parsed.responses[0]?.contentType).toBeUndefined();
    expect(parsed.warnings.join('\n')).toMatch(/媒体类型|contentType/i);
  });

  it('keeps fake data separate and does not invent response statuses or schemas from it', () => {
    const fakeData = { code: 0, data: [{ enabled: false }] };
    const parsed = parseApiDocView(documentRecord({ fakeData }));
    expect(parsed.fakeData).toEqual(fakeData);
    expect(parsed.fakeData).not.toBe(fakeData);
    expect(parsed.responses).toEqual([]);
    expect(parsed.warnings.join('\n')).toMatch(/响应|response/i);
    expect(parseApiDocView(documentRecord({ fakeData: false })).fakeData).toBe(false);
    // The assembler uses null for an undeclared stub; it is separate from a declared null example.
    expect(parseApiDocView(documentRecord({ fakeData: null })).fakeData).toBeUndefined();
  });

  it('reports invalid parameter and response collections without throwing or inventing contracts', () => {
    const parsed = parseApiDocView(
      documentRecord({
        parameters: { keyword: 'not an array' },
        responses: { 200: 'not an array' },
      }),
    );
    expect(parsed.parameters).toEqual([]);
    expect(parsed.responses).toEqual([]);
    expect(parsed.warnings.join('\n')).toMatch(/参数|parameter/i);
    expect(parsed.warnings.join('\n')).toMatch(/响应|response/i);
  });

  it('skips malformed parameter/response entries and preserves valid entries and server warnings', () => {
    const parsed = parseApiDocView(
      documentRecord({
        parameters: [null, {}, { paramName: 'invalid', paramIn: 'body' }, { paramName: 'keyword' }],
        responses: [null, {}, { statusCode: 200 }, { statusCode: '200', example: false }],
        warnings: ['C4: 参数 tags 缺少 items'],
      }),
    );
    expect(parsed.parameters.map((parameter) => parameter.paramName)).toEqual(['keyword']);
    expect(parsed.responses.map((response) => response.statusCode)).toEqual(['200']);
    expect(parsed.responses[0]?.example).toBe(false);
    expect(parsed.warnings).toContain('C4: 参数 tags 缺少 items');
    expect(parsed.warnings.join('\n')).toMatch(/参数|parameter/i);
    expect(parsed.warnings.join('\n')).toMatch(/响应|response/i);
  });

  it('retains path declarations and default query placement without coercing typed values', () => {
    const original = documentRecord({
      routeUrl: '/orders/{orderId}',
      gatewayUrl: '/dde/gateway/AppCase/orders/{orderId}',
      parameters: [
        { paramName: 'orderId', paramIn: 'path', required: false, type: 'string', example: 'A/B' },
        { paramName: 'page', type: 'integer', defaultValue: '01', example: 0 },
        { paramName: 'enabled', type: 'boolean', defaultValue: false, example: false },
      ],
    });
    freezeDeep(original);
    const parsed = parseApiDocView(original);
    expect(parsed.parameters[0]).toMatchObject({
      paramIn: 'path',
      required: false,
      example: 'A/B',
    });
    expect(parsed.parameters[1]).toMatchObject({
      paramIn: 'query',
      defaultValue: '01',
      example: 0,
    });
    expect(parsed.parameters[2]).toMatchObject({
      paramIn: 'query',
      defaultValue: false,
      example: false,
    });
    expect(original.parameters[0]).toMatchObject({ required: false });
    // Document display keeps placeholders; it must not substitute sample or default parameter values.
    expect(getApiDocCallPath(parsed)).toBe('/dde/gateway/AppCase/orders/{orderId}');
  });
});
