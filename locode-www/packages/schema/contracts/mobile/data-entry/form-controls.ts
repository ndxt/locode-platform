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

const formBorderBottomProp = cssSizeProp('表单容器底部边框，对应 --border-bottom');
const formBorderInnerProp = cssSizeProp('表单项之间边框，对应 --border-inner');
const formBorderTopProp = cssSizeProp('表单容器顶部边框，对应 --border-top');
const formPrefixWidthProp = cssSizeProp('水平布局标签宽度，对应 --prefix-width');

const inputColorProp = cssColorProp('文字颜色，对应 --color');
const inputFontSizeProp = cssSizeProp('字号，对应 --font-size');
const inputPlaceholderColorProp = cssColorProp('占位文字颜色，对应 --placeholder-color');
const inputTextAlignProp = cssSizeProp('文字对齐方式，对应 --text-align');

const textAreaCountTextAlignProp = cssSizeProp('字数统计文字对齐，对应 --count-text-align');
const textAreaDisabledColorProp = cssColorProp('禁用状态文字颜色，对应 --disabled-color');

const searchBarBackgroundProp = cssColorProp('搜索框背景色，对应 --background');
const searchBarBorderRadiusProp = cssSizeProp('搜索框圆角，对应 --border-radius');
const searchBarHeightProp = cssSizeProp('搜索框高度，对应 --height');
const searchBarPaddingLeftProp = cssSizeProp('搜索框左侧 padding，对应 --padding-left');

const switchBorderWidthProp = cssSizeProp('边框宽度，对应 --border-width');
const switchCheckedColorProp = cssColorProp('选中填充颜色，对应 --checked-color');
const switchHeightProp = cssSizeProp('高度，对应 --height');
const switchWidthProp = cssSizeProp('宽度，对应 --width');

export const mobileFormContract: ComponentContract = {
  componentType: 'Form',
  runtimeType: 'antdMobile.Form',
  category: 'data-entry',
  icon: 'ClipboardList',
  version: COMPONENT_CONTRACT_V1_VERSION,
  description: '移动端表单，用于组织、校验和提交输入项。',
  usageScenario: '需要收集、校验并提交用户输入时使用。',
  setterGroups: [
    { key: 'basic', label: '基础', category: 'data', icon: 'Box', defaultOpen: true, order: 10 },
    { key: 'validation', label: '校验', category: 'interaction', icon: 'ShieldCheck', order: 20 },
    { key: 'appearance', label: '外观', category: 'style', icon: 'Palette', order: 30 },
    { key: 'advanced', label: '高级能力', category: 'advanced', icon: 'Shield', order: 40 },
  ],
  props: defineContractProps({
    name: {
      type: 'string',
      allowExpression: true,
      description: '表单名称，会作为字段 id 前缀',
      setterGroup: 'basic',
    },
    layout: {
      type: 'enum',
      enum: ['vertical', 'horizontal'],
      default: 'vertical',
      allowExpression: true,
      description: '布局模式',
      setterGroup: 'appearance',
    },
    mode: {
      type: 'enum',
      enum: ['default', 'card'],
      default: 'default',
      allowExpression: true,
      description: '表单模式，支持默认和卡片两种模式',
      setterGroup: 'appearance',
    },
    disabled: {
      type: 'boolean',
      default: false,
      allowExpression: true,
      description: '是否禁用整个表单',
      setterGroup: 'basic',
    },
    footer: {
      type: 'SchemaNode',
      allowExpression: true,
      description: '表单尾部内容，常用于提交按钮',
      setterGroup: 'basic',
    },
    initialValues: {
      type: 'object',
      allowExpression: true,
      description: '表单默认值，只在初始化和重置时生效',
      setterGroup: 'basic',
      setter: 'json',
    },
    hasFeedback: {
      type: 'boolean',
      default: true,
      allowExpression: true,
      description: '是否展示错误反馈',
      setterGroup: 'validation',
    },
    preserve: {
      type: 'boolean',
      default: true,
      allowExpression: true,
      description: '字段被删除时是否保留字段值',
      setterGroup: 'validation',
    },
    requiredMarkStyle: {
      type: 'enum',
      enum: ['asterisk', 'text-required', 'text-optional', 'none'],
      default: 'asterisk',
      allowExpression: true,
      description: '必填/选填标记样式',
      setterGroup: 'validation',
    },
    validateMessages: {
      type: 'object',
      allowExpression: true,
      description: '验证提示模板',
      setterGroup: 'validation',
      setter: 'json',
    },
    validateTrigger: {
      type: 'any',
      default: 'onChange',
      allowExpression: true,
      description: '统一设置字段触发验证的时机，支持 string 或 string[]',
      setterGroup: 'validation',
      setter: 'json',
    },
    className: {
      type: 'string',
      allowExpression: true,
      description: '根节点类名',
      setterGroup: 'advanced',
    },
    style: {
      type: 'object',
      shape: {
        '--border-bottom': formBorderBottomProp,
        '--border-inner': formBorderInnerProp,
        '--border-top': formBorderTopProp,
        '--prefix-width': formPrefixWidthProp,
      },
      allowExpression: true,
      description: '根节点样式对象，支持 Form CSS 变量',
      setterGroup: 'appearance',
      setter: {
        type: 'object',
        layout: 'compactObject',
        columns: [
          { key: '--border-top', label: '顶部边框', prop: formBorderTopProp },
          { key: '--border-bottom', label: '底部边框', prop: formBorderBottomProp },
          { key: '--border-inner', label: '内部分割', prop: formBorderInnerProp },
          { key: '--prefix-width', label: '标签宽度', prop: formPrefixWidthProp },
        ],
      },
    },
  }),
  events: {
    onFinish: {
      description: '提交表单且数据验证成功后触发',
      params: [{ name: 'values', type: 'Record<string, any>' }],
    },
    onFinishFailed: {
      description: '提交表单且数据验证失败后触发',
      params: [{ name: 'info', type: '{ values: any; errorFields: any[]; outOfDate: boolean }' }],
    },
    onValuesChange: {
      description: '字段值更新时触发',
      params: [
        { name: 'changedValues', type: 'Record<string, any>' },
        { name: 'allValues', type: 'Record<string, any>' },
      ],
    },
    onFieldsChange: {
      description: '字段更新时触发',
      params: [
        { name: 'changedFields', type: 'FieldData[]' },
        { name: 'allFields', type: 'FieldData[]' },
      ],
    },
  },
  slots: {},
  children: { type: 'nodes', description: 'Form.Item / Form.Header 子节点列表' },
};

