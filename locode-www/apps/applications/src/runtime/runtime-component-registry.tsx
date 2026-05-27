import { forwardRef, lazy, type ComponentType, type LazyExoticComponent } from 'react';
import dayjs, { type Dayjs } from 'dayjs';
import AntdApp from 'antd/es/app';
import ConfigProvider from 'antd/es/config-provider';
import Form from 'antd/es/form';
import message from 'antd/es/message';
import notification from 'antd/es/notification';
import type { PageSchema, SchemaNode } from '@shenbi/schema';
import { Container, createResolver, PageEmbed } from '@shenbi/engine';
import { AntdSchemaIcon } from './AntdSchemaIcon';

export { AntdApp, ConfigProvider, Form, message, notification };

type LazyComponent = LazyExoticComponent<ComponentType<any>>;
type RuntimeComponent = ComponentType<any> | LazyComponent;
type RuntimeComponentMap = Record<string, RuntimeComponent>;

const noMotionTheme = { token: { motion: false } };

export { noMotionTheme };

function lazyDefault(loader: () => Promise<{ default: ComponentType<any> }>): LazyComponent {
  return lazy(loader);
}

const LazySelect = lazyDefault(() => import('antd/es/select'));
const LazyDatePicker = lazyDefault(() => import('antd/es/date-picker'));
const LazyRangePicker = lazyDefault(() =>
  import('antd/es/date-picker').then((module) => ({
    default: module.default.RangePicker as ComponentType<any>,
  })),
);

const lazyAntdComponents: RuntimeComponentMap = {
  Affix: lazyDefault(() => import('antd/es/affix')),
  Alert: lazyDefault(() => import('antd/es/alert')),
  Anchor: lazyDefault(() => import('antd/es/anchor')),
  AutoComplete: lazyDefault(() => import('antd/es/auto-complete')),
  Avatar: lazyDefault(() => import('antd/es/avatar')),
  BackTop: lazyDefault(() => import('antd/es/back-top')),
  Badge: lazyDefault(() => import('antd/es/badge')),
  Breadcrumb: lazyDefault(() => import('antd/es/breadcrumb')),
  Button: lazyDefault(() => import('antd/es/button')),
  Calendar: lazyDefault(() => import('antd/es/calendar')),
  Card: lazyDefault(() => import('antd/es/card')),
  Carousel: lazyDefault(() => import('antd/es/carousel')),
  Cascader: lazyDefault(() => import('antd/es/cascader')),
  Checkbox: lazyDefault(() => import('antd/es/checkbox')),
  Col: lazyDefault(() => import('antd/es/col')),
  Collapse: lazyDefault(() => import('antd/es/collapse')),
  ColorPicker: lazyDefault(() => import('antd/es/color-picker')),
  Descriptions: lazyDefault(() => import('antd/es/descriptions')),
  Divider: lazyDefault(() => import('antd/es/divider')),
  Drawer: lazyDefault(() => import('antd/es/drawer')),
  Dropdown: lazyDefault(() => import('antd/es/dropdown')),
  Empty: lazyDefault(() => import('antd/es/empty')),
  Flex: lazyDefault(() => import('antd/es/flex')),
  FloatButton: lazyDefault(() => import('antd/es/float-button')),
  Image: lazyDefault(() => import('antd/es/image')),
  Input: lazyDefault(() => import('antd/es/input')),
  InputNumber: lazyDefault(() => import('antd/es/input-number')),
  Layout: lazyDefault(() => import('antd/es/layout')),
  List: lazyDefault(() => import('antd/es/list')),
  Masonry: lazyDefault(() => import('antd/es/masonry')),
  Mentions: lazyDefault(() => import('antd/es/mentions')),
  Menu: lazyDefault(() => import('antd/es/menu')),
  Modal: lazyDefault(() => import('antd/es/modal')),
  Pagination: lazyDefault(() => import('antd/es/pagination')),
  Popconfirm: lazyDefault(() => import('antd/es/popconfirm')),
  Popover: lazyDefault(() => import('antd/es/popover')),
  Progress: lazyDefault(() => import('antd/es/progress')),
  QRCode: lazyDefault(() => import('antd/es/qr-code')),
  Radio: lazyDefault(() => import('antd/es/radio')),
  Rate: lazyDefault(() => import('antd/es/rate')),
  Result: lazyDefault(() => import('antd/es/result')),
  Row: lazyDefault(() => import('antd/es/row')),
  Segmented: lazyDefault(() => import('antd/es/segmented')),
  Skeleton: lazyDefault(() => import('antd/es/skeleton')),
  Slider: lazyDefault(() => import('antd/es/slider')),
  Space: lazyDefault(() => import('antd/es/space')),
  Splitter: lazyDefault(() => import('antd/es/splitter')),
  Spin: lazyDefault(() => import('antd/es/spin')),
  Statistic: lazyDefault(() => import('antd/es/statistic')),
  Steps: lazyDefault(() => import('antd/es/steps')),
  Switch: lazyDefault(() => import('antd/es/switch')),
  Table: lazyDefault(() => import('antd/es/table')),
  Tabs: lazyDefault(() => import('antd/es/tabs')),
  Tag: lazyDefault(() => import('antd/es/tag')),
  TimePicker: lazyDefault(() => import('antd/es/time-picker')),
  Timeline: lazyDefault(() => import('antd/es/timeline')),
  Tooltip: lazyDefault(() => import('antd/es/tooltip')),
  Tour: lazyDefault(() => import('antd/es/tour')),
  Transfer: lazyDefault(() => import('antd/es/transfer')),
  Tree: lazyDefault(() => import('antd/es/tree')),
  TreeSelect: lazyDefault(() => import('antd/es/tree-select')),
  Typography: lazyDefault(() => import('antd/es/typography')),
  Upload: lazyDefault(() => import('antd/es/upload')),
  Watermark: lazyDefault(() => import('antd/es/watermark')),
};

