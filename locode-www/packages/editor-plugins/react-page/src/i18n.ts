import { registerTranslationNamespace } from '@shenbi/i18n';

export const reactPageLocaleResources = {
  'zh-CN': {
    pluginName: 'React 页面',
    compiled: '编译成功',
    error: '错误',
    loading: '加载中',
    inspector: {
      selectOutline: '请先在左侧大纲选择一个 JSX 元素。',
      element: '元素',
      props: '属性',
      selectCanvas: '请先在画布中选择一个 JSX 元素。',
    },
    events: {
      clear: '清空',
      hint: '事件会回写为 JSX 属性，例如 onClick={() => {}}。',
      source: '{{event}} 事件源码',
    },
    tabs: {
      props: '属性',
      style: '样式',
      events: '事件',
      source: '源码',
    },
    resize: '调整 React Page 代码和画布区域宽度',
    module: {
      type: 'TSX 模块',
      name: 'React 模块',
      readFailed: '部分模块读取失败，其余模块和本地编辑已保留。',
      retryRead: '重试读取模块',
    },
    sourcePosition: '{{tag}} 位于 {{line}}:{{column}}',
    compiling: '正在编译 React Page...',
    loadingDependencies: '正在加载 React Page 外部依赖...',
  },
  'en-US': {
    pluginName: 'React Page',
    compiled: 'Compiled',
    error: 'Error',
    loading: 'Loading',
    inspector: {
      selectOutline: 'Select a JSX element in the outline first.',
      element: 'Element',
      props: 'Props',
      selectCanvas: 'Select a JSX element in the canvas first.',
    },
    events: {
      clear: 'Clear',
      hint: 'Events are written to JSX props, for example onClick={() => {}}.',
      source: '{{event}} event source',
    },
    tabs: {
      props: 'Props',
      style: 'Style',
      events: 'Events',
      source: 'Source',
    },
    resize: 'Resize the React Page code and canvas areas',
    module: {
      type: 'TSX module',
      name: 'React module',
      readFailed: 'Some modules could not be read. Other modules and local edits were retained.',
      retryRead: 'Retry module loading',
    },
    sourcePosition: '{{tag}} at {{line}}:{{column}}',
    compiling: 'Compiling React Page…',
    loadingDependencies: 'Loading React Page dependencies…',
  },
} as const;

registerTranslationNamespace('pluginReactPage', reactPageLocaleResources);
