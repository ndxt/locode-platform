import {
  COMPONENT_CONTRACT_V1_VERSION,
  defineContractProps,
  type ComponentContract,
  type ContractProp,
} from '../../../types/contract';

const cssSizeProp = (description: string): ContractProp => ({
  type: 'string',
  allowExpression: true,
  description,
});

const cssColorProp = (description: string): ContractProp => ({
  type: 'string',
  allowExpression: true,
  description,
  setter: 'color',
});

const zIndexProp: ContractProp = {
  type: 'number',
  allowExpression: true,
  description: '元素 z-index，对应 --z-index',
};

const overlaySetterGroups = [
  { key: 'basic', label: '基础', category: 'data', icon: 'Box', defaultOpen: true, order: 10 },
  { key: 'popup', label: '弹层', category: 'interaction', icon: 'PanelTop', order: 20 },
  { key: 'appearance', label: '外观', category: 'style', icon: 'Palette', order: 30 },
  { key: 'advanced', label: '高级能力', category: 'advanced', icon: 'Shield', order: 40 },
] satisfies ComponentContract['setterGroups'];

const statusSetterGroups = [
  { key: 'basic', label: '基础', category: 'data', icon: 'Box', defaultOpen: true, order: 10 },
  { key: 'appearance', label: '外观', category: 'style', icon: 'Palette', order: 20 },
  { key: 'advanced', label: '高级能力', category: 'advanced', icon: 'Shield', order: 30 },
] satisfies ComponentContract['setterGroups'];

const progressFillColorProp = cssColorProp('填充颜色，对应 --fill-color');
const progressTrackColorProp = cssColorProp('轨道颜色，对应 --track-color');
const progressTrackWidthProp = cssSizeProp('轨道宽度，对应 --track-width');

const progressSetter = {
  type: 'object' as const,
  layout: 'compactObject' as const,
  columns: [
    { key: '--fill-color', label: '填充色', prop: progressFillColorProp },
    { key: '--track-color', label: '轨道色', prop: progressTrackColorProp },
    { key: '--track-width', label: '轨道宽', prop: progressTrackWidthProp },
  ],
};

function lifecycleEvents() {
  return {
    afterShow: { description: '完全展示后触发', params: [] },
    afterClose: { description: '完全关闭后触发', params: [] },
    onClose: { description: '关闭时触发', params: [] },
  };
}

const commonOverlayProps = {
  visible: {
    type: 'boolean',
    default: false,
    allowExpression: true,
    description: '是否显示',
    setterGroup: 'popup',
  },
  closeOnMaskClick: {
    type: 'boolean',
    default: false,
    allowExpression: true,
    description: '点击背景蒙层后是否关闭',
    setterGroup: 'popup',
  },
  destroyOnClose: {
    type: 'boolean',
    default: false,
    allowExpression: true,
    description: '不可见时是否销毁 DOM 结构',
    setterGroup: 'popup',
  },
  forceRender: {
    type: 'boolean',
    default: false,
    allowExpression: true,
    description: '是否强制渲染内容',
    setterGroup: 'popup',
  },
  disableBodyScroll: {
    type: 'boolean',
    default: true,
    allowExpression: true,
    description: '是否禁用 body 滚动',
    setterGroup: 'popup',
  },
  getContainer: {
    type: 'any',
    allowExpression: true,
    description: '指定挂载的 HTML 节点',
    setterGroup: 'advanced',
  },
  stopPropagation: {
    type: 'array',
    default: ['click'],
    allowExpression: true,
    description: '阻止冒泡的事件列表',
    setterGroup: 'advanced',
    setter: 'json',
  },
} satisfies Record<string, ContractProp>;

