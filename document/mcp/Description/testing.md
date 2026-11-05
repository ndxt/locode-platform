# MCP 验证方法与现有范围

所属领域：mcp。更新：2026-11-05。状态：当前测试要求与按日期保留的有限历史结论。

[shared test](../../../locode-www/vendor/claude-lib/packages/locode-mcp/test)覆盖tool schema/diagnostic、认证信封、真实原生身份、metadata、分页、工件diff/stage/commit、generation/CAS、未知回执零额外POST、菜单/角色、来源/资料、保存测试和骨架。Browser接线另查[Bridge test](../../../locode-www/vendor/claude-lib/packages/locode-bridge/test)，公开入口查[public test](../../../locode-www/packages/locode-mcp/test)。

受影响用例优先运行，不为文档搬迁重启或重复现场验收。目录迁移后验证fixture路径/raw SHA、缺席预期和输出目录；测试无需document挂载。`acceptanceEnvironment.test.ts`证明缺少私有配置在任何请求前拒绝、角色不合法及带凭据base URL拒绝；不调用真实登录。

项目/文件版本工具须验证：公开 wire 名和输入 Schema 一致；计划预览不派发保存/发布，确认透传原 CAS 与幂等键；说明与发布计划绑定；未知结果只读原回执，跨应用或不匹配请求拒绝；配置输出无凭据；文件创建只读已保存对象，固定提交读取不混入当前正文。文件恢复只生成保留目标身份的 artifact stage，暂存前后数据库/Git 均不变，后续 artifact_commit 才走普通草稿保存与并发保护。分别验证 LOCAL_ONLY、REMOTE_VERIFIED 与失败/未知结果，不以模拟 HTTP 成功代替远端现场核验；本段为测试要求，不是已运行结论。

2026-11-05，使用本地构建的公开 stdio CLI、MCP PAT 与 TestOnt02 完成实际验收：

- 项目 Git 保存和版本发布分别按原幂等键查回 `SUCCEEDED / REMOTE_VERIFIED`。GitLab 的 `refs/tags/Vmcp-20261105-113717` 解引用后和 `release` 都指向 `d97d428f84`；发布列表读回了预览时填写的说明。
- 在一份需求 Markdown 末尾追加测试文字，保存草稿，再创建单文件版本 `482c1fdda3`。暂存原版本后，数据库正文仍含测试文字、Git HEAD 未变；调用 `artifact_commit` 后，正文逐字恢复，文件 ID 与模块保持不变，也没有新增 Git 提交。再执行项目 Git 保存，远端 `development` 更新为 `bced9ce4bd`，归档正文与测试前相同。
- 项目/文件 HTTP 适配器、恢复暂存和浏览器 Runtime 专项共 37 项通过；另通过控制台恢复 34 项、公开包测试 14 项、构建后 stdio 4 项，以及 Java PAT 和 Git 服务测试 44 项。本次使用本地构建，不代表已发布 npm 版本。

历史TestOnt01静态生成测试：ontologyPageDraft/ontologyTableDraft/ontologyNumericSchema、oilSaveGeneration/oilSubmitGeneration。它们读取单一core测试资源，实际生成写target，并对照Java现有后端图fixture；不派发业务。真实HTTP脚本的检查/写入/发布模式按各文件原开关保留。

截至2026-10-14最终共享MCP1052通过/1既有Windows符号链接权限跳过、Bridge47/47、builtstdio/PDF3/3、新UserD只读骨架与模块搜索通过。本轮修复没有重新发布npm；真实只读使用本地新built CLI，不代表4.1.0远程包已带修复。

Browser与stdio实际字段/Schema/effects共用，但单入口验证不能自动宣称双入口每项现场通过。PDF/Word提取全文/hash、研究来源安全负例与同一官方URL网络配对分别判；页面运行测试在stdio不可用时需要Browser执行器，不把unavailable、completed带failure或零用例记passed。详细分母和原始失败归[ShenBi验证](../../shenbi/Description/testing.md)，本篇不复制另一套当期状态表。
