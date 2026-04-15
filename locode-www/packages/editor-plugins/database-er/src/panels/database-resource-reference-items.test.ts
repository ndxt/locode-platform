import { describe, expect, it } from 'vitest';
import {
  areServiceIdSelectionsEqual,
  buildDatabaseResourceReferenceItems,
  diffDatabaseResourceReferenceSelection,
} from './database-resource-reference-items';

describe('database resource reference items helpers', () => {
  it('puts bound resources before referenceable resources and preserves draft bindings', () => {
    expect(
      buildDatabaseResourceReferenceItems(
        [
          {
            serviceId: 'svc-bound-1',
            serviceName: '已绑定 PostgreSQL',
            dbtype: 'postgresql',
            draftFileId: 'file-1',
          },
        ],
        [
          {
            serviceId: 'svc-ref-1',
            serviceName: '共享 MySQL',
            dbtype: 'mysql',
          },
        ],
      ),
    ).toEqual([
      {
        serviceId: 'svc-bound-1',
        serviceName: '已绑定 PostgreSQL',
        dbtype: 'postgresql',
        draftFileId: 'file-1',
        isBound: true,
      },
      {
        serviceId: 'svc-ref-1',
        serviceName: '共享 MySQL',
        dbtype: 'mysql',
        isBound: false,
      },
    ]);
  });

  it('treats equal service id selections as order-insensitive sets', () => {
    expect(areServiceIdSelectionsEqual(['svc-1', 'svc-2'], ['svc-2', 'svc-1'])).toBe(true);
    expect(areServiceIdSelectionsEqual(['svc-1'], ['svc-1', 'svc-2'])).toBe(false);
  });

  it('computes bind and unbind deltas from the selected service ids', () => {
    expect(diffDatabaseResourceReferenceSelection(['svc-1', 'svc-2'], ['svc-2', 'svc-3'])).toEqual({
      toBindServiceIds: ['svc-3'],
      toUnbindServiceIds: ['svc-1'],
    });
  });
});
