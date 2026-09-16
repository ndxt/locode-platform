# M1/M2 收尾实施与验收记录

日期：2026-09-10。首轮基线：`feature/ontology` / `26113d150`；首轮结果已随提交 `1e65d51fd` 推送。第二轮业务映射与闭环结果见文末。

## 已实施

- 范围派生存储 ID、Service 应用权限、来源归属检查；影响分析限定本体及发布版本。
- canonical Draft 2020-12 Schema 作为 Java 校验源；非法结构提前返回，扩展字段按 Schema 限制。
- 同模块文档集合锁、分组修订查询、发布 JSON 版本一致性、索引与快照同事务；通用文档写入口增加身份和 baseVersion 检查。
- inferred 与错误诊断阻断发布；高风险动作禁止缺失/none 确认；同一待发布快照检测漂移；warning 复核绑定内容、分组修订、诊断和操作人。
- 上下文逐请求过滤角色、隐藏属性与关联引用；缓存容量 128、10 分钟过期；响应限制 32 KiB 并返回 truncated。
- 历史身份迁移工具支持 dry-run/apply/rollback，迁移账本 DDL 与事务分离，不自动启动迁移。

接口变化、兼容性限制及迁移步骤见 [接口与迁移说明](./ontology-closeout-api-and-migration.md)。

## 已执行验证

环境：Windows / JDK 17 / Maven 3.9.8。使用测试环境文档中的专用 MySQL 测试库；开发库仅 SELECT。凭据通过进程环境变量注入，不进入代码或报告。

| 验证 | 实际结果 | 本地证据 |
| --- | --- | --- |
| 原有目标测试基线 | 6 测试，0 失败/错误/跳过 | `.ontology-baseline.log` |
| 收尾目标回归 | 20 测试，0 失败/错误/跳过，BUILD SUCCESS | `.ontology-final.log`，2026-09-10 19:44:58 +08:00 |
| H2 + 真实 MySQL | 两个参数化用例均通过，包含在上述 20 项中 | `OntologyPersistenceIntegrationTest` |
| 开发库只读盘点 | 1 用例通过、未跳过，包含在上述 20 项中 | `OntologyPilotInventoryTest`；core/target/ontology-pilot-inventory.json |
| 新增通用文档保护及 Schema 回归 | 8 测试，0 失败/错误/跳过，7 项与上述重复 | `.ontology-document-regression.log`，19:49:31 +08:00 |
| 同应用真实发布来源适配 | 1 测试，0 失败/错误/跳过 | `.ontology-pilot-sources.log`，19:57:14 +08:00；core/target/ontology-pilot-sources.json |

累计验证 22 个不同目标用例。未执行全仓库测试、完整 HTTP/UI/MCP 联调。

目标回归命令（PowerShell 中 -D 参数整体加引号）：

```powershell
mvn -pl locode-platform-core -am test '-DskipTests=false' '-Dtest=Ontology*Test,SemanticGraphValidatorTest,CrossArtifactValidatorTest,DdeActionContractMapperTest' '-Dsurefire.failIfNoSpecifiedTests=false' -B
mvn -pl locode-platform-core -am test '-DskipTests=false' '-Dtest=OntologyDocumentWriteGuardTest,OntologyCloseoutTest,*Document*Test' '-Dsurefire.failIfNoSpecifiedTests=false' -B
```

真实数据库用例需提供 `ONTOLOGY_TEST_MYSQL_URL/USER/PASSWORD`；只读盘点需提供 `ONTOLOGY_PILOT_READONLY_URL/USER/PASSWORD`。未提供时对应用例跳过，不能据此声称 MySQL 或试点通过。

数据库测试创建随机 `ont_test_<随机值>_` 表，finally 清理自身表；执行真实 DAO/Manager 及事务，鉴权和来源适配器使用 mock。覆盖同修订并发保存仅一方成功、并发发布版本递增、分组修订、快照 JSON 状态/版本一致、写索引异常回滚、漂移 error 阻断、历史迁移/重复迁移/回滚。这不代表真实业务来源适配器闭环已经验证。

单元测试覆盖 Schema 正反例、同名 slug 范围隔离、未登录及越权调用、角色过滤及关联裁剪、缓存命中后重新授权、超长内容预算、inferred/高风险确认门禁、warning 确认失效和通用文档写入保护。

## 试点事实与剩余门禁

已有技术试点应用 `P5r46zx8`，模块 `P5r46zx8_7jFPWQVQThagZUqYdhB9Sg`。本轮读库确认模块存在，设计表 227、草稿对象 227、发布快照 2，模块 API 0、页面 0。工作流、权限配置、对象语义及质量抽样仍未验收；历史质量指标无可追溯基线，从后续业务试点起记录。

