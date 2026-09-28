# ActionSheet

- status: `已完成`
- source: `packages/schema/contracts/mobile`
- officialDoc: <https://mobile.ant.design/zh/components/action-sheet/>
- category: `feedback`
- runtimeType: `antdMobile.ActionSheet`
- usageScenario: 移动端需要让用户从多个动作中选择，尤其是分享、更多操作、危险操作时使用。
- description: 从底部弹出一组选项操作。

## Progressive Usage

- Read this file only when the generated mobile page actually uses this component.
- For detailed API examples, open the official document link above and inspect its Demos/API sections on demand.
- Use `events` and ActionChains for declared events. Only contract-declared function props may bind page methods; do not invent callback props or events.

## Props

- `actions`: array; expression; default=[] - 面板选项列表
- `visible`: boolean; expression; default=false - 是否显示
- `cancelText`: any; expression - 取消按钮文字，为空则不显示
- `extra`: SchemaNode; expression - 顶部额外区域
- `closeOnAction`: boolean; expression; default=false - 点击选项后是否关闭
- `closeOnMaskClick`: boolean; expression; default=true - 点击背景蒙层后是否关闭
- `destroyOnClose`: boolean; expression; default=false - 不可见时是否销毁 DOM 结构
- `forceRender`: boolean; expression; default=false - 是否强制渲染内容
- `safeArea`: boolean; expression; default=true - 是否开启安全区适配
- `getContainer`: any; expression - 指定挂载的 HTML 节点
- `popupClassName`: string; expression - 弹出层类名
- `styles`: object; expression - 语义化结构 style，支持 body 和 mask

## Events

- `onAction`: 点击选项时触发 Params: action:Action, index:number. ActionChain event array: event[0]=action, event[1]=index. Use event[0].key for the action key, not event.action.key.
- `onMaskClick`: 点击背景蒙层时触发
- `onClose`: 关闭时触发
- `afterClose`: 完全关闭后触发

## Children

- type: `none` - ActionSheet 由 actions 渲染

## Example Index

- Local progressive example index: `../../examples/feedback/action-sheet.md`.
- Official demos/API: <https://mobile.ant.design/zh/components/action-sheet/>.
- Locode node shape: use `component`, stable `id`, `props`, `events`, and `children` only.
- Open examples only when the requested behavior needs a concrete API shape not already covered by the contract summary.
