import { describe, expect, it } from 'vitest';
import type { PageSchema } from '@shenbi/schema';
import { extractVariables } from './schema-extractor';

describe('schema-extractor', () => {
  it('expands state and params variables from ContextValueSchema snapshots', () => {
    const page: PageSchema = {
      id: 'page-demo',
      name: 'Demo',
      state: {
        employee: {
          type: 'object',
          default: {},
          schema: {
            kind: 'object',
            typeRef: { kind: 'metadata-table', id: 'employee', label: 'Employee' },
            properties: {
              id: { kind: 'number' },
              name: { kind: 'string' },
            },
          },
        },
      },
      params: {},
      paramsSchema: {
        filters: {
          kind: 'object',
          properties: {
            status: { kind: 'string' },
          },
        },
      },
      body: [],
    };

    const variables = extractVariables(page);
    expect(variables.map((item) => item.path)).toEqual(
      expect.arrayContaining([
        'state.employee',
        'state.employee.id',
        'state.employee.name',
        'params.filters',
        'params.filters.status',
      ]),
    );
    expect(variables.find((item) => item.path === 'state.employee')?.typeHint).toBe('Employee');
  });
});
