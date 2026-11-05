# Locode MCP 项目 Git 与版本入口分析

所属领域：mcp。状态：方案已采纳并授权实施。原分析与代码核验日期：2026-11-05。

后续决定：采用项目查询、Git 保存、应用版本发布，并补充单文件历史/创建版本及所选版本暂存恢复；文件恢复只生成 artifact stage，再由 artifact_commit 保存。下文保留原候选分析的时间语境，现行工具、范围和执行规则以[当前合同](../Description/contracts.md#项目-git-与单文件版本)为准；本文不证明实现、部署或测试已通过。

范围：判断是否为外部开发 MCP 增加项目 Git 配置查询、草稿保存和应用版本发布入口。本文只记录候选建议，不修改当前工具合同、代码或 backlog。现行依据为 [MCP 架构](../Description/architecture.md)、[工具与提交合同](../Description/contracts.md)、[项目版本操作合同](../../application/Description/operation-contract.md)。

## 结论

有必要补充项目 Git 保存和应用版本发布能力，尤其是让外部开发 Agent 在完成草稿开发后直接生成可核对的项目版本。最小实现应是现有 Java 版本服务的 MCP 适配，不再实现 Git 引擎、归档格式、分支同步算法或第二套服务端操作账本。

优先提供不含凭据的配置/历史/原操作查询与 Git 保存；应用版本发布紧随其后。配置修改的价值低于保存和发布，首轮继续使用现有配置页面。Git Token 的替换或清除不应为了工具完整性一并开放给模型输入。

## 当前能力与缺口

本轮核对 shared MCP 注册表、公开包入口、Java 控制器和本会话可发现的 Locode 工具元数据；没有执行现场工具写入。

| 已有能力 | 当前边界 |
| --- | --- |
| `artifact_stage` / `artifact_commit` | 暂存并保存平台原生草稿和文档。这里的 commit 是工作区提交，不是生成项目 Git commit |
| `artifact_publish` | 按原生身份预览/发布单个 API、PageSchema、mobile 或 flow；不创建应用版本记录，也不替代项目 Git release/tag |
| `application_list` / `context_get` / 文件工具 | 发现应用、模块与工件，读取和维护开发内容；没有项目 Git 配置、版本操作回执或分支历史入口 |
| 公开 `@locode2/mcp` | CLI 直接引入 shared server，公开包不是另一套业务实现；不能只在公开包包装层或 dist 增加独立 Git 功能 |
| Java `/dde/meta/mcp-tools*` | 将用户可访问的业务 API 投影为 MCP 描述；不是平台 Git/版本控制器的通用代理 |
| Java `/app/git/{applicationId}` 和 `/app/version/{applicationId}` | 已有配置、读取连接检查、历史、快照计划/执行、发布计划/执行、持久操作查询与续办能力，可复用 |

本会话已发现的 Locode 工具同样没有项目 Git/版本入口。这只能证明当前发现结果和所核代码，不推断所有外部安装版本的工具集合。工具名和字段以 [toolDefinitions.ts](../../../locode-www/vendor/claude-lib/packages/locode-mcp/src/toolDefinitions.ts) 为准。

通用 Git/GitLab 工具只能操作仓库已有文件，无法代替平台从数据库采集草稿或正式定义。让 Agent 直接访问服务器裸仓库、手工拼 `.locode` 或从数据库导出，也会绕过现有身份、归档、修订和回执合同。专用入口的价值是调用这些现有平台能力，而不是提供任意 Git 命令。

## 建议优先级与最小范围

以下为能力分组，不是已经注册的工具名称，也不提前固定新的 Schema 数量。

| 顺序 | 候选入口 | 最小范围与原因 |
| --- | --- | --- |
| 1 | 查询配置状态、历史和原回执 | 返回仓库地址、远程开关、作者、`hasCredential`、配置修订；读取开发提交/应用发布记录；按 `operationId` 或原幂等键读取原操作。写入口上线前必须具备回执查询，便于区分未完成与失败、解释本地或远程结果 |
| 1 | Git 保存 | 复用全项目 `snapshot-plans` → `snapshots`。先返回范围、数量、摘要和是否自动推送，再执行同一冻结计划。保存范围是后台已保存的当前项目草稿，不包含尚未提交到后台的本地编辑缓冲，也不随当前模块选择偷偷变成模块保存 |
| 2 | 应用版本发布 | 复用 `release-plans` → `releases`，让版本号和说明与预览同时绑定。它将平台现有已发布内容归档到 release/tag，不先调用各领域发布；满足明确的版本发布授权时可执行，无须重复取得已有授权 |
| 后续按实际需求 | 不涉及凭据的配置修改 | 若确有无界面自动化需求，可先评估在用户明确选定应用/仓库的范围内修改远程开关或作者，并复用 `expectedConfigRevision` 和 `credentialAction: KEEP`。不因保存失败自动换仓库、停用远程或改配置以获得“成功” |
| 首轮不提供 | Token 替换/清除及任意 Git 操作 | Token 由用户在现有配置页管理。若未来必须自动配置凭据，先确定不经过模型文本/工具日志的秘密输入通道；不把 Token 参数塞进通用模型工具，也不增加 force/reset/delete/任意 refspec |

查询可按现有资源组织成少量明确的入口，保存和发布各保持原生“计划—执行”两阶段。没有必要为每个内部 phase 暴露一个工具，也不需要新增统一 Git 工作流框架。第一轮不顺带扩展导入、恢复或手工同步；这些能力有各自独立的作用范围和事务合同。

配置读取应使用 `GitConfigView`：只返回 `hasCredential`，不返回 Token、密文或加密元数据。连接检查只证明远端可读，不能宣称拥有推送权限。状态/历史读取可能沿原生实现初始化本地裸仓库或缓存远端对象；它不写平台内容或远端 refs，但不能笼统承诺服务器文件系统零写入，更不能把手工同步作为一次普通查询偷偷执行。

## 复用边界

### 复用现有调用链

在 shared MCP 中增加输入定义、handler 和一个窄的项目版本 HTTP 服务，沿已有 `LocodeBackendClient` 使用 Locode session/PAT 认证。Git 远端凭据继续由服务器保存和使用；Locode PAT 与 Git Token 是不同用途，不能互相传递。

公开 CLI 继续消费 shared server；浏览器 RuntimeTool 沿同一工具定义、effects 和原生服务适配到现有许可/宿主机制。不要从 MCP 导入依赖浏览器 localStorage 的整个工作台绑定文件，也不要在两个传输中各复制 Git 业务逻辑。

| 现有真源 | 可直接复用的部分 |
| --- | --- |
| [公开 CLI](../../../locode-www/packages/locode-mcp/src/cli.ts)、[shared server](../../../locode-www/vendor/claude-lib/packages/locode-mcp/src/server.ts) | 同一分发和工具注册链路 |
| [handlers](../../../locode-www/vendor/claude-lib/packages/locode-mcp/src/toolHandlers.ts)、[多应用 runtime](../../../locode-www/vendor/claude-lib/packages/locode-mcp/src/multiApplicationRuntime.ts)、[HTTP client](../../../locode-www/vendor/claude-lib/packages/locode-mcp/src/client.ts) | 参数校验、确定的应用作用域、认证与原生 HTTP/业务错误区分 |
| [effects](../../../locode-www/vendor/claude-lib/packages/locode-mcp/src/locodeCapabilityMetadata.ts)、[输出脱敏](../../../locode-www/vendor/claude-lib/packages/locode-mcp/src/outputSanitizer.ts) | 只读/外部写声明、传输输出保护；元数据不代替服务器授权 |
| [Git 控制器](../../../locode-platform-core/src/main/java/net/locode/platform/application/controller/GitVersionController.java)、[版本控制器](../../../locode-platform-core/src/main/java/net/locode/platform/application/controller/ApplicationVersionController.java) | 当前公开 HTTP 合同，无需新增平行后端入口 |
| [GitConfigManagerImpl](../../../locode-platform-core/src/main/java/net/locode/platform/application/service/impl/GitConfigManagerImpl.java) | 真实应用租户/开发权限、凭据状态、独立配置修订 CAS |
| [ProjectGitManagerImpl](../../../locode-platform-core/src/main/java/net/locode/platform/application/service/impl/ProjectGitManagerImpl.java)、[ProjectReleaseManagerImpl](../../../locode-platform-core/src/main/java/net/locode/platform/application/service/impl/ProjectReleaseManagerImpl.java) | 冻结采集、内容摘要、固定分支/tag、执行阶段与最终回执 |
| [ApplicationVersionOperationManagerImpl](../../../locode-platform-core/src/main/java/net/locode/platform/application/service/impl/ApplicationVersionOperationManagerImpl.java)、[GitRepoManagerImpl](../../../locode-platform-core/src/main/java/net/locode/platform/application/service/impl/GitRepoManagerImpl.java) | 幂等、原操作查询、普通推送及远端核对；无需另建操作表或 Git 执行器 |

### 身份、计划与幂等必须原样贯通

- 每次计划和执行绑定确定的 `applicationId`，使用服务器真实租户、项目身份和开发权限。不能把客户端填写的 topUnit、用户名或当前文件路径当成授权依据。
- 原样传递 `planId`、`fingerprint`、`expectedRevision`、`expectedGeneration`、`expectedHead`、`configRevision`；revision/generation 保持十进制字符串，不转 JavaScript Number。过期、内容变化、配置变化或分支变化时重新预览，不能自动刷新这些字段后执行旧意图。
- 发布计划已经冻结 `versionLabel` 和 `note`；执行不允许补改。当前 Git 快照预览不收说明，说明在 snapshot 执行命令中一并进入请求指纹和冻结输入，适配沿用这一区别，不擅改后端合同。
- 首次写请求之前保存原幂等键和最小执行引用，作用域至少区分环境、用户和项目。沿已有客户端持久化能力处理重启，不把 Git 操作伪装成 artifact stage，也不新建第二套服务端执行账本。
- 写入超时先按原幂等键/操作 ID 查询。未知结果不得新建计划、新键重放或自动重推；明确需要续办时调用已有原操作续办合同，而不是再次执行保存/发布。原回执不在当前会话内也应可查询。
- 发布计划是短期内存计划，当前有效期 30 分钟；服务重启或计划淘汰不意味着旧写入未执行。必须先区分“尚未派发的计划过期”和“已派发但结果未知”。

### 返回用户能判断的实际结果

返回原生 `operationId`、`state`、`phase`、`commitId`、`tagName`、`syncStatus` 和必要诊断；保留 `LOCAL_ONLY` 与 `REMOTE_VERIFIED` 的区别。`SUCCEEDED` 依据该次冻结的远程开关判定，不因为当前配置后来改变就改写历史结果。`noChange` 也可能完成远程推送或新 tag，不等于没有执行。

Git 保存只归档草稿；项目版本发布只归档现有正式内容。不得把“发布应用版本”扩成隐式发布本体、页面、API、流程或执行 DDL。不得把工具错误、HTTP 200、一次可读连接或用户所述的成功当成远端已核对。

正常推送继续保持固定 development/release 和大写 V tag 合同。不开放自动 force/reset，不自动合并分叉历史，不删除远端分支/tag。此次测试环境经用户单独批准的基线重置是一次运维准备，不应成为保存/发布工具的默认补救路径。

## 后续若批准实施，需证明什么

实现范围应同步 shared definition/handler/service、Runtime effects、公开包构建验证和相应文档/Skills 引用；不能只补一个工具说明。最低验证是：

1. 无凭据输出；不同应用、用户和项目身份不能串计划或回执。
2. 原计划/CAS/幂等透传准确，过期与修改拒绝；未知响应可按原键只读核对，不重复写入。
3. 关闭远程得到 LOCAL_ONLY，开启后只有真实推送核对完成才得到 REMOTE_VERIFIED；分叉、同名 tag 冲突和权限失败不被改写为成功。
4. 版本说明含多行时与冻结计划、版本记录、annotated tag 一致；不执行领域发布。
5. shared 与公开 stdio 的工具发现/执行合同一致，浏览器使用既有权限与项目操作跟踪，不另建状态体系。

以上是候选实现的验收依据，不是本轮已运行的测试。本轮只进行了文档、代码与可发现工具元数据的只读核对；未新增工具、未运行现场 Git 操作，也未修改 backlog。
