# 领域知识库关系表结构

公开领域目录使用五张表，项目投稿另用一张申请表。公开正文和变更历史保存在 Git，ES 为每个当前公开条目建立一份检索文档。本页的目录字段和容量估算采用 MySQL 8/InnoDB 建表定义。[五表建表 SQL](../../../locode-background-apis/src/main/resources/db/bootstrap/specialty-mysql.sql)

## 五张表各存什么

假设累计发布 100 万个不同 ID，每条通过现有 MCP 各执行一次创建和一次直接发布，无撤回、重试、独立来源登记或其他动作，仅保留一个索引代。列出的数量是行数，正文长度、附件和 Git 历史不进入这个估算。

| 表 | 记录粒度 | 以上示例行数 | 是否必须、缺少后的影响 |
| --- | --- | ---: | --- |
| `F_SPECIALTY_CONTROL` | 全局控制一行，每个受跟踪的 ES 代一行；KEY + JSON | 2 | 必须。决定哪个发行、哪个索引代已对读者可见，支持进程中断后恢复 |
| `F_SPECIALTY_RELEASE` | 每个发行批次一行 | 1,000,000 | 必须。记录从受理到确认的状态、Git 提交和该批增量，用于重试、索引追平 |
| `F_SPECIALTY_ENTRY` | 每个仍保留的稳定条目 ID 一行，更新覆盖原行，撤回保留头版本，管理员删除时移除该行 | 1,000,000 | 必须。读时判断公开状态并核对摘要，写时防止过期草稿和已撤回版本重新出现 |
| `F_SPECIALTY_CANDIDATE` | 每个未删除候选一行，保存当前修订的私有快照定位 | 1,000,000 | 网页与 MCP 维护需要。支持编辑、冲突保护、按权限和时间查询记录 |
| `F_SPECIALTY_OPERATION` | 每个已受理的唯一写操作号一行，永久保留 | 2,000,000 | 必须。断线重试返回原结果，维护者能查询其获准的历史操作 |
| 合计 | 上述逐条直发场景 | 5,000,002 | 同号重试和读取不新增行 |

同一假设下，以每批发布 100 个候选为例，RELEASE 为 10,000 行，OPERATION 为 1,010,000 行（逐条创建候选加上整批发布），五表合计 3,020,002 行。批内各项由发行变更明细和候选快照定位，回执按操作号存储一次。

一般公式为 `1 + 跟踪的索引代数 + 发行批数 + 仍保留的已发布ID数（含撤回） + 未删除候选数 + 已受理操作号数`。一次批量属性更新可产生一个发行批和一个操作号，行数按真实动作计。公开 ES 文档数等于当前可供应的 ID 数，已撤回头不在此数内。

## MySQL 表、字段及索引

| 表 | 字段与约束 |
| --- | --- |
| CONTROL | `CONTROL_KEY` 主键，`CONTROL_VALUE` JSON 对象。进度、租约、已确认批次、正在切换的索引等由所属键维护。 |
| RELEASE | `RELEASE_ID` 主键，已确认的 `RELEASE_SEQ` 唯一。状态与时间索引。仓库和 Git 对象格式、父提交、发行提交及迁移基线、清单路径和摘要、有序变更集及其摘要、批内项数、冻结载荷定位和创建/确认时间共同供发行恢复使用。`COMMIT_OID` 在推送前固定为目标提交，重试、确认和目录整理均使用原值。已确认的发行历史可通过该提交追溯。 |
| ENTRY | 只有六列，见下表。主键 `ENTRY_ID`，唯一键 `(PUBLISH_SEQ,PUBLISH_ITEM_NO)`。 |
| CANDIDATE | `CANDIDATE_ID` 主键。当前修订号、状态、稳定 ID、拟发布版本、基线引用、标题、内容 SHA-256、证据 ID、外部访问许可、私有快照定位及更新时间。工作台按状态和时间分页，按条目和业务版本找维护记录。 |
| OPERATION | `OPERATION_ID` 主键。动作、身份、渠道、请求摘要、受限输入定位、状态、关联发行和候选、结果修订、外部访问许可、结果或结果引用、错误明细及创建/完成时间。发行和状态索引用于对账。知识撤回或删除后，回执仍按原身份和渠道规则回读。 |

| ENTRY 字段 | 类型 | 用途 |
| --- | --- | --- |
| ENTRY_ID | VARCHAR(96) | 稳定 ID，计算正文路径与 ES 文档 ID |
| HEAD_VERSION | VARCHAR(32) | 最后发布的业务版本，撤回后仍用于校验后继版 |
| PUBLISH_SEQ | BIGINT UNSIGNED | 本条头版本的已确认发行序 |
| PUBLISH_ITEM_NO | INT UNSIGNED | 本条在该批的位置，与发行序共同唯一定位 |
| WITHDRAW_SEQ | BIGINT UNSIGNED，可空 | 为空时公开；撤回后记录撤回序 |
| CONTENT_HASH | BINARY(32) | 规范化业务内容 SHA-256，供公开详情核验及并发维护校验 |

当前正文路径由条目 ID 确定，Git 树记录文件对象，可从文件字节计算摘要。数据库仅保留用于业务比对的内容摘要。试点删列及逐条核对结果见[当前版本切换验收](../process/current-catalog-cutover-20261126.md)。

### 控制表的键和值

`catalog` 记录受限卷身份、当前确认序、当前发行 ID、活动发行及租约、影响既有结果的最近变更位置（含撤回）、服务中的索引代。每个 `index:<物理索引名>` 记录该代的索引 UUID、基线完成状态、进度和是否已启用。新代校验通过后切换别名，清理退役代前核对 UUID、别名及控制状态。[索引实施规格](elasticsearch-index.md)

## 项目投稿单

`F_SPECIALTY_SUBMISSION` 每轮正式申请占一行，行数取决于申请次数。一个项目同时只有一轮申请在审，同轮补交更新原行，通过后的更新申请新建一行。首次提交前，ShenBi 的建议和人工编辑保存在浏览器 IndexedDB 的项目草稿中，关系库行数保持不变。

`MANIFEST_REF` 指向服务器私有卷中的冻结清单，`REVIEW_JSON` 按条目保存审核决定，并在受理发行后记录批量操作号。两个字段在 Java 中表示为 JSON 对象，在 MySQL、Oracle、PostgreSQL 分别按字符大文本存储。审核队列索引使用状态、最后更新时间和申请 ID，项目历史索引使用租户、应用 ID、创建时间和申请 ID。[完整字段和索引](domain-knowledge-design.md#投稿单表结构与索引) · [MySQL 脚本](../../../locode-background-apis/src/main/resources/db/bootstrap/specialty-submission-mysql.sql) · [Oracle 脚本](../../../locode-background-apis/src/main/resources/db/bootstrap/specialty-submission-oracle.sql) · [PostgreSQL 脚本](../../../locode-background-apis/src/main/resources/db/bootstrap/specialty-submission-postgresql.sql)

## 发布、点查与恢复

公开详情按当前头与已确认的 Git 树读取正文和来源。版本、来源摘要或内容摘要不能核实时应报错。管理员发布后继版本时，仍以原业务版本和预期摘要防止覆盖他人的修订。同号重试使用既有回执；查看知识差异走 Git 的文件历史。备份与恢复时在同一确认序核对 SQL、Git、受限卷，再重建当前公开索引。[存储方案](domain-knowledge-storage.md)
