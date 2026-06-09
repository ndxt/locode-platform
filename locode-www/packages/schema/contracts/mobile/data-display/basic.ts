import {
  COMPONENT_CONTRACT_V1_VERSION,
  defineContractProps,
  type ComponentContract,
  type ContractProp,
} from '../../../types/contract';

const objectFitOptions = ['contain', 'cover', 'fill', 'none', 'scale-down'];

const sizeCssVarProp = (description: string): ContractProp => ({
  type: 'string',
  allowExpression: true,
  description,
});

const colorCssVarProp = (description: string): ContractProp => ({
  type: 'string',
  allowExpression: true,
  description,
  setter: 'color',
});

const avatarSizeProp = sizeCssVarProp('头像大小，对应 --size');
const avatarBorderRadiusProp = sizeCssVarProp('头像圆角，对应 --border-radius');

const imageWidthProp = sizeCssVarProp('图片宽度，对应 --width');
const imageHeightProp = sizeCssVarProp('图片高度，对应 --height');

const tagTextColorProp = colorCssVarProp('文字颜色，对应 --text-color');
const tagBackgroundColorProp = colorCssVarProp('背景颜色，对应 --background-color');
const tagBorderColorProp = colorCssVarProp('边框颜色，对应 --border-color');
const tagBorderRadiusProp = sizeCssVarProp('圆角大小，对应 --border-radius');

const pageIndicatorDotColorProp = colorCssVarProp('非当前页颜色，对应 --dot-color');
const pageIndicatorActiveDotColorProp = colorCssVarProp('当前页颜色，对应 --active-dot-color');
const pageIndicatorDotSizeProp = sizeCssVarProp('非当前页大小，对应 --dot-size');
const pageIndicatorActiveDotSizeProp = sizeCssVarProp('当前页大小，对应 --active-dot-size');
const pageIndicatorDotBorderRadiusProp = sizeCssVarProp('非当前页圆角，对应 --dot-border-radius');
const pageIndicatorActiveDotBorderRadiusProp = sizeCssVarProp(
  '当前页圆角，对应 --active-dot-border-radius',
);
const pageIndicatorDotSpacingProp = sizeCssVarProp('页码指示器小圆点间距，对应 --dot-spacing');

const footerBackgroundColorProp = colorCssVarProp('页脚背景色，对应 --background-color');

const cardBorderRadiusProp = sizeCssVarProp('卡片圆角大小，对应 --adm-card-border-radius');
const cardPaddingInlineProp = sizeCssVarProp('卡片水平内边距，对应 --adm-card-padding-inline');
const cardHeaderBorderWidthProp = sizeCssVarProp(
  'header 分割线宽度，对应 --adm-card-header-border-width',
);
const cardHeaderBorderColorProp = colorCssVarProp(
  'header 分割线颜色，对应 --adm-card-header-border-color',
);
const cardHeaderGapProp = sizeCssVarProp('header 水平间隙，对应 --adm-card-header-gap');
const cardHeaderPaddingBlockProp = sizeCssVarProp(
  'header 垂直内边距，对应 --adm-card-header-padding-block',
);
const cardBodyPaddingBlockProp = sizeCssVarProp(
  'body 垂直内边距，对应 --adm-card-body-padding-block',
);

export const mobileAvatarContract: ComponentContract = {
  componentType: 'Avatar',
  runtimeType: 'antdMobile.Avatar',
  category: 'data-display',
  icon: 'CircleUserRound',
  version: COMPONENT_CONTRACT_V1_VERSION,
  description: '用来代表用户或事物。',
  usageScenario: '需要更加直观地展现人物或事物特征时使用。',
  setterGroups: [
    { key: 'basic', label: '基础', category: 'data', icon: 'Box', defaultOpen: true, order: 10 },
    { key: 'state', label: '状态', category: 'interaction', icon: 'ImageOff', order: 20 },
    { key: 'appearance', label: '外观', category: 'style', icon: 'Palette', order: 30 },
    { key: 'advanced', label: '高级能力', category: 'advanced', icon: 'Shield', order: 40 },
  ],
  props: defineContractProps({
    src: {
      type: 'string',
      required: true,
      allowExpression: true,
      description: '头像的图片地址',
      setterGroup: 'basic',
    },
    alt: {
      type: 'string',
      allowExpression: true,
      description: '图片描述',
      setterGroup: 'basic',
    },
    fit: {
      type: 'enum',
      enum: objectFitOptions,
      default: 'cover',
      allowExpression: true,
      description: '图片填充模式',
      setterGroup: 'appearance',
    },
    fallback: {
      type: 'SchemaNode',
      allowExpression: true,
      description: '占位图，不配置时使用默认占位图',
      setterGroup: 'state',
    },
    lazy: {
      type: 'boolean',
      default: false,
      allowExpression: true,
      description: '是否懒加载图片',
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
        '--size': avatarSizeProp,
        '--border-radius': avatarBorderRadiusProp,
      },
      allowExpression: true,
      description: '根节点样式对象，支持 Avatar CSS 变量',
      setterGroup: 'appearance',
      setter: {
        type: 'object',
        layout: 'compactObject',
        columns: [
          { key: '--size', label: '大小', prop: avatarSizeProp },
          { key: '--border-radius', label: '圆角', prop: avatarBorderRadiusProp },
        ],
      },
    },
  }),
  events: {
    onClick: {
      description: '头像点击事件',
      params: [{ name: 'event', type: 'React.MouseEvent<HTMLDivElement | HTMLImageElement>' }],
    },
    onError: {
      description: '图片加载失败时触发',
      params: [{ name: 'event', type: 'React.SyntheticEvent<HTMLImageElement>' }],
    },
    onLoad: {
      description: '图片加载完成时触发',
      params: [{ name: 'event', type: 'React.SyntheticEvent<HTMLImageElement>' }],
    },
  },
  slots: {},
  children: { type: 'none', description: 'Avatar 内容由 src 和 fallback 提供' },
};

