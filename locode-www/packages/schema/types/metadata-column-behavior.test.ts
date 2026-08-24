import { describe, expect, it } from 'vitest';
import {
  normalizeMetadataColumnBehavior,
  pickMetadataColumnBehaviorPersistenceFields,
} from './metadata-column-behavior';

describe('metadata column behavior', () => {
  it('normalizes dictionary references and derives the display property', () => {
    expect(
      normalizeMetadataColumnBehavior(
        { referenceType: '1', referenceData: 'orderType' },
        { propertyName: 'type' },
      ),
    ).toEqual({
      referenceType: '1',
      referenceData: 'orderType',
      reference: {
        kind: 'dictionary',
        type: '1',
        catalogCode: 'orderType',
        displayPropertyName: 'typeDesc',
      },
    });
  });

  it.each([
    ['userCode', 'user'],
    ['unitCode', 'unit'],
  ] as const)('normalizes the special %s catalog', (catalogCode, kind) => {
    expect(
      normalizeMetadataColumnBehavior(
        { referenceType: '1', referenceData: catalogCode },
        { columnName: 'OWNER_CODE' },
      ).reference,
    ).toEqual({
      kind,
      type: '1',
      catalogCode,
      displayPropertyName: 'ownerCodeDesc',
    });
  });

  it.each([
    ['1', '{"label":"statusName"}', 'json', undefined],
    ['2', '{"label":"statusName"}', 'json', 'statusDesc'],
    ['3', 'select name from status', 'sql', 'statusDesc'],
    ['4', '{"province":"provinceCode","city":"cityCode"}', 'compound-dictionary', undefined],
  ] as const)(
    'keeps advanced reference type %s semantics without inventing a catalog',
    (referenceType, referenceData, kind, displayPropertyName) => {
      const reference = normalizeMetadataColumnBehavior(
        { referenceType, referenceData },
        { propertyName: 'status' },
      ).reference;
      expect(reference.kind).toBe(kind);
      expect(reference.catalogCode).toBeUndefined();
      expect(reference.displayPropertyName).toBe(displayPropertyName);
    },
  );

  it('keeps a simple type-4 catalog compound while deriving its Desc field', () => {
    expect(
      normalizeMetadataColumnBehavior(
        { referenceType: '4', referenceData: 'regionalAddress' },
        { propertyName: 'addressCode' },
      ).reference,
    ).toEqual({
      kind: 'compound-dictionary',
      type: '4',
      catalogCode: 'regionalAddress',
      displayPropertyName: 'addressCodeDesc',
    });
  });

  it('recognizes the uuid generation rule and only picks whitelisted persistence fields', () => {
    expect(
      normalizeMetadataColumnBehavior({
        autoCreateRule: 'U',
        autoCreateCondition: 'N',
        autoCreateParam: 'compact',
      }),
    ).toMatchObject({
      autoCreateRule: 'U',
      autoCreateCondition: 'N',
      autoCreateParam: 'compact',
    });
    expect(
      pickMetadataColumnBehaviorPersistenceFields({
        autoCreateRule: 'U',
        referenceType: '0',
        fieldLabelName: '状态',
        mandatory: false,
        unsafeRawField: 'drop-me',
      }),
    ).toEqual({
      autoCreateRule: 'U',
      referenceType: '0',
      fieldLabelName: '状态',
      mandatory: false,
    });
  });
});
