# 商务厅 ER 文档清理与状态查询修复（2026-11-03）

## 实机结果

应用 `swt_native` 的文件树仅保留有 79 个表成员的“商务厅行政审批库”。通过原生文件菜单删除两个空的资源绑定生成文档，删除后刷新页面仍生效；它们位于回收站，可恢复。未解绑应用资源、删除物理表、同步覆盖元数据或重新发布结构。

| 对象 | 实际结果 |
| --- | --- |
| “商务厅海量业务库”文档 `gPPB2mK1S9ud5wfOycXyWw` | 原有表成员 0，`is_deleted=T` |
| “商务厅海量独立本地业务库”文档 `Lz50sBEORSCq56jblDewxw` | 原有表成员 0，`is_deleted=T` |
| “商务厅行政审批库”文档 `30eb8c22966e41e6a3d20992d5f6e7f3` | 保留，`is_deleted=F` |
| 默认业务资源 `swt_vastbase_business` | Vastbase，`127.0.0.1:5432/jsswtsp_oracle_mig`，schema `jsswtsp`，192 表、45 视图 |
| 原第二来源资源 `swt_vastbase_local` | Vastbase，`127.0.0.1:5432/swt_local`，schema `public`，0 表、1 视图；保留映射 |
| 正式元数据 / 共享表草稿 | 各 79 条，未通过清理操作修改 |

两个空文档是资源绑定时生成的 ER 入口，不是另外两个数据库连接。当前应用确实保留两个来源资源映射；79 个表成员均使用默认业务资源。`oracle_mig` 是库名中的迁移来源标记，不代表正在连接 Oracle。JDBC 使用 `org.postgresql.Driver` / pgJDBC 42.6.0。

## 灰色标题、绿色字段的原因与修复

原页面把 79 个表成员误报为“元数据缺失”。正式元数据的表名为小写，设计文档/草稿为大写；前端按大写 `tableName` 请求分页元数据列表，DAO 默认等值过滤区分大小写，返回空列表。前端后续的大小写归一化来不及修正已被过滤掉的结果。

灰色标题表示“元数据缺失”，绿色字段表示相对正式元数据的新增字段，不表示数据库健康。此次在 `MetaTableDao`、`TableStructDao` 的列表过滤中使用 `lower(TABLE_NAME) = lower(:tableName)`，与已有单表读取的命名规则一致。资源、表类型、分页条件继续生效；通配符保持普通字符，不扩大匹配范围。

固定国产工作树提交 `1142e017d`，主分支对应提交 `505fc6256`。固定源码 74 项目标测试通过；合入当前 master 后，`MetadataLayersH2Test` 54 项通过，包含新增的两项实际 DAO 查询回归。构建后台和任务服务，验证内嵌 core JAR 相同且无打包内置 application YAML，再通过 SSH 上传并核验 SHA-256。

2026-11-03 16:03 起只重启后台、任务服务。五项服务均恢复 active，两个心跳就绪；刷新 Windows 原生 IDE，并点击只读 Diff 重新比较。`BLANK_CERT`、`LOCODE_OPT_CASE`、`LOCODE_OPT_FILE_LINK` 等已显示“已一致”；不再把所有表判为“元数据缺失”。

## 验收边界与剩余差异

界面仍显示 **27 项待处理或核验**，不能宣称 79 个表的草稿、元数据和完整迁移库已全部一致。已读回的实际差异包括 `LOCODE_OPT_DJ_SEQ.next_value`：元数据为 `int8`（BIGINT），数据库为 `numeric(18,0)`。此外存在草稿有变更和库与元数据不一致的表，需逐表确认目标定义，不得批量发布或反向工程覆盖来消除告警。后续工作统一列入 [OPS-10](../backlog.md)。

本次验证范围是空文档清理、大小写查询、服务更新和页面状态重新识别。未重新执行 30 分钟压测、整机重启或全部审批链；2026-11-02 的业务、备份恢复及稳定性结果仍仅属于原验收窗口。

## 更新与回退材料

本次仅更新两个 JAR，旧程序备份在 `/home/locode/backups/updates/20261103-metadata-case-160341/`。后台 SHA-256 为 `2dda0d26df813884d733ded2e04d39bc93f50ccf8b0108f2d7d4d7aa6de6e9b8`，任务服务为 `e43840d7c7e4c5484b1768354bdae89684a9c50b6bf9ca2ee043e6e1863abea1`。Web、Agent、配置、证书及原历史归档不变。

受限目录中的增量包 `swt-native-metadata-case-20261103.tar.gz` 包含两个 JAR 和保护性更新脚本。将包中两个 JAR 放到 `/home/rthf/` 后，执行[更新脚本](../deliveries/swt-native-20261103/activate-metadata-case-20261103.sh)：检查当前发布目录、旧程序及候选程序摘要、持有独占锁、备份旧程序，再切换并等待心跳；失败恢复旧程序。该脚本只适用于清单指定的更新前版本，已更新环境再次执行会拒绝覆盖。

如需手动退回：先停止 `locode-tasks`、`locode-backend`，将该备份目录的两个 JAR 按原归属和权限还原到 `/home/locode/releases/20261102-0170-r1/`，再启动两项服务并等待心跳。此读查询补丁没有数据库迁移，程序回退不需要覆盖数据库。两个 ER 文档的恢复应在应用回收站完成。

脱敏回执、连接实测、结构差异、截图和校验清单见[本轮证据](../deliveries/swt-native-20261103/README.md)。凭据和程序包不进入 Git。