export const mobileFormItemContract: ComponentContract = {
  componentType: 'Form.Item',
  runtimeType: 'antdMobile.Form.Item',
  category: 'data-entry',
  icon: 'PanelTop',
  version: COMPONENT_CONTRACT_V1_VERSION,
  description: 'Form 中的单个字段容器。',
  usageScenario: '需要为输入控件绑定字段名、标签、说明、校验和点击行为时使用。',
  setterGroups: [
    { key: 'basic', label: '基础', category: 'data', icon: 'Box', defaultOpen: true, order: 10 },
    { key: 'validation', label: '校验', category: 'interaction', icon: 'ShieldCheck', order: 20 },
    { key: 'appearance', label: '外观', category: 'style', icon: 'Palette', order: 30 },
    { key: 'advanced', label: '高级能力', category: 'advanced', icon: 'Shield', order: 40 },
  ],
  props: defineContractProps({
    name: {
      type: 'any',
      allowExpression: true,
      description: '字段名，支持 string、number 或路径数组',
      setterGroup: 'basic',
      setter: 'json',
    },
    label: {
      type: 'any',
      allowExpression: true,
      description: '标签名',
      setterGroup: 'basic',
      setter: 'text',
    },
    layout: {
      type: 'enum',
      enum: ['vertical', 'horizontal'],
      allowExpression: true,
      description: '布局模式，不配置时继承父级 Form',
      setterGroup: 'appearance',
    },
    childElementPosition: {
      type: 'enum',
      enum: ['normal', 'right'],
      default: 'normal',
      allowExpression: true,
      description: '表单控件部分的位置',
      setterGroup: 'appearance',
    },
    help: {
      type: 'any',
      allowExpression: true,
      description: '提示文本',
      setterGroup: 'basic',
      setter: 'textarea',
    },
    description: {
      type: 'any',
      allowExpression: true,
      description: '列表项描述区域',
      setterGroup: 'basic',
      setter: 'textarea',
    },
    extra: {
      type: 'SchemaNode',
      allowExpression: true,
      description: '右侧额外内容',
      setterGroup: 'basic',
    },
    arrow: {
      type: 'any',
      allowExpression: true,
      description: '是否展示箭头或自定义箭头',
      setterGroup: 'appearance',
      setter: 'json',
    },
    disabled: {
      type: 'boolean',
      allowExpression: true,
      description: '是否禁用，不配置时继承父级 Form',
      setterGroup: 'basic',
    },
    hidden: {
      type: 'boolean',
      default: false,
      allowExpression: true,
      description: '是否隐藏整个字段',
      setterGroup: 'basic',
    },
    required: {
      type: 'boolean',
      default: false,
      allowExpression: true,
      description: '是否展示必填样式，不包含校验逻辑',
      setterGroup: 'validation',
    },
    rules: {
      type: 'array',
      allowExpression: true,
      description: '字段校验规则',
      setterGroup: 'validation',
      setter: 'json',
    },
    dependencies: {
      type: 'array',
      allowExpression: true,
      description: '依赖字段列表',
      setterGroup: 'validation',
      setter: 'json',
    },
    hasFeedback: {
      type: 'boolean',
      default: true,
      allowExpression: true,
      description: '是否展示错误反馈',
      setterGroup: 'validation',
    },
    initialValue: {
      type: 'any',
      allowExpression: true,
      description: '字段默认值',
      setterGroup: 'basic',
      setter: 'json',
    },
    noStyle: {
      type: 'boolean',
      default: false,
      allowExpression: true,
      description: '不使用样式，只使用字段管理',
      setterGroup: 'appearance',
    },
    preserve: {
      type: 'boolean',
      default: true,
      allowExpression: true,
      description: '字段被删除时是否保留字段值',
      setterGroup: 'validation',
    },
    trigger: {
      type: 'string',
      default: 'onChange',
      allowExpression: true,
      description: '设置收集字段值变更的时机',
      setterGroup: 'validation',
    },
    validateTrigger: {
      type: 'any',
      default: 'onChange',
      allowExpression: true,
      description: '设置字段校验的时机，支持 string 或 string[]',
      setterGroup: 'validation',
      setter: 'json',
    },
    valuePropName: {
      type: 'string',
      default: 'value',
      allowExpression: true,
      description: "子节点的值属性，例如 Switch 使用 'checked'",
      setterGroup: 'validation',
    },
    className: {
      type: 'string',
      allowExpression: true,
      description: '根节点类名',
      setterGroup: 'advanced',
    },
    style: {
      type: 'object',
      allowExpression: true,
      description: '根节点样式对象',
      setterGroup: 'advanced',
      setter: 'json',
    },
  }),
  events: {
    onClick: {
      description: '点击字段行时触发，并可获取子控件 Ref',
      params: [
        { name: 'event', type: 'React.MouseEvent' },
        { name: 'widgetRef', type: 'React.MutableRefObject<any>' },
      ],
    },
  },
  slots: {},
  children: { type: 'nodes', description: '字段控件，通常只放置一个输入组件' },
};