export const mobileActionSheetContract: ComponentContract = {
  componentType: 'ActionSheet',
  runtimeType: 'antdMobile.ActionSheet',
  category: 'feedback',
  icon: 'PanelBottom',
  version: COMPONENT_CONTRACT_V1_VERSION,
  description: '从底部弹出一组选项操作。',
  usageScenario: '移动端需要让用户从多个动作中选择，尤其是分享、更多操作、危险操作时使用。',
  setterGroups: overlaySetterGroups,
  props: defineContractProps({
    actions: {
      type: 'array',
      default: [],
      allowExpression: true,
      description: '面板选项列表',
      setterGroup: 'basic',
      setter: 'json',
    },
    visible: commonOverlayProps.visible,
    cancelText: {
      type: 'any',
      allowExpression: true,
      description: '取消按钮文字，为空则不显示',
      setterGroup: 'basic',
      setter: 'text',
    },
    extra: {
      type: 'SchemaNode',
      allowExpression: true,
      description: '顶部额外区域',
      setterGroup: 'basic',
    },
    closeOnAction: {
      type: 'boolean',
      default: false,
      allowExpression: true,
      description: '点击选项后是否关闭',
      setterGroup: 'popup',
    },
    closeOnMaskClick: {
      ...commonOverlayProps.closeOnMaskClick,
      default: true,
    },
    destroyOnClose: commonOverlayProps.destroyOnClose,
    forceRender: commonOverlayProps.forceRender,
    safeArea: {
      type: 'boolean',
      default: true,
      allowExpression: true,
      description: '是否开启安全区适配',
      setterGroup: 'popup',
    },
    getContainer: commonOverlayProps.getContainer,
    popupClassName: {
      type: 'string',
      allowExpression: true,
      description: '弹出层类名',
      setterGroup: 'advanced',
    },
    styles: {
      type: 'object',
      allowExpression: true,
      description: '语义化结构 style，支持 body 和 mask',
      setterGroup: 'advanced',
      setter: 'json',
    },
  }),
  events: {
    onAction: {
      description: '点击选项时触发',
      params: [
        { name: 'action', type: 'Action' },
        { name: 'index', type: 'number' },
      ],
    },
    onMaskClick: { description: '点击背景蒙层时触发', params: [] },
    onClose: { description: '关闭时触发', params: [] },
    afterClose: { description: '完全关闭后触发', params: [] },
  },
  slots: {},
  children: { type: 'none', description: 'ActionSheet 由 actions 渲染' },
};

function modalLikeProps(kind: 'Dialog' | 'Modal') {
  return defineContractProps({
    actions: {
      type: 'array',
      default: [],
      allowExpression: true,
      description: `${kind} 操作按钮列表`,
      setterGroup: 'basic',
      setter: 'json',
    },
    title: {
      type: 'any',
      allowExpression: true,
      description: `${kind} 标题`,
      setterGroup: 'basic',
      setter: 'text',
    },
    content: {
      type: 'any',
      allowExpression: true,
      description: `${kind} 内容`,
      setterGroup: 'basic',
      setter: 'textarea',
    },
    header: {
      type: 'SchemaNode',
      allowExpression: true,
      description: '顶部区域',
      setterGroup: 'basic',
    },
    image: {
      type: 'string',
      allowExpression: true,
      description: '图片 URL',
      setterGroup: 'appearance',
    },
    ...commonOverlayProps,
    showCloseButton: {
      type: 'boolean',
      default: false,
      allowExpression: true,
      description: '是否显示关闭按钮',
      setterGroup: 'popup',
    },
    closeOnAction: {
      type: 'boolean',
      default: false,
      allowExpression: true,
      description: '点击操作按钮后是否关闭',
      setterGroup: 'popup',
    },
    bodyClassName: {
      type: 'string',
      allowExpression: true,
      description: '内容区域类名',
      setterGroup: 'advanced',
    },
    bodyStyle: {
      type: 'object',
      allowExpression: true,
      description: '内容区域样式',
      setterGroup: 'advanced',
      setter: 'json',
    },
    maskClassName: {
      type: 'string',
      allowExpression: true,
      description: '遮罩类名',
      setterGroup: 'advanced',
    },
    maskStyle: {
      type: 'object',
      allowExpression: true,
      description: '遮罩样式',
      setterGroup: 'advanced',
      setter: 'json',
    },
  });
}

