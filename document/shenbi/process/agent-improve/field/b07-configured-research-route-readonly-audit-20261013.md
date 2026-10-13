# B07 已配置研究路径的有限只读审计

日期：2026-10-13。本记录只审阅当前正式源码、本机配置的类型与存在状态，以及已归档的 Browser 官方 HTTP 回执。配置只在内存读取，未记录任何配置值、凭据或请求头；未发起 DNS、网络、平台或模型调用，未更改操作系统、代理、DNS、配置或源码。

结论：当前没有已配置、既能保留原官方域名来源又能通过现有 Node 公网校验的替代正文抓取传输。现有独立研究搜索 provider 已配置，但提供搜索结果，不能代替 URL 正文抓取；未观察到启用的正文抓取代理配置。

正式入口 `multiApplicationRuntime.ts:441` 调用 `createLocodeResearchSourceServiceFromEnv(scope, {}, env)`。`researchSourceService.ts:60–97` 组装默认 `RuntimeWebFetchClient`；其中研究 runtime endpoint 只组装 `searchProvider`。`node/runtime/researchSources.ts:258` 在调用 fetchService 前执行 `validateNetworkUrl`，`:527–562` 使用实际 DNS 解析并拒绝任何非公网地址；`core/runtime/researchSources.ts:275` 明确排除 198.18/19 地址。此前主代理现场一次重查仍得到 `198.18.0.47`，本审计不重复查询。

Browser 已使用既有 `/api/agent/webfetch/fetch` 代理。即使把它注入 Node 的 fetchService，Node 仍先执行 DNS 门禁；跳过这一步或提供虚构的解析结果都会改变当前安全合同。现有代理源码仅校验 HTTP(S) scheme 并处理 redirect，没有提供已验证的 actual-connection 公网策略，不能据此声称它是保留 Node 公网校验的替代路径。

已独立重算[原 Browser 官方 HTTP 回执](b07-browser-public-http-bodies-after-fix-20261013.json)：原 URL 与 finalUrl 相同，HTTP 200；按正式换行规范化后为 35529 UTF16 字符、39491 UTF8 字节，正文哈希 `sha256:d59a74c70fdff327ccebe96b21bc69890fa3c42bc46892fac014faac6f6d13d2`。回执文件 SHA-256 为 `5bc7138e1362bb6f7bb31a15552040da90619f225ecc977ac7705377c32503f6`。此结果证明该详情页正文，不证明标准条款全文；原 9 次 read 的分页回执缺口仍按[既有判读](b07-browser-research-after-fix-independent-analysis-20261013.md)保留。

当期产品材料提取、完整分页/哈希、来源隔离、空搜索与失败语义、正确公网拒绝可分别记录完成。公司环境下 stdio 同官方 URL 的正向抓取配对继续单列为外部条件，保留[原 v7 失败](f02-b07-stdio-research-readonly-result-v7-20261013.json)的 339/340 和整体未通过状态，不升级为全部通过。

当前无需再执行同一失败抓取。以后实际 DNS 恢复为全部公网地址时，只需当前公开 `mcp__locode_research__fetch` 对原 URL 调用一次，再按真实 sourceId/contentHash 完整分页 read；不重跑 Word/PDF、不新增 provider 或账号。
