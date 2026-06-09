import {
  COMPONENT_CONTRACT_V1_VERSION,
  contractPropsToRecord,
  defineContractProps,
  type ComponentContract,
  type ContractProp,
} from '../../../types/contract';

const cssSizeProp = (description: string): ContractProp => ({
  type: 'string',
  allowExpression: true,
  description,
});

const pickerHeightProp = cssSizeProp('整体高度，对应 --height');
const pickerHeaderButtonFontSizeProp = cssSizeProp(
  '确定和取消按钮字号，对应 --header-button-font-size',
);
const pickerItemFontSizeProp = cssSizeProp('选择项字号，对应 --item-font-size');
const pickerItemHeightProp = cssSizeProp('选择项高度，对应 --item-height');
const pickerTitleFontSizeProp = cssSizeProp('标题字号，对应 --title-font-size');

const precisionOptions = [
  'year',
  'month',
  'day',
  'hour',
  'minute',
  'second',
  'week',
  'week-day',
  'quarter',
];

const pickerPopupSetterGroups = [
  { key: 'basic', label: '基础', category: 'data', icon: 'Box', defaultOpen: true, order: 10 },
  { key: 'popup', label: '弹层', category: 'interaction', icon: 'PanelBottom', order: 20 },
  { key: 'appearance', label: '外观', category: 'style', icon: 'Palette', order: 30 },
  { key: 'advanced', label: '高级能力', category: 'advanced', icon: 'Shield', order: 40 },
] satisfies ComponentContract['setterGroups'];

const pickerViewSetterGroups = [
  { key: 'basic', label: '基础', category: 'data', icon: 'Box', defaultOpen: true, order: 10 },
  { key: 'state', label: '状态', category: 'interaction', icon: 'MousePointer2', order: 20 },
  { key: 'appearance', label: '外观', category: 'style', icon: 'Palette', order: 30 },
  { key: 'advanced', label: '高级能力', category: 'advanced', icon: 'Shield', order: 40 },
] satisfies ComponentContract['setterGroups'];

const pickerPopupStyleShape = {
  '--header-button-font-size': pickerHeaderButtonFontSizeProp,
  '--item-font-size': pickerItemFontSizeProp,
  '--item-height': pickerItemHeightProp,
  '--title-font-size': pickerTitleFontSizeProp,
};

const pickerPopupStyleSetter = {
  type: 'object' as const,
  layout: 'compactObject' as const,
  columns: [
    { key: '--header-button-font-size', label: '按钮字号', prop: pickerHeaderButtonFontSizeProp },
    { key: '--item-font-size', label: '选项字号', prop: pickerItemFontSizeProp },
    { key: '--item-height', label: '选项高度', prop: pickerItemHeightProp },
    { key: '--title-font-size', label: '标题字号', prop: pickerTitleFontSizeProp },
  ],
};

const pickerViewStyleShape = {
  '--height': pickerHeightProp,
  '--item-font-size': pickerItemFontSizeProp,
  '--item-height': pickerItemHeightProp,
};

const pickerViewStyleSetter = {
  type: 'object' as const,
  layout: 'compactObject' as const,
  columns: [
    { key: '--height', label: '高度', prop: pickerHeightProp },
    { key: '--item-font-size', label: '选项字号', prop: pickerItemFontSizeProp },
    { key: '--item-height', label: '选项高度', prop: pickerItemHeightProp },
  ],
};

const cascaderViewStyleShape = {
  '--height': pickerHeightProp,
};