export const mobileCardContract: ComponentContract = {
  componentType: 'Card',
  runtimeType: 'antdMobile.Card',
  category: 'data-display',
  icon: 'PanelTop',
  version: COMPONENT_CONTRACT_V1_VERSION,
  description: '通用卡片容器。',
  usageScenario: '承载文字、列表、图片、段落等内容，便于用户浏览内容时使用。',
  setterGroups: [
    { key: 'basic', label: '基础', category: 'data', icon: 'Box', defaultOpen: true, order: 10 },
    { key: 'header', label: '头部', category: 'data', icon: 'PanelTop', order: 20 },
    { key: 'body', label: '内容区', category: 'data', icon: 'PanelBottom', order: 30 },
    { key: 'appearance', label: '外观', category: 'style', icon: 'Palette', order: 40 },
    { key: 'advanced', label: '高级能力', category: 'advanced', icon: 'Shield', order: 50 },
  ],
  props: defineContractProps({
    title: {
      type: 'any',
      allowExpression: true,
      description: 'header 左边区域',
      setterGroup: 'header',
      setter: 'text',
    },
    icon: {
      type: 'SchemaNode',
      allowExpression: true,
      description: 'header 左边图标',
      setterGroup: 'header',
    },
    extra: {
      type: 'SchemaNode',
      allowExpression: true,
      description: 'header 右边区域',
      setterGroup: 'header',
    },
    headerClassName: {
      type: 'string',
      allowExpression: true,
      description: 'header 自定义类名',
      setterGroup: 'header',
    },
    headerStyle: {
      type: 'object',
      allowExpression: true,
      description: 'header 自定义样式',
      setterGroup: 'header',
      setter: 'json',
    },
    bodyClassName: {
      type: 'string',
      allowExpression: true,
      description: 'body 自定义类名',
      setterGroup: 'body',
    },
    bodyStyle: {
      type: 'object',
      allowExpression: true,
      description: 'body 自定义样式',
      setterGroup: 'body',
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
        '--adm-card-border-radius': cardBorderRadiusProp,
        '--adm-card-padding-inline': cardPaddingInlineProp,
        '--adm-card-header-border-width': cardHeaderBorderWidthProp,
        '--adm-card-header-border-color': cardHeaderBorderColorProp,
        '--adm-card-header-gap': cardHeaderGapProp,
        '--adm-card-header-padding-block': cardHeaderPaddingBlockProp,
        '--adm-card-body-padding-block': cardBodyPaddingBlockProp,
      },
      allowExpression: true,
      description: '根节点样式对象，支持 Card CSS 变量',
      setterGroup: 'appearance',
      setter: {
        type: 'object',
        layout: 'compactObject',
        columns: [
          { key: '--adm-card-border-radius', label: '圆角', prop: cardBorderRadiusProp },
          { key: '--adm-card-padding-inline', label: '水平内距', prop: cardPaddingInlineProp },
          {
            key: '--adm-card-header-border-width',
            label: '头部分割线宽',
            prop: cardHeaderBorderWidthProp,
          },
          {
            key: '--adm-card-header-border-color',
            label: '头部分割线色',
            prop: cardHeaderBorderColorProp,
          },
          { key: '--adm-card-header-gap', label: '头部间隙', prop: cardHeaderGapProp },
          {
            key: '--adm-card-header-padding-block',
            label: '头部垂直内距',
            prop: cardHeaderPaddingBlockProp,
          },
          {
            key: '--adm-card-body-padding-block',
            label: '内容垂直内距',
            prop: cardBodyPaddingBlockProp,
          },
        ],
      },
    },
  }),
  events: {
    onClick: {
      description: '卡片点击事件',
      params: [{ name: 'event', type: 'React.MouseEvent<HTMLDivElement>' }],
    },
    onHeaderClick: {
      description: 'header 区域点击事件',
      params: [{ name: 'event', type: 'React.MouseEvent<HTMLDivElement>' }],
    },
    onBodyClick: {
      description: 'body 区域点击事件',
      params: [{ name: 'event', type: 'React.MouseEvent<HTMLDivElement>' }],
    },
  },
  slots: {},
  children: { type: 'nodes', description: '卡片 body 内容' },
};

