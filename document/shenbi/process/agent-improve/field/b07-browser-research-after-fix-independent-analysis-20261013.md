# B07 修复后 Browser 研究独立判读（2026-10-13）

新回合实际搜索返回 empty，抓取正文成功且完整哈希与 UI 一致；9 页读取回执仍未独立取得，B07/B15 不记全部通过。审计只读取归档 trace、原公开 HTTP 回执、UI/PNG 与既有来源规范，没有平台、模型、配置、凭据或生产代码操作。完整计算见[独立 JSON](b07-browser-research-after-fix-independent-analysis-20261013.json)。

[新 trace](b07-browser-research-trace-after-fix-20261013.json)为 trace_51bba82a-a670-4797-ad15-a9736ff6ace5，SHA `87a361e404783c1a615b4e89ac197bb921fc70840842f01e5e79ef89ca7ca948`。550 个 events 与 355 个 detailEvents 各自具有完全相同的 server/NDJSON 镜像，镜像不再计数。按 pi-runtime 唯一 toolUseId 核实 **14 次工具调用**：Skill 2、ToolSearch 1、search 1、fetch 1、read 9，均有开始/完成配对和 executed=true；这一轮没有 ReadSkillResource。按唯一 modelRequestId 核实 **15 轮模型请求**，前 14 轮 tool_use、最后一轮 end_turn，最终模型正文长度元数据为 1633。

PI 运行从 05:02:11.140Z 至 05:04:28.593Z，时间差与实际 durationMs 一致，为 **137453ms**。若从 bridge run started 05:02:10.928Z 起计则为 137665ms。15 个 PI 模型回合的报告时长合计 122306ms，14 个工具报告时长合计 12523ms；这是单回合运行观察，不是同输入性能基准或改进率。15 次 context measured 全为 estimateSource=local，输入估算从 8400 增至 32699，逐轮合计 322323；合计包含反复发送的上下文，不能当作计费 token。捕获的 provider request/input/output 均脱敏，结构化 trace 未提供真实 input/output/cache usage 或 cost，不报告实际账单用量。

[两个原公开 HTTP 回执](b07-browser-public-http-bodies-after-fix-20261013.json)，SHA `5bc7138e1362bb6f7bb31a15552040da90619f225ecc977ac7705377c32503f6`，分别支持：

- search HTTP200，实际 query 为给定 GB 15603-2022 查询，status=empty、sources=[]、无 error 字段。这与上一轮 RESEARCH_SEARCH_FAILED 不同，但 HTTP 回执没有证明空结果具体来自本地域名过滤还是上游索引，也未独立揭示工具请求中的 domains/limit；模型对此的解释不作为定因。
- fetch HTTP/inner status200，url/finalUrl 为原标准详情页。完整 markdown 按正式 CRLF→LF 规范化，UTF16 长度 35529、UTF8 字节 39491，SHA `sha256:d59a74c70fdff327ccebe96b21bc69890fa3c42bc46892fac014faac6f6d13d2`，与 UI 正文报告一致。此材料为含样式、脚本、导航的标准详情元信息，不能证明标准条款全文或油料仓库适用性。

[UI/截断网络记录](b07-browser-research-ui-after-fix-20261013.json)及 PNG 显示 end_turn。实际 trace 工具事件只给名称、duration、executed、resultLength，完整模型载荷被脱敏；原公开 HTTP 文件也明确 readPagePayloadsCaptured=false。因此 UI 所述 sourceId research_31ae19cf-da2b-48f5-b6af-8e8a97f1a729、9 页 offset/cursor/expectedHash/content/最后 hasMore 和实际页拼接尚未独立核实。整篇 HTTP 哈希一致与观察到 9 次 read，都不代替原分页回执；本审计没有把整篇正文人工切片来补证。

这 14 个工具名中没有工件、DB、菜单、权限或业务写工具。网络记录有 609 个事件且 networkTruncated=true，不能扩大为完整网络零写、自动同步不存在或原生工件/数据库全部前后不变。原失败 [HTTP 文件](b07-browser-public-http-bodies-20261013.json)保留原 SHA 和 failed 结果，不被本轮 empty 覆盖或重计通过。公开 stdio 配对、来源作用域反例、业务确认和原计划完整验收分母继续保留未验。
