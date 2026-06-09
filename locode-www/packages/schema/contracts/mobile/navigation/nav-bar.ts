import {
  COMPONENT_CONTRACT_V1_VERSION,
  defineContractProps,
  type ComponentContract,
  type ContractProp,
} from '../../../types/contract';

const navBarHeightProp: ContractProp = {
  type: 'string',
  allowExpression: true,
  description: '导航栏高度，对应 --height',
};

const navBarBorderBottomProp: ContractProp = {
  type: 'string',
  allowExpression: true,
  description: '导航栏下边框，对应 --border-bottom',
};

export const mobileNavBarStyleShape: Record<string, ContractProp> = {
  '--height': navBarHeightProp,
  '--border-bottom': navBarBorderBottomProp,
};

export const mobileNavBarContract: ComponentContract = {
  componentType: 'NavBar',
  runtimeType: 'antdMobile.NavBar',
  category: 'navigation',
  icon: 'PanelTop',
  version: COMPONENT_CONTRACT_V1_VERSION,
  description: '为页面提供全局性的导航功能。',
  usageScenario: '需要显示当前页面内容的标题和操作时使用。',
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
      key: 'slots',
      label: '内容区',
      category: 'data',
      icon: 'Columns3',
      order: 20,
    },
    {
      key: 'appearance',
      label: '外观',
      category: 'style',
      icon: 'Palette',
      order: 30,
    },
    {
      key: 'advanced',
      label: '高级能力',
      category: 'advanced',
      icon: 'Shield',
      order: 40,
    },
  ],
  props: defineContractProps({
    back: {
      type: 'any',
      default: '',
      allowExpression: true,
      description: '返回区域的文字；设为 null 时返回区域和 backIcon 都不渲染',
      setterGroup: 'basic',
      setter: 'text',
    },
    backIcon: {
      type: 'any',
      default: true,
      allowExpression: true,
      description: '是否显示返回箭头，也可以传入自定义 ReactNode',
      setterGroup: 'basic',
      setter: 'json',
    },
    left: {
      type: 'SchemaNode',
      allowExpression: true,
      description: '左侧内容，渲染在返回区域的右侧',
      setterGroup: 'slots',
    },
    right: {
      type: 'SchemaNode',
      allowExpression: true,
      description: '右侧内容',
      setterGroup: 'slots',
    },
    className: {
      type: 'string',
      allowExpression: true,
      description: '根节点类名',
      setterGroup: 'advanced',
    },
    style: {
      type: 'object',
      shape: mobileNavBarStyleShape,
      allowExpression: true,
      description: '根节点样式对象，支持 NavBar CSS 变量',
      setterGroup: 'appearance',
      setter: {
        type: 'object',
        layout: 'compactObject',
        columns: [
          { key: '--height', label: '高度', prop: navBarHeightProp },
          { key: '--border-bottom', label: '下边框', prop: navBarBorderBottomProp },
        ],
      },
    },
  }),
  events: {
    onBack: {
      description: '点击返回区域后的回调',
      params: [],
    },
  },
  slots: {},
  children: {
    type: 'mixed',
    description: '导航栏标题',
    default: '标题',
  },
};
