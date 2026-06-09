import {
  COMPONENT_CONTRACT_V1_VERSION,
  defineContractProps,
  type ComponentContract,
  type ContractProp,
} from '../../../types/contract';

const indexBarStickyOffsetTopProp: ContractProp = {
  type: 'string',
  allowExpression: true,
  description: '锚点自动吸顶时与顶部的距离，对应 --sticky-offset-top',
};

export const mobileIndexBarStyleShape: Record<string, ContractProp> = {
  '--sticky-offset-top': indexBarStickyOffsetTopProp,
};

export const mobileIndexBarContract: ComponentContract = {
  componentType: 'IndexBar',
  runtimeType: 'antdMobile.IndexBar',
  category: 'navigation',
  icon: 'List',
  version: COMPONENT_CONTRACT_V1_VERSION,
  description: '根据字母 A 到 Z 排列内容。',
  usageScenario: '适用于列表的分类显示和快速定位。',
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
    sticky: {
      type: 'boolean',
      default: true,
      allowExpression: true,
      description: '是否开启锚点自动吸顶',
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
      shape: mobileIndexBarStyleShape,
      allowExpression: true,
      description: '根节点样式对象，支持 IndexBar CSS 变量',
      setterGroup: 'appearance',
      setter: {
        type: 'object',
        layout: 'compactObject',
        columns: [
          { key: '--sticky-offset-top', label: '吸顶偏移', prop: indexBarStickyOffsetTopProp },
        ],
      },
    },
  }),
  events: {
    onIndexChange: {
      description: '当锚点变化时回调',
      params: [{ name: 'index', type: 'string' }],
    },
  },
  slots: {},
  children: {
    type: 'nodes',
    description: 'IndexBar.Panel 子节点列表',
  },
};

export const mobileIndexBarPanelContract: ComponentContract = {
  componentType: 'IndexBar.Panel',
  runtimeType: 'antdMobile.IndexBar.Panel',
  category: 'navigation',
  icon: 'PanelTop',
  version: COMPONENT_CONTRACT_V1_VERSION,
  description: 'IndexBar 中的单个索引分组面板。',
  usageScenario: '需要为 IndexBar 定义索引、侧边索引显示内容和主内容区分组标题时使用。',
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
      key: 'advanced',
      label: '高级能力',
      category: 'advanced',
      icon: 'Shield',
      order: 20,
    },
  ],
  props: defineContractProps({
    index: {
      type: 'string',
      required: true,
      allowExpression: true,
      description: '索引，不可以重复',
      setterGroup: 'basic',
    },
    title: {
      type: 'any',
      allowExpression: true,
      description: '左侧主内容区的分组标题，默认取 index',
      setterGroup: 'basic',
      setter: 'text',
    },
    brief: {
      type: 'any',
      allowExpression: true,
      description: '右侧索引条中的显示内容，默认取 index 的第一个字符',
      setterGroup: 'basic',
      setter: 'text',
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
    description: '分组面板内容',
  },
};
