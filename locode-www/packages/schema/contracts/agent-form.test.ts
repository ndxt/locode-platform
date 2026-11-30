import { describe, expect, it } from 'vitest';
import { compileAgentForm, validateAgentFormValues } from '../types/agent-form';

const schema = {
  type: 'object',
  properties: {
    purpose: { type: 'string', minLength: 1, pattern: '\\S' },
    when: { type: 'string', format: 'date' },
    lines: {
      type: 'array',
      minItems: 1,
      items: {
        type: 'object',
        properties: {
          product: { type: 'string', minLength: 1 },
          quantity: { type: 'number', exclusiveMinimum: 0, multipleOf: 0.01 },
        },
        required: ['product', 'quantity'],
      },
    },
  },
  required: ['purpose', 'lines'],
};
const result = compileAgentForm(schema);
if (!result.supported) throw Error('Fixture must compile');
const form = result.form;
it('enforces declared conditional requirements at submit while preserving incomplete edits', () => {
  const compiled = compileAgentForm({
    type: 'object',
    properties: {
      category: { type: 'string', enum: ['ordinary', 'expense'] },
      proof: { type: 'string', format: 'locode-file-id' },
      note: { type: 'string' },
    },
    required: ['category'],
    if: { properties: { category: { const: 'expense' } }, required: ['category'] },
    then: { required: ['proof'] },
    else: { required: ['note'] },
  });
  if (!compiled.supported) throw Error(compiled.reason);
  expect(validateAgentFormValues(compiled.form, { category: 'expense' }, 'draft')).toEqual([]);
  expect(validateAgentFormValues(compiled.form, { category: 'expense' })).toEqual([
    { path: ['proof'], code: 'required' },
  ]);
  expect(validateAgentFormValues(compiled.form, { category: 'ordinary', note: 'kept' })).toEqual(
    [],
  );
  expect(
    validateAgentFormValues(compiled.form, {
      category: 'expense',
      proof: '../private',
      note: 'kept',
    }),
  ).toEqual([{ path: ['proof'], code: 'file-id' }]);
  expect(
    validateAgentFormValues(compiled.form, {
      category: 'expense',
      proof: 'real_file-id',
      note: 'kept',
    }),
  ).toEqual([]);
  expect(
    compileAgentForm({
      type: 'object',
      properties: {},
      if: { properties: { x: { const: 1 } } },
      then: { required: ['x'] },
    }).supported,
  ).toBe(false);
  expect(
    compileAgentForm({
      type: 'object',
      properties: { x: { type: 'string' } },
      if: { properties: { x: { const: 'a' } }, required: ['x'] },
      then: { properties: { x: { minLength: 2 } } },
    }).supported,
  ).toBe(false);
});
const valid = {
  purpose: '设备维护',
  when: '2024-02-29',
  lines: [{ product: '柴油', quantity: 1.25 }],
};

