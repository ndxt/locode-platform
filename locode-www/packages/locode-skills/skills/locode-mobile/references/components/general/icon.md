# Icon

- status: `已完成`
- source: Ant Design Mobile icon resource capability; no standalone mobile component contract yet
- officialDoc: <https://mobile.ant.design/zh/components/icon/>
- category: `general`
- runtimeType: `antdMobileIcons.*`
- usageScenario: 需要在按钮、导航、列表、空状态、反馈提示等位置表达动作或状态时使用。
- description: 图标资源能力，不作为第一版可拖拽 SchemaNode 组件契约。

## Progressive Usage

- Read this file only when a mobile component needs an icon prop, prefix, extra, or visual state.
- Prefer existing icon selector/resource wiring when available; do not invent a fake `Icon` component node unless the schema later adds a real mobile `Icon` contract.
- For exact icon names and imports, open the official document link above on demand.

## Props

- none for standalone SchemaNode usage in the current contract set.

## Events

- none

## Children

- type: `none`

## Example Index

- Local progressive example index: `../../examples/general/icon.md`.
- Official icon docs and icon names: <https://mobile.ant.design/zh/components/icon/>.
- Use icons through component props such as `Button.props.loadingIcon`, `List.Item.props.prefix`, `NavBar.props.backIcon`, or contract-specific icon fields when supported.
