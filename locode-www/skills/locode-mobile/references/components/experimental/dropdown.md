# Dropdown

- status: `已完成`
- source: `packages/schema/contracts/mobile`
- officialDoc: <https://mobile.ant.design/zh/components/dropdown/>
- category: `experimental`
- runtimeType: `antdMobile.Dropdown`
- usageScenario: 顶部筛选、排序和轻量菜单需要从导航区域下拉展开时使用。
- description: 下拉菜单容器。

## Progressive Usage

- Read this file only when the generated mobile page actually uses this component.
- For detailed API examples, open the official document link above and inspect its Demos/API sections on demand.
- Use `events` and ActionChains for declared events. Only contract-declared function props may bind page methods; do not invent callback props or events.

## Props

- `activeKey`: string; expression - 激活的 Item key
- `defaultActiveKey`: string; expression; default=null - 默认激活的 Item key
- `closeOnClickAway`: boolean; expression; default=false - 点击外部区域后是否自动隐藏
- `closeOnMaskClick`: boolean; expression; default=true - 点击遮罩后是否自动隐藏
- `arrowIcon`: SchemaNode; expression - 自定义箭头图标
- `getContainer`: any; expression - 自定义弹窗父容器

## Events

- `onChange`: activeKey 变化时触发 Params: activeKey:string | null.

## Children

- type: `nodes` - Dropdown.Item 子节点列表

## Example Index

- Local progressive example index: `../../examples/experimental/dropdown.md`.
- Official demos/API: <https://mobile.ant.design/zh/components/dropdown/>.
- Locode node shape: use `component`, stable `id`, `props`, `events`, and `children` only.
- Open examples only when the requested behavior needs a concrete API shape not already covered by the contract summary.
