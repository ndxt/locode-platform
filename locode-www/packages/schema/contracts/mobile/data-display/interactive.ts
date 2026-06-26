import {
  COMPONENT_CONTRACT_V1_VERSION,
  defineContractProps,
  type ComponentContract,
  type ContractProp,
} from '../../../types/contract';

function cssSizeProp(description: string): ContractProp {
  return {
    type: 'string',
    allowExpression: true,
    description,
  };
}

function cssColorProp(description: string): ContractProp {
  return {
    type: 'string',
    allowExpression: true,
    description,
    setter: 'color',
  };
}

const listActiveBackgroundColorProp = cssColorProp(
  '点击时的背景颜色，对应 --active-background-color',
);
const listAlignItemsProp = cssSizeProp('列表项 align-items，对应 --align-items');
const listBorderBottomProp = cssSizeProp('列表容器底部边框，对应 --border-bottom');
const listBorderInnerProp = cssSizeProp('列表项底部边框，对应 --border-inner');
const listBorderTopProp = cssSizeProp('列表容器顶部边框，对应 --border-top');
const listExtraMaxWidthProp = cssSizeProp('extra 部分最大宽度，对应 --extra-max-width');
const listFontSizeProp = cssSizeProp('Body 内容字体大小，对应 --font-size');
const listHeaderFontSizeProp = cssSizeProp('头部字体大小，对应 --header-font-size');
const listPaddingLeftProp = cssSizeProp('列表项和列表头部左侧 padding，对应 --padding-left');
const listPaddingRightProp = cssSizeProp('列表项和列表头部右侧 padding，对应 --padding-right');
const listPrefixPaddingRightProp = cssSizeProp(
  'prefix 部分右侧 padding，对应 --prefix-padding-right',
);
const listPrefixWidthProp = cssSizeProp('prefix 部分宽度，对应 --prefix-width');

const listStyleShape: Record<string, ContractProp> = {
  '--active-background-color': listActiveBackgroundColorProp,
  '--align-items': listAlignItemsProp,
  '--border-bottom': listBorderBottomProp,
  '--border-inner': listBorderInnerProp,
  '--border-top': listBorderTopProp,
  '--extra-max-width': listExtraMaxWidthProp,
  '--font-size': listFontSizeProp,
  '--header-font-size': listHeaderFontSizeProp,
  '--padding-left': listPaddingLeftProp,
  '--padding-right': listPaddingRightProp,
  '--prefix-padding-right': listPrefixPaddingRightProp,
  '--prefix-width': listPrefixWidthProp,
};

const listStyleColumns = [
  { key: '--active-background-color', label: '点击背景', prop: listActiveBackgroundColorProp },
  { key: '--align-items', label: '对齐', prop: listAlignItemsProp },
  { key: '--border-top', label: '顶部边框', prop: listBorderTopProp },
  { key: '--border-bottom', label: '底部边框', prop: listBorderBottomProp },
  { key: '--border-inner', label: '内部分割', prop: listBorderInnerProp },
  { key: '--extra-max-width', label: '右侧最大宽', prop: listExtraMaxWidthProp },
  { key: '--font-size', label: '内容字号', prop: listFontSizeProp },
  { key: '--header-font-size', label: '头部字号', prop: listHeaderFontSizeProp },
  { key: '--padding-left', label: '左内距', prop: listPaddingLeftProp },
  { key: '--padding-right', label: '右内距', prop: listPaddingRightProp },
  { key: '--prefix-padding-right', label: '左侧间距', prop: listPrefixPaddingRightProp },
  { key: '--prefix-width', label: '左侧宽度', prop: listPrefixWidthProp },
];

