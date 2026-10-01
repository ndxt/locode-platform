# 数据库设计代码梳理与简化记录

日期：2026-10-01。状态：代码梳理、自动检查及最终页面复查完成。

已完成用户要求的先提交、推送：`d35b3a853`，`origin/master`。前一轮代码、计划、验证报告及可在仓库查看的页面截图均已保存。本轮基于该实现审查，不重新设计数据模型。

## 范围与判断依据

- 后端：结构状态、草稿、正式元数据、反向工程及发布。
- 前端模型：文档与三份快照转换、身份规范化、属性与连线。
- Shell 与画布：实际 VFS 保存/回读、缓存、工作区与异步结果保护。
- 先检索生产调用链，再判断是否无效；只有声明、导出和自证测试的旧入口可以删除，更新对应类型和测试。
- 相同业务规则用现有小函数共用，不增加通用框架、额外数据库表或兼容别名。
- 权限、版本/CAS、发布前物理漂移、首次发布后身份锁定、迟到响应隔离及未保存输入保护有真实用途，保留。
- 存量文档的有效读取和必要转换按用户数据保留要求处理，不单凭格式较旧删除。

## 已落实的清理

1. adapters 的旧 read/apply DTO 转换、对应 DTO 类型与导出没有生产调用；真实 Shell 已直接建立三份快照，删除失效链路及仅验证这些入口的测试。
2. 表/字段代码的 trim + uppercase 分散实现，统一一个代码规范化函数；标签、属性名、默认值和表达式不适用此规则。
3. 画布普通/后台文件替换的两个分支完全相同；正式表 ID 有两个完全相同的变量；初始化三种已处理结果分别重复标记完成，合并。
4. Shell 缓存写入转发函数忽略 api/document 参数，调用方仍构造被丢弃的文档；移除空转发和无效计算，直接使用现有缓存写入入口。
5. Shell 读取同一设计文档重复聚合/写缓存，摘要列表又被无关读取接口能力门控；按实际职责收敛。
6. 后端删除全仓只有声明与实现的 `retrieveTableStruct`、旧 `batchCreateColumns`、`syncSingleTable`。当前批量增列控制器仍通过 TableBatchManager 执行，不删除有效 HTTP 功能。
7. 后端完整/局部字段更新共用规范化、校验、草稿同步、缓存驱逐和状态刷新；批量字段修补不再重复算状态。物理与索引验证共用既有 JdbcTableVerification 的连接/schema/读取流程。
8. 发布回写删除未使用操作者参数及无消费者的关联 parentTableId 赋值；独立关联发布和保留回归不变。
9. Shell 删除没有活动调用的旧设计文件 REST 包装及 API 类型；文件创建、读写与删除直接走已有 VFS 生命周期。保留有效后端 REST，不能仅凭某个前端包装无调用推断后端入口失效。
10. 三份快照共用小型复制函数，compare 复用已有字段白名单；去掉重复跨库判断和高度函数转发别名。显示字段不写入持久文档。
11. 删除 Shell 与 ER 解析器按演示名称/节点 ID/分组 ID/模板标记过滤用户内容的逻辑。CUSTOMER、EMPLOYEE、group-trade 等名称可能属于真实用户数据，不能据此删表或连线；runtime、V1、V2 的保留回归覆盖业务配置、分组、连线、viewport 与扩展字段。
12. 完全相同的空文档工厂统一为 `createEmptyDatabaseDocument`，更新 mock、host、导出及测试，不保留旧别名。

## 验证顺序

每处修改先运行归属回归；合同跨包时运行 ER 全包、Shell 数据库相关测试及受影响包类型检查。后端修改使用 Java17 定向测试，构建跳过测试不记作通过；若需重启，先停止核实后的后端并重建 core/API。

最终复查 TestDB 实际页面的文档打开、最新共享字段、Diff、保存与冷刷新；记录本轮删除理由、实际测试、净变化及提交推送结果。