export const mobileEllipsisContract: ComponentContract = {
  componentType: 'Ellipsis',
  runtimeType: 'antdMobile.Ellipsis',
  category: 'data-display',
  icon: 'Text',
  version: COMPONENT_CONTRACT_V1_VERSION,
  description: '展示空间不足时，隐去部分内容并用省略号替代。',
  usageScenario: '文本内容长度或高度超过列宽、行高，或自适应变窄时使用。',
  setterGroups: [
    { key: 'basic', label: '基础', category: 'data', icon: 'Box', defaultOpen: true, order: 10 },
    {
      key: 'expand',
      label: '展开收起',
      category: 'interaction',
      icon: 'ChevronsUpDown',
      order: 20,
    },
    { key: 'advanced', label: '高级能力', category: 'advanced', icon: 'Shield', order: 30 },
  ],
  props: defineContractProps({
    content: {
      type: 'string',
      required: true,
      default: '',
      allowExpression: true,
      description: '文本内容',
      setterGroup: 'basic',
      setter: 'textarea',
    },
    direction: {
      type: 'enum',
      enum: ['start', 'end', 'middle'],
      default: 'end',
      allowExpression: true,
      description: '省略位置',
      setterGroup: 'basic',
    },
    rows: {
      type: 'number',
      default: 1,
      allowExpression: true,
      description: '展示几行',
      setterGroup: 'basic',
    },
    expandText: {
      type: 'any',
      default: '',
      allowExpression: true,
      description: '展开操作的文案',
      setterGroup: 'expand',
      setter: 'text',
    },
    collapseText: {
      type: 'any',
      default: '',
      allowExpression: true,
      description: '收起操作的文案',
      setterGroup: 'expand',
      setter: 'text',
    },
    defaultExpanded: {
      type: 'boolean',
      default: false,
      allowExpression: true,
      description: '是否默认展开',
      setterGroup: 'expand',
    },
    stopPropagationForActionButtons: {
      type: 'array',
      default: [],
      allowExpression: true,
      description: '阻止展开/收起操作冒泡的事件列表',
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
      allowExpression: true,
      description: '根节点样式对象',
      setterGroup: 'advanced',
      setter: 'json',
    },
  }),
  events: {
    onContentClick: {
      description: '点击文本内容时触发',
      params: [{ name: 'event', type: 'React.MouseEvent<HTMLDivElement>' }],
    },
    onExpand: {
      description: '展开或收起的回调',
      params: [
        { name: 'expanded', type: 'boolean' },
        { name: 'info', type: '{ event: React.MouseEvent<HTMLAnchorElement> }' },
      ],
    },
  },
  slots: {},
  children: { type: 'none', description: 'Ellipsis 内容由 content 属性提供' },
};