export const mobileDialogContract: ComponentContract = {
  componentType: 'Dialog',
  runtimeType: 'antdMobile.Dialog',
  category: 'feedback',
  icon: 'MessageSquareWarning',
  version: COMPONENT_CONTRACT_V1_VERSION,
  description: '用于强提示、确认或少量输入。',
  usageScenario: '需要阻断流程并要求用户确认、取消或阅读重要信息时使用。',
  setterGroups: overlaySetterGroups,
  props: modalLikeProps('Dialog'),
  events: {
    ...lifecycleEvents(),
    afterShow: { description: '完全展示后触发', params: [] },
    onAction: {
      description: '点击操作按钮时触发',
      params: [
        { name: 'action', type: 'Action' },
        { name: 'index', type: 'number' },
      ],
    },
  },
  slots: {},
  children: { type: 'none', description: 'Dialog 内容由 content/header/actions 提供' },
};

export const mobileModalContract: ComponentContract = {
  ...mobileDialogContract,
  componentType: 'Modal',
  runtimeType: 'antdMobile.Modal',
  icon: 'PanelTop',
  description: '移动端弹窗容器。',
  usageScenario: '展示需要用户关注的内容、表单或操作区域时使用。',
  props: modalLikeProps('Modal'),
  children: { type: 'none', description: 'Modal 内容由 content/header/actions 提供' },
};

export const mobileMaskContract: ComponentContract = {
  componentType: 'Mask',
  runtimeType: 'antdMobile.Mask',
  category: 'feedback',
  icon: 'ScanLine',
  version: COMPONENT_CONTRACT_V1_VERSION,
  description: '覆盖页面背景并突出前景内容。',
  usageScenario: '自定义弹层、抽屉、引导等需要遮罩背景时使用。',
  setterGroups: overlaySetterGroups,
  props: defineContractProps({
    visible: {
      ...commonOverlayProps.visible,
      default: true,
    },
    color: {
      type: 'any',
      default: 'black',
      allowExpression: true,
      description: "背景蒙层颜色，支持 'black'、'white' 或自定义颜色",
      setterGroup: 'appearance',
      setter: 'color',
    },
    opacity: {
      type: 'any',
      default: 'default',
      allowExpression: true,
      description: "透明度，支持 'default'、'thin'、'thick' 或 number",
      setterGroup: 'appearance',
      setter: 'json',
    },
    destroyOnClose: commonOverlayProps.destroyOnClose,
    forceRender: commonOverlayProps.forceRender,
    disableBodyScroll: commonOverlayProps.disableBodyScroll,
    getContainer: commonOverlayProps.getContainer,
    stopPropagation: commonOverlayProps.stopPropagation,
    style: {
      type: 'object',
      shape: { '--z-index': zIndexProp },
      allowExpression: true,
      description: '根节点样式对象，支持 Mask CSS 变量',
      setterGroup: 'appearance',
      setter: {
        type: 'object',
        layout: 'compactObject',
        columns: [{ key: '--z-index', label: '层级', prop: zIndexProp }],
      },
    },
  }),
  events: {
    afterShow: { description: '完全展示后触发', params: [] },
    afterClose: { description: '完全关闭后触发', params: [] },
    onMaskClick: {
      description: '点击蒙层自身触发',
      params: [{ name: 'event', type: 'React.MouseEvent<HTMLDivElement>' }],
    },
  },
  slots: {},
  children: { type: 'nodes', description: '遮罩中展示的前景内容' },
};

