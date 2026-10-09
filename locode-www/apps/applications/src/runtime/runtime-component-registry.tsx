import {
  ApplicationOutlet,
  ApplicationMenu,
  ApplicationUserMenu,
  ApplicationImEntry,
  ApplicationLoginForm,
} from '@shenbi/locode-runtime-components';
import { applicationsText } from '../i18n';
import { useCurrentLocale } from '@shenbi/i18n';
import {
  forwardRef,
  lazy,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ComponentProps,
  type ComponentType,
  type LazyExoticComponent,
} from 'react';
import dayjs, { type Dayjs } from 'dayjs';
import AntdApp from 'antd/es/app';
import ConfigProvider from 'antd/es/config-provider';
import DatePicker from 'antd/es/date-picker';
import Form from 'antd/es/form';
import message from 'antd/es/message';
import notification from 'antd/es/notification';
import MobileForm from 'antd-mobile/es/components/form';
import {
  resolvePageSchemaSurface,
  type PageSchema,
  type PageSurface,
  type SchemaNode,
} from '@shenbi/schema';
import { Container, createResolver, PageEmbed } from '@shenbi/engine';
import { AntdSchemaIcon } from './AntdSchemaIcon';
import { FileUpload } from './FileUpload';
import { FileUploadRuntimeContext } from './file-upload-context';
import { AgentBubble } from './agent/AgentBubble';
import { LocodeApiClient } from '../../../locode-shell/src/locode/client';
import { LocodeFlowInstanceApi } from '../../../locode-shell/src/locode/flow-instance-resources';
import { backendFormatToFlowDocument } from '../../../../packages/editor-plugins/workflow/src/flow-backend-format';
import {
  DictionaryPicker,
  WorkflowInstanceGraph,
  UnitPicker,
  UnitUserPicker,
  UserPicker,
} from '@shenbi/locode-runtime-components';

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
const LazyTable = lazyDefault(() => import('antd/es/table'));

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

const NoopRuntimeComponent = () => null;

