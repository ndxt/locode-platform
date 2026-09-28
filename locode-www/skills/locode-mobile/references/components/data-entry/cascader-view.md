# CascaderView

- status: `已完成`
- source: `packages/schema/contracts/mobile`
- officialDoc: <https://mobile.ant.design/zh/components/cascader-view/>
- category: `data-entry`
- runtimeType: `antdMobile.CascaderView`
- usageScenario: 不需要弹层，页面内固定展示层级选择器时使用。
- description: 直接嵌入页面的级联选择视图。

## Progressive Usage

- Read this file only when the generated mobile page actually uses this component.
- For detailed API examples, open the official document link above and inspect its Demos/API sections on demand.
- Use `events` and ActionChains for declared events. Only contract-declared function props may bind page methods; do not invent callback props or events.

## Props

- `options`: array; required; expression; default=[] - 级联数据
- `value`: array; expression - 选中项
- `defaultValue`: array; expression; default=[] - 默认选中项
- `placeholder`: any; expression; default=请选择 - 未选中时的提示文案，支持 string 或函数
- `loading`: boolean; expression; default=false - 是否开启骨架屏
- `fieldNames`: object; expression - 自定义 options 中 label/value/disabled/children 字段
- `activeIcon`: SchemaNode; expression - 选中图标
- `optionRender`: function; expression - 自定义选项渲染函数
- `style`: object; expression - 根节点样式对象，支持 CascaderView CSS 变量

## Events

- `onChange`: 选项改变时触发 Params: value:CascaderValue[], extend:CascaderValueExtend. ActionChain event array: event[0]=value, event[1]=extend.
- `onTabsChange`: 切换面板时触发 Params: index:number.

## Children

- type: `none` - CascaderView 由 options 渲染

## Example Index

- Local progressive example index: `../../examples/data-entry/cascader-view.md`.
- Official demos/API: <https://mobile.ant.design/zh/components/cascader-view/>.
- Locode node shape: use `component`, stable `id`, `props`, `events`, and `children` only.
- Open examples only when the requested behavior needs a concrete API shape not already covered by the contract summary.
