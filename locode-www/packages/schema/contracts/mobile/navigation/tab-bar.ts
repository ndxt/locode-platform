import {
  COMPONENT_CONTRACT_V1_VERSION,
  defineContractProps,
  type ComponentContract,
} from '../../../types/contract';

export const mobileTabBarContract: ComponentContract = {
  componentType: 'TabBar',
  runtimeType: 'antdMobile.TabBar',
  category: 'navigation',
  icon: 'PanelBottom',
  version: COMPONENT_CONTRACT_V1_VERSION,
  description: '页面底部导航标签。',
  usageScenario: '适用于在不同页面之间进行切换。',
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
    safeArea: {
      type: 'boolean',
      default: false,
      allowExpression: true,
      description: '是否开启安全区适配',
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
    onChange: {
      description: '切换面板的回调',
      params: [{ name: 'key', type: 'string' }],
    },
  },
  slots: {},
  children: {
    type: 'nodes',
    description: 'TabBar.Item 子节点列表',
  },
};

export const mobileTabBarItemContract: ComponentContract = {
  componentType: 'TabBar.Item',
  runtimeType: 'antdMobile.TabBar.Item',
  category: 'navigation',
  icon: 'Square',
  version: COMPONENT_CONTRACT_V1_VERSION,
  description: 'TabBar 中的单个导航项。',
  usageScenario: '需要为底部导航栏定义单个入口、图标、标题和徽标时使用。',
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
      key: 'icon',
      label: '图标',
      category: 'style',
      icon: 'Box',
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
      description: '标题文字或节点',
      setterGroup: 'basic',
      setter: 'text',
    },
    badge: {
      type: 'any',
      allowExpression: true,
      description: '徽标内容，同 Badge 的 content 属性',
      setterGroup: 'basic',
      setter: 'text',
    },
    icon: {
      type: 'SchemaNode',
      allowExpression: true,
      description: '图标节点；函数式 active 图标后续由图标资源能力增强',
      setterGroup: 'icon',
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
      description: '点击事件的回调',
      params: [],
    },
  },
  slots: {},
  children: {
    type: 'none',
    description: 'TabBar.Item 内容由 title、icon 和 badge 属性提供',
  },
};
