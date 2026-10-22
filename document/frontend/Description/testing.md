# 前端验证入口与范围

所属领域：frontend。状态：现有验证方法和本轮路径迁移结论。更新日期与代码核验：2026-10-14。
代码真源：[工程测试规则](../../../locode-www/AGENTS.md)、[测试中心 E2E](../../../locode-www/apps/preview/e2e/test-center-workbench.spec.ts)。

从 locode-www 执行针对变更所属包的 test/type-check；插件协议变更同时执行 lint:plugin-context-boundaries 与 test:plugin-context-boundaries。页面执行变更查 engine + preview；保存/会话变更查 core + UI + 具体 renderer；后端同步变更查 shell adapter。历史报告不替代当前测试。

本轮机器资产迁移：

| 检查 | 2026-10-14 结果 | 范围 |
| --- | --- | --- |
| dde:operators:check | 通过；91具体算子、7控制类型、98运行时类型；99 Gateway合同记录、98 fixture、98 prompt，drift为空 | 当前四源与生成清单 |
| schema Vitest | 32文件/3,576项通过 | 当前 schema 全包，含 manifest alignment |
| stdio-built-pdf | 1项通过 | 实际已构建 CLI，在临时目录读取完整真实 PDF、坏PDF恢复；本地Mock后端 |
| built-attachment-extraction | 2项通过 | 实际已构建 Web API 两公共提取入口，无外部 fetch；坏PDF恢复 |
| test-center-workbench | 2通过/1失败 | 拖动与语言切换通过；800px窄布局旧断言失败，见 FE-02 |

PDF 内容 SHA256 保持 `15e2e9da04b165e952ab9eaec8f431d684d1ecfe8133be187812bb4fa18a5990`。两个测试共用唯一 [输入](../../../locode-www/test/fixtures/documents/low-code-engine-whitepaper.pdf)，不从 document 加载。

测试中心命令：在 apps/preview 运行 `node node_modules/@playwright/test/cli.js test --config playwright.test-center.config.ts`。该场景使用内存用例、真实 Monaco/CSS，拒绝业务API请求，不读取用户workspace。JSON与截图输出至 apps/preview/test-results/test-center-evidence；失败上下文由 Playwright outputDir 管理。

内存探针见 [performance](performance.md)。本轮未重跑此前长期内存测量，也未开展现场 OOM 或业务系统验收。未以 skipTests package、主页HTTP200或旧测试数字作为本轮通过证据。

## SQL 与返回模板说明、结构化模板编辑（2026-10-22）

参数驱动 SQL 的简洁片段统一使用 `[:name | and COLUMN_NAME = :name]`，调用者提供 `WHERE`；`|` 才是片段分隔符。Skills 保留简单场景入口并链接详细规则，修正解析类名及默认先用 Script 的过时说明。Gateway End 的对象返回使用原生 `template.value` 对象及字段内 `=expr`，不生成 `={...}` 对象字面量表达式或包含 JSON 的普通字符串。不增加 SQL 语法、后端校验或生成门禁。

Setter 复用现有 JSON 解析与字段错误处理，完整回显和编辑模板对象/数组；对象、数组及 any 属性中的显式 JSON 容器按真实结构保存。字符串、数值属性的模板以及普通文本、公式保留原行为，非法容器保留编辑内容并拒绝覆盖原值。旧实现上 10 项定向检查有 5 项失败，修复后同批 10 项通过；全 Setter 5 个文件共 161 项通过，定向检查是其子集。Setter 源码 TypeScript noEmit、Prettier、Skills 检查（11 个技能）及生成引用对齐检查（4 类 Skills）通过。

修改及验证位于隔离工作区，证据为本机 TEMP 的 `locode-sql-return-template-20261022`。未修改当前业务草稿、运行模型、重跑新增申请或审批；当前服务及个人安装的 Skills 保持原版本。测试中心加载时的本地文件刷新保护是另一机制，不属于这次模板类型修复。