export const mobilePopupContract: ComponentContract = {
  componentType: 'Popup',
  runtimeType: 'antdMobile.Popup',
  category: 'feedback',
  icon: 'PanelBottom',
  version: COMPONENT_CONTRACT_V1_VERSION,
  description: '从屏幕边缘弹出的通用容器。',
  usageScenario: '底部面板、筛选面板、编辑面板、详情抽屉等场景。',
  setterGroups: overlaySetterGroups,
  props: defineContractProps({
    ...commonOverlayProps,
    position: {
      type: 'enum',
      enum: ['bottom', 'top', 'left', 'right'],
      default: 'bottom',
      allowExpression: true,
      description: '弹出位置',
      setterGroup: 'popup',
    },
    mask: {
      type: 'boolean',
      default: true,
      allowExpression: true,
      description: '是否展示蒙层',
      setterGroup: 'popup',
    },
    showCloseButton: {
      type: 'boolean',
      default: false,
      allowExpression: true,
      description: '是否显示关闭按钮',
      setterGroup: 'popup',
    },
    closeOnSwipe: {
      type: 'boolean',
      default: false,
      allowExpression: true,
      description: '是否支持滑动关闭',
      setterGroup: 'popup',
    },
    closeIcon: {
      type: 'SchemaNode',
      allowExpression: true,
      description: '自定义关闭按钮图标',
      setterGroup: 'appearance',
    },
    bodyClassName: {
      type: 'string',
      allowExpression: true,
      description: '内容区域类名',
      setterGroup: 'advanced',
    },
    bodyStyle: {
      type: 'object',
      allowExpression: true,
      description: '内容区域样式',
      setterGroup: 'advanced',
      setter: 'json',
    },
    maskClassName: {
      type: 'string',
      allowExpression: true,
      description: '遮罩类名',
      setterGroup: 'advanced',
    },
    maskStyle: {
      type: 'object',
      allowExpression: true,
      description: '遮罩样式',
      setterGroup: 'advanced',
      setter: 'json',
    },
    style: {
      type: 'object',
      shape: { '--z-index': zIndexProp },
      allowExpression: true,
      description: '容器样式，支持 Popup CSS 变量',
      setterGroup: 'appearance',
      setter: {
        type: 'object',
        layout: 'compactObject',
        columns: [{ key: '--z-index', label: '层级', prop: zIndexProp }],
      },
    },
  }),
  events: {
    ...lifecycleEvents(),
    onMaskClick: {
      description: '点击蒙层触发',
      params: [{ name: 'event', type: 'React.MouseEvent' }],
    },
    onClick: {
      description: '点击容器时触发',
      params: [{ name: 'event', type: 'React.MouseEvent<HTMLDivElement>' }],
    },
  },
  slots: {},
  children: { type: 'nodes', description: '弹出层内容' },
};

const popoverPlacementOptions = [
  'top',
  'top-start',
  'top-end',
  'right',
  'right-start',
  'right-end',
  'bottom',
  'bottom-start',
  'bottom-end',
  'left',
  'left-start',
  'left-end',
];

export const mobilePopoverContract: ComponentContract = {
  componentType: 'Popover',
  runtimeType: 'antdMobile.Popover',
  category: 'feedback',
  icon: 'MessageCircle',
  version: COMPONENT_CONTRACT_V1_VERSION,
  description: '依附触发元素展示浮层内容。',
  usageScenario: '更多操作、局部说明、轻量菜单等不适合全屏弹出时使用。',
  setterGroups: overlaySetterGroups,
  props: defineContractProps({
    content: {
      type: 'SchemaNode',
      allowExpression: true,
      description: '弹出内容',
      setterGroup: 'basic',
    },
    visible: {
      type: 'boolean',
      allowExpression: true,
      description: '受控模式下是否展示弹出内容',
      setterGroup: 'popup',
    },
    defaultVisible: {
      type: 'boolean',
      default: false,
      allowExpression: true,
      description: '默认是否显隐',
      setterGroup: 'popup',
    },
    placement: {
      type: 'enum',
      enum: popoverPlacementOptions,
      default: 'top',
      allowExpression: true,
      description: '气泡框位置',
      setterGroup: 'popup',
    },
    mode: {
      type: 'enum',
      enum: ['light', 'dark'],
      default: 'light',
      allowExpression: true,
      description: '亮色或黑色模式',
      setterGroup: 'appearance',
    },
    trigger: {
      type: 'enum',
      enum: ['click'],
      allowExpression: true,
      description: '触发方式',
      setterGroup: 'popup',
    },
    destroyOnHide: {
      type: 'boolean',
      default: false,
      allowExpression: true,
      description: '隐藏时是否销毁 tooltip 内容',
      setterGroup: 'popup',
    },
    stopPropagation: commonOverlayProps.stopPropagation,
    style: {
      type: 'object',
      shape: {
        '--z-index': zIndexProp,
        '--arrow-size': cssSizeProp('箭头尺寸，对应 --arrow-size'),
      },
      allowExpression: true,
      description: '根节点样式对象，支持 Popover CSS 变量',
      setterGroup: 'appearance',
      setter: 'json',
    },
  }),
  events: {
    onVisibleChange: {
      description: '显示隐藏时触发',
      params: [{ name: 'visible', type: 'boolean' }],
    },
  },
  slots: {},
  children: { type: 'nodes', description: '触发 Popover 的元素' },
};

