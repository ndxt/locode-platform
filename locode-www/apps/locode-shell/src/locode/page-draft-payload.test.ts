import { describe, expect, it } from 'vitest';
import type { PageSchema } from '@shenbi/schema';
import { splitPageSchemaForDraft } from './page-draft-payload';

describe('splitPageSchemaForDraft', () => {
  it('moves page data structures out of pageDefinition while preserving visual schema fields', () => {
    const schema: PageSchema = {
      id: 'page-1',
      name: 'Page 1',
      state: {
        loading: { default: false },
      },
      params: {
        id: '{{ route.id }}',
      },
      methods: {
        load: {
          params: [],
          body: [],
        },
      },
      lifecycle: {
        onMount: [],
      },
      computed: {
        total: {
          deps: ['state.list'],
          expr: '{{ state.list.length }}',
        },
      },
      body: [],
      dialogs: [],
    };

    const result = splitPageSchemaForDraft(schema);

    expect(result.pageDefinition).toEqual({
      computed: schema.computed,
      body: [],
      dialogs: [],
    });
    expect(result.dataStructure).toEqual({
      state: schema.state,
      params: schema.params,
      methods: schema.methods,
      lifecycle: schema.lifecycle,
    });
  });
});