export const mobilePickerContract: ComponentContract = {
  componentType: 'Picker',
  runtimeType: 'antdMobile.Picker',
  category: 'data-entry',
  icon: 'ListFilter',
  version: COMPONENT_CONTRACT_V1_VERSION,
  description: '滚轮式选择一个或多个选项。',
  usageScenario: '选项较多且适合移动端滚动选择时使用。',
  setterGroups: pickerPopupSetterGroups,
  props: defineContractProps({
    columns: {
      type: 'array',
      required: true,
      default: [],
      allowExpression: true,
      description: '配置每一列的选项',
      setterGroup: 'basic',
      setter: 'json',
    },
    value: {
      type: 'array',
      allowExpression: true,
      description: '选中项',
      setterGroup: 'basic',
      setter: 'json',
    },
    defaultValue: {
      type: 'array',
      default: [],
      allowExpression: true,
      description: '默认选中项',
      setterGroup: 'basic',
      setter: 'json',
    },
    visible: {
      type: 'boolean',
      default: false,
      allowExpression: true,
      description: '是否显示选择器',
      setterGroup: 'popup',
    },
    title: {
      type: 'any',
      allowExpression: true,
      description: '标题',
      setterGroup: 'popup',
      setter: 'text',
    },
    cancelText: {
      type: 'any',
      default: '取消',
      allowExpression: true,
      description: '取消按钮文字',
      setterGroup: 'popup',
      setter: 'text',
    },
    confirmText: {
      type: 'any',
      default: '确定',
      allowExpression: true,
      description: '确定按钮文字',
      setterGroup: 'popup',
      setter: 'text',
    },
    closeOnMaskClick: {
      type: 'boolean',
      default: true,
      allowExpression: true,
      description: '点击背景蒙层后是否关闭',
      setterGroup: 'popup',
    },
    destroyOnClose: {
      type: 'boolean',
      default: false,
      allowExpression: true,
      description: '不可见时是否销毁 DOM 结构',
      setterGroup: 'popup',
    },
    forceRender: {
      type: 'boolean',
      default: false,
      allowExpression: true,
      description: '是否强制渲染内容',
      setterGroup: 'popup',
    },
    mouseWheel: {
      type: 'boolean',
      default: false,
      allowExpression: true,
      description: '是否允许鼠标滚轮选择',
      setterGroup: 'basic',
    },
    loading: {
      type: 'boolean',
      default: false,
      allowExpression: true,
      description: '是否处于加载状态',
      setterGroup: 'basic',
    },
    loadingContent: {
      type: 'SchemaNode',
      allowExpression: true,
      description: '加载状态下展示的内容',
      setterGroup: 'basic',
    },
    renderLabel: {
      type: 'function',
      allowExpression: true,
      description: '自定义渲染每列展示的内容',
      setterGroup: 'advanced',
      setter: 'expression',
    },
    popupClassName: {
      type: 'string',
      allowExpression: true,
      description: 'Popup 弹层容器类名',
      setterGroup: 'advanced',
    },
    popupStyle: {
      type: 'object',
      allowExpression: true,
      description: 'Popup 弹层容器样式',
      setterGroup: 'advanced',
      setter: 'json',
    },
    style: {
      type: 'object',
      shape: pickerPopupStyleShape,
      allowExpression: true,
      description: '根节点样式对象，支持 Picker CSS 变量',
      setterGroup: 'appearance',
      setter: pickerPopupStyleSetter,
    },
  }),
  events: {
    onConfirm: {
      description: '确认时触发',
      params: [
        { name: 'value', type: 'PickerValue[]' },
        { name: 'extend', type: 'PickerValueExtend' },
      ],
    },
    onSelect: {
      description: '选项改变时触发',
      params: [
        { name: 'value', type: 'PickerValue[]' },
        { name: 'extend', type: 'PickerValueExtend' },
      ],
    },
    onCancel: { description: '取消时触发', params: [] },
    onClose: { description: '确认和取消时都会触发关闭事件', params: [] },
  },
  slots: {},
  children: {
    type: 'none',
    description: 'Picker children 是运行时渲染函数；PageSchema 不使用普通 children 承载文本',
  },
};

export const mobileCascadePickerContract: ComponentContract = {
  ...mobilePickerContract,
  componentType: 'CascadePicker',
  runtimeType: 'antdMobile.CascadePicker',
  description: 'Picker 系列中的级联选择弹层。',
  usageScenario: '层级选项需要在滚轮弹层中逐列选择时使用。',
  props: defineContractProps({
    ...contractPropsToRecord(mobilePickerContract.props),
    options: {
      type: 'array',
      required: true,
      default: [],
      allowExpression: true,
      description: '树形选项数据',
      setterGroup: 'basic',
      setter: 'json',
    },
  }),
};

