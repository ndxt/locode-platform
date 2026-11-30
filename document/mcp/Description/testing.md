# MCP 验证方法与现有范围

所属领域为 MCP。最近更新于 2026-11-26。以下记录区分当前测试要求和各次验证的范围。

领域维护 MCP 验收覆盖具名 PAT 的工具发现、草稿编辑与删除、基线差异预览、直接发布和操作回执。网页、匿名接口和 MCP 均按稳定的 `entryId` 读取当前公开知识，核对正文摘要、来源及锚点。已发布和已撤回的维护快照按权限读取；项目结项投稿及审核留待二期验收。[运行验证](../../domain-knowledge/Description/operations.md#运行验证) · [当前条目切换验收](../../domain-knowledge/process/current-catalog-cutover-20261126.md)

批量发行验收使用同一份资料的新增与修订，要求验证一批一个提交、冲突整批拒绝、客户端重开后同号重试、逐项摘要和检索水位。2026-11-26 使用门户分发的 MCP 安装包和 21 条《行政许可工作规范》知识完成隔离实测。[批量发行验收](../../domain-knowledge/process/batch-publication-20261126.md)

同日从本机 5173 下载领域向导实际分发的 `?v=10` 安装包，用其 stdio CLI 将 125 个具名候选连同各自修订与摘要一次提交给隔离 HTTP 测试服务。服务仅收到一次发行请求，逐项顺序与原始清单一致。这个测试覆盖安装包协议与传输。[成品 stdio 回归](../../../locode-www/packages/locode-mcp/test/stdio-built.test.mjs)

2026-11-17：MCP / Skills 6.0.0 公开发行、本机升级和官方空缓存成品验收完成。源码测试、类型检查、两套独立安装及真实只读新进程验证的范围与摘要见[6.0.0 验证记录](../../../locode-www/packages/locode-mcp/VALIDATION-6.0.0.md)。本次未重新部署 cloud，不把 npm 分发当作真实业务全流程验收。

2026-11-09，012 的真实 PAT 模块读取、参与人读取和无写入预览均通过。013 的本地 5.0.4 客户端只读复核两份未发布草稿，86 个原生无编码节点与 16 个有编码节点均与存储定义一致。详见[012–013 修复记录](../process/migration-issues-012-013.md)。

2026-11-07，本地 5.0.3 已完成 Gateway 二进制附件传输的成品和真实只读导出验证。原始响应长度、SHA-256 和 XLSX 结构核对通过。查询终止符及缺主键错误的 Java 验证见[009–011 修复记录](../process/migration-issues-009-011.md)。

2026-11-07：迁移问题 005/008 的 5.0.2 成品及真实只读预览通过；007 数组参数合并通过 85 项 Java 回归。
006 按当前无有效期合同清理四个 UI 入口，admin/permission 共 118 项测试通过。
本机 Codex 与 11 个 Skills 已升级 5.0.2，未公开发布，后台未重启；详见[本轮验收记录](../process/migration-issues-20261107.md)。

2026-11-06：迁移问题 001–004 的源码、技能和 5.0.1 候选隔离安装回归已完成，Gateway 原四项失败已修正。
随后按用户决定不公开发布，已升级本机 Codex 配置及 11 个 Skills，新进程真实只读回读通过；
当前旧会话待重连。结果、成品摘要及验证边界见[本次验收记录](../process/migration-issues-20261106.md)。

[shared test](../../../locode-www/vendor/claude-lib/packages/locode-mcp/test)覆盖tool schema/diagnostic、认证信封、真实原生身份、metadata、分页、工件diff/stage/commit、generation/CAS、未知回执零额外POST、菜单/角色、来源/资料、保存测试和骨架。Browser接线另查[Bridge test](../../../locode-www/vendor/claude-lib/packages/locode-bridge/test)，公开入口查[public test](../../../locode-www/packages/locode-mcp/test)。

受影响用例优先运行，不为文档搬迁重启或重复现场验收。目录迁移后验证fixture路径/raw SHA、缺席预期和输出目录；测试无需document挂载。`acceptanceEnvironment.test.ts`证明缺少私有配置在任何请求前拒绝、角色不合法及带凭据base URL拒绝；不调用真实登录。

项目/文件版本工具须验证公开 wire 名和输入 Schema 一致。保存和发布预览只生成计划。发布预览使用空请求体，确认时透传原计划凭据、幂等键、版本号和可选说明。未知结果只读原回执，跨应用或不匹配请求须拒绝。配置输出无凭据，文件创建只读已保存对象，固定提交读取不混入当前正文。文件恢复只生成保留目标身份的 artifact stage，暂存前后数据库/Git 均不变，后续 artifact_commit 才走普通草稿保存与并发保护。分别验证 LOCAL_ONLY、REMOTE_VERIFIED 与失败/未知结果，远端核验须有现场证据。

2026-11-05，使用本地构建的公开 stdio CLI、MCP PAT 与 TestOnt02 完成实际验收：

- 项目 Git 保存和版本发布分别按原幂等键查回 `SUCCEEDED / REMOTE_VERIFIED`。GitLab 的 `refs/tags/Vmcp-20261105-113717` 解引用后和 `release` 都指向 `d97d428f84`；发布列表读回了预览时填写的说明。
- 在一份需求 Markdown 末尾追加测试文字，保存草稿，再创建单文件版本 `482c1fdda3`。暂存原版本后，数据库正文仍含测试文字、Git HEAD 未变；调用 `artifact_commit` 后，正文逐字恢复，文件 ID 与模块保持不变，也没有新增 Git 提交。再执行项目 Git 保存，远端 `development` 更新为 `bced9ce4bd`，归档正文与测试前相同。
- 项目/文件 HTTP 适配器、恢复暂存和浏览器 Runtime 专项共 37 项通过；另通过控制台恢复 34 项、公开包测试 14 项、构建后 stdio 4 项，以及 Java PAT 和 Git 服务测试 44 项。本次使用本地构建，不代表已发布 npm 版本。

历史TestOnt01静态生成测试：ontologyPageDraft/ontologyTableDraft/ontologyNumericSchema、oilSaveGeneration/oilSubmitGeneration。它们读取单一core测试资源，实际生成写target，并对照Java现有后端图fixture；不派发业务。真实HTTP脚本的检查/写入/发布模式按各文件原开关保留。

截至2026-10-14最终共享MCP1052通过/1既有Windows符号链接权限跳过、Bridge47/47、builtstdio/PDF3/3、新UserD只读骨架与模块搜索通过。本轮修复没有重新发布npm；真实只读使用本地新built CLI，不代表4.1.0远程包已带修复。

Browser与stdio实际字段/Schema/effects共用，但单入口验证不能自动宣称双入口每项现场通过。PDF/Word提取全文/hash、研究来源安全负例与同一官方URL网络配对分别判；页面运行测试在stdio不可用时需要Browser执行器，不把unavailable、completed带failure或零用例记passed。详细分母和原始失败归[ShenBi验证](../../shenbi/Description/testing.md)，本篇不复制另一套当期状态表。
