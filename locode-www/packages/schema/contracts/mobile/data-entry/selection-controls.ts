import {
  COMPONENT_CONTRACT_V1_VERSION,
  defineContractProps,
  type ComponentContract,
  type ContractProp,
} from '../../../types/contract';

const cssSizeProp = (description: string): ContractProp => ({
  type: 'string',
  allowExpression: true,
  description,
});

const cssColorProp = (description: string): ContractProp => ({
  type: 'string',
  allowExpression: true,
  description,
  setter: 'color',
});

const checkFontSizeProp = cssSizeProp('右侧文字描述大小，对应 --font-size');
const checkGapProp = cssSizeProp('图标和文字描述间距，对应 --gap');
const checkIconSizeProp = cssSizeProp('勾选图标大小，对应 --icon-size');

const selectorBorderProp = cssSizeProp('边框样式，对应 --border');
const selectorBorderRadiusProp = cssSizeProp('选项圆角，对应 --border-radius');
const selectorCheckedBorderProp = cssSizeProp('选中边框样式，对应 --checked-border');
const selectorCheckedColorProp = cssColorProp('选中背景色，对应 --checked-color');
const selectorCheckedTextColorProp = cssColorProp('选中文字颜色，对应 --checked-text-color');
const selectorColorProp = cssColorProp('背景色，对应 --color');
const selectorPaddingProp = cssSizeProp('选项 padding，对应 --padding');
const selectorTextColorProp = cssColorProp('文字颜色，对应 --text-color');
const selectorGapProp = cssSizeProp('间距大小，对应 --gap');
const selectorGapHorizontalProp = cssSizeProp('水平间距，对应 --gap-horizontal');
const selectorGapVerticalProp = cssSizeProp('垂直间距，对应 --gap-vertical');

const rateActiveColorProp = cssColorProp('填充色，对应 --active-color');
const rateStarSizeProp = cssSizeProp('星形大小，对应 --star-size');
const rateInactiveColorProp = cssColorProp('原始填充色，对应 --inactive-color');
const rateInactiveColorHalfProp = cssColorProp('半选原始填充色，对应 --inactive-color-half');

const sliderFillColorProp = cssColorProp('填充颜色，对应 --fill-color');

const stepperActiveBorderProp = cssSizeProp('输入框 Focus 状态边框，对应 --active-border');
const stepperBorderProp = cssSizeProp('组件四周边框，对应 --border');
const stepperBorderInnerProp = cssSizeProp('组件内部边框，对应 --border-inner');
const stepperBorderRadiusProp = cssSizeProp('组件整体圆角，对应 --border-radius');
const stepperButtonBackgroundColorProp = cssColorProp(
  '左右两侧按钮背景色，对应 --button-background-color',
);
const stepperButtonFontSizeProp = cssSizeProp('左右两侧按钮文字大小，对应 --button-font-size');
const stepperButtonTextColorProp = cssColorProp('左右两侧按钮文字颜色，对应 --button-text-color');
const stepperButtonWidthProp = cssSizeProp('左右两侧按钮宽度，对应 --button-width');
const stepperHeightProp = cssSizeProp('组件整体高度，对应 --height');
const stepperInputBackgroundColorProp = cssColorProp('输入框背景色，对应 --input-background-color');
const stepperInputFontColorProp = cssColorProp('输入框文字颜色，对应 --input-font-color');
const stepperInputFontSizeProp = cssSizeProp('输入框文字大小，对应 --input-font-size');
const stepperInputWidthProp = cssSizeProp('输入框宽度，对应 --input-width');

const checkStyleSetter = {
  type: 'object' as const,
  layout: 'compactObject' as const,
  columns: [
    { key: '--icon-size', label: '图标大小', prop: checkIconSizeProp },
    { key: '--font-size', label: '字号', prop: checkFontSizeProp },
    { key: '--gap', label: '间距', prop: checkGapProp },
  ],
};

const checkStyleShape = {
  '--icon-size': checkIconSizeProp,
  '--font-size': checkFontSizeProp,
  '--gap': checkGapProp,
};

