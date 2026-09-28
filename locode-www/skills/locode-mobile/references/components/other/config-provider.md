# ConfigProvider

- status: `已完成`
- source: `packages/schema/contracts/mobile`
- officialDoc: <https://mobile.ant.design/zh/components/config-provider/>
- category: `other`
- runtimeType: `antdMobile.ConfigProvider`
- usageScenario: 需要设置国际化、主题、挂载容器或组件默认图标等全局行为时使用。
- description: 为组件树提供全局配置。

## Progressive Usage

- Read this file only when the generated mobile page actually uses this component.
- For detailed API examples, open the official document link above and inspect its Demos/API sections on demand.
- Use `events` and ActionChains for declared events. Only contract-declared function props may bind page methods; do not invent callback props or events.

## Props

- `locale`: object; expression - 本地化文案配置
- `checkList`: object; expression - CheckList 配置，例如 activeIcon
- `collapse`: object; expression - Collapse 配置，例如 arrowIcon
- `dropdown`: object; expression - Dropdown 配置，例如 arrowIcon
- `form`: object; expression - Form 配置，例如 helpIcon
- `input`: object; expression - Input 配置，例如 clearIcon
- `list`: object; expression - List 配置，例如 arrowIcon
- `navBar`: object; expression - NavBar 配置，例如 backIcon
- `noticeBar`: object; expression - NoticeBar 配置，例如 icon/closeIcon
- `popup`: object; expression - Popup 配置，例如 closeIcon
- `result`: object; expression - Result 配置，例如 success/error/info/waiting/warning 图标
- `searchBar`: object; expression - SearchBar 配置，例如 searchIcon
- `getContainer`: any; expression - 全局弹层挂载容器

## Events

- none

## Children

- type: `nodes` - 被全局配置包裹的移动端内容

## Example Index

- Local progressive example index: `../../examples/other/config-provider.md`.
- Official demos/API: <https://mobile.ant.design/zh/components/config-provider/>.
- Locode node shape: use `component`, stable `id`, `props`, `events`, and `children` only.
- Open examples only when the requested behavior needs a concrete API shape not already covered by the contract summary.
