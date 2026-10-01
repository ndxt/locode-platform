# 数据库设计重构验证记录

日期：2026-10-01。状态：实现与核心验收完成。扩展场景的实际覆盖及限制见下文。

对应计划：20261001-database-design-refactor-plan.md。用户澄清已落实：新建且从未发布时表代码及关联数据库可改，首次发布后两者只读，缺表待重建也不解锁；表代码与字段代码自动大写。

本记录对应首次完整验收及提交 `d35b3a853`。随后代码梳理的删除依据、数据保留回归与最终页面复查见 [数据库设计代码梳理与简化记录](20261001-database-design-simplification.md)。

## 实现结论

- 自动绑定文件与 IDE 新建“表结构”使用相同 V2 文件格式。已确认的错误空文件修复保留资源及扩展字段，未知内容不当作空文件覆盖。
- 同库同表只有一份共享 F_TABLE_STRUCT。文件保存资源、成员、分组、布局和连线；groupIds 支持多分组，draftTableId 跟踪新建草稿改名或迁库。
- Diff 共用物理结构比较；发布前检查真实列结构与正式元数据。反向工程更新正式结构，保留已有草稿及业务配置；物理缺表保留元数据并标记 W/N，发布重建。
- 表属性与字段配置沿用现有存储。字段业务配置更新同步到已有草稿的同名列，保留未提交配置及待发布结构。新建配置首次发布带入正式元数据。
- 连线属性只保存文档，同库连线经独立发布写 F_META_RELATION；重复发布更新原关系。表结构发布不覆盖已独立发布的关系。
- 没有新增产品数据库表；保留用户对 task-histories.md 的修改。

## 自动检查

| 检查 | 已取得结果 | 范围与证据 |
| --- | --- | --- |
| Java17 定向测试 | 56 通过，无失败、错误或跳过 | ApplicationResourcesManagerImplTest 9、MetadataLayersH2Test 29、TableMetadataPropertiesTest 5、MetaDataManagerImplColumnBehaviorTest 13；core/target/metadata-final-tests.log 与 Surefire 报告 |
| ER 全包回归 | 336 通过，40 个文件 | 最终源码完整回归；database-er/.metadata-final-er-tests.log |
| Shell 数据库回归 | 206 通过，5 个文件 | resources、host、table-properties、admin-command-bindings、table-data；locode-shell/.metadata-final-shell-tests.log |
| editor-core 文件创建 | 117 通过 | create-editor.test.ts |
| Files 文件菜单 | 68 通过 | FileExplorer.test.tsx |
| 共享草稿保存回读 | 2 通过 | 允许服务端规范化代码大小写，仍拒绝身份错误、缺列及类型变化 |
| IndexedDB 文件元信息 | 6 通过 | 实际创建、重命名、普通保存、CAS 保存及重新读取；canonical 文件不再按数据库名派生文件名 |
| VFS 同步及协议 | 38 通过 | synced-vfs 与 synced-vfs-v2，真实文件名、树、远程 docName 保持一致 |
| App 工作区生命周期 | 3 通过 | 实际 host 命令：同工作区保存/服务刷新、真实切换/旧 scope 不复活、StrictMode/卸载 |
| ER / Shell / Preview / editor-core 类型检查 | 通过 | 最后受影响源码核对通过 |
| 插件边界检查及测试 | 通过 / 5 通过 | 未绕过现有插件命令访问接口 |

Java 测试实际命令（JAVA_HOME 使用 JDK17）：

```powershell
mvn -f locode-platform-core/pom.xml test '-DskipTests=false' '-Dtest=ApplicationResourcesManagerImplTest,MetadataLayersH2Test,TableMetadataPropertiesTest,MetaDataManagerImplColumnBehaviorTest' -B
```

ER 全包使用 `node node_modules/vitest/vitest.mjs run --maxWorkers=3`。首次与 Maven 等检查同时运行时两例触发 5 秒超时，控制并发后全包通过；未放宽断言或超时。

core install 与 API package 均成功，命令使用 skipTests，仅记为构建成功。最后后端修复已重新构建并通过现有 local-h2 配置启动；真实页面复用正常 admin 会话。

