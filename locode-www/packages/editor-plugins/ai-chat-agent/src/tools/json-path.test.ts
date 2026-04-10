import { describe, expect, it } from 'vitest';
import { parseJsonPath, setJsonPathValue } from './json-path';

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
});