export const mobileImageContract: ComponentContract = {
  componentType: 'Image',
  runtimeType: 'antdMobile.Image',
  category: 'data-display',
  icon: 'Image',
  version: COMPONENT_CONTRACT_V1_VERSION,
  description: '可预览的图片。',
  usageScenario: '需要展示图片，或加载大图时显示 loading、加载失败时做容错处理时使用。',
  setterGroups: [
    { key: 'basic', label: '基础', category: 'data', icon: 'Box', defaultOpen: true, order: 10 },
    { key: 'state', label: '状态', category: 'interaction', icon: 'ImageOff', order: 20 },
    { key: 'appearance', label: '外观', category: 'style', icon: 'Palette', order: 30 },
    { key: 'native', label: '原生属性', category: 'advanced', icon: 'Code', order: 40 },
    { key: 'advanced', label: '高级能力', category: 'advanced', icon: 'Shield', order: 50 },
  ],
  props: defineContractProps({
    src: {
      type: 'string',
      allowExpression: true,
      description: '图片地址',
      setterGroup: 'basic',
    },
    alt: {
      type: 'string',
      allowExpression: true,
      description: '图片描述',
      setterGroup: 'basic',
    },
    width: {
      type: 'any',
      allowExpression: true,
      description: '图片宽度，数字按 px 处理',
      setterGroup: 'appearance',
    },
    height: {
      type: 'any',
      allowExpression: true,
      description: '图片高度，数字按 px 处理',
      setterGroup: 'appearance',
    },
    fit: {
      type: 'enum',
      enum: objectFitOptions,
      default: 'fill',
      allowExpression: true,
      description: '图片填充模式',
      setterGroup: 'appearance',
    },
    placeholder: {
      type: 'SchemaNode',
      allowExpression: true,
      description: '加载时的占位',
      setterGroup: 'state',
    },
    fallback: {
      type: 'SchemaNode',
      allowExpression: true,
      description: '加载失败的占位',
      setterGroup: 'state',
    },
    lazy: {
      type: 'boolean',
      default: false,
      allowExpression: true,
      description: '是否懒加载图片',
      setterGroup: 'state',
    },
    draggable: {
      type: 'boolean',
      default: false,
      allowExpression: true,
      description: '是否允许用户拖拽图片',
      setterGroup: 'state',
    },
    crossOrigin: {
      type: 'enum',
      enum: ['anonymous', 'use-credentials'],
      allowExpression: true,
      description: '原生 img crossOrigin 属性',
      setterGroup: 'native',
    },
    decoding: {
      type: 'enum',
      enum: ['sync', 'async', 'auto'],
      allowExpression: true,
      description: '原生 img decoding 属性',
      setterGroup: 'native',
    },
    loading: {
      type: 'enum',
      enum: ['eager', 'lazy'],
      allowExpression: true,
      description: '原生 img loading 属性',
      setterGroup: 'native',
    },
    referrerPolicy: {
      type: 'string',
      allowExpression: true,
      description: '原生 img referrerPolicy 属性',
      setterGroup: 'native',
    },
    sizes: {
      type: 'string',
      allowExpression: true,
      description: '原生 img sizes 属性',
      setterGroup: 'native',
    },
    srcSet: {
      type: 'string',
      allowExpression: true,
      description: '原生 img srcSet 属性',
      setterGroup: 'native',
    },
    useMap: {
      type: 'string',
      allowExpression: true,
      description: '原生 img useMap 属性',
      setterGroup: 'native',
    },
    id: {
      type: 'string',
      allowExpression: true,
      description: '原生 img id 属性',
      setterGroup: 'native',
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
        '--width': imageWidthProp,
        '--height': imageHeightProp,
      },
      allowExpression: true,
      description: '根节点样式对象，支持 Image CSS 变量',
      setterGroup: 'appearance',
      setter: {
        type: 'object',
        layout: 'compactObject',
        columns: [
          { key: '--width', label: '宽度', prop: imageWidthProp },
          { key: '--height', label: '高度', prop: imageHeightProp },
        ],
      },
    },
  }),
  events: {
    onClick: {
      description: '图片点击事件',
      params: [{ name: 'event', type: 'React.MouseEvent<HTMLImageElement>' }],
    },
    onContainerClick: {
      description: '容器点击事件',
      params: [{ name: 'event', type: 'React.MouseEvent<HTMLDivElement>' }],
    },
    onError: {
      description: '加载失败时触发',
      params: [{ name: 'event', type: 'React.SyntheticEvent<HTMLImageElement>' }],
    },
    onLoad: {
      description: '图片加载完时触发',
      params: [{ name: 'event', type: 'React.SyntheticEvent<HTMLImageElement>' }],
    },
  },
  slots: {},
  children: { type: 'none', description: 'Image 内容由 src、placeholder 和 fallback 提供' },
};

export const mobileTagContract: ComponentContract = {
  componentType: 'Tag',
  runtimeType: 'antdMobile.Tag',
  category: 'data-display',
  icon: 'Tag',
  version: COMPONENT_CONTRACT_V1_VERSION,
  description: '进行标记和分类的小标签。',
  usageScenario: '标记事物属性、维度或进行分类时使用。',
  setterGroups: [
    { key: 'basic', label: '基础', category: 'data', icon: 'Box', defaultOpen: true, order: 10 },
    { key: 'appearance', label: '外观', category: 'style', icon: 'Palette', order: 20 },
    { key: 'advanced', label: '高级能力', category: 'advanced', icon: 'Shield', order: 30 },
  ],
  props: defineContractProps({
    color: {
      type: 'any',
      default: 'default',
      allowExpression: true,
      description:
        "标签色，可为 'default' | 'primary' | 'success' | 'warning' | 'danger' 或自定义颜色",
      setterGroup: 'appearance',
    },
    fill: {
      type: 'enum',
      enum: ['solid', 'outline'],
      default: 'solid',
      allowExpression: true,
      description: '填充模式',
      setterGroup: 'appearance',
    },
    round: {
      type: 'boolean',
      default: false,
      allowExpression: true,
      description: '是否圆角',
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
      shape: {
        '--text-color': tagTextColorProp,
        '--background-color': tagBackgroundColorProp,
        '--border-color': tagBorderColorProp,
        '--border-radius': tagBorderRadiusProp,
      },
      allowExpression: true,
      description: '根节点样式对象，支持 Tag CSS 变量',
      setterGroup: 'appearance',
      setter: {
        type: 'object',
        layout: 'compactObject',
        columns: [
          { key: '--text-color', label: '文字色', prop: tagTextColorProp },
          { key: '--background-color', label: '背景色', prop: tagBackgroundColorProp },
          { key: '--border-color', label: '边框色', prop: tagBorderColorProp },
          { key: '--border-radius', label: '圆角', prop: tagBorderRadiusProp },
        ],
      },
    },
  }),
  events: {
    onClick: {
      description: '标签点击事件',
      params: [{ name: 'event', type: 'React.MouseEvent<HTMLSpanElement>' }],
    },
  },
  slots: {},
  children: { type: 'mixed', description: '标签文本或子节点', default: '标签' },
};

