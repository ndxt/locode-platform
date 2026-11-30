# React page runtime

The React page bridge passes client-only permission feedback scope to the host fetcher.
`locode.request` and `locode.gateway` default to operation feedback. A page's primary data
read can explicitly set `accessScope: 'page'`; authorization then replaces that page with
the shared access result. Downloads always use operation feedback, including GET downloads.

Scope does not enter API query parameters, request bodies or headers, and never changes
server authorization. An operation rejection stops that operation and retains the page's
input and state. Schema pages derive their root-load scope through the engine; React code
declares the intention of a primary page read explicitly.

In the applications runtime, `locode.gateway` executes the draft Gateway when the page is
opened in draft preview. Published pages and `locode.downloadGateway` use the published Gateway.

```tsx
await locode.gateway('primary-query-api', { method: 'GET', accessScope: 'page' });
await locode.gateway('save-api', { method: 'POST', body: values });
```

Allowed built-in dependencies, including `dayjs`, are supplied by `REACT_PAGE_HOST_MODULES` and
bundled with the host application. Opening a React page does not fetch these libraries from a
public CDN. The explicitly requested Baidu map integration still needs its service and API key.

Applications 宿主增量注入 locode.navigate 和可选 locode.workspace。工作区桥提供 instanceId、onRefresh（返回注销函数）、refreshTabs、setTitle、setDirty；无工作区时属性缺失，页面应按能力检测。注册刷新回调应读取最新筛选与分页，不重跑页面初始化。

## 编辑与保存

React 页面及其模块在源码变更时同步调用共享文档的 `replaceDocument` 和 `markDirty`。
它们没有独立的保存缓冲，不在保存请求阶段清除 dirty；是否保存成功由宿主统一确认。
重复源码和 Monaco 的受控值回显不产生新编辑，也不能清除 dirty；宿主传入的工作正文
不代表已保存基线。
冲突处理采用共享的“使用服务器内容 / 保留本地并覆盖”流程，宿主替换正文后编辑器接纳
所选源码，不回写替换前的源码，也不自行合并内容。