## TestDB 页面结果

直接访问 `http://localhost:5173/?id=TestDB`，进入“测试数据库表结构设计【内置文件数据库】”设计页，未停在登录页面。

| 编号 | 前置、操作与实际结果 | 结论 |
| --- | --- | --- |
| F01 | 自动文件从“不存在或格式不支持”恢复有效画布，并显示 TestDB 操作入口 | 页面通过 |
| F02 | IDE 新建菜单提供“表结构”；创建 TD_20261001_独立表结构.db.json，可打开有效空画布；保存、切换重开及冷刷新后仍有效，完整文件名稳定、后台已同步 | 页面通过 |
| F03 | 自动文件格式及重复绑定不复制文档 | 后端测试通过；未新建额外真实项目验收 |
| F04 | 新建文件使用普通 VFS 流程，删除不操作数据库或共享草稿 | 实现及定向回归覆盖；未在页面删除用户文件 |
| G06 | 添加已有表目录中选择本轮已有草稿；复用原草稿，不复制或执行 DDL | 页面通过 |
| P01 / P04 / P06 | 新建主表代码及数据库可编辑；输入 td_20261001_parent_a 自动变成 TD_20261001_PARENT_A，草稿 ID 不变；发布后及缺表待重建时两项只读 | 页面改名/锁定通过；迁库、冲突及绕过接口由自动测试覆盖 |
| T01 / T02 / P06 | 新建 TD_20261001_CHILD，输入 parent_id 自动变 PARENT_ID；ID BIGINT 主键及 PARENT_ID VARCHAR(100) 保存后仍可见；预览 CREATE 与实际建表一致，成功 1、已完成并核对 | 页面首发及首发前增列通过；既有表改列/删列发布由 H2 回归覆盖 |
| T03 / G01 | SQL 创建 TD_20261001_EXTERNAL（ID、NAME、VERSION）；页面按数据库从实时目录选择后反向工程并加入设计，成功 1、已完成并核对 | 页面通过 |
| T04 | SQL 删除已发布主表；Diff 显示物理表缺失；反向工程显示待重建，保留 ID/VERSION 及描述；预览 CREATE 后重建成功，状态恢复一致 | 页面完整流程通过；全部业务配置保留由 H2 补充 |
| T05 / T06 | SQL 对 EXTERNAL 增 NEW_FLAG、删 NAME；Diff 显示物理结构变化；反向工程更新正式元数据，原草稿 NAME 保留，并显示 NEW_FLAG 比较字段 | 页面通过 |
| T07 | 上述缺表与外部改列时打开发布面板，目标不可发布，未执行 DDL | 页面阻止通过；列级后端强制校验由 H2 覆盖 |
| T08 | 对 EXTERNAL 撤销，预览无 DDL；确认成功，草稿恢复为 ID/NEW_FLAG/VERSION，NAME 移除，画布显示 0 项元数据未对齐 | 页面通过 |
| T09 / T10 | 新建无正式表撤销不丢草稿；W 后物理表重新出现不盲目 CREATE | 自动测试通过 |
| P01 / P02 | CHILD 发布后描述设为“数据库设计重构测试：发布后保留属性”，操作日志开启；保存成功，正式记录与草稿均保留 | 页面属性保存通过；发布前全部配置及反向工程/重建保留由 H2 覆盖 |
| 保存 / 重开 / 刷新 | 添加三张表并保存到后台；切换文件及冷刷新后仍保留全部成员、最新 CHILD.PARENT_ID 与布局，原 TestDB 名称正确，0 项元数据未对齐，无工作区失效错误 | 页面通过 |
| R01 / R03 | 页面创建主表到子表同库实线，编辑名称 TD_20261001_PARENT_CHILD、明细 ID→PARENT_ID；先保存文档，再独立发布，显示“已发布”；保存、冷刷新后关联仍在，再次发布成功并保持相同 metadataRelationId | 页面编辑、首次/重复发布及刷新通过；数据库记录数稳定由真实 H2 回归补充 |

