# InfiniteScroll Examples

- status: `已完成`
- componentRef: `../components/data-display/infinite-scroll.md`
- officialDoc: <https://mobile.ant.design/zh/components/infinite-scroll/>
- officialSource: <https://github.com/ant-design/ant-design-mobile/blob/master/src/components/infinite-scroll/index.zh.md>
- demosSourceDir: <https://github.com/ant-design/ant-design-mobile/blob/master/src/components/infinite-scroll/demos>

## Progressive Rule

- Read this file only after the component contract is selected for the page.
- Use the demo titles to choose the smallest official example to inspect.
- Open the linked source only when the local contract summary is not enough.
- Do not copy React callback functions into Locode JSON. For `InfiniteScroll`, bind the
  contract-declared `props.loadMore` function prop to a Promise-safe page method expression.

## Official Demo Index

- `demos/demo1.tsx` - demo1 - <https://github.com/ant-design/ant-design-mobile/blob/master/src/components/infinite-scroll/demos/demo1.tsx>
- `demos/content.tsx` - content - <https://github.com/ant-design/ant-design-mobile/blob/master/src/components/infinite-scroll/demos/content.tsx>
- `demos/demo3.tsx` - demo3 - <https://github.com/ant-design/ant-design-mobile/blob/master/src/components/infinite-scroll/demos/demo3.tsx>
- `demos/demo2.tsx` - demo2 - <https://github.com/ant-design/ant-design-mobile/blob/master/src/components/infinite-scroll/demos/demo2.tsx>
- `demos/demo4.tsx` - demo4 - <https://github.com/ant-design/ant-design-mobile/blob/master/src/components/infinite-scroll/demos/demo4.tsx>

## Official Section Index

- 何时使用
- InfiniteScroll
- 自定义 Content
- 配合搜索使用
- 滚动加载无限长列表
- 请求失败时支持点击重试
- 常见问题
- 是否支持下拉刷新？
- 为什么配合 ahooks 的 `useDebounceFn` 或者 `useThrottleFn` 使用时会出现报错？
- 为什么 InfiniteScroll 由隐藏切换为显示时，一直处于 loading？