describe('finite assistant form contract', () => {
  it.each(['^[0-9]{4}$', '^\\d{4}$'])('enforces fixed ASCII digits with %s', (pattern) => {
    const compiled = compileAgentForm({
      type: 'object',
      properties: { code: { type: 'string', pattern } },
      required: ['code'],
    });
    if (!compiled.supported) throw Error(compiled.reason);
    expect(validateAgentFormValues(compiled.form, { code: '0026' })).toEqual([]);
    expect(validateAgentFormValues(compiled.form, { code: '02' }, 'draft')).toEqual([]);
    for (const code of ['', '026', '00260', '1e03', '１２３４', '123\n']) {
      expect(validateAgentFormValues(compiled.form, { code })).toEqual([
        { path: ['code'], code: 'fixed-digits' },
      ]);
    }
    expect(validateAgentFormValues(compiled.form, { code: 2026 })).toEqual([
      { path: ['code'], code: 'string' },
    ]);
  });
  it('rejects unbounded or contradictory digit patterns', () => {
    for (const field of [
      { pattern: '[0-9]{4}' },
      { pattern: '^\\d{1,4}$' },
      { pattern: '^\\d{4}$|.*' },
      { pattern: '^[0-9]{4001}$' },
      { pattern: '^[0-9]{4}$', maxLength: 3 },
      { pattern: '^[0-9]{4}$', minLength: 5 },
    ]) {
      expect(
        compileAgentForm({ type: 'object', properties: { code: { type: 'string', ...field } } })
          .supported,
      ).toBe(false);
    }
    const compiled = compileAgentForm({
      type: 'object',
      properties: { code: { type: 'string', pattern: '^[0-9]{4000}$' } },
    });
    if (!compiled.supported) throw Error(compiled.reason);
    expect(validateAgentFormValues(compiled.form, { code: '0'.repeat(4000) })).toEqual([]);
  });
  it('uses published labels, accepts zero-parameter calls and keeps canonical date validation', () => {
    const empty = compileAgentForm({ type: 'object', properties: {} });
    expect(empty.supported).toBe(true);
    const date = compileAgentForm({
      type: 'object',
      properties: {
        when: {
          type: 'string',
          description: '日期；业务说明',
          format: 'date',
          pattern: '^\\d{4}-\\d{2}-\\d{2}$',
        },
      },
    });
    if (!date.supported) throw Error(date.reason);
    expect(date.form.fields[0].label).toBe('日期');
    expect(validateAgentFormValues(date.form, { when: '2026-02-30' })).toContainEqual({
      path: ['when'],
      code: 'date',
    });
  });
  it('supports an API-defined header/detail form without app-specific fields', () => {
    expect(validateAgentFormValues(form, valid)).toEqual([]);
    expect(form.fields.find((f) => f.name === 'lines')?.maxItems).toBe(20);
    expect(
      validateAgentFormValues(form, {
        ...valid,
        lines: Array.from({ length: 21 }, () => valid.lines[0]),
      }),
    ).toContainEqual({ path: ['lines'], code: 'array-length' });
  });
  it('does not coerce or silently remove supplied data and reports nested precision errors', () => {
    expect(
      validateAgentFormValues(form, {
        ...valid,
        applicantId: 'forged',
        lines: [{ product: '柴油', quantity: 0.001 }],
      }),
    ).toEqual([
      { path: ['applicantId'], code: 'unknown-field' },
      { path: ['lines', 0, 'quantity'], code: 'multiple-of' },
    ]);
    expect(
      validateAgentFormValues(form, { ...valid, lines: [{ product: '柴油', quantity: '1.25' }] })[0]
        .code,
    ).toBe('number');
  });
  it('rejects blank purpose, invalid calendar dates and nonpositive quantities', () => {
    const codes = validateAgentFormValues(form, {
      purpose: '  ',
      when: '2025-02-29',
      lines: [{ product: '', quantity: 0 }],
    }).map((i) => i.code);
    expect(codes).toEqual(['non-blank', 'date', 'string-length', 'number-range']);
  });
  it('preserves omitted optional fields and distinguishes draft from submission', () => {
    expect(validateAgentFormValues(form, {}, 'draft')).toEqual([]);
    const unfinished = { purpose: '', when: '2026-09-', lines: [{ quantity: 0.001 }] };
    expect(validateAgentFormValues(form, unfinished, 'draft')).toEqual([]);
    expect(validateAgentFormValues(form, unfinished).length).toBeGreaterThan(0);
    expect(validateAgentFormValues(form, {}).map((i) => i.path)).toEqual([['purpose'], ['lines']]);
    expect(validateAgentFormValues(form, { ...valid, when: null })[0].code).toBe(
      'null-not-allowed',
    );
  });
  it('rejects unsupported schema semantics rather than dropping constraints', () => {
    for (const fragment of [
      { oneOf: [] },
      { $ref: '#/definitions/input' },
      { dependentRequired: {} },
      { script: 'run()' },
      { properties: { x: { type: 'string', pattern: '(a+)+$' } } },
    ]) {
      expect(compileAgentForm({ ...schema, ...fragment }).supported).toBe(false);
    }
    expect(
      compileAgentForm({
        ...schema,
        properties: { rows: { type: 'array', minItems: 21, items: { type: 'string' } } },
        required: [],
      }).supported,
    ).toBe(false);
  });
  it('rejects prototype keys and structured input that could be interpreted as executable props', () => {
    const unsafe = JSON.parse('{"type":"object","properties":{"__proto__":{"type":"string"}}}');
    expect(compileAgentForm(unsafe).supported).toBe(false);
    expect(
      validateAgentFormValues(form, {
        ...valid,
        purpose: { __type__: 'expression', value: 'fetch()' },
      })[0].code,
    ).toBe('string');
    const literal = { ...valid, purpose: '=fetch("/anything")' };
    expect(validateAgentFormValues(form, literal)).toEqual([]); // plain data, never evaluated
  });
  it('honors nullable enums, booleans and integer bounds', () => {
    const compiled = compileAgentForm({
      type: 'object',
      properties: {
        code: { type: ['string', 'null'], enum: ['a'] },
        count: { type: 'integer', minimum: 0, maximum: 2 },
        enabled: { type: 'boolean' },
      },
    });
    if (!compiled.supported) throw Error(compiled.reason);
    expect(
      validateAgentFormValues(compiled.form, { code: null, count: 1.5, enabled: 'true' }).map(
        (i) => i.code,
      ),
    ).toEqual(['enum', 'number', 'boolean']);
    expect(validateAgentFormValues(compiled.form, { code: 'a', count: 2, enabled: false })).toEqual(
      [],
    );
  });
  it('requires explicit timezone for date-times and valid calendar and offset bounds', () => {
    const compiled = compileAgentForm({
      type: 'object',
      properties: { at: { type: 'string', format: 'date-time' } },
    });
    if (!compiled.supported) throw Error(compiled.reason);
    for (const at of [
      '2026-09-20T08:00:00',
      '2026-02-30T00:00:00Z',
      '2026-09-20T24:00:00Z',
      '2026-09-20T08:00:00+14:30',
    ])
      expect(validateAgentFormValues(compiled.form, { at })[0].code).toBe('date-time');
    expect(validateAgentFormValues(compiled.form, { at: '2026-09-20T08:00:00+08:00' })).toEqual([]);
  });
});