const checkSetterGroups: ComponentContract['setterGroups'] = [
  { key: 'basic', label: '基础', category: 'data', icon: 'Box', defaultOpen: true, order: 10 },
  { key: 'state', label: '状态', category: 'interaction', icon: 'MousePointer2', order: 20 },
  { key: 'appearance', label: '外观', category: 'style', icon: 'Palette', order: 30 },
  { key: 'advanced', label: '高级能力', category: 'advanced', icon: 'Shield', order: 40 },
];

const checkGroupSetterGroups: ComponentContract['setterGroups'] = [
  { key: 'basic', label: '基础', category: 'data', icon: 'Box', defaultOpen: true, order: 10 },
  { key: 'state', label: '状态', category: 'interaction', icon: 'MousePointer2', order: 20 },
];

const rateSetterGroups: ComponentContract['setterGroups'] = [
  { key: 'basic', label: '基础', category: 'data', icon: 'Box', defaultOpen: true, order: 10 },
  { key: 'state', label: '状态', category: 'interaction', icon: 'MousePointer2', order: 20 },
  { key: 'appearance', label: '外观', category: 'style', icon: 'Palette', order: 30 },
];

export const mobileCheckboxContract: ComponentContract = {
  componentType: 'Checkbox',
  runtimeType: 'antdMobile.Checkbox',
  category: 'data-entry',
  icon: 'SquareCheck',
  version: COMPONENT_CONTRACT_V1_VERSION,
  description: '复选框，用于表达多选或确认。',
  usageScenario: '用户需要从若干项中选择多个，或确认协议等布尔状态时使用。',
  setterGroups: checkSetterGroups,
  props: defineContractProps({
    value: {
      type: 'any',
      allowExpression: true,
      description: '携带的标识值，用于 Group 模式',
      setterGroup: 'basic',
    },
    checked: {
      type: 'boolean',
      default: false,
      allowExpression: true,
      description: '指定当前是否选中',
      setterGroup: 'basic',
    },
    defaultChecked: {
      type: 'boolean',
      default: false,
      allowExpression: true,
      description: '初始是否选中',
      setterGroup: 'basic',
    },
    block: {
      type: 'boolean',
      default: false,
      allowExpression: true,
      description: '是否渲染为块级元素',
      setterGroup: 'appearance',
    },
    disabled: {
      type: 'boolean',
      default: false,
      allowExpression: true,
      description: '是否禁用',
      setterGroup: 'state',
    },
    indeterminate: {
      type: 'boolean',
      default: false,
      allowExpression: true,
      description: '是否展示半选样式',
      setterGroup: 'state',
    },
    icon: {
      type: 'function',
      allowExpression: true,
      description: '自定义 icon 图标渲染函数',
      setterGroup: 'appearance',
      setter: 'expression',
    },
    id: {
      type: 'string',
      allowExpression: true,
      description: 'input 元素 id',
      setterGroup: 'advanced',
    },
    className: {
      type: 'string',
      allowExpression: true,
      description: '根节点类名',
      setterGroup: 'advanced',
    },
    style: {
      type: 'object',
      shape: checkStyleShape,
      allowExpression: true,
      description: '根节点样式对象，支持 Checkbox CSS 变量',
      setterGroup: 'appearance',
      setter: checkStyleSetter,
    },
  }),
  events: {
    onChange: {
      description: '变化时触发',
      params: [{ name: 'checked', type: 'boolean' }],
    },
    onClick: {
      description: '点击时触发',
      params: [{ name: 'event', type: 'React.MouseEvent<HTMLLabelElement>' }],
    },
  },
  slots: {},
  children: { type: 'mixed', description: '复选框文字内容', default: '选项' },
};

export const mobileCheckboxGroupContract: ComponentContract = {
  componentType: 'Checkbox.Group',
  runtimeType: 'antdMobile.Checkbox.Group',
  category: 'data-entry',
  icon: 'ListChecks',
  version: COMPONENT_CONTRACT_V1_VERSION,
  description: 'Checkbox 复选框组。',
  usageScenario: '需要管理一组选中的复选项时使用。',
  setterGroups: checkGroupSetterGroups,
  props: defineContractProps({
    value: {
      type: 'array',
      default: [],
      allowExpression: true,
      description: '指定选中的选项',
      setterGroup: 'basic',
      setter: 'json',
    },
    defaultValue: {
      type: 'array',
      default: [],
      allowExpression: true,
      description: '默认选中的选项',
      setterGroup: 'basic',
      setter: 'json',
    },
    disabled: {
      type: 'boolean',
      default: false,
      allowExpression: true,
      description: '是否整组禁用',
      setterGroup: 'state',
    },
  }),
  events: {
    onChange: {
      description: '变化时触发',
      params: [{ name: 'value', type: 'CheckboxValue[]' }],
    },
  },
  slots: {},
  children: { type: 'nodes', description: 'Checkbox 子节点列表' },
};