export const mobileEmptyContract: ComponentContract = {
  componentType: 'Empty',
  runtimeType: 'antdMobile.Empty',
  category: 'feedback',
  icon: 'Inbox',
  version: COMPONENT_CONTRACT_V1_VERSION,
  description: '展示无数据或无结果状态。',
  usageScenario: '列表、搜索、页面模块没有内容时使用。',
  setterGroups: statusSetterGroups,
  props: defineContractProps({
    description: {
      type: 'any',
      allowExpression: true,
      description: '图片下方的描述文字',
      setterGroup: 'basic',
      setter: 'textarea',
    },
    image: {
      type: 'any',
      allowExpression: true,
      description: '自定义图片，为 string 时表示图片 URL',
      setterGroup: 'appearance',
    },
    imageStyle: {
      type: 'object',
      allowExpression: true,
      description: '图片样式',
      setterGroup: 'appearance',
      setter: 'json',
    },
  }),
  events: {},
  slots: {},
  children: { type: 'none', description: 'Empty 不接收子节点' },
};

export const mobileErrorBlockContract: ComponentContract = {
  componentType: 'ErrorBlock',
  runtimeType: 'antdMobile.ErrorBlock',
  category: 'feedback',
  icon: 'CircleAlert',
  version: COMPONENT_CONTRACT_V1_VERSION,
  description: '展示网络、页面或业务异常状态。',
  usageScenario: '页面加载失败、服务异常、无权限等需要给出异常说明时使用。',
  setterGroups: statusSetterGroups,
  props: defineContractProps({
    status: {
      type: 'enum',
      enum: ['default', 'disconnected', 'empty', 'busy'],
      default: 'default',
      allowExpression: true,
      description: '默认错误类型',
      setterGroup: 'basic',
    },
    title: {
      type: 'any',
      allowExpression: true,
      description: '标题',
      setterGroup: 'basic',
      setter: 'text',
    },
    description: {
      type: 'any',
      allowExpression: true,
      description: '描述',
      setterGroup: 'basic',
      setter: 'textarea',
    },
    fullPage: {
      type: 'boolean',
      default: false,
      allowExpression: true,
      description: '是否为整页异常',
      setterGroup: 'appearance',
    },
    image: {
      type: 'any',
      allowExpression: true,
      description: '图片',
      setterGroup: 'appearance',
    },
    style: {
      type: 'object',
      shape: {
        '--image-height': cssSizeProp('图片高度，对应 --image-height'),
        '--image-width': cssSizeProp('图片宽度，对应 --image-width'),
        '--image-height-full-page': cssSizeProp('整页模式图片高度'),
        '--image-width-full-page': cssSizeProp('整页模式图片宽度'),
      },
      allowExpression: true,
      description: '根节点样式对象，支持 ErrorBlock CSS 变量',
      setterGroup: 'appearance',
      setter: 'json',
    },
  }),
  events: {},
  slots: {},
  children: { type: 'none', description: 'ErrorBlock 不接收子节点' },
};

