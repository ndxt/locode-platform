# P2 来源修复与启动检查

日期：2026-09-13。当前进度只维护在 [开发计划第 4 节](../process/ontology-development-plan.md#milestone-progress)。

## P1 退出检查

核对实际插件入口、开发计划、[P1 验收记录](./ontology-p1-results.md)及 [P1 后精简回归](../process/ontology-p1-simplification-review.md)：P1 的文件维护、对象关系逻辑视图、动作/权限投影、宿主历史、诊断和评审交互已完成，可以开始 P2。复杂规则仍按既定范围通过 JSON 维护。真实业务签认和收益对照不据此宣布完成；两项 DDE 并发门禁失败继续留在平台性能验收待办。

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

## 后续设计修正与待评审模型（2026-09-13）

动作定义不再要求先绑定实际 API：canonical Schema 允许缺省 `implementation`，校验给出待实现 warning，模型确认与快照发布可先于 API 开发；已填写的绑定仍须通过原真实性和契约检查。新增回归 2 项通过，覆盖未绑定动作的 Schema/发布检查、查询禁止写效果和错误绑定拒绝；相关 MCP 测试 33 项、技能测试 13 项通过。新后台已部署并保持运行。本次能力适用于任意业务模型，测试业务规则没有加入生产校验器。

TestOnt01 模型通过 workspace 保存为修订 **5**，保留两个对象、13 个属性、一条主从关系，新增六个正式动作以及状态/角色规则。动作全部未绑定 API；生成时再发现、复用或生成实现。修订 4 的来源修复证据仍为上节所述历史结果。

| 模型部分 | 待评审的业务语义 |
| --- | --- |
| 对象与关系 | 出库申请单、明细；明细关联所属申请单 |
| 查询 | 查询自己的申请及其明细；申请列表按申请时间筛选 |
| 保存 | 创建草稿及明细，不包含已存单据的修改能力 |
| 提交 | 申请人将自己的草稿转为待审核 |
| 审核 | 固定 UserB 办理，禁止申请人自审；待审核 → 通过或驳回，两者为终态 |
| 已确认边界 | 数量两位小数、单位升；规格、取货人及部门手填；通过不扣库存，无 FIFO、修改或作废 |
| 待验证内容 | 对象/属性/关系及新增动作仍保留 inferred；四个写动作未补充实现层幂等键。不能据此认定可执行业务或运行验收通过 |

真实完整校验：**0 error、39 warning、2 info**。warning 为 23 条推断元素、6 条对推断元素的引用、6 条待绑定实现、4 条未声明幂等键；info 为两个已约定终态无后继转换。诊断保存在本机 `locode-platform-core/target/ontology-p2-model-design-result.json`。

已暂存具体版本供设计评审，尚未批准：`reviewId=0068e4b9-0fa0-4052-af07-7d1da9877ad8`，`draftRevisions={"":5}`，内容哈希 `657bf926e2deaacc95ff1735ec053bf653afbfec89d6adedb6484c30756adcfb`。评审针对这份具体模型是否可作为隔离 Agent 生成的输入；不自动将 inferred 改成 verified，也不授予业务执行权限。模型变化后须重新核对评审版本。

后续确认：用户在本会话明确回复“认可，请继续后续的开发工作”。已于 2026-09-13 15:52 通过真实 approve 接口登记该 reviewId 和哈希，状态为 approved；推断及待实现标记保留。后续生成证据见 [P2 Agent 生成记录](./ontology-p2-agent-results.md)。

## 其余来源验证及遗留事项

真实 stdio MCP 输入复验：UserD 通过 `mcp__locode_file__read` 读取模型与恢复后的 ER 文档成功。MCP `fileId` 使用文档 `remoteId`，模型以普通 `document` 类型读取、ER 以 `db` 类型读取；不能把 workspace 节点 ID 当作远端文档 ID。初次误用节点 ID 被拒绝，修正参数后通过。运行记录分别在 `target/ontology-p2-mcp-file-input.json`（模型成功、重启打断 ER 读取的历史尝试）与 `target/ontology-p2-mcp-er-input.json`（ER 重试成功）。UserD 直接调用租户数据库上下文被拒绝，未扩大其权限；codefan 是用户明确确认的 `Toftxj8v` 租户管理员。

使用现有 `parseLocodeDatabaseModuleTableDesignContent` 对实际保存内容执行临时解析验收，1 项通过：保留两表、13 列、一条关系与数量 scale=2。验收后删除临时测试文件；这不是浏览器整页验收，也不是新增一套 ER 转换实现。

codefan 管理员独立会话通过真实 `mcp__locode_db__read_context` 读取 `Pczof9e0:H2` 的申请表上下文成功，返回包含目标表与 `requestLines` 关系。记录在 `locode-platform-core/target/ontology-p2-mcp-admin-context.json`。管理员数据库发现与 UserD 项目文档读取分别验证，不共享 token，不将管理员成功当作 UserD 已获租户数据库权限。

18 条 warning 中，16 条是两个对象、13 个属性及关系仍为 inferred；另两条是对象缺少正式动作/投影引用。保持事实记录，不自动标记 reviewed。后续结合已确认的最小业务约定补齐正式语义、完成真实页面评审，再进行实际 Agent 四类工件生成、人工修改保留与再生成；本次来源修复不能当作该闭环已完成。