export const mobileRadioContract: ComponentContract = {
  componentType: 'Radio',
  runtimeType: 'antdMobile.Radio',
  category: 'data-entry',
  icon: 'CircleDot',
  version: COMPONENT_CONTRACT_V1_VERSION,
  description: '单选框，用于表达互斥选择。',
  usageScenario: '用户必须从互斥选项中选择单项时使用。',
  setterGroups: checkSetterGroups,
  props: defineContractProps({
    value: {
      type: 'any',
      allowExpression: true,
      description: '携带的标识值，用于 Group 模式',
      setterGroup: 'basic',
    },
    checked: {
      type: 'boolean',
      default: false,
      allowExpression: true,
      description: '指定当前是否选中',
      setterGroup: 'basic',
    },
    defaultChecked: {
      type: 'boolean',
      default: false,
      allowExpression: true,
      description: '初始是否选中',
      setterGroup: 'basic',
    },
    block: {
      type: 'boolean',
      default: false,
      allowExpression: true,
      description: '是否渲染为块级元素',
      setterGroup: 'appearance',
    },
    disabled: {
      type: 'boolean',
      default: false,
      allowExpression: true,
      description: '是否禁用',
      setterGroup: 'state',
    },
    icon: {
      type: 'function',
      allowExpression: true,
      description: '自定义 icon 图标渲染函数',
      setterGroup: 'appearance',
      setter: 'expression',
    },
    id: {
      type: 'string',
      allowExpression: true,
      description: 'input 元素 id',
      setterGroup: 'advanced',
    },
    className: {
      type: 'string',
      allowExpression: true,
      description: '根节点类名',
      setterGroup: 'advanced',
    },
    style: {
      type: 'object',
      shape: checkStyleShape,
      allowExpression: true,
      description: '根节点样式对象，支持 Radio CSS 变量',
      setterGroup: 'appearance',
      setter: checkStyleSetter,
    },
  }),
  events: {
    onChange: {
      description: '变化时触发',
      params: [{ name: 'checked', type: 'boolean' }],
    },
    onClick: {
      description: '点击时触发',
      params: [{ name: 'event', type: 'React.MouseEvent<HTMLLabelElement>' }],
    },
  },
  slots: {},
  children: { type: 'mixed', description: '单选框文字内容', default: '选项' },
};

export const mobileRadioGroupContract: ComponentContract = {
  componentType: 'Radio.Group',
  runtimeType: 'antdMobile.Radio.Group',
  category: 'data-entry',
  icon: 'ListTodo',
  version: COMPONENT_CONTRACT_V1_VERSION,
  description: 'Radio 单选框组。',
  usageScenario: '需要管理一组选项中唯一选中的值时使用。',
  setterGroups: checkGroupSetterGroups,
  props: defineContractProps({
    value: {
      type: 'any',
      allowExpression: true,
      description: '指定选中的选项',
      setterGroup: 'basic',
    },
    defaultValue: {
      type: 'any',
      default: null,
      allowExpression: true,
      description: '默认选中的选项',
      setterGroup: 'basic',
    },
    disabled: {
      type: 'boolean',
      default: false,
      allowExpression: true,
      description: '是否整组禁用',
      setterGroup: 'state',
    },
  }),
  events: {
    onChange: {
      description: '变化时触发',
      params: [{ name: 'value', type: 'RadioValue' }],
    },
  },
  slots: {},
  children: { type: 'nodes', description: 'Radio 子节点列表' },
};

