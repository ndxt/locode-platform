# B07 Browser 研究独立证据判读（2026-10-13）

本轮实际搜索失败，标准详情页抓取成功；原9次 source read 的逐页正文回执仍缺，B07/B15不能记通过。审计只读取已归档证据和生产合同，没有调用平台、模型或搜索服务，没有读取配置、凭据或私有状态。完整派生数据见[独立JSON](b07-browser-research-independent-analysis-20261013.json)。

[原trace](b07-browser-research-trace-20261013.json)的SHA为`45b75c538197f32aabb8b94201594ef255a8125311e18cad33f314741fc260d0`。490个events及334个detailEvents各自有完全相同的server/NDJSON镜像，不能重复计数。按pi-runtime与唯一toolUseId计，15个工具均有开始/完成配对和executed=true：Skill2、ToolSearch1、ReadSkillResource1、search1、fetch1、read9。12个独立模型轮次及最后run completed/end_turn可从运行事件核验，不采用模型正文的“验收完成”自述。

根随后从已观察CDP response ID保存的[两个原公开HTTP回执](b07-browser-public-http-bodies-20261013.json)，SHA为`d9caf2d41c53920f4e2c9f7ca93a67ce3dc8fa370e252a1affc598334c00f897`，补齐了以下有限事实：

- `/api/agent/research/search`为HTTP200，实际query为GB 15603-2022危险化学品仓库储存通则国家标准；正文status=failed、error.code=RESEARCH_SEARCH_FAILED、retryable=false、sources=[]。这是实际搜索失败，不是成功返回空来源，也没有由此定位到更具体的上游根因。
- `/api/agent/webfetch/fetch`为HTTP200，正文type=content/inner status200，实际url和finalUrl均为全国标准信息公共服务平台的给定gbDetailed链接。按照正式ResearchSourceCatalog的CRLF→LF规范化和UTF8 SHA256，完整HTTP markdown为35529个UTF16字符、39491个UTF8字节，hash为`sha256:d59a74c70fdff327ccebe96b21bc69890fa3c42bc46892fac014faac6f6d13d2`，确与UI所述hash/字符数相等。
- 实际正文包含标准号、中文名称、2022-12-29发布日期、2023-07-01实施日期及“查看全文”链接；这只支持详情页元信息来源。正文保留了样式、脚本和导航噪声；不能把详情页当作标准条款全文或油料仓库适用性确认。

剩余证据缺口明确保留。工具事件只提供toolName、executed和resultLength；模型request/output/frames均为redacted摘要。两份HTTP回执不包含Browser source receipt或research_read返回。因此不能独立核验Skill的locode/locode-requirements精确参数、ReadSkillResource路径、原生sourceId，或9页的offset/cursor/expectedHash/content/最后hasMore。观察到9次read执行、以及HTTP整篇hash与UI相等，仍不等于取得这9页回执或完成实际页拼接。审计没有把HTTP markdown人工切片来填补该缺口，也没有重跑读取。

在这15个观察到的工具名称中，没有artifact、DB、菜单、权限或业务写工具。[UI/网络记录](b07-browser-research-ui-20261013.json)明确networkTruncated=true、fullNetworkZeroWritesProven=false；不能扩大为完整网络零写、原生工件/数据库前后全部保持或自动同步不存在的证明。公开HTTP回执来自原请求回读，也不增加本轮搜索或模型执行次数。

后续先保存原搜索失败；若正式证据入口能够导出原结构化工具请求/结果，补查原页即可，不为补证重复执行原9次读取。公开stdio研究尚待独立执行；标准全文、来源适用性、业务批准与完整两入口闭环继续未验。批次6/15完成及B15进行中口径不变。
