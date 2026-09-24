# Workspace 一致性检查验证记录（2026-09-24）

## 交付范围

第四个入口改为“检查目录与后台一致性”，先预览再选择修复；支持补登记、移除物理不存在的登记、软删除归入回收站、纠正错误回收状态。前三个入口增加说明和剩余队列提示。没有清空浏览器数据库，没有删除现有业务文件制造测试场景，也没有执行发布。

接口沿用 `/app/workspace/{applicationId}/reconciliation`，`scope=consistency` 是增量能力，旧请求保留补登记语义。后端只有目录元数据事务；扫描不 SELECT 全应用正文。前端检查/提交分别复核保护集合，确认中断或未知回执时保留原请求。回收后的迟到保存会被拒绝，后续显式恢复可以解除阻断。

## 自动化结果

| 范围                                                                                                   | 结果                                                                                       |
| ------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------ |
| 后端 WorkspaceReconciliationTest、WorkspaceReconciliationTransactionTest、WorkspaceSyncManagerImplTest | 56 项通过（显式 `-DskipTests=false`）                                                      |
| editor-core 全包                                                                                       | 287 项通过                                                                                 |
| shell 同步、VFS、恢复、顺序及一致性测试                                                                | 109 项通过；随后增加的“三个设计节点移除两项”集成用例通过（增量复验 45 项）                 |
| Files 文件树和一致性面板                                                                               | 77 项通过                                                                                  |
| useWorkspaceHost                                                                                       | 52 项通过                                                                                  |
| core、editor-ui、Files、shell 类型检查                                                                 | 通过                                                                                       |
| PluginContext 边界扫描及扫描器测试                                                                     | 通过，扫描器 1 项测试                                                                      |
| 定向 ESLint                                                                                            | 0 错误；Files 两个 TSX 被现有 ESLint 配置忽略，已用类型及组件测试验证，不能称为通过 ESLint |

后端额外覆盖：两项物理删除的数据库设计登记、软删未登记文件、错误回收状态、旧回收元数据补齐、仅发布版、跨类型身份冲突、nodeId 与 remoteId 不同、目录保留、逐条读取新页面子类型、查询拒绝、预览过期、精确幂等、真实 H2 SQL 和事务回滚。

前端额外覆盖：非活动生成标签、未绑定标签的脏会话、锁内等待保存、跨标签确认、冻结标签保护、已崩溃源、存储不可用、预览后变脏、未知结果先查回执且不重发受保护批次、每批 100 项、完整目录刷新、干净失效标签保留历史、手机/React/数据库设计回收恢复、不发送正文及不发布。

复验命令（前端测试从相应包目录执行）：

```bash
# 仓库根目录
mvn -pl locode-platform-core -am test -DskipTests=false -Dtest=WorkspaceReconciliationTest,WorkspaceReconciliationTransactionTest,WorkspaceSyncManagerImplTest -Dsurefire.failIfNoSpecifiedTests=false -B

# packages/editor-core
node node_modules/vitest/vitest.mjs run
# apps/locode-shell
node node_modules/vitest/vitest.mjs run src/locode/workspace-reconciliation.test.ts src/locode/workspace-sync-outbox.test.ts src/locode/synced-vfs.test.ts src/locode/synced-vfs-v2.test.ts src/locode/synced-vfs-ordering.test.ts src/locode/workspace-sync-recovery.test.ts
# packages/editor-plugins/files
node node_modules/vitest/vitest.mjs run src/WorkspaceReconciliationDialog.test.tsx src/FileExplorer.test.tsx
# packages/editor-ui
node node_modules/vitest/vitest.mjs run src/hooks/useWorkspaceHost.test.tsx
```

## TestOnt01 现场状态：未完成验收

打开 `http://localhost:5173/?id=TestOnt01` 时，当前会话显示“张凯”，页面报告该账号不是目标租户开发人员/管理员，且应用不属于当前选定租户。因此没有取得用户所说三个数据库设计文件的真实节点 ID、工件 ID 和数据库状态，也未执行现场修复。上述“三个登记中两项已删除”是隔离测试夹具，不能当作 TestOnt01 的现场证据。

已请求有权限的 UserD 登录。后续须先部署兼容后台，再更新前端；后台重启须按根 AGENTS.md 的 core install → backend package → pnpm install --frozen-lockfile 顺序执行。然后只读核对三个真实 ID、预览安全项并执行、再检查活动树和回收站无重复。不得把未通过权限检查当作“没有文件”，也不得通过清空本地缓存消除差异。本轮没有重启或部署运行中的后台。

同源跨标签使用自动化模拟验证，尚未在用户真实多标签会话完成端到端验收；其他机器内存中的未保存内容不在本地协调范围内。直接 SQL 不遵守 workspace 行锁，只能基于每批事务内重查的实际状态保证，不承诺感知事务之后的任意人工数据库变更。

## 同步管理及菜单选择追加回归

同步列表新增文件路径、搜索和类型筛选、每页 10 项、跨页全选、批量处理及逐项结果。批量复用恢复事务与备份；未保存、保存中、生成中及未勾选关联文件跳过；切换工作区停止后续提交。菜单修复稳定文件服务代理导致选项缓存为空的问题，重新打开选择器可选择最新页面，保存工件 ID。

追加测试：Files 三个组件测试文件 82 项通过；host 与 workspace-recovery 67 项通过；菜单两份测试 32 项通过（包含同一代理先空后加载、旧绑定重选、工件 ID 保存、读取失败重试）。类型检查覆盖 Files、editor-ui、shell、permission、app-settings。真实 TestOnt01 的后台一致性验收仍按前述权限限制记录，不将自动化夹具作为现场证据。
