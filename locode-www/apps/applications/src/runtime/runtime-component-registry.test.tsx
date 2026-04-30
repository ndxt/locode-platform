import { describe, expect, it } from 'vitest';
import type { PageSchema } from '@shenbi/schema';
import { collectRuntimeComponentNames, createRuntimeResolver } from './runtime-component-registry';

describe('runtime component registry', () => {
  it('collects only components used by the runtime page schema', () => {
    const schema: PageSchema = {
      id: 'page-1',
      name: '运行页面',
      body: [
        {
          component: 'Container',
          children: [
            { component: 'Typography.Title', props: { level: 4 }, children: '标题' },
            {
              component: 'Form',
              children: [
                {
                  component: 'Form.Item',
                  props: { name: 'status' },
                  children: [{ component: 'Select', props: { options: [] } }],
                },
              ],
            },
            {
              component: 'Table',
              props: {
                columns: [
                  {
                    title: '状态',
                    dataIndex: 'status',
                    render: {
                      component: 'Tag',
                      children: '启用',
                    },
                  },
                ],
              },
            },
          ],
        },
      ],
    };

    const componentNames = collectRuntimeComponentNames(schema);
    const resolver = createRuntimeResolver(schema);

    expect(componentNames).toEqual(
      new Set(['Container', 'Typography.Title', 'Form', 'Form.Item', 'Select', 'Table', 'Tag']),
    );
    expect(resolver.has('Table')).toBe(true);
    expect(resolver.has('Select')).toBe(true);
    expect(resolver.has('Typography.Title')).toBe(true);
    expect(resolver.has('Tag')).toBe(true);
    expect(resolver.has('DatePicker')).toBe(false);
  });

  it('registers compound date picker and chart components used by schema', () => {
    const schema: PageSchema = {
      id: 'page-compound',
      body: [
        {
          component: 'Container',
          children: [
            { component: 'DatePicker.RangePicker', props: {} },
            {
              component: 'Chart.Line',
              props: {
                data: [],
                xField: 'date',
                yField: 'value',
              },
            },
          ],
        },
      ],
    };

    const resolver = createRuntimeResolver(schema);

    expect(resolver.has('DatePicker.RangePicker')).toBe(true);
    expect(resolver.has('DatePicker')).toBe(true);
    expect(resolver.has('Chart.Line')).toBe(true);
  });
});