export const mobileFormHeaderContract: ComponentContract = {
  componentType: 'Form.Header',
  runtimeType: 'antdMobile.Form.Header',
  category: 'data-entry',
  icon: 'Heading',
  version: COMPONENT_CONTRACT_V1_VERSION,
  description: 'Form 表单项分组标题。',
  usageScenario: '需要把表单项拆分为多个分组并展示分组标题时使用。',
  setterGroups: [
    { key: 'basic', label: '基础', category: 'data', icon: 'Box', defaultOpen: true, order: 10 },
    { key: 'advanced', label: '高级能力', category: 'advanced', icon: 'Shield', order: 20 },
  ],
  props: defineContractProps({
    className: {
      type: 'string',
      allowExpression: true,
      description: '根节点类名',
      setterGroup: 'advanced',
    },
    style: {
      type: 'object',
      allowExpression: true,
      description: '根节点样式对象',
      setterGroup: 'advanced',
      setter: 'json',
    },
  }),
  events: {},
  slots: {},
  children: { type: 'mixed', description: '分组标题内容', default: '分组标题' },
};

const inputSetterGroups: ComponentContract['setterGroups'] = [
  { key: 'basic', label: '基础', category: 'data', icon: 'Box', defaultOpen: true, order: 10 },
  { key: 'state', label: '状态', category: 'interaction', icon: 'MousePointer2', order: 20 },
  { key: 'appearance', label: '外观', category: 'style', icon: 'Palette', order: 30 },
  { key: 'advanced', label: '高级能力', category: 'advanced', icon: 'Shield', order: 40 },
];