export const mobilePageIndicatorContract: ComponentContract = {
  componentType: 'PageIndicator',
  runtimeType: 'antdMobile.PageIndicator',
  category: 'data-display',
  icon: 'MoreHorizontal',
  version: COMPONENT_CONTRACT_V1_VERSION,
  description: '指示当前显示的是多页面视图的哪一页。',
  usageScenario: '适用于表示当前内容区块可以横向滚动翻页。',
  setterGroups: [
    { key: 'basic', label: '基础', category: 'data', icon: 'Box', defaultOpen: true, order: 10 },
    { key: 'appearance', label: '外观', category: 'style', icon: 'Palette', order: 20 },
    { key: 'advanced', label: '高级能力', category: 'advanced', icon: 'Shield', order: 30 },
  ],
  props: defineContractProps({
    total: {
      type: 'number',
      required: true,
      default: 3,
      allowExpression: true,
      description: '总页数，官方组件必填；编辑器新建默认 3',
      setterGroup: 'basic',
    },
    current: {
      type: 'number',
      required: true,
      default: 0,
      allowExpression: true,
      description: '当前页，从 0 开始计数',
      setterGroup: 'basic',
    },
    direction: {
      type: 'enum',
      enum: ['horizontal', 'vertical'],
      default: 'horizontal',
      allowExpression: true,
      description: '方向',
      setterGroup: 'appearance',
    },
    color: {
      type: 'enum',
      enum: ['primary', 'white'],
      default: 'primary',
      allowExpression: true,
      description: '颜色',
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
      shape: {
        '--dot-color': pageIndicatorDotColorProp,
        '--active-dot-color': pageIndicatorActiveDotColorProp,
        '--dot-size': pageIndicatorDotSizeProp,
        '--active-dot-size': pageIndicatorActiveDotSizeProp,
        '--dot-border-radius': pageIndicatorDotBorderRadiusProp,
        '--active-dot-border-radius': pageIndicatorActiveDotBorderRadiusProp,
        '--dot-spacing': pageIndicatorDotSpacingProp,
      },
      allowExpression: true,
      description: '根节点样式对象，支持 PageIndicator CSS 变量',
      setterGroup: 'appearance',
      setter: {
        type: 'object',
        layout: 'compactObject',
        columns: [
          { key: '--dot-color', label: '点颜色', prop: pageIndicatorDotColorProp },
          { key: '--active-dot-color', label: '激活点颜色', prop: pageIndicatorActiveDotColorProp },
          { key: '--dot-size', label: '点大小', prop: pageIndicatorDotSizeProp },
          { key: '--active-dot-size', label: '激活点大小', prop: pageIndicatorActiveDotSizeProp },
          { key: '--dot-border-radius', label: '点圆角', prop: pageIndicatorDotBorderRadiusProp },
          {
            key: '--active-dot-border-radius',
            label: '激活点圆角',
            prop: pageIndicatorActiveDotBorderRadiusProp,
          },
          { key: '--dot-spacing', label: '点间距', prop: pageIndicatorDotSpacingProp },
        ],
      },
    },
  }),
  events: {},
  slots: {},
  children: { type: 'none', description: 'PageIndicator 内容由 total 和 current 生成' },
};

