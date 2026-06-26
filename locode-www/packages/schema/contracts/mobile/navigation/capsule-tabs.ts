import {
  COMPONENT_CONTRACT_V1_VERSION,
  defineContractProps,
  type ComponentContract,
} from '../../../types/contract';

export const mobileCapsuleTabsContract: ComponentContract = {
  componentType: 'CapsuleTabs',
  runtimeType: 'antdMobile.CapsuleTabs',
  category: 'navigation',
  icon: 'PanelTop',
  version: COMPONENT_CONTRACT_V1_VERSION,
  description: '内容组之间进行导航切换的胶囊样式选项卡。',
  usageScenario: '选项卡的另一种样式，用在展示型界面的列表或模块中。',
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
      description: '当前激活 tab 面板的 key',
      setterGroup: 'basic',
    },
    defaultActiveKey: {
      type: 'string',
      allowExpression: true,
      description: '初始化选中面板的 key；未设置 activeKey 时生效',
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
    description: 'CapsuleTabs.Tab 子节点列表',
  },
};

export const mobileCapsuleTabsTabContract: ComponentContract = {
  componentType: 'CapsuleTabs.Tab',
  runtimeType: 'antdMobile.CapsuleTabs.Tab',
  category: 'navigation',
  icon: 'PanelTop',
  version: COMPONENT_CONTRACT_V1_VERSION,
  description: 'CapsuleTabs 中的单个胶囊选项卡面板。',
  usageScenario: '需要为 CapsuleTabs 定义一个标题、key 和对应内容面板时使用。',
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
