# `@shenbi/editor-core`

`@shenbi/editor-core` 是编辑器域模型层。它负责编辑器状态、历史、命令总线、文件持久化和纯 schema patch 工具，不依赖 React 宿主。

`WorkspaceSyncPersistence.replaceCleanRemoteFileAtomic` 仅替换一个当前干净或尚未下载的文件基线。
IndexedDB 实现在同一事务内核对代数、完整旧状态、目标队列和冲突，更新正文、节点修订、同步状态、检索正文和 base。
提交前可同步执行宿主编辑状态守卫；新 localRevision 使旧读者的 CAS 失效。
调用方的独立关联数据库无法参加该事务时，可随基线记录修复标记，显式完成关联元数据后再清除。

原子保存以 VFS 返回的实际正文确认 session 基线；存储层归一化的内容同步回编辑器。
保存期间的同正文回显不产生新修改，真正的新输入仍保持 dirty。归一化回显不清除撤销历史，
不同正文的外部变化仍走原冲突检查。

`file:saved.contentAcknowledged: true` 标识本次成功保存的正文确认。表结构远端重载仅在 VFS 的文件及修订回执有效、原提交正文匹配 session 已保存基线时携带该标记，保留撤销历史和保存后的新编辑；普通外部变化不带该标记。

`RendererDocumentProvider.save()` 仅等待渲染器的保存前准备；`notifySaved(content)`
才确认实际持久化正文并通知 `onDidSave`。只有工作正文与保存正文相同时清除 dirty 镜像；
保存失败和保存期间的新编辑保持未保存。页面和移动页面的保存回执同样先同步实际正文，
再更新状态，避免旧 schema 回写 session。

工作区提交回执可以携带后台实际保存的表设计正文。`acknowledgeWorkspaceCommit` 在同一
IndexedDB 事务中记录真实基线和摘要，并且仅当原保存的本地修订仍为当前修订时更新正文、
节点及检索索引；较新的本地正文不被替换。迟到的旧远端修订不能回退正文或基线，已打开的
标签继续通过现有文件变更通知和未保存会话保护接纳内容，不强制覆盖编辑缓冲。

## 这个包负责什么

- `EditorState` / `EditorStateSnapshot`
- `History`
- `EventBus`
- `CommandManager`
- `createEditor(...)`
- `MemoryFileStorageAdapter`
- schema tree / patch 工具：
  - `buildEditorTree`
  - `getSchemaNodeByTreeId`
  - `getTreeIdBySchemaNodeId`
  - `patchSchemaNodeProps`
  - `patchSchemaNodeEvents`
  - `patchSchemaNodeStyle`
  - `patchSchemaNodeLogic`
  - `patchSchemaNodeColumns`

## 当前稳定命令 ID

以下内置命令已形成稳定基线：

- `schema.replace`
- `node.patchProps`
- `node.patchEvents`
- `node.patchStyle`
- `node.patchLogic`
- `node.patchColumns`
- `editor.undo`
- `editor.redo`
- `file.listSchemas`
- `file.openSchema`
- `file.saveSchema`
- `file.saveAs`

后续若新增命令，应做增量新增；不要轻易改命令 ID、参数结构或语义。

## 工作区正文检索

文件复制路径、AI 引用和对外文件清单使用项目相对路径，例如 `每日打卡/打卡录入.api.json`。
`toWorkspaceRelativePath` 只转换 VFS 路径的分隔符和根斜线，不删除任何实际目录名，
包括名为 `workspace` 的目录。VFS 节点内部路径及索引继续使用自身根路径合同。

`VirtualFileSystemAdapter.searchWorkspace` 搜索路径、文本或正则，IndexedDB VFS 维护正文索引；`fileIds` 限定可见文件，`workingContents` 是只读工作副本快照，自己的属性优先于持久化正文（包括空字符串），不会写回存储。`fileContentToSearchText` 统一字符串与格式化 JSON 的检索文本，`findWorkspaceTextMatches` 返回忽略大小写的字面关键词命中和包含匹配位置的短片段。正文命中提供从 1 开始的行/列和片段高亮偏移，结果提供实际检索文件数、尚不可用文件、分页游标与完整性状态。宿主负责取消过期查询和呈现不完整结果。

