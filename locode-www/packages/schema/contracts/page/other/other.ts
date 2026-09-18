import {
  defineContractProps,
  COMPONENT_CONTRACT_V1_VERSION,
  type ComponentContract,
} from '../../../types/contract';

// Affix
export const affixContract: ComponentContract = {
  componentType: 'Affix',
  runtimeType: 'antd.Affix',
  category: 'other',
  icon: 'Pin',
  version: COMPONENT_CONTRACT_V1_VERSION,
  props: defineContractProps({
    offsetBottom: {
      type: 'number',
      allowExpression: true,
      description: '距离窗口底部达到指定偏移量后触发',
    },
    offsetTop: {
      type: 'number',
      default: 0,
      allowExpression: true,
      description: '距离窗口顶部达到指定偏移量后触发',
    },
    target: {
      type: 'function',
      description: '设置 Affix 需要监听其滚动事件的元素',
    },
    onChange: {
      type: 'function',
      deprecated: true,
      deprecatedMessage: '请使用 onVisibleChange',
      description: '固定状态改变时触发的回调函数（已废弃）',
    },
  }),
  events: {
    onVisibleChange: {
      description: '固定状态改变时触发的回调函数',
      params: [{ name: 'visible', type: 'boolean' }],
    },
  },
  slots: {},
  children: {
    type: 'node',
    description: '固定内容',
  },
};

// App
export const appContract: ComponentContract = {
  componentType: 'App',
  runtimeType: 'antd.App',
  category: 'other',
  icon: 'AppWindow',
  version: COMPONENT_CONTRACT_V1_VERSION,
  props: defineContractProps({
    component: {
      type: 'any',
      default: false,
      description: '配置 ConfigProvider 的 component 属性',
    },
    direction: {
      type: 'enum',
      enum: ['ltr', 'rtl'],
      default: 'ltr',
      allowExpression: true,
      description: '设置组件的布局方向',
    },
  }),
  events: {},
  slots: {},
  children: {
    type: 'nodes',
    description: '应用内容',
  },
};

// ConfigProvider
export const configProviderContract: ComponentContract = {
  componentType: 'ConfigProvider',
  runtimeType: 'antd.ConfigProvider',
  category: 'other',
  icon: 'Settings',
  version: COMPONENT_CONTRACT_V1_VERSION,
  props: defineContractProps({
    autoInsertSpaceInButton: {
      type: 'boolean',
      allowExpression: true,
      description: '设置 Button 的子元素在两个汉字之间是否添加空格',
    },
    componentDisabled: {
      type: 'boolean',
      allowExpression: true,
      description: '设置所有子组件的 disabled',
    },
    componentSize: {
      type: 'enum',
      enum: ['small', 'middle', 'large'],
      allowExpression: true,
      description: '设置所有子组件的大小',
    },
    csp: {
      type: 'object',
      allowExpression: true,
      description: '设置 Content Security Policy 配置',
    },
    direction: {
      type: 'enum',
      enum: ['ltr', 'rtl'],
      default: 'ltr',
      allowExpression: true,
      description: '设置组件的布局方向',
    },
    getPopupContainer: {
      type: 'function',
      description: '指定弹出框的父级容器',
    },
    getTargetContainer: {
      type: 'function',
      description: '设置 Affix 的目标容器',
    },
    locale: {
      type: 'object',
      allowExpression: true,
      description: '语言包配置',
    },
    popupMatchSelectWidth: {
      type: 'any',
      default: true,
      allowExpression: true,
      description: '下拉菜单和选择器同宽',
    },
    popupOverflow: {
      type: 'enum',
      enum: ['viewport', 'scroll'],
      default: 'viewport',
      allowExpression: true,
      description: 'Select 类组件弹层展示逻辑',
    },
    prefixCls: {
      type: 'string',
      default: 'ant',
      allowExpression: true,
      description: '设置统一样式前缀',
    },
    renderEmpty: {
      type: 'function',
      description: '自定义组件空状态',
    },
    theme: {
      type: 'object',
      allowExpression: true,
      description: '设置主题',
    },
    virtual: {
      type: 'boolean',
      default: true,
      allowExpression: true,
      description: '设置虚拟滚动',
    },
    warning: {
      type: 'object',
      allowExpression: true,
      description: '设置警告等级',
    },
    form: {
      type: 'object',
      allowExpression: true,
      description: '设置 Form 的配置',
    },
    input: {
      type: 'object',
      allowExpression: true,
      description: '设置 Input 的配置',
    },
    pagination: {
      type: 'object',
      allowExpression: true,
      description: '设置 Pagination 的配置',
    },
    space: {
      type: 'object',
      allowExpression: true,
      description: '设置 Space 的配置',
    },
    table: {
      type: 'object',
      allowExpression: true,
      description: '设置 Table 的配置',
    },
    select: {
      type: 'object',
      allowExpression: true,
      description: '设置 Select 的配置',
    },
    button: {
      type: 'object',
      allowExpression: true,
      description: '设置 Button 的配置',
    },
    wave: {
      type: 'object',
      allowExpression: true,
      description: '设置水波纹效果配置',
    },
  }),
  events: {},
  slots: {},
  children: {
    type: 'nodes',
    description: '应用内容',
  },
};