export const mobileListContract: ComponentContract = {
  componentType: 'List',
  runtimeType: 'antdMobile.List',
  category: 'data-display',
  icon: 'List',
  version: COMPONENT_CONTRACT_V1_VERSION,
  description: '通用列表。',
  usageScenario: '以列表形式干净高效地承载文字、图片、段落等内容时使用。',
  setterGroups: [
    { key: 'basic', label: '基础', category: 'data', icon: 'Box', defaultOpen: true, order: 10 },
    { key: 'appearance', label: '外观', category: 'style', icon: 'Palette', order: 20 },
    { key: 'advanced', label: '高级能力', category: 'advanced', icon: 'Shield', order: 30 },
  ],
  props: defineContractProps({
    header: {
      type: 'any',
      allowExpression: true,
      description: '标题内容',
      setterGroup: 'basic',
      setter: 'text',
    },
    mode: {
      type: 'enum',
      enum: ['default', 'card'],
      default: 'default',
      allowExpression: true,
      description: '列表模式，支持默认和卡片两种模式',
      setterGroup: 'appearance',
    },
    className: {
      type: 'string',
      allowExpression: true,
      description: '根节点类名',
      setterGroup: 'advanced',
    },
    style: {
      type: 'object',
      shape: listStyleShape,
      allowExpression: true,
      description: '根节点样式对象，支持 List CSS 变量',
      setterGroup: 'appearance',
      setter: {
        type: 'object',
        layout: 'compactObject',
        columns: listStyleColumns,
      },
    },
  }),
  events: {},
  slots: {},
  children: { type: 'nodes', description: 'List.Item 子节点列表' },
};

export const mobileListItemContract: ComponentContract = {
  componentType: 'List.Item',
  runtimeType: 'antdMobile.List.Item',
  category: 'data-display',
  icon: 'List',
  version: COMPONENT_CONTRACT_V1_VERSION,
  description: 'List 中的单个列表项。',
  usageScenario: '需要为列表定义标题、描述、左侧区域、右侧区域和点击行为时使用。',
  setterGroups: [
    { key: 'basic', label: '基础', category: 'data', icon: 'Box', defaultOpen: true, order: 10 },
    { key: 'state', label: '状态', category: 'interaction', icon: 'MousePointer2', order: 20 },
    { key: 'slots', label: '区域', category: 'data', icon: 'Columns3', order: 30 },
    { key: 'appearance', label: '外观', category: 'style', icon: 'Palette', order: 40 },
    { key: 'advanced', label: '高级能力', category: 'advanced', icon: 'Shield', order: 50 },
  ],
  props: defineContractProps({
    title: {
      type: 'any',
      allowExpression: true,
      description: '列表项中间上部的标题区域',
      setterGroup: 'basic',
      setter: 'text',
    },
    description: {
      type: 'any',
      allowExpression: true,
      description: '列表项中间下部的描述区域',
      setterGroup: 'basic',
      setter: 'textarea',
    },
    prefix: {
      type: 'SchemaNode',
      allowExpression: true,
      description: '列表项左侧区域',
      setterGroup: 'slots',
    },
    extra: {
      type: 'SchemaNode',
      allowExpression: true,
      description: '列表项右侧区域',
      setterGroup: 'slots',
    },
    clickable: {
      type: 'boolean',
      allowExpression: true,
      description: '是否显示点击效果',
      setterGroup: 'state',
    },
    arrowIcon: {
      type: 'any',
      allowExpression: true,
      description: '右侧是否显示箭头图标，也支持自定义节点',
      setterGroup: 'appearance',
      setter: 'json',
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
      shape: {
        '--prefix-width': listPrefixWidthProp,
        '--align-items': listAlignItemsProp,
        '--active-background-color': listActiveBackgroundColorProp,
      },
      allowExpression: true,
      description: '根节点样式对象，支持 List.Item CSS 变量',
      setterGroup: 'appearance',
      setter: {
        type: 'object',
        layout: 'compactObject',
        columns: [
          { key: '--prefix-width', label: '左侧宽度', prop: listPrefixWidthProp },
          { key: '--align-items', label: '对齐', prop: listAlignItemsProp },
          {
            key: '--active-background-color',
            label: '点击背景',
            prop: listActiveBackgroundColorProp,
          },
        ],
      },
    },
  }),
  events: {
    onClick: {
      description: '列表项点击事件',
      params: [{ name: 'event', type: 'React.MouseEvent<HTMLElement>' }],
    },
  },
  slots: {},
  children: { type: 'mixed', description: '列表项中间主内容区域', default: '列表项' },
};

