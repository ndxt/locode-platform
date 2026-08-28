import { describe, expect, it } from 'vitest';
import { builtinContracts, mobileBuiltinContracts, type PageSchema } from '@shenbi/schema';
import {
  collectRuntimeComponentNames,
  createRuntimeResolver,
  normalizeRuntimeDatePickerValue,
  normalizeRuntimeRangePickerValue,
  normalizeRuntimeTableLoading,
} from './runtime-component-registry';

describe('runtime component registry', () => {
  it('collects components used by the runtime page schema and creates a contract-wide resolver', () => {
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
    expect(resolver.has('DatePicker')).toBe(true);
    expect(resolver.has('Descriptions')).toBe(true);
    expect(resolver.has('Row')).toBe(true);
    expect(resolver.has('Icon')).toBe(true);
    expect(resolver.has('FileUpload')).toBe(true);
    expect(resolver.has('UserPicker')).toBe(true);
    expect(resolver.has('UnitPicker')).toBe(true);
    expect(resolver.has('DictionaryPicker')).toBe(true);
    expect(resolver.has('UnitUserPicker')).toBe(true);
    expect(resolver.has('AgentBubble')).toBe(true);
    expect(resolver.has('WorkflowInstanceGraph')).toBe(true);
  });

  it('registers all platform pickers for mobile schemas', () => {
    const resolver = createRuntimeResolver({ id: 'mobile-page', body: [] }, 'mobile');
    expect(resolver.has('DictionaryPicker')).toBe(true);
    expect(resolver.has('UserPicker')).toBe(true);
    expect(resolver.has('UnitPicker')).toBe(true);
    expect(resolver.has('UnitUserPicker')).toBe(true);
  });

  it('registers AgentBubble when a runtime page uses it', () => {
    const resolver = createRuntimeResolver({
      id: 'agent-page',
      body: [
        {
          component: 'AgentBubble',
          props: {
            agentProfileId: 'support-agent',
          },
        },
      ],
    });

    expect(resolver.has('AgentBubble')).toBe(true);
    expect(resolver.resolve('AgentBubble')).toBeTypeOf('function');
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

  it('registers compound components declared by page contracts', () => {
    const resolver = createRuntimeResolver({
      id: 'page-empty',
      body: [],
    });

    expect(resolver.has('Descriptions.Item')).toBe(true);
    expect(resolver.has('Space.Compact')).toBe(true);
    expect(resolver.has('Timeline.Item')).toBe(true);
    expect(resolver.has('Upload.Dragger')).toBe(true);
  });

  it('covers page component contracts in applications runtime', () => {
    const resolver = createRuntimeResolver({
      id: 'page-empty',
      body: [],
    });
    const missing = builtinContracts
      .map((contract) => contract.componentType)
      .filter((componentType) => componentType !== 'Model' && !resolver.has(componentType));

    expect(missing).toEqual([]);
  });

  it('uses Ant Design Mobile components for mobile page schemas', () => {
    const pageResolver = createRuntimeResolver({
      id: 'page-empty',
      body: [{ component: 'Button' }],
    });
    const mobileResolver = createRuntimeResolver({
      id: 'mobile-empty',
      surface: 'mobile',
      viewport: { mode: 'content', widthMode: 'fixed', width: 375 },
      body: [{ component: 'Button' }],
    });

    expect(mobileResolver.has('Button')).toBe(true);
    expect(mobileResolver.has('Picker')).toBe(true);
    expect(mobileResolver.has('Popup')).toBe(true);
    expect(mobileResolver.resolve('Button')).not.toBe(pageResolver.resolve('Button'));
  });

  it('keeps mobile Form static APIs available for runtime form binding', () => {
    const resolver = createRuntimeResolver({
      id: 'mobile-form-page',
      surface: 'mobile',
      body: [
        {
          component: 'Form',
          children: [{ component: 'Form.Item', props: { name: 'userCode' } }],
        },
      ],
    });

    const FormComp = resolver.resolve('Form') as any;
    const FormItemComp = resolver.resolve('Form.Item');

    expect(typeof FormComp.useForm).toBe('function');
    expect(FormComp.Item).toBe(FormItemComp);
  });

  it('covers mobile component contracts in applications runtime', () => {
    const resolver = createRuntimeResolver({
      id: 'mobile-empty',
      surface: 'mobile',
      body: [],
    });
    const missing = mobileBuiltinContracts
      .map((contract) => contract.componentType)
      .filter((componentType) => !resolver.has(componentType));

    expect(missing).toEqual([]);
    expect(resolver.has('Container')).toBe(true);
  });

  it('normalizes date picker string values for antd runtime components', () => {
    const value = normalizeRuntimeDatePickerValue('2025-03-10') as {
      isValid: () => boolean;
      format: (template: string) => string;
    };

    expect(value.isValid()).toBe(true);
    expect(value.format('YYYY-MM-DD')).toBe('2025-03-10');
    expect(normalizeRuntimeDatePickerValue('')).toBeNull();
    expect(normalizeRuntimeDatePickerValue(null)).toBeNull();
    expect(normalizeRuntimeDatePickerValue(undefined)).toBeUndefined();
  });

  it('normalizes range picker string values for antd runtime components', () => {
    const value = normalizeRuntimeRangePickerValue(['2025-03-10', '2025-03-12']) as Array<{
      isValid: () => boolean;
      format: (template: string) => string;
    }>;

    expect(value.every((item) => item.isValid())).toBe(true);
    expect(value.map((item) => item.format('YYYY-MM-DD'))).toEqual(['2025-03-10', '2025-03-12']);
    expect(normalizeRuntimeRangePickerValue('')).toBeNull();
  });

  it('normalizes boolean table loading into a visible runtime loading state', () => {
    expect(normalizeRuntimeTableLoading(true)).toEqual({
      spinning: true,
      tip: '数据加载中...',
      size: 'large',
    });
    expect(normalizeRuntimeTableLoading(false)).toBe(false);
    expect(normalizeRuntimeTableLoading(undefined)).toBeUndefined();
    expect(normalizeRuntimeTableLoading(null)).toBe(false);
  });

  it('preserves table loading object settings and fills missing defaults', () => {
    expect(normalizeRuntimeTableLoading({ spinning: true })).toEqual({
      spinning: true,
      tip: '数据加载中...',
      size: 'large',
    });
    expect(
      normalizeRuntimeTableLoading({
        spinning: true,
        tip: undefined,
        size: undefined,
      }),
    ).toEqual({
      spinning: true,
      tip: '数据加载中...',
      size: 'large',
    });
    expect(
      normalizeRuntimeTableLoading({
        spinning: true,
        tip: '正在读取库存...',
        size: 'small',
        delay: 200,
      }),
    ).toEqual({
      spinning: true,
      tip: '正在读取库存...',
      size: 'small',
      delay: 200,
    });
  });
});
