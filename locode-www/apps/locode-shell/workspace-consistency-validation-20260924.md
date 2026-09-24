# Workspace 一致性检查验证记录（2026-09-24）

## 交付范围

第四个入口改为“检查目录与后台一致性”，先预览再选择修复；支持补登记、移除物理不存在的登记、软删除归入回收站、纠正错误回收状态。前三个入口增加说明和剩余队列提示。没有清空浏览器数据库，没有删除现有业务文件制造测试场景，实现阶段未执行发布；后续 cloud 发布结果见文末。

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

已请求有权限的 UserD 登录。后续须先部署兼容后台，再更新前端；后台重启须按根 AGENTS.md 的 core install → backend package → pnpm install --frozen-lockfile 顺序执行。然后只读核对三个真实 ID、预览安全项并执行、再检查活动树和回收站无重复。不得把未通过权限检查当作“没有文件”，也不得通过清空本地缓存消除差异。实现阶段未重启或部署后台；后续后台镜像部署见文末。

同源跨标签使用自动化模拟验证，尚未在用户真实多标签会话完成端到端验收；其他机器内存中的未保存内容不在本地协调范围内。直接 SQL 不遵守 workspace 行锁，只能基于每批事务内重查的实际状态保证，不承诺感知事务之后的任意人工数据库变更。

## 同步管理及菜单选择追加回归

同步列表新增文件路径、搜索和类型筛选、每页 10 项、跨页全选、批量处理及逐项结果。批量复用恢复事务与备份；未保存、保存中、生成中及未勾选关联文件跳过；切换工作区停止后续提交。菜单修复稳定文件服务代理导致选项缓存为空的问题，重新打开选择器可选择最新页面，保存工件 ID。

追加测试：Files 三个组件测试文件 82 项通过；host 与 workspace-recovery 67 项通过；菜单两份测试 32 项通过（包含同一代理先空后加载、旧绑定重选、工件 ID 保存、读取失败重试）。类型检查覆盖 Files、editor-ui、shell、permission、app-settings。真实 TestOnt01 的后台一致性验收仍按前述权限限制记录，不将自动化夹具作为现场证据。

## Cloud 发布结果

2026-09-24 已完成中文规范提交、推送及 `publish:cloud`，版本 **cloud-v0.1.59**，发布提交 `71590cfe6`。实现提交为 `e00d144a8`（一致性检查与批量冲突管理）和 `dfd9e0546`（菜单页面选择），主分支同时合并了远端的嵌套 Model fetcher 修复。发布使用隔离 worktree；依赖按锁文件安装，运行端与 IDE 正式构建完成，上传和 Agent 重启成功。

线上验证：IDE 与运行端入口 HTTP 200，文件内容与本次构建完全一致。批量管理的 `GatewayEditor-BQ-oeV7d.js` 和菜单选择器所在的 `main-cWT0jrcv.js` 均 HTTP 200，SHA-256 与本地构建一致；Agent health 返回 `ok: true`。隔离 Chromium 使用 54 条模拟冲突验证完整路径、跨页全选（54/54）和 6 页分页，页面脚本错误为 0；没有借此处理真实冲突。

发布脚本额外测试 10/11 通过。既有 Linux symlink/junction 回滚测试预期自定义异常文案，但当前 Git 的 `check-ignore` 先拒绝了跨符号链接路径，造成文案断言失败；未改动该脚本或降低路径保护。

**本次 cloud 命令只发布前端和 Agent 服务，不发布 Java 后台。** 新的一致性检查需部署本次 Java 后台后使用；旧后台的响应缺少一致性能力标识时，前端明确提示先升级后台，不退回仅补登记并报告核对成功。TestOnt01 数据库现场验收仍未完成，不将静态资源一致或模拟界面验证等同于现场修复成功。


## 后台 Docker / Kube 发布结果

2026-09-24 按用户要求发布后台镜像 **`hub.centit.com/locode/locode-background-apis:48`**，构建提交 `a57873ac119dcaa3a2a24c146b3ccb06cf84f79a`。该提交与前端 `cloud-v0.1.59` 的差异仅为验证文档；本次前后端修复均已部署，不需要重新执行前端发布。

- Harbor digest：`sha256:643fd52010d556e21b7647a987b46885067f48188e1fa250da0a4f845c7dde9a`。
- Kube 目标：`platform-prev/locode-backgound-apis`，容器 `container-yw0bhe`，镜像从 `47` 更新为 `48`。
- Deployment generation / observedGeneration 均为 `78`；desired / updated / total / ready / available 均为 `1`。
- 新 Pod `locode-backgound-apis-574c57999f-nvlck` 运行镜像摘要与 Harbor 一致、重启次数 `0`；Service 就绪端点仅指向新 Pod。
- Java 17 构建前重新安装 core，后台内嵌 core 与刚构建 core 的 SHA-256 一致：`307428a84c4a1d6412b08493e4221b00bfc441a822bcdc068e6a4b75aa417595`。后台 JAR SHA-256：`5cb9088a958cd6f862b17b4245da0dbb3513239dad16b8b0daf6b81189c844b3`。
- 重新执行前述三组后台回归，**56 项通过**；隔离发布工作区 `pnpm install --frozen-lockfile --prefer-offline` 通过。

发布后分别检查内网 Service `/apis` 和云端代理 `https://cloud.centit.com/locode/v2/api`：`/sys/auth/heartbeat` 均返回 HTTP 200、`code: 0`；`/v3/api-docs` 均返回 HTTP 200，一致性 GET 描述包含 `scope=consistency`，POST 摘要为“修复选中的目录登记”。发布前同一位置为旧描述“只读比较当前应用草稿与共享目录”和“补回选中的后台文件”，已确认新接口版本生效。

启动日志确认应用约 55 秒完成启动，检查时无 ERROR 日志和启动失败。现有 Deployment 未设置 readiness/startup/liveness 探针，容器 Running 后、Java 初始化完成前入口曾短暂返回 502，随后内网及云端接口均恢复。此次仅更新镜像，未更改探针、数据库、ConfigMap 或执行数据修复；后续应单独补充就绪探针，避免滚动发布过早切流。回滚镜像保留为 `hub.centit.com/locode/locode-background-apis:47`。

KubeSphere 管理员登录仅用于后台部署，不能替代 Locode 应用权限会话。TestOnt01 真实文件预览和修复仍未在本次部署中执行，不将心跳、OpenAPI 与容器就绪视为真实业务数据验收。账号、密码与会话令牌未写入本记录或仓库。