## 边界

这个包不负责：

- React 宿主 UI
- 插件生命周期
- `PluginContext`
- 快捷键、菜单、命令面板

这些都属于 `@shenbi/editor-ui` 或 `@shenbi/editor-plugin-api`。

## 变更规则

1. 如果某个能力可以不依赖 React 完成，优先放在这里。
2. 任何 schema patch 规则都优先在这里落纯函数，不要在 `apps/preview` 或 `editor-ui` 重复实现。
3. 内置命令参数变更必须同步检查：
   - `packages/editor-core/src/create-editor.ts`
   - `packages/editor-core/README.md`
   - `packages/editor-ui/README.md`
   - `packages/editor-plugins/files/README.md`

## 典型使用方式

- 宿主创建编辑器实例：`createEditor(...)`
- 宿主通过 `commands.execute(...)` 触发编辑操作
- 宿主通过 `state.getSnapshot()` 读取 schema / dirty / undo / redo 状态

## 参考

- 宿主层说明：[`packages/editor-ui/README.md`](../editor-ui/README.md)

## IndexedDB 缓存升级

`IndexedDBFileSystemAdapterOptions.syncDigestMigration` 允许宿主提供带版本的同步摘要转换函数。
转换只修改同步状态的两个摘要字段，通过游标每批最多处理 100 条；进度和数据在同一事务提交。
旧作用域缓存迁移同样分批复制并保存进度，不再同时加载所有文档。租户归属与目标缓存优先规则保持不变。

## 同步状态元数据

`isWorkspaceSyncedDocType` 统一同步正文、版本比较与可恢复新草稿的文件类型范围。`inspectSyncRecovery` / `inspectSyncRecoveries` 的 `localOnly` 只查看本地持久正文；检查返回的 `localContent`、`remoteContent`、`localContents` 是可复用的临时结果，不写入状态仓库。正文缺失与有效空字符串分开表示，执行恢复时仍需最终 CAS。

`WorkspaceFileSyncState.pendingChange` 区分目录变更（`metadata`）与正文草稿变更（`content`）。旧版待同步记录缺少该字段时按正文处理；排序或移动不能降级已有正文修改。IndexedDB 在同一事务读取、修改目录并为真正变化的节点增加 revision，重排兄弟节点只记录排序值实际变化的节点；目录后代路径随父目录更新，不产生正文修改。文件重命名与正文保存标记为 `content`，并保留已有冲突／恢复保护；确认同步只清理与回执 revision 一致的标记，不清除并发的新修改。

`putOutboxRecordIfCurrent` 将待发送任务与本地 revision 校验放入同一事务，拒绝过期或已被队列覆盖的版本，防止旧草稿晚于新草稿入队。未缓存正文可在纯目录变更期间按远端正文 revision 加载，加载只补齐正文缓存与基线，不清理待同步目录信息；正文编辑与冲突／恢复状态继续禁止远端覆盖。

自动替换已拒绝的同步草稿复用 `applyWorkspaceRecovery`，使用 `expectedFileStates` 和 `expectedConflicts` 在事务内复核完整同步基线/状态及冲突。恢复备份的 `reason: rejected-replaced` 保留被拒绝及被新版本覆盖的完整 Outbox 请求，当前本地正文不重写；任一检查或备份失败都保留原队列。

标签页保存会在支持版本读写的 VFS 上核对 `persistedContent` 与当前正文，再用同次读取的 `localRevision` 做原子 CAS。跨标签页更新不能仅凭最新远端版本覆盖陈旧会话；冲突保留未保存内容与历史，并发出 `file:externalConflict` 供宿主打开同步恢复。`tab.reloadFromVfs` 在异步读取前后复核会话身份与工作正文；调用方用 `expectedSessionContent` 保护重载和关闭操作，强制重载也不会覆盖等待期间新增的正文。修订计数变化、相同正文回显或 dirty 镜像变化不构成新编辑。渲染器在修改正文时须同步 `replaceDocument`，不能仅报告 dirty 而把新正文留在私有状态。

