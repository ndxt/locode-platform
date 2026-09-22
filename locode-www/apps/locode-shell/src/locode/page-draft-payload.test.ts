import { describe, expect, it } from 'vitest';
import type { PageSchema } from '@shenbi/schema';
import { splitPageSchemaForDraft } from './page-draft-payload';

describe('splitPageSchemaForDraft', () => {
  it('moves page data structures out of pageDefinition while preserving visual schema fields', () => {
    const schema: PageSchema = {
      id: 'page-1',
      name: 'Page 1',
      description: '查看项目及其任务',
      aliases: ['项目总览'],
      paramsSchema: { id: { kind: 'string', required: true, description: '项目 ID' } },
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
      tests: [
        {
          caseId: 'case-1',
          name: '查询区域可见',
        },
      ],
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
      description: schema.description,
      aliases: schema.aliases,
      paramsSchema: schema.paramsSchema,
      computed: schema.computed,
      body: [],
      dialogs: [],
    });
    expect(result.dataStructure).toEqual({
      state: schema.state,
      params: schema.params,
      methods: schema.methods,
      lifecycle: schema.lifecycle,
      tests: schema.tests,
    });
  });

  it('normalizes legacy _component fields before sending pageDefinition to the backend', () => {
    const schema = {
      id: 'page-1',
      name: 'Page 1',
      body: [
        {
          id: 'root',
          _component: 'Container',
          children: [
            {
              id: 'text-1',
              _component: 'Typography.Text',
              props: {
                children: 'Hello',
              },
            },
          ],
        },
      ],
    } as unknown as PageSchema;

    const result = splitPageSchemaForDraft(schema);

    expect(result.pageDefinition.body).toEqual([
      {
        id: 'root',
        component: 'Container',
        children: [
          {
            id: 'text-1',
            component: 'Typography.Text',
            props: {
              children: 'Hello',
            },
          },
        ],
      },
    ]);
  });
});
