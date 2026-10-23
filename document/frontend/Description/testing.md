# 前端验证入口与范围

所属领域：frontend。状态：现有验证方法和定向验证范围。更新日期与代码核验：2026-10-23。
代码真源：[工程测试规则](../../../locode-www/AGENTS.md)。

从 locode-www 执行针对变更所属包的 test/type-check；插件协议变更同时执行 lint:plugin-context-boundaries 与 test:plugin-context-boundaries。页面执行变更查 engine + preview；保存/会话变更查 core + UI + 具体 renderer；后端同步变更查 shell adapter。历史报告不替代当前测试。

## 工作区同步恢复与 ER 加载（2026-10-23）

策略与实现入口统一见 [Workspace 文件同步](../../platform/Description/workspace-file-sync.md)。本次最终验证：

| 范围                   | 结果                           |
| ---------------------- | ------------------------------ |
| Shell 全包             | 64 文件、1112 项通过           |
| Core 全包              | 29 文件、427 项通过            |
| Preview 恢复面板与比较 | 52 项通过                      |
| editor-ui 恢复与 host  | 109 项通过                     |
| 类型检查               | Shell、Preview、editor-ui 通过 |

覆盖 8 类写入口的 shared/exclusive 锁顺序、陈旧 revision 拒写、同代数恢复后旧实例落盘前冻结、普通门禁下保留本地保存、卡住的 bootstrap 独立恢复、发送中止后原请求与 working 归档、取消 preparing 恢复不重新入队、失败恢复重新初始化、备份失败原子回滚及冷重开后完整 React 包保留。锁环测试先在旧实现上复现，再验证新实现完成。原先把状态查询当作初始化等待的测试改为显式 ready 等待，原业务断言保留；`getSyncDetails` 只读本地。

检查与比较覆盖普通文档及 React 整包的更新时间、UTF-8 大小、空正文与缺失正文、模块 working 补齐、网络失败保留本地、101 项按 100/1 分批与局部失败保留、关联远端缺失时拒绝隐式删除、React 畸形正文不可恢复，以及同步状态失败或远端检查未返回时本地选择仍可用。检查结果不写缓存、队列或冲突，不增加持久恢复状态。

指定浏览器项目 `P78treq7` 已验证合同测试库画布、API 远端比较和数据库设计双端比较。数据库设计两端正文均可用，显示各自更新时间及 1,066,401 B 大小；顶部本地/远端兜底可用，157 文件批量区默认折叠，备份数为 0。真实项目仅查看与比较，没有执行项目重建、发布或清理；异常与写入恢复由隔离 IndexedDB/模拟后台测试验证。

ER 的 `database-resource-host` 测试验证最多 8 张表并发、逆序完成后保持原顺序、切换工作区停止新读取并拒绝迟到结果。设计文件先绘制快照再后台增量核验尚未实现，不将并发加载视为该功能已完成。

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