export const mobileResultContract: ComponentContract = {
  componentType: 'Result',
  runtimeType: 'antdMobile.Result',
  category: 'feedback',
  icon: 'BadgeCheck',
  version: COMPONENT_CONTRACT_V1_VERSION,
  description: '展示操作完成后的结果反馈。',
  usageScenario: '支付成功、提交失败、审核结果等页面级结果态。',
  setterGroups: statusSetterGroups,
  props: defineContractProps({
    status: {
      type: 'enum',
      enum: ['success', 'error', 'info', 'waiting', 'warning'],
      default: 'info',
      allowExpression: true,
      description: '状态类型',
      setterGroup: 'basic',
    },
    title: {
      type: 'any',
      allowExpression: true,
      description: '标题',
      setterGroup: 'basic',
      setter: 'text',
    },
    description: {
      type: 'any',
      allowExpression: true,
      description: '描述',
      setterGroup: 'basic',
      setter: 'textarea',
    },
    icon: {
      type: 'SchemaNode',
      allowExpression: true,
      description: '自定义 icon',
      setterGroup: 'appearance',
    },
  }),
  events: {},
  slots: {},
  children: { type: 'none', description: 'Result 不接收子节点' },
};

export const mobileProgressBarContract: ComponentContract = {
  componentType: 'ProgressBar',
  runtimeType: 'antdMobile.ProgressBar',
  category: 'feedback',
  icon: 'ChartNoAxesColumnIncreasing',
  version: COMPONENT_CONTRACT_V1_VERSION,
  description: '线性展示任务进度。',
  usageScenario: '上传、加载、流程完成度等需要百分比进度时使用。',
  setterGroups: statusSetterGroups,
  props: defineContractProps({
    percent: {
      type: 'number',
      default: 0,
      allowExpression: true,
      description: '进度条百分比',
      setterGroup: 'basic',
    },
    rounded: {
      type: 'boolean',
      default: true,
      allowExpression: true,
      description: '是否圆角',
      setterGroup: 'appearance',
    },
    text: {
      type: 'any',
      default: false,
      allowExpression: true,
      description: '是否显示进度文字，支持自定义渲染',
      setterGroup: 'basic',
      setter: 'json',
    },
    style: {
      type: 'object',
      shape: {
        '--fill-color': progressFillColorProp,
        '--track-color': progressTrackColorProp,
        '--track-width': progressTrackWidthProp,
        '--text-width': cssSizeProp('文字内容宽度，对应 --text-width'),
      },
      allowExpression: true,
      description: '根节点样式对象，支持 ProgressBar CSS 变量',
      setterGroup: 'appearance',
      setter: progressSetter,
    },
  }),
  events: {},
  slots: {},
  children: { type: 'none', description: 'ProgressBar 不接收子节点' },
};

export const mobileProgressCircleContract: ComponentContract = {
  componentType: 'ProgressCircle',
  runtimeType: 'antdMobile.ProgressCircle',
  category: 'feedback',
  icon: 'CircleGauge',
  version: COMPONENT_CONTRACT_V1_VERSION,
  description: '环形展示任务进度。',
  usageScenario: '空间较小或需要强调完成度的进度展示时使用。',
  setterGroups: statusSetterGroups,
  props: defineContractProps({
    percent: {
      type: 'number',
      default: 0,
      allowExpression: true,
      description: '进度圈百分比',
      setterGroup: 'basic',
    },
    style: {
      type: 'object',
      shape: {
        '--fill-color': progressFillColorProp,
        '--size': cssSizeProp('画布宽高，对应 --size'),
        '--track-color': progressTrackColorProp,
        '--track-width': progressTrackWidthProp,
      },
      allowExpression: true,
      description: '根节点样式对象，支持 ProgressCircle CSS 变量',
      setterGroup: 'appearance',
      setter: progressSetter,
    },
  }),
  events: {},
  slots: {},
  children: { type: 'mixed', description: '进度圈中心自定义信息' },
};

