import { describe, expect, it } from 'vitest';
import type { ContextValueSchema } from '@shenbi/schema';
import {
  getDefaultMetadataFormFieldKeys,
  getDefaultMetadataTableFieldKeys,
  getMetadataSchemaFields,
} from './page-context-schema-presets';

describe('metadata page presets', () => {
  it('uses Desc fields for list display while keeping code fields for forms', () => {
    const schema: ContextValueSchema = {
      kind: 'object',
      properties: {
        id: { kind: 'string' },
        type: {
          kind: 'string',
          customType: 'dict:orderType',
          source: {
            type: 'metadata-table',
            id: 'orders.type',
            description: 'referenceKind=dictionary; dict=orderType; displayProperty=typeDesc',
          },
        },
        typeDesc: {
          kind: 'string',
          source: {
            type: 'computed',
            id: 'orders.typeDesc',
            description: 'displayFor=type; referenceKind=dictionary',
          },
        },
      },
    };
    const fields = getMetadataSchemaFields(schema);
    expect(getDefaultMetadataTableFieldKeys(fields)).toEqual(['id', 'typeDesc']);
    expect(getDefaultMetadataFormFieldKeys(fields)).toEqual(['id', 'type']);
    expect(fields.find((field) => field.key === 'type')).toMatchObject({
      referenceKind: 'dictionary',
      catalogCode: 'orderType',
      displayPropertyName: 'typeDesc',
    });
  });
});