经用户授权进一步查询，应用级发现 242 个已发布正常且未删除 API、104 个已发布未删除页面、13 个有效发布流程。模块内 0 不代表应用没有来源：同应用跨模块引用符合当前契约，可沿用原技术试点。首次模块排行统计的内部文件模块 API=151，其余 API 归属其他模块或未匹配当前模块清单；应用总量不能当作试点绑定数量。

新增 `OntologyPilotSourceTest` 使用真实 DAO/绑定适配器验证以下元数据，未执行业务调用：

| 类别 | 工件 ID | 事实 |
| --- | --- | --- |
| 查询 API | 02c88339 | 行政审批登记查询，G |
| 写 API | 24712e48 | 节假日设定保存，P |
| 页面 | 01c06f7e | 行政审批事项查看 |
| 流程 | 001634 / v3 | 外资审批-确认书/证书编号，固定版本可用 |

不存在的 API/页面与无效固定流程版本均返回不可用。查询/写 API 尚不属于同一业务对象，按名称筛选审批类 P/U API 未找到结果，不能将这组技术来源样本视为业务闭环。需要继续梳理实际 API 契约与对象映射，并由业务角色确认语义后执行完整闭环。开发库未执行身份迁移、修改定义、新增发布或调用业务 API。

剩余事项：完整业务试点与 HTTP/MCP 联调；真实来源删除列/API、固定流程版本等负例的端到端证据；业务权限边界确认；迁移方案评审及业务数据备份后实施。模块锁牺牲同模块并行写吞吐，需要在正式负载下评估。

CL-01 已完成；CL-02～06 已实现并有针对性自动验证，待评审及上述业务场景补验；CL-07 部分完成；CL-08 技术文档已更新，业务签字待完成。可继续 M3 契约与适配开发，尚不宣布 M1/M2 全部验收或开放正式 Agent 联调；M5 execute 仍不开放。

## 第二轮：业务映射与定义服务闭环

承接用户要求，先提交并推送首轮代码文档（`1e65d51fd`），再只读核对开发库实际实现。业务模型、角色范围和可复查证据见 [行政审批业务确认单](./m0/approval-business-mapping.md)。

更正首轮筛选结论：审批保存 API `c318262e2fc1` 存在，TASK_TYPE 是 G，但实现写入 OPT_BASE_INFO/OPT_APPLY_INFO；不能以 P/U 筛选结果判断是否存在写 API。页面调用位于 DATA_STRUCTURE，登记页 d143277d 连接查询/保存/发起，办理页 a0b6fae9 连接审批任务提交，流程 001592/v2 的人工节点引用办理页。因此不再以无关的“节假日保存”作为写样本。

`OntologyBusinessPilotTest` 的 H2 和专用 MySQL 两个用例均通过：使用真实元数据脱敏快照，真实 DAO/Manager/所有校验器/漂移检测/上下文过滤/影响索引，跑通逆向候选、inferred 阻断、模拟复核、分组保存、warning 复核发布、授权上下文、API/列来源移除阻断及影响分析。两库版本均保持不可变且来源损坏不产生新发布。来源适配器读取模拟的冻结事实，身份/角色模拟；开发库真实来源另由只读验证复核。

本轮另修复旧格式 DDE 参数读取、工作流候选 ID/状态集合/起始节点和 Schema 生命周期字段缺失。测试不执行写 API 或推进流程，不是生产业务端到端验收；HTTP/MCP 真实会话、历史数据基数与缺项抽样、业务状态值、实际角色成员仍需对应环境联调。

第二轮集中回归：2026-09-10 20:44:32 +08:00，**26 测试，0 失败、0 错误、0 跳过，BUILD SUCCESS**；本地日志 `.ontology-business-final.log`。命令在首轮目标上加 `WorkflowOntologyBindingAdapterTest`，同时配置两类测试数据库环境变量；包含 H2/MySQL 业务闭环与原有并发、回滚、迁移回归。

最终针对性复核：20:45:50 +08:00，`OntologyPilotSourceTest,OntologyCloseoutTest` **8 测试全部通过、无跳过**（均为上述目标的重复验证），日志 `.ontology-business-live-source.log`。真实开发库确认保存 API 同时写两张目标表、登记页引用查询/保存/发起、办理页引用提交、001592/v2 节点引用办理页；未执行业务调用。`git diff --check` 通过。第二轮改动尚未提交。

业务确认尚待用户回复；冻结 fixture 的候选仍为 inferred，模拟复核不代替真实确认。

## 第三轮：本机启动与真实登录 HTTP 检查