## 实际结果

| 检查 | 结果 | 说明 |
| --- | --- | --- |
| Java17 定向回归 | 56/56，无失败、错误、跳过 | ApplicationResourcesManagerImplTest 9、MetadataLayersH2Test 29、TableMetadataPropertiesTest 5、MetaDataManagerImplColumnBehaviorTest 13 |
| ER 全包 | 40 文件，336/336 | 删除旧 DTO 自证测试，新增有效文档内容保留回归；未放宽断言或超时 |
| 画布定向 | 51/51 | 启动、搜索、迟到结果及文档保护；包含于全包覆盖 |
| Shell 数据库与 VFS | 5 文件，206/206 | host、resources、table-properties、admin-command-bindings、synced-vfs-v2；真实命令与文件身份/版本保护 |
| ER / Shell / Preview 类型检查 | 通过 | 跨包删除导出与调用已同步 |
| 插件边界及回归 | 通过，5/5 | 未改变现有插件访问边界 |
| Core install / API package | 成功 | 仅记为构建成功，skipTests 不是测试证据；核实并停止原后端后构建，再用现有 local-h2 数据启动 |
| 格式与差异检查 | Prettier 与 git diff --check 通过 | 仅检查本轮改动，不修改用户历史记录 |

Java 实际测试命令（JAVA_HOME 为 JDK17）：

```powershell
mvn -pl locode-platform-core '-Dtest=ApplicationResourcesManagerImplTest,MetadataLayersH2Test,TableMetadataPropertiesTest,MetaDataManagerImplColumnBehaviorTest' '-DskipTests=false' test -B
```

ER 全包命令：`node node_modules/vitest/vitest.mjs run --maxWorkers=3`。运行期间删除高度别名的调用方尚未同步时出现旧调用错误；同步后重跑通过。保留内容修复后再次完整回归通过。

源码最后的空工厂合并属于同输入、同默认值、同输出的替换。追加验证：ER document/mock/compare/edit-sessions 共 4 文件 60/60，Shell host 95/95，ER/Shell 类型检查通过；该替换后未重复跑全 ER。

首次验收报告仍记录 `d35b3a853` 的测试范围；本轮结果单独记载，避免把构建或旧版本测试作为最终源码的证据。

代码及相关测试共 36 个文件，564 行新增、2293 行删除，净减少 1729 行；文档与页面截图另行保存。没有新增类、框架或产品数据库表。

## 本轮 TestDB 页面复查

直接访问 `http://localhost:5173/?id=TestDB`，正常管理员会话进入编辑器。确认自动设计文件与独立表结构文件均有效；独立文件打开后为空画布，保存再切回数据库文件，完整名称稳定。

页面 JSON 确认三张表各自的节点、共享草稿、正式元数据身份保留：EXTERNAL 的 ID/NEW_FLAG/VERSION、PARENT_A 的 ID/VERSION、CHILD 的 ID/PARENT_ID 均在；同库 1:N 连线仍为 ID→PARENT_ID，metadataRelationId 为 `7MVe96mGRXCpvybrg_62Rw`。

Diff 显示 0 项元数据未对齐；已发布 CHILD 的表名与所属数据库只读，操作日志及描述保持原值。本轮不新增产品数据库表。

最终源码下已执行 Diff、保存及冷刷新，自动文件正常回读，三表和同库实线仍在，页面显示 0 项元数据未对齐、错误 0、警告 0。复查未通过新建表或重复发布改变已验证的数据。

页面证据：[保存后冷刷新](assets/20261001-database-design/testdb-simplification-final.png)。首次完整功能验收的截图也保留在同目录。

本记录、现行 Diff 文档、历史方案失效说明与清理代码一同提交；清理提交说明为 `refactor(metadata): 删除失效链路并统一数据库设计逻辑`，准确提交 ID 与推送结果见本次任务最终消息。