`WORKSPACE_SESSION_STALE` 的显示信息包含文件路径、会话基线冲突原因及比较/导出下一步，不再将所有冲突都归因于其他标签页。错误码、事件与保存保护不变；语言切换仅重新投影提示，不重放保存或修改工作副本。

IndexedDB v3 为 Outbox 和冲突提供不含正文的元数据镜像，以及按 ID 读取完整记录的可选能力。

`applyRemoteMetadataSnapshot({ recordConflicts: true })` 在应用目录的同一事务中记录文件冲突和本地/基线证据。冲突标识由双方文件身份、路径及文件版本组成，不能用整个工作区 revision；无关文件更新不会重复累计。`groupWorkspaceConflicts` 只合并展示，原记录继续供恢复事务备份和处理，摘要按涉及文件计数。提交回执仅清除与自身提交基线及返回版本完全匹配的观察记录。`readFileVersioned` 返回的节点身份、同步状态、远端版本和正文来自同一读取事务。
保存/删除在同一事务维护镜像；旧数据每批最多 100 条迁移，并与断点原子提交。
新增派生 store 追加到作用域迁移顺序末尾。数据库文件 `displayName` 与正文同事务更新，文件树无需读取设计正文。

`archiveEmptyMetadataAlias` 在同一 IndexedDB 事务中复核旧别名正文缺失、身份与版本一致、没有关联同步任务或其他冲突，再写入永久归档标记并保留 `recovery` 状态；不删除节点、正文或队列。
原始 `metadata-alias` 冲突继续作为旧客户端的写回拦截记录；新版适配器依据归档标记隐藏提示，若旧标签页随后写入本地内容或任务，仍需保留并重新提示。

## 局部 schema 修改与引用共享

`patchSchemaNodeProps/Children/Events/EventMeta/Style/Logic/Columns` 沿 `treeId` 复制变化路径；未修改子树保持引用，内容相同返回原 schema。路径覆盖 body、dialogs、children、slots、props 内嵌节点及 columns 的 render/editRender。调用方应将 schema 视为不可变数据，撤销快照可共享未变化分支。节点添加、删除和移动继续使用原有算法。

页面文件只要求正文可作为 JSON 对象承载；打开、替换、恢复和保存不再检查定义必填或节点结构，
这些问题由 schema `validateDocument` 统一报告。为支持实际组件选择，加载时仍为缺少 `id` 属性的
组件生成稳定 ID；已有的显式 ID 原样保留，包括重复值和空白值，不能自动修复或掩盖问题。

### 外部写入后的同步

`VirtualFileSystemAdapter.requestRemotePull(projectId, { fresh: true })` 用于已经成功的
后台提交。实现方应等待提交前在途拉取结束，再启动或加入之后发起的拉取；默认调用仍可
合并现有请求。返回时元数据应已写入本地 VFS，并通过 `subscribeWorkspace` 通知变更。
文件正文继续按需加载。调用方不能将仅刷新本地 `listTree` 视为远端同步完成。

`requestRemotePull(projectId, { fresh: true, fullSnapshot: true })` 明确要求完整目录快照，
用于补登记后修复旧缓存缺失；普通同步继续使用增量。完整快照也不能覆盖本地未保存内容、
待同步操作或冲突。

VFS 可选提供 `inspectRemoteFileRecovery` / `recoverRemoteFiles`，由后端适配器检查并补齐
后台对象的共享目录引用。`fs.recoverRemoteFiles` 接收预览修订、目标目录、对象身份与指纹、
幂等键；可选 `projectId` 用于拒绝切换工作区后的旧操作。命令不保存正文、不刷新发布状态、
不写离线同步队列，也不记录编辑撤销历史。远端完成但本地拉取失败通过结果中的 `refreshError`
单独表示，不能当作远端登记失败重新创建。

