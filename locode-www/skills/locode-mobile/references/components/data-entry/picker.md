# Picker

- status: `已完成`
- source: `packages/schema/contracts/mobile`
- officialDoc: <https://mobile.ant.design/zh/components/picker/>
- category: `data-entry`
- runtimeType: `antdMobile.Picker`
- usageScenario: 选项较多且适合移动端滚动选择时使用。
- description: 滚轮式选择一个或多个选项。

## Progressive Usage

- Read this file only when the generated mobile page actually uses this component.
- For detailed API examples, open the official document link above and inspect its Demos/API sections on demand.
- Keep Locode behavior in `events` and ActionChains; do not generate React callback functions in `props.onXxx`.
- `Picker.children` is a render function in Ant Design Mobile, not a plain display slot. Do not put
  scalar text, `{{ valueLabel }}`, or ordinary SchemaNode content in `children`.
- For small enum form fields such as status, yes/no, or 2-5 fixed options, use `Selector` or
  `Radio.Group` instead of `Picker`.
- If `Picker` is truly needed, either omit `children` and control `props.visible` from state, or use
  a valid render-function expression only when the runtime explicitly supports it.

## Props

- `columns`: array; required; expression; default=[] - 配置每一列的选项
- `value`: array; expression - 选中项
- `defaultValue`: array; expression; default=[] - 默认选中项
- `visible`: boolean; expression; default=false - 是否显示选择器
- `title`: any; expression - 标题
- `cancelText`: any; expression; default=取消 - 取消按钮文字
- `confirmText`: any; expression; default=确定 - 确定按钮文字
- `closeOnMaskClick`: boolean; expression; default=true - 点击背景蒙层后是否关闭
- `destroyOnClose`: boolean; expression; default=false - 不可见时是否销毁 DOM 结构
- `forceRender`: boolean; expression; default=false - 是否强制渲染内容
- `mouseWheel`: boolean; expression; default=false - 是否允许鼠标滚轮选择
- `loading`: boolean; expression; default=false - 是否处于加载状态
- `loadingContent`: SchemaNode; expression - 加载状态下展示的内容
- `renderLabel`: function; expression - 自定义渲染每列展示的内容
- `popupClassName`: string; expression - Popup 弹层容器类名
- `popupStyle`: object; expression - Popup 弹层容器样式
- `style`: object; expression - 根节点样式对象，支持 Picker CSS 变量

## Events

- `onConfirm`: 确认时触发 Params: value:PickerValue[], extend:PickerValueExtend.
- `onSelect`: 选项改变时触发 Params: value:PickerValue[], extend:PickerValueExtend.
- `onCancel`: 取消时触发
- `onClose`: 确认和取消时都会触发关闭事件

## Children

- type: `none` - PageSchema 不使用普通 children 承载 Picker 展示文本。Ant Design Mobile
  的 Picker children 是运行时渲染函数；普通展示文本无效，会导致 `Picker.children` 被当作函数
  调用时报错。

## Example Index

- Local progressive example index: `../../examples/data-entry/picker.md`.
- Official demos/API: <https://mobile.ant.design/zh/components/picker/>.
- Locode node shape: use `component`, stable `id`, `props`, `events`, and `children` only.
- Open examples only when the requested behavior needs a concrete API shape not already covered by the contract summary.
