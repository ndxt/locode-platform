# M1/M2 收尾实施与验收记录

日期：2026-09-10。基线：`feature/ontology` / `26113d150`，结果对应本轮未提交工作区。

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
