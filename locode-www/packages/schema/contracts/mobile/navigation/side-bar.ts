import {
  COMPONENT_CONTRACT_V1_VERSION,
  defineContractProps,
  type ComponentContract,
  type ContractProp,
} from '../../../types/contract';

const sideBarWidthProp: ContractProp = {
  type: 'string',
  allowExpression: true,
  description: '侧边导航宽度，对应 --width',
};

const sideBarHeightProp: ContractProp = {
  type: 'string',
  allowExpression: true,
  description: '侧边导航高度，对应 --height',
};

const sideBarItemBorderRadiusProp: ContractProp = {
  type: 'string',
  allowExpression: true,
  description: '当前激活 item 的圆角，对应 --item-border-radius',
};

const sideBarBackgroundColorProp: ContractProp = {
  type: 'string',
  allowExpression: true,
  description: '背景颜色，对应 --background-color',
  setter: 'color',
};

export const mobileSideBarStyleShape: Record<string, ContractProp> = {
  '--width': sideBarWidthProp,
  '--height': sideBarHeightProp,
  '--item-border-radius': sideBarItemBorderRadiusProp,
  '--background-color': sideBarBackgroundColorProp,
};

export const mobileSideBarContract: ComponentContract = {
  componentType: 'SideBar',
  runtimeType: 'antdMobile.SideBar',
  category: 'navigation',
  icon: 'PanelLeft',
  version: COMPONENT_CONTRACT_V1_VERSION,
  description: '垂直展示导航栏。',
  usageScenario: '需要用户快速导航至某一项内容集合，并在多个内容之间来回切换时使用。',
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
      description: '当前激活 item 的 key',
      setterGroup: 'basic',
    },
    defaultActiveKey: {
      type: 'string',
      allowExpression: true,
      description: '初始化选中 item 的 key；未设置 activeKey 时生效',
      setterGroup: 'basic',
    },
    className: {
      type: 'string',
      allowExpression: true,
      description: '根节点类名',
      setterGroup: 'advanced',
    },
    style: {
      type: 'object',
      shape: mobileSideBarStyleShape,
      allowExpression: true,
      description: '根节点样式对象，支持 SideBar CSS 变量',
      setterGroup: 'appearance',
      setter: {
        type: 'object',
        layout: 'compactObject',
        columns: [
          { key: '--width', label: '宽度', prop: sideBarWidthProp },
          { key: '--height', label: '高度', prop: sideBarHeightProp },
          { key: '--item-border-radius', label: '激活圆角', prop: sideBarItemBorderRadiusProp },
          { key: '--background-color', label: '背景色', prop: sideBarBackgroundColorProp },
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
    description: 'SideBar.Item 子节点列表',
  },
};

export const mobileSideBarItemContract: ComponentContract = {
  componentType: 'SideBar.Item',
  runtimeType: 'antdMobile.SideBar.Item',
  category: 'navigation',
  icon: 'Square',
  version: COMPONENT_CONTRACT_V1_VERSION,
  description: 'SideBar 中的单个导航项。',
  usageScenario: '需要为侧边导航定义单个分类入口、标题和徽标时使用。',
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
      allowExpression: true,
      description: '显示内容',
      setterGroup: 'basic',
      setter: 'text',
    },
    badge: {
      type: 'any',
      allowExpression: true,
      description: '徽标内容',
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
    type: 'none',
    description: 'SideBar.Item 内容由 title 和 badge 属性提供',
  },
};
