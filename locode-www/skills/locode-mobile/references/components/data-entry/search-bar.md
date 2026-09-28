# SearchBar

- status: `已完成`
- source: `packages/schema/contracts/mobile`
- officialDoc: <https://mobile.ant.design/zh/components/search-bar/>
- category: `data-entry`
- runtimeType: `antdMobile.SearchBar`
- usageScenario: 需要快速缩小信息范围、触发搜索或筛选时使用。
- description: 搜索场景专用输入框。

## Progressive Usage

- Read this file only when the generated mobile page actually uses this component.
- For detailed API examples, open the official document link above and inspect its Demos/API sections on demand.
- Use `events` and ActionChains for declared events. Only contract-declared function props may bind page methods; do not invent callback props or events.

## Props

- `value`: string; expression - 输入值
- `placeholder`: string; expression - 提示文本
- `cancelText`: string; expression; default=取消 - 取消按钮文案
- `maxLength`: number; expression - 输入最大字符数
- `clearable`: boolean; expression; default=true - 是否启用清除图标
- `clearOnCancel`: boolean; expression; default=true - 点击取消按钮后是否清空输入框
- `onlyShowClearWhenFocus`: boolean; expression; default=false - 是否只在聚焦时显示清除图标
- `showCancelButton`: any; expression; default=false - 是否显示取消按钮，支持 boolean 或函数
- `searchIcon`: SchemaNode; expression - 自定义搜索图标
- `className`: string; expression - 根节点类名
- `style`: object; expression - 根节点样式对象，支持 SearchBar CSS 变量

## Events

- `onSearch`: 输入框回车时触发 Params: value:string.
- `onChange`: 输入框内容变化时触发 Params: value:string.
- `onCancel`: 点击取消按钮时触发
- `onClear`: 点击清除按钮后触发
- `onFocus`: 输入框获得焦点时触发 Params: event:React.FocusEvent<HTMLInputElement>.
- `onBlur`: 输入框失去焦点时触发 Params: event:React.FocusEvent<HTMLInputElement>.

## Children

- type: `none` - SearchBar 不接收子节点

## Example Index

- Local progressive example index: `../../examples/data-entry/search-bar.md`.
- Official demos/API: <https://mobile.ant.design/zh/components/search-bar/>.
- Locode node shape: use `component`, stable `id`, `props`, `events`, and `children` only.
- Open examples only when the requested behavior needs a concrete API shape not already covered by the contract summary.