### 保存期间继续编辑

`tab.save` / `tab.saveFile` 写入开始时记录文档会话 revision。写入成功只确认该版本；
若期间又有修改，`acknowledgeSavedContent` 更新持久化基线并保留新的工作副本和 dirty。
保存已关闭或已切换的文件不会替换当前编辑器内容。批量领域操作可逐文件调用现有
`tab.saveFile`，无需激活对应标签页。

异步同步回执修正表设计来源快照时，同一确认事务在现有 metadata 中仅记录该文件当前一次
submitted → canonical 正文凭据。`readFileVersioned` 同时核对本地、远端修订和当前基线；
只有会话已保存基线与 submitted 正文完全匹配，才推进其持久化基线，保留 working、dirty 和历史。
通知刷新与后续保存都采用此凭据，避免自身确认被当作外部修改；后续本地保存、远端版本变化或
项目恢复使凭据失效，真正外部变化仍按原 CAS 冲突处理。

## 资源身份边界

`FSNodeMetadata.id` / `FSTreeNode.id` 是节点 ID，供树、路径、标签、会话和文件操作使用。
可选 `remoteId` 是后端工件 ID，供页面/API/流程读取、运行、发布使用；两者不要求相等。
`resolveFileIdentity(vfs, projectId, { kind: 'node' | 'resource' | 'legacy', id, docType?, requireRemote? })`
统一正反向解析，只读取元数据。在线适配器在缺映射时刷新一次，仍缺失则报错；纯本地
适配器通过 `capabilities.localRuntimeIdentity: true` 显式允许返回本地身份；未知适配器默认不允许。
`requireRemote: true` 即使在本地适配器上也必须有工件映射。`requireRuntimeFileId(identity)` 只接受解析器确认的 `runtimeId`；
仅纯本地适配器可以将节点身份设为运行目标。调用方不能自行用节点 ID 充当未知工件 ID。映射属于当前工作区，
不建立全局缓存，也不为解析加载文件正文。旧字符串字段使用 `legacy`，歧义和类型错误必须拒绝。
资源入口测试必须包含 `nodeId !== remoteId`，并覆盖同值兼容、跨工作区和迟到响应。

文件树的 `FSNodeMetadata.apiTaskType` / `FSTreeNode.apiTaskType` 保存接口触发类型（G/P/U/D/T/M/S）。IndexedDB 在写入、缓存和升级时从接口正文提取该字段；列表读取只取元数据，不扫描正文。远端工作区快照提供同名字段。

`tab.open` 先创建带 `loadState: loading` 的标签，再读取和校验正文；成功后创建文档会话并切换为 `ready`，失败保留 `error` 标签，重新执行同一命令可重试。可选 `fileName`、`filePath`、`docType` 使用现成目录元数据提前显示标签；`resolveFile` 可异步返回 `{ fileId, content? }`，用于资源绑定文件解析，不得自行激活标签。解析后的 `openedFromFileId` 仅记录来源树节点，保存仍使用实际文件 ID。关闭、替换和销毁会使旧请求失效，异步完成只更新仍存活的标签，不抢占当前选择。

宿主可通过 `CreateEditorOptions.beforeFileLoad` 在初始化新文档前让加载状态完成绘制。加载/失败标签没有可保存文档；`tab.save`、`tab.saveFile` 和 `tab.syncState` 会跳过它们。非历史异步命令不占用历史命令嵌套层级，后台读取期间的用户编辑仍记录撤销步骤。

### 原子草稿恢复