export const mobileSkeletonContract: ComponentContract = {
  componentType: 'Skeleton',
  runtimeType: 'antdMobile.Skeleton',
  category: 'feedback',
  icon: 'Loader',
  version: COMPONENT_CONTRACT_V1_VERSION,
  description: '加载过程中展示内容占位。',
  usageScenario: '页面或列表正在加载，想减少空白等待感时使用。',
  setterGroups: statusSetterGroups,
  props: defineContractProps({
    animated: {
      type: 'boolean',
      default: false,
      allowExpression: true,
      description: '是否启用动画效果',
      setterGroup: 'basic',
    },
    style: {
      type: 'object',
      shape: {
        '--border-radius': cssSizeProp('圆角，对应 --border-radius'),
        '--height': cssSizeProp('高度，对应 --height'),
        '--width': cssSizeProp('宽度，对应 --width'),
      },
      allowExpression: true,
      description: '根节点样式对象，支持 Skeleton CSS 变量',
      setterGroup: 'appearance',
      setter: 'json',
    },
  }),
  events: {},
  slots: {},
  children: { type: 'none', description: 'Skeleton 不接收子节点' },
};

export const mobilePullToRefreshContract: ComponentContract = {
  componentType: 'PullToRefresh',
  runtimeType: 'antdMobile.PullToRefresh',
  category: 'feedback',
  icon: 'RefreshCw',
  version: COMPONENT_CONTRACT_V1_VERSION,
  description: '下拉手势触发内容刷新。',
  usageScenario: '移动端列表和页面需要符合用户习惯的刷新交互时使用。',
  setterGroups: [
    { key: 'basic', label: '基础', category: 'data', icon: 'Box', defaultOpen: true, order: 10 },
    { key: 'state', label: '状态', category: 'interaction', icon: 'MousePointer2', order: 20 },
    { key: 'advanced', label: '高级能力', category: 'advanced', icon: 'Shield', order: 30 },
  ],
  props: defineContractProps({
    disabled: {
      type: 'boolean',
      default: false,
      allowExpression: true,
      description: '是否禁用下拉刷新',
      setterGroup: 'state',
    },
    headHeight: {
      type: 'number',
      default: 40,
      allowExpression: true,
      description: '头部提示内容区高度，单位 px',
      setterGroup: 'basic',
    },
    threshold: {
      type: 'number',
      default: 60,
      allowExpression: true,
      description: '触发刷新需要下拉的距离，单位 px',
      setterGroup: 'basic',
    },
    completeDelay: {
      type: 'number',
      default: 500,
      allowExpression: true,
      description: '完成后延迟消失时间，单位 ms',
      setterGroup: 'basic',
    },
    pullingText: {
      type: 'any',
      default: '下拉刷新',
      allowExpression: true,
      description: '下拉提示文案',
      setterGroup: 'basic',
      setter: 'text',
    },
    canReleaseText: {
      type: 'any',
      default: '释放立即刷新',
      allowExpression: true,
      description: '释放提示文案',
      setterGroup: 'basic',
      setter: 'text',
    },
    refreshingText: {
      type: 'any',
      default: '加载中……',
      allowExpression: true,
      description: '刷新中提示文案',
      setterGroup: 'basic',
      setter: 'text',
    },
    completeText: {
      type: 'any',
      default: '刷新成功',
      allowExpression: true,
      description: '完成提示文案',
      setterGroup: 'basic',
      setter: 'text',
    },
    renderText: {
      type: 'function',
      allowExpression: true,
      description: '根据下拉状态自定义提示文案',
      setterGroup: 'advanced',
      setter: 'expression',
    },
    onRefresh: {
      type: 'function',
      required: true,
      allowExpression: true,
      description: '触发刷新时的处理函数，必须返回 Promise',
      setterGroup: 'advanced',
      setter: 'expression',
    },
  }),
  events: {},
  slots: {},
  children: { type: 'nodes', description: '可下拉刷新的内容' },
};

