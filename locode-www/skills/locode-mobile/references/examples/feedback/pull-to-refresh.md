# PullToRefresh Examples

- status: `已完成`
- componentRef: `../components/feedback/pull-to-refresh.md`
- officialDoc: <https://mobile.ant.design/zh/components/pull-to-refresh/>
- officialSource: <https://github.com/ant-design/ant-design-mobile/blob/master/src/components/pull-to-refresh/index.zh.md>
- demosSourceDir: <https://github.com/ant-design/ant-design-mobile/blob/master/src/components/pull-to-refresh/demos>

## Progressive Rule

- Read this file only after the component contract is selected for the page.
- Use the demo titles to choose the smallest official example to inspect.
- Open the linked source only when the local contract summary is not enough.
- Do not copy React callback functions into Locode JSON. For `PullToRefresh`, bind the
  contract-declared `props.onRefresh` function prop to a Promise-safe page method expression.

## Official Demo Index

- `demos/demo1.tsx` - demo1 - <https://github.com/ant-design/ant-design-mobile/blob/master/src/components/pull-to-refresh/demos/demo1.tsx>
- `demos/demo2.tsx` - demo2 - <https://github.com/ant-design/ant-design-mobile/blob/master/src/components/pull-to-refresh/demos/demo2.tsx>
- `demos/demo3.tsx` - demo3 - <https://github.com/ant-design/ant-design-mobile/blob/master/src/components/pull-to-refresh/demos/demo3.tsx>
- `demos/demo-nested.tsx` - 头部的一些内容 / 面板 A / 面板 B - <https://github.com/ant-design/ant-design-mobile/blob/master/src/components/pull-to-refresh/demos/demo-nested.tsx>

## Official Section Index

- 何时使用
- 基础用法
- 自定义提示文案
- 处理刷新失败的情况
- 内容区域存在多层嵌套
- PullToRefresh
- 常见问题
- 是否支持上拉加载更多？
- 关于浏览器的默认下拉行为