`reconcileRemoteCopies(projectId)` 在外部提交成功后、拉取目录前，以及手动同步前确认已经存在的相同副本。
必须按快照中的内容版本独立回读，比较完整正文及本地拥有的元数据；不同提交编码只能通过对应编码器证明一致，不能删去业务字段后声称相同。
历史目录 ID 只在父目录及所有子节点身份、正文均确认一致时归并。未保存/生成中的编辑、结果未知的请求、删除或发布任务，以及内容不同的文件继续保留。
确认是本地事务，不发出后台业务写入：先持久化原内容、基线及被替代的 outbox，再按目录结构、文件 revision、队列集合 CAS 更新同步基线和冲突。
`WorkspaceRecoveryTransaction.expectedNodes` 防止核验过程中新增或移动子节点；`acknowledgedBases` 保留已经确认的本地表示，避免后台默认值导致下一次比较出现假差异。

提交回执按文件版本清理同一节点、同一远端版本的 snapshot/changes 观察记录，不依赖冲突 ID 的编码或拉取时的工作区 revision。兼容旧的工作区版本 ID；路径冲突、真实写入冲突、携带正文的记录、其他版本和身份不在自动清理范围。迟到回执不得清理新基线上的观察证据；冲突记录与元数据索引在确认事务内一并处理。

VFS 可选提供 `inspectSyncRecovery`、`recoverWorkspace`、`resolveFileConflict`、`listSyncRecoveryBackups`、`restoreSyncRecoveryBackup`、`retryWorkspaceSync`。`WorkspaceSyncSummary.blocked` 描述初始化、权限、业务校验、冲突或未完成事务的具体阻塞，包含实际文件 ID；本地保存不等于后台确认。

`WorkspaceSyncRecoveryPreview.localVersion/remoteVersion` 分别给出正文可用性、可核实的更新时间、UTF-8 展示/下载序列化字节数和不可用原因；未知值不填，空字符串的大小为 0。React 版本以 owner 与全部模块组成的包为单位，本地更新时间取包中最新持久化时间；有未保存编辑时由宿主明确显示时间未知。`restore.allowed` 仅在全部关联远端节点和正文可读取时成立；`deletion.allowed` 单独核验完整目录中的节点及同资源别名均不存在。网络或单件正文不可用仍保留可读本地预览；底层存储错误保留原原因，不伪装为正文缺失。

`recoverWorkspace` 接受 `WorkspaceRebuildOptions`，明确选择 `source: local | remote`。在原子备份全部旧目录、正文、基线、状态、原 Outbox/冲突及独立 working 版本后重建已核验远端目录；代数、原目录/状态/正文和队列 CAS、会话检查及备份失败均使事务回滚。`local` 仅复制所选可用正文，使用全新节点和无旧远端身份的独立草稿，React owner/sidecar 整包写入，派生目录和模块沿用无独立同步状态的缓存合同；冷启动后仅 owner 创建新代数的整包同步任务，原请求不重放。`remote` 直接采用当前远端元数据。旧编辑器继续冻结，两种选择成功后都冷重载。普通恢复按钮受门禁时仍可显式选择该兜底路径；无法核验远端目录时保留本地查看与下载，不自动补代数。

整工作区恢复以完整 `expectedFileStates`（包括记录数量和 localRevision）核对同步状态，不再重复核对逐文件 revision。Outbox 和冲突各与对应 expected 集合核对一次，备份证据直接取同一事务读取的原始记录，不依赖调用方重复提供的备份副本；普通单文件恢复仍保留逐文件 revision 校验。

`WorkspaceSyncDetails.fileIssues` 补充没有 outbox 或冲突记录的异常文件状态，提供文件 ID、原因、本地正文可用性和远端身份信息；`WorkspaceSyncSummary.recoveryRequired` 统计这些待恢复文件。统计以持久同步状态为准，不能只看任务数量，DraftLink 也不能覆盖已确认的 clean 状态。读取摘要不加载远端正文或自动恢复。显式重试和发布前 flush 会核对遗漏任务，只为身份及原基线明确的本地版本通过 CAS 补入队列；已有请求的 ID 和载荷保持不变。还有任务、冲突、待恢复文件或初始化阻塞时，flush 抛出带 `summary` 的 `WORKSPACE_SYNC_INCOMPLETE`，不得报告全部同步完成。