const lazyAntdMobileComponents: RuntimeComponentMap = {
  ActionSheet: lazyDefault(() => import('antd-mobile/es/components/action-sheet')),
  AutoCenter: lazyDefault(() => import('antd-mobile/es/components/auto-center')),
  Avatar: lazyDefault(() => import('antd-mobile/es/components/avatar')),
  Badge: lazyDefault(() => import('antd-mobile/es/components/badge')),
  Button: lazyDefault(() => import('antd-mobile/es/components/button')),
  Calendar: lazyDefault(() => import('antd-mobile/es/components/calendar')),
  CalendarPicker: lazyDefault(() => import('antd-mobile/es/components/calendar-picker')),
  CalendarPickerView: lazyDefault(() => import('antd-mobile/es/components/calendar-picker-view')),
  CapsuleTabs: lazyDefault(() => import('antd-mobile/es/components/capsule-tabs')),
  Card: lazyDefault(() => import('antd-mobile/es/components/card')),
  CascadePicker: lazyDefault(() => import('antd-mobile/es/components/cascade-picker')),
  Cascader: lazyDefault(() => import('antd-mobile/es/components/cascader')),
  CascaderView: lazyDefault(() => import('antd-mobile/es/components/cascader-view')),
  CheckList: lazyDefault(() => import('antd-mobile/es/components/check-list')),
  Checkbox: lazyDefault(() => import('antd-mobile/es/components/checkbox')),
  Collapse: lazyDefault(() => import('antd-mobile/es/components/collapse')),
  ConfigProvider: lazyDefault(() => import('antd-mobile/es/components/config-provider')),
  DatePicker: lazyDefault(() => import('antd-mobile/es/components/date-picker')),
  Dialog: lazyDefault(() => import('antd-mobile/es/components/dialog')),
  Divider: lazyDefault(() => import('antd-mobile/es/components/divider')),
  Dropdown: lazyDefault(() => import('antd-mobile/es/components/dropdown')),
  Ellipsis: lazyDefault(() => import('antd-mobile/es/components/ellipsis')),
  Empty: lazyDefault(() => import('antd-mobile/es/components/empty')),
  ErrorBlock: lazyDefault(() => import('antd-mobile/es/components/error-block')),
  FloatingBubble: lazyDefault(() => import('antd-mobile/es/components/floating-bubble')),
  FloatingPanel: lazyDefault(() => import('antd-mobile/es/components/floating-panel')),
  Footer: lazyDefault(() => import('antd-mobile/es/components/footer')),
  Form: lazyDefault(() => import('antd-mobile/es/components/form')),
  Grid: lazyDefault(() => import('antd-mobile/es/components/grid')),
  Image: lazyDefault(() => import('antd-mobile/es/components/image')),
  ImageUploader: lazyDefault(() => import('antd-mobile/es/components/image-uploader')),
  ImageViewer: lazyDefault(() => import('antd-mobile/es/components/image-viewer')),
  IndexBar: lazyDefault(() => import('antd-mobile/es/components/index-bar')),
  InfiniteScroll: lazyDefault(() => import('antd-mobile/es/components/infinite-scroll')),
  Input: lazyDefault(() => import('antd-mobile/es/components/input')),
  JumboTabs: lazyDefault(() => import('antd-mobile/es/components/jumbo-tabs')),
  List: lazyDefault(() => import('antd-mobile/es/components/list')),
  Mask: lazyDefault(() => import('antd-mobile/es/components/mask')),
  Modal: lazyDefault(() => import('antd-mobile/es/components/modal')),
  NavBar: lazyDefault(() => import('antd-mobile/es/components/nav-bar')),
  NoticeBar: lazyDefault(() => import('antd-mobile/es/components/notice-bar')),
  NumberKeyboard: lazyDefault(() => import('antd-mobile/es/components/number-keyboard')),
  PageIndicator: lazyDefault(() => import('antd-mobile/es/components/page-indicator')),
  PasscodeInput: lazyDefault(() => import('antd-mobile/es/components/passcode-input')),
  Picker: lazyDefault(() => import('antd-mobile/es/components/picker')),
  PickerView: lazyDefault(() => import('antd-mobile/es/components/picker-view')),
  Popover: lazyDefault(() => import('antd-mobile/es/components/popover')),
  Popup: lazyDefault(() => import('antd-mobile/es/components/popup')),
  ProgressBar: lazyDefault(() => import('antd-mobile/es/components/progress-bar')),
  ProgressCircle: lazyDefault(() => import('antd-mobile/es/components/progress-circle')),
  PullToRefresh: lazyDefault(() => import('antd-mobile/es/components/pull-to-refresh')),
  Radio: lazyDefault(() => import('antd-mobile/es/components/radio')),
  Rate: lazyDefault(() => import('antd-mobile/es/components/rate')),
  Result: lazyDefault(() => import('antd-mobile/es/components/result')),
  ResultPage: lazyDefault(() => import('antd-mobile/es/components/result-page')),
  SafeArea: lazyDefault(() => import('antd-mobile/es/components/safe-area')),
  SearchBar: lazyDefault(() => import('antd-mobile/es/components/search-bar')),
  Segmented: lazyDefault(() => import('antd-mobile/es/components/segmented')),
  Selector: lazyDefault(() => import('antd-mobile/es/components/selector')),
  SideBar: lazyDefault(() => import('antd-mobile/es/components/side-bar')),
  Skeleton: lazyDefault(() => import('antd-mobile/es/components/skeleton')),
  Slider: lazyDefault(() => import('antd-mobile/es/components/slider')),
  Space: lazyDefault(() => import('antd-mobile/es/components/space')),
  Stepper: lazyDefault(() => import('antd-mobile/es/components/stepper')),
  Steps: lazyDefault(() => import('antd-mobile/es/components/steps')),
  SwipeAction: lazyDefault(() => import('antd-mobile/es/components/swipe-action')),
  Swiper: lazyDefault(() => import('antd-mobile/es/components/swiper')),
  Switch: lazyDefault(() => import('antd-mobile/es/components/switch')),
  TabBar: lazyDefault(() => import('antd-mobile/es/components/tab-bar')),
  Tabs: lazyDefault(() => import('antd-mobile/es/components/tabs')),
  Tag: lazyDefault(() => import('antd-mobile/es/components/tag')),
  TextArea: lazyDefault(() => import('antd-mobile/es/components/text-area')),
  TreeSelect: lazyDefault(() => import('antd-mobile/es/components/tree-select')),
  VirtualInput: lazyDefault(() => import('antd-mobile/es/components/virtual-input')),
  WaterMark: lazyDefault(() => import('antd-mobile/es/components/water-mark')),
};

