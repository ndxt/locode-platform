# 查询投影验证（2026-09-11）

本轮交付通用本体查询完整DDE生成图及共享MCP入口；油料仅为真实HTTP测试输入，H2回归使用独立报销模型。

生成器显式选择输出字段，同表核对主键/归属/时间绑定，按会话申请人限制记录，禁止请求参数覆盖归属、分页和时间绑定。完整图检查会话、严格日历日期格式与顺序，使用参数化Date值查询，按时间及主键排序，只返回固定上限的第一页，不计算总数。

日期为后台JVM时区的 `yyyy-MM-dd` 午夜，区间为 `[fromDate,toDate)`。不是客户端时区，也不是任意时间戳查询。数据库日期类型和时区仍需逐环境核对。

真实验证发现数据库访问层会规范化列名，SQL引号不能保证保留本体属性大小写。最终使用稳定内部别名 `ontocolN`，再复用平台JSONTransformer逐行映射输出字段。`requestId/requestNo/reviewState/requestedAt` 的大小写已通过HTTP断言；不会暴露内部别名、申请人或未选择的字段。

## 实际测试和状态

- `TestOnt01` 的 `ontOilQueryV1` 已更新、回读核对并发布，授予既有申请人角色 `Rt1nu6k7tu`。本次不改动需求或已存本体，不创建业务记录。
- UserA查询返回自己的有界结果；伪造queryOwner、pageSize、pageNo结果不变；UserB无查询角色被403拒绝；非法日期、倒置区间和缺失日期被拒绝。[HTTP证据](./oil-outbound-query-http.json)
- 真实DDE引擎/H2 **3/3**：两个申请人隔离、字段名/白名单、日期边界、稳定排序、行数上限、无会话、空值、倒置/等值区间、无效日期、客户端参数覆盖。
- Node本体/转换/审批/查询 **33/33**，MCP构建通过。完整查询图静态校验通过。

HTTP脚本从已确认试点候选中生成，不代表真实Agent自动完成设计批准、生成和发布；工具服务端的设计回执/修订复核通过模拟HTTP测试。这里是M4生成DDE的证据，不代表M5运行时对象门面已实现；定义可见性不授予数据读取权限。一般化业务策略、关联明细、翻页、客户端时区、M5对象级授权仍需后续开发与验收。

## 复现

MCP package目录运行 `node --import tsx test/runOilQueryHttp.ts` 仅生成本地文件；加 `--apply` 会更新并发布测试查询API、授权申请人角色，然后真实登录验证。旧草稿备份和每次报告保存在 `locode-platform-core/target/ontology-generation/oil-outbound/`，不记录口令或token。

更新通用H2 fixture：`node --import tsx test/generateOntologyQueryFixture.ts`。仓库根目录以JDK17运行 `mvn -pl locode-platform-core test -DskipTests=false -Dtest=OntologyQueryExecutionTest -B`。