export const mobileInputContract: ComponentContract = {
  componentType: 'Input',
  runtimeType: 'antdMobile.Input',
  category: 'data-entry',
  icon: 'TextCursorInput',
  version: COMPONENT_CONTRACT_V1_VERSION,
  description: '单行文本输入框。',
  usageScenario: '输入姓名、编号、关键词、手机号等短文本时使用。',
  setterGroups: inputSetterGroups,
  props: defineContractProps({
    value: {
      type: 'string',
      allowExpression: true,
      description: '输入值',
      setterGroup: 'basic',
    },
    defaultValue: {
      type: 'string',
      allowExpression: true,
      description: '默认值',
      setterGroup: 'basic',
    },
    placeholder: {
      type: 'string',
      allowExpression: true,
      description: '提示文本',
      setterGroup: 'basic',
    },
    clearable: {
      type: 'boolean',
      default: false,
      allowExpression: true,
      description: '是否启用清除图标',
      setterGroup: 'state',
    },
    onlyShowClearWhenFocus: {
      type: 'boolean',
      default: true,
      allowExpression: true,
      description: '是否只在聚焦时显示清除图标',
      setterGroup: 'state',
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
    id: {
      type: 'string',
      allowExpression: true,
      description: 'input 元素 id',
      setterGroup: 'advanced',
    },
    min: {
      type: 'number',
      allowExpression: true,
      description: '最小值，仅 type 为 number 时生效',
      setterGroup: 'advanced',
    },
    max: {
      type: 'number',
      allowExpression: true,
      description: '最大值，仅 type 为 number 时生效',
      setterGroup: 'advanced',
    },
    clearIcon: {
      type: 'SchemaNode',
      allowExpression: true,
      description: '自定义清除图标',
      setterGroup: 'appearance',
    },
    className: {
      type: 'string',
      allowExpression: true,
      description: '根节点类名',
      setterGroup: 'advanced',
    },
    style: {
      type: 'object',
      shape: {
        '--color': inputColorProp,
        '--font-size': inputFontSizeProp,
        '--placeholder-color': inputPlaceholderColorProp,
        '--text-align': inputTextAlignProp,
      },
      allowExpression: true,
      description: '根节点样式对象，支持 Input CSS 变量',
      setterGroup: 'appearance',
      setter: {
        type: 'object',
        layout: 'compactObject',
        columns: [
          { key: '--color', label: '文字颜色', prop: inputColorProp },
          { key: '--font-size', label: '字号', prop: inputFontSizeProp },
          { key: '--placeholder-color', label: '占位颜色', prop: inputPlaceholderColorProp },
          { key: '--text-align', label: '文字对齐', prop: inputTextAlignProp },
        ],
      },
    },
  }),
  events: {
    onChange: {
      description: '输入框内容变化时触发',
      params: [{ name: 'value', type: 'string' }],
    },
    onClear: {
      description: '点击清除按钮后触发',
      params: [],
    },
    onEnterPress: {
      description: '按下回车时触发',
      params: [{ name: 'event', type: 'React.KeyboardEvent<HTMLInputElement>' }],
    },
  },
  slots: {},
  children: { type: 'none', description: 'Input 不接收子节点' },
};

export const mobileTextAreaContract: ComponentContract = {
  componentType: 'TextArea',
  runtimeType: 'antdMobile.TextArea',
  category: 'data-entry',
  icon: 'Text',
  version: COMPONENT_CONTRACT_V1_VERSION,
  description: '多行文本输入框。',
  usageScenario: '备注、描述、反馈、地址等较长文本输入时使用。',
  setterGroups: inputSetterGroups,
  props: defineContractProps({
    value: {
      type: 'string',
      allowExpression: true,
      description: '输入值',
      setterGroup: 'basic',
    },
    defaultValue: {
      type: 'string',
      allowExpression: true,
      description: '默认值',
      setterGroup: 'basic',
    },
    placeholder: {
      type: 'string',
      allowExpression: true,
      description: '提示文本',
      setterGroup: 'basic',
    },
    rows: {
      type: 'number',
      default: 2,
      allowExpression: true,
      description: '行数',
      setterGroup: 'basic',
    },
    maxLength: {
      type: 'number',
      allowExpression: true,
      description: '最大字符数',
      setterGroup: 'basic',
    },
    autoSize: {
      type: 'any',
      default: false,
      allowExpression: true,
      description: '自适应内容高度，支持 boolean 或 { minRows, maxRows }',
      setterGroup: 'state',
      setter: 'json',
    },
    showCount: {
      type: 'any',
      default: false,
      allowExpression: true,
      description: '是否显示字数，支持自定义渲染函数',
      setterGroup: 'state',
      setter: 'json',
    },
    id: {
      type: 'string',
      allowExpression: true,
      description: 'textarea 元素 id',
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
      shape: {
        '--color': inputColorProp,
        '--count-text-align': textAreaCountTextAlignProp,
        '--disabled-color': textAreaDisabledColorProp,
        '--font-size': inputFontSizeProp,
        '--placeholder-color': inputPlaceholderColorProp,
        '--text-align': inputTextAlignProp,
      },
      allowExpression: true,
      description: '根节点样式对象，支持 TextArea CSS 变量',
      setterGroup: 'appearance',
      setter: {
        type: 'object',
        layout: 'compactObject',
        columns: [
          { key: '--color', label: '文字颜色', prop: inputColorProp },
          { key: '--font-size', label: '字号', prop: inputFontSizeProp },
          { key: '--placeholder-color', label: '占位颜色', prop: inputPlaceholderColorProp },
          { key: '--text-align', label: '文字对齐', prop: inputTextAlignProp },
          { key: '--count-text-align', label: '统计对齐', prop: textAreaCountTextAlignProp },
          { key: '--disabled-color', label: '禁用颜色', prop: textAreaDisabledColorProp },
        ],
      },
    },
  }),
  events: {
    onChange: {
      description: '文本域内容变化时触发',
      params: [{ name: 'value', type: 'string' }],
    },
  },
  slots: {},
  children: { type: 'none', description: 'TextArea 不接收子节点' },
};

export const mobileSearchBarContract: ComponentContract = {
  componentType: 'SearchBar',
  runtimeType: 'antdMobile.SearchBar',
  category: 'data-entry',
  icon: 'Search',
  version: COMPONENT_CONTRACT_V1_VERSION,
  description: '搜索场景专用输入框。',
  usageScenario: '需要快速缩小信息范围、触发搜索或筛选时使用。',
  setterGroups: inputSetterGroups,
  props: defineContractProps({
    value: {
      type: 'string',
      allowExpression: true,
      description: '输入值',
      setterGroup: 'basic',
    },
    placeholder: {
      type: 'string',
      allowExpression: true,
      description: '提示文本',
      setterGroup: 'basic',
    },
    cancelText: {
      type: 'string',
      default: '取消',
      allowExpression: true,
      description: '取消按钮文案',
      setterGroup: 'basic',
    },
    maxLength: {
      type: 'number',
      allowExpression: true,
      description: '输入最大字符数',
      setterGroup: 'basic',
    },
    clearable: {
      type: 'boolean',
      default: true,
      allowExpression: true,
      description: '是否启用清除图标',
      setterGroup: 'state',
    },
    clearOnCancel: {
      type: 'boolean',
      default: true,
      allowExpression: true,
      description: '点击取消按钮后是否清空输入框',
      setterGroup: 'state',
    },
    onlyShowClearWhenFocus: {
      type: 'boolean',
      default: false,
      allowExpression: true,
      description: '是否只在聚焦时显示清除图标',
      setterGroup: 'state',
    },
    showCancelButton: {
      type: 'any',
      default: false,
      allowExpression: true,
      description: '是否显示取消按钮，支持 boolean 或函数',
      setterGroup: 'state',
      setter: 'json',
    },
    searchIcon: {
      type: 'SchemaNode',
      allowExpression: true,
      description: '自定义搜索图标',
      setterGroup: 'appearance',
    },
    className: {
      type: 'string',
      allowExpression: true,
      description: '根节点类名',
      setterGroup: 'advanced',
    },
    style: {
      type: 'object',
      shape: {
        '--background': searchBarBackgroundProp,
        '--border-radius': searchBarBorderRadiusProp,
        '--height': searchBarHeightProp,
        '--padding-left': searchBarPaddingLeftProp,
        '--placeholder-color': inputPlaceholderColorProp,
      },
      allowExpression: true,
      description: '根节点样式对象，支持 SearchBar CSS 变量',
      setterGroup: 'appearance',
      setter: {
        type: 'object',
        layout: 'compactObject',
        columns: [
          { key: '--background', label: '背景色', prop: searchBarBackgroundProp },
          { key: '--border-radius', label: '圆角', prop: searchBarBorderRadiusProp },
          { key: '--height', label: '高度', prop: searchBarHeightProp },
          { key: '--padding-left', label: '左内距', prop: searchBarPaddingLeftProp },
          { key: '--placeholder-color', label: '占位颜色', prop: inputPlaceholderColorProp },
        ],
      },
    },
  }),
  events: {
    onSearch: {
      description: '输入框回车时触发',
      params: [{ name: 'value', type: 'string' }],
    },
    onChange: {
      description: '输入框内容变化时触发',
      params: [{ name: 'value', type: 'string' }],
    },
    onCancel: {
      description: '点击取消按钮时触发',
      params: [],
    },
    onClear: {
      description: '点击清除按钮后触发',
      params: [],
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
  children: { type: 'none', description: 'SearchBar 不接收子节点' },
};

export const mobileSwitchContract: ComponentContract = {
  componentType: 'Switch',
  runtimeType: 'antdMobile.Switch',
  category: 'data-entry',
  icon: 'ToggleRight',
  version: COMPONENT_CONTRACT_V1_VERSION,
  description: '表示开启或关闭状态。',
  usageScenario: '即时切换布尔设置，且无需额外确认时使用。',
  setterGroups: [
    { key: 'basic', label: '基础', category: 'data', icon: 'Box', defaultOpen: true, order: 10 },
    { key: 'state', label: '状态', category: 'interaction', icon: 'MousePointer2', order: 20 },
    { key: 'appearance', label: '外观', category: 'style', icon: 'Palette', order: 30 },
    { key: 'advanced', label: '高级能力', category: 'advanced', icon: 'Shield', order: 40 },
  ],
  props: defineContractProps({
    checked: {
      type: 'boolean',
      default: false,
      allowExpression: true,
      description: '指定当前是否打开',
      setterGroup: 'basic',
    },
    defaultChecked: {
      type: 'boolean',
      default: false,
      allowExpression: true,
      description: '初始是否打开',
      setterGroup: 'basic',
    },
    checkedText: {
      type: 'any',
      allowExpression: true,
      description: '选中时的内容',
      setterGroup: 'appearance',
      setter: 'text',
    },
    uncheckedText: {
      type: 'any',
      allowExpression: true,
      description: '非选中时的内容',
      setterGroup: 'appearance',
      setter: 'text',
    },
    disabled: {
      type: 'boolean',
      default: false,
      allowExpression: true,
      description: '是否禁用',
      setterGroup: 'state',
    },
    loading: {
      type: 'boolean',
      default: false,
      allowExpression: true,
      description: '是否加载中',
      setterGroup: 'state',
    },
    className: {
      type: 'string',
      allowExpression: true,
      description: '根节点类名',
      setterGroup: 'advanced',
    },
    style: {
      type: 'object',
      shape: {
        '--border-width': switchBorderWidthProp,
        '--checked-color': switchCheckedColorProp,
        '--height': switchHeightProp,
        '--width': switchWidthProp,
      },
      allowExpression: true,
      description: '根节点样式对象，支持 Switch CSS 变量',
      setterGroup: 'appearance',
      setter: {
        type: 'object',
        layout: 'compactObject',
        columns: [
          { key: '--checked-color', label: '选中颜色', prop: switchCheckedColorProp },
          { key: '--width', label: '宽度', prop: switchWidthProp },
          { key: '--height', label: '高度', prop: switchHeightProp },
          { key: '--border-width', label: '边框宽度', prop: switchBorderWidthProp },
        ],
      },
    },
  }),
  events: {
    onChange: {
      description: '变化时触发；返回 Promise 时会自动显示加载状态',
      params: [{ name: 'checked', type: 'boolean' }],
    },
  },
  slots: {},
  children: { type: 'none', description: 'Switch 不接收子节点' },
};
