# Footer

- status: `已完成`
- source: `packages/schema/contracts/mobile`
- officialDoc: <https://mobile.ant.design/zh/components/footer/>
- category: `data-display`
- runtimeType: `antdMobile.Footer`
- usageScenario: 适用于页面底部品牌、版权、帮助链接等信息描述。
- description: 页面底部信息描述。

## Progressive Usage

- Read this file only when the generated mobile page actually uses this component.
- For detailed API examples, open the official document link above and inspect its Demos/API sections on demand.
- Use `events` and ActionChains for declared events. Only contract-declared function props may bind page methods; do not invent callback props or events.

## Props

- `label`: any; expression; default= - 带分割线的顶部内容
- `content`: any; expression; default= - 普通内容部分
- `links`: array; expression; default=[] - 链接内容列表，元素结构为 { text, href }
- `chips`: array; expression; default=[] - 底部标签列表，元素结构为 { text, type }，type 可为 'plain' 或 'link'
- `className`: string; expression - 根节点类名
- `style`: object; expression - 根节点样式对象，支持 Footer CSS 变量

## Events

- `onChipClick`: 点击底部标签触发，仅在标签 type 为 'link' 时生效 Params: item:ChipItem, index:number. ActionChain event array: event[0]=item, event[1]=index.
- `onLinkClick`: 点击链接触发，拦截 a 标签的 href 跳转 Params: item:LinkItem, index:number. ActionChain event array: event[0]=item, event[1]=index.

## Children

- type: `none` - Footer 内容由 label、links、content 和 chips 属性提供

## Example Index

- Local progressive example index: `../../examples/data-display/footer.md`.
- Official demos/API: <https://mobile.ant.design/zh/components/footer/>.
- Locode node shape: use `component`, stable `id`, `props`, `events`, and `children` only.
- Open examples only when the requested behavior needs a concrete API shape not already covered by the contract summary.