export const mobileCheckListContract: ComponentContract = {
  componentType: 'CheckList',
  runtimeType: 'antdMobile.CheckList',
  category: 'data-entry',
  icon: 'ListChecks',
  version: COMPONENT_CONTRACT_V1_VERSION,
  description: '列表形态的单选或多选选择。',
  usageScenario: '移动端选项较多，需要按列表展示并勾选时使用。',
  setterGroups: rateSetterGroups,
  props: defineContractProps({
    value: {
      type: 'array',
      default: [],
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
    multiple: {
      type: 'boolean',
      default: false,
      allowExpression: true,
      description: '是否允许多选',
      setterGroup: 'basic',
    },
    disabled: {
      type: 'boolean',
      default: false,
      allowExpression: true,
      description: '是否禁用',
      setterGroup: 'state',
    },
    readOnly: {
      type: 'boolean',
      default: false,
      allowExpression: true,
      description: '是否只读',
      setterGroup: 'state',
    },
    activeIcon: {
      type: 'SchemaNode',
      allowExpression: true,
      description: '选中图标',
      setterGroup: 'appearance',
    },
    extra: {
      type: 'function',
      allowExpression: true,
      description: '列表右侧区域渲染函数',
      setterGroup: 'appearance',
      setter: 'expression',
    },
  }),
  events: {
    onChange: {
      description: '选项改变时触发',
      params: [{ name: 'value', type: 'string[]' }],
    },
  },
  slots: {},
  children: { type: 'nodes', description: 'CheckList.Item 子节点列表' },
};

export const mobileCheckListItemContract: ComponentContract = {
  componentType: 'CheckList.Item',
  runtimeType: 'antdMobile.CheckList.Item',
  category: 'data-entry',
  icon: 'ListChecks',
  version: COMPONENT_CONTRACT_V1_VERSION,
  description: 'CheckList 中的单个选项。',
  usageScenario: '需要为可勾选列表定义选项值和选项内容时使用。',
  setterGroups: [
    { key: 'basic', label: '基础', category: 'data', icon: 'Box', defaultOpen: true, order: 10 },
    { key: 'state', label: '状态', category: 'interaction', icon: 'MousePointer2', order: 20 },
  ],
  props: defineContractProps({
    value: {
      type: 'string',
      required: true,
      allowExpression: true,
      description: '选项值',
      setterGroup: 'basic',
    },
    disabled: {
      type: 'boolean',
      default: false,
      allowExpression: true,
      description: '是否禁用',
      setterGroup: 'state',
    },
    readOnly: {
      type: 'boolean',
      default: false,
      allowExpression: true,
      description: '是否只读',
      setterGroup: 'state',
    },
  }),
  events: {},
  slots: {},
  children: { type: 'mixed', description: '选项内容', default: '选项' },
};

export const mobileSelectorContract: ComponentContract = {
  componentType: 'Selector',
  runtimeType: 'antdMobile.Selector',
  category: 'data-entry',
  icon: 'Rows3',
  version: COMPONENT_CONTRACT_V1_VERSION,
  description: '标签块形态的单选或多选。',
  usageScenario: '筛选条件、规格选择、兴趣标签等需要块状选项时使用。',
  setterGroups: [
    { key: 'basic', label: '基础', category: 'data', icon: 'Box', defaultOpen: true, order: 10 },
    { key: 'state', label: '状态', category: 'interaction', icon: 'MousePointer2', order: 20 },
    { key: 'appearance', label: '外观', category: 'style', icon: 'Palette', order: 30 },
    { key: 'advanced', label: '高级能力', category: 'advanced', icon: 'Shield', order: 40 },
  ],
  props: defineContractProps({
    options: {
      type: 'array',
      required: true,
      default: [],
      allowExpression: true,
      description: '可选项列表',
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
      description: '默认项',
      setterGroup: 'basic',
      setter: 'json',
    },
    multiple: {
      type: 'boolean',
      default: false,
      allowExpression: true,
      description: '是否允许多选',
      setterGroup: 'basic',
    },
    columns: {
      type: 'number',
      allowExpression: true,
      description: '列数',
      setterGroup: 'appearance',
    },
    disabled: {
      type: 'boolean',
      default: false,
      allowExpression: true,
      description: '是否全部禁止选中',
      setterGroup: 'state',
    },
    fieldNames: {
      type: 'object',
      allowExpression: true,
      description: '自定义 options 中 label/value/disabled 字段名',
      setterGroup: 'advanced',
      setter: 'json',
    },
    showCheckMark: {
      type: 'boolean',
      default: true,
      allowExpression: true,
      description: '是否显示对勾角标',
      setterGroup: 'appearance',
    },
    style: {
      type: 'object',
      shape: {
        '--border': selectorBorderProp,
        '--border-radius': selectorBorderRadiusProp,
        '--checked-border': selectorCheckedBorderProp,
        '--checked-color': selectorCheckedColorProp,
        '--checked-text-color': selectorCheckedTextColorProp,
        '--color': selectorColorProp,
        '--padding': selectorPaddingProp,
        '--text-color': selectorTextColorProp,
        '--gap': selectorGapProp,
        '--gap-horizontal': selectorGapHorizontalProp,
        '--gap-vertical': selectorGapVerticalProp,
      },
      allowExpression: true,
      description: '根节点样式对象，支持 Selector CSS 变量',
      setterGroup: 'appearance',
      setter: {
        type: 'object',
        layout: 'compactObject',
        columns: [
          { key: '--color', label: '背景色', prop: selectorColorProp },
          { key: '--text-color', label: '文字色', prop: selectorTextColorProp },
          { key: '--checked-color', label: '选中背景', prop: selectorCheckedColorProp },
          { key: '--checked-text-color', label: '选中文字', prop: selectorCheckedTextColorProp },
          { key: '--border-radius', label: '圆角', prop: selectorBorderRadiusProp },
          { key: '--padding', label: '内距', prop: selectorPaddingProp },
          { key: '--gap', label: '间距', prop: selectorGapProp },
        ],
      },
    },
  }),
  events: {
    onChange: {
      description: '选项改变时触发',
      params: [
        { name: 'value', type: 'SelectorValue[]' },
        { name: 'extend', type: '{ items: SelectorOption[] }' },
      ],
    },
  },
  slots: {},
  children: { type: 'none', description: 'Selector 由 options 渲染' },
};

export const mobileRateContract: ComponentContract = {
  componentType: 'Rate',
  runtimeType: 'antdMobile.Rate',
  category: 'data-entry',
  icon: 'Star',
  version: COMPONENT_CONTRACT_V1_VERSION,
  description: '用星级等形式表达评分。',
  usageScenario: '评价、满意度、等级选择等评分场景。',
  setterGroups: [
    { key: 'basic', label: '基础', category: 'data', icon: 'Box', defaultOpen: true, order: 10 },
    { key: 'state', label: '状态', category: 'interaction', icon: 'MousePointer2', order: 20 },
    { key: 'appearance', label: '外观', category: 'style', icon: 'Palette', order: 30 },
  ],
  props: defineContractProps({
    value: {
      type: 'number',
      allowExpression: true,
      description: '当前评分',
      setterGroup: 'basic',
    },
    defaultValue: {
      type: 'number',
      default: 0,
      allowExpression: true,
      description: '默认评分',
      setterGroup: 'basic',
    },
    count: {
      type: 'number',
      default: 5,
      allowExpression: true,
      description: '星形总数',
      setterGroup: 'basic',
    },
    allowClear: {
      type: 'boolean',
      default: true,
      allowExpression: true,
      description: '是否允许再次点击后清除',
      setterGroup: 'state',
    },
    allowHalf: {
      type: 'boolean',
      default: false,
      allowExpression: true,
      description: '是否允许半选',
      setterGroup: 'state',
    },
    readOnly: {
      type: 'boolean',
      default: false,
      allowExpression: true,
      description: '是否只读',
      setterGroup: 'state',
    },
    character: {
      type: 'SchemaNode',
      allowExpression: true,
      description: '自定义字符',
      setterGroup: 'appearance',
    },
    style: {
      type: 'object',
      shape: {
        '--active-color': rateActiveColorProp,
        '--star-size': rateStarSizeProp,
        '--inactive-color': rateInactiveColorProp,
        '--inactive-color-half': rateInactiveColorHalfProp,
      },
      allowExpression: true,
      description: '根节点样式对象，支持 Rate CSS 变量',
      setterGroup: 'appearance',
      setter: {
        type: 'object',
        layout: 'compactObject',
        columns: [
          { key: '--active-color', label: '填充色', prop: rateActiveColorProp },
          { key: '--star-size', label: '大小', prop: rateStarSizeProp },
          { key: '--inactive-color', label: '原始色', prop: rateInactiveColorProp },
          { key: '--inactive-color-half', label: '半选原始色', prop: rateInactiveColorHalfProp },
        ],
      },
    },
  }),
  events: {
    onChange: {
      description: '选择时触发',
      params: [{ name: 'value', type: 'number' }],
    },
  },
  slots: {},
  children: { type: 'none', description: 'Rate 不接收子节点' },
};

export const mobileSliderContract: ComponentContract = {
  componentType: 'Slider',
  runtimeType: 'antdMobile.Slider',
  category: 'data-entry',
  icon: 'SlidersHorizontal',
  version: COMPONENT_CONTRACT_V1_VERSION,
  description: '通过滑动选择数值或范围。',
  usageScenario: '音量、价格、比例、阈值等连续值输入时使用。',
  setterGroups: [
    { key: 'basic', label: '基础', category: 'data', icon: 'Box', defaultOpen: true, order: 10 },
    { key: 'state', label: '状态', category: 'interaction', icon: 'MousePointer2', order: 20 },
    { key: 'appearance', label: '外观', category: 'style', icon: 'Palette', order: 30 },
    { key: 'advanced', label: '高级能力', category: 'advanced', icon: 'Shield', order: 40 },
  ],
  props: defineContractProps({
    value: {
      type: 'any',
      allowExpression: true,
      description: '当前值，支持 number 或 [number, number]',
      setterGroup: 'basic',
      setter: 'json',
    },
    defaultValue: {
      type: 'any',
      default: 0,
      allowExpression: true,
      description: '默认值；range 模式下通常为 [0, 0]',
      setterGroup: 'basic',
      setter: 'json',
    },
    min: {
      type: 'number',
      default: 0,
      allowExpression: true,
      description: '最小值',
      setterGroup: 'basic',
    },
    max: {
      type: 'number',
      default: 100,
      allowExpression: true,
      description: '最大值',
      setterGroup: 'basic',
    },
    step: {
      type: 'number',
      default: 1,
      allowExpression: true,
      description: '步距',
      setterGroup: 'basic',
    },
    range: {
      type: 'boolean',
      default: false,
      allowExpression: true,
      description: '是否为双滑块',
      setterGroup: 'basic',
    },
    disabled: {
      type: 'boolean',
      default: false,
      allowExpression: true,
      description: '是否禁用',
      setterGroup: 'state',
    },
    ticks: {
      type: 'boolean',
      default: false,
      allowExpression: true,
      description: '是否显示刻度',
      setterGroup: 'appearance',
    },
    marks: {
      type: 'object',
      allowExpression: true,
      description: '刻度标记',
      setterGroup: 'appearance',
      setter: 'json',
    },
    popover: {
      type: 'any',
      default: false,
      allowExpression: true,
      description: '拖动时是否显示悬浮提示，支持 boolean 或函数',
      setterGroup: 'appearance',
      setter: 'json',
    },
    residentPopover: {
      type: 'boolean',
      default: false,
      allowExpression: true,
      description: 'popover 是否常驻显示',
      setterGroup: 'appearance',
    },
    icon: {
      type: 'SchemaNode',
      allowExpression: true,
      description: '滑块图标',
      setterGroup: 'appearance',
    },
    style: {
      type: 'object',
      shape: {
        '--fill-color': sliderFillColorProp,
      },
      allowExpression: true,
      description: '根节点样式对象，支持 Slider CSS 变量',
      setterGroup: 'appearance',
      setter: {
        type: 'object',
        layout: 'compactObject',
        columns: [{ key: '--fill-color', label: '填充色', prop: sliderFillColorProp }],
      },
    },
  }),
  events: {
    onChange: {
      description: '拖拽滑块时触发',
      params: [{ name: 'value', type: 'number | [number, number]' }],
    },
    onAfterChange: {
      description: '触摸结束时触发',
      params: [{ name: 'value', type: 'number | [number, number]' }],
    },
  },
  slots: {},
  children: { type: 'none', description: 'Slider 不接收子节点' },
};

export const mobileStepperContract: ComponentContract = {
  componentType: 'Stepper',
  runtimeType: 'antdMobile.Stepper',
  category: 'data-entry',
  icon: 'PlusMinus',
  version: COMPONENT_CONTRACT_V1_VERSION,
  description: '通过加减按钮输入数字。',
  usageScenario: '商品数量、人数、次数等离散数值调整时使用。',
  setterGroups: rateSetterGroups,
  props: defineContractProps({
    value: {
      type: 'any',
      allowExpression: true,
      description: '当前数，支持 number/null 或 stringMode 下的 string',
      setterGroup: 'basic',
    },
    defaultValue: {
      type: 'any',
      default: 0,
      allowExpression: true,
      description: '默认值',
      setterGroup: 'basic',
    },
    min: {
      type: 'number',
      allowExpression: true,
      description: '最小值',
      setterGroup: 'basic',
    },
    max: {
      type: 'number',
      allowExpression: true,
      description: '最大值',
      setterGroup: 'basic',
    },
    step: {
      type: 'number',
      default: 1,
      allowExpression: true,
      description: '每次增加或减少的值',
      setterGroup: 'basic',
    },
    digits: {
      type: 'number',
      allowExpression: true,
      description: '格式化到小数点后固定位数',
      setterGroup: 'basic',
    },
    allowEmpty: {
      type: 'boolean',
      default: false,
      allowExpression: true,
      description: '是否允许内容为空',
      setterGroup: 'state',
    },
    disabled: {
      type: 'boolean',
      default: false,
      allowExpression: true,
      description: '是否禁用',
      setterGroup: 'state',
    },
    inputReadOnly: {
      type: 'boolean',
      default: false,
      allowExpression: true,
      description: '输入框是否只读',
      setterGroup: 'state',
    },
    stringMode: {
      type: 'boolean',
      default: false,
      allowExpression: true,
      description: '是否开启高精度字符值模式',
      setterGroup: 'state',
    },
    formatter: {
      type: 'function',
      allowExpression: true,
      description: '格式化展示数值',
      setterGroup: 'advanced',
      setter: 'expression',
    },
    parser: {
      type: 'function',
      allowExpression: true,
      description: '将输入解析为对应数字',
      setterGroup: 'advanced',
      setter: 'expression',
    },
    style: {
      type: 'object',
      shape: {
        '--active-border': stepperActiveBorderProp,
        '--border': stepperBorderProp,
        '--border-inner': stepperBorderInnerProp,
        '--border-radius': stepperBorderRadiusProp,
        '--button-background-color': stepperButtonBackgroundColorProp,
        '--button-font-size': stepperButtonFontSizeProp,
        '--button-text-color': stepperButtonTextColorProp,
        '--button-width': stepperButtonWidthProp,
        '--height': stepperHeightProp,
        '--input-background-color': stepperInputBackgroundColorProp,
        '--input-font-color': stepperInputFontColorProp,
        '--input-font-size': stepperInputFontSizeProp,
        '--input-width': stepperInputWidthProp,
      },
      allowExpression: true,
      description: '根节点样式对象，支持 Stepper CSS 变量',
      setterGroup: 'appearance',
      setter: {
        type: 'object',
        layout: 'compactObject',
        columns: [
          { key: '--height', label: '高度', prop: stepperHeightProp },
          { key: '--input-width', label: '输入宽度', prop: stepperInputWidthProp },
          { key: '--button-width', label: '按钮宽度', prop: stepperButtonWidthProp },
          {
            key: '--button-background-color',
            label: '按钮背景',
            prop: stepperButtonBackgroundColorProp,
          },
          { key: '--button-text-color', label: '按钮文字', prop: stepperButtonTextColorProp },
          {
            key: '--input-background-color',
            label: '输入背景',
            prop: stepperInputBackgroundColorProp,
          },
          { key: '--input-font-color', label: '输入文字', prop: stepperInputFontColorProp },
          { key: '--border-radius', label: '圆角', prop: stepperBorderRadiusProp },
        ],
      },
    },
  }),
  events: {
    onChange: {
      description: '变化时触发',
      params: [{ name: 'value', type: 'number | null | string' }],
    },
    onFocus: {
      description: '输入框获得焦点时触发',
      params: [{ name: 'event', type: 'React.FocusEvent<HTMLInputElement>' }],
    },
    onBlur: {
      description: '输入框失去焦点时触发',
      params: [{ name: 'event', type: 'React.FocusEvent<HTMLInputElement>' }],
    },
  },
  slots: {},
  children: { type: 'none', description: 'Stepper 不接收子节点' },
};
