# `@shenbi/editor-plugin-files`

`@shenbi/editor-plugin-files` 负责文件工作流插件。当前主入口是 `createFilesPlugin(...)`，通过 sidebar tab 接入宿主。

## 这个包负责什么

- `createFilesPlugin(...)`
- `createFilesSidebarTab(...)`
- `useFileWorkspace(...)`
- `FilePanel`

## 当前稳定依赖契约

Files 插件不直接操作宿主私有状态，统一通过命令执行器工作。当前依赖的命令如下：

- `file.listSchemas`
- `file.openSchema`
- `file.saveSchema`
- `file.saveAs`
- `editor.undo`
- `editor.redo`

也就是说，Files 关心的是文件工作流，不关心宿主到底是 shell 模式还是 scenarios 模式。

## 变更规则

1. 新文件工作流优先复用现有命令 ID。
2. 若必须新增文件命令，先改 `editor-core` 的命令基线，再更新本 README。
3. 不要在插件内部直接依赖某个 app 的本地存储实现。

## 建议使用方式

- 宿主侧：
  - 用 `useFileWorkspace(...)` 做状态桥接
  - 把 `filesSidebarTabOptions` 传给 `createFilesPlugin(...)`
- 插件侧：
  - 通过 manifest 贡献 sidebar tab
  - 不自行拼装宿主协议

## 不负责什么

- 不负责 `PluginContext` 协议定义
- 不负责宿主命令注册表
- 不负责 AI / Setter 能力

## 参考

- 协议来源：[`packages/editor-plugins/api/README.md`](../api/README.md)
- 命令来源：[`packages/editor-core/README.md`](../../editor-core/README.md)

## 文件组织边界

文件树只展示 workspace 登记节点；创建文件时确定目录（应用根目录也是有效位置）。不创建固定未归类目录。回收站独立展示逻辑删除的文档、页面、接口和流程，保留恢复、彻底删除及清空操作。

云齿轮的“找回后台文件”打开独立检查面板，使用宿主显式传入的 `onInspectRemoteFiles` / `onRecoverRemoteFiles`，不访问后台私有 API。默认检查应用根目录，可选择已有目录重新生成名称预览；默认只选后台漏登记或本地缺失的安全项目，已登记项目不重复补登记、异常项目不可勾选。提交由宿主执行 `fs.recoverRemoteFiles`，批次、幂等和完整目录快照交给 VFS，不保存正文、不发布、不执行离线队列。

面板展示逐项结果和目录刷新错误；结果不确定时保留整个原请求及幂等 ID 重试。关闭不会取消已发请求或重新抢焦点，按工作区隔离迟到响应。`metadata-alias:` 有正文时，支持安全恢复的宿主通过 `onOpenSyncRecovery` 提供比较及归档入口；在核实唯一后台身份、保存两版副本并通过版本检查后才能采用或写入。身份不明时仍可只读查看及下载本地副本；未提供安全恢复能力的宿主保留只读行为，VFS 禁止旧身份直接写入或远端回退。

空旧副本显示含文件名的说明及“清理空副本提示”，复用冲突回调但不使用覆盖正文的确认文案。宿主重查冲突并禁止清理仍打开或存在未保存状态的旧标签，用户须自行先关闭；界面不能绕过 VFS 对正文、待同步操作、其他冲突和远端身份的核对。清理只归档并过滤空提示，保留原始节点和读写防护，不删除正文。旧标签迟到写入仍受 VFS 防护、不得发送远端，并重新显示需要处理的提示。

文件和目录通过右键菜单“重命名”或 F2 改名，双击不进入改名。打开行为仍由 `fileOpenTrigger` 控制；打开回调携带节点名称、路径和类型，供宿主先展示目标标签的加载状态。

模型类型 `ontology` 也使用文件创建命令，传递所选目录和初始作用域；目录不由模块推导。

在线创建模型时，宿主通过 primary panel 的 `SidebarTabRenderContext` 传入公共 `PluginBackendService`。Files 仅在打开模型创建框后读取当前应用的 `/app/module/list/{applicationId}`，按名称选择模块；存在 `applicationId_common` 时默认选中，没有通用模块时须明确选择。加载失败时阻止创建并提供重试，不降级为默认模块。应用切换会取消未完成的创建，已取消请求的响应不再使用。

顶部新建文件使用根目录，目录右键新建使用该目录；所选模块只进入初始正文 `scope.moduleId`。创建、保存、权限检查仍由 workspace 和现有后台负责。没有后台服务的离线宿主保留手填模块 ID，在线错误不会触发离线路径。

接口文件图标使用固定 32×18px 的组合图标：统一保留接口插头主图标，右下角显示 GET/POST/PUT/DEL 或 T/S/M 对应的时钟、积木、消息角标，悬停展示完整类型说明（DEL 对应 DELETE）。类型来自 `FSTreeNode.apiTaskType`；缺失或未知时显示普通接口图标，不推断为 GET。

## 引用查询

文件树对 page/mobile/api/flow 提供“引用来源”和“接口依赖”。宿主分别通过 `onLocateReferences` / `onLocateApiReferences` 注入扫描回调，沿用 VFS 读取和文件打开能力。“接口依赖”只查询所选文件直接调用的工作区接口，按目标接口分组展示调用位置，点击结果打开目标接口；不递归展开子页面、子流程或子 API 的调用。支持页面网关动作和可匹配接口路由的数据源/请求、API 子调用和作业提交、流程接口节点及逾期回调。动态、缺失和无法映射到工作区的引用单独提示。扫描基于 VFS 当前内容。

“页面依赖”和“流程依赖”分别由 `onLocatePageReferences` / `onLocateFlowReferences` 注入，和“接口依赖”一样支持 page/mobile/api/flow。页面依赖包含嵌套、跳转、子页面方法及流程办理/查看页面，流程依赖包含 API 流程引用及子流程；均仅展示直接依赖，页面分类包含移动页面。菜单将引用来源与三个依赖入口分组展示。

同步摘要中的 `blocked` 显示实际阻塞原因。`onOpenSyncRecovery(fileId?)` 是可选宿主回调，文件面板只负责导航；原子备份、完整事务范围、版本校验及标签更新由宿主/core/VFS 实现。不要在文件插件中只删除冲突记录来伪造同步成功。