const mobileCompoundLazyComponents: RuntimeComponentMap = {
  'CapsuleTabs.Tab': lazyDefault(() =>
    import('antd-mobile/es/components/capsule-tabs').then((module) => ({
      default: module.default.Tab as ComponentType<any>,
    })),
  ),
  'CheckList.Item': lazyDefault(() =>
    import('antd-mobile/es/components/check-list').then((module) => ({
      default: module.default.Item as ComponentType<any>,
    })),
  ),
  'Checkbox.Group': lazyDefault(() =>
    import('antd-mobile/es/components/checkbox').then((module) => ({
      default: module.default.Group as ComponentType<any>,
    })),
  ),
  'Collapse.Panel': lazyDefault(() =>
    import('antd-mobile/es/components/collapse').then((module) => ({
      default: module.default.Panel as ComponentType<any>,
    })),
  ),
  'Dropdown.Item': lazyDefault(() =>
    import('antd-mobile/es/components/dropdown').then((module) => ({
      default: module.default.Item as ComponentType<any>,
    })),
  ),
  'Form.Header': lazyDefault(() =>
    import('antd-mobile/es/components/form').then((module) => ({
      default: module.default.Header as ComponentType<any>,
    })),
  ),
  'Form.Item': lazyDefault(() =>
    import('antd-mobile/es/components/form').then((module) => ({
      default: module.default.Item as ComponentType<any>,
    })),
  ),
  'Grid.Item': lazyDefault(() =>
    import('antd-mobile/es/components/grid').then((module) => ({
      default: module.default.Item as ComponentType<any>,
    })),
  ),
  'ImageViewer.Multi': lazyDefault(() =>
    import('antd-mobile/es/components/image-viewer').then((module) => ({
      default: module.default.Multi as ComponentType<any>,
    })),
  ),
  'IndexBar.Panel': lazyDefault(() =>
    import('antd-mobile/es/components/index-bar').then((module) => ({
      default: module.default.Panel as ComponentType<any>,
    })),
  ),
  'JumboTabs.Tab': lazyDefault(() =>
    import('antd-mobile/es/components/jumbo-tabs').then((module) => ({
      default: module.default.Tab as ComponentType<any>,
    })),
  ),
  'List.Item': lazyDefault(() =>
    import('antd-mobile/es/components/list').then((module) => ({
      default: module.default.Item as ComponentType<any>,
    })),
  ),
  'Radio.Group': lazyDefault(() =>
    import('antd-mobile/es/components/radio').then((module) => ({
      default: module.default.Group as ComponentType<any>,
    })),
  ),
  'ResultPage.Card': lazyDefault(() =>
    import('antd-mobile/es/components/result-page').then((module) => ({
      default: module.default.Card as ComponentType<any>,
    })),
  ),
  'SideBar.Item': lazyDefault(() =>
    import('antd-mobile/es/components/side-bar').then((module) => ({
      default: module.default.Item as ComponentType<any>,
    })),
  ),
  'Steps.Step': lazyDefault(() =>
    import('antd-mobile/es/components/steps').then((module) => ({
      default: module.default.Step as ComponentType<any>,
    })),
  ),
  'Swiper.Item': lazyDefault(() =>
    import('antd-mobile/es/components/swiper').then((module) => ({
      default: module.default.Item as ComponentType<any>,
    })),
  ),
  'TabBar.Item': lazyDefault(() =>
    import('antd-mobile/es/components/tab-bar').then((module) => ({
      default: module.default.Item as ComponentType<any>,
    })),
  ),
  'Tabs.Tab': lazyDefault(() =>
    import('antd-mobile/es/components/tabs').then((module) => ({
      default: module.default.Tab as ComponentType<any>,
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

const SafeMobileForm = forwardRef(function SafeMobileForm(props: any, ref: any) {
  return <MobileForm {...props} ref={ref} />;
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

export function normalizeRuntimeTableLoading(value: unknown): unknown {
  if (value === true) {
    return {
      spinning: true,
      tip: applicationsText('loadingData'),
      size: 'large',
    };
  }
  if (value === null) {
    return false;
  }
  if (value === false || value === undefined) {
    return value;
  }
  if (isRecord(value)) {
    return {
      ...value,
      spinning: value.spinning ?? true,
      tip: value.tip ?? applicationsText('loadingData'),
      size: value.size ?? 'large',
    };
  }
  return value;
}

function normalizeRuntimeTableProps(props: Record<string, unknown>): Record<string, unknown> {
  if (!('loading' in props)) {
    return props;
  }
  return {
    ...props,
    loading: normalizeRuntimeTableLoading(props.loading),
  };
}

const SafeTable = forwardRef(function SafeTable(props: any, ref: any) {
  return <LazyTable {...normalizeRuntimeTableProps(props)} ref={ref} />;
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
  return <DatePicker {...nextProps} ref={ref} />;
});

const SafeRangePicker = forwardRef(function SafeRangePicker(props: any, ref: any) {
  const nextProps = { ...props };
  for (const key of ['value', 'defaultValue', 'pickerValue', 'defaultPickerValue']) {
    if (key in nextProps) nextProps[key] = normalizeRuntimeRangePickerValue(nextProps[key]);
  }
  for (const key of ['minDate', 'maxDate']) {
    if (key in nextProps) nextProps[key] = normalizeRuntimeDatePickerValue(nextProps[key]);
  }
  return <DatePicker.RangePicker {...nextProps} ref={ref} />;
});

Object.assign(SafeForm, Form);
Object.assign(SafeMobileForm, MobileForm);

function RuntimeWorkflowInstanceGraph({
  data,
  flowInstId,
  flowCode,
  ...props
}: ComponentProps<typeof WorkflowInstanceGraph> & {
  flowInstId?: string;
  flowCode?: string;
}) {
  useCurrentLocale();
  const runtimeContext = useContext(FileUploadRuntimeContext);
  const [loadedData, setLoadedData] = useState<unknown>();
  const [loadError, setLoadError] = useState<string>();
  const api = useMemo(
    () => new LocodeFlowInstanceApi(new LocodeApiClient(runtimeContext.apiPrefix)),
    [runtimeContext.apiPrefix],
  );

  useEffect(() => {
    if (data != null || !flowInstId?.trim()) {
      setLoadedData(undefined);
      setLoadError(undefined);
      return;
    }
    let cancelled = false;
    setLoadedData(undefined);
    setLoadError(undefined);
    void api
      .getInstanceGraph({ flowInstId: flowInstId.trim(), flowCode: flowCode?.trim() })
      .then((result) => {
        if (cancelled) return;
        const runtimeNodes = [
          ...(Array.isArray(result.nodeRecords) ? result.nodeRecords : []),
          ...(Array.isArray(result.nodeViews) ? result.nodeViews : []),
          ...((result.viewFlowInst as { nodes?: unknown[] } | undefined)?.nodes ?? []),
        ];
        const sourceFlow = result.flow;
        const backendFlow =
          sourceFlow && typeof sourceFlow === 'object' && !Array.isArray(sourceFlow)
            ? (sourceFlow as Record<string, unknown>)
            : undefined;
        // The native instance endpoint returns its bound formal version as nodeList/transList.
        // Already-normalized documents remain unchanged; never replace it with the latest draft.
        const flow =
          backendFlow && !Array.isArray(backendFlow.nodes) && Array.isArray(backendFlow.nodeList)
            ? backendFormatToFlowDocument(
                sourceFlow,
                result.flowCode ?? flowCode ?? '',
                typeof result.flowInst?.flowOptName === 'string' ? result.flowInst.flowOptName : '',
              )
            : sourceFlow;
        setLoadedData({ ...result, flow, nodes: runtimeNodes });
      })
      .catch((error) => {
        if (!cancelled) {
          setLoadError(
            error instanceof Error
              ? error.message
              : applicationsText('theWorkflowInstanceGraphFailedToLoad'),
          );
        }
      });
    return () => {
      cancelled = true;
    };
  }, [api, data, flowCode, flowInstId]);

  return (
    <WorkflowInstanceGraph
      {...props}
      data={
        data ??
        loadedData ??
        (loadError ? { flow: { nodes: [], edges: [] }, error: loadError } : undefined)
      }
      emptyText={
        loadError ||
        props.emptyText ||
        (flowInstId
          ? applicationsText('loadingWorkflowGraph')
          : applicationsText('noWorkflowGraphData'))
      }
    />
  );
}

const staticRuntimeComponents: RuntimeComponentMap = {
  App: AntdApp,
  ConfigProvider,
  Container,
  Icon: AntdSchemaIcon,
  Form: SafeForm as ComponentType<any>,
  'Form.Item': Form.Item,
  'Form.List': Form.List,
  PageEmbed,
  FileUpload,
  UserPicker,
  UnitPicker,
  DictionaryPicker,
  UnitUserPicker,
  AgentBubble,
  ApplicationOutlet,
  ApplicationMenu,
  ApplicationUserMenu,
  ApplicationImEntry,
  ApplicationLoginForm,
  WorkflowInstanceGraph: RuntimeWorkflowInstanceGraph,
  Select: SafeSelect as ComponentType<any>,
  Table: SafeTable as ComponentType<any>,
  DatePicker: SafeDatePicker as ComponentType<any>,
  'DatePicker.RangePicker': SafeRangePicker as ComponentType<any>,
};

const mobileStaticRuntimeComponents: RuntimeComponentMap = {
  Container,
  Form: SafeMobileForm as ComponentType<any>,
  'Form.Header': MobileForm.Header,
  'Form.Item': MobileForm.Item,
  Icon: AntdSchemaIcon,
  PageEmbed,
  DictionaryPicker,
  UserPicker,
  UnitPicker,
  UnitUserPicker,
  Toast: NoopRuntimeComponent,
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

function createAllMobileRuntimeComponents(): RuntimeComponentMap {
  return {
    ...lazyAntdMobileComponents,
    ...mobileCompoundLazyComponents,
    ...mobileStaticRuntimeComponents,
  };
}

function getRuntimeComponent(name: string, surface: PageSurface): RuntimeComponent | undefined {
  if (surface === 'mobile') {
    return (
      mobileStaticRuntimeComponents[name] ??
      mobileCompoundLazyComponents[name] ??
      lazyAntdMobileComponents[name]
    );
  }
  return staticRuntimeComponents[name] ?? compoundLazyComponents[name] ?? lazyAntdComponents[name];
}

export function createRuntimeResolver(schema: PageSchema, surface?: PageSurface | undefined) {
  const runtimeSurface = resolvePageSchemaSurface(schema, surface);
  const componentNames = includeRequiredCompounds(collectRuntimeComponentNames(schema));
  const components: RuntimeComponentMap =
    runtimeSurface === 'mobile' ? createAllMobileRuntimeComponents() : createAllRuntimeComponents();

  for (const name of componentNames) {
    const component = getRuntimeComponent(name, runtimeSurface);
    if (component) {
      components[name] = component;
    }
  }

  return createResolver(components as Record<string, ComponentType<any>>);
}