export const mobileCollapseContract: ComponentContract = {
  componentType: 'Collapse',
  runtimeType: 'antdMobile.Collapse',
  category: 'data-display',
  icon: 'ChevronDownSquare',
  version: COMPONENT_CONTRACT_V1_VERSION,
  description: '可以折叠/展开的内容区域。',
  usageScenario: '对复杂区域进行分组和隐藏，保持页面整洁时使用。',
  setterGroups: [
    { key: 'basic', label: '基础', category: 'data', icon: 'Box', defaultOpen: true, order: 10 },
    { key: 'appearance', label: '外观', category: 'style', icon: 'Palette', order: 20 },
    { key: 'advanced', label: '高级能力', category: 'advanced', icon: 'Shield', order: 30 },
  ],
  props: defineContractProps({
    accordion: {
      type: 'boolean',
      default: false,
      allowExpression: true,
      description: '是否开启手风琴模式',
      setterGroup: 'basic',
    },
    activeKey: {
      type: 'any',
      allowExpression: true,
      description: '当前展开面板 key；手风琴为 string|null，非手风琴为 string[]',
      setterGroup: 'basic',
      setter: 'json',
    },
    defaultActiveKey: {
      type: 'any',
      allowExpression: true,
      description: '默认展开面板 key；手风琴为 string|null，非手风琴为 string[]',
      setterGroup: 'basic',
      setter: 'json',
    },
    arrowIcon: {
      type: 'SchemaNode',
      allowExpression: true,
      description: '自定义箭头图标',
      setterGroup: 'appearance',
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
      description: '切换面板时触发',
      params: [{ name: 'activeKey', type: 'string | null | string[]' }],
    },
  },
  slots: {},
  children: { type: 'nodes', description: 'Collapse.Panel 子节点列表' },
};

export const mobileCollapsePanelContract: ComponentContract = {
  componentType: 'Collapse.Panel',
  runtimeType: 'antdMobile.Collapse.Panel',
  category: 'data-display',
  icon: 'PanelTop',
  version: COMPONENT_CONTRACT_V1_VERSION,
  description: 'Collapse 中的单个折叠面板。',
  usageScenario: '需要为折叠面板定义标题、key、状态和面板内容时使用。',
  setterGroups: [
    { key: 'basic', label: '基础', category: 'data', icon: 'Box', defaultOpen: true, order: 10 },
    { key: 'state', label: '状态', category: 'interaction', icon: 'MousePointer2', order: 20 },
    { key: 'appearance', label: '外观', category: 'style', icon: 'Palette', order: 30 },
    { key: 'advanced', label: '高级能力', category: 'advanced', icon: 'Shield', order: 40 },
  ],
  props: defineContractProps({
    key: {
      type: 'string',
      required: true,
      allowExpression: true,
      description: '唯一标识符，作为 React child key 使用',
      setterGroup: 'basic',
    },
    title: {
      type: 'any',
      required: true,
      allowExpression: true,
      description: '标题栏左侧内容',
      setterGroup: 'basic',
      setter: 'text',
    },
    arrowIcon: {
      type: 'SchemaNode',
      allowExpression: true,
      description: '自定义箭头图标',
      setterGroup: 'appearance',
    },
    disabled: {
      type: 'boolean',
      default: false,
      allowExpression: true,
      description: '是否为禁用状态',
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
  events: {
    onClick: {
      description: '标题栏点击事件',
      params: [{ name: 'event', type: 'React.MouseEvent<Element>' }],
    },
  },
  slots: {},
  children: { type: 'nodes', description: '折叠面板内容' },
};

const floatingPanelBorderRadiusProp = cssSizeProp('面板头部圆角，对应 --border-radius');
const floatingPanelHeaderHeightProp = cssSizeProp('面板头部高度，对应 --header-height');
const floatingPanelZIndexProp: ContractProp = {
  type: 'number',
  default: 900,
  allowExpression: true,
  description: '面板 z-index，对应 --z-index',
};

const imageViewerSetterGroups: ComponentContract['setterGroups'] = [
  { key: 'basic', label: '基础', category: 'data', icon: 'Box', defaultOpen: true, order: 10 },
  { key: 'overlay', label: '浮层', category: 'style', icon: 'PanelTop', order: 20 },
  { key: 'advanced', label: '高级能力', category: 'advanced', icon: 'Shield', order: 30 },
];

export const mobileFloatingPanelContract: ComponentContract = {
  componentType: 'FloatingPanel',
  runtimeType: 'antdMobile.FloatingPanel',
  category: 'data-display',
  icon: 'PanelBottom',
  version: COMPONENT_CONTRACT_V1_VERSION,
  description: '内容型浮动面板。',
  usageScenario: '用户可自由上下滑动浏览内容，常用于地图导航或半屏详情时使用。',
  setterGroups: [
    { key: 'basic', label: '基础', category: 'data', icon: 'Box', defaultOpen: true, order: 10 },
    { key: 'behavior', label: '交互', category: 'interaction', icon: 'MousePointer2', order: 20 },
    { key: 'appearance', label: '外观', category: 'style', icon: 'Palette', order: 30 },
    { key: 'advanced', label: '高级能力', category: 'advanced', icon: 'Shield', order: 40 },
  ],
  props: defineContractProps({
    anchors: {
      type: 'array',
      required: true,
      default: [100, 300],
      allowExpression: true,
      description: '可拖拽至哪些高度，单位 px',
      setterGroup: 'basic',
      setter: 'json',
    },
    placement: {
      type: 'enum',
      enum: ['bottom', 'top'],
      default: 'bottom',
      allowExpression: true,
      description: '面板出现方向',
      setterGroup: 'basic',
    },
    handleDraggingOfContent: {
      type: 'boolean',
      default: true,
      allowExpression: true,
      description: '是否处理面板内容区域的拖拽事件',
      setterGroup: 'behavior',
    },
    className: {
      type: 'string',
      allowExpression: true,
      description: '根节点类名',
      setterGroup: 'advanced',
    },
    style: {
      type: 'object',
      shape: {
        '--border-radius': floatingPanelBorderRadiusProp,
        '--header-height': floatingPanelHeaderHeightProp,
        '--z-index': floatingPanelZIndexProp,
      },
      allowExpression: true,
      description: '根节点样式对象，支持 FloatingPanel CSS 变量',
      setterGroup: 'appearance',
      setter: {
        type: 'object',
        layout: 'compactObject',
        columns: [
          { key: '--border-radius', label: '圆角', prop: floatingPanelBorderRadiusProp },
          { key: '--header-height', label: '头部高度', prop: floatingPanelHeaderHeightProp },
          { key: '--z-index', label: '层级', prop: floatingPanelZIndexProp },
        ],
      },
    },
  }),
  events: {
    onHeightChange: {
      description: '高度变化时触发',
      params: [
        { name: 'height', type: 'number' },
        { name: 'animating', type: 'boolean' },
      ],
    },
  },
  slots: {},
  children: { type: 'nodes', description: '浮动面板内容' },
};

export const mobileImageViewerContract: ComponentContract = {
  componentType: 'ImageViewer',
  runtimeType: 'antdMobile.ImageViewer',
  category: 'data-display',
  icon: 'Images',
  version: COMPONENT_CONTRACT_V1_VERSION,
  description: '通过放大查看图片全貌。',
  usageScenario: '需要点开图片查看细节，配合缩略图使用。',
  setterGroups: imageViewerSetterGroups,
  props: defineContractProps({
    image: {
      type: 'string',
      allowExpression: true,
      description: '图片资源 url',
      setterGroup: 'basic',
    },
    visible: {
      type: 'boolean',
      default: false,
      allowExpression: true,
      description: '是否显示',
      setterGroup: 'basic',
    },
    maxZoom: {
      type: 'any',
      default: 3,
      allowExpression: true,
      description: "最大缩放比例，可为 number 或 'auto'",
      setterGroup: 'basic',
    },
    classNames: {
      type: 'object',
      allowExpression: true,
      description: '语义化 class，支持 { mask, body }',
      setterGroup: 'overlay',
      setter: 'json',
    },
    mask: {
      type: 'object',
      allowExpression: true,
      description: '遮罩层属性，例如 { onClick }',
      setterGroup: 'overlay',
      setter: 'json',
    },
    renderFooter: {
      type: 'function',
      allowExpression: true,
      description: '渲染底部额外内容',
      setterGroup: 'advanced',
      setter: 'expression',
    },
    imageRender: {
      type: 'function',
      allowExpression: true,
      description: '自定义渲染内容',
      setterGroup: 'advanced',
      setter: 'expression',
    },
    getContainer: {
      type: 'any',
      allowExpression: true,
      description: '指定挂载的 HTML 节点',
      setterGroup: 'advanced',
    },
  }),
  events: {
    onClose: {
      description: '关闭时触发',
      params: [],
    },
    afterClose: {
      description: '完全关闭后触发',
      params: [],
    },
  },
  slots: {},
  children: { type: 'none', description: 'ImageViewer 内容由 image 和渲染函数提供' },
};

export const mobileImageViewerMultiContract: ComponentContract = {
  componentType: 'ImageViewer.Multi',
  runtimeType: 'antdMobile.ImageViewer.Multi',
  category: 'data-display',
  icon: 'Images',
  version: COMPONENT_CONTRACT_V1_VERSION,
  description: '支持多张图片切换的图片查看器。',
  usageScenario: '需要预览多张图片并支持切换索引时使用。',
  setterGroups: imageViewerSetterGroups,
  props: defineContractProps({
    images: {
      type: 'array',
      default: [],
      allowExpression: true,
      description: '图片资源 url 列表',
      setterGroup: 'basic',
      setter: 'json',
    },
    defaultIndex: {
      type: 'number',
      default: 0,
      allowExpression: true,
      description: '默认显示第几张图片',
      setterGroup: 'basic',
    },
    visible: {
      type: 'boolean',
      default: false,
      allowExpression: true,
      description: '是否显示',
      setterGroup: 'basic',
    },
    maxZoom: {
      type: 'any',
      default: 3,
      allowExpression: true,
      description: "最大缩放比例，可为 number 或 'auto'",
      setterGroup: 'basic',
    },
    classNames: {
      type: 'object',
      allowExpression: true,
      description: '语义化 class，支持 { mask, body }',
      setterGroup: 'overlay',
      setter: 'json',
    },
    mask: {
      type: 'object',
      allowExpression: true,
      description: '遮罩层属性，例如 { onClick }',
      setterGroup: 'overlay',
      setter: 'json',
    },
    renderFooter: {
      type: 'function',
      allowExpression: true,
      description: '渲染底部额外内容',
      setterGroup: 'advanced',
      setter: 'expression',
    },
    imageRender: {
      type: 'function',
      allowExpression: true,
      description: '自定义渲染内容',
      setterGroup: 'advanced',
      setter: 'expression',
    },
    getContainer: {
      type: 'any',
      allowExpression: true,
      description: '指定挂载的 HTML 节点',
      setterGroup: 'advanced',
    },
  }),
  events: {
    onClose: {
      description: '关闭时触发',
      params: [],
    },
    afterClose: {
      description: '完全关闭后触发',
      params: [],
    },
    onIndexChange: {
      description: '切换图片时触发',
      params: [{ name: 'index', type: 'number' }],
    },
  },
  slots: {},
  children: { type: 'none', description: 'ImageViewer.Multi 内容由 images 和渲染函数提供' },
};

export const mobileInfiniteScrollContract: ComponentContract = {
  componentType: 'InfiniteScroll',
  runtimeType: 'antdMobile.InfiniteScroll',
  category: 'data-display',
  icon: 'ListEnd',
  version: COMPONENT_CONTRACT_V1_VERSION,
  description: '列表滚动到底部自动加载更多数据。',
  usageScenario: '用户想看到新的数据时，可以上滑页面自动加载数据。',
  setterGroups: [
    { key: 'basic', label: '基础', category: 'data', icon: 'Box', defaultOpen: true, order: 10 },
    { key: 'advanced', label: '高级能力', category: 'advanced', icon: 'Shield', order: 20 },
  ],
  props: defineContractProps({
    hasMore: {
      type: 'boolean',
      required: true,
      default: true,
      allowExpression: true,
      description: '是否还有更多内容',
      setterGroup: 'basic',
    },
    threshold: {
      type: 'number',
      default: 250,
      allowExpression: true,
      description: '触发加载事件的滚动触底距离阈值，单位 px',
      setterGroup: 'basic',
    },
    loadMore: {
      type: 'function',
      required: true,
      allowExpression: true,
      description: '加载更多的回调函数，必须返回 Promise',
      setterGroup: 'basic',
      setter: 'expression',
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
    type: 'mixed',
    description: '自定义指引内容；不配置时使用默认加载/失败/无更多提示',
  },
};

const swiperWidthProp = cssSizeProp('Swiper 宽度，对应 --width');
const swiperHeightProp = cssSizeProp('Swiper 高度，对应 --height');
const swiperBorderRadiusProp = cssSizeProp('整体组件圆角，对应 --border-radius');
const swiperTrackPaddingProp = cssSizeProp('轨道区域 padding，对应 --track-padding');

export const mobileSwiperContract: ComponentContract = {
  componentType: 'Swiper',
  runtimeType: 'antdMobile.Swiper',
  category: 'data-display',
  icon: 'Images',
  version: COMPONENT_CONTRACT_V1_VERSION,
  description: '一组轮播的区域。',
  usageScenario: '一组平级内容需要以轮播形式收纳和展现时使用。',
  setterGroups: [
    { key: 'basic', label: '基础', category: 'data', icon: 'Box', defaultOpen: true, order: 10 },
    { key: 'behavior', label: '交互', category: 'interaction', icon: 'MousePointer2', order: 20 },
    { key: 'indicator', label: '指示器', category: 'style', icon: 'MoreHorizontal', order: 30 },
    { key: 'appearance', label: '外观', category: 'style', icon: 'Palette', order: 40 },
    { key: 'advanced', label: '高级能力', category: 'advanced', icon: 'Shield', order: 50 },
  ],
  props: defineContractProps({
    defaultIndex: {
      type: 'number',
      default: 0,
      allowExpression: true,
      description: '初始位置',
      setterGroup: 'basic',
    },
    direction: {
      type: 'enum',
      enum: ['horizontal', 'vertical'],
      default: 'horizontal',
      allowExpression: true,
      description: '方向',
      setterGroup: 'basic',
    },
    allowTouchMove: {
      type: 'boolean',
      default: true,
      allowExpression: true,
      description: '是否允许手势滑动',
      setterGroup: 'behavior',
    },
    autoplay: {
      type: 'enum',
      enum: [false, true, 'reverse'],
      default: false,
      allowExpression: true,
      description: "是否自动切换；'reverse' 表示反向自动切换",
      setterGroup: 'behavior',
    },
    autoplayInterval: {
      type: 'number',
      default: 3000,
      allowExpression: true,
      description: '自动切换间隔，单位 ms',
      setterGroup: 'behavior',
    },
    loop: {
      type: 'boolean',
      default: false,
      allowExpression: true,
      description: '是否循环',
      setterGroup: 'behavior',
    },
    slideSize: {
      type: 'number',
      default: 100,
      allowExpression: true,
      description: '滑块宽度百分比',
      setterGroup: 'behavior',
    },
    trackOffset: {
      type: 'number',
      default: 0,
      allowExpression: true,
      description: '滑块轨道整体偏移量百分比',
      setterGroup: 'behavior',
    },
    stuckAtBoundary: {
      type: 'boolean',
      default: true,
      allowExpression: true,
      description: '是否在边界两边卡住，避免出现空白',
      setterGroup: 'behavior',
    },
    rubberband: {
      type: 'boolean',
      default: true,
      allowExpression: true,
      description: '是否启用橡皮筋效果',
      setterGroup: 'behavior',
    },
    indicator: {
      type: 'any',
      allowExpression: true,
      description: '自定义指示器；设为 false 可隐藏',
      setterGroup: 'indicator',
      setter: 'json',
    },
    indicatorProps: {
      type: 'object',
      allowExpression: true,
      description: 'PageIndicator 的 color、style、className 属性',
      setterGroup: 'indicator',
      setter: 'json',
    },
    total: {
      type: 'number',
      allowExpression: true,
      description: '虚拟滚动时渲染总数，需要配合 renderProps children 使用',
      setterGroup: 'advanced',
    },
    stopPropagation: {
      type: 'array',
      default: [],
      allowExpression: true,
      description: '阻止冒泡的事件列表：mouseup、mousemove、mousedown',
      setterGroup: 'advanced',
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
      shape: {
        '--width': swiperWidthProp,
        '--height': swiperHeightProp,
        '--border-radius': swiperBorderRadiusProp,
        '--track-padding': swiperTrackPaddingProp,
      },
      allowExpression: true,
      description: '根节点样式对象，支持 Swiper CSS 变量',
      setterGroup: 'appearance',
      setter: {
        type: 'object',
        layout: 'compactObject',
        columns: [
          { key: '--width', label: '宽度', prop: swiperWidthProp },
          { key: '--height', label: '高度', prop: swiperHeightProp },
          { key: '--border-radius', label: '圆角', prop: swiperBorderRadiusProp },
          { key: '--track-padding', label: '轨道内距', prop: swiperTrackPaddingProp },
        ],
      },
    },
  }),
  events: {
    onIndexChange: {
      description: '切换时触发',
      params: [
        { name: 'index', type: 'number' },
        { name: 'info', type: '{ source: auto | swipe | resize }' },
      ],
    },
  },
  slots: {},
  children: { type: 'nodes', description: 'Swiper.Item 子节点列表' },
};

export const mobileSwiperItemContract: ComponentContract = {
  componentType: 'Swiper.Item',
  runtimeType: 'antdMobile.Swiper.Item',
  category: 'data-display',
  icon: 'Image',
  version: COMPONENT_CONTRACT_V1_VERSION,
  description: 'Swiper 中的单个滑块。',
  usageScenario: '需要为 Swiper 定义单页轮播内容时使用。',
  setterGroups: [
    { key: 'basic', label: '基础', category: 'data', icon: 'Box', defaultOpen: true, order: 10 },
    { key: 'advanced', label: '高级能力', category: 'advanced', icon: 'Shield', order: 20 },
  ],
  props: defineContractProps({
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
      description: '点击滑块时触发',
      params: [{ name: 'event', type: 'React.MouseEvent<HTMLDivElement>' }],
    },
  },
  slots: {},
  children: { type: 'nodes', description: '滑块内容' },
};
