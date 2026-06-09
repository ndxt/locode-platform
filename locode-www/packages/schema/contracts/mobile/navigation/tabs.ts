import {
  COMPONENT_CONTRACT_V1_VERSION,
  defineContractProps,
  type ComponentContract,
  type ContractProp,
} from '../../../types/contract';

export const mobileTabsActiveLineModeOptions = ['auto', 'full', 'fixed'];

export const mobileTabsDirectionOptions = ['ltr', 'rtl'];

const tabsFixedActiveLineWidthProp: ContractProp = {
  type: 'string',
  allowExpression: true,
  description: '固定模式下当前激活 tab 下划线宽度，对应 --fixed-active-line-width',
};

const tabsActiveLineHeightProp: ContractProp = {
  type: 'string',
  allowExpression: true,
  description: '当前激活 tab 下划线高度，对应 --active-line-height',
};

const tabsActiveLineBorderRadiusProp: ContractProp = {
  type: 'string',
  allowExpression: true,
  description: '当前激活 tab 下划线圆角，对应 --active-line-border-radius',
};

const tabsTitleFontSizeProp: ContractProp = {
  type: 'string',
  allowExpression: true,
  description: '选项卡头文字大小，对应 --title-font-size',
};

const tabsContentPaddingProp: ContractProp = {
  type: 'string',
  allowExpression: true,
  description: 'tab 内容区 padding，对应 --content-padding',
};

const tabsActiveTitleColorProp: ContractProp = {
  type: 'string',
  allowExpression: true,
  description: '当前激活 tab 选项文字颜色，对应 --active-title-color',
  setter: 'color',
};

const tabsActiveLineColorProp: ContractProp = {
  type: 'string',
  allowExpression: true,
  description: '当前激活 tab 下划线颜色，对应 --active-line-color',
  setter: 'color',
};

export const mobileTabsStyleShape: Record<string, ContractProp> = {
  '--fixed-active-line-width': tabsFixedActiveLineWidthProp,
  '--active-line-height': tabsActiveLineHeightProp,
  '--active-line-border-radius': tabsActiveLineBorderRadiusProp,
  '--title-font-size': tabsTitleFontSizeProp,
  '--content-padding': tabsContentPaddingProp,
  '--active-title-color': tabsActiveTitleColorProp,
  '--active-line-color': tabsActiveLineColorProp,
};

export const mobileTabsContract: ComponentContract = {
  componentType: 'Tabs',
  runtimeType: 'antdMobile.Tabs',
  category: 'navigation',
  icon: 'PanelTop',
  version: COMPONENT_CONTRACT_V1_VERSION,
  description: '内容组之间进行导航切换。',
  usageScenario: '当前内容需要分成同层级结构的组，进行内容切换展示时使用。',
  setterGroups: [
    {
      key: 'basic',
      label: '基础',
      category: 'data',
      icon: 'Box',
      defaultOpen: true,
      order: 10,
    },
    {
      key: 'appearance',
      label: '外观',
      category: 'style',
      icon: 'Palette',
      order: 20,
    },
    {
      key: 'advanced',
      label: '高级能力',
      category: 'advanced',
      icon: 'Shield',
      order: 30,
    },
  ],
  props: defineContractProps({
    activeKey: {
      type: 'string',
      allowExpression: true,
      description: '当前激活 tab 面板的 key',
      setterGroup: 'basic',
    },
    defaultActiveKey: {
      type: 'string',
      allowExpression: true,
      description: '初始化选中面板的 key；未设置 activeKey 时生效',
      setterGroup: 'basic',
    },
    activeLineMode: {
      type: 'enum',
      enum: mobileTabsActiveLineModeOptions,
      default: 'auto',
      allowExpression: true,
      description: '激活 tab 下划线的模式',
      setterGroup: 'appearance',
    },
    stretch: {
      type: 'boolean',
      default: true,
      allowExpression: true,
      description: '选项卡头部是否拉伸',
      setterGroup: 'appearance',
    },
    direction: {
      type: 'enum',
      enum: mobileTabsDirectionOptions,
      default: 'ltr',
      allowExpression: true,
      description: '文档排版方向',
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
      shape: mobileTabsStyleShape,
      allowExpression: true,
      description: '根节点样式对象，支持 Tabs CSS 变量',
      setterGroup: 'appearance',
      setter: {
        type: 'object',
        layout: 'compactObject',
        columns: [
          { key: '--active-line-color', label: '线颜色', prop: tabsActiveLineColorProp },
          { key: '--active-title-color', label: '标题激活色', prop: tabsActiveTitleColorProp },
          { key: '--active-line-height', label: '线高度', prop: tabsActiveLineHeightProp },
          {
            key: '--active-line-border-radius',
            label: '线圆角',
            prop: tabsActiveLineBorderRadiusProp,
          },
          {
            key: '--fixed-active-line-width',
            label: '固定线宽',
            prop: tabsFixedActiveLineWidthProp,
          },
          { key: '--title-font-size', label: '标题字号', prop: tabsTitleFontSizeProp },
          { key: '--content-padding', label: '内容内距', prop: tabsContentPaddingProp },
        ],
      },
    },
  }),
  events: {
    onChange: {
      description: '切换面板的回调',
      params: [{ name: 'key', type: 'string' }],
    },
  },
  slots: {},
  children: {
    type: 'nodes',
    description: 'Tabs.Tab 子节点列表',
  },
};

export const mobileTabsTabContract: ComponentContract = {
  componentType: 'Tabs.Tab',
  runtimeType: 'antdMobile.Tabs.Tab',
  category: 'navigation',
  icon: 'PanelTop',
  version: COMPONENT_CONTRACT_V1_VERSION,
  description: 'Tabs 中的单个选项卡面板。',
  usageScenario: '需要为 Tabs 定义一个标题、key 和对应内容面板时使用。',
  setterGroups: [
    {
      key: 'basic',
      label: '基础',
      category: 'data',
      icon: 'Box',
      defaultOpen: true,
      order: 10,
    },
    {
      key: 'state',
      label: '状态',
      category: 'interaction',
      icon: 'MousePointer2',
      order: 20,
    },
    {
      key: 'advanced',
      label: '高级能力',
      category: 'advanced',
      icon: 'Shield',
      order: 30,
    },
  ],
  props: defineContractProps({
    key: {
      type: 'string',
      required: true,
      allowExpression: true,
      description: '对应 activeKey 的 key，作为 React child key 使用',
      setterGroup: 'basic',
    },
    title: {
      type: 'any',
      required: true,
      allowExpression: true,
      description: '选项卡头显示文字或节点',
      setterGroup: 'basic',
      setter: 'text',
    },
    disabled: {
      type: 'boolean',
      default: false,
      allowExpression: true,
      description: '是否禁用',
      setterGroup: 'state',
    },
    forceRender: {
      type: 'boolean',
      default: false,
      allowExpression: true,
      description: '被隐藏时是否渲染 DOM 结构',
      setterGroup: 'state',
    },
    destroyOnClose: {
      type: 'boolean',
      default: false,
      allowExpression: true,
      description: '不可见时是否销毁 DOM 结构',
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
      allowExpression: true,
      description: '根节点样式对象',
      setterGroup: 'advanced',
      setter: 'json',
    },
  }),
  events: {},
  slots: {},
  children: {
    type: 'nodes',
    description: '选项卡面板内容',
  },
};
