# 数据库表结构设计重构：接口、迁移与验证记录

日期：2026-09-28。依据 `task-histories.md` 及用户确认的实施方案。

> **2026-09-29 修订**：应用户要求移除 `F_META_TABLE_BASELINE` 表及其全部持久化逻辑。
> 索引/视图等物理事实改为**每次操作时从真实数据库实时采集**（`TableBaselineReader` 保留为无状态采集工具），
> 发布状态的防漂移指纹比对、离线恢复、采集审计等附加能力一并移除——与改造前流程一致。
> 迁移脚本 `20260928_meta_table_baseline.sql` 已删除；已执行过该脚本的库可自行 DROP 该表。
>
> **2026-09-29 再修订**：发布状态对比复用待发布 DDL 清单（`TableBaselineManager.makeAlterTableSqlList`，
> 自 `TableStructManagerImpl` 迁入）——**清单为空且元数据回写面一致即为 S**，不再维护第二套 canonical 全量对比。
> 反向工程只按 `JdbcMetadata` 采集列，不再批量采集索引/视图；状态计算按需实时取证
> （索引走 `JdbcTableVerification` 严格证据，视图定义走实时回读，表存续仅探测身份）。
> 平台未声明的物理索引（如前缀索引）在"只增不删"语义下不影响状态，反向工程亦不再因此中止。
>
> **2026-09-30 修订（物理表被删的重建流程）**：物理表被外部删除时反向工程不再无法处理——
> 将 `F_META_TABLE.TABLE_STATE` 置 `W`（待重建）、对应草稿 `PUBLISH_STATUS` 置 `N`（等同新建），
> 元数据与草稿内容全部保留；再次发布时 `makeAlterTableSqlList` 按**新建**生成 DDL（字段、表属性、
> 索引全部取自待发布定义，跳过物理索引证据），发布成功后清除 `W` 标记恢复一致。
> 发布前存续核验放行"元数据存在且标记待重建 + 物理表不存在"这一情形。
>
> **2026-09-30 再修订（设计文档身份丢失修复）**：ErCanvas 在运行时文档缺 `docId` 时会把画布文档
> **原样写盘**（无 `type`、顶层 nodes/edges + `tableDesignSource`）。这类文件不再被宿主识别为
> 数据库设计文档，画布判为非资源文件后，"反向工程"退化为本地"从已发布元数据同步 ER 结构"并标脏
> 文档，且每次保存继续原样写盘（永久失去身份）。修复双向堵死：写侧持久化判据由 `docId` 放宽为
> `docId || tableDesignSource`（三处写回点），读侧 `parseLocodeDatabaseModuleTableDesignContent`
> 对无 `type` 但含 `tableDesignSource + resources + nodes` 的运行时形态先转回统一格式再解析——
> 已损坏的文档打开即恢复资源身份，下次保存自动回归标准格式。

## 分层与身份

- **反向工程**：真实库 → `F_META_TABLE/F_META_COLUMN`。按 `JdbcMetadata` 采集列并更新元数据，保留原草稿 ID、正文、视图定义，仅重新计算 N/W/S（对比复用待发布 DDL 清单判据）；新增物理表不自动创建草稿。索引/视图不在此步采集。物理表已被删除的表不删除元数据，改为标记待重建（`TABLE_STATE=W`、草稿 `PUBLISH_STATUS=N`），前端状态显示"待重建"并放行反向工程入口。
- **撤销变更**：正式元数据 + 实时采集的真实结构 → 草稿，恢复字段、ORM、索引与视图 SQL，不执行 DDL。新建且没有元数据的草稿（`draft_only`）、真实表已不存在（`physical_missing`）或结构无法完整读取（`physical_unreadable`）的表明确跳过。已有草稿 ID 保留；首次建立草稿才沿用元数据 ID。
- **发布**：先审阅 SQL/元数据变化与指纹，执行前核验草稿与元数据、真实表存续一致性；元数据标记待重建（`TABLE_STATE=W`）且物理表不存在时放行，按新建生成 DDL 重建。先移除受影响索引，再变更字段，再建立索引；成功后实时回读核验，并清除待重建标记。MySQL 视图发布成功时将数据库规范化后的 SQL 写回该草稿，反向工程不做此写回。
- **设计文档**：保存资源引用、包含表集合、布局、分组与来源快照。数据库、草稿和元数据均不因删除设计文件而删除。

V2 文档以 `resources[]`、每表 `resourceId` 和 `sources` 区分数据库及来源；`nodeId`、`draftTableId`、`metadataTableId` 独立。文件按明确 `docId` 经 VFS 定位，不按数据库任取一份文档。多文件共享底层草稿，布局各自独立。跨库连线仅展示。