const compoundLazyComponents: RuntimeComponentMap = {
  'Avatar.Group': lazyDefault(() =>
    import('antd/es/avatar').then((module) => ({
      default: module.default.Group as ComponentType<any>,
    })),
  ),
  'Badge.Ribbon': lazyDefault(() =>
    import('antd/es/badge').then((module) => ({
      default: module.default.Ribbon as ComponentType<any>,
    })),
  ),
  'Checkbox.Group': lazyDefault(() =>
    import('antd/es/checkbox').then((module) => ({
      default: module.default.Group as ComponentType<any>,
    })),
  ),
  'Collapse.Panel': lazyDefault(() =>
    import('antd/es/collapse').then((module) => ({
      default: module.default.Panel as ComponentType<any>,
    })),
  ),
  'Descriptions.Item': lazyDefault(() =>
    import('antd/es/descriptions').then((module) => ({
      default: module.default.Item as ComponentType<any>,
    })),
  ),
  'FloatButton.BackTop': lazyDefault(() =>
    import('antd/es/float-button').then((module) => ({
      default: module.default.BackTop as ComponentType<any>,
    })),
  ),
  'FloatButton.Group': lazyDefault(() =>
    import('antd/es/float-button').then((module) => ({
      default: module.default.Group as ComponentType<any>,
    })),
  ),
  'Image.PreviewGroup': lazyDefault(() =>
    import('antd/es/image').then((module) => ({
      default: module.default.PreviewGroup as ComponentType<any>,
    })),
  ),
  'Input.Password': lazyDefault(() => import('antd/es/input/Password')),
  'Input.Search': lazyDefault(() => import('antd/es/input/Search')),
  'Input.TextArea': lazyDefault(() => import('antd/es/input/TextArea')),
  'Radio.Group': lazyDefault(() =>
    import('antd/es/radio').then((module) => ({
      default: module.default.Group as ComponentType<any>,
    })),
  ),
  'Skeleton.Button': lazyDefault(() =>
    import('antd/es/skeleton').then((module) => ({
      default: module.default.Button as ComponentType<any>,
    })),
  ),
  'Skeleton.Image': lazyDefault(() =>
    import('antd/es/skeleton').then((module) => ({
      default: module.default.Image as ComponentType<any>,
    })),
  ),
  'Skeleton.Input': lazyDefault(() =>
    import('antd/es/skeleton').then((module) => ({
      default: module.default.Input as ComponentType<any>,
    })),
  ),
  'Space.Compact': lazyDefault(() =>
    import('antd/es/space').then((module) => ({
      default: module.default.Compact as ComponentType<any>,
    })),
  ),
  'Splitter.Panel': lazyDefault(() =>
    import('antd/es/splitter').then((module) => ({
      default: module.default.Panel as ComponentType<any>,
    })),
  ),
  'Statistic.Countdown': lazyDefault(() =>
    import('antd/es/statistic').then((module) => ({
      default: module.default.Countdown as ComponentType<any>,
    })),
  ),
  'Tabs.TabPane': lazyDefault(() =>
    import('antd/es/tabs').then((module) => ({
      default: module.default.TabPane as ComponentType<any>,
    })),
  ),
  'Tag.CheckableTag': lazyDefault(() =>
    import('antd/es/tag').then((module) => ({
      default: module.default.CheckableTag as ComponentType<any>,
    })),
  ),
  'Timeline.Item': lazyDefault(() =>
    import('antd/es/timeline').then((module) => ({
      default: module.default.Item as ComponentType<any>,
    })),
  ),
  'Tree.DirectoryTree': lazyDefault(() =>
    import('antd/es/tree').then((module) => ({
      default: module.default.DirectoryTree as ComponentType<any>,
    })),
  ),
  'Tree.TreeNode': lazyDefault(() =>
    import('antd/es/tree').then((module) => ({
      default: module.default.TreeNode as ComponentType<any>,
    })),
  ),
  'Upload.Dragger': lazyDefault(() =>
    import('antd/es/upload').then((module) => ({
      default: module.default.Dragger as ComponentType<any>,
    })),
  ),
  'Layout.Content': lazyDefault(() =>
    import('antd/es/layout/layout').then((module) => ({ default: module.Content })),
  ),
  'Layout.Footer': lazyDefault(() =>
    import('antd/es/layout/layout').then((module) => ({ default: module.Footer })),
  ),
  'Layout.Header': lazyDefault(() =>
    import('antd/es/layout/layout').then((module) => ({ default: module.Header })),
  ),
  'Layout.Sider': lazyDefault(() => import('antd/es/layout/Sider')),
  'Typography.Link': lazyDefault(() => import('antd/es/typography/Link')),
  'Typography.Paragraph': lazyDefault(() => import('antd/es/typography/Paragraph')),
  'Typography.Text': lazyDefault(() => import('antd/es/typography/Text')),
  'Typography.Title': lazyDefault(() => import('antd/es/typography/Title')),
  'Chart.Line': lazyDefault(() =>
    import('@ant-design/charts').then((module) => ({ default: module.Line as ComponentType<any> })),
  ),
  'Chart.Column': lazyDefault(() =>
    import('@ant-design/charts').then((module) => ({
      default: module.Column as ComponentType<any>,
    })),
  ),
  'Chart.Bar': lazyDefault(() =>
    import('@ant-design/charts').then((module) => ({ default: module.Bar as ComponentType<any> })),
  ),
  'Chart.Area': lazyDefault(() =>
    import('@ant-design/charts').then((module) => ({ default: module.Area as ComponentType<any> })),
  ),
  'Chart.Pie': lazyDefault(() =>
    import('@ant-design/charts').then((module) => ({ default: module.Pie as ComponentType<any> })),
  ),
  'Chart.Gauge': lazyDefault(() =>
    import('@ant-design/charts').then((module) => ({
      default: module.Gauge as ComponentType<any>,
    })),
  ),
};