export const mobileDatePickerContract: ComponentContract = {
  componentType: 'DatePicker',
  runtimeType: 'antdMobile.DatePicker',
  category: 'data-entry',
  icon: 'CalendarDays',
  version: COMPONENT_CONTRACT_V1_VERSION,
  description: 'Picker 系列中的日期时间选择弹层。',
  usageScenario: '日期、时间、月份、季度等时间值需要移动端滚轮选择时使用。',
  setterGroups: pickerPopupSetterGroups,
  props: defineContractProps({
    value: {
      type: 'any',
      allowExpression: true,
      description: '选中值',
      setterGroup: 'basic',
    },
    defaultValue: {
      type: 'any',
      allowExpression: true,
      description: '默认选中值',
      setterGroup: 'basic',
    },
    min: {
      type: 'any',
      allowExpression: true,
      description: '最小值，默认十年前',
      setterGroup: 'basic',
    },
    max: {
      type: 'any',
      allowExpression: true,
      description: '最大值，默认十年后',
      setterGroup: 'basic',
    },
    precision: {
      type: 'enum',
      enum: precisionOptions,
      default: 'day',
      allowExpression: true,
      description: '选择精度',
      setterGroup: 'basic',
    },
    visible: {
      type: 'boolean',
      default: false,
      allowExpression: true,
      description: '是否显示日期选择器',
      setterGroup: 'popup',
    },
    title: {
      type: 'any',
      allowExpression: true,
      description: '标题',
      setterGroup: 'popup',
      setter: 'text',
    },
    mouseWheel: {
      type: 'boolean',
      default: false,
      allowExpression: true,
      description: '是否允许鼠标滚轮选择',
      setterGroup: 'basic',
    },
    destroyOnClose: {
      type: 'boolean',
      default: false,
      allowExpression: true,
      description: '不可见时是否销毁 DOM 结构',
      setterGroup: 'popup',
    },
    forceRender: {
      type: 'boolean',
      default: false,
      allowExpression: true,
      description: '是否强制渲染内容',
      setterGroup: 'popup',
    },
    tillNow: {
      type: 'boolean',
      allowExpression: true,
      description: '是否展示“至今”',
      setterGroup: 'basic',
    },
    filter: {
      type: 'function',
      allowExpression: true,
      description: '过滤可供选择的时间',
      setterGroup: 'advanced',
      setter: 'expression',
    },
    renderLabel: {
      type: 'function',
      allowExpression: true,
      description: '自定义渲染每列展示的内容',
      setterGroup: 'advanced',
      setter: 'expression',
    },
    style: {
      type: 'object',
      shape: pickerPopupStyleShape,
      allowExpression: true,
      description: '根节点样式对象，支持 DatePicker CSS 变量',
      setterGroup: 'appearance',
      setter: pickerPopupStyleSetter,
    },
  }),
  events: {
    onConfirm: {
      description: '确认时触发',
      params: [{ name: 'value', type: 'PickerDate' }],
    },
    onSelect: {
      description: '选项改变时触发',
      params: [{ name: 'value', type: 'PickerDate' }],
    },
  },
  slots: {},
  children: { type: 'mixed', description: '所选项渲染内容，可配置函数或展示节点' },
};

export const mobilePickerViewContract: ComponentContract = {
  componentType: 'PickerView',
  runtimeType: 'antdMobile.PickerView',
  category: 'data-entry',
  icon: 'PanelBottom',
  version: COMPONENT_CONTRACT_V1_VERSION,
  description: '直接嵌入页面的滚轮选择视图。',
  usageScenario: '需要在页面内长期展示选择器，不使用弹层时使用。',
  setterGroups: pickerViewSetterGroups,
  props: defineContractProps({
    columns: {
      type: 'array',
      required: true,
      default: [],
      allowExpression: true,
      description: '配置每一列的选项',
      setterGroup: 'basic',
      setter: 'json',
    },
    value: {
      type: 'array',
      allowExpression: true,
      description: '选中项',
      setterGroup: 'basic',
      setter: 'json',
    },
    defaultValue: {
      type: 'array',
      default: [],
      allowExpression: true,
      description: '默认选中项',
      setterGroup: 'basic',
      setter: 'json',
    },
    mouseWheel: {
      type: 'boolean',
      default: false,
      allowExpression: true,
      description: '是否允许鼠标滚轮选择',
      setterGroup: 'basic',
    },
    loading: {
      type: 'boolean',
      default: false,
      allowExpression: true,
      description: '是否处于加载状态',
      setterGroup: 'state',
    },
    loadingContent: {
      type: 'SchemaNode',
      allowExpression: true,
      description: '加载状态下展示的内容',
      setterGroup: 'state',
    },
    renderLabel: {
      type: 'function',
      allowExpression: true,
      description: '自定义渲染每列展示的内容',
      setterGroup: 'advanced',
      setter: 'expression',
    },
    style: {
      type: 'object',
      shape: pickerViewStyleShape,
      allowExpression: true,
      description: '根节点样式对象，支持 PickerView CSS 变量',
      setterGroup: 'appearance',
      setter: pickerViewStyleSetter,
    },
  }),
  events: {
    onChange: {
      description: '选项改变时触发',
      params: [
        { name: 'value', type: 'PickerValue[]' },
        { name: 'extend', type: 'PickerValueExtend' },
      ],
    },
  },
  slots: {},
  children: { type: 'none', description: 'PickerView 由 columns 渲染' },
};