版本导出显式选择 draft/metadata；导出内容不再包含物理结构基线，索引/视图事实由目标环境反向工程时重新采集。没有目标元数据时保留 `sources.importedMetadata`，不捏造目标 metadataTableId。本体绑定只使用对应数据库下的正式元数据身份。

## 接口约定

所有操作继续经过已有资源权限检查；批量操作先解析并授权全部明确目标，再进入平台事务。

| 接口 | 输入与行为 |
| --- | --- |
| `POST /res/meta/syncTables` | `{databaseId,tableNames}`；反向工程，返回数据库身份和逐表结果 |
| `POST /res/meta/syncDatabase/{databaseId}` | 反向工程指定库，返回 `{databaseId,tables}` |
| `POST /res/table/revert/preview` | `{targets:[{resourceId,draftTableId?,metadataTableId?}]}`，最多 100 项；返回差异、指纹及跳过原因 |
| `POST /res/table/revert` | 同上并携带逐项 fingerprint，过期须重新预览 |
| `GET /res/table/publish/sql/{draftTableId}` | 返回对象：SQL、fingerprint、metadataBefore/After 及明确资源/草稿身份 |
| `POST /res/table/publish/{draftTableId}` | `{fingerprint}`；成功仅以 `published` 确认 |
| 批量发布 | 显式 1–100 个已审阅目标；不再无条件发布全库；失败停止当前批次 |
| `PUT /res/meta/batchUpdateTable`、`batchUpdateColumn` | `{tableIds,props}`；未提交字段不改，提交 null 表示清空，仅允许的字段可修改 |
| `POST /res/table/batchCreateColumns` | `{tableIds,columns:{columns:[...]}}`；同名字段跳过，不覆盖 |
| `PUT /res/table/batchDeleteColumn` | `{tableIds,columnName}`；缺失字段跳过，仅修改草稿 |

发布尝试以独立事务保存回执，平台事务提交后才标记 published；平台回滚或无法确认的结果标记 unknown，禁止自动重放。DDL 不承诺跨数据库原子回滚。表达式、前缀、过滤等当前无法完整表达的特殊索引在实时采集时直接判为不可恢复，不能伪造空索引。

内置/外置 MCP 同步采用以上语义，新增 `mcp__locode_db__revert_table`。多库必须给出数据库身份；撤销/普通写入与发布分别走授权。后台提交成功但刷新失败保留成功结果并附警告。活动定位携带 resourceId，旧的无数据库同名引用不任意选中。通用 PluginContext 没有增加数据库服务。

## 编辑保护与读取范围

- 顶部四按钮与四类批量操作；当前视图范围遵循数据库、分组、搜索过滤，不取决于缩放。预览冻结目标清单。
- 工作区持有表编辑缓冲，切换标签保留，真正关闭及退出释放；保存中状态同样保留。非活动文件未保存的新增数据库引用也参与保护。
- 同源保护集合与维护锁按文件、数据库/表身份协调；维护中不能开始交叉编辑/保存，正在保存的请求持有临时保护。无法确认状态时跳过。
- 状态变更后失效对应缓存，并用工作区身份和请求代次阻止迟到结果写回。操作成功但刷新失败提示重试刷新，不诱发重复写入。
- 普通文档打开只读取所引用表；选表列表只读取完整元数据清单（明确 `pageSize=-1`），不因列表分页遗漏表。主动全库 Diff/反向工程仍会按操作范围采集全库。
- 旧文档纯迁移保留节点 ID、布局、来源、图形与关系扩展数据。保存时 VFS 版本校验，prepared/complete 记录可在中断后恢复；已保存 V2 只补记迁移完成，不重放写入。
- 本机保护不宣称感知另一机器尚未保存的内存编辑；服务端仍核验身份、权限和指纹。

## 验证记录

所有新测试使用独立数据，未写现有业务库；以下为相关测试集合，不代表全仓测试全部通过。