const SafeForm = forwardRef(function SafeForm(props: any, ref: any) {
  return (
    <ConfigProvider theme={noMotionTheme}>
      <Form {...props} ref={ref} />
    </ConfigProvider>
  );
});

const SafeSelect = forwardRef(function SafeSelect(props: any, ref: any) {
  const nextProps = { ...props };
  if (
    (nextProps.mode === 'multiple' || nextProps.mode === 'tags') &&
    !Array.isArray(nextProps.value)
  ) {
    nextProps.value = nextProps.value == null || nextProps.value === '' ? [] : [nextProps.value];
  }
  return <LazySelect {...nextProps} ref={ref} />;
});

function isDayjsLike(value: unknown): value is Dayjs {
  return (
    Boolean(value) && typeof value === 'object' && typeof (value as any).isValid === 'function'
  );
}

export function normalizeRuntimeDatePickerValue(value: unknown): unknown {
  if (value === undefined || value === null) return value;
  if (value === '') return null;
  if (isDayjsLike(value)) return value;
  if (typeof value === 'string' || typeof value === 'number' || value instanceof Date) {
    const parsed = dayjs(value);
    return parsed.isValid() ? parsed : null;
  }
  return value;
}

export function normalizeRuntimeRangePickerValue(value: unknown): unknown {
  if (value === undefined || value === null) return value;
  if (value === '') return null;
  if (!Array.isArray(value)) return value;
  return value.map((item) => normalizeRuntimeDatePickerValue(item));
}

