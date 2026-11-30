import { describe, expect, it } from 'vitest';
import { decodePageParameterValues, pageParameterJsonSchema } from '../types/page-parameters';
import { compileAgentForm, validateAgentFormValues } from '../types/agent-form';

describe('native page parameters', () => {
  it('roundtrips complex values, falsy values and nullable literal strings', () => {
    const fields = {
      filter: { kind: 'object', properties: { ids: { kind: 'array', items: { kind: 'number' } } } },
      enabled: { kind: 'boolean' },
      count: { kind: 'number' },
      label: { kind: 'string', nullable: true },
      other: { kind: 'string', nullable: true },
      plain: { kind: 'string' },
    };
    const schema = pageParameterJsonSchema({ kind: 'object', properties: fields });
    const form = compileAgentForm(schema);
    expect(form.supported).toBe(true);
    const decoded = decodePageParameterValues(fields, {
      filter: '{"ids":[0,2]}',
      enabled: 'false',
      count: '0',
      label: '"null"',
      other: 'null',
      plain: '001',
    });
    expect(decoded).toEqual({
      filter: { ids: [0, 2] },
      enabled: false,
      count: 0,
      label: 'null',
      other: null,
      plain: '001',
    });
    if (form.supported) expect(validateAgentFormValues(form.form, decoded, 'submit')).toEqual([]);
  });
  it('does not invent types for unresolved or open objects', () => {
    for (const field of [
      { kind: 'object' },
      { kind: 'array' },
      { kind: 'any' },
      { kind: 'object', properties: {}, allowUnknownChildren: true },
      { kind: 'string', typeRef: { id: 'x' } },
      { kind: 'string', enumFromState: 'layouts' },
      { kind: 'array', items: { kind: 'number', enumFromState: 'ranks' } },
    ]) {
      expect(pageParameterJsonSchema(field)).toBeUndefined();
    }
    expect(
      decodePageParameterValues({ id: { kind: 'string' } }, { id: '001', unknown: 'false' }),
    ).toEqual({ id: '001', unknown: 'false' });
  });
});
