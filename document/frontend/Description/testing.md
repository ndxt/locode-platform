# 前端验证入口与范围

所属领域：frontend。状态：现有验证方法和本轮路径迁移结论。更新日期与代码核验：2026-10-14。
代码真源：[工程测试规则](../../../locode-www/AGENTS.md)。

从 locode-www 执行针对变更所属包的 test/type-check；插件协议变更同时执行 lint:plugin-context-boundaries 与 test:plugin-context-boundaries。页面执行变更查 engine + preview；保存/会话变更查 core + UI + 具体 renderer；后端同步变更查 shell adapter。历史报告不替代当前测试。

## 工作区代数恢复与 ER 加载（2026-10-23）

本机定向 Vitest 验证了代数受阻时只读比较、全工作区备份与基线替换的原子性、目录/正文/队列/冲突及代数变化时拒绝恢复、备份失败回滚、未保存版本独立保留、跨标签同文件脏会话保护，以及恢复后的关联重建。覆盖位于 Shell 的 `workspace-sync-inspection`、`synced-vfs-generation-recovery`、`workspace-sync-recovery`、`workspace-project-generation`，Core 的 `indexeddb-generation-recovery`、`indexeddb-recovery-cleanup`、`indexeddb-generation`、`workspace-maintenance`，以及 Preview 的 `WorkspaceRecoveryPanel` 测试。

`database-resource-host` 测试验证最多 8 张表并发、逆序完成后保持原顺序、切换工作区后停止新读取并拒绝迟到结果。Core、Shell、Preview 类型检查及相关文件格式检查通过。真实本机浏览器完成恢复后，231 表设计文件成功显示表和字段，加载状态结束；恢复前 422 个节点、394 份正文、190 条同步状态及 2 条冲突逐项核对保留于恢复副本。此次验证没有执行结构发布或业务数据写入；快照先绘制与后台增量核验尚未实现。

本轮机器资产迁移：

| 检查                        | 2026-10-14 结果                                                                                 | 范围                                                                |
| --------------------------- | ----------------------------------------------------------------------------------------------- | ------------------------------------------------------------------- |
| dde:operators:check         | 通过；91具体算子、7控制类型、98运行时类型；99 Gateway合同记录、98 fixture、98 prompt，drift为空 | 当前四源与生成清单                                                  |
| schema Vitest               | 32文件/3,576项通过                                                                              | 当前 schema 全包，含 manifest alignment                             |
| stdio-built-pdf             | 1项通过                                                                                         | 实际已构建 CLI，在临时目录读取完整真实 PDF、坏PDF恢复；本地Mock后端 |
| built-attachment-extraction | 2项通过                                                                                         | 实际已构建 Web API 两公共提取入口，无外部 fetch；坏PDF恢复          |

PDF 内容 SHA256 保持 `15e2e9da04b165e952ab9eaec8f431d684d1ecfe8133be187812bb4fa18a5990`。两个测试共用唯一 [输入](../../../locode-www/test/fixtures/documents/low-code-engine-whitepaper.pdf)，不从 document 加载。

内存探针见 [performance](performance.md)。本轮未重跑此前长期内存测量，也未开展现场 OOM 或业务系统验收。未以 skipTests package、主页HTTP200或旧测试数字作为本轮通过证据。

## SQL 与返回模板说明、结构化模板编辑（2026-10-22）

参数驱动 SQL 的简洁片段统一使用 `[:name | and COLUMN_NAME = :name]`，调用者提供 `WHERE`；`|` 才是片段分隔符。Skills 保留简单场景入口并链接详细规则，修正解析类名及默认先用 Script 的过时说明。Gateway End 的对象返回使用原生 `template.value` 对象及字段内 `=expr`，不生成 `={...}` 对象字面量表达式或包含 JSON 的普通字符串。不增加 SQL 语法、后端校验或生成门禁。

Setter 复用现有 JSON 解析与字段错误处理，完整回显和编辑模板对象/数组；对象、数组及 any 属性中的显式 JSON 容器按真实结构保存。字符串、数值属性的模板以及普通文本、公式保留原行为，非法容器保留编辑内容并拒绝覆盖原值。旧实现上 10 项定向检查有 5 项失败，修复后同批 10 项通过；全 Setter 5 个文件共 161 项通过，定向检查是其子集。Setter 源码 TypeScript noEmit、Prettier、Skills 检查（11 个技能）及生成引用对齐检查（4 类 Skills）通过。

修改及验证位于隔离工作区，证据为本机 TEMP 的 `locode-sql-return-template-20261022`。未修改当前业务草稿、运行模型、重跑新增申请或审批；当前服务及个人安装的 Skills 保持原版本。