export const mobileFooterContract: ComponentContract = {
  componentType: 'Footer',
  runtimeType: 'antdMobile.Footer',
  category: 'data-display',
  icon: 'PanelBottom',
  version: COMPONENT_CONTRACT_V1_VERSION,
  description: '页面底部信息描述。',
  usageScenario: '适用于页面底部品牌、版权、帮助链接等信息描述。',
  setterGroups: [
    { key: 'basic', label: '基础', category: 'data', icon: 'Box', defaultOpen: true, order: 10 },
    { key: 'links', label: '链接', category: 'data', icon: 'Link', order: 20 },
    { key: 'chips', label: '标签', category: 'data', icon: 'Tags', order: 30 },
    { key: 'appearance', label: '外观', category: 'style', icon: 'Palette', order: 40 },
    { key: 'advanced', label: '高级能力', category: 'advanced', icon: 'Shield', order: 50 },
  ],
  props: defineContractProps({
    label: {
      type: 'any',
      default: '',
      allowExpression: true,
      description: '带分割线的顶部内容',
      setterGroup: 'basic',
      setter: 'text',
    },
    content: {
      type: 'any',
      default: '',
      allowExpression: true,
      description: '普通内容部分',
      setterGroup: 'basic',
      setter: 'textarea',
    },
    links: {
      type: 'array',
      default: [],
      allowExpression: true,
      description: '链接内容列表，元素结构为 { text, href }',
      setterGroup: 'links',
      setter: 'json',
    },
    chips: {
      type: 'array',
      default: [],
      allowExpression: true,
      description: "底部标签列表，元素结构为 { text, type }，type 可为 'plain' 或 'link'",
      setterGroup: 'chips',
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
        '--background-color': footerBackgroundColorProp,
      },
      allowExpression: true,
      description: '根节点样式对象，支持 Footer CSS 变量',
      setterGroup: 'appearance',
      setter: {
        type: 'object',
        layout: 'compactObject',
        columns: [{ key: '--background-color', label: '背景色', prop: footerBackgroundColorProp }],
      },
    },
  }),
  events: {
    onChipClick: {
      description: "点击底部标签触发，仅在标签 type 为 'link' 时生效",
      params: [
        { name: 'item', type: 'ChipItem' },
        { name: 'index', type: 'number' },
      ],
    },
    onLinkClick: {
      description: '点击链接触发，拦截 a 标签的 href 跳转',
      params: [
        { name: 'item', type: 'LinkItem' },
        { name: 'index', type: 'number' },
      ],
    },
  },
  slots: {},
  children: { type: 'none', description: 'Footer 内容由 label、links、content 和 chips 属性提供' },
};

const segmentedBackgroundProp = colorCssVarProp('背景色，对应 --segmented-background');
const segmentedItemColorProp = colorCssVarProp('分段项文本颜色，对应 --segmented-item-color');
const segmentedItemSelectedBackgroundProp = colorCssVarProp(
  '被选中分段背景色，对应 --segmented-item-selected-background',
);
const segmentedItemSelectedColorProp = colorCssVarProp(
  '被选中分段项文本颜色，对应 --segmented-item-selected-color',
);
const segmentedItemDisabledColorProp = colorCssVarProp(
  '禁用分段项文本颜色，对应 --segmented-item-disabled-color',
);

export const mobileSegmentedContract: ComponentContract = {
  componentType: 'Segmented',
  runtimeType: 'antdMobile.Segmented',
  category: 'data-display',
  icon: 'PanelTop',
  version: COMPONENT_CONTRACT_V1_VERSION,
  description: '分段控制器。',
  usageScenario: '展示多个选项并允许用户选择单个选项，切换后关联区域内容发生变化时使用。',
  setterGroups: [
    { key: 'basic', label: '基础', category: 'data', icon: 'Box', defaultOpen: true, order: 10 },
    { key: 'state', label: '状态', category: 'interaction', icon: 'MousePointer2', order: 20 },
    { key: 'appearance', label: '外观', category: 'style', icon: 'Palette', order: 30 },
    { key: 'advanced', label: '高级能力', category: 'advanced', icon: 'Shield', order: 40 },
  ],
  props: defineContractProps({
    options: {
      type: 'array',
      default: [],
      allowExpression: true,
      description: '数据化配置选项，可为 string[]、number[] 或 SegmentedItemType[]',
      setterGroup: 'basic',
      setter: 'json',
    },
    value: {
      type: 'any',
      allowExpression: true,
      description: '当前选中的值',
      setterGroup: 'basic',
    },
    defaultValue: {
      type: 'any',
      allowExpression: true,
      description: '默认选中的值',
      setterGroup: 'basic',
    },
    block: {
      type: 'boolean',
      default: false,
      allowExpression: true,
      description: '将宽度调整为父元素宽度',
      setterGroup: 'appearance',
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
        '--segmented-background': segmentedBackgroundProp,
        '--segmented-item-color': segmentedItemColorProp,
        '--segmented-item-selected-background': segmentedItemSelectedBackgroundProp,
        '--segmented-item-selected-color': segmentedItemSelectedColorProp,
        '--segmented-item-disabled-color': segmentedItemDisabledColorProp,
      },
      allowExpression: true,
      description: '根节点样式对象，支持 Segmented CSS 变量',
      setterGroup: 'appearance',
      setter: {
        type: 'object',
        layout: 'compactObject',
        columns: [
          { key: '--segmented-background', label: '背景色', prop: segmentedBackgroundProp },
          { key: '--segmented-item-color', label: '项文字色', prop: segmentedItemColorProp },
          {
            key: '--segmented-item-selected-background',
            label: '选中背景色',
            prop: segmentedItemSelectedBackgroundProp,
          },
          {
            key: '--segmented-item-selected-color',
            label: '选中文字色',
            prop: segmentedItemSelectedColorProp,
          },
          {
            key: '--segmented-item-disabled-color',
            label: '禁用文字色',
            prop: segmentedItemDisabledColorProp,
          },
        ],
      },
    },
  }),
  events: {
    onChange: {
      description: '选项变化时的回调函数',
      params: [{ name: 'value', type: 'string | number' }],
    },
  },
  slots: {},
  children: { type: 'none', description: 'Segmented 内容由 options 属性提供' },
};