it('enforces unique scalar batch parameters without conflating numeric and text IDs', () => {
  const compiled = compileAgentForm({
    type: 'object',
    properties: {
      ids: {
        type: 'array',
        minItems: 1,
        maxItems: 3,
        uniqueItems: true,
        items: { type: 'integer' },
      },
    },
    required: ['ids'],
  });
  expect(compiled.supported).toBe(true);
  if (!compiled.supported) return;
  expect(validateAgentFormValues(compiled.form, { ids: [0, 1] })).toEqual([]);
  expect(validateAgentFormValues(compiled.form, { ids: [1, 1] })).toContainEqual({
    path: ['ids'],
    code: 'array-duplicates',
  });
  expect(validateAgentFormValues(compiled.form, { ids: [] })).toContainEqual({
    path: ['ids'],
    code: 'array-length',
  });
  expect(validateAgentFormValues(compiled.form, { ids: [1, '1'] })).toContainEqual({
    path: ['ids', 1],
    code: 'number',
  });
  expect(
    compileAgentForm({
      type: 'object',
      properties: { ids: { type: 'array', uniqueItems: 'true', items: { type: 'string' } } },
    }).supported,
  ).toBe(false);
  expect(
    compileAgentForm({
      type: 'object',
      properties: {
        ids: {
          type: 'array',
          uniqueItems: true,
          items: { type: 'object', properties: { id: { type: 'string' } } },
        },
      },
    }).supported,
  ).toBe(false);
});