按用户授权先在根目录执行 `mvn install -DskipTests`（安装父 POM、adaptor、core），再执行 `mvn -f locode-background-apis/pom.xml package -DskipTests`。主 POM 的 reactor 不包含 API 模块，不能用根目录 `-pl locode-background-apis` 代替上述步骤。两次构建均成功，最新 Spring Boot 服务于 2026-09-10 21:06:11 启动，端口 8080、context path `/apis`。

使用测试环境文档中的 `/sys/auth/testLogin` 和 codefan 登录，本次真实 HTTP 结果：

| 检查 | 结果 |
| --- | --- |
| 测试登录 | HTTP 200、code=0，取得真实 session |
| 无凭证读取本体草稿 | HTTP 401 |
| 携带会话读取试点草稿 | HTTP 200、code=0 |
| 读取草稿修订号 | HTTP 200、code=0，默认文档修订 2 |
| 校验现有 227 对象草稿 | HTTP 200、code=0，454 条 ONT-SEM-102/103 诊断（缺少引用、推断未确认） |
| 读取已有发布历史 | HTTP 200、code=0，版本 2 |

会话仅在检查进程内存中传递，报告不含密码或 token。检查只读工件与诊断，登录本身产生正常会话及审计记录；未调用审批写 API、未迁移或发布开发库本体。codefan 这一个账号的通过不代表投资业务员等全部角色矩阵已验收。

初次 MCP 握手前退出，原因为本地 workspace 缺少 `@shenbi/schema` 和 `@locode2/skills` 的 dist。已直接调用现有编译器及包构建脚本补齐，不修改包依赖或锁文件。HTTP 脱敏报告位于 `locode-platform-core/target/ontology-http-mcp-smoke.json`；其中初次 MCP 失败作为原始尝试保留，重试结果另存 `ontology-mcp-smoke.json`。

2026-09-10 21:14 复测通过：真实 codefan 会话作为 MCP `x-auth-token`，stdio SDK Client 完成 initialize/tools-list，列出 ontology_summary/full/neighborhood/validate/drift 五项工具；实际调用 `ontology_validate` 和 `ontology_summary` 均 `isError=false`。这验证了真实登录、stdio 协议和后端只读工具调用链；其余三项工具、非管理员角色、浏览器会话及实际业务执行不在本次通过结论内。后端保持运行，PID 23180（本次启动记录），地址 `http://localhost:8080/apis`，日志位于 API 模块 `target/ontology-runtime/`。

## 第四轮：454 条语义诊断分流与真实草稿修复（2026-09-10）

- 对此前的 454 条诊断逐项核对 code/path：227 条 `ONT-SEM-102`、227 条 `ONT-SEM-103`。为全部 227 对象生成[审阅清单](m0/ontology-diagnostic-review.md)和机器可读 JSON；67 个对象有 API 表引用线索。表名前缀分组和 SQL 文本线索仅用于安排审阅，不能据此批量确认或删除对象。
- 经已核验审批来源补齐三个 API 投影：查询 `02c88339` → `vOptApplyInfo`；保存 `c318262e2fc1` → `optBaseInfo`、`optApplyInfo`。通过真实登录 HTTP PUT、baseVersion=2 乐观锁保存到 revision 3；保留所有 227 对象、属性、来源确认状态和权限内容，没有调用发布或业务执行接口。
- 后端重启后读回与保存响应一致；真实 HTTP 全量复验得到 **451 warning，0 error**：102=224、103=227。前后差集恰为三个上述对象的 102，无新增诊断。未将任何 inferred 对象标为 verified。
- 新增可复用的 PowerShell 测试入口与 Node HTTP/MCP 冒烟入口，启动、停止、依赖构建、测试范围、VPN/Redis 排查已写入[测试环境信息](../../platform/Description/测试环境信息.md)。测试入口实跑 `OntologyPilotSourceTest,OntologyCloseoutTest`，8 tests / 0 failures / 0 errors / 0 skipped；不是新增 8 个用例，也不代替前轮全量测试。
- 环境过程：VPN 中断使 Redis 会话保存阻塞；恢复后观察到 MySQL 旧连接失效和查询延迟。确认保存成功后重启本次测试后端再做只读复验，没有重试写入。测试后端继续运行。
- 剩余 **451 条未关闭**：224 对象尚需核实动作/投影，全部 227 对象尚需业务确认。平台/流程表、视图与业务对象的范围裁剪，以及审批实体边界、关系基数和角色策略，均不能用技术来源核验代替业务方确认。M1/M2 的业务确认验收尚未完成。

最终复用脚本完整实跑通过：真实登录 HTTP 200/code=0、匿名访问 HTTP 401、草稿 revision=3、校验 451 条；MCP 初始化及工具列表成功，ontology_validate / ontology_summary 均 isError=false，脚本 passed=true、退出码 0。现有已发布版本仍为 2。