const stepsTitleFontSizeProp = sizeCssVarProp('标题字号，对应 --title-font-size');
const stepsDescriptionFontSizeProp = sizeCssVarProp('描述字号，对应 --description-font-size');
const stepsIndicatorMarginRightProp = sizeCssVarProp(
  '指示器和文字内容额外间距，对应 --indicator-margin-right',
);
const stepsIconSizeProp = sizeCssVarProp('指示器图标大小，对应 --icon-size');

export const mobileStepsContract: ComponentContract = {
  componentType: 'Steps',
  runtimeType: 'antdMobile.Steps',
  category: 'data-display',
  icon: 'ListOrdered',
  version: COMPONENT_CONTRACT_V1_VERSION,
  description: '引导用户按照流程完成任务的导航条。',
  usageScenario: '任务复杂或存在先后关系，需要分解成一系列步骤时使用。',
  setterGroups: [
    { key: 'basic', label: '基础', category: 'data', icon: 'Box', defaultOpen: true, order: 10 },
    { key: 'appearance', label: '外观', category: 'style', icon: 'Palette', order: 20 },
    { key: 'advanced', label: '高级能力', category: 'advanced', icon: 'Shield', order: 30 },
  ],
  props: defineContractProps({
    current: {
      type: 'number',
      default: 0,
      allowExpression: true,
      description: '指定当前步骤，从 0 开始计数',
      setterGroup: 'basic',
    },
    direction: {
      type: 'enum',
      enum: ['horizontal', 'vertical'],
      default: 'horizontal',
      allowExpression: true,
      description: '步骤条方向',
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
      shape: {
        '--title-font-size': stepsTitleFontSizeProp,
        '--description-font-size': stepsDescriptionFontSizeProp,
        '--indicator-margin-right': stepsIndicatorMarginRightProp,
        '--icon-size': stepsIconSizeProp,
      },
      allowExpression: true,
      description: '根节点样式对象，支持 Steps CSS 变量',
      setterGroup: 'appearance',
      setter: {
        type: 'object',
        layout: 'compactObject',
        columns: [
          { key: '--title-font-size', label: '标题字号', prop: stepsTitleFontSizeProp },
          {
            key: '--description-font-size',
            label: '描述字号',
            prop: stepsDescriptionFontSizeProp,
          },
          {
            key: '--indicator-margin-right',
            label: '指示器间距',
            prop: stepsIndicatorMarginRightProp,
          },
          { key: '--icon-size', label: '图标大小', prop: stepsIconSizeProp },
        ],
      },
    },
  }),
  events: {},
  slots: {},
  children: { type: 'nodes', description: 'Steps.Step 子节点列表' },
};

