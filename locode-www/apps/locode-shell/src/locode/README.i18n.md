# Shell 平台显示语言

`i18n.ts` 注册 `shellFrontend` 命名空间。`shellText` 只解析显式语义键；纯 TS 宿主校验、文件版本、数据库资源、流程绑定、发布和连接反馈不调用 React hook。`shellError` 保留原 Error 协议、cause 及调用方错误代码，通过 message getter 在显示时读取当前语言。

异步数据库扫描的 title/message、流程不可用原因、发布结果及目录检查的临时提示使用显示 getter。宿主只订阅语言以刷新显示；语言不加入请求、VFS 创建、项目启动、认证或业务插件的生命周期依赖。内置租户角色名按 roleCode 显示，后台 roleName 和业务角色字典保留原文。

本轮只处理平台固定界面和前端生成的显示反馈。以下内容保留原值：后台 Error.message/raw response、日志正文、TypeSchema/AI 元数据、字段/表/项目/文档名称、SQL 和业务记录，Outbox 的 lastError/conflict reason、恢复确认记录、备份正文及副本名称。新建文档和用户身份的 canonical 默认值也不随界面语言改变。文件问题与恢复检查在读取时生成的显示提示独立翻译，不回写原同步状态或恢复备份。

`i18n.test.ts` 检查已有本地 Error 和禁用提示即时切换、cause/后台原文及业务字典保留、角色语言切换不重复请求，以及双语资源和插值参数一致。`useLocodePreviewHost.test.tsx` 覆盖真实宿主角色显示切换和后台角色名称原文边界；同步和恢复测试继续验证数据及请求语义。
