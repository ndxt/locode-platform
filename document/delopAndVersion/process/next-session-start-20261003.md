# 新会话首提示词（暂停检查点，2026-10-03）

只有用户主动在新会话发送下段，才视为解除当前暂停并授权续接；当前不自动创建新会话。

```text
继续 D:\projects\centit\locode-platform 的“项目版本与发布”开发。本条消息授权从2026-10-03暂停检查点恢复；沿用既有实现，不重新审计或设计，不自动创建新会话。

先完整读根 AGENTS.md，再完整读：
1. document\delopAndVersion\process\s0-s15-checkpoint-20261003.md
2. 当前本首提示词。
再读 next-session-prompt.md、session-handoff-20261002.md、project-version-and-release-progress.md 各自标题后的最新顶段；下方旧段为历史，仅按需查证，不再次全读巨大历史。修改前端前完整读 locode-www\AGENTS.md。

本暂停文档提交前代码HEAD3da8b71d776f63910250fd26c4ed32da261575ff是外部tab样式提交，已推送且新读远端一致，不属本轮验收；本功能a30及017d/高度1d、文档5084也已推送。本次暂停文档最终提交核实际git log/HEAD/远端。保留所有未提交/未跟踪内容，两份task-histories不回滚、不暂存/提交；先前tab改动已提交，不能再称未提交。秘密不输出/提交。

环境是本机MySQL locotest/testapp，已有完整数据。浏览器与Java/Vite保留，暂停不是停服务；先核实际进程、tab、登录及baseline。Source77/gen1/ws25，B8/gen4/ws7，C6/gen3/ws5，源产品head028ced…与代码HEAD区分。独立Uif90ce2当前rev8/gen1/ws5/config1/dev9f773…，旧319快照/R7发布保原rev5/rev7。完整ID/hash与保护事实以checkpoint报告为准，不给旧任务重标generation。

第一工作是最窄修复“整项目Restore草稿publish_time源null未应用”。原ib8_U98fTVOQO2hNFrwklw已经一次SUCCEEDED/COMPLETED/dbAppliedtrue，当前9f前向commit已落；严格验核仍FAIL，Page/API两草稿保留09:13:01而source319为null。不能重放success或SQL补值。先核Restore允许字段、缺省/null及LOB语义；withNullField只是未实现/未测候选。补真实针对性验证，用独立新夹具、新意图及实际新baseline确认正文/固定Git产物匹配和全85保护，不放宽/null删除来使验收通过。

这个缺陷不是单文件导入：继续保持单对象page/API/flow身份、模块和当前元数据，正常Save审计另列；单Flow仅定义，忽略外来四类context并提醒维护，不擅自改engine。

之后只做一期必要代表路径：draftModel/正式状态；独立项目ZIP导入REUSE/CREATE/typed UPDATE明确确认、基本绑定和workspace刷新；dirty拒绝、clean明确确认/幂等、原receipt读取与Done、A/B代表允许/拒绝。复杂断线/跨会话recovery组合穷举及角色/依赖矩阵二期，S15仍PARTIAL，不称一期交付。

A/B运行账号按用户已授权document/model-design/process/test-ontplogy-case.md及既有私有文件读，口令仅在内存、不打印；它们不是B/C目标项目或角色A/M分类。优先复用原UserD已登录IAB，先核实际tab/身份，不重跑OA。

用户系统浏览器单JSON+导出ZIP为用户报告PASS，普通下载设置已确认；工具IAB原6064字节取消/无路径/原因未知独立保留，不继续下载调查或重试旧下载。既有IAB已授权，优先复用并核实际tab/身份，不绕过策略。

OA、类别/申请表、原B0/D1/D2/Restore、B/C导入/重复、Git故障原重试及R7发布不重放；Ui936f80 UNKNOWN与失败历史原样。公司旧stage仅只读原receipt，本机成功不代其闭合。保持原生JSON/PrettyFormat、Git FULL/交换PARTIAL追加、typed mapping/CAS/显式确认/共享REUSE及5/6保护。SOURCE_ID：导出null时以内存自身ID/flowCode补齐，不回写源库；导入按本地SOURCE_ID匹配复用，无匹配且ID空闲保留，冲突才新ID，最终SOURCE_ID保入包源值。

用户授权后持续推进，约60秒汇报有意义进展，仅真需决策才问。区分实现/测试/部署/验收；旧85、45、前端100和列表12各窗口独立，不声称全仓。pull/sync/切分支后重启严格执行AGENTS的核停后端/core install/API package/pnpm frozen及登录/代理验证，skipTests不是测试。
```
