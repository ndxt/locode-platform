import { describe, expect, it } from 'vitest';
import { parseJsonPath, setJsonPathValue, applyJsonPatchOperations } from './json-path';

describe('parseJsonPath', () => {
  it('supports slash segments after a jsonpath prefix', () => {
    expect(parseJsonPath('$.components/0/columns')).toEqual(['components', 0, 'columns']);
  });
});

describe('setJsonPathValue', () => {
  it('updates nested arrays for mixed jsonpath and slash syntax', () => {
    const source = {
      components: [
        {
          columns: [
            { name: 'name', title: 'Name' },
          ],
        },
      ],
    };

    expect(
      setJsonPathValue(source, '$.components/0/columns', [
        { name: 'name', title: 'Name' },
        { name: 'createdAt', title: 'Created Time' },
      ]),
    ).toEqual({
      components: [
        {
          columns: [
            { name: 'name', title: 'Name' },
            { name: 'createdAt', title: 'Created Time' },
          ],
        },
      ],
    });
  });

  it('merges object value into object parent when append token is used on an object', () => {
    const source = {
      dataSources: {
        list: {
          api: {
            params: { keyword: '{{ state.keyword }}' },
          },
        },
      },
    };

    const result = setJsonPathValue(source, '$.dataSources/list/api/params/-', {
      probability: '{{ state.probability }}',
    });

    expect(result.dataSources).toEqual({
      list: {
        api: {
          params: {
            keyword: '{{ state.keyword }}',
            probability: '{{ state.probability }}',
          },
        },
      },
    });
  });
});

describe('applyJsonPatchOperations', () => {
  it('add with /- on object path merges object value into object parent', () => {
    const source = {
      api: {
        params: { page: 1 },
      },
    };

    const result = applyJsonPatchOperations(source, [
      { op: 'add', path: '$.api/params/-', value: { size: 10, filter: 'active' } },
    ]);

    expect(result.api).toEqual({
      params: { page: 1, size: 10, filter: 'active' },
    });
  });
});
