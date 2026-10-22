# React page runtime

The React page bridge passes client-only permission feedback scope to the host fetcher.
`locode.request` and `locode.gateway` default to operation feedback. A page's primary data
read can explicitly set `accessScope: 'page'`; authorization then replaces that page with
the shared access result. Downloads always use operation feedback, including GET downloads.

Scope does not enter API query parameters, request bodies or headers, and never changes
server authorization. An operation rejection stops that operation and retains the page's
input and state. Schema pages derive their root-load scope through the engine; React code
declares the intention of a primary page read explicitly.

```tsx
await locode.gateway('primary-query-api', { method: 'GET', accessScope: 'page' });
await locode.gateway('save-api', { method: 'POST', body: values });
```

Allowed built-in dependencies, including `dayjs`, are supplied by `REACT_PAGE_HOST_MODULES` and
bundled with the host application. Opening a React page does not fetch these libraries from a
public CDN. The explicitly requested Baidu map integration still needs its service and API key.

Applications 宿主增量注入 locode.navigate 和可选 locode.workspace。工作区桥提供 instanceId、onRefresh（返回注销函数）、refreshTabs、setTitle、setDirty；无工作区时属性缺失，页面应按能力检测。注册刷新回调应读取最新筛选与分页，不重跑页面初始化。
