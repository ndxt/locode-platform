# Documents Shell

该包提供独立文档页面 `DocumentsShell` 与 `createDocumentsApiClient`，由应用平台、
Locode Shell 和 Preview 的文档路由使用。文档树、内容展示、编辑与后台 REST 调用保留在此包。

唯一公开入口是 `@shenbi/editor-plugin-documents`。宿主通过 `DocumentsShellProps` 传入
应用信息、登录状态及后台适配器。本包不注册 IDE 导航、工作台视图或编辑器命令。

## 帮助文档与维护权限

文档使用 `HelpDocController` 的 `/pm/help` 接口保存；`parentDocId` 表示父文档，
`docOrder` 表示同级顺序。新建根文档或子文档时，后台返回包含 `docId` 的完整文档；
页面直接选择该文档并在右侧进入编辑状态，不按标题推断新建结果。

文档目录和正文允许查看。维护权限由所属应用的实际 `topUnit` 及
`/sys/auth/userPower/{topUnit}` 的 `userGroupRoles[分组ID].roleCode` 决定：租户的 `tenantOwner`、
`tenantAdmin`，或当前应用的 `manager`、`developer` 可以新建、重命名、编辑、移动和删除。
登录状态本身不会授予维护权限；权限加载失败时页面保持只读，显式 `editable={false}`
也会限制为只读。后台对每项修改再次鉴权，并检查父文档所属范围与层级。

API 只映射当前 `HelpDoc` 字段（`docId`、`docTitle`、`parentDocId`、`docOrder`、
`docFile`、`lastUpdateTime`），不保留旧导航或旧字段兼容。正文更新使用
`PUT /pm/help/content?docId=...`，JSON 请求体为 `{ "docFile": "正文" }`；空字符串
表示清空正文，空白、换行和引号保持原样。元数据修改不覆盖正文，正文修改不改目录层级。
保存时直接读取编辑器当前正文，避免输入回调延迟导致即时保存读到旧内容。
