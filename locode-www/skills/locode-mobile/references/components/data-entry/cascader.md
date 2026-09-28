# Cascader

- status: `已完成`
- source: `packages/schema/contracts/mobile`
- officialDoc: <https://mobile.ant.design/zh/components/cascader/>
- category: `data-entry`
- runtimeType: `antdMobile.Cascader`
- usageScenario: 地区、组织、分类等层级选项需要逐级选择时使用。
- description: 以弹层形式完成层级数据选择。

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
- `visible`: boolean; expression; default=false - 是否显示级联选择
- `title`: any; expression - 标题
- `cancelText`: any; expression; default=取消 - 取消按钮文字
- `confirmText`: any; expression; default=确定 - 确定按钮文字
- `destroyOnClose`: boolean; expression; default=true - 不可见时是否销毁 DOM 结构
- `forceRender`: boolean; expression; default=false - 是否强制渲染内容

## Events

- `onConfirm`: 确认时触发 Params: value:CascaderValue[], extend:CascaderValueExtend. ActionChain event array: event[0]=value, event[1]=extend.
- `onSelect`: 选项改变时触发 Params: value:CascaderValue[], extend:CascaderValueExtend. ActionChain event array: event[0]=value, event[1]=extend.
- `onTabsChange`: 切换面板时触发 Params: index:number.
- `onCancel`: 取消时触发
- `onClose`: 确认和取消时都会触发关闭事件

## Children

- type: `mixed` - 所选项渲染内容，可配置函数或展示节点

## Example Index

- Local progressive example index: `../../examples/data-entry/cascader.md`.
- Official demos/API: <https://mobile.ant.design/zh/components/cascader/>.
- Locode node shape: use `component`, stable `id`, `props`, `events`, and `children` only.
- Open examples only when the requested behavior needs a concrete API shape not already covered by the contract summary.
