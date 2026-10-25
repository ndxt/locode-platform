import { describe, expect, it } from 'vitest';
import { contractPropsToRecord } from '../../types/contract';
import { validateGateway } from '../../validation/gateway';
import { loopStartProps } from './nodes/loop-start';

describe('native range values', () => {
  it.each([
    ['rangeBegin', 0],
    ['rangeEnd', 0],
    ['rangeStep', 1],
  ])('exposes %s as a numeric constant, template or variable', (field, defaultValue) => {
    expect(contractPropsToRecord(loopStartProps)[field]).toMatchObject({
      type: 'number',
      default: defaultValue,
      dependsOn: { field: 'cycleType', value: 'range' },
      setter: { type: 'typedValue', valueKinds: ['constant', 'template', 'variable'] },
    });
  });

  it('diagnoses a missing sql-write fieldMap instead of suggesting implicit identity mapping', () => {
    const issues = validateGateway({
      id: 'mapping-contract',
      name: 'mapping contract',
      type: 'api-gateway',
      nodes: [
        {
          id: 'write',
          kind: 'sql-write',
          label: 'write',
          config: { tableId: 'target', data: { __type__: 'variable', value: 'rows' } },
          position: { x: 0, y: 0 },
        },
      ],
      edges: [],
    });
    expect(issues).toContainEqual(
      expect.objectContaining({
        target: expect.objectContaining({ nodeId: 'write', fieldKey: 'fieldMap' }),
      }),
    );
  });
});