| 验证 | 结果 |
| --- | --- |
| 后端 H2、隔离 MySQL、真实 Spring 事务、版本导入导出及资源绑定 | 61 项通过；日志 `/tmp/metadata-backend15.log` |
| ER 包 | 284 项通过；`/tmp/metadata-er21.log` |
| Shell 数据库适配、宿主、管理员命令、VFS | 182 项通过；`/tmp/metadata-shell-final.log`，包含保护跳过、迁移中断恢复、不可用资源、扩展字段保留及 VFS 维护锁 |
| Files | 114 项通过；`/tmp/metadata-files-tests3.log` |
| 管理员导航 | 3 项通过；`/tmp/metadata-admin-tests6.log`；修正失效的测试配置与导入 |
| editor-core 工作区维护 | 6 项通过；`/tmp/metadata-core-tests1.log` |
| 共享 MCP | 108 项通过；`/tmp/metadata-mcp-tests11.log`；最后修改活动定位后重跑相关 34 项通过（`/tmp/metadata-mcp-tests12.log`） |
| 内置数据库工具 | 29 项通过；`/tmp/metadata-bridge-tests5.log` |
| Chromium 真实 ER 组件 | 5 项通过；`/tmp/metadata-er-browser5.log`。HTTP 模拟宿主且阻断 `/apis/**`，覆盖多库同名、过滤范围、单次写入、草稿不覆盖、编辑保护和部分失败重试 |
| 插件边界 | 静态检查及检查器测试通过 |
| 类型检查 | Shell、Preview、Admin、ER、Core、Files、共享活动协议和 MCP/Bridge 均通过 |
| 迁移脚本 | 隔离 MySQL 连续执行两次成功，目标表存在 7 列；未在现有平台库执行（2026-09-29 修订后脚本与表均已移除，本行为历史记录） |

后端测试命令（Java 17、Maven 离线依赖）：

```sh
mvn -f pom.xml -pl locode-platform-core -am test -DskipTests=false \
  -Dtest=MetadataLayersMysqlTest,MetadataLayersH2Test,MetadataPublishReceiptTest,TableDesignIdentityTest,ApplicationResourcesManagerImplTest,ExchangeArtifactIdentityTest,WorkspaceReferencesTest,WorkspaceVersionArtifactsTest,WorkspaceVersionPackageTest,GitVersionPackageTest,MetaDataManagerH2MetadataTest,MetaDataManagerImplColumnBehaviorTest \
  -Dsurefire.failIfNoSpecifiedTests=false \
  '-Dlocode.metadata.mysqlTestUrl=jdbc:mysql://127.0.0.1:32768/metadata_refactor?useSSL=false&allowPublicKeyRetrieval=true&serverTimezone=UTC' -B -o
```

MySQL 使用专用临时容器 `locode-metadata-refactor-mysql`，镜像 MySQL 8.4，绑定 127.0.0.1，数据目录为 tmpfs；已在测试结束后核对专用标签和 tmpfs 并删除该容器。Oracle、PostgreSQL 等其他方言未进行真实实例 DDL 集成验证，不以 MySQL/H2 结果替代它们。浏览器验证使用隔离数据，未访问 TestOnt01 或线上业务库，未开展大应用堆内存基准采样。

扩大 Preview 回归得到 20 项通过、1 项旧失败：`AdminApplicationView.local-database.test.tsx` 的 `starts with a 500px right detail pane and a wider application name column`。测试仍要求 `resizable-split-pane--right-sized`，现有 AdminApplicationView 调用没有该布局属性；相关组件与测试本轮均未修改。保留失败，不降低断言或混入布局修复。

补充验证：共享活动协议 4 项通过；迁移/序列化最终定向回归 5 项通过（与 ER 全量集合重叠，不重复计数）；Skills bundle 检查与 locode-db Skill 验证通过。`git diff --check` 通过。

本地提交分组：

1. `783246b04` — `refactor(metadata): 分离反向工程与草稿恢复并建立正式基线`
2. `c8606abf7` — `refactor(database-er): 统一多库文档身份与共享草稿生命周期`
3. `ee9ba12b7` — `feat(metadata): 接入工作区保护并适配管理员与 MCP 操作`
4. `test(metadata): 补充隔离回归与分层迁移说明` — 本报告和浏览器/Skills 文档交付。

## 上线顺序

1. 部署后端（2026-09-29 起无平台库 DDL 变更；此前已建 `F_META_TABLE_BASELINE` 的库可 DROP）。
2. 核对新增预览/撤销接口和发布返回对象；老客户端不得继续按旧同步覆盖草稿或字符串 SQL 合约工作。
3. 在干净文件上执行 V1→V2 文档迁移；保留 CAS 校验与迁移记录，遇到脏文件不覆盖。
4. 更新前端、内置 Agent、外置 MCP 和 Skills。已有元数据的表先做显式反向工程，再预览撤销/发布。
5. 用隔离测试库验证两库同名表、权限、索引/视图/ORM 变化及断网结果核对后再开放生产操作。

本轮只交付本地代码、测试及中文规范提交；未 push、未执行生产迁移，未云端或 npm 发布。
