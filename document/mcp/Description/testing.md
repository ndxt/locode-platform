# MCP 验证方法与现有范围

所属领域：mcp。更新/代码核验：2026-10-14，基线 `b9177d40d`。状态：当前测试入口与有限历史结论。

[shared test](../../../locode-www/vendor/claude-lib/packages/locode-mcp/test)覆盖tool schema/diagnostic、认证信封、真实原生身份、metadata、分页、工件diff/stage/commit、generation/CAS、未知回执零额外POST、菜单/角色、来源/资料、保存测试和骨架。Browser接线另查[Bridge test](../../../locode-www/vendor/claude-lib/packages/locode-bridge/test)，公开入口查[public test](../../../locode-www/packages/locode-mcp/test)。

受影响用例优先运行，不为文档搬迁重启或重复现场验收。目录迁移后验证fixture路径/raw SHA、缺席预期和输出目录；测试无需document挂载。`acceptanceEnvironment.test.ts`证明缺少私有配置在任何请求前拒绝、角色不合法及带凭据base URL拒绝；不调用真实登录。

历史TestOnt01静态生成测试：ontologyPageDraft/ontologyTableDraft/ontologyNumericSchema、oilSaveGeneration/oilSubmitGeneration。它们读取单一core测试资源，实际生成写target，并对照Java现有后端图fixture；不派发业务。真实HTTP脚本的检查/写入/发布模式按各文件原开关保留。

截至2026-10-14最终共享MCP1052通过/1既有Windows符号链接权限跳过、Bridge47/47、builtstdio/PDF3/3、新UserD只读骨架与模块搜索通过。本轮修复没有重新发布npm；真实只读使用本地新built CLI，不代表4.1.0远程包已带修复。

Browser与stdio实际字段/Schema/effects共用，但单入口验证不能自动宣称双入口每项现场通过。PDF/Word提取全文/hash、研究来源安全负例与同一官方URL网络配对分别判；页面运行测试在stdio不可用时需要Browser执行器，不把unavailable、completed带failure或零用例记passed。详细分母和原始失败归[ShenBi验证](../../shenbi/Description/testing.md)，本篇不复制另一套当期状态表。
