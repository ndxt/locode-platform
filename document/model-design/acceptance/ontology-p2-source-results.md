# P2 来源修复与启动检查

日期：2026-09-13。当前进度只维护在 [开发计划第 4 节](../ontology-development-plan.md#milestone-progress)。

## P1 退出检查

核对实际插件入口、开发计划、[P1 验收记录](./ontology-p1-results.md)及 [P1 后精简回归](../ontology-p1-simplification-review.md)：P1 的文件维护、对象关系逻辑视图、动作/权限投影、宿主历史、诊断和评审交互已完成，可以开始 P2。复杂规则仍按既定范围通过 JSON 维护。真实业务签认和收益对照不据此宣布完成；两项 DDE 并发门禁失败继续留在平台性能验收待办。

## 真实来源修复

使用 UserD 登录读取 TestOnt01；codefan 只读核对已授权开发资源的元数据，UserD 经 workspace 提交现有表设计。没有新建物理表、改变资源权限或写入另一应用。

| 项目 | 本次事实 |
| --- | --- |
| 应用 / 模块 | `TestOnt01 / TestOnt01_common` |
| 本体文档 | `41101b49a3774cfaf6ee57975b2d683c`，`oilOutboundReview` 修订 4 |
| ER 文档 / 节点 | `6648e5a07c73329b9b9c90f2ea1f57d7` / `ed252ad946745144a0c06b604c973155` |
| 资源 | `Pczof9e0:H2`，已绑定的油料演示资源 |
| 主表 | `jtZcFDT1SZuZgXm5IBgb0Q`，`ont_test_outbound_request`，7 列 |
| 明细表 | `72JtPaD5Tj6aTTG7kKdTFw`，`ont_test_outbound_line`，6 列 |
| 关系 | `5656aMe_Qzu_PBIxOEXJcA`，`requestLines`；主表 `request_id` → 明细 `request_id` |
| 文件提交 | 原文档为空表清单；恢复 unified 元数据快照和 ER 关系，经 workspace `upsert`，携带 workspace/node/content 修订。提交后 workspace 修订为 `9` |
| 读取复核 | 重读正文与提交内容相同；文档及节点 ID 不变，原根目录位置不变；模型正文与修订不变 |
| 校验 | 修改前 16 条 `ONT-SEC-502` error；修改后 0 error、18 warning |

恢复前确认全部模型字段均存在于对应表元数据，数量列精度为 2，主键及关系字段来自实际元数据。只恢复引用和快照，不凭空推断字段或修改本体来源。遵循平台 workspace、文件与权限组织契约；这两处平台重构规范没有修改。

模型正文 SHA-256（本次读取 JSON 序列化）：`ec78f3f9a3f73bd28fedd805e7e097ebe33b61a5c75f2b3be02706b9bab982bd`。恢复后的 ER 正文 SHA-256：`2268a78f9cae39cb46715152c139dd16495e68cb0e793e6b8f861f41db89ed58`。本机修复前后正文、提交回执及诊断保存在 `locode-platform-core/target/ontology-p2-source-repair.json`；无密码或 token。不盲目重放原提交：复验读取当前 workspace/文档并重新校验，防止覆盖后续编辑。

## 生成前的来源保护

发现：设计批准只绑定模型正文与修订；外部表设计、API 等变化不会必然修改模型本身。原生成上下文未重新校验这些来源，可能把失效引用交给 Agent。

修复：`OntologyManagerImpl.getGenerationContext` 在核对当前批准后调用已有完整校验，有 error 则通过现有异常通道返回诊断；保留后续修订重读检查。没有新增缓存、索引或独立运行时。此检查不承诺外部工件跨请求原子快照，也不替代提交/发布时的验证。

定向测试 **8 项通过、无跳过**：`OntologyDesignReviewTest`、`OntologySourceScopeTest`、`OntologyWorkspaceIntegrationTest`。新增场景证明模型正文和批准未变、来源失效时仍拒绝上下文；恢复有效来源后可读取，不伪造新的业务批准。

复验命令（Java 17，仓库根目录）：

```powershell
mvn -pl locode-platform-core -am test '-Dtest=OntologyDesignReviewTest,OntologySourceScopeTest,OntologyWorkspaceIntegrationTest' '-Dsurefire.failIfNoSpecifiedTests=false' '-DskipTests=false'
node document/model-design/scripts/ontology-file-http-preflight.mjs
```

第二条仅复验登录、文件权限和模型诊断，不重复写入本次修复。

部署已完成：先安装 core，停止本助手启动的后台，再使用 `mvn -f locode-background-apis/pom.xml package '-DskipTests' '-Dmaven.jar.forceCreation=true'` 强制生成新包。运行中的 Spring Boot 后台占用的是外层 background-apis JAR；不能在该进程仍运行时覆盖/重命名此包。本次初次普通增量打包虽然成功，但内嵌 core 仍旧，随后带运行进程的强制打包失败；纠正顺序后成功。最终内嵌 core 与本地 core 的 SHA-256 均为 `0EAFE9D78793FA3B184BA64855C687D0CB79CE451A882D63EEB39D84AB3761B1`，后台重新启动；运行 PID 以专用环境中记录的 pid 文件为准。

## 尚未完成

真实 stdio MCP 输入复验：UserD 通过 `mcp__locode_file__read` 读取模型与恢复后的 ER 文档成功。MCP `fileId` 使用文档 `remoteId`，模型以普通 `document` 类型读取、ER 以 `db` 类型读取；不能把 workspace 节点 ID 当作远端文档 ID。初次误用节点 ID 被拒绝，修正参数后通过。运行记录分别在 `target/ontology-p2-mcp-file-input.json`（模型成功、重启打断 ER 读取的历史尝试）与 `target/ontology-p2-mcp-er-input.json`（ER 重试成功）。UserD 直接调用租户数据库上下文被拒绝，未扩大其权限；codefan 是用户明确确认的 `Toftxj8v` 租户管理员。

使用现有 `parseLocodeDatabaseModuleTableDesignContent` 对实际保存内容执行临时解析验收，1 项通过：保留两表、13 列、一条关系与数量 scale=2。验收后删除临时测试文件；这不是浏览器整页验收，也不是新增一套 ER 转换实现。

codefan 管理员独立会话通过真实 `mcp__locode_db__read_context` 读取 `Pczof9e0:H2` 的申请表上下文成功，返回包含目标表与 `requestLines` 关系。记录在 `locode-platform-core/target/ontology-p2-mcp-admin-context.json`。管理员数据库发现与 UserD 项目文档读取分别验证，不共享 token，不将管理员成功当作 UserD 已获租户数据库权限。

18 条 warning 中，16 条是两个对象、13 个属性及关系仍为 inferred；另两条是对象缺少正式动作/投影引用。保持事实记录，不自动标记 reviewed。后续结合已确认的最小业务约定补齐正式语义、完成真实页面评审，再进行实际 Agent 四类工件生成、人工修改保留与再生成；本次来源修复不能当作该闭环已完成。
