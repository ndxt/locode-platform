# IndexBar.Panel

- status: `已完成`
- source: `packages/schema/contracts/mobile`
- officialDoc: <https://mobile.ant.design/zh/components/index-bar/>
- category: `navigation`
- runtimeType: `antdMobile.IndexBar.Panel`
- usageScenario: 需要为 IndexBar 定义索引、侧边索引显示内容和主内容区分组标题时使用。
- description: IndexBar 中的单个索引分组面板。

## Progressive Usage

- Read this file only when the generated mobile page actually uses this component.
- For detailed API examples, open the official document link above and inspect its Demos/API sections on demand.
- Use `events` and ActionChains for declared events. Only contract-declared function props may bind page methods; do not invent callback props or events.

## Props

- `index`: string; required; expression - 索引，不可以重复
- `title`: any; expression - 左侧主内容区的分组标题，默认取 index
- `brief`: any; expression - 右侧索引条中的显示内容，默认取 index 的第一个字符
- `className`: string; expression - 根节点类名
- `style`: object; expression - 根节点样式对象

## Events

- none

## Children

- type: `nodes` - 分组面板内容

## Example Index

- Local progressive example index: `../../examples/navigation/index-bar-panel.md`.
- Official demos/API: <https://mobile.ant.design/zh/components/index-bar/>.
- Locode node shape: use `component`, stable `id`, `props`, `events`, and `children` only.
- Open examples only when the requested behavior needs a concrete API shape not already covered by the contract summary.