export const mobileStepsStepContract: ComponentContract = {
  componentType: 'Steps.Step',
  runtimeType: 'antdMobile.Steps.Step',
  category: 'data-display',
  icon: 'Circle',
  version: COMPONENT_CONTRACT_V1_VERSION,
  description: 'Steps 中的单个步骤。',
  usageScenario: '需要为 Steps 定义标题、描述、图标和状态时使用。',
  setterGroups: [
    { key: 'basic', label: '基础', category: 'data', icon: 'Box', defaultOpen: true, order: 10 },
    { key: 'state', label: '状态', category: 'interaction', icon: 'MousePointer2', order: 20 },
    { key: 'advanced', label: '高级能力', category: 'advanced', icon: 'Shield', order: 30 },
  ],
  props: defineContractProps({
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
      description: '步骤详情描述',
      setterGroup: 'basic',
      setter: 'textarea',
    },
    icon: {
      type: 'SchemaNode',
      allowExpression: true,
      description: '步骤图标',
      setterGroup: 'basic',
    },
    status: {
      type: 'enum',
      enum: ['wait', 'process', 'finish', 'error'],
      default: 'wait',
      allowExpression: true,
      description: '指定状态；不配置时由 Steps.current 自动指定',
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
  children: { type: 'none', description: 'Steps.Step 内容由 title、description 和 icon 提供' },
};

const waterMarkZIndexProp = {
  type: 'number',
  default: 2000,
  allowExpression: true,
  description: '水印浮层 z-index，对应 --z-index',
} satisfies ContractProp;

export const mobileWaterMarkContract: ComponentContract = {
  componentType: 'WaterMark',
  runtimeType: 'antdMobile.WaterMark',
  category: 'data-display',
  icon: 'Shield',
  version: COMPONENT_CONTRACT_V1_VERSION,
  description: '页面上添加特定的文字或图案。',
  usageScenario: '适用于防止信息盗用。',
  setterGroups: [
    { key: 'basic', label: '基础', category: 'data', icon: 'Box', defaultOpen: true, order: 10 },
    { key: 'image', label: '图片水印', category: 'data', icon: 'Image', order: 20 },
    { key: 'text', label: '文字样式', category: 'style', icon: 'Text', order: 30 },
    { key: 'layout', label: '布局', category: 'style', icon: 'Grid3X3', order: 40 },
    { key: 'advanced', label: '高级能力', category: 'advanced', icon: 'Shield', order: 50 },
  ],
  props: defineContractProps({
    content: {
      type: 'any',
      allowExpression: true,
      description: '水印文字内容，可为 string 或 string[]',
      setterGroup: 'basic',
      setter: 'json',
    },
    image: {
      type: 'string',
      allowExpression: true,
      description: '图片源，优先使用图片渲染水印',
      setterGroup: 'image',
    },
    imageWidth: {
      type: 'number',
      default: 120,
      allowExpression: true,
      description: '图片宽度',
      setterGroup: 'image',
    },
    imageHeight: {
      type: 'number',
      default: 64,
      allowExpression: true,
      description: '图片高度',
      setterGroup: 'image',
    },
    fontColor: {
      type: 'string',
      default: 'rgba(0,0,0,.15)',
      allowExpression: true,
      description: '水印文字颜色',
      setterGroup: 'text',
      setter: 'color',
    },
    fontStyle: {
      type: 'enum',
      enum: ['none', 'normal', 'italic', 'oblique'],
      default: 'normal',
      allowExpression: true,
      description: '文字样式',
      setterGroup: 'text',
    },
    fontFamily: {
      type: 'string',
      default: 'sans-serif',
      allowExpression: true,
      description: '字体',
      setterGroup: 'text',
    },
    fontWeight: {
      type: 'any',
      default: 'normal',
      allowExpression: true,
      description: '字重，可为 normal、light、weight 或 number',
      setterGroup: 'text',
    },
    fontSize: {
      type: 'any',
      default: 14,
      allowExpression: true,
      description: '文字大小',
      setterGroup: 'text',
    },
    fullPage: {
      type: 'boolean',
      default: true,
      allowExpression: true,
      description: '是否覆盖整个页面',
      setterGroup: 'layout',
    },
    gapX: {
      type: 'number',
      default: 24,
      allowExpression: true,
      description: '水印之间的水平间距',
      setterGroup: 'layout',
    },
    gapY: {
      type: 'number',
      default: 48,
      allowExpression: true,
      description: '水印之间的垂直间距',
      setterGroup: 'layout',
    },
    width: {
      type: 'number',
      default: 120,
      allowExpression: true,
      description: '水印宽度',
      setterGroup: 'layout',
    },
    height: {
      type: 'number',
      default: 64,
      allowExpression: true,
      description: '水印高度',
      setterGroup: 'layout',
    },
    rotate: {
      type: 'number',
      default: -22,
      allowExpression: true,
      description: '水印绘制时旋转角度，单位度',
      setterGroup: 'layout',
    },
    zIndex: {
      type: 'number',
      default: 2000,
      allowExpression: true,
      description: '追加的水印元素 z-index',
      setterGroup: 'advanced',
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
        '--z-index': waterMarkZIndexProp,
      },
      allowExpression: true,
      description: '根节点样式对象，支持 WaterMark CSS 变量',
      setterGroup: 'advanced',
      setter: {
        type: 'object',
        layout: 'compactObject',
        columns: [{ key: '--z-index', label: '层级', prop: waterMarkZIndexProp }],
      },
    },
  }),
  events: {},
  slots: {},
  children: { type: 'none', description: 'WaterMark 内容由 content 或 image 属性提供' },
};
