# dde 遗留工作

更新日期：2026-11-12。来源基线 b9177d40d。只表示列出的范围；已完成/退役/门禁未触发项不复活为开放任务。

各项保留原 Git 基线和记录位置供追溯。实际复验须使用条目所指的版本、环境与工件；遇到未知写入结果先回读原回执。

## DDE-01 · 生产JobRun部署

- 类型/状态：待验收。
- 目标/当前事实：代码与专库组合完成，生产DDL/API+agent部署证据未闭合。
- 下一步/代码入口：DBA确认p8迁移及部署单元；JobController/JobRunPoller。
- 验收标准：submit→消费→终态→下游、租户/dedupe/cancel/rerun/runId和100K索引全部有回执。
- 精确来源：基线 `b9177d40d` 的 `document/dde/process/DataMiddlePlatform/阶段2-验收报告.md`。

## DDE-02 · 真实渠道与第二项目

- 类型/状态：等待外部条件。
- 目标/当前事实：模拟/同库fixture不能替代ES/notice和独立业务项目。
- 下一步/代码入口：提供ES/真实通知/第二项目，按同版本跑治理模板。
- 验收标准：runId日志和notice失败契约独立验收；第二项目同类失败才触发新算子C2门禁。
- 精确来源：基线 `b9177d40d` 的 `document/dde/process/DataMiddlePlatform/阶段4后下一步行动计划.md`。

## DDE-03 · RETRY重启消费

- 类型/状态：待验收。
- 目标/当前事实：RETRY持久化和progress复制已有，重启到期消费E2E证据未闭合。
- 下一步/代码入口：扩展Stage2CrossProcessE2EIntegrationTest双执行器+专库模式。
- 验收标准：失败→RETRY PENDING→重建agent→到期RUNNING→终态，不重复活动且progress保留。
- 精确来源：基线 `b9177d40d` 的 `document/dde/process/DataMiddlePlatform/M0.8-M0.9-续作交接.md`。

## DDE-04 · PG/Oracle与API图读取

- 类型/状态：等待外部条件。
- 目标/当前事实：递归模板主要MySQL，API图安全读取需保护设计。
- 下一步/代码入口：可用方言专库/受保护API图方案后补环深度行数空起点。
- 验收标准：每方言独立证据，图权限/租户/节点上限均安全。
- 精确来源：基线 `b9177d40d` 的 `document/dde/process/DataMiddlePlatform/阶段3-4联合实施方案与计划.md`。

## DDE-05 · 字段权限与TOCTOU

- 类型/状态：暂缓研究。
- 目标/当前事实：行权限两阶段/机构表达式/预设/保存编译已完成；列权限未落地，写旧行至更新窄窗口为已接受边界。
- 下一步/代码入口：真实需求触发后评审列读写及旧行同事务锁；DataPowerFilter/WriteSqlOperation。
- 验收标准：读投影/写白名单/角色并集不扩大权限，并发写不能逃逸旧行条件。
- 精确来源：基线 `b9177d40d` 的 `document/dde/process/data-scope-power/10-phase2-org-expression-plan.md`。

## DDE-06 · 跨进程rerun与DAG规模（条件候选）

- 类型/状态：暂缓研究。
- 已有实现：同一终态源实例的 rerun 在数据库事务内锁定源 runId，检查该租户、应用、API 的活动实例并插入新 PENDING。JVM 内锁用于减少本进程竞争。[重跑服务](../../locode-platform-core/src/main/java/net/locode/platform/dde/service/impl/JobOrchestrationServiceImpl.java) · [事务实现](../../locode-platform-core/src/main/java/net/locode/platform/dde/service/impl/JobRunManagerImpl.java)
- 已有证据：两个服务实例对同一个源 runId 并发重跑的专库用例断言只有一个活动实例。[测试用例](../../locode-platform-core/src/test/java/net/locode/platform/dde/engine/bizopt/data/Stage2JobRunOrchestrationIntegrationTest.java)
- 条件候选：若要求多个控制进程同时从同一作业的**不同**终态源重跑时也只能创建一个活动实例，先构造该并发场景并验证数据库隔离语义。大 DAG 的全扫、无环配置和跨租户跳过由真实规模或负载触发评估。验收分别记录源 runId、作用域、并发结果与触发完整性。
- 来源：b9177d40d的作业编排分析；当前jobs.md第7节。未知作业结果先回读，不能盲重跑。

## DDE-07 · assignment 的 property 模式（已修复）

2026-10-21 发现的误删属性问题已在 `5ed73848b` 修复。Gateway 的 `assignment` 节点允许 `data` 使用直接写入的常量、模板或变量。`property` 模式把求得的非 null 值写入已有对象的指定属性，目标为集合时逐个处理其中的对象。删除属性由 `delete` 模式处理。[节点契约](../../locode-www/packages/schema/contracts/gateway/nodes/assignment.ts) · [算子实现](../../locode-platform-core/src/main/java/net/locode/platform/dde/engine/bizopt/logic/AssignmentOperation.java)

[AssignmentPropertyTest](../../locode-platform-core/src/test/java/net/locode/platform/dde/engine/bizopt/logic/AssignmentPropertyTest.java) 的三个算子单测覆盖变量字符串赋给单个对象、赋给集合中各行，以及显式删除属性。常量与模板取值未在该测试类中单独覆盖。

## DDE-08 · 动态文档的试调和导出候选

门户已接入单接口 Postman v2.1 下载。展开一份正式接口后，用户可以按现有文档权限取得该接口的集合。服务端读取正式元数据，下载按钮不会调用集合中的业务请求。[当前页面与端点](Description/api-documentation.md#下载单接口-postman-集合)

2026-11-12 在“测试与演示”租户的 TestOnt01 中，从门户下载了“我的出库申请查询（用途验收）”的实际文件 `api-b1a109e628c7.postman_collection.json`。Postman 官方 Collection SDK 5.3.1 在本地解析到一项 GET 请求，路径为 `/dde/gateway/TestOnt01/p2-purpose/outbound/my-requests`。门户标明必填的两个查询参数 `fromDate`、`toDate` 在集合中均启用，值留空供联调时填写。

用 Postman CLI 1.88.0 的 `postman collection migrate` 从同一下载文件生成本地 v3 集合。产物含一份请求和一份 200 响应示例，请求的方法、路由和两个参数与门户一致。下载和本地转换均未执行业务请求。匿名访问同一导出端点返回 HTTP 200、业务码 403，响应中没有集合。[Postman 本地集合迁移命令](https://learning.postman.com/docs/postman-cli/postman-cli-collections)

门户 Swagger 的 3 个定向测试文件共 28 项通过，应用类型检查通过。门户完整测试首轮有一个问题反馈弹窗用例超过 5 秒，随后以两个 worker 复跑，48 个文件共 523 项全部通过。下载回归覆盖拒绝后重试、请求方法与端点、成功文件的名称及内容。[门户测试](../../locode-www/apps/applications/src/swagger/ApplicationSwaggerPage.test.tsx)

待选事项包括门户直接试调、独立 OpenAPI JSON 和应用级批量 Postman 导出。按实际联调需求分别启动，试调需要核对业务调用权限和副作用，批量导出需要核对所选接口及其文档可见范围。

## DDE-09 · 授权工具目录的增量同步

已实现有界分页、按 ID 读取、权限过滤与调用前重验。候选 diff 端点需能够可靠交付新增、变更与撤权，处理游标或版本断裂后的完整刷新。只有目录规模和刷新成本提出实际需求时再评估。[现行发现合同](Description/tool-discovery.md)