const SafeDatePicker = forwardRef(function SafeDatePicker(props: any, ref: any) {
  const nextProps = { ...props };
  for (const key of [
    'value',
    'defaultValue',
    'pickerValue',
    'defaultPickerValue',
    'minDate',
    'maxDate',
  ]) {
    if (key in nextProps) nextProps[key] = normalizeRuntimeDatePickerValue(nextProps[key]);
  }
  return <LazyDatePicker {...nextProps} ref={ref} />;
});

const SafeRangePicker = forwardRef(function SafeRangePicker(props: any, ref: any) {
  const nextProps = { ...props };
  for (const key of ['value', 'defaultValue', 'pickerValue', 'defaultPickerValue']) {
    if (key in nextProps) nextProps[key] = normalizeRuntimeRangePickerValue(nextProps[key]);
  }
  for (const key of ['minDate', 'maxDate']) {
    if (key in nextProps) nextProps[key] = normalizeRuntimeDatePickerValue(nextProps[key]);
  }
  return <LazyRangePicker {...nextProps} ref={ref} />;
});

Object.assign(SafeForm, Form);

const staticRuntimeComponents: RuntimeComponentMap = {
  App: AntdApp,
  ConfigProvider,
  Container,
  Icon: AntdSchemaIcon,
  Form: SafeForm as ComponentType<any>,
  'Form.Item': Form.Item,
  'Form.List': Form.List,
  PageEmbed,
  Select: SafeSelect as ComponentType<any>,
  DatePicker: SafeDatePicker as ComponentType<any>,
  'DatePicker.RangePicker': SafeRangePicker as ComponentType<any>,
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function collectComponentsFromValue(
  value: unknown,
  output: Set<string>,
  seen: WeakSet<object>,
): void {
  if (Array.isArray(value)) {
    for (const item of value) {
      collectComponentsFromValue(item, output, seen);
    }
    return;
  }

  if (!isRecord(value)) {
    return;
  }

  if (seen.has(value)) {
    return;
  }
  seen.add(value);

  if (typeof value.component === 'string') {
    output.add(value.component);
  }

  for (const [key, child] of Object.entries(value)) {
    if (key === 'events' || key === 'eventMeta') {
      continue;
    }
    collectComponentsFromValue(child, output, seen);
  }
}

export function collectRuntimeComponentNames(schema: PageSchema): Set<string> {
  const components = new Set<string>();
  const seen = new WeakSet<object>();

  collectComponentsFromValue(schema.body, components, seen);
  collectComponentsFromValue(schema.dialogs, components, seen);
  collectComponentsFromValue(schema.templates, components, seen);

  return components;
}

function includeRequiredCompounds(componentNames: Set<string>): Set<string> {
  const names = new Set(componentNames);
  for (const name of componentNames) {
    const dotIndex = name.indexOf('.');
    if (dotIndex > 0) {
      names.add(name.slice(0, dotIndex));
    }
  }
  return names;
}

function createAllRuntimeComponents(): RuntimeComponentMap {
  return {
    ...lazyAntdComponents,
    ...compoundLazyComponents,
    ...staticRuntimeComponents,
  };
}

export function createRuntimeResolver(schema: PageSchema) {
  const componentNames = includeRequiredCompounds(collectRuntimeComponentNames(schema));
  const components: RuntimeComponentMap = createAllRuntimeComponents();

  for (const name of componentNames) {
    const component =
      staticRuntimeComponents[name] ?? compoundLazyComponents[name] ?? lazyAntdComponents[name];
    if (component) {
      components[name] = component;
    }
  }

  return createResolver(components as Record<string, ComponentType<any>>);
}