// BackTop (已集成到 FloatButton.BackTop，这里单独提供)
export const backTopContract: ComponentContract = {
  componentType: 'BackTop',
  runtimeType: 'antd.BackTop',
  category: 'other',
  icon: 'ArrowUp',
  version: COMPONENT_CONTRACT_V1_VERSION,
  props: defineContractProps({
    duration: {
      type: 'number',
      default: 450,
      allowExpression: true,
      description: '回到顶部所需时间（ms）',
    },
    target: {
      type: 'function',
      description: '设置需要监听滚动事件的元素',
    },
    visibilityHeight: {
      type: 'number',
      default: 400,
      allowExpression: true,
      description: '滚动高度达到此参数值才出现',
    },
  }),
  events: {
    onClick: {
      description: '点击按钮的回调函数',
      params: [],
    },
  },
  slots: {},
  children: {
    type: 'node',
    description: '自定义内容',
  },
};

export const agentBubbleContract: ComponentContract = {
  componentType: 'AgentBubble',
  runtimeType: 'locode.AgentBubble',
  category: 'other',
  icon: 'BotMessageSquare',
  version: COMPONENT_CONTRACT_V1_VERSION,
  description: '面向应用最终用户的 AI 聊天气泡，连接后端 Agent Profile。',
  setterGroups: [
    { key: 'basic', label: '基础', category: 'data', icon: 'Bot', defaultOpen: true, order: 10 },
    { key: 'knowledge', label: '知识库', category: 'data', icon: 'BookOpen', order: 20 },
    { key: 'tools', label: '工具', category: 'data', icon: 'Wrench', order: 30 },
    { key: 'display', label: '布局', category: 'style', icon: 'PanelTop', order: 40 },
    { key: 'upload', label: '上传', category: 'data', icon: 'Paperclip', order: 50 },
    { key: 'sidebar', label: '侧栏', category: 'style', icon: 'PanelLeft', order: 60 },
    { key: 'messages', label: '消息', category: 'style', icon: 'MessageSquare', order: 70 },
    { key: 'input', label: '输入框', category: 'interaction', icon: 'TextCursorInput', order: 80 },
  ],
  props: defineContractProps({
    agentProfileId: {
      type: 'string',
      required: true,
      allowExpression: true,
      setter: 'text',
      setterGroup: 'basic',
      description: '后端 Agent Profile 标识。Prompt、知识库、MCP 与工具权限均由后端 Profile 管理。',
    },
    modelSelection: {
      type: 'string',
      allowExpression: true,
      setter: {
        type: 'commandEnum',
        commandId: 'locode.agent.listRuntimeModelOptions',
      },
      setterGroup: 'basic',
      description: '当前组件使用的模型。为空时跟随后端 Agent Profile 或运行时默认模型。',
    },
    knowledgeBaseId: {
      type: 'string',
      allowExpression: true,
      setter: {
        type: 'commandEnum',
        commandId: 'locode.agent.listKnowledgeBaseOptions',
      },
      setterGroup: 'knowledge',
      description: '当前组件绑定的应用知识库。为空时只使用 Agent Profile 默认知识。',
    },
    knowledgeFileIds: {
      type: 'array',
      items: { type: 'string' },
      allowExpression: true,
      setter: 'stringList',
      setterGroup: 'knowledge',
      description: '可选的知识文档 fileId 白名单。为空时使用知识库内全部文档。',
    },
    toolSetId: {
      type: 'string',
      allowExpression: true,
      setter: {
        type: 'commandEnum',
        commandId: 'locode.agent.listRuntimeToolSetOptions',
      },
      setterGroup: 'tools',
      description: '当前组件允许调用的业务工具集。为空时不开放业务接口调用。',
    },
    title: {
      type: 'string',
      default: 'AI 助手',
      allowExpression: true,
      setter: 'text',
      setterGroup: 'basic',
      description: '聊天窗口标题。',
    },
    welcomeMessage: {
      type: 'string',
      default: '您好，请问有什么可以帮您？',
      allowExpression: true,
      setter: 'textarea',
      setterGroup: 'basic',
      description: '首次打开时展示的欢迎语。',
    },
    placeholder: {
      type: 'string',
      allowExpression: true,
      setter: 'text',
      setterGroup: 'input',
      description: '输入框占位提示，留空时随发送快捷键自动生成。',
    },
    displayMode: {
      type: 'enum',
      enum: ['floating', 'inline'],
      default: 'floating',
      allowExpression: true,
      setter: 'enum',
      setterGroup: 'display',
      description: '展示形态：悬浮气泡或内嵌聊天面板。',
    },
    fillContainer: {
      type: 'boolean',
      default: false,
      allowExpression: true,
      setterGroup: 'display',
      description:
        '内嵌模式下撑满父容器宽高，忽略窗口宽高及视口高度限制。父容器需设置明确高度或由 flex/grid 布局分配高度。',
      dependsOn: { field: 'displayMode', value: 'inline' },
    },
    defaultOpen: {
      type: 'boolean',
      default: false,
      allowExpression: true,
      setterGroup: 'display',
      description: '悬浮模式下是否默认打开聊天窗口。',
      dependsOn: { field: 'displayMode', value: 'floating' },
    },
    position: {
      type: 'enum',
      enum: ['right-bottom', 'right-top', 'left-bottom', 'left-top'],
      default: 'right-bottom',
      allowExpression: true,
      setter: 'enum',
      setterGroup: 'display',
      description: '悬浮气泡位置。',
      dependsOn: { field: 'displayMode', value: 'floating' },
    },
    width: {
      type: 'number',
      default: 420,
      allowExpression: true,
      setterGroup: 'display',
      description: '聊天窗口期望宽度；可随父容器缩小，不设置最小宽度。',
      dependsOn: {
        any: [
          { field: 'displayMode', op: 'ne', value: 'inline' },
          { field: 'fillContainer', op: 'ne', value: true },
        ],
      },
    },
    height: {
      type: 'number',
      default: 620,
      allowExpression: true,
      setterGroup: 'display',
      description: '聊天窗口高度。',
      dependsOn: {
        any: [
          { field: 'displayMode', op: 'ne', value: 'inline' },
          { field: 'fillContainer', op: 'ne', value: true },
        ],
      },
    },
    allowUpload: {
      type: 'boolean',
      default: true,
      allowExpression: true,
      setterGroup: 'upload',
      description: '是否允许最终用户上传文件参与问答。',
    },
    maxFiles: {
      type: 'number',
      default: 5,
      allowExpression: true,
      setterGroup: 'upload',
      description: '单次会话最多上传文件数量。',
      dependsOn: { field: 'allowUpload', value: true },
    },
    accept: {
      type: 'string',
      default: '.txt,.md,.json,.csv,.pdf,.doc,.docx',
      allowExpression: true,
      setter: 'text',
      setterGroup: 'upload',
      description: '允许上传的文件类型。',
      dependsOn: { field: 'allowUpload', value: true },
    },
    uploadTitle: {
      type: 'string',
      default: '上传文件',
      allowExpression: true,
      setter: 'text',
      setterGroup: 'upload',
      description: '上传区域标题。',
      dependsOn: { field: 'allowUpload', value: true },
    },
    uploadDescription: {
      type: 'string',
      default: '支持文档、PDF 和文本文件',
      allowExpression: true,
      setter: 'text',
      setterGroup: 'upload',
      description: '上传区域说明。',
      dependsOn: { field: 'allowUpload', value: true },
    },
    showSources: {
      type: 'boolean',
      default: true,
      allowExpression: true,
      setterGroup: 'messages',
      description: '回答后是否展示知识来源。',
    },
    showConversationList: {
      type: 'boolean',
      default: true,
      allowExpression: true,
      setterGroup: 'sidebar',
      description: '是否展示会话侧栏。目前仅展示当前会话，不加载历史会话。',
    },
    showHeader: {
      type: 'boolean',
      default: true,
      allowExpression: true,
      setterGroup: 'display',
      description: '显示聊天面板标题栏。',
    },
    attachmentDisplay: {
      type: 'enum',
      default: 'compact',
      allowExpression: true,
      setter: 'enum',
      setterGroup: 'upload',
      description: '附件布局：紧凑按钮或常驻上传区。',
      enum: [
        { value: 'compact', label: '紧凑按钮' },
        { value: 'dropzone', label: '常驻上传区' },
      ],
      dependsOn: { field: 'allowUpload', value: true },
    },
    allowDragUpload: {
      type: 'boolean',
      default: true,
      allowExpression: true,
      setterGroup: 'upload',
      description: '允许将文件拖入聊天面板。',
      dependsOn: { field: 'allowUpload', value: true },
    },
    allowPasteUpload: {
      type: 'boolean',
      default: true,
      allowExpression: true,
      setterGroup: 'upload',
      description: '允许在输入框内粘贴文件。',
      dependsOn: { field: 'allowUpload', value: true },
    },
    conversationListWidth: {
      type: 'number',
      default: 200,
      allowExpression: true,
      setterGroup: 'sidebar',
      description: '会话侧栏宽度，120–360px。',
      dependsOn: { field: 'showConversationList', value: true },
    },
    conversationListCollapsible: {
      type: 'boolean',
      default: true,
      allowExpression: true,
      setterGroup: 'sidebar',
      description: '允许手动折叠侧栏；窄于600px时始终以抽屉展示。',
      dependsOn: { field: 'showConversationList', value: true },
    },
    defaultConversationListCollapsed: {
      type: 'boolean',
      default: false,
      allowExpression: true,
      setterGroup: 'sidebar',
      description: '侧栏初始是否收起。',
      dependsOn: {
        all: [
          { field: 'showConversationList', value: true },
          { field: 'conversationListCollapsible', value: true },
        ],
      },
    },
    showAvatar: {
      type: 'boolean',
      default: false,
      allowExpression: true,
      setterGroup: 'messages',
      description: '显示用户与助手头像。',
    },
    userBubbleVariant: {
      type: 'enum',
      default: 'filled',
      allowExpression: true,
      setter: 'enum',
      setterGroup: 'messages',
      description: '用户消息气泡样式。',
      enum: [
        { value: 'filled', label: '填充' },
        { value: 'outlined', label: '描边' },
        { value: 'shadow', label: '阴影' },
        { value: 'borderless', label: '无边框' },
      ],
    },
    assistantBubbleVariant: {
      type: 'enum',
      default: 'outlined',
      allowExpression: true,
      setter: 'enum',
      setterGroup: 'messages',
      description: '助手消息气泡样式。',
      enum: [
        { value: 'filled', label: '填充' },
        { value: 'outlined', label: '描边' },
        { value: 'shadow', label: '阴影' },
        { value: 'borderless', label: '无边框' },
      ],
    },
    submitType: {
      type: 'enum',
      default: 'enter',
      allowExpression: true,
      setter: 'enum',
      setterGroup: 'input',
      description: '发送快捷键，另一个组合用于换行。',
      enum: [
        { value: 'enter', label: 'Enter 发送' },
        { value: 'shiftEnter', label: 'Shift + Enter 发送' },
      ],
    },
    inputMinRows: {
      type: 'number',
      default: 1,
      allowExpression: true,
      setterGroup: 'input',
      description: '输入框最小行数，1–12。',
    },
    inputMaxRows: {
      type: 'number',
      default: 4,
      allowExpression: true,
      setterGroup: 'input',
      description: '输入框最大行数，1–12，不能小于最小行数。',
    },
    disabled: {
      type: 'boolean',
      default: false,
      allowExpression: true,
      setterGroup: 'input',
      description: '禁用消息输入、发送及附件操作。',
    },
  }),
  events: {
    onToolSuccess: {
      description: '业务工具调用成功后触发，可用于刷新列表或提示用户。',
      params: [
        { name: 'toolId', type: 'string' },
        { name: 'success', type: 'boolean' },
        { name: 'result', type: 'object' },
        { name: 'message', type: 'string' },
        { name: 'sessionId', type: 'string' },
      ],
    },
  },
  slots: {},
  children: {
    type: 'none',
  },
};

// ConfigProvider.config (静态方法)
// 跳过：ConfigProvider.config 是全局静态配置方法

// App.useApp (Hook 返回静态方法)
// 跳过：useApp 是 Hook，不作为组件契约
