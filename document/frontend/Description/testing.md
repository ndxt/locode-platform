# 前端验证入口与范围

所属领域：frontend。状态：现有验证方法和定向验证范围。更新日期与代码核验：2026-10-23。
代码真源：[工程测试规则](../../../locode-www/AGENTS.md)。

从 locode-www 执行针对变更所属包的 test/type-check；插件协议变更同时执行 lint:plugin-context-boundaries 与 test:plugin-context-boundaries。页面执行变更查 engine + preview；保存/会话变更查 core + UI + 具体 renderer；后端同步变更查 shell adapter。历史报告不替代当前测试。

## 工作区同步恢复与 ER 加载（2026-10-23）

同步与备份的统一说明见 [Workspace 文件同步](../../platform/Description/workspace-file-sync.md)。本机备份入口本轮定向验证：Preview 面板及比较 helper 43 项、FileExplorer 97 项通过；React 备份聚合及真实适配器恢复的隔离测试 22 项通过，覆盖模块 working 为空、完整包新身份恢复、旧任务不回放、冷重开与全量拉取后派生目录/模块保留、不完整版本拒绝、空 Markdown 正文恢复。React 缺失模块补读及现有同步回归 3 文件 84 项通过，异常写门禁不再阻止干净缓存补读，迟到写入仍检查代数和 owner。Shell、Preview 类型检查通过。

后续真实浏览器验收按用户要求切换到 `P78treq7`：合同测试库表结构正常显示；同步异常为 0 时仍可进入“同步问题与本机备份”，顶部跳转、独立数量及本机存储说明可见。该项目当前备份数为 0，未为验证而覆盖业务文件；历史恢复的写入验证使用隔离 IndexedDB 与模拟后台，不宣称在此业务项目完成过备份恢复。

本机定向 Vitest 验证了代数受阻时只读比较、全工作区备份与基线替换的原子性、目录/正文/队列/冲突及代数变化时拒绝恢复、备份失败回滚、未保存版本独立保留、跨标签同文件脏会话保护，以及恢复后的关联重建。覆盖位于 Shell 的 `workspace-sync-inspection`、`synced-vfs-generation-recovery`、`workspace-sync-recovery`、`workspace-project-generation`，Core 的 `indexeddb-generation-recovery`、`indexeddb-recovery-cleanup`、`indexeddb-generation`、`workspace-maintenance`，以及 Preview 的 `WorkspaceRecoveryPanel` 测试。

统一入口为 `recoverWorkspace`，明确选择 `source: local | remote` 后备份、原子重建并冷重载。普通同步按钮受门禁时仍有这两个兜底入口；local 以全新 ID/无旧远端身份保留所选正文与完整 React 包，刷新后同步为新草稿，不覆盖已有远端或发布。Preview 测试覆盖普通动作均受阻时仍可选择源、远端失败后保留本地导出、隐藏 working 会话归档与新增隐藏编辑的竞态拒绝，以及批量普通远端恢复/残留清理的已核验条件和未知条件禁用。

`synced-vfs-recovery-inspection` 与 `workspace-sync-inspection` 定向共 20 项通过：8 类普通文档及 React 整包的本地/远端更新时间、UTF-8 序列化字节数、空正文 0 字节、缺失模块不冒充完整包；网络不可达仍返回本地信息，正文存储失败保留具体原因，非法远端身份仅供失败预览且重建拒绝执行，所有检查不改变原正文/队列/冲突/代数。`WorkspaceRecoveryPanel` 与 `workspace-conflict-comparison` 定向共 38 项通过，其中比较 helper 10 项覆盖 UI 保留可用另一版、默认 MCP 继续抛出读取错误、React 模块 working 补齐缺失磁盘正文、无法组包时保留远端及具体原因，以及仅模块未保存时更新时间为未知。运行入口分别为 Shell 的 `test src/locode/synced-vfs-recovery-inspection.test.ts src/locode/workspace-sync-inspection.test.ts` 与 Preview 的 `test src/components/WorkspaceRecoveryPanel.test.tsx src/workspace-conflict-comparison.test.ts`。

项目代数 CAS 与 React 缓存保护另由 `indexeddb-hydration-generation`、`indexeddb-generation-recovery`、`synced-vfs-react-module-hydration` 覆盖：重建后拒绝旧实例迟到写入、原子安装源码/模块与基线、不覆盖新的本地模块编辑。部分读取或批次失败保留实际错误及可用另一版，不能用跳过项减少证明全部恢复成功。

本轮最终 Core 全包 29 文件、424 项通过；统一重建 9 项回归包含 React 冷重开后派生目录及空模块正文保留、仅 owner 新身份整包同步且无残留模块恢复提示。纯 metadata 镜像另有 10 项回归，覆盖远端缺席时移除镜像、存在正文/修改/任务/冲突/working 时保留，以及旧恢复条目须由开发人员明确选择处理。

浏览器使用独立项目与 IndexedDB 作用域执行了真实恢复面板和真实原子事务，后台为内存接口夹具：本地选择保留空 Markdown working 和不同于落盘版本的页面 working；重开后只发送新身份、`publish=false` 的草稿请求。远端选择归档原正文、working 和旧请求，未发送写入。实际 `P5r46zx8` 已验证普通 Markdown 正文加载及新恢复入口；没有在该项目代替开发人员选择版本或清理旧条目。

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