export const mobileCascaderViewContract: ComponentContract = {
  componentType: 'CascaderView',
  runtimeType: 'antdMobile.CascaderView',
  category: 'data-entry',
  icon: 'GitFork',
  version: COMPONENT_CONTRACT_V1_VERSION,
  description: '直接嵌入页面的级联选择视图。',
  usageScenario: '不需要弹层，页面内固定展示层级选择器时使用。',
  setterGroups: pickerViewSetterGroups,
  props: defineContractProps({
    options: {
      type: 'array',
      required: true,
      default: [],
      allowExpression: true,
      description: '级联数据',
      setterGroup: 'basic',
      setter: 'json',
    },
    value: {
      type: 'array',
      allowExpression: true,
      description: '选中项',
      setterGroup: 'basic',
      setter: 'json',
    },
    defaultValue: {
      type: 'array',
      default: [],
      allowExpression: true,
      description: '默认选中项',
      setterGroup: 'basic',
      setter: 'json',
    },
    placeholder: {
      type: 'any',
      default: '请选择',
      allowExpression: true,
      description: '未选中时的提示文案，支持 string 或函数',
      setterGroup: 'basic',
      setter: 'json',
    },
    loading: {
      type: 'boolean',
      default: false,
      allowExpression: true,
      description: '是否开启骨架屏',
      setterGroup: 'state',
    },
    fieldNames: {
      type: 'object',
      allowExpression: true,
      description: '自定义 options 中 label/value/disabled/children 字段',
      setterGroup: 'advanced',
      setter: 'json',
    },
    activeIcon: {
      type: 'SchemaNode',
      allowExpression: true,
      description: '选中图标',
      setterGroup: 'appearance',
    },
    optionRender: {
      type: 'function',
      allowExpression: true,
      description: '自定义选项渲染函数',
      setterGroup: 'advanced',
      setter: 'expression',
    },
    style: {
      type: 'object',
      shape: cascaderViewStyleShape,
      allowExpression: true,
      description: '根节点样式对象，支持 CascaderView CSS 变量',
      setterGroup: 'appearance',
      setter: {
        type: 'object',
        layout: 'compactObject',
        columns: [{ key: '--height', label: '高度', prop: pickerHeightProp }],
      },
    },
  }),
  events: {
    onChange: {
      description: '选项改变时触发',
      params: [
        { name: 'value', type: 'CascaderValue[]' },
        { name: 'extend', type: 'CascaderValueExtend' },
      ],
    },
    onTabsChange: {
      description: '切换面板时触发',
      params: [{ name: 'index', type: 'number' }],
    },
  },
  slots: {},
  children: { type: 'none', description: 'CascaderView 由 options 渲染' },
};

export const mobileCascaderContract: ComponentContract = {
  componentType: 'Cascader',
  runtimeType: 'antdMobile.Cascader',
  category: 'data-entry',
  icon: 'GitFork',
  version: COMPONENT_CONTRACT_V1_VERSION,
  description: '以弹层形式完成层级数据选择。',
  usageScenario: '地区、组织、分类等层级选项需要逐级选择时使用。',
  setterGroups: pickerPopupSetterGroups,
  props: defineContractProps({
    ...contractPropsToRecord(mobileCascaderViewContract.props),
    visible: {
      type: 'boolean',
      default: false,
      allowExpression: true,
      description: '是否显示级联选择',
      setterGroup: 'popup',
    },
    title: {
      type: 'any',
      allowExpression: true,
      description: '标题',
      setterGroup: 'popup',
      setter: 'text',
    },
    cancelText: {
      type: 'any',
      default: '取消',
      allowExpression: true,
      description: '取消按钮文字',
      setterGroup: 'popup',
      setter: 'text',
    },
    confirmText: {
      type: 'any',
      default: '确定',
      allowExpression: true,
      description: '确定按钮文字',
      setterGroup: 'popup',
      setter: 'text',
    },
    destroyOnClose: {
      type: 'boolean',
      default: true,
      allowExpression: true,
      description: '不可见时是否销毁 DOM 结构',
      setterGroup: 'popup',
    },
    forceRender: {
      type: 'boolean',
      default: false,
      allowExpression: true,
      description: '是否强制渲染内容',
      setterGroup: 'popup',
    },
  }),
  events: {
    onConfirm: {
      description: '确认时触发',
      params: [
        { name: 'value', type: 'CascaderValue[]' },
        { name: 'extend', type: 'CascaderValueExtend' },
      ],
    },
    onSelect: {
      description: '选项改变时触发',
      params: [
        { name: 'value', type: 'CascaderValue[]' },
        { name: 'extend', type: 'CascaderValueExtend' },
      ],
    },
    onTabsChange: {
      description: '切换面板时触发',
      params: [{ name: 'index', type: 'number' }],
    },
    onCancel: { description: '取消时触发', params: [] },
    onClose: { description: '确认和取消时都会触发关闭事件', params: [] },
  },
  slots: {},
  children: { type: 'mixed', description: '所选项渲染内容，可配置函数或展示节点' },
};