`WorkspaceRecoveryTransaction` 将节点、正文、搜索缓存、同步状态、远端基线、被替代 outbox、已处理冲突及恢复副本纳入同一 IndexedDB 事务。事务检查本地 revision 和原任务集合，并在写入前调用宿主 `beforeApply` 复核未保存会话；任一检查或备份写入失败就回滚。备份按原 workspace 缓存作用域隔离，采用远端也不得跳过正常后台下载的 clean/metadata-only 写保护。独立 DraftLink 仅作可重建镜像。

所有本地恢复备份每个 workspace 仅保留按 `createdAt` 倒序最近 3 份，同时间按 ID 升序稳定排序；写入新备份与淘汰旧备份同事务完成，`listSyncRecoveryBackups` 同样收敛已有超额记录。不增加网络读取或定时任务，不清理文件树中的独立恢复副本。整工作区重建同时清除旧代数的来源修正证明，原证明随备份归档。

远端正文缓存和恢复事务同时核对持久化项目代数；旧编辑器或迟到网络回调不能向已重建缓存写入旧正文。React 的 owner/模块正文、基线和同步保护必须同事务应用，不能先确认 owner 后通过普通本地写入覆盖受保护模块。仅剩干净、无正文且无任务/冲突的元数据记录是可替换缓存，不应制造 `recoveryRequired`；真实本地工作继续保留。读取或恢复的局部失败分别报告，不将可读另一版本隐藏或把部分批次成功说成全部成功。

结果未知的已发送请求不能换 ID 或丢弃载荷；先查询正向回执或重放完全相同的请求，`unknown` 不是“从未提交”。已拒绝的真实版本冲突由用户选择，并保留两版副本；恢复不会自动发布。`WORKSPACE_RECOVERY_PENDING` 带 `applied: true` 表示恢复事务已提交但新草稿尚未获后台确认，宿主须先刷新对应标签再显示阻塞原因，不能显示已同步。

`resolveFileConflict(..., 'accept-deletion')` 是用户明确选择的本地残留清理，与接受远端正文分开。适配器使用完整远端目录核对节点及业务身份均不再登记，并在提交前复核；身份不明、仍有有效目录或请求结果未知时拒绝。备份、节点/正文/基线/同步状态/已确认任务与冲突清理，以及旧标识写入防护在同一事务完成。清理不发送删除或发布请求；无本地正文时只备份真实存在的元数据和基线。`WorkspaceSyncRecoveryPreview.fileNames` 和 `WorkspaceSyncFileIssue.fileName` 供恢复区隐藏节点显示名称。

### 目录一致性维护

`RemoteFileRecoveryRequest.scope = 'consistency'` 增量启用双向目录核对；省略 scope 维持旧补登记语义。候选及结果包含 `action`（register/remove-stale/recycle/activate/none）、原因码和回收状态。`registerReconciliationProtection` 是 VFS 专用能力，宿主提供全部标签、生成任务、保存中任务和脏 DocumentSession 的元数据集合，不增加 PluginContext 服务。

`workspace-maintenance` 用同源 Web Locks 与 localStorage 中的 ID/原因协调编辑和维护，不存正文。维护等待 VFS 写事务，并在发送前等待各工作区标签确认保护集合；无法确认则跳过。DocumentSession、TabManager 的 mutation guard 拦截维护对象的新编辑或生成；退出工作区注销保护源，已崩溃标签通过锁状态识别。普通编辑不依赖 localStorage 可用，存储或 Web Locks 不可用时拒绝自动修复。

页面若在保护源注册完成前重载，可能留下 `ready=false` 的残留。读取保护集合时仅在能取得该源的确切生命周期锁、存储记录仍原样且本地无活跃源时清理；活跃、冻结、排队中的源继续受保护，不能仅凭一次锁快照或超时猜测标签已消失。

