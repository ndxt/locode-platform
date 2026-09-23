# Locode 编辑器宿主

`src/locode/useLocodePreviewHost.tsx` 将后台同步 VFS 注入共享编辑器。`synced-vfs.ts` 负责本地缓存、远端正文基线与草稿同步；编辑器标签的未保存内容仍由 editor-core 文档会话管理。

## 草稿同步与恢复

- `client.ts` 分开记录 HTTP 状态和后台业务码。HTTP 200 的业务校验 611 属于可处理失败；网络中断、限流和临时服务异常才退避重试。冲突独立分类。
- `workspace-sync-outbox.ts` 串行发送原子任务，维护自身成功提交的因果基线。较新本地修改仍保留 pending；后继未发送写入才能衔接自己的成功版本，已发送且结果未知的载荷保持不变。
- 明确历史模块由后台优先使用现有合法归属，或仅对本应用 `_files` / `_flow` 修复到有效通用模块。跨应用及普通缺失模块仍拒绝，新流程须选模块。
- `resolveFileConflict` 在 editor-core IndexedDB 恢复事务内保存两版及可用基线，执行版本检查、替换任务和清理确认范围内的冲突。正常拉取不享有覆盖 pending/dirty 内容的特权。
- `flushPendingChanges` 在离线、暂停、初始化失败或队列阻塞时明确失败。发布中心使用真实阻塞文件和原因定位恢复入口；恢复之后仍须用户重试发布，期间的新编辑保持未保存状态。
- `preview/src/components/WorkspaceRecoveryPanel.tsx` 提供重试、版本比较、选择模块、重新登录、下载和恢复副本；各处入口共用 `editor-ui` 的恢复桥。备份存在浏览器的原用户/租户/应用作用域，升级不得清空 IndexedDB 或删除草稿。

## 升级顺序与验收

先部署兼容的后台 workspace contents/receipt/error 接口，再升级编辑器，最后发布 MCP 与 Skills 包。技能以仓库 `skills/` 为真源，用既有 bundle/installer 生成和安装，不编辑镜像文件。部署前核对 Cloud 实际构建、后台版本和历史模块，不直接重放开发库 SQL。

定向验证包括 locode-shell 的 client、outbox、synced-vfs、workspace reconciliation 与 resource-publication 测试；editor-core 的保存、IndexedDB、恢复事务测试；editor-ui 恢复桥及 preview 的恢复/发布 UI。线上已有队列通过新版恢复入口处理，绝不通过清空浏览器数据库消除错误。
