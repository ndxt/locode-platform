# DB-VERIFY-3：严格物理结构证据

## 问题与实现

原物理读取依赖 `JdbcMetadata` 的普通反向工程投影：SQLException 记录后可能返回部分结果，未读取 COLUMN_DEF；导出外键按子表名聚合，同一子表的多个外键可能合并，且无索引证据。实际 JDK17-SNAPSHOT 依赖源码确认上述行为。本批新增专用只读验证路径，不影响仍用于编辑/反向工程的普通接口，不增加旧结果兼容回退。

- `GET /res/meta/database/{databaseId}/{tableName}/verification` 沿用登录及数据资源权限；使用与发布相同的运行时资源解析。
- 单连接依次完整读取表、列、主键、索引、导入/导出外键；任一 JDBC 读取失败不返回部分结构。通过原生 catalog/schema/table 身份消除模式字符和同名表误匹配。
- 保留类型、长度/精度、可空性、默认表达式、主键/索引/外键顺序、索引方向与唯一性、双方表身份和更新/删除规则。默认值缺省通过 `defaultDefinition.present=false` 表示，不转成 0、空串或表达式 NULL。
- 相同子表的多个外键分别保存；约束序号缺失、重复或非连续拒绝作为完整证据。JDBC 无法说明的可空性、表达式索引等明确列入 unverified。CHECK、触发器、运行行为及 DDL 并发一致性不在本批证明范围。
- Agent 原生 physical 验证删除普通投影读取，要求完整 columns/primaryKeys/indexes/importedKeys/exportedKeys 等值清单。后台未加载新端点或读取失败时保持不可验证，不退回旧投影制造通过。

## 验证

- 隔离 H2 与后端回归 9/9：复合主键、精度/默认值、复合唯一索引和方向、同子表双外键、原生身份、读取中途异常、未知可空性、重复约束序号；管理器运行时资源定位及控制器权限前置。
- MCP 原生适配器 19/19：增加严格物理来源/完整约束与默认值条件门禁；全包 351 通过、1 个既有跳过，Skills 29/29；vendor check/browser/build 通过，根测试 845/845。
- 开发返工：首次误读本地 5.5-SNAPSHOT sources，导致调用不同签名的 FieldType 编译失败；按 POM 的 JDK17-SNAPSHOT 源码纠正并验证同类读取缺口，重跑使用 JDK17 且显式 `-DskipTests=false`。另修正测试中 Mockito 委托辅助类；这些不是 Agent 运行或后台业务故障。

## 边界

未修改 TestOnt01 的业务数据，也未执行真实业务 DDL。H2 是隔离适配器验证，不能当作五域模型生成或线上数据源验收。数据库工作包仍需跨层结构/行为差异核对与现场读回；其他 JDBC 驱动和长期运行回归未完成。
