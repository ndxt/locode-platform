import {
  COMPONENT_CONTRACT_V1_VERSION,
  defineContractProps,
  type ComponentContract,
  type ContractProp,
} from '../../../types/contract';

export const mobileSpaceDirectionOptions = ['horizontal', 'vertical'];

export const mobileSpaceAlignOptions = ['start', 'end', 'center', 'baseline'];

export const mobileSpaceJustifyOptions = [
  'start',
  'end',
  'center',
  'between',
  'around',
  'evenly',
  'stretch',
];

const mobileSpaceGapProp: ContractProp = {
  type: 'string',
  allowExpression: true,
  description: '间距大小，对应 --gap',
};

const mobileSpaceGapHorizontalProp: ContractProp = {
  type: 'string',
  allowExpression: true,
  description: '水平方向的间距大小，对应 --gap-horizontal',
};

const mobileSpaceGapVerticalProp: ContractProp = {
  type: 'string',
  allowExpression: true,
  description: '垂直方向的间距大小，对应 --gap-vertical',
};

export const mobileSpaceStyleShape: Record<string, ContractProp> = {
  '--gap': mobileSpaceGapProp,
  '--gap-horizontal': mobileSpaceGapHorizontalProp,
  '--gap-vertical': mobileSpaceGapVerticalProp,
};

export const mobileSpaceContract: ComponentContract = {
  componentType: 'Space',
  runtimeType: 'antdMobile.Space',
  category: 'layout',
  icon: 'GripHorizontal',
  version: COMPONENT_CONTRACT_V1_VERSION,
  description: '元素排列中保持相同的宽度。',
  usageScenario: '多个元素需要按照水平或垂直方向保持相同间距时使用。',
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
      key: 'alignment',
      label: '对齐',
      category: 'style',
      icon: 'AlignCenter',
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
    direction: {
      type: 'enum',
      enum: mobileSpaceDirectionOptions,
      default: 'horizontal',
      allowExpression: true,
      description: '间距方向',
      setterGroup: 'basic',
    },
    align: {
      type: 'enum',
      enum: mobileSpaceAlignOptions,
      allowExpression: true,
      description: '交叉轴对齐方式',
      setterGroup: 'alignment',
    },
    justify: {
      type: 'enum',
      enum: mobileSpaceJustifyOptions,
      allowExpression: true,
      description: '主轴对齐方式',
      setterGroup: 'alignment',
    },
    wrap: {
      type: 'boolean',
      default: false,
      allowExpression: true,
      description: '是否自动换行，仅在 horizontal 时有效',
      setterGroup: 'basic',
      dependsOn: { field: 'direction', op: 'eq', value: 'horizontal' },
    },
    block: {
      type: 'boolean',
      default: false,
      allowExpression: true,
      description: '是否渲染为块级元素',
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
      shape: mobileSpaceStyleShape,
      allowExpression: true,
      description: '根节点样式对象，支持 Space CSS 变量',
      setterGroup: 'appearance',
      setter: {
        type: 'object',
        layout: 'compactObject',
        columns: [
          { key: '--gap', label: '间距', prop: mobileSpaceGapProp },
          { key: '--gap-horizontal', label: '水平间距', prop: mobileSpaceGapHorizontalProp },
          { key: '--gap-vertical', label: '垂直间距', prop: mobileSpaceGapVerticalProp },
        ],
      },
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
    description: '按间距排列的子元素列表',
  },
};