export const mobileSwipeActionContract: ComponentContract = {
  componentType: 'SwipeAction',
  runtimeType: 'antdMobile.SwipeAction',
  category: 'feedback',
  icon: 'PanelRightOpen',
  version: COMPONENT_CONTRACT_V1_VERSION,
  description: '列表项左右滑动露出操作。',
  usageScenario: '消息、订单、记录等列表项需要删除、置顶、更多操作时使用。',
  setterGroups: [
    { key: 'basic', label: '基础', category: 'data', icon: 'Box', defaultOpen: true, order: 10 },
    { key: 'behavior', label: '交互', category: 'interaction', icon: 'MousePointer2', order: 20 },
    { key: 'appearance', label: '外观', category: 'style', icon: 'Palette', order: 30 },
  ],
  props: defineContractProps({
    leftActions: {
      type: 'array',
      default: [],
      allowExpression: true,
      description: '左侧操作按钮列表',
      setterGroup: 'basic',
      setter: 'json',
    },
    rightActions: {
      type: 'array',
      default: [],
      allowExpression: true,
      description: '右侧操作按钮列表',
      setterGroup: 'basic',
      setter: 'json',
    },
    closeOnAction: {
      type: 'boolean',
      default: true,
      allowExpression: true,
      description: '点击操作按钮时是否自动归位',
      setterGroup: 'behavior',
    },
    closeOnTouchOutside: {
      type: 'boolean',
      default: true,
      allowExpression: true,
      description: '点击其他区域时是否自动归位',
      setterGroup: 'behavior',
    },
    stopPropagation: {
      type: 'array',
      default: [],
      allowExpression: true,
      description: '阻止冒泡的事件列表',
      setterGroup: 'behavior',
      setter: 'json',
    },
    style: {
      type: 'object',
      shape: {
        '--background': cssColorProp('背景颜色，对应 --background'),
      },
      allowExpression: true,
      description: '根节点样式对象，支持 SwipeAction CSS 变量',
      setterGroup: 'appearance',
      setter: 'json',
    },
  }),
  events: {
    onAction: {
      description: '点击操作按钮时触发',
      params: [
        { name: 'action', type: 'Action' },
        { name: 'event', type: 'React.MouseEvent' },
      ],
    },
    onActionsReveal: {
      description: '按钮完全出现时触发',
      params: [{ name: 'side', type: 'left | right' }],
    },
    onClose: { description: '滑动条归位时触发', params: [] },
  },
  slots: {},
  children: { type: 'nodes', description: '可滑动操作的列表项内容' },
};

export const mobileToastContract: ComponentContract = {
  componentType: 'Toast',
  runtimeType: 'antdMobile.Toast',
  category: 'feedback',
  icon: 'MessageSquare',
  version: COMPONENT_CONTRACT_V1_VERSION,
  description: '轻量全局反馈提示。',
  usageScenario: '操作成功、失败、加载中等不需要阻断用户的短反馈。',
  setterGroups: overlaySetterGroups,
  props: defineContractProps({
    content: {
      type: 'any',
      allowExpression: true,
      description: 'Toast 文本内容',
      setterGroup: 'basic',
      setter: 'text',
    },
    icon: {
      type: 'any',
      allowExpression: true,
      description: "Toast 图标，支持 'success'、'fail'、'loading' 或自定义节点",
      setterGroup: 'appearance',
      setter: 'json',
    },
    duration: {
      type: 'number',
      default: 2000,
      allowExpression: true,
      description: '提示持续时间，0 表示不自动关闭',
      setterGroup: 'basic',
    },
    position: {
      type: 'enum',
      enum: ['top', 'bottom', 'center'],
      default: 'center',
      allowExpression: true,
      description: '垂直方向显示位置',
      setterGroup: 'popup',
    },
    maskClickable: {
      type: 'boolean',
      default: true,
      allowExpression: true,
      description: '是否允许背景点击',
      setterGroup: 'popup',
    },
    getContainer: commonOverlayProps.getContainer,
    maskClassName: {
      type: 'string',
      allowExpression: true,
      description: '遮罩类名',
      setterGroup: 'advanced',
    },
    maskStyle: {
      type: 'object',
      allowExpression: true,
      description: '遮罩样式',
      setterGroup: 'advanced',
      setter: 'json',
    },
    stopPropagation: commonOverlayProps.stopPropagation,
  }),
  events: {
    afterClose: { description: '完全关闭后触发', params: [] },
  },
  slots: {},
  children: { type: 'none', description: 'Toast 为命令式提示能力，内容由 content 提供' },
};