实际 SQL 外部变化仅作用于本轮可丢弃测试表：

```sql
DROP TABLE TD_20261001_PARENT_A;
ALTER TABLE TD_20261001_EXTERNAL ADD COLUMN NEW_FLAG INTEGER DEFAULT 0;
ALTER TABLE TD_20261001_EXTERNAL DROP COLUMN NAME;
```

## 页面发现问题及修复范围

- Boolean 写入 LAZY_FETCH CHAR(1) 失败：改为真实存储格式 T/F/null，真实 DAO/H2 回归及 CHILD 首发已通过。失败时页面明确标记待核实并禁止自动重放，未将部分 DDL 成功冒充完整发布。
- 改名或保存字段后网格变空：编辑状态采用实际草稿成员，刷新只装饰比较信息，不替换字段；保存后无需关面板重开，页面已验证。
- 业务配置与独立关系丢失：明确已有草稿同步的业务配置白名单；结构状态及发布不吞入文档关系。配置更新→结构发布→删表反向工程→重建，以及关系重复发布→反向工程→表结构发布的真实 H2 回归已通过。
- 文件保存误报成功、缺少版本、旧回读覆盖其他文件：改用实际文件内容及版本，保留 CAS 校验；按文件保护迟到响应；首次打开读取最新共享草稿，同工作区保存保持命令绑定有效，真正切换及卸载仍拒绝旧操作。最终保存、重开及冷刷新已通过。
- 设计文件名按数据库名错误派生：canonical 文件沿用普通文件名及明确重命名，缺省图身份采用已解析的稳定身份，单资源保存保留资源身份；普通/CAS 保存、VFS 同步及页面冷刷新均已通过。

## 扩展覆盖及限制

| 范围 | 实际覆盖 |
| --- | --- |
| 默认值、类型与比较 | 中文 Unicode 字面量、引号、数字、空默认值与表达式；业务配置不算物理漂移；各入口共用相同规则 |
| 多库、共享草稿及分组 | 多库同名、资源拆分、同表多组、跨文件成员/布局隔离及稳定草稿身份：文档、host 和组件覆盖；未宣称全部经过真实页面 |
| 批量属性及草稿字段 | 定向后端/前端测试覆盖白名单、不修改未提交项、幂等及无 DDL 边界 |
| 连线编辑及发布 | 同库编辑、文档保存、首次发布及刷新已有真实页面结果；跨库样式及正式端点限制由组件/host 覆盖；关系去重与后续表发布保留由真实 H2 覆盖 |
| 失败、迟到结果与保护 | 输入保留、版本核对、换文件隔离、部分成功与待核实结果、数据暂存回归覆盖 |
| 方言 | 真实页面为当前 H2 文件数据库，集成测试为独立 H2；其他数据库方言未实测 |

## 测试残留

- TestDB 留下三张测试表：TD_20261001_PARENT_A（ID、VERSION）、TD_20261001_EXTERNAL（ID、NEW_FLAG、VERSION）、TD_20261001_CHILD（ID、PARENT_ID）。
- 独立文件 TD_20261001_独立表结构.db.json 保留，便于复查新建入口。
- 留下测试关联 TD_20261001_PARENT_CHILD（ID→PARENT_ID）；只写现有正式关联表，不创建物理外键或新产品表。
- 未清空原有数据库、文档或用户修改。本轮物理删表/删列仅用于上述测试表。

## 最终结果补充

最终 ER 336、Shell 206、后端 56 项通过。插件边界检查与 5 项测试通过；本轮代码/文档格式检查通过，git diff --check 排除用户原有 task-histories.md 空白问题后通过。

页面 JSON 核对：root resourceId 为 TestDB:H2，三张表引用完整；关联只有一个文档成员，首次及重复发布均引用正式关联 7MVe96mGRXCpvybrg_62Rw，明细为 ID→PARENT_ID。最后画布无重叠，显示 0 项元数据未对齐。

当前任务保存两张页面证据：

- [冷刷新后三表与关联](assets/20261001-database-design/testdb-final.png)
- [关联重复发布成功](assets/20261001-database-design/testdb-relation-published.png)
