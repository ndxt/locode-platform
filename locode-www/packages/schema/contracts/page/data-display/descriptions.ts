import {
  defineContractProps,
  COMPONENT_CONTRACT_V1_VERSION,
  type ComponentContract,
} from '../../../types/contract';

// Descriptions 组件
export const descriptionsContract: ComponentContract = {
  componentType: 'Descriptions',
  runtimeType: 'antd.Descriptions',
  category: 'data-display',
  icon: 'AlignJustify',
  usageScenario: '展示详情键值对信息（如事项基本信息、订单详情）',
  version: COMPONENT_CONTRACT_V1_VERSION,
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
      key: 'items',
      label: '项目设置',
      category: 'data',
      icon: 'Columns3',
      order: 20,
    },
    {
      key: 'visual',
      label: '视觉样式',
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
    dataSource: {
      type: 'any',
      allowExpression: true,
      description:
        '详情数据源对象，例如 {{ state.detail }}；子级 Descriptions.Item.props.name 会从这里取值。',
      setter: 'expression',
      setterGroup: 'basic',
    },
    title: {
      type: 'SchemaNode',
      description: '描述列表的标题',
      setterGroup: 'basic',
    },
    extra: {
      type: 'SchemaNode',
      description: '描述列表的操作区域，显示在右上方',
      setterGroup: 'advanced',
    },
    bordered: {
      type: 'boolean',
      default: false,
      allowExpression: true,
      description: '是否展示边框',
      setterGroup: 'visual',
    },
    column: {
      type: 'any',
      default: 3,
      allowExpression: true,
      description: '一行的 DescriptionItems 数量',
      setterGroup: 'visual',
    },
    layout: {
      type: 'enum',
      enum: ['horizontal', 'vertical'],
      default: 'horizontal',
      allowExpression: true,
      description: '描述布局',
      setterGroup: 'visual',
    },
    size: {
      type: 'enum',
      enum: ['default', 'middle', 'small'],
      allowExpression: true,
      description: '设置列表的大小',
      setterGroup: 'visual',
    },
    colon: {
      type: 'boolean',
      default: true,
      allowExpression: true,
      description: '是否显示 label 后面的冒号',
      setterGroup: 'visual',
    },
    items: {
      type: 'array',
      allowExpression: true,
      description: '描述列表项配置。编辑器中优先通过 Descriptions.Item 子节点维护。',
      setterGroup: 'items',
    },
    labelStyle: {
      type: 'object',
      deprecated: true,
      deprecatedMessage: '请使用 styles.label 替换',
      description: '自定义标签样式（已废弃）',
      setterGroup: 'visual',
      setter: 'textarea',
    },
    contentStyle: {
      type: 'object',
      deprecated: true,
      deprecatedMessage: '请使用 styles.content 替换',
      description: '自定义内容样式（已废弃）',
      setterGroup: 'visual',
      setter: 'textarea',
    },
  }),
  events: {},
  slots: {},
  children: {
    type: 'nodes',
    description: 'Descriptions.Item 列表',
  },
};

// Descriptions.Item
export const descriptionsItemContract: ComponentContract = {
  componentType: 'Descriptions.Item',
  runtimeType: 'antd.Descriptions.Item',
  category: 'data-display',
  icon: 'Minus',
  version: COMPONENT_CONTRACT_V1_VERSION,
  props: defineContractProps({
    name: {
      type: 'any',
      allowExpression: true,
      description: '绑定父级 Descriptions.dataSource 中的字段，支持 applicant 或 department.name。',
      setter: 'text',
    },
    label: {
      type: 'SchemaNode',
      description: '内容的描述',
    },
    span: {
      type: 'any',
      default: 1,
      allowExpression: true,
      description: '包含列的数量',
    },
    labelStyle: {
      type: 'object',
      deprecated: true,
      deprecatedMessage: '请使用 styles.label 替换',
      description: '自定义标签样式（已废弃）',
    },
    contentStyle: {
      type: 'object',
      deprecated: true,
      deprecatedMessage: '请使用 styles.content 替换',
      description: '自定义内容样式（已废弃）',
    },
  }),
  events: {},
  slots: {},
  children: {
    type: 'mixed',
    description: '内容/绑定值',
  },
};
