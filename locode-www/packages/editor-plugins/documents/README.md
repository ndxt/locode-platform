# Documents Shell

该包提供独立文档页面 `DocumentsShell` 与 `createDocumentsApiClient`，由应用平台、
Locode Shell 和 Preview 的文档路由使用。文档树、内容展示、编辑与后台 REST 调用保留在此包。

唯一公开入口是 `@shenbi/editor-plugin-documents`。宿主通过 `DocumentsShellProps` 传入
应用信息、登录状态及后台适配器。本包不注册 IDE 导航、工作台视图或编辑器命令。
