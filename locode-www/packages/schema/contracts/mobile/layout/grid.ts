import {
  COMPONENT_CONTRACT_V1_VERSION,
  defineContractProps,
  type ComponentContract,
  type ContractProp,
} from '../../../types/contract';

const mobileGridGapProp: ContractProp = {
  type: 'string',
  allowExpression: true,
  description: '格子间距，对应 --gap',
};

const mobileGridGapHorizontalProp: ContractProp = {
  type: 'string',
  allowExpression: true,
  description: '水平方向的格子间距，对应 --gap-horizontal',
};

const mobileGridGapVerticalProp: ContractProp = {
  type: 'string',
  allowExpression: true,
  description: '垂直方向的格子间距，对应 --gap-vertical',
};

export const mobileGridStyleShape: Record<string, ContractProp> = {
  '--gap': mobileGridGapProp,
  '--gap-horizontal': mobileGridGapHorizontalProp,
  '--gap-vertical': mobileGridGapVerticalProp,
};

export const mobileGridContract: ComponentContract = {
  componentType: 'Grid',
  runtimeType: 'antdMobile.Grid',
  category: 'layout',
  icon: 'Grid3X3',
  version: COMPONENT_CONTRACT_V1_VERSION,
  description: '用于业务中多个子功能的导航。',
  usageScenario: '在推荐性质较强的移动端页面中作为功能入口使用，例如首页宫格导航。',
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
    columns: {
      type: 'number',
      default: 3,
      required: true,
      allowExpression: true,
      description: '列数，官方组件必填；编辑器新建默认 3',
      setterGroup: 'basic',
    },
    gap: {
      type: 'any',
      default: 0,
      allowExpression: true,
      description: '格子之间的间距，可为 number、string 或 [水平, 垂直]',
      setterGroup: 'appearance',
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
      shape: mobileGridStyleShape,
      allowExpression: true,
      description: '根节点样式对象，支持 Grid CSS 变量',
      setterGroup: 'appearance',
      setter: {
        type: 'object',
        layout: 'compactObject',
        columns: [
          { key: '--gap', label: '间距', prop: mobileGridGapProp },
          { key: '--gap-horizontal', label: '水平间距', prop: mobileGridGapHorizontalProp },
          { key: '--gap-vertical', label: '垂直间距', prop: mobileGridGapVerticalProp },
        ],
      },
    },
  }),
  events: {},
  slots: {},
  children: {
    type: 'nodes',
    description: 'Grid.Item 子节点列表',
  },
};

export const mobileGridItemContract: ComponentContract = {
  componentType: 'Grid.Item',
  runtimeType: 'antdMobile.Grid.Item',
  category: 'layout',
  icon: 'Square',
  version: COMPONENT_CONTRACT_V1_VERSION,
  description: 'Grid 中的单个格子。',
  usageScenario: '需要在 Grid 中配置单个功能入口、内容块或跨列格子时使用。',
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
    span: {
      type: 'number',
      default: 1,
      allowExpression: true,
      description: '格子跨度',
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
      allowExpression: true,
      description: '根节点样式对象',
      setterGroup: 'advanced',
      setter: 'json',
    },
  }),
  events: {
    onClick: {
      description: '点击事件',
      params: [{ name: 'event', type: 'React.MouseEvent<HTMLDivElement, MouseEvent>' }],
    },
  },
  slots: {},
  children: {
    type: 'nodes',
    description: '格子内容',
  },
};
