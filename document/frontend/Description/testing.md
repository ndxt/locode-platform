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