`WorkspaceSyncDetails.copyConfirmation` 保存最近一次等价副本核验的路径、结论及采样时间，恢复面板可查看被保护、正文不同或关联目录未匹配的原因。它是同步核验证据，不是业务验收。API 比较采用完整文档或实际编码器；兼容旧解码器重复生成且与规范字段完全相同的名称、类型和事务策略，不忽略其他字段。未指定的本地排序不代表重排意图，显式排序差异仍阻止自动确认。

远端移除后的干净标签保留会话和历史，标记为不可用；VFS 持久化保存阻断标记，防止迟到回调重建资源。后续服务器目录版本确认显式恢复后解除标记。未保存标签继续沿用现有远端刷新保护。

## 项目代数与冷启动缓存

文件元数据的 `remoteModuleId` 保留后端原生文档模块归属，完整清单、增量变更与已确认写入回执
沿同一 IndexedDB 元数据通道更新；树投影不将它写进业务正文。空字符串是已确认的应用级归属，
缺失代表未知。它用于清单展示和按模块读取本体分组，不作为权限证明，不从目录或 JSON scope 推断。

远端目录检查可提供项目 `generation/projectRevision`；`fs.recoverRemoteFiles` 原样转发检查时冻结的 `expectedGeneration`，不推测服务器当前值。Outbox 元数据保留请求创建时的代数；没有证据的持久队列由宿主阻断，核心不会迁移填值。

`captureReadyProjectGeneration` 等待当前编辑实例首次工作区同步初始化，再通过同步的 `captureProjectGeneration` 捕获已建立的原代数。资源首次读取使用异步入口，避免本地缓存文件先打开、远端代数尚未建立的启动竞争；写入仍使用同步入口，不在发送时刷新或升级代数。等待期间切换项目会使旧适配器的捕获失效。

`applyRemoteMetadataSnapshot` 的 `projectVersion` 与目录 revision 同事务保存。显式 `replaceGeneration` 仅用于没有待同步/队列/冲突内容的冷启动完整快照；事务核对原代数并清除所有正文缓存，允许新代数下目录 revision 降低。普通快照继续保护本地工作并遵守目录 revision 单调规则。

## 本地错误的双语显示

文件保存、VFS 操作、资源身份及维护限制的本地错误使用 `editorCore` 命名空间的
`zh-CN` / `en-US` 资源。`Error.message` 保持原始 canonical 文本，继续供错误识别、
日志、Outbox 的 `lastError` 和恢复证据使用；语言切换不改写这些记录。

`createEditorCoreDisplayError` 为错误附加非枚举的 `displayMessage` getter 和私有标记，
界面通过 `getEditorCoreDisplayMessage(error)` 读取当前语言投影。getter 不进入
`JSON.stringify`、对象展开或 `Object.assign`；`name`、`cause`、`code` 与会话/事务状态保持原值。
外部修改事件和批量删除失败同样保留原始 `message`，仅在界面格式化时读取显示投影。
未知外部错误、服务端消息、业务文档名称/正文、命令参数断言及开发诊断不按原文全局匹配翻译。

保存冲突和目录移动/复制的测试使用同一个错误对象与 VFS，验证切换语言更新显示，
不会重放操作或改变会话、历史、目录树及序列化恢复内容。

## 唯一文档类型

VFS 节点、文档会话、同步状态和命令只使用 `docType`。`DocType`、`DOC_TYPE_DEFINITIONS` 与 `DOC_TYPE_EXTENSIONS` 来自 schema，并从 editor-core 重导出。`requirement` 和 `plan` 为 Markdown，`tableDesign` 等设计工件为 JSON，React 源码为 TSX。新建接口只传一次类型：`createFile(projectId, parentId, name, docType, content, { id?, expectedPathAbsent? })`。

不提供旧类型字段的升级或兼容分支。本地类型元数据损坏时，使用现有远端目录同步或本地/远端恢复入口处理；保留本地正文与未同步队列，由开发人员决定采用哪份内容。
